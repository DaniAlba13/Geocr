"""Laboratorio Sentinel-2 (reemplazo propio de NAX, en pruebas): índices por pieza para toda Central Romana.

Corre a diario en GitHub Actions (workflow s2-lab.yml) y publica en AgroAP-CR (apartado oculto #s2lab).

  1. Busca las escenas Sentinel-2 L2A nuevas sobre Central Romana (catálogo abierto Earth Search, AWS; sin cuenta;
     licencia Copernicus).
  2. Por escena: rojo, NIR, borde rojo 1 y SWIR 1.6 + clasificación de escena (SCL). Solo cuentan píxeles de
     vegetación o suelo desnudo (sin nubes, sombras, cirros). Polígono de cada pieza reducido 10 m hacia adentro.
     La fecha vale para la pieza si al menos 60 % de ella está despejada.
  3. Guarda las observaciones (estado en la caché de GitHub; si se pierde, se vuelve a bajar).
  4. Relleno de nubes por pieza: suavizado de Whittaker ponderado. Después de la última imagen limpia se mantiene
     el último valor (no se extrapola la tendencia).
  5. Validación: se ocultan observaciones reales y se reconstruyen; el error (RMSE) según los días a la imagen más
     cercana es el "error esperado" que acompaña a cada dato reconstruido.
  6. Publica: observaciones por división (s2_obs), foto del día por pieza (s2_snap) y resumen (s2_meta).
"""
import json
import os
import sys
import time
from datetime import date, datetime, timedelta, timezone

import numpy as np
import pandas as pd
import rasterio
import requests
from pyproj import Transformer
from pystac_client import Client
from rasterio.enums import Resampling
from rasterio.features import rasterize
from rasterio.windows import from_bounds
from scipy import sparse
from scipy.sparse.linalg import spsolve
from shapely.geometry import Polygon, box, mapping
from shapely.ops import transform as shp_transform

AQUI = os.path.dirname(os.path.abspath(__file__))
RAIZ = os.path.dirname(AQUI)
EST = os.path.join(AQUI, "estado")
os.makedirs(EST, exist_ok=True)
OBS_CSV, ESC_JSON = os.path.join(EST, "obs.csv"), os.path.join(EST, "escenas.json")
DIAS_INI = int(os.environ.get("DIAS") or 240)          # carga inicial (o si se perdió la caché)
DIAS_NUEVAS = 20                                      # búsqueda diaria: imágenes de los últimos 20 días que falten
VENTANA = 400                                         # días de historia que se guardan y publican
MIN_DESPEJADO = 0.6
VALIDO_SCL = {4, 5}
LAMBDA = 50.0
URL_ = (os.environ.get("GEOCR_URL") or "").rstrip("/")
TOKEN = (os.environ.get("GEOCR_INGEST_TOKEN") or "").strip()
os.environ.setdefault("AWS_NO_SIGN_REQUEST", "YES")
os.environ.setdefault("GDAL_DISABLE_READDIR_ON_OPEN", "EMPTY_DIR")
os.environ.setdefault("GDAL_HTTP_MAX_RETRY", "4")
os.environ.setdefault("GDAL_HTTP_RETRY_DELAY", "2")
HOY = (datetime.now(timezone.utc) - timedelta(hours=4)).date()


def piezas():
    P = json.load(open(os.path.join(RAIZ, "src", "pieces.json")))
    A = json.load(open(os.path.join(RAIZ, "src", "attrs.json")))
    g = {}
    for r in P:
        if len(r) < 5 or r[4] is None:
            continue
        div, tab, pz, ring, ri = r[:5]
        g.setdefault(ri, {"div": int(div), "tab": str(tab), "pz": pz, "rings": []})["rings"].append(ring)
    out = []
    for ri, o in g.items():
        cod = str(A["rec"][ri][0]).zfill(11)   # ID de Central Romana (puede faltar o repetirse en la cartografía)
        polys = [Polygon(r) for r in o["rings"] if len(r) >= 4]
        if polys:   # clave única: índice del registro de la cartografía (el mismo que usa la plataforma)
            out.append({"id": str(ri), "cod": cod, "div": o["div"], "tab": o["tab"], "pz": o["pz"], "polys": polys})
    return out


