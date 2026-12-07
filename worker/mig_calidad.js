// Migración única (30/11/2026): asigna la empresa a las evaluaciones de calidad subidas antes del selector de empresa
// y registra como aplicaciones de SkyAgro (sin KML) los tablones que el avance de madurante del 27/11 da por aplicados.
// Reglas indicadas por Agricultura de Precisión:
//  · SAD aplicó los tablones de SAD_TABS (en la división donde el avance los da por aplicados).
//  · Los demás KML ya subidos son de Servidrone.
//  · Los tablones aplicados según el avance que no son de SAD ni aparecen en un KML de Servidrone son de SkyAgro.
const SAD_TABS = ["148", "152", "162", "472", "211", "294", "635", "223", "221", "1113", "663", "661", "659", "1206", "1199", "665", "655", "654"];
// [división, tablón, acres aplicados, primera fecha de aplicación, piezas] — "2026-11-27_Avances_madurante_ áreas_nuevas.xlsx", estatus Aplicado
const AVANCE = [[1,"50",50,"2026-11-11",[2,3,4,5,6]],[1,"319",39,"2026-11-11",[4,5]],[1,"269",61,"2026-11-10",[2,3,4,5]],[1,"650",54,"2026-11-11",[4,5]],[2,"143",96,"2026-11-10",[1,2,3,4,5,6]],[3,"537",60,"2026-11-10",[2,3,4,5]],[3,"2715",40,"2026-11-11",[1,4,5]],[3,"2737",88,"2026-11-11",[1,2,3,4,5]],[3,"2775",16,"2026-11-11",[1,2,3]],[3,"2693",57,"2026-11-10",[3,4,5]],[3,"2716",46,"2026-11-25",[3,4,5]],[3,"2717",75,"2026-11-11",[2,3,4,5]],[3,"2718",71,"2026-11-25",[2,3,4,5]],[3,"2719",93,"2026-11-10",[1,2,3,4,5]],[3,"2720",76,"2026-11-25",[1,2,3,4]],[3,"2732",18,"2026-11-11",[1]],[3,"2734",90,"2026-11-10",[1,2,3,4,5]],[4,"1112",80,"2026-11-11",[1,2,3,4,5]],[4,"1113",40,"2026-11-16",[2,3,5]],[4,"1139",107,"2026-11-11",[1,2,3,4,5]],[4,"1199",35,"2026-11-25",[2,3,4,5]],[4,"1206",44,"2026-11-25",[4,5]],[4,"1270",107,"2026-11-10",[1,2,3,4,5]],[4,"635",86,"2026-11-25",[2,3,4,5]],[4,"636",74,"2026-11-10",[2,3,4,5]],[4,"654",44,"2026-11-25",[4,5]],[4,"655",29,"2026-11-25",[4,5]],[4,"659",37,"2026-11-16",[1]],[4,"661",71,"2026-11-16",[1,3,4,6]],[4,"663",14,"2026-11-16",[3]],[4,"665",82,"2026-11-25",[1,2,3,4]],[6,"221",18,"2026-11-17",[1]],[6,"223",92,"2026-11-17",[1,2,3,4,5]],[6,"635",52,"2026-11-17",[1,3,4]],[6,"644",64,"2026-11-11",[1,2,3,4]],[6,"169",94,"2026-11-11",[1,2,3,4,5]],[6,"172",93,"2026-11-11",[1,2,3,4,5]],[6,"446",79,"2026-11-11",[1,2,3,4,5]],[6,"522",20,"2026-11-11",[1,2]],[7,"1928",54,"2026-11-10",[2,3]],[7,"1930",104,"2026-11-10",[1,2,3,4]],[7,"2301",76,"2026-11-10",[1,2,3]],[7,"1934",106,"2026-11-10",[1,2,3,4]],[7,"2533",104,"2026-11-20",[1,2,3,4]],[7,"2590",6,"2026-11-20",[1]],[7,"2665",53,"2026-11-10",[1,2,3,4]],[7,"2666",102,"2026-11-10",[1,2,3,4]],[7,"2852",58,"2026-11-10",[1,2,3,4]],[7,"2062",78,"2026-11-10",[1,2,3]],[1,"47",51,"2026-11-20",[3,5]],[1,"305",6,"2026-11-20",[5]],[1,"316",55,"2026-11-20",[4,5]],[1,"317",46,"2026-11-20",[1,2]],[1,"270",80,"2026-11-20",[1,2,3,4,5]],[2,"152",19,"2026-11-20",[2]],[2,"162",36,"2026-11-20",[1,2]],[2,"294",93,"2026-11-20",[1,2,3,4,5]],[2,"148",62,"2026-11-20",[1,2,3]],[5,"2104",26,"2026-11-20",[1]],[5,"2165",32,"2026-11-20",[3,4]],[5,"2214",99,"2026-11-20",[1,2,3,4]],[5,"2223",35,"2026-11-20",[1]],[5,"2224",26,"2026-11-20",[1]],[5,"2225",33,"2026-11-20",[1,2]],[6,"211",94,"2026-11-20",[1,2,3,4,5]],[6,"642",88,"2026-11-20",[1,2,3,4,5]],[6,"613",65,"2026-11-20",[1,2,3,4,5]],[7,"2060",81,"2026-11-20",[1,2,3,4]],[6,"472",28,"2026-11-20",[2,3,5]]];
const MIG = 'ca_emp_1';
const sadDivs = t => AVANCE.filter(a => a[1] === t).map(a => String(a[0]));
const esSAD = (tab, div) => { const t = String(tab || '').replace(/^0+/, ''); if (!SAD_TABS.includes(t)) return false; const d = sadDivs(t); return !div || !d.length || d.includes(String(+div)); };

