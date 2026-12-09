// Cosechas registradas por las cosechadoras (Harvest Monitor) en John Deere Operations Center.
// Field Operations (permiso ag2): por cada campo de la organización se listan sus operaciones HARVEST y,
// de cada una, el resumen HarvestYieldResult (área, toneladas, t/ha, % de basura, velocidad, variedad).
// Pensado para el plan gratuito: el cron cada 5 min revisa unos pocos campos (≤ 40 llamadas a John Deere
// por corrida) y solo escribe en D1 las cosechas nuevas o cambiadas. Una vuelta completa a los ~5 000
// campos tarda unas horas; después vuelve a empezar para recoger lo nuevo.
import { getJD } from './jd.js';

const P = 'https://partnerapi.deere.com/platform', ORG = '1750121', AX = 'application/vnd.deere.axiom.v3+json';
const POR_PAG = 30, MAX_LLAMADAS = 250;   // Workers Paid: hasta 1 000 llamadas por ejecución
const J = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
const clave = s => String(s || '').toUpperCase().replace(/\s+/g, '');

export async function tablasCos(db) {
  await db.batch([
    db.prepare('CREATE TABLE IF NOT EXISTS flota_meta (k TEXT PRIMARY KEY, v TEXT)'),
    db.prepare(`CREATE TABLE IF NOT EXISTS cos_op (id TEXT PRIMARY KEY, campo TEXT, nombre TEXT, inicio TEXT, fin TEXT, maq TEXT, ver TEXT,
      area REAL, t REAL, tha REAL, basura REAL, vel REAL, humedo REAL, variedad TEXT, lat REAL, lon REAL, est INTEGER, upd TEXT)`),
    db.prepare('CREATE INDEX IF NOT EXISTS cos_op_ini ON cos_op(inicio)'),
    db.prepare('CREATE INDEX IF NOT EXISTS cos_op_campo ON cos_op(campo)'),
  ]);
}
async function leerEstado(db) { const r = await db.prepare("SELECT v FROM flota_meta WHERE k='cos_estado'").first(); try { return r ? JSON.parse(r.v) : {}; } catch (e) { return {}; } }
const guardarEstado = (db, s) => db.prepare("INSERT INTO flota_meta (k,v) VALUES ('cos_estado',?1) ON CONFLICT(k) DO UPDATE SET v=excluded.v").bind(JSON.stringify(s));

// valor numérico de una medición de John Deere, pasando el área a hectáreas
const num = m => m && m.value != null && isFinite(+m.value) ? +m.value : null;
const ha = m => { const v = num(m); if (v == null) return null; return /^ac/i.test(m.unitId || '') ? v * 0.40468564 : v; };
const tha = m => { const v = num(m); if (v == null) return null; return /ac/i.test(m.unitId || '') ? v / 0.40468564 : v; };   // t/ha
// centro aproximado del contorno del campo (si John Deere lo devuelve), para ubicar el tablón
function centro(f) {
  let s = 0, a = 0, b = 0;
  const rec = (o, d) => { if (!o || typeof o !== 'object' || d > 8 || s > 4000) return;
    if (Array.isArray(o)) { o.forEach(x => rec(x, d + 1)); return; }
    if (isFinite(o.lat) && isFinite(o.lon)) { s++; a += +o.lat; b += +o.lon; return; }
    for (const k in o) if (k !== 'links') rec(o[k], d + 1); };
  rec(f.activeBoundary || f.boundaries || null, 0);
  return s ? [a / s, b / s] : [null, null];
}