def whittaker(y, w, lam=LAMBDA):
    n = len(y)
    D = sparse.eye(n, format="csc")
    for _ in range(2):
        D = D[1:] - D[:-1]
    return spsolve((sparse.diags(w) + lam * D.T @ D).tocsc(), w * np.nan_to_num(y))


def leer(item, asset, bounds_ll, shape):
    a = item.assets[asset]
    with rasterio.open(a.href) as src:
        b = Transformer.from_crs("EPSG:4326", src.crs, always_xy=True).transform_bounds(*bounds_ll)
        w = from_bounds(*b, transform=src.transform).round_offsets().round_lengths()
        arr = src.read(1, window=w, out_shape=shape, boundless=True, fill_value=0,
                       resampling=Resampling.nearest if asset == "scl" else Resampling.bilinear)
        tr = src.window_transform(w)
        if asset != "scl":
            sc = (a.extra_fields.get("raster:bands") or [{}])[0]
            arr = arr.astype("float32") * sc.get("scale", 1e-4) + sc.get("offset", 0.0)
        return arr, tr, src.crs


def procesar(it, pzs, cache):
    """Medias por pieza de una escena. Lee solo la parte de Central Romana que cae dentro de la escena."""
    f = it.datetime.date().isoformat()
    cr = box(*CR_BBOX).intersection(box(*it.bbox))
    if cr.is_empty or cr.area < 1e-5:
        return []
    bb = cr.bounds
    with rasterio.open(it.assets["red"].href) as src:
        crs = src.crs
        b = Transformer.from_crs("EPSG:4326", crs, always_xy=True).transform_bounds(*bb)
        w = from_bounds(*b, transform=src.transform).round_offsets().round_lengths()
        shape = (int(w.height), int(w.width))
    if shape[0] < 5 or shape[1] < 5:
        return []
    red, tr, _ = leer(it, "red", bb, shape)
    nir, _, _ = leer(it, "nir", bb, shape)
    re1, _, _ = leer(it, "rededge1", bb, shape)
    sw1, _, _ = leer(it, "swir16", bb, shape)
    scl, _, _ = leer(it, "scl", bb, shape)
    ck = "geom|" + str(crs)
    if ck not in cache:   # polígonos proyectados y reducidos 10 m, una vez por proyección
        to = Transformer.from_crs("EPSG:4326", crs, always_xy=True).transform
        G = []
        for i, p in enumerate(pzs):
            for pol in p["polys"]:
                g = shp_transform(to, pol).buffer(-10)
                if not g.is_empty:
                    G.append((mapping(g), i + 1, pol.bounds))
        cache[ck] = G
    key = (str(crs), tuple(round(x, 3) for x in tuple(tr)[:6]), shape)
    if key not in cache:
        x0, y0, x1, y1 = bb
        shapes = [(g, j) for g, j, b in cache[ck] if b[2] >= x0 and b[0] <= x1 and b[3] >= y0 and b[1] <= y1]
        lab = rasterize(shapes, out_shape=shape, transform=tr, fill=0, dtype="int32") if shapes else np.zeros(shape, "int32")
        cache[key] = (lab, np.bincount(lab.ravel(), minlength=len(pzs) + 1))
    lab, tot = cache[key]
    ok = np.isin(scl, list(VALIDO_SCL)) & (red > 0) & (nir > 0)
    with np.errstate(divide="ignore", invalid="ignore"):
        idx = {"ndvi": (nir - red) / (nir + red), "ndre": (nir - re1) / (nir + re1), "ndmi": (nir - sw1) / (nir + sw1)}
    L = np.where(ok, lab, 0).ravel()
    nv = np.bincount(L, minlength=len(pzs) + 1)
    s = {n: np.bincount(L, weights=np.nan_to_num(v.ravel()) * (L > 0), minlength=len(pzs) + 1) for n, v in idx.items()}
    filas = []
    for i, p in enumerate(pzs):
        j = i + 1
        if tot[j] < 5 or nv[j] / tot[j] < MIN_DESPEJADO:
            continue
        filas.append({"id": p["id"], "div": p["div"], "fecha": f, "desp": round(nv[j] / tot[j], 3),
                      **{n: round(float(s[n][j] / nv[j]), 4) for n in s}})
    return filas