export async function migrarCalidad(db) {
  const ya = await db.prepare("SELECT 1 FROM docs WHERE coll='_mig' AND id=?1").bind(MIG).first();
  if (ya) return;
  const ahora = new Date().toISOString(), st = [], res = { fecha: ahora, sad: [], servidrone: [], ya_tenian: [], skyagro: [] };
  const { results } = await db.prepare("SELECT id, data FROM docs WHERE coll='reg_calidad'").all();
  const cubiertos = new Set();
  for (const r of results || []) {
    let d; try { d = JSON.parse(r.data); } catch (e) { continue; }
    const T = d.tabs || [];
    T.forEach(t => { const k = String(t.tablon || '').replace(/^0+/, ''); cubiertos.add((t.division ? String(+t.division) : '*') + '|' + k); });
    const lab = T.map(t => `${t.tablon}${t.division ? '/' + t.division : ''}`).join(',');
    if (d.empresa) { res.ya_tenian.push([r.id, d.empresa, lab]); continue; }
    const aS = T.reduce((s, t) => s + (esSAD(t.tablon, t.division) ? (t.area || 1) : 0), 0), aT = T.reduce((s, t) => s + (t.area || 1), 0);
    d.empresa = aS > aT / 2 ? 'SAD' : 'Servidrone'; d.empresa_origen = 'asignada 30/11/2026 (SAD por lista de tablones; demás KML = Servidrone)';
    (d.empresa === 'SAD' ? res.sad : res.servidrone).push([r.id, d.fecha, lab]);
    st.push(db.prepare("UPDATE docs SET data=?1, upd=?2 WHERE coll='reg_calidad' AND id=?3").bind(JSON.stringify(d), ahora, r.id));
  }
  // aplicaciones sin KML: lo aplicado según el avance que no es SAD ni tiene KML (Servidrone) → SkyAgro
  for (const [div, tab, ac, fecha, pz] of AVANCE) {
    if (esSAD(tab, div)) continue;
    if (cubiertos.has(div + '|' + tab) || cubiertos.has('*|' + tab)) continue;
    const doc = { fecha: fecha || '2026-11-27', empresa: 'SkyAgro', tablon: tab, division: String(div), acres: ac, piezas: pz, producto: 'Madurante', fuente: 'Avance de madurante 27/11/2026 (sin KML)' };
    res.skyagro.push([div, tab, ac, fecha]);
    st.push(db.prepare('INSERT INTO docs (coll,id,data,fecha,upd) VALUES (?1,?2,?3,?4,?5) ON CONFLICT(coll,id) DO UPDATE SET data=excluded.data, fecha=excluded.fecha, upd=excluded.upd')
      .bind('reg_aplic', `sky-${div}-${tab}`, JSON.stringify(doc), doc.fecha, ahora));
  }
  st.push(db.prepare("INSERT INTO docs (coll,id,data,fecha,upd) VALUES ('_mig',?1,?2,?3,?3)").bind(MIG, JSON.stringify(res), ahora));
  for (let i = 0; i < st.length; i += 50) await db.batch(st.slice(i, i + 50));
}

