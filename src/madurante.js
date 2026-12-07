/* ================= AVANCE DEL PROGRAMA DE MADURANTE =================
   Programa de aplicación (Excel "Avances madurante": hoja BD) guardado en la colección prog_madurante (doc "actual").
   Lo aplicado se reparte por empresa cruzando cada tablón con las evaluaciones de calidad (KML por empresa)
   y con las aplicaciones registradas sin KML (reg_aplic). Sin datos de cobertura: solo avance en acres. */
const MD={div:'',emp:'',est:'',col:'est',vkey:null};
const MD_EC={Aplicado:'#1F9D55',Programado:'#F2B544','Nuevas áreas':'#4FB3BF'},MD_EST=['Aplicado','Programado'];
const mdTab=t=>String(t==null?'':t).replace(/^0+/,'')||'0';
function mdDoc(){const d=(STORE.pm||[]).find(x=>x.id==='actual')||(STORE.pm||[])[0];if(!d||!Array.isArray(d.filas))return null;
  const C=d.cols||['id','div','tablon','pieza','distrito','clase','variedad','acres','estatus','fecha'],ix=k=>C.indexOf(k);
  const F=d.filas.map(r=>({id:r[ix('id')],div:+r[ix('div')],tab:mdTab(r[ix('tablon')]),pz:+r[ix('pieza')],dis:r[ix('distrito')]||'',clase:r[ix('clase')]||'',vr:r[ix('variedad')]||'',ac:+r[ix('acres')]||0,est:/^nuevas/i.test(r[ix('estatus')]||'')?'Programado':(r[ix('estatus')]||''),fecha:r[ix('fecha')]||''}));
  const hoy=iso(new Date());F.forEach(r=>{if(r.est==='Programado'&&r.fecha&&r.fecha<hoy){r.est='Aplicado';r.auto=1}});
  return{...d,F}}
/* empresa de cada tablón aplicado: evaluación de calidad (KML) o aplicación registrada sin KML */
function mdEmpresas(){const m=new Map(),put=(div,tab,e,f)=>{if(!e)return;const k=(+div||'*')+'|'+mdTab(tab),o=m.get(k);if(!o||(f||'')>o.f)m.set(k,{e,f:f||''})};
  (STORE.ca||[]).forEach(r=>(r.tabs||[]).forEach(t=>put(t.division,t.tablon,r.empresa,r.fecha)));(STORE.ap||[]).forEach(a=>put(a.division,a.tablon,a.empresa,a.fecha));return m}