export async function avanzarCosecha(env, max = MAX_LLAMADAS) {
  if (env.COS_PAUSA === '1') return { pausa: true };
  const db = env.DB; await tablasCos(db);
  const st = await leerEstado(db); let n = 0; const off = st.off || 0;
  const g = async u => { n++; try { return await getJD(env, u, AX); } catch (e) { return { status: 0, error: String(e.message || e) }; } };
  // campos de esta página (con el contorno si John Deere lo incluye)
  let pg = await g(`${P}/organizations/${ORG}/fields?itemLimit=${POR_PAG}&pageOffset=${off}&embed=activeBoundary`);
  if (pg.status !== 200) pg = await g(`${P}/organizations/${ORG}/fields?itemLimit=${POR_PAG}&pageOffset=${off}`);
  if (pg.status !== 200) { st.err = `campos: ${pg.status} ${(pg.error || (pg.txt || '')).slice(0, 160)}`; st.ult = new Date().toISOString(); await guardarEstado(db, st).run(); return st; }
  const F = (pg.json && pg.json.values) || [], total = (pg.json && pg.json.total) || st.total || null;
  const prev = new Map();
  if (F.length) {
    const r = await db.prepare(`SELECT id,ver FROM cos_op WHERE campo IN (${F.map(() => '?').join(',')})`).bind(...F.map(f => f.id)).all();
    (r.results || []).forEach(x => prev.set(x.id, x.ver));
  }
  const W = [], ahora = new Date().toISOString(); let hechos = 0, nuevas = 0, cortado = false;
  for (const f of F) {
    if (n >= max) { cortado = true; break; }
    // John Deere entrega las operaciones de 10 en 10 y sin orden de fecha: hay que recorrer todas las páginas
    let x = await g(`${P}/organizations/${ORG}/fields/${f.id}/fieldOperations?fieldOperationType=HARVEST`);
    if (x.status !== 200 && x.status !== 404) { cortado = true; st.err = `operaciones: ${x.status}`; break; }
    const O = (x.json && x.json.values) || [], pend = [];
    for (let i = 0; i < 30 && x.status === 200; i++) {
      const nx = ((x.json && x.json.links) || []).find(l => l.rel === 'nextPage'); if (!nx) break;
      x = await g(nx.uri); if (x.status !== 200) { cortado = true; st.err = `operaciones (página): ${x.status}`; break; }
      O.push(...((x.json && x.json.values) || []));
    }
    if (cortado) break;
    for (const o of O) { const ver = o.modifiedTime || o.endDate || o.startDate || ''; if (prev.get(o.id) !== ver) pend.push([o, ver]); }
    if (n + pend.length > max && hechos) { cortado = true; break; }   // el campo se revisa completo en la próxima corrida
    const [lat, lon] = centro(f);
    for (const [o, ver] of pend) {
      if (n >= max) { cortado = true; break; }
      const r = await g(`${P}/fieldOperations/${o.id}/measurementTypes/HarvestYieldResult`); const m = (r.status === 200 && r.json) || {};
      const vt = Array.isArray(m.varietyTotals) ? m.varietyTotals.slice().sort((a, b) => (num(b.area) || 0) - (num(a.area) || 0)) : [];
      const vname = vt.length ? (vt[0].name || vt[0].varietyName || (vt[0].variety && vt[0].variety.name) || '') : (o.varieties && o.varieties[0] && o.varieties[0].name) || '';
      const maq = (o.fieldOperationMachines || []).map(z => clave(z.vin || z.serialNumber)).filter(Boolean).join(',');
      W.push(db.prepare(`INSERT INTO cos_op (id,campo,nombre,inicio,fin,maq,ver,area,t,tha,basura,vel,humedo,variedad,lat,lon,est,upd) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16,?17,?18)
        ON CONFLICT(id) DO UPDATE SET campo=excluded.campo,nombre=excluded.nombre,inicio=excluded.inicio,fin=excluded.fin,maq=excluded.maq,ver=excluded.ver,area=excluded.area,t=excluded.t,tha=excluded.tha,
        basura=excluded.basura,vel=excluded.vel,humedo=excluded.humedo,variedad=excluded.variedad,lat=excluded.lat,lon=excluded.lon,est=excluded.est,upd=excluded.upd`)
        .bind(o.id, f.id, (f.name && f.name !== '---') ? f.name : null, o.startDate || null, o.endDate || null, maq, r.status === 200 ? ver : '', ha(m.area), num(m.yield), tha(m.averageYield),
          num(m.averageTrash), num(m.averageSpeed), num(m.wetMass), vname || null, lat, lon, r.status, ahora));
      nuevas++;
    }
    if (cortado) break;
    hechos++;
  }
  // avanzar el cursor; al terminar la lista de campos se empieza otra vuelta
  st.off = off + hechos; st.total = total; st.ult = ahora; if (!cortado) st.err = null;
  const hayMas = ((pg.json && pg.json.links) || []).some(l => l.rel === 'nextPage') || (total && off + F.length < total);
  if (!hayMas && !cortado && hechos === F.length) { st.off = 0; st.vuelta = (st.vuelta || 0) + 1; st.fin_vuelta = ahora; }
  st.revisados = Math.max(st.revisados || 0, st.vuelta ? (total || 0) : st.off);
  W.push(guardarEstado(db, st));
  for (let i = 0; i < W.length; i += 50) await db.batch(W.slice(i, i + 50));
  return { llamadas: n, campos: hechos, cosechas_nuevas: nuevas, ...st };
}

// datos para el tablero: cosechas desde una fecha + estado de la carga
export async function rutaCosecha(env, url) {
  await tablasCos(env.DB);
  let corrida = null;
  if (url.searchParams.get('correr')) { try { corrida = await avanzarCosecha(env); } catch (e) { corrida = { error: String(e && e.stack || e) }; } }
  if (url.searchParams.get('diag')) {   // diagnóstico: ¿John Deere pagina las operaciones de cosecha de un campo?
    const top = (await env.DB.prepare('SELECT campo, COUNT(*) n, MAX(inicio) ult FROM cos_op GROUP BY campo ORDER BY n DESC LIMIT 3').all()).results || [];
    const out = { top, campos: [] };
    for (const c of top.slice(0, 2)) {
      let u = `${P}/organizations/${ORG}/fields/${c.campo}/fieldOperations?fieldOperationType=HARVEST`, pags = [];
      for (let i = 0; u && i < 6; i++) { const x = await getJD(env, u, AX); const V = (x.json && x.json.values) || [];
        pags.push({ st: x.status, n: V.length, total: x.json && x.json.total, ini: V.map(o => o.startDate).sort().slice(0, 1).concat(V.map(o => o.startDate).sort().slice(-1)), rels: ((x.json && x.json.links) || []).map(l => l.rel) });
        const nx = ((x.json && x.json.links) || []).find(l => l.rel === 'nextPage'); u = nx ? nx.uri : null; }
      out.campos.push({ campo: c.campo, pags });
    }
    return J(out);
  }
  const desde = url.searchParams.get('desde') || '2000-01-01';
  const r = await env.DB.prepare('SELECT id,campo,nombre,inicio,fin,maq,area,t,tha,basura,vel,humedo,variedad,lat,lon,est FROM cos_op WHERE inicio >= ?1 ORDER BY inicio DESC LIMIT 4000').bind(desde).all();
  return J({ estado: await leerEstado(env.DB), corrida, ops: r.results || [] });
}
