"""Modelo propio de humedad por pieza (laboratorio): radar Sentinel-1 + índices Sentinel-2, con NAX como "maestro".

Corre después de s2_lab.py en el workflow s2-lab.yml y publica en el apartado oculto #s2lab.

  Radar     : Sentinel-1 RTC (VV y VH, corregido por terreno) de Microsoft Planetary Computer. El radar ve a través
              de las nubes: es lo que permite tener humedad aunque no haya imagen óptica limpia.
  Ópticos   : NDVI, NDRE y NDMI propios del día (serie reconstruida) y días a la última imagen limpia.
  Etiquetas : humedad (moisture_percentage_ai) de NAX por pieza y fecha. Se acumulan entre corridas en la caché,
              así el conjunto de entrenamiento crece mientras siga el contrato con NAX.
  Modelo    : gradient boosting (scikit-learn). Validación en piezas nunca vistas y en fechas futuras, contra una
              línea base (el promedio de la fecha).
  Publica   : humedad de hoy por pieza (s2_humsnap), serie por pieza en cada pasada del radar (s2_hum) y el
              resumen del modelo (s2_hummeta).
"""
import json
import os
import sys
import time
from datetime import timedelta

import numpy as np
import pandas as pd

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import s2_lab as L  # noqa: E402

EST = L.EST
S1_CSV, S1_ESC, ETQ = os.path.join(EST, "s1.csv"), os.path.join(EST, "s1_escenas.json"), os.path.join(EST, "etiquetas_humedad.csv")
PROD = "moisture_percentage_ai"
F = ["vv", "vh", "vh_vv", "asc", "dias_s1", "ndvi", "ndre", "ndmi", "dias_opt", "edad", "doy"]


def etiquetas(pzs):
    """Humedad de NAX por pieza (clave de la plataforma) acumulada entre corridas."""
    old = pd.read_csv(ETQ, dtype={"id": str}) if os.path.exists(ETQ) else pd.DataFrame(columns=["id", "fecha", "hum", "inicio"])
    new = []
    cuenta = {}
    for p in pzs:
        cuenta[p["cod"]] = cuenta.get(p["cod"], 0) + 1
    cod2 = {p["cod"]: p["id"] for p in pzs if cuenta[p["cod"]] == 1 and p["cod"].strip("0")}
    for n in ("historico_actual.csv", "historico_retenido.csv"):
        ruta = os.path.join(L.NAX_DIR, n)
        if not os.path.exists(ruta):
            continue
        h = pd.read_csv(ruta, low_memory=False)
        if "name" not in h.columns or "timestamp" not in h.columns:
            continue
        if "product_name" in h.columns:
            h = h[h["product_name"].astype(str) == PROD].copy()
            h["hum"] = pd.to_numeric(h["mean"], errors="coerce")
        elif PROD in h.columns:
            h["hum"] = pd.to_numeric(h[PROD], errors="coerce")
        else:
            continue
        h["cod"] = h["name"].astype(str).str.replace(r"\.0$", "", regex=True).str.zfill(11)
        h = h[h.cod.isin(cod2)]
        h["id"] = h.cod.map(cod2)
        h["fecha"] = h["timestamp"].astype(str).str.slice(0, 10)
        h["inicio"] = h["start_date"].astype(str).str.slice(0, 10) if "start_date" in h.columns else None
        new.append(h.dropna(subset=["hum"])[["id", "fecha", "hum", "inicio"]])
    E = pd.concat([old] + new, ignore_index=True)
    E = E.groupby(["id", "fecha"], as_index=False).agg(hum=("hum", "last"), inicio=("inicio", "last"))
    E.to_csv(ETQ, index=False)
    print(f"Etiquetas de humedad NAX: {len(E)} · {E.id.nunique()} piezas · {E.fecha.nunique()} fechas")
    return E


