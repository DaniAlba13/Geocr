/* ================= FLOTA JOHN DEERE · tablero interactivo (filtros cruzados al estilo Power BI) =================
   Datos: /api/flota (máquinas con su última lectura + lecturas diarias), sincronizado cada hora desde John Deere. */
const FL={d:null,per:7,q:'',f:{div:new Set(),tipo:new Set(),est:new Set()},sel:null,cos:false,zm:{z:1},view:null,pts:[],cargando:false,orden:{k:'senal',d:-1}};
const FL_CFG=(()=>{try{return Object.assign({pr:null,idl:3,srv:250,x:0.4,u:'gal'},JSON.parse(localStorage.getItem('agroap-fl-cfg')||'{}'))}catch(e){return{pr:null,idl:3,srv:250}}})();
/* unidad de combustible: galones por defecto (lo que se usa en campo), litros opcional */
const GAL_L=3.785,flU=()=>FL_CFG.u==='L'?'L':'gal',flV=L=>FL_CFG.u==='L'?L:L/GAL_L,flVf=(L,d=0)=>fmt(flV(L),d)+' '+flU();
const FLC={on:'#1F9D55',off:'#0070C9',rep:'#3B82C4',sinr:'#E5484D',sint:'#A3AEBB',ral:'#F2A900',nav:'#0E2A47'};
const flSenal=m=>{const f=m.f_pos||m.f_horas||m.f_motor;return f?new Date(f):null};
const flEst=m=>{const f=flSenal(m);if(m.sin_iso||!f)return'Sin telemetría';if((Date.now()-f)/36e5>24)return'Sin reportar';return m.motor===true?'Encendida':m.motor===false?'Apagada':'Reportando'};
const FL_EC={'Encendida':FLC.on,'Apagada':FLC.off,'Reportando':FLC.rep,'Sin reportar':FLC.sinr,'Sin telemetría':FLC.sint};
const flTipo=m=>{if(m._t)return m._t;const t=String(m.tipo||''),hp=(t.match(/(\d+)\s*Hp\s*(?:To\s*Under\s*(\d+)|And\s*Above)/i)||[]),r=hp[1]?(hp[2]?` ${hp[1]}–${hp[2]} HP`:` ≥ ${hp[1]} HP`):'';let o;
  if(/combine|harvest|cosech/i.test(t+' '+(m.modelo||''))||/^CH\d/i.test(m.modelo||''))o='Cosechadora';else if(/sprayer|pulveri|fumig/i.test(t))o='Fumigadora';
  else if(/tractor/i.test(t))o=(/four|4wd|track/i.test(t)?'Tractor 4WD':'Tractor')+r;else if(/loader|cargador/i.test(t))o='Cargador';else if(/excavat/i.test(t))o='Excavadora';else if(/grader|motonivel/i.test(t))o='Motoniveladora';
  else o=t||(/^\d+[A-Z]/.test(m.modelo||'')?'Tractor':'Otro');return m._t=o};
/* división según la última posición; si la máquina está fuera (en tránsito, en un camino), se asigna la división más cercana */
const flDiv=m=>{if(m._d!==undefined)return m._d;if(m.lat==null||m.lon==null)return m._d='Sin ubicación';const d=EMBED_LAYERS.divs.find(d=>pip(m.lon,m.lat,d.polys));if(d)return m._d=d.name;
  const[E,N]=llToUtm(m.lon,m.lat);let best=null,bd=Infinity;EMBED_LAYERS.divs.forEach(dv=>{for(const p of dv.polys)for(const r of p){let a=llToUtm(r[0][0],r[0][1]);for(let i=1;i<r.length;i++){const b=llToUtm(r[i][0],r[i][1]),dx=b[0]-a[0],dy=b[1]-a[1],L=dx*dx+dy*dy,t=L?Math.max(0,Math.min(1,((E-a[0])*dx+(N-a[1])*dy)/L)):0,x=a[0]+t*dx-E,y=a[1]+t*dy-N,q=x*x+y*y;if(q<bd){bd=q;best=dv.name}a=b}}});
  m._fuera=Math.sqrt(bd);return m._d=best||'Sin ubicación'};