const mdEmpDe=(M,r)=>{const o=M.get(r.div+'|'+r.tab)||M.get('*|'+r.tab);return o?o.e:'Sin identificar'};
const mdCol=e=>e==='Sin identificar'?'#9AA5B1':e==='Por confirmar'?'#8CC084':caEmpCol(e);
/* lo aplicado solo por fecha (sin KML ni registro de empresa) queda 'Por confirmar' */
const mdEmpR=(M,r)=>{const e=mdEmpDe(M,r);return e==='Sin identificar'&&r.auto?'Por confirmar':e};
function mdFiltro(F){return F.filter(r=>(!MD.div||r.div===+MD.div)&&(!MD.est||r.est===MD.est)&&(!MD.emp||(r.est==='Aplicado'&&r.emp===MD.emp)))}
function mdShow(){mdInit();mdDraw()}
function mdInit(){if(mdInit.ok)return;mdInit.ok=true;
  $('#mdFile').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;const st=$('#mdUpSt');st.textContent='Leyendo…';
    try{const S=await readTable(f),sh=S.find(s=>/^bd$/i.test(s.name))||S.find(s=>s.rows.some(r=>r.some(v=>/^estatus$/i.test(String(v||'').trim()))));if(!sh)throw new Error('No encontré la hoja con la columna "Estatus" (hoja BD).');
      const hi=sh.rows.findIndex(r=>r.some(v=>/^tablon$/i.test(String(v||'').trim()))),H=sh.rows[hi].map(v=>String(v||'').trim().toUpperCase()),c=re=>H.findIndex(h=>re.test(h));
      const ci={id:c(/^ID$/),div:c(/^DIVISION_CODE$/),tab:c(/^TABLON$/),pz:c(/^PIEZA$/),dis:c(/^DISTR_NAME$/),cl:c(/^CLASE_PROGRAMA$/),vr:c(/^VARIEDAD$/),ac:c(/^ACRES$/),est:c(/^ESTATUS$/),fe:c(/^FECHA/)};
      if([ci.div,ci.tab,ci.ac,ci.est].some(x=>x<0))throw new Error('Faltan columnas: DIVISION_CODE, TABLON, ACRES o Estatus.');
      const fd=v=>v instanceof Date?iso(v):typeof v==='number'?iso(new Date(Date.UTC(1899,11,30)+v*864e5)):v?String(v).slice(0,10):null;
      const filas=sh.rows.slice(hi+1).filter(r=>r[ci.div]!=null&&r[ci.tab]!=null).map(r=>[String(r[ci.id]??''),+r[ci.div],String(r[ci.tab]),+r[ci.pz]||0,ci.dis>=0?r[ci.dis]:'',ci.cl>=0?r[ci.cl]:'',ci.vr>=0?r[ci.vr]:'',+r[ci.ac]||0,String(r[ci.est]||'').trim(),ci.fe>=0?fd(r[ci.fe]):null]);
      if(!filas.length)throw new Error('La hoja no tiene filas.');
      await DB.collection('prog_madurante').doc('actual').set({fuente:f.name,corte:iso(new Date()),subido:new Date().toISOString(),cols:['id','div','tablon','pieza','distrito','clase','variedad','acres','estatus','fecha'],filas});
      st.textContent=`Programa actualizado: ${fmt(filas.length)} filas de ${f.name}.`}catch(err){st.textContent='No se pudo leer: '+(err.message||err)}};
  $('#mdXls').onclick=()=>{const D=mdDoc();if(!D)return;const M=mdEmpresas(),F=mdFiltro(D.F.map(r=>({...r,emp:r.est==='Aplicado'?mdEmpR(M,r):''})));
    const head=['División','Distrito','Tablón','Pieza','Clase','Variedad','Acres','Estatus','Fecha (ejecutada/programada)','Empresa','Origen del estatus'],rows=F.map(r=>[DIVN[r.div]||r.div,r.dis,r.tab,r.pz,r.clase,r.vr,r.ac,r.est,r.fecha,r.emp,r.auto?'Fecha programada ya pasó':'Programa (Excel)']);
    const wb=XLSX.utils.book_new(),ws=XLSX.utils.aoa_to_sheet([head,...rows]);ws['!cols']=head.map(h=>({wch:Math.max(10,h.length+2)}));XLSX.utils.book_append_sheet(wb,ws,'Programa');XLSX.writeFile(wb,`avance_programa_madurante_${iso(new Date())}.xlsx`)};
  ['div','emp','est'].forEach(k=>$('#md_'+k).onchange=e=>{MD[k]=e.target.value;mdDraw()})}