def radar(pzs, desde):
    """Sentinel-1 RTC por pieza, incremental (escenas ya procesadas en la caché)."""
    import planetary_computer as pc
    import rasterio
    from pyproj import Transformer
    from pystac_client import Client
    from rasterio.features import rasterize
    from rasterio.windows import from_bounds
    from shapely.geometry import box, mapping
    from shapely.ops import transform as shp_transform
    R = pd.read_csv(S1_CSV, dtype={"id": str}) if os.path.exists(S1_CSV) else pd.DataFrame(columns=["id", "fecha", "vv", "vh", "asc"])
    hechas = set(json.load(open(S1_ESC))) if os.path.exists(S1_ESC) else set()
    ini = desde if R.empty else L.HOY - timedelta(days=20)
    cat = Client.open("https://planetarycomputer.microsoft.com/api/stac/v1", modifier=pc.sign_inplace)
    items = [i for i in cat.search(collections=["sentinel-1-rtc"], bbox=L.CR_BBOX, datetime=f"{ini}/{L.HOY + timedelta(days=1)}").items() if i.id not in hechas]
    print(f"Sentinel-1 RTC: {len(items)} escenas nuevas desde {ini}")
    filas, geom, t0 = [], {}, time.time()
    for it in sorted(items, key=lambda i: i.datetime):
        if time.time() - t0 > 2.5 * 3600:
            print("Tiempo agotado para el radar: el resto queda para la próxima corrida.")
            break
        it = pc.sign(it)   # la firma de Planetary Computer vence: se firma cada escena justo antes de leerla
        f = (it.datetime - timedelta(hours=4)).date().isoformat()
        zona = box(*L.CR_BBOX).intersection(box(*it.bbox))
        if zona.is_empty:
            hechas.add(it.id); continue
        try:
            arr = {}
            for b in ("vv", "vh"):
                with rasterio.open(it.assets[b].href) as src:
                    bb = Transformer.from_crs("EPSG:4326", src.crs, always_xy=True).transform_bounds(*zona.bounds)
                    w = from_bounds(*bb, transform=src.transform).round_offsets().round_lengths()
                    arr[b] = src.read(1, window=w, boundless=True, fill_value=0).astype("float32")
                    tr, crs = src.window_transform(w), src.crs
        except Exception as e:
            print(f"  {f} {it.id}: no se pudo leer ({e})")
            continue
        if str(crs) not in geom:
            to = Transformer.from_crs("EPSG:4326", crs, always_xy=True).transform
            G = []
            for i, p in enumerate(pzs):
                for pol in p["polys"]:
                    g = shp_transform(to, pol).buffer(-10)
                    if not g.is_empty:
                        G.append((mapping(g), i + 1, pol.bounds))
            geom[str(crs)] = G
        x0, y0, x1, y1 = zona.bounds
        shapes = [(g, j) for g, j, b in geom[str(crs)] if b[2] >= x0 and b[0] <= x1 and b[3] >= y0 and b[1] <= y1]
        shape = arr["vv"].shape
        lab = rasterize(shapes, out_shape=shape, transform=tr, fill=0, dtype="int32") if shapes else np.zeros(shape, "int32")
        ok = (arr["vv"] > 0) & (arr["vh"] > 0) & np.isfinite(arr["vv"]) & np.isfinite(arr["vh"])
        Lb = np.where(ok, lab, 0).ravel()
        n = np.bincount(Lb, minlength=len(pzs) + 1)
        sv = np.bincount(Lb, weights=np.where(ok, arr["vv"], 0).ravel(), minlength=len(pzs) + 1)
        sh = np.bincount(Lb, weights=np.where(ok, arr["vh"], 0).ravel(), minlength=len(pzs) + 1)
        asc = 1 if str(it.properties.get("sat:orbit_state", "")).startswith("asc") else 0
        k = 0
        for i, p in enumerate(pzs):
            j = i + 1
            if n[j] < 5:
                continue
            filas.append({"id": p["id"], "fecha": f, "vv": round(10 * np.log10(sv[j] / n[j]), 3), "vh": round(10 * np.log10(sh[j] / n[j]), 3), "asc": asc})
            k += 1
        hechas.add(it.id)
        print(f"  {f} {'asc' if asc else 'desc'} {it.id[:40]}: {k} piezas")
    if filas:
        R = pd.concat([R, pd.DataFrame(filas)], ignore_index=True)
    R = R[R.fecha >= (L.HOY - timedelta(days=L.VENTANA)).isoformat()].groupby(["id", "fecha"], as_index=False).agg(vv=("vv", "mean"), vh=("vh", "mean"), asc=("asc", "max"))
    R.to_csv(S1_CSV, index=False)
    json.dump(sorted(hechas), open(S1_ESC, "w"))
    R["vh_vv"] = R.vh - R.vv
    return R