// Migración 2 (07/12/2026): los tablones que el programa de madurante da por "Aplicado" y que no aparecen en ninguna
// evaluación de calidad (KML) ni en las aplicaciones registradas quedaban "Sin identificar": Agricultura de Precisión
// confirmó que son de SAD. Se registran como aplicaciones de SAD sin KML (colección reg_aplic).
const MIG2 = 'ca_emp_2';
const nt = t => String(t == null ? '' : t).replace(/^0+/, '') || '0';
export async function migrarSinIdentificar(db) {
  const ya = await db.prepare("SELECT 1 FROM docs WHERE coll='_mig' AND id=?1").bind(MIG2).first();
  if (ya) return;
  const prog = await db.prepare("SELECT data FROM docs WHERE coll='prog_madurante' AND id='actual'").first();
  if (!prog) return;                                   // sin programa todavía: se intenta en la próxima consulta
  let P; try { P = JSON.parse(prog.data); } catch (e) { return; }
  const C = P.cols || ['id', 'div', 'tablon', 'pieza', 'distrito', 'clase', 'variedad', 'acres', 'estatus', 'fecha'], ix = k => C.indexOf(k);
  const cub = new Set(), add = (div, tab) => cub.add((+div || '*') + '|' + nt(tab));
  for (const r of (await db.prepare("SELECT data FROM docs WHERE coll='reg_calidad'").all()).results || []) { try { (JSON.parse(r.data).tabs || []).forEach(t => add(t.division, t.tablon)); } catch (e) {} }
  for (const r of (await db.prepare("SELECT data FROM docs WHERE coll='reg_aplic'").all()).results || []) { try { const a = JSON.parse(r.data); add(a.division, a.tablon); } catch (e) {} }
  const G = new Map();                                 // tablón aplicado sin empresa → acres y primera fecha
  for (const f of P.filas || []) {
    if (String(f[ix('estatus')] || '').trim() !== 'Aplicado') continue;
    const div = +f[ix('div')], tab = nt(f[ix('tablon')]), k = div + '|' + tab;
    if (cub.has(k) || cub.has('*|' + tab)) continue;
    const g = G.get(k) || { div, tab, ac: 0, fecha: null, pz: [] };
    g.ac += +f[ix('acres')] || 0; const fe = f[ix('fecha')]; if (fe && (!g.fecha || fe < g.fecha)) g.fecha = fe; g.pz.push(+f[ix('pieza')] || 0); G.set(k, g);
  }
  const ahora = new Date().toISOString(), st = [];
  for (const g of G.values()) {
    const doc = { fecha: g.fecha || P.corte || ahora.slice(0, 10), empresa: 'SAD', tablon: g.tab, division: String(g.div), acres: +g.ac.toFixed(2), piezas: g.pz.sort((a, b) => a - b), producto: 'Madurante', fuente: 'Programa de madurante: aplicado sin KML, confirmado como SAD (07/12/2026)' };
    st.push(db.prepare('INSERT INTO docs (coll,id,data,fecha,upd) VALUES (?1,?2,?3,?4,?5) ON CONFLICT(coll,id) DO NOTHING').bind('reg_aplic', `sad-${g.div}-${g.tab}`, JSON.stringify(doc), doc.fecha, ahora));
  }
  st.push(db.prepare("INSERT INTO docs (coll,id,data,fecha,upd) VALUES ('_mig',?1,?2,?3,?3) ON CONFLICT(coll,id) DO NOTHING").bind(MIG2, JSON.stringify({ fecha: ahora, sad: [...G.values()].map(g => [g.div, g.tab, +g.ac.toFixed(2), g.fecha]) }), ahora));
  for (let i = 0; i < st.length; i += 50) await db.batch(st.slice(i, i + 50));
}