def rellenar(obs, val_max=2500):
    """Serie diaria por pieza (últimos 180 días hasta hoy), valor de hoy y validación del relleno."""
    ini = HOY - timedelta(days=365)
    dias = pd.date_range(ini, HOY, freq="D")
    ix = {d.date().isoformat(): i for i, d in enumerate(dias)}
    n = len(dias)
    snap, val, Z = [], [], {}
    rng = np.random.default_rng(7)
    O = obs[obs.fecha >= ini.isoformat()]
    k = 0
    for pid, g in O.groupby("id"):
        y = {v: np.full(n, np.nan) for v in ("ndvi", "ndre", "ndmi")}
        for r in g.itertuples():
            i = ix.get(r.fecha)
            if i is not None:
                for v in y:
                    y[v][i] = getattr(r, v)
        ob = np.where(~np.isnan(y["ndvi"]))[0]
        if len(ob) < 3:
            continue
        w = (~np.isnan(y["ndvi"])).astype(float)
        z = {v: whittaker(y[v], w) for v in y}
        last = ob[-1]
        zz = {v: z[v].copy() for v in z}
        for v in zz:
            zz[v][last + 1:] = zz[v][last]
        Z[pid] = zz
        hoy = {v: float(z[v][last]) for v in z}           # después de la última imagen: se mantiene el valor
        snap.append({"id": pid, **{v: round(hoy[v], 4) for v in hoy}, "ult": dias[last].date().isoformat(),
                     "dias": int(n - 1 - last), "nobs": int(len(ob))})
        if k < val_max and len(ob) >= 6:
            k += 1
            # (a) interior: ocultar 20 % y reconstruir
            hide = rng.choice(ob[1:-1], size=max(1, (len(ob) - 2) // 5), replace=False)
            w2 = w.copy(); w2[hide] = 0
            z2 = whittaker(y["ndvi"], w2)
            rest = np.setdiff1d(ob, hide)
            for h in hide:
                val.append(("interior", int(np.min(np.abs(rest - h))), y["ndvi"][h], z2[h]))
            # (b) final: ocultar la última imagen y mantener el valor de la anterior (lo que se hace con "hoy")
            w3 = w.copy(); w3[last] = 0
            z3 = whittaker(y["ndvi"], w3)
            prev = ob[-2]
            val.append(("final", int(last - prev), y["ndvi"][last], z3[prev]))
    V = pd.DataFrame(val, columns=["tipo", "gap", "real", "est"])
    V["err"] = V.est - V.real
    tramos = [(0, 5), (6, 10), (11, 20), (21, 40), (41, 999)]
    res = {}
    for t in ("interior", "final"):
        res[t] = []
        for a, b in tramos:
            m = V[(V.tipo == t) & (V.gap >= a) & (V.gap <= b)]
            if len(m) >= 5:
                res[t].append({"dias": f"{a}-{b if b < 999 else '+'}", "a": a, "b": b, "n": int(len(m)),
                               "rmse": round(float(np.sqrt((m.err ** 2).mean())), 4), "sesgo": round(float(m.err.mean()), 4)})
    def err_final(d):
        for r in res["final"]:
            if r["a"] <= d <= r["b"]:
                return r["rmse"]
        return res["final"][-1]["rmse"] if res["final"] else None
    for s in snap:
        s["err"] = err_final(s["dias"])
    return snap, res, Z, [d.date().isoformat() for d in dias]


NAX_DIR = os.path.join(RAIZ, "nax")
NAX_SERIE = ("ndvi", "humidity", "moisture", "ripening", "lai", "yield", "biomass", "tsh", "leaf_water", "irrigation")   # modelos que se guardan por pieza


def nax_largo():
    """Histórico del robot NAX (caché de GitHub) en formato largo: cod, fecha, prod, valor."""
    H = []
    for n in ("historico_actual.csv", "historico_retenido.csv"):
        ruta = os.path.join(NAX_DIR, n)
        if not os.path.exists(ruta):
            continue
        h = pd.read_csv(ruta, low_memory=False)
        if "name" not in h.columns:
            continue
        h["cod"] = h["name"].astype(str).str.replace(r"\.0$", "", regex=True).str.zfill(11)
        h["fecha"] = h["timestamp"].astype(str).str.slice(0, 10) if "timestamp" in h.columns else None
        if "product_name" in h.columns and "mean" in h.columns:
            h["valor"] = pd.to_numeric(h["mean"], errors="coerce"); h["prod"] = h["product_name"].astype(str)
            H.append(h.dropna(subset=["valor", "fecha"])[["cod", "fecha", "prod", "valor"]])
        else:
            cols = [c for c in h.columns if c not in ("name", "timestamp", "cod", "fecha") and pd.api.types.is_numeric_dtype(h[c])]
            for c in cols:
                x = h[["cod", "fecha"]].copy(); x["prod"] = c; x["valor"] = pd.to_numeric(h[c], errors="coerce"); H.append(x.dropna(subset=["valor", "fecha"]))
    if not H:
        return None
    return pd.concat(H).drop_duplicates(["cod", "fecha", "prod"])


def comparar_nax(obs, Z, dias_z, pzs):
    """Modelos de NAX disponibles, comparación con los índices propios y series por pieza para la plataforma."""
    H = nax_largo()
    if H is None or H.empty:
        print("Sin histórico NAX en la caché: no se compara.")
        return None
    cuenta = {}
    for p in pzs:
        cuenta[p["cod"]] = cuenta.get(p["cod"], 0) + 1
    cod2 = {p["cod"]: (p["id"], p["div"]) for p in pzs if cuenta[p["cod"]] == 1 and p["cod"].strip("0")}
    H = H[H.cod.isin(cod2)].copy()
    H["id"] = H.cod.map(lambda c: cod2[c][0]); H["div"] = H.cod.map(lambda c: cod2[c][1])
    modelos = [{"prod": k, "fechas": int(g.fecha.nunique()), "piezas": int(g.id.nunique()), "desde": g.fecha.min(), "hasta": g.fecha.max(),
                "media": round(float(g.valor.mean()), 3)} for k, g in H.groupby("prod")]
    modelos.sort(key=lambda m: -m["piezas"])
    print("Modelos NAX:", [(m["prod"], m["fechas"], m["piezas"]) for m in modelos])
    # comparación: NDVI propio vs NDVI de NAX; NDMI propio vs humedad de NAX (unidades distintas: solo correlación)
    di = {d: i for i, d in enumerate(dias_z)}
    pares = [("ndvi", lambda p: "ndvi" in p.lower() and not any(x in p.lower() for x in ("evolution", "anomal", "median", "optimal"))),
             ("ndmi", lambda p: any(x in p.lower() for x in ("humidity", "moisture", "leaf_water"))),
             ("ndre", lambda p: any(x in p.lower() for x in ("lai", "biomass")))]
    comp = []
    o2 = obs.copy(); o2["t"] = pd.to_datetime(o2.fecha)
    for var, ok in pares:
        for prod in sorted(p for p in H["prod"].unique() if ok(p)):
            h = H[H["prod"] == prod]
            # (a) contra la imagen limpia propia más cercana (±3 días)
            h2 = h.assign(t=pd.to_datetime(h.fecha)).sort_values("t")
            m = pd.merge_asof(h2, o2.sort_values("t")[["id", "t", var]], on="t", by="id", tolerance=pd.Timedelta(days=3), direction="nearest").dropna(subset=[var])
            # (b) contra la serie propia reconstruida del mismo día
            md = [(z[var][di[f]], v) for pid, f, v in zip(h.id, h.fecha, h.valor) if (z := Z.get(pid)) is not None and f in di]
            def met(a, b):
                a, b = np.asarray(a, float), np.asarray(b, float)
                if len(a) < 20:
                    return None
                e = a - b
                return {"n": int(len(a)), "r": round(float(np.corrcoef(a, b)[0, 1]), 3), "rmse": round(float(np.sqrt((e ** 2).mean())), 4), "sesgo": round(float(e.mean()), 4)}
            c = {"var": var, "prod": prod, "observado": met(m[var], m["valor"]), "reconstruido": met([x[0] for x in md], [x[1] for x in md])}
            if c["observado"] or c["reconstruido"]:
                if var == "ndvi" and md:   # muestra para el diagrama de dispersión
                    k = np.random.default_rng(3).choice(len(md), size=min(600, len(md)), replace=False)
                    c["muestra"] = [[round(float(md[i][1]), 3), round(float(md[i][0]), 3)] for i in k]
                comp.append(c)
    print("Comparación NAX:", json.dumps([{k: v for k, v in c.items() if k != "muestra"} for c in comp], ensure_ascii=False))
    # series de NAX por pieza (últimos 180 días; como mucho una fecha cada 3 días por modelo) para dibujarlas junto a las propias
    ini = (HOY - timedelta(days=365)).isoformat()
    S = H[(H.fecha >= ini) & H["prod"].str.lower().str.contains("|".join(NAX_SERIE))].copy()
    if len(S):
        S["k"] = (pd.to_datetime(S.fecha) - pd.Timestamp(ini)).dt.days // 3
        S = S.sort_values("fecha").groupby(["id", "prod", "k"], as_index=False).last()
    return {"modelos": modelos, "comparacion": comp, "serie": S[["id", "div", "fecha", "prod", "valor"]] if len(S) else None}


def ingest(ops):
    for intento in range(4):
        try:
            r = requests.post(URL_ + "/api/ingest", json={"ops": ops}, headers={"authorization": "Bearer " + TOKEN}, timeout=120, allow_redirects=False)
            if r.status_code == 401:
                sys.exit("AgroAP-CR rechazó la clave (GEOCR_INGEST_TOKEN).")
            r.raise_for_status()
            return r.json().get("out")
        except requests.RequestException as e:
            print("  reintento de publicación:", e)
            time.sleep(5 * (intento + 1))
    sys.exit("No se pudo publicar en AgroAP-CR.")


def publicar(obs, snap, val, escenas, pzs, nax=None):
    if not URL_ or not TOKEN:
        print("Sin GEOCR_URL / GEOCR_INGEST_TOKEN: no se publica.")
        return
    partes = []
    for div, g in obs.groupby("div"):
        F = sorted(g.fecha.unique()); P = sorted(g.id.unique())
        fi = {f: i for i, f in enumerate(F)}; pi = {p: i for i, p in enumerate(P)}
        R = [[pi[r.id], fi[r.fecha], int(round(r.ndvi * 1e4)), int(round(r.ndre * 1e4)), int(round(r.ndmi * 1e4)), int(round(r.desp * 100))]
             for r in g.itertuples()]
        CH = 30000
        for k in range(0, max(len(R), 1), CH):
            did = f"{int(div)}-{k // CH}"
            ingest([{"op": "set", "coll": "s2_obs", "id": did, "data": {"div": int(div), "f": F, "p": P, "r": R[k:k + CH]}}])
            partes.append(did)
    nax_partes = []
    if nax and nax.get("serie") is not None and len(nax["serie"]):
        H = nax["serie"]
        prods = sorted(H["prod"].unique())
        for div, g in H.groupby("div"):
            F = sorted(g.fecha.unique()); P = sorted(g.id.unique()); fi = {f: i for i, f in enumerate(F)}; pi = {p: i for i, p in enumerate(P)}; ki = {k: i for i, k in enumerate(prods)}
            R = [[pi[r.id], fi[r.fecha], ki[r.prod], round(float(r.valor), 4)] for r in g.itertuples()]
            for k in range(0, max(len(R), 1), 40000):
                did = f"{int(div)}-{k // 40000}"
                ingest([{"op": "set", "coll": "s2_nax", "id": did, "data": {"div": int(div), "prods": prods, "f": F, "p": P, "r": R[k:k + 40000]}}])
                nax_partes.append(did)
    S = [[s["id"], s["ndvi"], s["ndre"], s["ndmi"], s["ult"], s["dias"], s["err"], s["nobs"]] for s in snap]
    ingest([{"op": "set", "coll": "s2_snap", "id": "actual", "data": {"hoy": HOY.isoformat(), "cols": ["id", "ndvi", "ndre", "ndmi", "ult", "dias", "err", "nobs"], "r": S}}])
    meta = {"upd": datetime.now(timezone.utc).isoformat(timespec="seconds"), "hoy": HOY.isoformat(), "partes": partes,
            "piezas": len(pzs), "piezas_con_dato": len(snap), "observaciones": int(len(obs)),
            "desde": obs.fecha.min() if len(obs) else None, "hasta": obs.fecha.max() if len(obs) else None,
            "escenas": escenas[-150:], "n_escenas": len(escenas), "validacion": val,
            "nax": {k: v for k, v in (nax or {}).items() if k != "serie"}, "nax_partes": nax_partes, "fuente": "Sentinel-2 L2A (Copernicus) · Earth Search AWS",
            "metodo": {"despejado_min": MIN_DESPEJADO, "lambda": LAMBDA, "borde_m": 10}}
    ingest([{"op": "set", "coll": "s2_meta", "id": "actual", "data": meta}])
    print(f"Series NAX publicadas: {len(nax_partes)} partes")
    print(f"Publicado: {len(partes)} partes de observaciones, {len(S)} piezas en la foto del día.")


def main():
    global CR_BBOX
    t0 = time.time()
    pzs = piezas()
    allb = [p.bounds for pp in pzs for p in pp["polys"]]
    CR_BBOX = (min(b[0] for b in allb), min(b[1] for b in allb), max(b[2] for b in allb), max(b[3] for b in allb))
    obs = pd.read_csv(OBS_CSV, dtype={"id": str, "fecha": str}) if os.path.exists(OBS_CSV) else pd.DataFrame(columns=["id", "div", "fecha", "desp", "ndvi", "ndre", "ndmi"])
    esc = json.load(open(ESC_JSON)) if os.path.exists(ESC_JSON) else []
    hechas = {e["id"] for e in esc}
    dias = DIAS_INI if obs.empty else max(DIAS_NUEVAS, 0)
    if os.environ.get("REPROCESAR") == "1":
        dias, hechas, obs, esc = DIAS_INI, set(), obs.iloc[0:0], []
    ini = HOY - timedelta(days=dias)
    print(f"Central Romana: {len(pzs)} piezas · bbox {tuple(round(x, 4) for x in CR_BBOX)} · búsqueda {ini} a {HOY} · ya procesadas {len(hechas)}")
    cat = Client.open("https://earth-search.aws.element84.com/v1")
    items = [i for i in cat.search(collections=["sentinel-2-c1-l2a"], bbox=CR_BBOX, datetime=f"{ini}/{HOY + timedelta(days=1)}",
                                   query={"eo:cloud_cover": {"lt": 95}}).items() if i.id not in hechas]
    print(f"Escenas nuevas: {len(items)}")
    cache, nuevas = {}, []
    for it in sorted(items, key=lambda i: i.datetime):
        if time.time() - t0 > 5.2 * 3600:
            print("Tiempo agotado: el resto queda para la próxima corrida.")
            break
        try:
            F = procesar(it, pzs, cache)
        except Exception as e:
            print(f"  {it.id}: no se pudo leer ({e})")
            continue
        nuevas += F
        e = {"id": it.id, "fecha": it.datetime.date().isoformat(), "nubes": round(float(it.properties.get("eo:cloud_cover", 0)), 1), "piezas": len(F)}
        esc.append(e)
        print(f"  {e['fecha']} {it.id} nubes {e['nubes']:.0f} % · piezas despejadas {len(F)}")
        for k in [k for k in cache if not str(k).startswith("geom|")][:-4]:
            cache.pop(k, None)
    if nuevas:
        obs = pd.concat([obs, pd.DataFrame(nuevas)], ignore_index=True)
    obs = obs[obs.fecha >= (HOY - timedelta(days=VENTANA)).isoformat()]
    obs = obs.groupby(["id", "div", "fecha"], as_index=False).agg({"desp": "max", "ndvi": "mean", "ndre": "mean", "ndmi": "mean"})
    obs.to_csv(OBS_CSV, index=False)
    esc = sorted({e["id"]: e for e in esc}.values(), key=lambda e: e["fecha"])
    json.dump(esc, open(ESC_JSON, "w"))
    if obs.empty:
        sys.exit("Sin observaciones.")
    snap, val, Z, dias_z = rellenar(obs)
    nax = comparar_nax(obs, Z, dias_z, pzs)
    print(f"Observaciones: {len(obs)} · piezas con dato: {len(snap)} de {len(pzs)}")
    print("Validación:", json.dumps(val, ensure_ascii=False))
    publicar(obs, snap, val, esc, pzs, nax)
    print(f"Listo en {(time.time() - t0) / 60:.1f} min")


if __name__ == "__main__":
    main()