function mdDraw(){if(!$('#s-madurante')||!$('#s-madurante').classList.contains('on'))return;mdInit();const D=mdDoc(),el=$('#mdBody');
  if(!D){el.innerHTML=`<div class="card"><p class="note">${LOADED.pm?'Todavía no hay un programa cargado. Sube el Excel de avance de madurante (hoja BD).':'Cargando el programa…'}</p></div>`;return}
  const M=mdEmpresas(),ALL=D.F.map(r=>({...r,emp:r.est==='Aplicado'?mdEmpR(M,r):''}));
  // filtros
  const divs=[...new Set(ALL.map(r=>r.div))].sort((a,b)=>NX_DIVORD.indexOf(DIVN[a])-NX_DIVORD.indexOf(DIVN[b])),emps=CA_EMPS.concat(['Por confirmar','Sin identificar'].filter(x=>ALL.some(r=>r.emp===x)));
  const opt=(id,lab,L,f)=>{const s=$('#'+id),v=MD[id.slice(3)];s.innerHTML=`<option value="">${lab}</option>`+L.map(x=>`<option value="${x}"${String(x)===String(v)?' selected':''}>${f?f(x):x}</option>`).join('')};
  opt('md_div','Todas',divs,d=>DIVN[d]||d);opt('md_emp','Todas',emps);opt('md_est','Todos',MD_EST);
  const F=mdFiltro(ALL),Fd=ALL.filter(r=>!MD.div||r.div===+MD.div),sum=(L,f)=>L.reduce((s,r)=>s+(f(r)?r.ac:0),0);
  const autoAc=sum(F,r=>r.auto&&r.est==='Aplicado'),prog=sum(Fd,()=>1),ap=sum(F,r=>r.est==='Aplicado'),pr=sum(F,r=>r.est==='Programado'),pct=prog?ap/prog*100:0,filt=[MD.emp&&'empresa '+MD.emp,MD.est&&'estatus '+MD.est].filter(Boolean);
  const hoy=iso(new Date()),fut=[...new Set(F.filter(r=>r.est!=='Aplicado'&&r.fecha&&r.fecha>=hoy).map(r=>r.fecha))].sort(),prox=fut[0],proxAc=prox?sum(F,r=>r.est!=='Aplicado'&&r.fecha===prox):0;
  const fin=fut.length?fut[fut.length-1]:null,dF=d=>d?coDF(d):'–';
  const E=emps.map(e=>{const L=F.filter(r=>r.emp===e);return{e,ac:sum(L,()=>1),n:new Set(L.map(r=>r.div+'|'+r.tab)).size,dv:[...new Set(L.map(r=>DIVN[r.div]))].filter(Boolean),ult:L.reduce((m,r)=>r.fecha>m?r.fecha:m,''),pri:L.reduce((m,r)=>!m||r.fecha<m?r.fecha:m,'')}}).filter(x=>x.ac>0);
  const kp=(t,v,s,c)=>`<div class="kpi"><small>${t}</small><div${c?` style="color:${c}"`:''}>${v}</div><em>${s}</em></div>`;
  const barra=`<div class="md-bar">${E.map(x=>`<span style="width:${prog?x.ac/prog*100:0}%;background:${mdCol(x.e)}" title="${x.e}: ${fmt(x.ac)} ac"></span>`).join('')}<span style="width:${prog?pr/prog*100:0}%;background:#E9EDF2" title="Pendiente: ${fmt(pr)} ac"></span></div>
    <div class="md-leg">${E.map(x=>`<span><i style="background:${mdCol(x.e)}"></i>${x.e} <b>${fmt(x.ac)} ac</b> · ${fmt(prog?x.ac/prog*100:0,1)} %</span>`).join('')}<span><i style="background:#E9EDF2;border:1px solid #CBD3DC"></i>Pendiente <b>${fmt(pr)} ac</b> · ${fmt(prog?pr/prog*100:0,1)} %</span></div>`;
  // por división
  const DV=divs.filter(d=>!MD.div||d===+MD.div).map(d=>{const L=F.filter(r=>r.div===d),a=sum(L,r=>r.est==='Aplicado'),p=sum(L,r=>r.est==='Programado');return{d,a,p,t:sum(ALL,r=>r.div===d),pe:emps.map(e=>sum(L,r=>r.emp===e))}});
  const divT=`<table class="md-t"><tr><th>División</th><th class="n">Programa</th><th class="n">Aplicado</th><th class="n">Pendiente</th><th style="width:34%">Avance</th><th class="n">%</th></tr>${DV.map(x=>`<tr><td><b>${DIVN[x.d]||x.d}</b></td><td class="n">${fmt(x.t)}</td><td class="n">${fmt(x.a)}</td><td class="n">${fmt(x.p)}</td><td><div class="md-bar sm">${x.pe.map((v,i)=>v?`<span style="width:${x.t?v/x.t*100:0}%;background:${mdCol(emps[i])}" title="${emps[i]}: ${fmt(v)} ac"></span>`:'').join('')}</div></td><td class="n"><b style="color:${x.t&&x.a/x.t>=.8?'#1F9D55':x.t&&x.a/x.t>=.5?'#C98A00':'#D64545'}">${fmt(x.t?x.a/x.t*100:0,0)} %</b></td></tr>`).join('')}
    ${DV.length>1?`<tr class="tot"><td>Total</td><td class="n">${fmt(prog)}</td><td class="n">${fmt(ap)}</td><td class="n">${fmt(pr)}</td><td></td><td class="n">${fmt(pct,0)} %</td></tr>`:''}</table>`;
  // calendario: aplicado (por empresa) y programado, por fecha
  const FC=[...new Set(F.filter(r=>r.fecha).map(r=>r.fecha))].sort(),vals=FC.map(f=>({f,E:emps.map(e=>sum(F,r=>r.fecha===f&&r.emp===e)),p:sum(F,r=>r.fecha===f&&r.est==='Programado'),n:0})),mx=Math.max(1,...vals.map(v=>v.E.reduce((a,b)=>a+b,0)+v.p+v.n));
  const cal=`<div class="md-cal">${vals.map(v=>`<div class="md-cb${v.f>hoy?' fut':''}" title="${dF(v.f)}: ${fmt(v.E.reduce((a,b)=>a+b,0)+v.p+v.n)} ac"><div class="md-cs">${v.n?`<span style="height:${v.n/mx*100}%;background:${MD_EC['Nuevas áreas']}"></span>`:''}${v.p?`<span style="height:${v.p/mx*100}%;background:${MD_EC.Programado}"></span>`:''}${v.E.map((x,i)=>x?`<span style="height:${x/mx*100}%;background:${mdCol(emps[i])}"></span>`:'').join('')}</div><b>${fmt(v.E.reduce((a,b)=>a+b,0)+v.p+v.n)}</b><small>${v.f.slice(8)}/${v.f.slice(5,7)}</small></div>`).join('')}</div>
    <p class="note">Barras de color: acres aplicados por empresa · amarillo: programado. Las fechas futuras tienen fondo gris.</p>`;
  const ord={Programado:0,Aplicado:2},tbl=F.slice().sort((a,b)=>(ord[a.est]-ord[b.est])||(a.est==='Aplicado'?b.fecha.localeCompare(a.fecha):a.fecha.localeCompare(b.fecha))||a.div-b.div||+a.tab-+b.tab||a.pz-b.pz);
  el.innerHTML=`<div class="kpis md-k">${kp('Programa total',fmt(prog)+' ac',`${fmt(new Set(Fd.map(r=>r.div+'|'+r.tab)).size)} tablones${MD.div?' · '+(DIVN[MD.div]||''):''}`)}${kp(MD.emp?'Aplicado por '+MD.emp:'Aplicado',MD.est==='Programado'?'–':fmt(ap)+' ac',MD.est==='Programado'?'filtro: solo programado':`${fmt(pct,1)} % del programa${autoAc?` · ${fmt(autoAc)} ac por fecha programada`:''}`,'#1F9D55')}${kp('Pendiente',MD.emp||MD.est==='Aplicado'?'–':fmt(pr)+' ac',MD.emp?'lo pendiente no tiene empresa asignada':MD.est==='Aplicado'?'filtro: solo aplicado':fin?`programado hasta el ${dF(fin)}`:'sin fechas programadas','#C98A00')}${kp('Próxima aplicación',prox?dF(prox):'–',prox?`${fmt(proxAc)} ac programados`:'sin fechas próximas')}</div>
  <div class="card"><div class="md-h"><h2>Avance del programa${MD.div?' · '+(DIVN[MD.div]||''):''}</h2><span class="note">Corte: ${dF(D.corte)} · ${xesc(D.fuente||'')}</span></div><div class="md-big"><b>${fmt(pct,1)} %</b><span>${fmt(ap)} de ${fmt(prog)} acres aplicados${MD.emp?' por '+MD.emp:''}</span></div>${filt.length?`<p class="note">Filtro: ${filt.join(' · ')}. El programa total (${fmt(prog)} ac${MD.div?' de '+(DIVN[MD.div]||''):''}) se mantiene como referencia.</p>`:''}${barra}</div>
  <div class="md-g2"><div class="card"><h2>Aplicado por empresa</h2><div class="md-eg">${E.map(x=>`<div class="md-ec" style="--c:${mdCol(x.e)}"><span class="caeb" style="--c:${mdCol(x.e)}">${x.e}</span><b>${fmt(x.ac)} ac</b><small>${fmt(ap?x.ac/ap*100:0,1)} % de lo aplicado · ${fmt(x.n)} ${x.n===1?'tablón':'tablones'}</small><small>${x.dv.join(' · ')}</small><small>${x.pri?`del ${dF(x.pri)} al ${dF(x.ult)}`:''}</small></div>`).join('')||'<p class="note">Sin acres aplicados.</p>'}</div>
    ${(E.some(x=>x.e==='Por confirmar')?'<p class="note">“Por confirmar”: piezas programadas cuya fecha ya pasó; se cuentan como aplicadas y se confirma la empresa cuando se sube su KML o su registro.</p>':'')+(E.some(x=>x.e==='Sin identificar')?'<p class="note">“Sin identificar”: tablones aplicados según el programa que no aparecen en ninguna evaluación de calidad ni en las aplicaciones registradas por empresa.</p>':'')}</div>
    <div class="card"><h2>Calendario de aplicación</h2>${cal}</div></div>
  <div class="card"><h2>Avance por división</h2><div class="scroll">${divT}</div></div>
  <div class="card"><div class="md-h"><h2>Mapa del programa</h2><span class="note">Clic en una pieza para ver su detalle</span></div><div class="md-mapw"><canvas id="mdMap"></canvas><div class="md-tip" id="mdTip"></div></div>
    <div class="legend">${E.map(x=>`<span><i style="background:${mdCol(x.e)}"></i>Aplicado · ${x.e}</span>`).join('')}<span><i style="background:${MD_EC.Programado}"></i>Programado</span></div></div>
  <div class="card"><div class="md-h"><h2>Detalle del programa <span class="caeb" style="--c:#0070C9">${fmt(F.length)} piezas · ${fmt(sum(F,()=>1))} ac</span></h2></div><div class="scroll" style="max-height:460px"><table class="md-t"><tr><th>División</th><th>Tablón</th><th class="n">Pieza</th><th>Clase</th><th>Variedad</th><th class="n">Acres</th><th>Estatus</th><th>Fecha</th><th>Empresa</th></tr>
    ${tbl.map(r=>`<tr><td>${DIVN[r.div]||r.div}</td><td><b>${r.tab}</b></td><td class="n">${r.pz}</td><td>${xesc(r.clase)}</td><td>${xesc(r.vr)}</td><td class="n">${fmt(r.ac)}</td><td><span class="caeb" style="--c:${MD_EC[r.est]||'#6B7785'}">${r.est}${r.auto?' · según fecha':''}</span></td><td>${dF(r.fecha)}</td><td>${r.emp?`<span class="caeb" style="--c:${mdCol(r.emp)}">${r.emp}</span>`:''}</td></tr>`).join('')}</table></div></div>`;
  mdMapa(ALL)}