def tabla(base, R, Z, dias_z, obs, inicio):
    """Variables para cada (pieza, fecha) de 'base': radar más cercano (±6 días), índices ópticos del día, edad, día del año."""
    di = {d: i for i, d in enumerate(dias_z)}
    b = base.copy()
    b["t"] = pd.to_datetime(b.fecha).astype("datetime64[ns]")
    r = R.copy(); r["t"] = pd.to_datetime(r.fecha).astype("datetime64[ns]"); r = r.rename(columns={"fecha": "fecha_s1"})
    X = pd.merge_asof(b.sort_values("t"), r.sort_values("t")[["id", "t", "fecha_s1", "vv", "vh", "vh_vv", "asc"]], on="t", by="id",
                      tolerance=pd.Timedelta(days=6), direction="nearest")
    X["dias_s1"] = (X["t"] - pd.to_datetime(X["fecha_s1"])).dt.days.abs()
    ult = obs.groupby("id")["fecha"].apply(lambda s: np.array(sorted(pd.to_datetime(s).values.astype("datetime64[D]").astype(int))))
    vals = {v: [] for v in ("ndvi", "ndre", "ndmi")}
    dop = []
    for pid, f, t in zip(X.id, X.fecha, X.t):
        z = Z.get(pid); i = di.get(f)
        for v in vals:
            vals[v].append(float(z[v][i]) if z is not None and i is not None else np.nan)
        a = ult.get(pid)
        if a is None or not len(a):
            dop.append(np.nan)
        else:
            d = np.datetime64(t, "D").astype(int)
            k = np.searchsorted(a, d, side="right") - 1
            dop.append(float(d - a[k]) if k >= 0 else np.nan)
    for v in vals:
        X[v] = vals[v]
    X["dias_opt"] = dop
    X["edad"] = (X["t"] - pd.to_datetime(X.id.map(inicio), errors="coerce")).dt.days
    X["doy"] = X["t"].dt.dayofyear
    return X