const flH=h=>h==null||!isFinite(h)?'–':fmt(h,1);
const flFecha=f=>f?f.toLocaleString('es-DO',{day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit'}):'–';
async function flCargar(fresco){if(FL.cargando)return;FL.cargando=true;fetch('/api/flota/pos?dias=7',{cache:'no-store'}).then(r=>r.ok?r.json():null).then(p=>{if(p){FL.pos=p;flDraw()}}).catch(()=>{});
  try{const r=await fetch('/api/flota?dias='+(FL.dc=FL.per>30?185:35)+'&carga='+(+FL_CFG.x||0.4)+(fresco?'&fresco=1':''),{cache:'no-store'});if(!r.ok)throw new Error(r.status===401?'Entra a la plataforma para ver la flota.':'No se pudo leer la flota ('+r.status+').');FL.d=await r.json();flDraw()}
  catch(e){$('#flSt').innerHTML=`<span class="fl-err">${xesc(e.message)}</span>`}finally{FL.cargando=false}}
/* ---- filtros: cada visual filtra por todos los filtros menos el propio (filtro cruzado) ---- */
function flPasa(m,salvo){const F=FL.f,q=FL.q.toLowerCase();
  if(salvo!=='div'&&F.div.size&&!F.div.has(flDiv(m)))return false;if(salvo!=='tipo'&&F.tipo.size&&!F.tipo.has(flTipo(m)))return false;if(salvo!=='est'&&F.est.size&&!F.est.has(flEst(m)))return false;
  if(FL.cos&&!flEsCos(m))return false;
  if(q&&![m.nombre,m.modelo,m.serie,m.pin,m.id,flTipo(m)].join(' ').toLowerCase().includes(q))return false;return true}
const flTog=(k,v)=>{const S=FL.f[k];S.has(v)?S.delete(v):S.add(v);FL.sel=null;flDraw()};
function flRango(off){const fin=Date.now()-4*36e5-off*FL.per*864e5,a=new Date(fin-(FL.per-1)*864e5).toISOString().slice(0,10),b=new Date(fin).toISOString().slice(0,10);return[a,b]}
/* consumo del día: el de la telemetría si John Deere lo envía; si no, el estimado del servidor (bajada del % de tanque × capacidad, o horas × consumo típico del modelo) */
const flC=r=>r.comb>0?r.comb:(r.comb24>0?r.comb24:(r.comb_est>0?r.comb_est:0));
function flAgg(ids,[a,b]){const R=FL.d.dia.filter(r=>ids.has(r.id)&&r.fecha>=a&&r.fecha<=b),s=k=>R.reduce((t,r)=>t+(r[k]||0),0);return{R,h:s('horas'),hr:R.reduce((t,r)=>t+(r.hist?0:(r.horas||0)),0),i:s('ralenti'),c:R.reduce((t,r)=>t+flC(r),0)}}
const flDelta=(v,p)=>!p||!isFinite(v)?'':`<span class="fl-dl ${v>=p?'up':'dn'}">${v>=p?'▲':'▼'} ${fmt(Math.abs(v-p)/p*100,0)} %</span>`;
/* ---------- dibujo ---------- */
function flDraw(){if(!FL.d||!$('#s-flota').classList.contains('on'))return;const D=FL.d,E=D.estado;
  $('#flSt').innerHTML=E?(E.ok?`<i class="fl-live"></i>Actualizado ${flFecha(new Date(E.upd))} · ${fmt(E.n_iso)} con telemetría · ${fmt(E.n_eq)} equipos en Operations Center`:`<span class="fl-err">Falló la última sincronización: ${xesc(E.error||'')}</span>`):'Sin datos todavía: dale "Sincronizar".';
  const M=D.maq.filter(m=>flPasa(m)),ids=new Set(M.map(m=>m.id)),A=flAgg(ids,flRango(0)),P=flAgg(ids,flRango(1));
  const act=[...FL.f.div].map(v=>['div',v]).concat([...FL.f.tipo].map(v=>['tipo',v]),[...FL.f.est].map(v=>['est',v]),FL.q&&FL.q.trim()?[['q','Búsqueda: '+FL.q.trim()]]:[]);$('#flQx').hidden=!FL.q;
  $('#flAct').innerHTML=act.length?act.map(([k,v])=>`<button class="fl-chip on" data-k="${k}" data-v="${xesc(v)}">${xesc(v)} ✕</button>`).join('')+`<button class="fl-clr" id="flClr">Limpiar filtros</button>`:'<span class="fl-hint">Haz clic en cualquier gráfico para filtrar todo el tablero.</span>';
  $$('#flAct .fl-chip').forEach(b=>b.onclick=()=>{if(b.dataset.k==='q'){FL.q='';$('#flQ').value='';flDraw()}else flTog(b.dataset.k,b.dataset.v)});if($('#flClr'))$('#flClr').onclick=()=>{Object.values(FL.f).forEach(S=>S.clear());FL.q='';$('#flQ').value='';flDraw()};
  const rep=M.filter(m=>['Encendida','Apagada','Reportando'].includes(flEst(m))).length,dias=FL.per,act7=new Set(A.R.filter(r=>r.horas>0).map(r=>r.id)).size,md=A.R.filter(r=>r.horas>0).length;
  const spark=k=>{const L=[];for(let i=13;i>=0;i--){const f=new Date(Date.now()-4*36e5-i*864e5).toISOString().slice(0,10);L.push(FL.d.dia.filter(r=>ids.has(r.id)&&r.fecha===f).reduce((t,r)=>t+(k==='comb'?flC(r):(r[k]||0)),0))}return flSpark(L)};
  const K=[['Máquinas reportando',`${fmt(rep)}<small> / ${fmt(M.length)}</small>`,`${fmt(M.filter(m=>flEst(m)==='Sin reportar').length)} sin reportar más de 24 h`,''],
    ['Horas de motor',fmt(A.h,0),`${dias===1?'hoy':'últimos '+dias+' días'} ${flDelta(A.h,P.h)}`,spark('horas')],
    ['Promedio diario por máquina',md?fmt(A.h/md,1)+' h':'–',`horas de motor en los días que trabajó · ${fmt(act7)} máquinas trabajaron`,''],
    ['Ralentí',A.h?fmt(A.i/(A.hr||A.h)*100,0)+' %':'–','motor encendido sin trabajar',spark('ralenti')],
    ['Combustible estimado',A.c?flVf(A.c):'–',A.h&&A.c?flVf(A.c/A.h,1)+' por hora de motor':'por nivel de tanque u horas de motor',spark('comb')]];
  $('#flKpis').innerHTML=K.slice(0,3).map(([t,v,s,g],i)=>`<div class="fl-k k${i+1}"><div class="fl-kt">${t}</div><div class="fl-kv">${v}</div><div class="fl-ks">${s}</div>${g}</div>`).join('');
  {const tot=A.R.length,w=A.R.filter(r=>r.horas>0).length,u=tot?w/tot*100:null;$('#flGs').textContent=FL.per===1?'hoy':`últimos ${FL.per} días`;
    $('#flGauge').innerHTML=flGauge(u,tot?`${fmt(w)} de ${fmt(tot)} días-máquina con horas`:'se calcula con las lecturas diarias')+`<div class="fl-gx"><div><small>Ralentí</small><b style="color:${A.h&&A.i/(A.hr||A.h)>.3?'#FF8A8A':A.h&&A.i/(A.hr||A.h)>.2?'#FFD166':'#7CF2B0'}">${A.h?fmt(A.i/(A.hr||A.h)*100,0)+' %':'–'}</b></div><div><small>Combustible est. ${FL.per===1?'hoy':FL.per+' días'}</small><b>${A.c?flVf(A.c):'–'}</b></div>${(()=>{const hoy=new Date(Date.now()-4*36e5).toISOString().slice(0,10),pd=new Map();A.R.forEach(r=>pd.set(r.fecha,(pd.get(r.fecha)||0)+flC(r)));const fs=[...pd.keys()].filter(f=>pd.get(f)>0).sort(),ul=fs[fs.length-1],dm=fs.length?fs.reduce((t,f)=>t+pd.get(f),0)/fs.length:0;
      return`<div><small>${ul&&ul!==hoy?'Consumo del '+ul.slice(8,10)+'/'+ul.slice(5,7):'Consumo de hoy'}</small><b>${ul?flVf(pd.get(ul)):'–'}</b></div><div><small>Promedio diario</small><b>${fs.length?flVf(dm):'–'}</b><small style="text-transform:none;letter-spacing:0;font-weight:500;margin-top:2px">${fs.length?'en '+fs.length+(fs.length===1?' día':' días')+' con datos':'sin datos todavía'}</small></div>`})()}</div>`}
  const est=['Encendida','Apagada','Reportando','Sin reportar','Sin telemetría'].map(e=>[e,D.maq.filter(m=>flPasa(m,'est')&&flEst(m)===e).length,FL_EC[e]]).filter(x=>x[1]);
  flDonut($('#flEst'),est,FL.f.est,v=>flTog('est',v),fmt(est.reduce((t,x)=>t+x[1],0)),'máquinas');
  const cnt=(k,fn)=>{const g=new Map();D.maq.filter(m=>flPasa(m,k)).forEach(m=>{const v=fn(m);g.set(v,(g.get(v)||0)+1)});return[...g.entries()].sort((a,b)=>b[1]-a[1])};
  flHB($('#flDiv'),cnt('div',flDiv),FL.f.div,v=>flTog('div',v),v=>fmt(v));
  const nd=Math.max(14,FL.per),dd=[];for(let i=nd-1;i>=0;i--){const f=new Date(Date.now()-4*36e5-i*864e5).toISOString().slice(0,10),R=FL.d.dia.filter(r=>ids.has(r.id)&&r.fecha===f);
    const h=R.reduce((t,r)=>t+(r.horas||0),0),ii=R.reduce((t,r)=>t+(r.ralenti||0),0);dd.push({f,t:Math.max(h-ii,0),i:ii,n:R.filter(r=>r.horas>0).length})}
  flCols($('#flDia'),dd);
  const dc=dd.map(d=>{const R=FL.d.dia.filter(r=>ids.has(r.id)&&r.fecha===d.f);return{f:d.f,c:R.reduce((t,r)=>t+flC(r),0),h:d.t+d.i}});flComb($('#flComb'),dc,M);
  const pm=new Map();A.R.forEach(r=>{const o=pm.get(r.id)||{h:0,hr:0,i:0,c:0};o.h+=r.horas||0;if(!r.hist)o.hr+=r.horas||0;o.i+=r.ralenti||0;o.c+=flC(r);pm.set(r.id,o)});const byId=new Map(D.maq.map(m=>[m.id,m]));
  {const g=new Map(),cn=new Map();D.maq.filter(m=>flPasa(m,'tipo')).forEach(m=>{const t=flTipo(m);cn.set(t,(cn.get(t)||0)+1)});
    FL.d.dia.forEach(r=>{const m=byId.get(r.id);if(!m||!flPasa(m,'tipo'))return;const[a,b]=flRango(0);if(r.fecha<a||r.fecha>b)return;const t=flTipo(m),o=g.get(t)||{h:0,i:0};o.h+=r.horas||0;o.i+=r.ralenti||0;g.set(t,o)});
    const L=[...cn.keys()].map(t=>[t,(g.get(t)||{h:0}).h,(g.get(t)||{i:0}).i,cn.get(t)]).sort((a,b)=>b[1]-a[1]||b[3]-a[3]).slice(0,10),mx=Math.max(...L.map(x=>x[1]),1);
    $('#flTipoCh').innerHTML=L.map(([t,h,i,n])=>`<button class="fl-hb fl-hb2${FL.f.tipo.size&&!FL.f.tipo.has(t)?' dim':''}${FL.f.tipo.has(t)?' on':''}" data-v="${xesc(t)}"><span>${xesc(t)}<small>${fmt(n)} máquinas</small></span><i><em style="width:${h/mx*100}%"></em><em class="r" style="width:${i/mx*100}%"></em></i><b>${h?fmt(h,0)+' h':'–'}<small>${h&&i?'ralentí '+fmt(i/h*100,0)+' %':''}</small></b></button>`).join('')||'<div class="fl-empty">Sin datos</div>';
    $$('#flTipoCh .fl-hb').forEach(e=>e.onclick=()=>flTog('tipo',e.dataset.v))}
  const top=[...pm.entries()].filter(x=>x[1].h>0).sort((a,b)=>b[1].h-a[1].h).slice(0,10);
  $('#flTop').innerHTML=top.length?top.map(([id,o],i)=>{const m=byId.get(id),mx=top[0][1].h,ri=o.h?o.i/(o.hr||o.h):0;return`<div class="fl-tr${FL.sel===id?' sel':''}" data-id="${xesc(id)}"><span class="fl-tn">${i+1}</span><span class="fl-tl"><b>${xesc(m?m.nombre:id)}</b><small>${xesc(m?flTipo(m):'')}</small></span><span class="fl-tb"><i style="width:${o.h/mx*100}%;background:${ri>.3?FLC.sinr:ri>.2?FLC.ral:FLC.off}"></i></span><span class="fl-tv">${fmt(o.h,1)} h<small>${o.i?'ralentí '+fmt(ri*100,0)+' %':''}</small></span></div>`}).join(''):'<div class="fl-empty">Las horas trabajadas aparecen desde la segunda sincronización: cada hora se compara la lectura nueva con la anterior.</div>';
  $$('#flTop .fl-tr').forEach(e=>e.onclick=()=>flSel(e.dataset.id));
  const al=[];M.forEach(m=>{const e=flEst(m);if(e==='Sin reportar')al.push([3,FLC.sinr,'Sin reportar',m,`última señal ${flFecha(flSenal(m))}`]);if(m.comb_pct!=null&&m.comb_pct<20&&e!=='Sin telemetría')al.push([2,FLC.ral,'Tanque bajo',m,`${fmt(m.comb_pct,0)} % de combustible`]);
    if(m.def_pct!=null&&m.def_pct<15)al.push([2,FLC.ral,'DEF bajo',m,`${fmt(m.def_pct,0)} % de DEF`]);const o=pm.get(m.id);if(o&&o.h>=4&&o.i/(o.hr||o.h)>.35)al.push([1,FLC.ral,'Ralentí alto',m,`${fmt(o.i/(o.hr||o.h)*100,0)} % del tiempo encendida`]);
    {const[pa,pb]=flRango(0),jd=flJdDe(m.id,pa,pb).filter(x=>flJdSev(x.color)[0]==='crit');if(jd.length)al.push([3,FLC.sinr,'Falla John Deere',m,`${jd.length} código${jd.length>1?'s':''}: ${jd[0].descr||jd[0].cod}`])}});
  al.sort((a,b)=>b[0]-a[0]);$('#flAlN').textContent=al.length;
  $('#flAl').innerHTML=al.length?al.slice(0,40).map(([,c,t,m,d])=>`<div class="fl-al" data-id="${xesc(m.id)}"><i style="background:${c}"></i><span><b>${t}</b> · ${xesc(m.nombre||m.id)}<small>${xesc(flTipo(m))} · ${d}</small></span></div>`).join(''):'<div class="fl-empty">Sin alertas con los filtros actuales.</div>';
  $$('#flAl .fl-al').forEach(e=>e.onclick=()=>flSel(e.dataset.id));
  flExtra(M,ids,A,pm,byId);flTabla(M,pm);flDet();flCosDraw(M)}
/* ---------- visuales SVG ---------- */
function flGauge(v,sub){const W=260,H=160,cx=130,cy=138,R=104,a=t=>Math.PI*(1-t),P=(r,t)=>`${(cx+r*Math.cos(a(t))).toFixed(1)},${(cy-r*Math.sin(a(t))).toFixed(1)}`;
  const seg=(t0,t1,c)=>`<path d="M${P(R,t0)} A${R},${R} 0 0 1 ${P(R,t1)}" stroke="${c}" stroke-width="20" fill="none"/>`;
  const C=[['#E5484D',0,.2],['#F97316',.2,.4],['#F2A900',.4,.6],['#A3E635',.6,.8],['#22C55E',.8,1]];let h=C.map(([c,a0,a1])=>seg(a0+.004,a1-.004,c)).join('');
  for(let i=0;i<=10;i++){const t=i/10;h+=`<line x1="${P(R-16,t).split(',')[0]}" y1="${P(R-16,t).split(',')[1]}" x2="${P(R-22,t).split(',')[0]}" y2="${P(R-22,t).split(',')[1]}" stroke="rgba(255,255,255,.35)" stroke-width="1.5"/>`}
  if(v!=null){const t=Math.max(0,Math.min(1,v/100));h+=`<line x1="${cx}" y1="${cy}" x2="${P(R-30,t).split(',')[0]}" y2="${P(R-30,t).split(',')[1]}" stroke="#fff" stroke-width="3" stroke-linecap="round"/><circle cx="${cx}" cy="${cy}" r="7" fill="#fff"/>`}
  return`<svg viewBox="0 0 ${W} ${H}" style="width:100%;max-width:300px">${h}</svg><div style="font-size:44px;font-weight:800;color:#fff;line-height:1;margin-top:-8px">${v==null?'–':fmt(v,0)+'%'}</div><div style="font-size:12px;color:#8EA3B8;margin-top:4px">${sub}</div>`}
function flSpark(v){const W=120,H=30,mx=Math.max(...v,1e-9);if(!v.some(x=>x>0))return'';const p=v.map((x,i)=>`${(i/(v.length-1)*W).toFixed(1)},${(H-2-x/mx*(H-6)).toFixed(1)}`).join(' ');
  return`<svg class="fl-sp" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><polyline points="0,${H} ${p} ${W},${H}" fill="rgba(0,112,201,.12)" stroke="none"/><polyline points="${p}" fill="none" stroke="#0070C9" stroke-width="1.6"/></svg>`}
function flDonut(el,items,S,on,c,sub){const tot=items.reduce((t,x)=>t+x[1],0)||1,R1=74,R0=50,cx=86,cy=86;let a0=-Math.PI/2,h='';
  items.forEach(([t,n,col])=>{const a1=a0+n/tot*Math.PI*2-1e-4,lg=a1-a0>Math.PI?1:0,P=(r,a)=>`${cx+r*Math.cos(a)},${cy+r*Math.sin(a)}`,dim=S.size&&!S.has(t);
    h+=`<path class="fl-hit" data-v="${xesc(t)}" d="M${P(R1,a0)} A${R1},${R1} 0 ${lg} 1 ${P(R1,a1)} L${P(R0,a1)} A${R0},${R0} 0 ${lg} 0 ${P(R0,a0)}Z" fill="${col}" opacity="${dim?.25:1}" stroke="#fff" stroke-width="2"><title>${t}: ${fmt(n)}</title></path>`;a0=a1+1e-4});
  h+=`<text x="${cx}" y="${cy+4}" text-anchor="middle" font-size="26" font-weight="800" fill="#0E2A47">${c}</text><text x="${cx}" y="${cy+21}" text-anchor="middle" font-size="11" fill="#6B7785">${sub}</text>`;
  el.innerHTML=`<svg viewBox="0 0 172 172" class="fl-dn">${h}</svg><div class="fl-lg">${items.map(([t,n,col])=>`<button class="fl-hit${S.size&&!S.has(t)?' dim':''}" data-v="${xesc(t)}"><i style="background:${col}"></i>${t}<b>${fmt(n)}</b><small>${fmt(n/tot*100,0)} %</small></button>`).join('')}</div>`;
  el.querySelectorAll('.fl-hit').forEach(e=>e.onclick=()=>on(e.dataset.v))}
function flHB(el,items,S,on,fv){const mx=Math.max(...items.map(x=>x[1]),1);el.innerHTML=items.length?items.map(([t,v])=>`<button class="fl-hb${S.size&&!S.has(t)?' dim':''}${S.has(t)?' on':''}" data-v="${xesc(t)}"><span>${xesc(t)}</span><i><em style="width:${v/mx*100}%"></em></i><b>${fv(v)}</b></button>`).join(''):'<div class="fl-empty">Sin datos</div>';
  el.querySelectorAll('.fl-hb').forEach(e=>e.onclick=()=>on(e.dataset.v))}
function flCols(el,dd){const W=Math.max(el.clientWidth,320),H=230,L=40,B=28,T=14,mx=Math.max(...dd.map(d=>d.t+d.i),1),bw=(W-L-6)/Math.max(dd.length,1),y=v=>H-B-(H-B-T)*v/mx;let h='';
  niceBreaks(mx,4).forEach(t=>{if(t>mx)return;h+=`<line x1="${L}" x2="${W}" y1="${y(t)}" y2="${y(t)}" stroke="#EEF1F5"/><text x="${L-6}" y="${y(t)+4}" font-size="10" text-anchor="end" fill="#6B7785">${fmt(t)}</text>`});
  dd.forEach((d,i)=>{const x=L+i*bw+3,w=Math.max(bw-6,2),ht=(H-B-T)*d.t/mx,hi=(H-B-T)*d.i/mx;
    h+=`<g class="fl-col"><rect x="${x}" y="${y(d.t+d.i)}" width="${w}" height="${hi}" rx="2" fill="${FLC.ral}"/><rect x="${x}" y="${y(d.t)}" width="${w}" height="${ht}" rx="2" fill="#0070C9"/><rect x="${x-3}" y="${T}" width="${bw}" height="${H-B-T}" fill="transparent"><title>${d.f.slice(8,10)}/${d.f.slice(5,7)}: ${fmt(d.t+d.i,1)} h de motor · ${fmt(d.i,1)} h en ralentí · ${d.n} máquinas</title></rect></g>`;
    if(dd.length<=16||i%2===0)h+=`<text x="${x+w/2}" y="${H-B+14}" font-size="10" text-anchor="middle" fill="#6B7785">${+d.f.slice(8,10)}</text>`});
  if(!dd.some(d=>d.t+d.i>0))h+=`<text x="${(L+W)/2}" y="${H/2}" text-anchor="middle" font-size="12" fill="#6B7785">Las horas por día aparecen desde la segunda sincronización</text>`;
  el.innerHTML=`<svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}">${h}</svg><div class="fl-lgh"><span><i style="background:#0070C9"></i>Trabajando</span><span><i style="background:${FLC.ral}"></i>Ralentí</span></div>`}
function flComb(el,dc,M){
  if(!dc.some(d=>d.c>0)){const n=(M||[]).length,a=(M||[]).filter(m=>m.comb!=null||m.comb24!=null).length,t=(M||[]).filter(m=>m.comb_pct!=null).length;
    el.innerHTML=`<div class="fl-empty"><b>Todavía no hay consumo de combustible para mostrar</b><span>Este gráfico suma el combustible que gasta la flota cada día. Se estima con la bajada del nivel de tanque o con las horas de motor de cada máquina; aparecerá en cuanto haya horas trabajadas en el período${t?` (${fmt(t)} de ${fmt(n)} máquinas reportan nivel de tanque)`:''}.</span></div>`;return}
  dc=dc.map(d=>({...d,c:flV(d.c)}));const U=flU();let k=dc.findIndex(d=>d.c>0);k=Math.max(0,Math.min(k,dc.length-7));dc=dc.slice(k);
  const W=Math.max(el.clientWidth,280),H=220,L=44,R=12,B=30,T=22,mx=Math.max(...dc.map(d=>d.c),1)*1.08,bw=(W-L-R)/dc.length,y=v=>H-B-(H-B-T)*v/mx;let h='';
  niceBreaks(mx,4).forEach(t=>{if(t>mx)return;h+=`<line x1="${L}" x2="${W-R}" y1="${y(t)}" y2="${y(t)}" stroke="#1E3247"/><text x="${L-6}" y="${y(t)+4}" font-size="10" text-anchor="end" fill="#7F95AB">${fmt(t)}</text>`});
  dc.forEach((d,i)=>{const x=L+i*bw+bw*.15,w=Math.max(bw*.7,3),lh=d.c>0&&d.h>0?d.c/d.h:null;
    if(d.c>0){h+=`<rect x="${x}" y="${y(d.c)}" width="${w}" height="${H-B-y(d.c)}" rx="3" fill="#1F9D55"><title>${d.f.slice(8,10)}/${d.f.slice(5,7)}: ${fmt(d.c,0)} ${U}${lh!=null?' · '+fmt(lh,1)+' '+U+' por hora de motor':''}</title></rect>`;
      if(bw>=30)h+=`<text x="${x+w/2}" y="${y(d.c)-6}" font-size="11" font-weight="700" text-anchor="middle" fill="#E8F0F8">${fmt(d.c,0)}</text>`}
    else h+=`<text x="${x+w/2}" y="${H-B-6}" font-size="10" text-anchor="middle" fill="#4F6378">sin dato</text>`.repeat(bw>=40?1:0);
    const st=Math.ceil((bw>=34?34:20)/bw);if(i%st===0)h+=`<text x="${x+w/2}" y="${H-B+16}" font-size="10" text-anchor="middle" fill="#7F95AB">${+d.f.slice(8,10)}${bw>=34?'/'+(+d.f.slice(5,7)):''}</text>`});
  const C=dc.filter(d=>d.c>0),tot=C.reduce((t,d)=>t+d.c,0),hh=C.reduce((t,d)=>t+d.h,0);
  const ids=new Set((M||[]).map(m=>m.id)),f0=dc[0].f,f1=dc[dc.length-1].f,cm={telemetria:0,tanque:0,horas:0};FL.d.dia.forEach(r=>{if(ids.has(r.id)&&r.fecha>=f0&&r.fecha<=f1&&flC(r)>0)cm[r.comb_met||'telemetria']=(cm[r.comb_met||'telemetria']||0)+flC(r)});const ct=cm.telemetria+cm.tanque+cm.horas||1,pc=v=>fmt(v/ct*100,0)+' %';
  el.innerHTML=`<div class="fl-cres"><div><small>Promedio por día</small><b>${fmt(tot/C.length,0)} ${U}</b></div><div><small>Por hora de motor</small><b>${hh?fmt(tot/hh,1)+' '+U+'/h':'–'}</b></div><div><small>Días con datos</small><b>${C.length}</b></div></div><svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" role="img" aria-label="Combustible por día">${h}</svg><p class="fl-nota">Consumo <b>estimado</b> (1 galón = 3.785 litros): John Deere no envía el combustible usado de esta flota. ${cm.tanque?`${pc(cm.tanque)} sale de la bajada del nivel de tanque × capacidad del tanque del modelo; `:''}${cm.horas?`${pc(cm.horas)} de las horas de motor con la ecuación estándar ASABE D497 (consumo según la potencia del modelo y una carga media del ${fmt((+FL_CFG.x||0.4)*100,0)} %, ajustable en ⚙; el ralentí se cuenta aparte, con mucho menos consumo)`:''}${cm.telemetria?`; ${pc(cm.telemetria)} reportado por la telemetría`:''}.</p>`}
/* ---------- utilización, horario, costo del ralentí, servicio y paradas ---------- */
function flExtra(M,ids,A,pm,byId){const D=FL.d,hoy=new Date(Date.now()-4*36e5).toISOString().slice(0,10);
  /* utilización diaria: máquinas con horas / máquinas con lectura ese día */
  const nd=Math.max(14,FL.per),U=[];for(let i=nd-1;i>=0;i--){const f=new Date(Date.now()-4*36e5-i*864e5).toISOString().slice(0,10),R=D.dia.filter(r=>ids.has(r.id)&&r.fecha===f),w=R.filter(r=>r.horas>0).length;U.push({f,v:R.length>=3?w/R.length*100:null,w,n:R.length,hi:R.length&&R.every(r=>r.hist)})}
  {const el=$('#flUti'),W=Math.max(el.clientWidth,300),H=U.some(u=>u.hi&&u.n)?208:190,L=36,B=26,T=12,bw=(W-L-6)/U.length,y=v=>H-B-(H-B-T)*v/100;let h='';[0,25,50,75,100].forEach(t=>{h+=`<line x1="${L}" x2="${W}" y1="${y(t)}" y2="${y(t)}" stroke="#EEF1F5"/><text x="${L-6}" y="${y(t)+4}" font-size="10" text-anchor="end" fill="#6B7785">${t}%</text>`});
    const pts=U.map((u,i)=>u.v==null?null:[L+i*bw+bw/2,y(u.v),u]).filter(Boolean);if(pts.length>1)h+=`<polygon points="${pts[0][0]},${y(0)} ${pts.map(p=>p[0]+','+p[1]).join(' ')} ${pts[pts.length-1][0]},${y(0)}" fill="rgba(0,112,201,.10)"/><polyline points="${pts.map(p=>p[0]+','+p[1]).join(' ')}" fill="none" stroke="#0070C9" stroke-width="2.2"/>`;
    pts.forEach(([x,yy,u])=>{h+=`<circle cx="${x}" cy="${yy}" r="3.4" fill="${u.hi?'#8FA3B8':'#fff'}" stroke="${u.hi?'#8FA3B8':'#0070C9'}" stroke-width="2"><title>${u.f.slice(8,10)}/${u.f.slice(5,7)}: ${fmt(u.v,0)} % · ${u.w} de ${u.n} máquinas trabajaron${u.hi?' (historial John Deere: solo las máquinas con historial ya cargado)':''}</title></circle>`});
    {const hn=U.filter(u=>u.hi&&u.n);if(hn.length)h+=`<text x="${L}" y="${H-1}" font-size="10" fill="#8FA3B8">● gris: historial John Deere (${Math.max(...hn.map(u=>u.n))} máquinas cargadas hasta ahora)</text>`}
    U.forEach((u,i)=>{if(U.length<=16||i%2===0)h+=`<text x="${L+i*bw+bw/2}" y="${H-B+14}" font-size="10" text-anchor="middle" fill="#6B7785">${+u.f.slice(8,10)}</text>`});
    if(!pts.some(p=>p[2].w))h+=`<text x="${(L+W)/2}" y="${H/2}" text-anchor="middle" font-size="12" fill="#6B7785">Se llena con las lecturas de cada día</text>`;el.innerHTML=`<svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}">${h}</svg>`}
  /* mapa de calor día × hora con las lecturas horarias */
  if(FL.pos){const G=Array.from({length:7},()=>new Array(24).fill(0)),prev=new Map();FL.pos.forEach(o=>{if(!ids.has(o.id))return;const p=prev.get(o.id);prev.set(o.id,o);if(!p||o.horas==null||p.horas==null)return;const dh=o.horas-p.horas,dt=(new Date(o.ts)-new Date(p.ts))/36e5;if(!(dh>0)||dt<=0||dt>3||dh>dt*1.05+.05)return;
      const t=new Date(new Date(o.ts).getTime()-4*36e5),d=(t.getUTCDay()+6)%7,hr=t.getUTCHours();G[d][hr]+=dh});const mx=Math.max(...G.flat(),1e-9),DS=['Lun','Mar','Mié','Jue','Vie','Sáb','Dom'];
    $('#flHeat').innerHTML=G.flat().some(v=>v>0)?`<div class="fl-hm"><span></span>${Array.from({length:24},(_,h)=>`<em>${h%3===0?h:''}</em>`).join('')}${G.map((r,d)=>`<span>${DS[d]}</span>${r.map((v,h)=>`<i style="background:${v?`rgba(0,112,201,${(.12+.88*v/mx).toFixed(2)})`:'#EEF2F6'}" title="${DS[d]} ${h}:00 · ${fmt(v,1)} h de motor"></i>`).join('')}`).join('')}</div><div class="fl-lgh" style="margin-top:8px"><span>Más claro = menos horas · más oscuro = más horas de motor en esa hora</span></div>`:'<div class="fl-empty">Se arma con las lecturas de cada hora; en uno o dos días ya se ve el patrón de trabajo de la flota.</div>'}
  else $('#flHeat').innerHTML='<div class="fl-empty">Cargando lecturas por hora…</div>';
  /* costo del ralentí */
  {const ES=new Map(FL.d.maq.map(m=>[m.id,m.espec])),L=A.R.reduce((t,r)=>{const e=ES.get(r.id);return t+Math.min(r.ralenti||0,r.horas||0)*(e?e.lh_ral:2.5)},0),gal=L/3.785,pr=+FL_CFG.pr||0;$('#flCost').innerHTML=A.i?`<div class="fl-big">${fmt(A.i,A.i<10?1:0)} h<small> en ralentí</small></div>
      <div class="fl-cl"><span>Combustible estimado en ralentí</span><b>${FL_CFG.u==='L'?fmt(L,0)+' L · '+fmt(gal,0)+' gal':fmt(gal,0)+' gal · '+fmt(L,0)+' L'}</b><span>Costo estimado</span><b>${pr?'RD$ '+fmt(gal*pr,0):'<a href="#" id="flPrL">pon el precio del gasoil</a>'}</b><span>Ralentí sobre horas de motor</span><b>${fmt(A.h?A.i/(A.hr||A.h)*100:0,0)} %</b></div>
      <p class="note" style="margin-top:8px">Estimado con el consumo en ralentí de cada modelo (≈ ${flVf(A.i?L/A.i:0,1)}/h en promedio: ${FL_CFG.u==='L'?'de 1.5 a 3 L/h en tractores y unos 5 L/h en cosechadoras':'de 0.4 a 0.8 gal/h en tractores y unos 1.3 gal/h en cosechadoras'}).</p>`:'<div class="fl-empty">El costo se calcula cuando la telemetría reporta horas de ralentí.</div>';
    const pl=$('#flPrL');if(pl)pl.onclick=e=>{e.preventDefault();$('#flCfg').hidden=false;$('#flPr').focus()}}
  /* próximo servicio por horas de motor */
  {const S=+FL_CFG.srv||250,L=M.filter(m=>m.horas!=null&&!m.sin_iso).map(m=>({m,f:S-(m.horas%S)})).filter(x=>x.f<=S*.1).sort((a,b)=>a.f-b.f);$('#flMtN').textContent=L.length;$('#flMtS').textContent=`cada ${fmt(S)} h · faltan ≤ ${fmt(S*.1)} h`;
    $('#flMt').innerHTML=L.length?L.slice(0,40).map(({m,f})=>`<div class="fl-al" data-id="${xesc(m.id)}"><i style="background:${f<=S*.03?FLC.sinr:FLC.ral}"></i><span><b>${xesc(m.nombre||m.id)}</b> · faltan ${fmt(f,0)} h<small>${xesc(flTipo(m))} · ${flH(m.horas)} h · servicio a las ${fmt(Math.ceil(m.horas/S)*S)} h</small></span></div>`).join(''):`<div class="fl-empty">Ninguna máquina a menos de ${fmt(S*.1)} h de su servicio.</div>`}
  /* paradas: reportan, pero sin horas en los últimos 3 días */
  {const lim=new Date(Date.now()-4*36e5-2*864e5).toISOString().slice(0,10),L=M.filter(m=>['Reportando','Apagada','Encendida'].includes(flEst(m))).filter(m=>{const R=D.dia.filter(r=>r.id===m.id&&r.fecha>=lim);return R.length>=2&&!R.some(r=>r.horas>0)});
    $('#flPaN').textContent=L.length;$('#flPa').innerHTML=L.length?L.slice(0,40).map(m=>`<div class="fl-al" data-id="${xesc(m.id)}"><i style="background:${FLC.sint}"></i><span><b>${xesc(m.nombre||m.id)}</b><small>${xesc(flTipo(m))} · ${xesc(flDiv(m))} · ${flH(m.horas)} h</small></span></div>`).join(''):'<div class="fl-empty">Se identifican después de 3 días de lecturas.</div>'}
  $$('#flMt .fl-al,#flPa .fl-al').forEach(e=>e.onclick=()=>flSel(e.dataset.id))}
/* ---------- mapa (ya no se muestra en el tablero; se conserva por si se usa en Avance de cosecha) ---------- */
function flMapa(cv,T){const W=T?T.W:Math.max(cv.parentElement.clientWidth,500),H=Math.round(W*.66),dpr=T?1:(window.devicePixelRatio||1);cv.width=W*dpr;cv.height=H*dpr;if(!T)cv.style.height=H+'px';
  const ctx=cv.getContext('2d');ctx.setTransform(dpr,0,0,dpr,0,0);ctx.fillStyle='#F4F7FA';ctx.fillRect(0,0,W,H);const F={x:0,y:0,w:W,h:H},clip=EMBED_LAYERS.mask,UT=(lo,la)=>llToUtm(lo,la);
  let bb=bboxPts(polyPts(clip).map(q=>UT(q[0],q[1])));const pd=Math.max(bb[2]-bb[0],bb[3]-bb[1])*.04;bb=[bb[0]-pd,bb[1]-pd,bb[2]+pd,bb[3]+pd];
  let sc=Math.min(F.w/(bb[2]-bb[0]),F.h/(bb[3]-bb[1])),cx=(bb[0]+bb[2])/2,cy=(bb[1]+bb[3])/2;{const v=aplicaZoom(FL.zm,F,{sc,cx,cy,bb});sc=v.sc;cx=v.cx;cy=v.cy}
  const toPx=(E,N)=>[F.x+F.w/2+(E-cx)*sc,F.y+F.h/2-(N-cy)*sc],toE=(x,y)=>[cx+(x-F.x-F.w/2)/sc,cy-(y-F.y-F.h/2)/sc],px=(lo,la)=>toPx(...UT(lo,la));
  const ring=r=>{let x0,y0;r.forEach((q,i)=>{const[x,y]=px(q[0],q[1]);if(i)ctx.lineTo(x,y);else{ctx.moveTo(x,y);x0=x;y0=y}});ctx.lineTo(x0,y0)},path=Pl=>{ctx.beginPath();for(const p of Pl)for(const r of p)ring(r)};
  EMBED_LAYERS.divs.forEach(d=>{path(d.polys);ctx.fillStyle=FL.f.div.has(d.name)?'#DCEBFA':'#FFFFFF';ctx.fill('evenodd')});
  if(FL.zm.z>2.5){ctx.beginPath();EMBED_PIECES.forEach(p=>ring(p[3]));ctx.strokeStyle='rgba(140,155,170,.35)';ctx.lineWidth=.5;ctx.stroke()}
  EMBED_LAYERS.divs.forEach(d=>{path(d.polys);ctx.strokeStyle='#B6C2CF';ctx.lineWidth=1.1;ctx.stroke()});path(clip);ctx.strokeStyle='#5B6B7C';ctx.lineWidth=1.4;ctx.stroke();
  ctx.font='700 11px Inter,Arial';ctx.textAlign='center';EMBED_LAYERS.divs.forEach(d=>{const[x,y]=px(d.lab[0],d.lab[1]);ctx.fillStyle='#9AA8B6';ctx.fillText(d.name.toUpperCase(),x,y)});
  const pts=[];FL.d.maq.forEach(m=>{if(m.lat==null||m.lon==null)return;const ok=flPasa(m),[x,y]=px(m.lon,m.lat),c=FL_EC[flEst(m)],cos=/cosech/i.test(flTipo(m)),s=FL.sel===m.id;pts.push({m,x,y});
    ctx.globalAlpha=ok?1:.15;ctx.beginPath();if(cos)ctx.rect(x-6,y-6,12,12);else ctx.arc(x,y,5.5,0,7);ctx.fillStyle=c;ctx.fill();ctx.lineWidth=s?3:1.6;ctx.strokeStyle=s?'#0E2A47':'#fff';ctx.stroke();
    if(ok&&(s||FL.zm.z>2.2)){ctx.font='600 11px Inter,Arial';ctx.textAlign='left';ctx.lineWidth=3;ctx.strokeStyle='rgba(255,255,255,.95)';ctx.strokeText(m.nombre||'',x+9,y+4);ctx.fillStyle='#0E2A47';ctx.fillText(m.nombre||'',x+9,y+4)}ctx.globalAlpha=1});
  if(!T){FL.view={toPx,toE,px,F,sc};FL.pts=pts}}
/* ---------- tabla ---------- */
function flTabla(M,pm){const o=FL.orden,val={nombre:m=>m.nombre||'',tipo:flTipo,div:flDiv,est:flEst,hacum:m=>m.horas??-1,h:m=>(pm.get(m.id)||{}).h||0,ral:m=>{const x=pm.get(m.id);return x&&x.h?x.i/x.h:-1},tq:m=>m.comb_pct??-1,senal:m=>+(flSenal(m)||0)};
  const L=M.slice().sort((a,b)=>{const x=val[o.k](a),y=val[o.k](b);return(x>y?1:x<y?-1:0)*o.d}),mxh=Math.max(...M.map(m=>(pm.get(m.id)||{}).h||0),1);
  const th=(k,t,n)=>`<th class="${n?'n':''}" data-k="${k}">${t}${o.k===k?(o.d>0?' ▲':' ▼'):''}</th>`;
  $('#flTbl').innerHTML=`<thead><tr>${th('nombre','Máquina')}${th('tipo','Tipo')}${th('div','División')}${th('est','Estado')}${th('hacum','Horas acum.',1)}${th('h','Horas periodo',1)}${th('ral','Ralentí',1)}${th('tq','Tanque',1)}${th('senal','Última señal')}</tr></thead><tbody>`+
    L.map(m=>{const x=pm.get(m.id)||{h:0,i:0},e=flEst(m),ri=x.h&&x.i?x.i/x.h:null;return`<tr data-id="${xesc(m.id)}" class="${FL.sel===m.id?'sel':''}"><td><b>${xesc(m.nombre||m.id)}</b><small>${xesc(m.modelo||'')} · ${xesc(m.pin||m.serie||'')}</small></td><td>${xesc(flTipo(m))}</td><td>${xesc(flDiv(m))}${m._fuera?`<small>en tránsito · a ${fmt(m._fuera/1000,1)} km</small>`:''}</td>
      <td><span class="fl-pill" style="--c:${FL_EC[e]}">${e}</span></td><td class="n">${flH(m.horas)}</td><td class="n"><span class="fl-db"><i style="width:${x.h/mxh*100}%"></i><b>${x.h?fmt(x.h,1):'–'}</b></span></td>
      <td class="n" style="${ri>.3?'color:#C62828;font-weight:700':''}">${ri==null?'–':fmt(ri*100,0)+' %'}</td><td class="n">${m.comb_pct==null?'–':`<span class="fl-tq"><i style="width:${m.comb_pct}%;background:${m.comb_pct<20?FLC.sinr:m.comb_pct<40?FLC.ral:FLC.on}"></i></span>${fmt(m.comb_pct,0)} %`}</td><td>${flFecha(flSenal(m))}</td></tr>`}).join('')+'</tbody>';
  $$('#flTbl th').forEach(t=>t.onclick=()=>{const k=t.dataset.k;FL.orden=o.k===k?{k,d:-o.d}:{k,d:k==='nombre'||k==='tipo'||k==='div'?1:-1};flDraw()});
  $$('#flTbl tbody tr').forEach(r=>r.onclick=()=>flSel(r.dataset.id));$('#flTn').textContent=fmt(L.length)}
/* ---------- máquina seleccionada ---------- */
function flSel(id){FL.sel=FL.sel===id?null:id;flDraw();
  if(FL.sel)$('#flDet').scrollIntoView({behavior:'smooth',block:'nearest'})}
function flDet(){const el=$('#flDet'),m=FL.sel&&FL.d.maq.find(x=>x.id===FL.sel);if(!m){el.hidden=true;return}el.hidden=false;const e=flEst(m),R=FL.d.dia.filter(r=>r.id===m.id).sort((a,b)=>a.fecha<b.fecha?-1:1).slice(-30);
  const dd=R.map(r=>({f:r.fecha,t:Math.max((r.horas||0)-(r.ralenti||0),0),i:r.ralenti||0,n:1}));
  el.innerHTML=`<div class="fl-dh"><div><span class="fl-pill" style="--c:${FL_EC[e]}">${e}</span><h3>${xesc(m.nombre||m.id)}</h3><small>${xesc(flTipo(m))} · ${xesc(m.marca||'')} ${xesc(m.modelo||'')} · ${xesc(m.pin||m.serie||'')} · ${xesc(flDiv(m))}</small></div><button class="fl-x" id="flDx" title="Cerrar">✕</button></div>
    <div class="fl-dk"><div><small>Horas de motor</small><b>${flH(m.horas)}</b></div><div><small>Ralentí acumulado</small><b>${flH(m.ralenti)}</b></div>${m.espec?`<div><small>Consumo típico (${m.espec.fuente==='ficha'?m.espec.mod+' · '+m.espec.hp+' hp':'clase ~'+m.espec.hp+' hp'})</small><b>${flVf(m.espec.lh,1)}/h</b></div>`:''}<div><small>Tanque</small><b>${m.comb_pct==null?'–':fmt(m.comb_pct,0)+' %'}</b></div><div><small>DEF</small><b>${m.def_pct==null?'–':fmt(m.def_pct,0)+' %'}</b></div><div><small>Combustible acumulado</small><b>${m.comb==null?'–':fmt(m.comb,0)+' '+(m.comb_u||'L')}</b></div><div><small>Última señal</small><b style="font-size:14px">${flFecha(flSenal(m))}</b></div></div>
    <div class="fl-dbt"><button type="button" id="flDpdf">⬇ Informe PDF de esta máquina</button><button type="button" id="flDcsv">⬇ Excel por día</button></div><div id="flDch"></div>`;flCols($('#flDch'),dd);$('#flDpdf').onclick=()=>flPdf(m.id);$('#flDcsv').onclick=()=>flCsvMaq(m.id);$('#flDx').onclick=()=>{FL.sel=null;flDraw()}}
function flInit(){if(flInit.ok)return;flInit.ok=true;
  const flQset=v=>{$('#flQ').value=v;FL.q=v;$('#flQx').hidden=!v;flDraw()};$('#flQ').oninput=()=>flQset($('#flQ').value);$('#flQ').onkeydown=e=>{if(e.key==='Escape')flQset('')};$('#flQx').onclick=()=>{flQset('');$('#flQ').focus()};
  $('#flCfgB').onclick=()=>{$('#flCfg').hidden=!$('#flCfg').hidden};$('#flPr').value=FL_CFG.pr||'';$('#flCarga').value=String(+FL_CFG.x||0.4);$('#flCarga').onchange=()=>{FL_CFG.x=+$('#flCarga').value||0.4;try{localStorage.setItem('agroap-fl-cfg',JSON.stringify(FL_CFG))}catch(e){}flCargar()};$('#flSrv').value=FL_CFG.srv;
  ['flPr','flSrv'].forEach(id=>$('#'+id).onchange=()=>{const v=x=>{x=parseFloat(String(x).replace(',','.'));return isFinite(x)&&x>0?x:null};FL_CFG.pr=v($('#flPr').value);FL_CFG.srv=v($('#flSrv').value)||250;
    try{localStorage.setItem('agroap-fl-cfg',JSON.stringify(FL_CFG))}catch(e){}flDraw()});
  const flUn=()=>$$('.fl-un button').forEach(b=>b.classList.toggle('on',b.dataset.u===(FL_CFG.u==='L'?'L':'gal')));flUn();$$('.fl-un button').forEach(b=>b.onclick=()=>{FL_CFG.u=b.dataset.u;try{localStorage.setItem('agroap-fl-cfg',JSON.stringify(FL_CFG))}catch(e){}flUn();flDraw()});
  $('#flCosB').onclick=()=>{FL.cos=!FL.cos;FL.sel=null;$('#flCosB').classList.toggle('on',FL.cos);$('#flCosB').setAttribute('aria-pressed',FL.cos);flDraw()};
  $('#flInfB').onclick=e=>{e.stopPropagation();$('#flInfM').hidden=!$('#flInfM').hidden};document.addEventListener('click',()=>{const x=$('#flInfM');if(x)x.hidden=true});
  $('#flInfPdf').onclick=()=>flPdf();$('#flInfCsv').onclick=()=>flCsvFlota();
  $$('#flPer button').forEach(b=>b.onclick=()=>{FL.per=+b.dataset.d;$$('#flPer button').forEach(x=>x.classList.toggle('on',x===b));if(FL.per>30&&(FL.dc||0)<185){$('#flSt').textContent='Cargando el historial…';flCargar()}else flDraw()});
  $('#flSync').onclick=async()=>{const b=$('#flSync');b.disabled=true;b.classList.add('spin');$('#flSt').textContent='Sincronizando con John Deere…';
    try{const r=await fetch('/api/flota/sync',{method:'POST'});const j=await r.json();if(!j.ok)throw new Error(j.error||'falló la sincronización');await flCargar(true)}catch(e){$('#flSt').innerHTML=`<span class="fl-err">${xesc(e.message)}</span>`}finally{b.disabled=false;b.classList.remove('spin')}};
  let rt;addEventListener('resize',()=>{clearTimeout(rt);rt=setTimeout(()=>{if($('#s-flota').classList.contains('on'))flDraw()},150)});
  setInterval(()=>{if($('#s-flota').classList.contains('on')&&!document.hidden)flCargar()},10*60e3)}
function flShow(){flInit();if(FL.d)flDraw();flCargar()}

/* ================= informes descargables y apartado de cosechadoras ================= */
/* alertas de diagnóstico John Deere (DTC) */
const flJdSev=c=>/RED|ROJ/i.test(c||'')?['crit','Alta']:/YEL|AMAR|ORAN/i.test(c||'')?['warn','Media']:['info','Informativa'];
const flJdDia=t=>new Date(Date.parse(t)-4*36e5).toISOString().slice(0,10);
const flJdDe=(id,a,b,L)=>(L||FL.d.alj||[]).filter(x=>x.id===id&&flJdDia(x.ultima)>=a&&flJdDia(x.primera)<=b);
const flMet=r=>(r.hist?'historial JD (sin ralentí) · ':'')+({tanque:'bajada del tanque',horas:'horas × ASABE',telemetria:'telemetría'}[r.comb_met]||'');
const flEsCos=m=>/cosech|combine|harvest|^ch\s?\d|3520/i.test([flTipo(m),m.tipo,m.modelo,m.espec&&m.espec.mod].filter(Boolean).join(' '));
const flCsvDesc=(nom,filas)=>{const q=v=>v==null?'':/[;"\n]/.test(String(v))?'"'+String(v).replace(/"/g,'""')+'"':String(v);
  const b=new Blob(['﻿'+filas.map(r=>r.map(q).join(';')).join('\r\n')],{type:'text/csv;charset=utf-8'}),a=document.createElement('a');a.href=URL.createObjectURL(b);a.download=nom;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},500)};
const flN=(v,d=1)=>v==null||!isFinite(v)?'':(+v).toFixed(d).replace('.',',');
/* datos del informe: máquinas del filtro actual (o una sola) en el período elegido, con sus alertas */
function flInfDatos(soloId,soloAl){const D=FL.d,[a,b]=flRango(0),S=+FL_CFG.srv||250,pr=+FL_CFG.pr||0,lim=new Date(Date.now()-4*36e5-2*864e5).toISOString().slice(0,10);
  const M=soloId?D.maq.filter(m=>m.id===soloId):D.maq.filter(m=>flPasa(m)),ids=new Set(M.map(m=>m.id)),P=new Map();
  D.dia.forEach(r=>{if(!ids.has(r.id)||r.fecha<a||r.fecha>b)return;const o=P.get(r.id)||{h:0,hr:0,i:0,c:0,d:0,R:[]};o.h+=r.horas||0;if(!r.hist)o.hr+=r.horas||0;o.i+=Math.min(r.ralenti||0,r.horas||0);o.c+=flC(r);if(r.horas>0)o.d++;o.R.push(r);P.set(r.id,o)});
  const filas=M.map(m=>{const o=P.get(m.id)||{h:0,hr:0,i:0,c:0,d:0,R:[]},e=flEst(m),ri=o.hr?o.i/o.hr:null,lr=m.espec?m.espec.lh_ral:2.5,ci=o.i*lr,al=[];
    if(e==='Sin reportar')al.push(['crit','Sin reportar','última señal '+flFecha(flSenal(m))]);
    if(o.hr>=4&&ri>.35)al.push(['crit','Ralentí alto',fmt(ri*100,0)+' % del tiempo encendida ('+fmt(o.i,1)+' h)']);else if(o.hr>=4&&ri>.2)al.push(['warn','Ralentí moderado',fmt(ri*100,0)+' % del tiempo encendida ('+fmt(o.i,1)+' h)']);
    if(['Reportando','Apagada','Encendida'].includes(e)){const R=D.dia.filter(r=>r.id===m.id&&r.fecha>=lim);if(R.length>=2&&!R.some(r=>r.horas>0))al.push(['warn','Parada','reporta, pero sin horas de trabajo en 3 días'])}
    if(m.comb_pct!=null&&m.comb_pct<20&&e!=='Sin telemetría')al.push(['warn','Tanque bajo',fmt(m.comb_pct,0)+' % de combustible']);
    if(m.def_pct!=null&&m.def_pct<15)al.push(['warn','DEF bajo',fmt(m.def_pct,0)+' % de DEF']);
    if(m.horas!=null&&!m.sin_iso){const f=S-(m.horas%S);if(f<=S*.1)al.push([f<=S*.03?'crit':'info','Servicio próximo','faltan '+fmt(f,0)+' h (servicio a las '+fmt(Math.ceil(m.horas/S)*S)+' h)'])}
    {const L=flJdDe(m.id,a,b,soloAl),r=L.filter(x=>flJdSev(x.color)[0]==='crit'),y=L.filter(x=>flJdSev(x.color)[0]==='warn');if(r.length)al.push(['crit','Falla John Deere',r.length+' código'+(r.length>1?'s':'')+' de gravedad alta: '+r.slice(0,2).map(x=>x.descr||x.cod).join('; ')]);if(y.length)al.push(['warn','Aviso John Deere',y.length+' código'+(y.length>1?'s':'')+' de gravedad media'])}
    return{m,div:flDiv(m),tipo:flTipo(m),est:e,jd:flJdDe(m.id,a,b,soloAl),h:o.h,i:o.i,ri,c:o.c,ci,costo:pr?ci/GAL_L*pr:null,d:o.d,R:o.R.sort((x,y)=>x.fecha<y.fecha?-1:1),al}});
  return{a,b,filas,pr,S}}
const flFiltrosTxt=()=>{const F=FL.f,t=[];if(F.div.size)t.push('División: '+[...F.div].join(', '));if(F.tipo.size)t.push('Tipo: '+[...F.tipo].join(', '));if(F.est.size)t.push('Estado: '+[...F.est].join(', '));if(FL.q)t.push('Búsqueda: '+FL.q);if(FL.cos)t.push('Solo cosechadoras');return t.join(' · ')||'Toda la flota'};
/* Excel (CSV): una fila por máquina, o por día si es una sola máquina */
function flCsvFlota(){const X=flInfDatos(),U=flU(),c=v=>flN(flV(v),1);
  flCsvDesc(`flota_jd_${X.a}_${X.b}.csv`,[['Máquina','Tipo','Modelo','Serie','División','Estado','Horas de motor (acum.)','Horas periodo','Horas ralentí','% ralentí',`Combustible est. (${U})`,`Combustible ralentí est. (${U})`,'Costo ralentí (RD$)','Días con horas','Tanque %','DEF %','Última señal','Alertas'],
    ...X.filas.map(f=>[f.m.nombre||f.m.id,f.tipo,f.m.modelo,f.m.pin||f.m.serie,f.div,f.est,flN(f.m.horas),flN(f.h),flN(f.i),f.ri==null?'':flN(f.ri*100,0),c(f.c),c(f.ci),f.costo==null?'':flN(f.costo,0),f.d,f.m.comb_pct==null?'':flN(f.m.comb_pct,0),f.m.def_pct==null?'':flN(f.m.def_pct,0),flFecha(flSenal(f.m)),f.al.map(x=>x[1]+': '+x[2]).join(' | ')])])}
function flCsvMaq(id){const X=flInfDatos(id),f=X.filas[0];if(!f)return;const U=flU(),R=FL.d.dia.filter(r=>r.id===id).sort((x,y)=>x.fecha<y.fecha?-1:1);
  flCsvDesc(`maquina_${(f.m.nombre||id).replace(/[^\w-]+/g,'_')}.csv`,[['Fecha','Horas','Horas ralentí','% ralentí',`Combustible est. (${U})`,'Método del combustible','Horas acumuladas'],
    ...R.map(r=>[r.fecha,flN(r.horas),flN(r.ralenti),r.horas&&!r.hist?flN(Math.min(r.ralenti||0,r.horas)/r.horas*100,0):'',flN(flV(flC(r)),1),flMet(r),flN(r.horas_acum)])])}
/* PDF: informe imprimible (flota completa o una máquina) */
function flPdfHtml(soloId,ALJ){const X=flInfDatos(soloId,ALJ),U=flU(),logo=($('.bico')||{}).src||'',hoy=new Date().toLocaleString('es-DO',{dateStyle:'long',timeStyle:'short'});
  const F=X.filas,T={h:0,i:0,c:0,ci:0,costo:0};F.forEach(f=>{T.h+=f.h;T.i+=f.i;T.c+=f.c;T.ci+=f.ci;T.costo+=f.costo||0});
  const col={crit:'#C62828',warn:'#B7791F',info:'#0070C9'},pill=(n,t)=>`<span class="p" style="--c:${col[n]}">${t}</span>`,fd=d=>d.slice(8,10)+'/'+d.slice(5,7)+'/'+d.slice(0,4);
  const grupos=[['Falla John Deere','Códigos de diagnóstico de gravedad alta enviados por la máquina (motor, transmisión, hidráulico, etc.): revisar con el taller.'],['Aviso John Deere','Códigos de diagnóstico de gravedad media.'],['Sin reportar','Equipos sin señal: revisar el JDLink o la batería, o confirmar si están en el taller.'],['Ralentí alto','Más del 35 % del tiempo encendida sin trabajar: combustible y horas de motor sin producción.'],['Ralentí moderado','Entre 20 y 35 % del tiempo encendida sin trabajar.'],['Parada','Reporta señal, pero lleva 3 días sin horas de trabajo: posible equipo ocioso o mal asignado.'],['Tanque bajo','Menos del 20 % de combustible.'],['DEF bajo','Menos del 15 % de DEF.'],['Servicio próximo',`A menos del 10 % del intervalo de servicio (cada ${fmt(X.S)} h).`]];
  const nAl=t=>F.filter(f=>f.al.some(x=>x[1]===t)).length,esc=xesc;
  const resumen=`<div class="k"><div><small>Máquinas</small><b>${fmt(F.length)}</b></div><div><small>Horas de motor</small><b>${fmt(T.h,0)} h</b></div><div><small>Ralentí</small><b>${T.h?fmt(T.i/T.h*100,0)+' %':'–'}</b><em>${fmt(T.i,0)} h</em></div><div><small>Combustible est.</small><b>${fmt(flV(T.c),0)} ${U}</b></div><div><small>Combustible en ralentí</small><b>${fmt(flV(T.ci),0)} ${U}</b><em>${X.pr?'RD$ '+fmt(T.costo,0):'sin precio del gasoil'}</em></div><div><small>Máquinas con alertas</small><b>${fmt(F.filter(f=>f.al.length).length)}</b></div></div>`;
  const jdTab=(L,conMaq)=>{const T=[];L.forEach(f=>f.jd.forEach(x=>T.push([f,x])));T.sort((p,q)=>{const o={crit:0,warn:1,info:2};return o[flJdSev(p[1].color)[0]]-o[flJdSev(q[1].color)[0]]||(q[1].ultima>p[1].ultima?1:-1)});
    return T.length?`<table><tr>${conMaq?'<th>Máquina</th>':''}<th>Código</th><th>Descripción</th><th>Gravedad</th><th class="n">Veces</th><th>Última vez</th><th class="n">Horas motor</th></tr>${T.map(([f,x])=>{const v=flJdSev(x.color);return`<tr>${conMaq?`<td><b>${esc(f.m.nombre||f.m.id)}</b></td>`:''}<td>${esc(x.cod)}</td><td>${esc(x.descr||'–')}</td><td>${pill(v[0],v[1])}</td><td class="n">${x.veces}</td><td>${flFecha(new Date(x.ultima))}</td><td class="n">${x.horas!=null?fmt(x.horas,1):'–'}</td></tr>`}).join('')}</table>`:'<p class="ok">Sin alertas de diagnóstico de John Deere en el período.</p>'};
  let cuerpo='';
  if(soloId){const f=F[0],m=f.m;cuerpo=`<h2>${esc(m.nombre||m.id)} <small>${esc(f.tipo)} · ${esc(m.marca||'')} ${esc(m.modelo||'')} · ${esc(m.pin||m.serie||'')}</small></h2>
    <div class="k"><div><small>Estado</small><b style="font-size:15px">${f.est}</b></div><div><small>División</small><b style="font-size:15px">${esc(f.div)}</b></div><div><small>Horas de motor</small><b>${flH(m.horas)}</b></div><div><small>Horas en el período</small><b>${fmt(f.h,1)} h</b></div><div><small>Ralentí</small><b>${f.ri==null?'–':fmt(f.ri*100,0)+' %'}</b><em>${fmt(f.i,1)} h</em></div><div><small>Combustible est.</small><b>${fmt(flV(f.c),0)} ${U}</b><em>en ralentí ${fmt(flV(f.ci),0)} ${U}${f.costo!=null?' · RD$ '+fmt(f.costo,0):''}</em></div><div><small>Tanque</small><b>${m.comb_pct==null?'–':fmt(m.comb_pct,0)+' %'}</b></div><div><small>Última señal</small><b style="font-size:13px">${flFecha(flSenal(m))}</b></div></div>
    <h3>Alertas</h3>${f.al.length?`<table><tr><th>Alerta</th><th>Detalle</th></tr>${f.al.map(x=>`<tr><td>${pill(x[0],x[1])}</td><td>${esc(x[2])}</td></tr>`).join('')}</table>`:'<p class="ok">Sin alertas en el período.</p>'}
    <h3>Alertas de diagnóstico John Deere</h3>${jdTab([f],false)}
    <h3>Detalle por día</h3><table><tr><th>Fecha</th><th class="n">Horas</th><th class="n">Ralentí h</th><th class="n">% ralentí</th><th class="n">Combustible est. (${U})</th><th>Método</th></tr>${f.R.map(r=>`<tr><td>${fd(r.fecha)}</td><td class="n">${flH(r.horas)}</td><td class="n">${flH(r.ralenti)}</td><td class="n">${r.horas&&!r.hist?fmt(Math.min(r.ralenti||0,r.horas)/r.horas*100,0)+' %':'–'}</td><td class="n">${flC(r)?fmt(flV(flC(r)),1):'–'}</td><td>${flMet(r)}</td></tr>`).join('')||'<tr><td colspan="6">Sin lecturas en el período.</td></tr>'}</table>`}
  else{cuerpo=`<h3>Alertas por tipo</h3><table><tr><th>Alerta</th><th class="n">Máquinas</th><th>Criterio</th></tr>${grupos.map(([t,d])=>`<tr><td><b>${t}</b></td><td class="n">${nAl(t)}</td><td>${d}</td></tr>`).join('')}</table>`;
    grupos.forEach(([t])=>{const L=F.filter(f=>f.al.some(x=>x[1]===t));if(!L.length)return;const ral=/Ralentí/.test(t);if(ral)L.sort((x,y)=>y.ri-x.ri);
      cuerpo+=`<h3>${t} <small>${L.length} máquina${L.length>1?'s':''}</small></h3><table><tr><th>Máquina</th><th>Tipo</th><th>División</th>${ral?`<th class="n">Horas</th><th class="n">Ralentí h</th><th class="n">% ralentí</th><th class="n">Comb. ralentí (${U})</th><th class="n">Costo RD$</th>`:'<th>Detalle</th>'}</tr>${L.map(f=>{const x=f.al.find(z=>z[1]===t);return`<tr><td><b>${esc(f.m.nombre||f.m.id)}</b></td><td>${esc(f.tipo)}</td><td>${esc(f.div)}</td>${ral?`<td class="n">${fmt(f.h,1)}</td><td class="n">${fmt(f.i,1)}</td><td class="n">${pill(x[0],fmt(f.ri*100,0)+' %')}</td><td class="n">${fmt(flV(f.ci),1)}</td><td class="n">${f.costo!=null?fmt(f.costo,0):'–'}</td>`:`<td>${pill(x[0],esc(x[2]))}</td>`}</tr>`}).join('')}</table>`});
    cuerpo+=`<h3>Alertas de diagnóstico John Deere <small>todas las máquinas, agrupadas por código</small></h3>${jdTab(F,true)}`;
    const G=new Map();F.forEach(f=>{const o=G.get(f.div)||{n:0,h:0,i:0,ci:0,a:0};o.n++;o.h+=f.h;o.i+=f.i;o.ci+=f.ci;o.a+=f.al.length?1:0;G.set(f.div,o)});
    cuerpo+=`<h3>Ralentí por división</h3><table><tr><th>División</th><th class="n">Máquinas</th><th class="n">Horas</th><th class="n">Ralentí h</th><th class="n">% ralentí</th><th class="n">Comb. ralentí (${U})</th><th class="n">Con alertas</th></tr>${[...G].sort((x,y)=>y[1].i-x[1].i).map(([d,o])=>`<tr><td>${esc(d)}</td><td class="n">${o.n}</td><td class="n">${fmt(o.h,0)}</td><td class="n">${fmt(o.i,0)}</td><td class="n">${o.h?fmt(o.i/(o.hr||o.h)*100,0)+' %':'–'}</td><td class="n">${fmt(flV(o.ci),0)}</td><td class="n">${o.a}</td></tr>`).join('')}</table>`}
  const html=`<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Informe de alertas · Flota John Deere · ${X.a} a ${X.b}</title><style>
@page{size:letter;margin:14mm 12mm}body{font:11px/1.45 Inter,Arial,sans-serif;color:#0E2A47;margin:0}header{display:flex;align-items:center;gap:12px;border-bottom:3px solid #0E2A47;padding-bottom:10px;margin-bottom:12px}header img{width:42px;height:42px}header h1{font-size:18px;margin:0}header small{display:block;color:#5B6B7C}
.meta{display:flex;flex-wrap:wrap;gap:4px 18px;color:#3D4F63;margin-bottom:12px}.k{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin:8px 0 14px}.k div{border:1px solid #DCE3EA;border-radius:8px;padding:8px 10px}.k small{display:block;color:#5B6B7C;font-size:9.5px;text-transform:uppercase;letter-spacing:.04em;font-weight:700}.k b{font-size:19px}.k em{display:block;font-style:normal;color:#5B6B7C;font-size:10px}
h2{font-size:16px;margin:6px 0}h2 small,h3 small{font-weight:500;color:#5B6B7C;font-size:11px}h3{font-size:13px;margin:16px 0 6px;padding-top:6px;border-top:1px solid #E1E8F0;break-after:avoid}table{width:100%;border-collapse:collapse;break-inside:auto}tr{break-inside:avoid}th{background:#F1F5F9;text-align:left;font-size:10px;text-transform:uppercase;letter-spacing:.03em;color:#3D4F63}th,td{padding:5px 6px;border-bottom:1px solid #E5EBF1;vertical-align:top}.n{text-align:right;white-space:nowrap}
.p{display:inline-block;padding:1px 8px;border-radius:10px;background:color-mix(in srgb,var(--c) 14%,#fff);color:var(--c);font-weight:700;font-size:10px}.ok{color:#1F7A44;font-weight:600}.pie{margin-top:16px;color:#5B6B7C;font-size:9.5px;border-top:1px solid #E1E8F0;padding-top:8px}.bar{position:fixed;top:10px;right:10px}.bar button{font:600 12px Inter,Arial;padding:8px 14px;border:0;border-radius:6px;background:#0070C9;color:#fff;cursor:pointer}@media print{.bar{display:none}}
</style></head><body><div class="bar"><button onclick="print()">Guardar PDF / imprimir</button></div>
<header>${logo?`<img src="${logo}" alt="">`:''}<div><h1>${soloId?'Informe de máquina':'Informe de alertas de la flota'} · John Deere</h1><small>AgroAP-CR · Agricultura de Precisión · Central Romana</small></div></header>
<div class="meta"><span><b>Período:</b> ${fd(X.a)} al ${fd(X.b)}</span><span><b>Alcance:</b> ${esc(soloId?(F[0]&&F[0].m.nombre)||'':flFiltrosTxt())}</span><span><b>Generado:</b> ${hoy}</span>${FL.d.estado&&FL.d.estado.upd?`<span><b>Última sincronización:</b> ${flFecha(new Date(FL.d.estado.upd))}</span>`:''}</div>
${soloId?'':resumen}${cuerpo}
<p class="pie">Datos de la telemetría John Deere (ISO 15143-3), leídos cada hora. Las horas del período salen de la diferencia de las horas acumuladas entre lecturas. El combustible es <b>estimado</b>: John Deere no envía el consumo de esta flota; se calcula con la bajada del nivel de tanque o con las horas de motor (ecuación ASABE D497, carga media ${fmt((+FL_CFG.x||.4)*100,0)} %). Ralentí en ${U==='gal'?'galones':'litros'} según el consumo sin carga de cada modelo.${X.pr?` Precio del gasoil: RD$ ${fmt(X.pr,2)}/gal.`:''}</p></body></html>`;
  return html}
async function flPdf(soloId){const w=window.open('','_blank');if(!w){alert('El navegador bloqueó la ventana del informe: permite las ventanas emergentes para esta página.');return}
  w.document.write('<p style="font:14px Arial;padding:24px;color:#0E2A47">Preparando el informe…</p>');const[a,b]=flRango(0);let L=null;
  try{const r=await fetch(`/api/flota/alertas?desde=${a}&hasta=${b}${soloId?'&id='+encodeURIComponent(soloId):''}`,{cache:'no-store'});if(r.ok)L=await r.json()}catch(e){}
  w.document.open();w.document.write(flPdfHtml(soloId,L));w.document.close();setTimeout(()=>{try{w.focus();w.print()}catch(e){}},700)}
/* apartado de cosechadoras: tarjetas con lo que hoy envía la telemetría */
function flCosDraw(M){const el=$('#flCos');if(!el)return;el.hidden=!FL.cos;if(!FL.cos)return;const X=flInfDatos(),C=X.filas.filter(f=>flEsCos(f.m)),U=flU();
  const ub=m=>{if(m.lat==null||typeof pieceAt!=='function')return flDiv(m);const i=pieceAt(m.lon,m.lat);if(i<0)return flDiv(m);const p=EMBED_PIECES[i];return`${DIVN[p[0]]||flDiv(m)} · Tablón ${p[1]} · Pieza ${p[2]}`};
  el.innerHTML=`<div class="fl-c"><div class="fl-ch"><h2>Cosechadoras <span class="fl-badge">${C.length}</span></h2><span class="fl-cs">período seleccionado</span></div>
  <div class="fl-cosg">${C.map(f=>{const m=f.m,lh=f.h?f.c/f.h:null;return`<button class="fl-cosc${FL.sel===m.id?' sel':''}" data-id="${xesc(m.id)}"><div class="fl-cosh"><b>${xesc(m.nombre||m.id)}</b><span class="fl-pill" style="--c:${FL_EC[f.est]}">${f.est}</span></div><small>${xesc(m.modelo||'')} · ${xesc(ub(m))}</small>
    <div class="fl-cosk"><div><small>Horas</small><b>${fmt(f.h,1)}</b></div><div><small>Ralentí</small><b style="color:${f.ri>.35?'#FF6B6B':f.ri>.2?'#FFD166':'#fff'}">${f.ri==null?'–':fmt(f.ri*100,0)+' %'}</b></div><div><small>Comb. est.</small><b>${fmt(flV(f.c),0)} ${U}</b></div><div><small>${U}/h</small><b>${lh?fmt(flV(lh),1):'–'}</b></div></div>
    ${f.al.length?`<div class="fl-cosa">${f.al.map(x=>`<span style="--c:${x[0]==='crit'?'#FF6B6B':x[0]==='warn'?'#FFD166':'#7FC4FF'}">${x[1]}</span>`).join('')}</div>`:''}</button>`}).join('')||'<div class="fl-empty">No hay cosechadoras con estos filtros.</div>'}</div>
  </div><div id="flHM"></div>`;flHMDraw();
  $$('#flCos .fl-cosc').forEach(e=>e.onclick=()=>flSel(e.dataset.id))}

// ---- Harvest Monitor: cosechas registradas por las cosechadoras en Operations Center (/api/flota/cosecha) ----
const HM_AC=2.4710538,HM_P={'30':'30 días','90':'90 días','180':'6 meses',todo:'Todo'};
function flHMCargar(correr){if(FL.hmCarg)return;FL.hmCarg=true;fetch('/api/flota/cosecha'+(correr?'?correr=1':''),{cache:'no-store'}).then(r=>r.ok?r.json():r.json().then(j=>{throw new Error(j.error||r.status)}))
  .then(j=>{FL.hm=j;FL.hmErr=null}).catch(e=>{FL.hmErr=String(e.message||e)}).finally(()=>{FL.hmCarg=false;flHMDraw()})}
const hmDia=t=>t?new Date(Date.parse(t)-4*36e5).toISOString().slice(0,10):'';
function hmUb(o){if(o.lat!=null&&typeof pieceAt==='function'){const i=pieceAt(o.lon,o.lat);if(i>=0){const p=EMBED_PIECES[i];return{div:DIVN[p[0]]||'',tab:p[1]}}}return{div:'',tab:''}}
function hmNom(){const M=new Map();((FL.d&&FL.d.maq)||[]).forEach(m=>[m.id,m.pin,m.serie].filter(Boolean).forEach(k=>M.set(String(k).toUpperCase().replace(/\s+/g,''),m)));return M}
function hmOps(){const H=FL.hm;if(!H)return[];const p=FL.hmP||'todo',lim=p==='todo'?'':hmDia(new Date(Date.now()-(+p)*864e5).toISOString());
  return H.ops.filter(o=>!lim||hmDia(o.inicio)>=lim).map(o=>({...o,dia:hmDia(o.inicio),ac:o.area!=null?o.area*HM_AC:null,tac:o.tha!=null&&o.tha>0?o.tha/HM_AC:null,maqs:(o.maq||'').split(',').filter(Boolean),...hmUb(o)}))}
function hmRes(O){let ac=0,t=0,tb=0,b=0,av=0,v=0;O.forEach(o=>{if(o.ac>0){ac+=o.ac;if(o.vel>0){av+=o.ac;v+=o.vel*o.ac}}if(o.t>0){t+=o.t;if(o.basura>0){tb+=o.t;b+=o.basura*o.t}}});
  const acT=O.reduce((s,o)=>s+(o.t>0&&o.ac>0?o.ac:0),0);return{n:O.length,ac,t,tac:acT?t/acT:null,bas:tb?b/tb:null,vel:av?v/av:null,cd:O.filter(o=>o.ac>0).length,cr:O.filter(o=>o.t>0).length}}
function flHMDraw(){const el=$('#flHM');if(!el)return;if(!FL.hm&&!FL.hmErr){el.innerHTML='<div class="fl-c"><div class="fl-empty">Cargando cosechas del Harvest Monitor…</div></div>';flHMCargar();return}
  const H=FL.hm||{estado:{},ops:[]},st=H.estado||{},O=hmOps(),R=hmRes(O),NM=hmNom(),nm=k=>{const m=NM.get(k);return m?(m.nombre||m.id):k};
  const cal=R.tac!=null&&R.tac<15,sc='<span class="hm-sc" title="El sensor de rendimiento de las cosechadoras no está calibrado: los valores son solo de referencia">sin calibrar</span>';
  const tot=st.total||5030,rev=Math.min(st.revisados||st.off||0,tot),pct=tot?Math.round(rev/tot*100):0;
  const carga=st.vuelta?`Carga completa (${fmt(tot)} campos de Operations Center) · se actualiza sola cada pocas horas`:`Cargando: ${fmt(rev)} de ${fmt(tot)} campos de Operations Center revisados (${pct} %)`;
  // por máquina (si cortan varias a la vez, el área y las toneladas se reparten por igual)
  const PM=new Map();O.forEach(o=>{const k=o.maqs.length||1;(o.maqs.length?o.maqs:['(sin máquina)']).forEach(id=>{const a=PM.get(id)||{id,n:0,ac:0,t:0,act:0,tb:0,b:0,av:0,v:0,ult:''};a.n++;
    if(o.ac>0){a.ac+=o.ac/k;if(o.vel>0){a.av+=o.ac/k;a.v+=o.vel*o.ac/k}}if(o.t>0){a.t+=o.t/k;if(o.ac>0)a.act+=o.ac/k;if(o.basura>0){a.tb+=o.t/k;a.b+=o.basura*o.t/k}}if(o.dia>a.ult)a.ult=o.dia;PM.set(id,a)})});
  const PMa=[...PM.values()].sort((a,b)=>b.ac-a.ac);
  // acres por día (últimos 40 días con datos)
  const PD=new Map();O.forEach(o=>{if(o.ac>0)PD.set(o.dia,(PD.get(o.dia)||0)+o.ac)});const D=[...PD.entries()].sort((a,b)=>a[0]<b[0]?-1:1).slice(-40),mx=Math.max(1,...D.map(d=>d[1]));
  const bars=D.length?`<div class="hm-bars">${D.map(([d,v])=>`<div class="hm-b" title="${d}: ${fmt(v,1)} ac"><span style="height:${Math.max(2,v/mx*100)}%"></span><small>${d.slice(8)}/${d.slice(5,7)}</small></div>`).join('')}</div>`:'<div class="fl-empty">Sin acres registrados en este período.</div>';
  const kp=(t,v,s)=>`<div class="hm-k"><small>${t}</small><b>${v}</b><span>${s}</span></div>`;
  el.innerHTML=`<div class="fl-c"><div class="fl-ch"><h2>Harvest Monitor <span class="fl-badge">${R.n}</span></h2><div class="hm-per">${Object.entries(HM_P).map(([k,v])=>`<button class="fl-tg${(FL.hmP||'todo')===k?' on':''}" data-p="${k}">${v}</button>`).join('')}<button class="fl-tg" id="hmCsv" title="Descargar las cosechas en Excel (CSV)">⬇ Excel</button><button class="fl-tg" id="hmUp" title="Revisar más campos ahora">${FL.hmCarg?'Actualizando…':'↻ Actualizar'}</button></div></div>
  <p class="fl-nota">${carga}${st.err?` · <span style="color:#FFD166">Último aviso de John Deere: ${xesc(st.err)}</span>`:''}${FL.hmErr?` · <span style="color:#FF6B6B">${xesc(FL.hmErr)}</span>`:''}</p>
  <div class="hm-kg">${kp('Acres registrados',fmt(R.ac,R.ac<100?1:0),`${R.cd} de ${R.n} cosechas con área`)}${kp('Toneladas registradas',fmt(R.t,R.t<100?1:0),`${R.cr} cosechas con rendimiento`)}
  ${kp('Rendimiento',R.tac==null?'–':fmt(R.tac,1)+' t/ac',cal?sc:'promedio ponderado')}${kp('Basura',R.bas==null?'–':fmt(R.bas,1)+' %',cal?sc:'ponderada por toneladas')}${kp('Velocidad de corte',R.vel==null?'–':fmt(R.vel,1)+' km/h','ponderada por área')}</div>
  ${cal?`<div class="hm-av"><b>El rendimiento y la basura todavía no son confiables.</b> Las cosechadoras reportan ${fmt(R.tac,1)} t/acre, cuando la caña rinde unas 25–35 t/acre: el sensor de rendimiento no está calibrado y muchas máquinas no graban mientras cortan. El área, la velocidad y las fechas sí sirven. Cuando el concesionario active y calibre el Harvest Monitor, este tablero se llena solo.</div>`:''}
  <h3 class="hm-h">Acres cosechados por día</h3>${bars}
  <h3 class="hm-h">Por cosechadora <small>si cortan varias a la vez, el área y las toneladas se reparten por igual</small></h3>
  <div class="fl-tw"><table class="fl-t"><thead><tr><th>Cosechadora</th><th class="n">Cosechas</th><th class="n">Acres</th><th class="n">t/acre</th><th class="n">% basura</th><th class="n">km/h</th><th>Última</th></tr></thead><tbody>
  ${PMa.map(a=>`<tr data-id="${xesc(a.id)}"><td><b>${xesc(nm(a.id))}</b>${nm(a.id)!==a.id?`<small>${xesc(a.id)}</small>`:''}</td><td class="n">${a.n}</td><td class="n">${fmt(a.ac,1)}</td><td class="n">${a.act?fmt(a.t/a.act,1):'–'}</td><td class="n">${a.tb?fmt(a.b/a.tb,1):'–'}</td><td class="n">${a.av?fmt(a.v/a.av,1):'–'}</td><td>${a.ult}</td></tr>`).join('')||'<tr><td colspan="7">Sin cosechas en este período.</td></tr>'}</tbody></table></div>
  <h3 class="hm-h">Últimas cosechas</h3>
  <div class="fl-tw"><table class="fl-t"><thead><tr><th>Fecha</th><th>Ubicación</th><th>Cosechadoras</th><th class="n">Acres</th><th class="n">t/acre</th><th class="n">% basura</th><th class="n">km/h</th><th>Variedad</th></tr></thead><tbody>
  ${O.slice(0,80).map(o=>`<tr><td>${o.dia}</td><td>${o.tab?`${xesc(o.div)} · Tablón ${xesc(o.tab)}`:`<small>Campo ${xesc((o.nombre||o.campo||'').slice(0,8))}</small>`}</td><td>${o.maqs.map(k=>xesc(nm(k))).join(', ')||'–'}</td><td class="n">${o.ac>0?fmt(o.ac,1):'<small>sin registro</small>'}</td><td class="n">${o.tac?fmt(o.tac,2):'–'}</td><td class="n">${o.basura>0?fmt(o.basura,1):'–'}</td><td class="n">${o.vel>0?fmt(o.vel,1):'–'}</td><td>${xesc(o.variedad||'')}</td></tr>`).join('')||'<tr><td colspan="8">Todavía no hay cosechas cargadas. La carga avanza sola cada 5 minutos.</td></tr>'}</tbody></table></div></div>`;
  $$('#flHM .hm-per [data-p]').forEach(b=>b.onclick=()=>{FL.hmP=b.dataset.p;flHMDraw()});
  $('#hmUp').onclick=()=>{flHMCargar(true);flHMDraw()};
  $('#hmCsv').onclick=()=>flCsvDesc(`cosechas_harvest_monitor_${new Date().toISOString().slice(0,10)}.csv`,[['Fecha','Fin','División','Tablón','Campo JD','Cosechadoras','Acres','Toneladas','t/acre','% basura','Velocidad km/h','Variedad']].concat(O.map(o=>[o.dia,hmDia(o.fin),o.div,o.tab,o.nombre||o.campo,o.maqs.map(nm).join(' + '),flN(o.ac,2),flN(o.t,2),flN(o.tac,2),flN(o.basura,2),flN(o.vel,2),o.variedad||''])));
  $$('#flHM tbody tr[data-id]').forEach(r=>r.onclick=()=>{if(NM.has(r.dataset.id))flSel(NM.get(r.dataset.id).id)})}