function mdMapa(ALL){const cv=$('#mdMap');if(!cv)return;const K=new Map();ALL.forEach(r=>{const c=r.est==='Aplicado'?mdCol(r.emp):MD_EC[r.est];if(c)K.set(r.div+'|'+r.tab+'|'+r.pz,{c,r})});
  const vis=r=>(!MD.div||r.div===+MD.div)&&(!MD.est||r.est===MD.est)&&(!MD.emp||r.emp===MD.emp);
  const im=imap(cv,{maxH:560});MD.im=im;
  im.draw=v=>{const ctx=v.ctx,ring=r=>{r.forEach((q,i)=>{const[x,y]=v.px(q[0],q[1]);i?ctx.lineTo(x,y):ctx.moveTo(x,y)});ctx.closePath()},poly=P=>{ctx.beginPath();P.forEach(p=>p.forEach(ring))},zr=im.home?v.scale/im.home.sc:1;
    if(!v.sat){ctx.fillStyle='#F4F6F9';ctx.fillRect(0,0,v.W,v.H);poly(EMBED_LAYERS.mask);ctx.fillStyle='#E6EAF0';ctx.fill('evenodd')}
    const g=new Map();EMBED_PIECES.forEach((p,i)=>{if(!v.vis(i))return;const o=K.get(p[0]+'|'+mdTab(p[1])+'|'+(+p[2]));if(!o||!vis(o.r))return;if(!g.has(o.c))g.set(o.c,[]);g.get(o.c).push(p[3])});
    g.forEach((rs,c)=>{ctx.beginPath();rs.forEach(ring);ctx.globalAlpha=v.sat?.88:1;ctx.fillStyle=c;ctx.fill();ctx.globalAlpha=1;ctx.strokeStyle=v.sat?'rgba(255,255,255,.7)':'rgba(14,42,71,.35)';ctx.lineWidth=.6;ctx.stroke()});
    EMBED_LAYERS.divs.forEach(d=>{poly(d.polys);ctx.strokeStyle=v.sat?'rgba(255,255,255,.75)':'#0E2A47';ctx.lineWidth=1.2;ctx.stroke()});
    if(zr<=6){ctx.font='800 11px Inter,Arial';ctx.textAlign='center';EMBED_LAYERS.divs.forEach(d=>{const[x,y]=v.px(d.lab[0],d.lab[1]);ctx.lineWidth=3;ctx.strokeStyle=v.sat?'rgba(15,35,56,.85)':'rgba(255,255,255,.9)';ctx.strokeText(d.name,x,y);ctx.fillStyle=v.sat?'#fff':'#0E2A47';ctx.fillText(d.name,x,y)})}};
  if(!cv._mdClick){cv._mdClick=1;cv.addEventListener('click',e=>{if(!im.v||!im.v.geo)return;const r=cv.getBoundingClientRect(),[lo,la]=im.v.geo(e.clientX-r.left,e.clientY-r.top),i=pieceAt(lo,la),t=$('#mdTip');if(i<0){t.style.display='none';return}
    const p=EMBED_PIECES[i],o=K.get(p[0]+'|'+mdTab(p[1])+'|'+(+p[2]));t.innerHTML=`<b>${DIVN[p[0]]||''} · Tablón ${p[1]} · Pieza ${p[2]}</b><br>${o?`${o.r.est}${o.r.auto?' (según la fecha programada)':''} · ${fmt(o.r.ac)} ac · ${coDF(o.r.fecha)}${o.r.emp?' · '+o.r.emp:''}<br>${xesc(o.r.clase)} · ${xesc(o.r.vr)}`:'Fuera del programa de madurante'}`;t.style.left=Math.min(e.clientX-r.left+12,r.width-230)+'px';t.style.top=(e.clientY-r.top+12)+'px';t.style.display='block'})}
  const key=MD.div||'all';if(im._vkey!==key){const sel=MD.div?EMBED_PIECES.filter(p=>p[0]===+MD.div):[],bb=bboxPts(sel.length?sel.flatMap(p=>p[3]):EMBED_LAYERS.mask.flatMap(p=>p[0]));if(im.fit(bb,im.H||undefined))im._vkey=key}
  im.render()}