def main():
    t0 = time.time()
    pzs = L.piezas()
    allb = [p.bounds for pp in pzs for p in pp["polys"]]
    L.CR_BBOX = (min(b[0] for b in allb), min(b[1] for b in allb), max(b[2] for b in allb), max(b[3] for b in allb))
    obs = pd.read_csv(L.OBS_CSV, dtype={"id": str, "fecha": str})
    E = etiquetas(pzs)
    if len(E) < 300:
        sys.exit("Muy pocas etiquetas de NAX para entrenar todavía.")
    desde = max(pd.to_datetime(E.fecha.min()).date() - timedelta(days=8), L.HOY - timedelta(days=365))
    R = radar(pzs, desde)
    if R.empty:
        sys.exit("Sin radar.")
    _, _, Z, dias_z = L.rellenar(obs, val_max=0)
    inicio = E.dropna(subset=["inicio"]).groupby("id")["inicio"].last().to_dict()
    X = tabla(E[E.fecha >= dias_z[0]], R, Z, dias_z, obs, inicio).dropna(subset=["hum", "vv"])
    print(f"Tabla de entrenamiento: {len(X)} filas · {X.id.nunique()} piezas · {X.fecha.nunique()} fechas")
    from sklearn.ensemble import HistGradientBoostingRegressor
    from sklearn.inspection import permutation_importance
    from sklearn.model_selection import GroupKFold

    def met(y, p):
        y, p = np.asarray(y, float), np.asarray(p, float)
        e = p - y
        return {"n": int(len(y)), "r": round(float(np.corrcoef(y, p)[0, 1]), 3), "rmse": round(float(np.sqrt((e ** 2).mean())), 2), "mae": round(float(np.abs(e).mean()), 2)}
    mk = lambda: HistGradientBoostingRegressor(max_iter=400, learning_rate=0.05, max_leaf_nodes=31, l2_regularization=1.0, random_state=7)
    X["hum"] = pd.to_numeric(X.hum, errors="coerce")
    for c in F:
        X[c] = pd.to_numeric(X[c], errors="coerce").astype(float)
    X = X.dropna(subset=["hum"]).reset_index(drop=True)
    y = X.hum.values.astype(float)
    res = {}
    pred = np.full(len(X), np.nan)
    for tr, te in GroupKFold(n_splits=5).split(X, y, X.id):
        pred[te] = mk().fit(X.iloc[tr][F], y[tr]).predict(X.iloc[te][F])
    res["piezas_nuevas"] = met(y, pred)
    res["base_piezas_nuevas"] = met(y, X.groupby("fecha")["hum"].transform("mean").values)
    fs = sorted(X.fecha.unique())
    if len(fs) >= 5:
        te = X.fecha.isin(fs[-2:]).values
        p2 = mk().fit(X[~te][F], y[~te]).predict(X[te][F])
        res["fechas_futuras"] = {**met(y[te], p2), "fechas": fs[-2:]}
        res["base_fechas_futuras"] = met(y[te], np.full(te.sum(), y[~te].mean()))
        k = np.random.default_rng(5).choice(te.sum(), size=min(600, te.sum()), replace=False)
        res["muestra"] = [[round(float(y[te][i]), 1), round(float(p2[i]), 1)] for i in k]
    m = mk().fit(X[F], y)
    S = X.sample(min(4000, len(X)), random_state=7)
    imp = permutation_importance(m, S[F], S.hum.values, n_repeats=4, random_state=7)
    NOM = {"vv": "Radar VV", "vh": "Radar VH", "vh_vv": "Radar VH − VV", "asc": "Órbita del radar", "dias_s1": "Días al radar", "ndvi": "NDVI", "ndre": "NDRE",
           "ndmi": "NDMI", "dias_opt": "Días a la imagen óptica", "edad": "Edad de la caña", "doy": "Época del año"}
    res["importancia"] = [[NOM[f], round(float(v), 3)] for f, v in sorted(zip(F, imp.importances_mean), key=lambda a: -a[1])]
    res.update({"etiquetas": int(len(X)), "piezas": int(X.id.nunique()), "fechas": len(fs), "desde": fs[0], "hasta": fs[-1], "producto_nax": PROD})
    print("MODELO_HUMEDAD", json.dumps({k: v for k, v in res.items() if k != "muestra"}, ensure_ascii=False))
    # predicción: cada pasada del radar del último año (serie) y hoy (última pasada ≤ 12 días)
    P = R[R.fecha >= dias_z[0]][["id", "fecha"]].drop_duplicates()
    XP = tabla(P, R, Z, dias_z, obs, inicio)
    for c in F:
        XP[c] = pd.to_numeric(XP[c], errors="coerce").astype(float)
    XP["hum"] = np.clip(m.predict(XP[F]), 0, 100)
    ult = XP.sort_values("fecha").groupby("id").tail(1)
    ult = ult[(pd.Timestamp(L.HOY) - pd.to_datetime(ult.fecha)).dt.days <= 12]
    div = {p["id"]: p["div"] for p in pzs}
    XP["div"] = XP.id.map(div)
    if not L.URL_ or not L.TOKEN:
        print("Sin credenciales de publicación."); return
    partes = []
    for d, g in XP.groupby("div"):
        Fe = sorted(g.fecha.unique()); Pi = sorted(g.id.unique()); fi = {f: i for i, f in enumerate(Fe)}; pi = {p: i for i, p in enumerate(Pi)}
        Rr = [[pi[r.id], fi[r.fecha], int(round(r.hum * 10))] for r in g.itertuples()]
        for k in range(0, max(len(Rr), 1), 60000):
            did = f"{int(d)}-{k // 60000}"
            L.ingest([{"op": "set", "coll": "s2_hum", "id": did, "data": {"div": int(d), "f": Fe, "p": Pi, "r": Rr[k:k + 60000]}}])
            partes.append(did)
    L.ingest([{"op": "set", "coll": "s2_humsnap", "id": "actual", "data": {"hoy": L.HOY.isoformat(), "cols": ["id", "hum", "fecha_s1", "dias"],
               "r": [[r.id, round(float(r.hum), 1), r.fecha, int((pd.Timestamp(L.HOY) - pd.Timestamp(r.fecha)).days)] for r in ult.itertuples()]}}])
    pas = R.groupby("fecha").agg(piezas=("id", "count"), asc=("asc", "max")).reset_index().tail(60)
    L.ingest([{"op": "set", "coll": "s2_hummeta", "id": "actual", "data": {**res, "partes": partes, "upd": pd.Timestamp.utcnow().isoformat(timespec="seconds"),
               "pasadas": [[r.fecha, int(r.piezas), int(r.asc)] for r in pas.itertuples()], "piezas_hoy": int(len(ult))}}])
    print(f"Humedad publicada: {len(ult)} piezas hoy · {len(partes)} partes de serie · {(time.time() - t0) / 60:.1f} min")


if __name__ == "__main__":
    main()
