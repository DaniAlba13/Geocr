/* ================= Laboratorio satelital (apartado oculto, solo usuarios en LAB_HASH) =================
   Dos vistas, como un visor de modelos:
   · Visor: mapa con selector de modelo (agrupado) y de fecha; al lado, evolución mensual, semáforo y la pieza elegida.
   · Analítica: tarjetas, edad y variedad, y por modelo el promedio por mes y por edad de la caña.
   Los valores de cualquier fecha se reconstruyen aquí con el mismo suavizado que usa el robot (relleno de nubes). */
const S2={meta:null,carg:false,sinAcceso:false,vista:'visor',m:'ndvi',ma:'ndvi',fecha:null,div:'',vr:'',cl:'',sel:null,im:null,obs:null,Z:null,hum:null,nax:null,hmeta:null,listo:false,porDiv:false};
const S2_MES=['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'];
const S2_VERDE=['#A50026','#E8553F','#F9A65A','#FEE08B','#D9EF8B','#91CF60','#1A9850','#006837'],S2_AGUA=['#8C510A','#BF812D','#DFC27D','#F6E8C3','#C7EAE5','#80CDC1','#35978F','#01665E'],S2_CAL=['#1A9850','#91CF60','#FEE08B','#F9A65A','#A50026'];
const S2_PAL=['#0E2A47','#0070C9','#EE3B33','#2E9E5B','#F28C28','#7B4FD6','#0E7C86','#B7791F','#E85D9C','#6B7785','#9BBF2E'];
/* catálogo de modelos (agrupado como en un visor de modelos) */
const S2_MOD={
  ndvi:{g:'Desarrollo',n:'Vigor (NDVI)',c:'Sensor óptico',d:'Cantidad y vigor de la vegetación. Bajo = poca caña o caña estresada; alto = caña cerrada y vigorosa.',r:[.15,.85],ramp:S2_VERDE,dec:2,cl:['Muy bajo','Bajo','Medio','Alto','Muy alto']},
  ndre:{g:'Desarrollo',n:'Clorofila (NDRE)',c:'Sensor óptico · borde rojo',d:'Clorofila de la hoja, relacionada con el nitrógeno. Sigue diferenciando cuando el NDVI ya se satura en caña cerrada.',r:[.05,.55],ramp:S2_VERDE,dec:2,cl:['Muy baja','Baja','Media','Alta','Muy alta']},
  ndmi:{g:'Agua',n:'Agua en la planta (NDMI)',c:'Sensor óptico · infrarrojo de onda corta',d:'Contenido de agua del follaje. Bajo = la planta está perdiendo agua (estrés hídrico).',r:[-.15,.45],ramp:S2_AGUA,dec:2,cl:['Muy baja','Baja','Media','Alta','Muy alta']},
  hum:{g:'Agua',n:'Humedad (modelo propio)',c:'Radar + óptico · entrenado con NAX',d:'Reproduce la humedad de NAX con radar Sentinel-1, índices ópticos y la edad de la caña. Ojo: casi todo lo explica la edad de la caña, no el radar; ver "Calidad del dato".',r:[20,80],ramp:S2_AGUA,dec:0,u:' %',cl:['Muy seca','Seca','Media','Húmeda','Muy húmeda']},
  dias:{g:'Calidad del dato',n:'Días a la imagen más cercana',c:'Cobertura de nubes',d:'Días entre la fecha elegida y la imagen limpia más cercana de cada pieza. Menos días = dato más confiable.',r:[0,40],ramp:S2_CAL,dec:0,u:' días',cl:['≤ 5 días','6–10','11–20','21–40','> 40'],cortes:[5,10,20,40]},
  err:{g:'Calidad del dato',n:'Error esperado (NDVI)',c:'Validación del relleno',d:'Error típico del valor reconstruido según los días a la imagen más cercana (medido ocultando imágenes reales).',r:[0,.15],ramp:S2_CAL,dec:3,cl:['≤ 0.04','0.04–0.06','0.06–0.08','0.08–0.12','> 0.12'],cortes:[.04,.06,.08,.12]}};
S2_MOD.rgb={g:'Imagen',n:'Color natural (RGB)',c:'Sentinel-2 · bandas 4-3-2',d:'La imagen tal como se vería desde el satélite. Sirve para revisar nubes, cosecha, quemas, malezas o daños que los índices no explican.',r:[0,1],ramp:S2_VERDE,dec:0,cl:[]};
const S2_PROX=[['Desarrollo','Biomasa'],['Desarrollo','Maduración'],['Alertas','Anomalías'],['Alertas','Riesgo de maleza']];
const s2F=d=>d?d.slice(8,10)+'/'+d.slice(5,7)+'/'+d.slice(0,4):'–';
const s2Dn=d=>Math.round(Date.parse(d+'T12:00:00Z')/864e5),s2Iso=n=>new Date(n*864e5).toISOString().slice(0,10);
async function s2Get(id){const r=await fetch('/api/db/'+id,{cache:'no-store'});if(r.status===404){const j=await r.json().catch(()=>({}));if(j.error==='no existe')return{__no:1}}if(!r.ok)return null;return r.json()}
const s2Pid=p=>p[4]!==undefined&&p[4]!==null?String(p[4]):'';   // clave: índice del registro de la cartografía (igual que el robot)
/* atributos por pieza: división, área (acres), variedad, clase de cepa, fecha del último corte */
function s2Info(){if(S2.info)return S2.info;const I=new Map();EMBED_PIECES.forEach(p=>{const k=s2Pid(p);if(!k)return;let o=I.get(k);
  if(!o){const r=ATT.rec[p[4]]||[],id=r[0]?String(r[0]).padStart(11,'0'):'',fc0=/^\d{8}$/.test(r[6]||'')?`${r[6].slice(0,4)}-${r[6].slice(4,6)}-${r[6].slice(6,8)}`:'';let fc=fc0;try{if(typeof cgFc==='function'){const x=cgFc({id,fc:fc0});fc=typeof x==='string'?x:x&&typeof x.f==='string'?x.f:x instanceof Date?x.toISOString():fc0}}catch(e){}
    let cl=null;try{cl=TEMAS.clase.f(r)}catch(e){}o={div:p[0],ac:0,vr:ATT.var[r[3]]||'Sin dato',cl:cl||'Sin dato',corte:fc?s2Dn(fc.slice(0,10)):null};I.set(k,o)}
  const g=p[3],la=g[0][1]*Math.PI/180,mx=111320*Math.cos(la),my=110540;let s=0;for(let i=0;i<g.length-1;i++)s+=g[i][0]*mx*g[i+1][1]*my-g[i+1][0]*mx*g[i][1]*my;o.ac+=Math.abs(s)/2/4046.86});S2.info=I;return I}
const s2Pasa=k=>{const o=s2Info().get(k);return o&&DIVN[o.div]&&(!S2.div||o.div===+S2.div)&&(!S2.vr||o.vr===S2.vr)&&(!S2.cl||o.cl===S2.cl)};
const s2Edad=(k,d)=>{const o=s2Info().get(k);return o&&o.corte!=null&&d>=o.corte?(d-o.corte)/30.44:null};
/* suavizado de Whittaker (d = 2) con un sistema de banda: el mismo que usa el robot */
function s2Whit(y,w,lam=50){const n=y.length;if(n<3)return y.slice();const A=Array.from({length:n},()=>[0,0,0]),b=y.map((v,i)=>w[i]*(isNaN(v)?0:v));
  for(let i=0;i<n;i++)A[i][0]=w[i];for(let k=0;k<n-2;k++){const c=[1,-2,1];for(let p=0;p<3;p++)for(let q=p;q<3;q++){const i=k+p,j=k+q;A[i][j-i]+=lam*c[p]*c[q]}}
  const L=Array.from({length:n},()=>[0,0,0]);for(let i=0;i<n;i++){for(let j=Math.max(0,i-2);j<=i;j++){let s=A[j][i-j];for(let k=Math.max(0,i-2);k<j;k++)s-=L[i][i-k]*L[j][j-k];if(i===j)L[i][0]=Math.sqrt(Math.max(s,1e-12));else L[i][i-j]=s/L[j][0]}}
  const z=new Array(n);for(let i=0;i<n;i++){let s=b[i];for(let k=Math.max(0,i-2);k<i;k++)s-=L[i][i-k]*z[k];z[i]=s/L[i][0]}
  const x=new Array(n);for(let i=n-1;i>=0;i--){let s=z[i];for(let k=i+1;k<=Math.min(n-1,i+2);k++)s-=L[k][k-i]*x[k];x[i]=s/L[i][0]}return x}

/* ---------- carga de datos ---------- */
async function s2Cargar(el){S2.carg=true;el.innerHTML='<div class="card"><p class="note">Cargando el laboratorio satelital…</p></div>';
  const[m,s,hm]=await Promise.all([s2Get('s2_meta/actual'),s2Get('s2_snap/actual'),s2Get('s2_hummeta/actual')]);
  if(m&&m.__no&&!(s&&s.r)){const me=await fetch('/api/me').then(r=>r.json()).catch(()=>({}));if(!me.lab){S2.sinAcceso=true;S2.carg=false;return}}
  if(!m||m.__no){S2.carg=false;el.innerHTML='<div class="card"><p>El robot satelital todavía no ha publicado datos.</p></div>';return}
  S2.meta=m;S2.hmeta=hm&&!hm.__no?hm:null;S2.hoy=m.hoy;S2.fecha=m.hoy;
  el.innerHTML='<div class="card"><p class="note">Bajando las observaciones de todas las piezas y reconstruyendo las series (relleno de nubes)…</p></div>';
  const O=new Map(),docs=await Promise.all((m.partes||[]).map(id=>s2Get('s2_obs/'+id)));let d0=1e9;
  docs.forEach(d=>{if(!d||d.__no)return;d.r.forEach(r=>{const pid=d.p[r[0]],f=s2Dn(d.f[r[1]]);d0=Math.min(d0,f);(O.get(pid)||O.set(pid,[]).get(pid)).push([f,r[2]/1e4,r[3]/1e4,r[4]/1e4,r[5]])})});
  S2.obs=O;S2.d0=d0;S2.n=s2Dn(m.hoy)-d0+1;
  if(S2.hmeta){const H=new Map(),dd=await Promise.all((S2.hmeta.partes||[]).map(id=>s2Get('s2_hum/'+id)));dd.forEach(d=>{if(!d||d.__no)return;d.r.forEach(r=>{const pid=d.p[r[0]];(H.get(pid)||H.set(pid,[]).get(pid)).push([s2Dn(d.f[r[1]]),r[2]/10])})});H.forEach(L=>L.sort((a,b)=>a[0]-b[0]));if(H.size)S2.hum=H}
  const N=new Map(),nd=await Promise.all((m.nax_partes||[]).map(id=>s2Get('s2_nax/'+id)));nd.forEach(d=>{if(!d||d.__no)return;d.r.forEach(r=>{const pid=d.p[r[0]],k=d.prods[r[2]],o=N.get(pid)||N.set(pid,{}).get(pid);(o[k]||(o[k]=[])).push({f:d.f[r[1]],v:r[3]})})});N.forEach(o=>Object.values(o).forEach(L=>L.sort((a,b)=>a.f<b.f?-1:1)));S2.nax=N;
  await new Promise(r=>setTimeout(r,20));s2Reconstruir();S2.carg=false;S2.listo=true}
/* series diarias reconstruidas de cada pieza (NDVI, NDRE, NDMI) y días a la imagen más cercana */
function s2Reconstruir(){const n=S2.n,Z=new Map();S2.obs.forEach((L,pid)=>{L.sort((a,b)=>a[0]-b[0]);if(L.length<3)return;const y=[new Array(n).fill(NaN),new Array(n).fill(NaN),new Array(n).fill(NaN)],w=new Array(n).fill(0);
    L.forEach(o=>{const i=o[0]-S2.d0;if(i>=0&&i<n){y[0][i]=o[1];y[1][i]=o[2];y[2][i]=o[3];w[i]=1}});const last=w.lastIndexOf(1),first=w.indexOf(1),zz=y.map(v=>{const z=s2Whit(v,w);for(let i=last+1;i<n;i++)z[i]=z[last];return Float32Array.from(z)});
    const di=new Int16Array(n),ob=L.map(o=>o[0]-S2.d0);let k=0;for(let i=0;i<n;i++){while(k<ob.length-1&&Math.abs(ob[k+1]-i)<=Math.abs(ob[k]-i))k++;di[i]=i>last?i-last:Math.abs(ob[k]-i)}
    Z.set(pid,{ndvi:zz[0],ndre:zz[1],ndmi:zz[2],dias:di,first,last})});S2.Z=Z}
const s2ErrDe=(d,fin)=>{const v=(S2.meta.validacion||{})[fin?'final':'interior']||[];for(const r of v)if(d>=r.a&&d<=r.b)return r.rmse;return v.length?v[v.length-1].rmse:null};
/* valor de un modelo en una pieza y fecha (índice de día) */
function s2Val(pid,m,i){if(m==='hum'){const L=S2.hum&&S2.hum.get(pid);if(!L)return null;const d=i+S2.d0;let v=null;for(const x of L){if(x[0]>d)break;if(d-x[0]<=12)v=x[1]}return v}
  const z=S2.Z.get(pid);if(!z||i<z.first-5)return null;if(m==='dias')return z.dias[i];if(m==='err')return s2ErrDe(z.dias[i],i>z.last);return z[m][i]}
const s2Clase=(m,v)=>{const M=S2_MOD[m];if(v==null||isNaN(v))return -1;if(M.cortes){let k=0;while(k<M.cortes.length&&v>M.cortes[k])k++;return k}const[a,b]=M.r,t=(v-a)/(b-a);return Math.max(0,Math.min(4,Math.floor(t*5)))};
const s2Color=(m,v)=>{const M=S2_MOD[m];if(v==null||isNaN(v))return null;if(M.cortes)return M.ramp[s2Clase(m,v)];const[a,b]=M.r,t=Math.max(0,Math.min(.9999,(v-a)/(b-a)));return M.ramp[Math.floor(t*M.ramp.length)]};
const s2ClCol=(m,k)=>{const M=S2_MOD[m];return M.cortes?M.ramp[k]:M.ramp[Math.min(M.ramp.length-1,Math.round(k*(M.ramp.length-1)/4))]};
const s2Fmt=(m,v)=>v==null||isNaN(v)?'–':(+v).toFixed(S2_MOD[m].dec)+(S2_MOD[m].u||'');
const s2Claves=m=>(m==='hum'&&S2.hum?[...S2.hum.keys()]:[...S2.Z.keys()]).filter(s2Pasa);

/* ---------- pantalla ---------- */
async function s2Show(){const el=$('#s2Body');if(!el)return;if(S2.sinAcceso){el.innerHTML='<div class="card"><p>Este apartado no está disponible.</p></div>';return}
  if(!S2.listo){if(!S2.carg)await s2Cargar(el);if(S2.sinAcceso)return s2Show();if(!S2.listo)return}
  if(!S2.hum&&S2.m==='hum')S2.m='ndvi';
  const I=s2Info(),vrs=[...new Set([...I.values()].map(o=>o.vr))].sort(),cls=(TEMAS.clase.order||[]).filter(c=>[...I.values()].some(o=>o.cl===c));
  el.innerHTML=`<div class="s2top"><div class="s2tabs" role="tablist">${[['visor','Visor de modelos'],['analitica','Analítica']].map(([k,t])=>`<button role="tab" data-v="${k}" aria-selected="${S2.vista===k}">${t}</button>`).join('')}</div>
    <div class="s2filt"><label>División<select id="s2Div"><option value="">Central Romana</option>${Object.entries(DIVN).map(([k,v])=>`<option value="${k}"${String(S2.div)===k?' selected':''}>${v}</option>`).join('')}</select></label>
      <label>Variedad<select id="s2Vr"><option value="">Todas</option>${vrs.map(v=>`<option${S2.vr===v?' selected':''}>${xesc(v)}</option>`).join('')}</select></label>
      <label>Cepa<select id="s2Cl"><option value="">Todas</option>${cls.map(v=>`<option${S2.cl===v?' selected':''}>${xesc(v)}</option>`).join('')}</select></label></div></div>
    <div id="s2Vista"></div>`;
  $$('.s2tabs button').forEach(b=>b.onclick=()=>{S2.vista=b.dataset.v;s2Show()});
  $('#s2Div').onchange=e=>{S2.div=e.target.value;s2Vista()};$('#s2Vr').onchange=e=>{S2.vr=e.target.value;s2Vista()};$('#s2Cl').onchange=e=>{S2.cl=e.target.value;s2Vista()};
  s2Vista()}
function s2Vista(){const v=$('#s2Vista');if(!v)return;if(S2.vista==='analitica'){s2Analitica(v);return}
  if(!$('#s2Map')){v.innerHTML=`<div class="s2barm" id="s2Sel"></div><div class="s2tl" id="s2Fecha"></div>
    <div class="s2wrap"><div class="s2der"><div class="s2cmpb" id="s2Cmpb"></div><div class="s2map"><canvas id="s2Map"></canvas><div class="ttip" id="s2Tip"></div><div class="s2sw" id="s2Sw" hidden><span class="s2swl" id="s2SwL"></span><span class="s2swr" id="s2SwR"></span><div class="s2swh" id="s2SwH"><i>‹ ›</i></div></div><div class="s2ley" id="s2Ley"></div></div></div><div class="s2izq" id="s2Izq"></div></div>`}
  s2Todo()}
function s2Todo(){s2PanelModelo();s2PanelFecha();s2CmpBar();s2Mapa();s2Izq()}
const s2Idx=()=>s2Dn(S2.fecha)-S2.d0;
/* selector de modelo agrupado */
function s2PanelModelo(){const b=$('#s2Sel'),G={};Object.entries(S2_MOD).forEach(([k,v])=>{if(k==='hum'&&!S2.hum)return;(G[v.g]||(G[v.g]=[])).push([k,v])});S2_PROX.forEach(([g,n])=>(G[g]||(G[g]=[])).push([null,{n,c:'Próximamente'}]));
  b.innerHTML=['Imagen','Desarrollo','Agua','Alertas','Calidad del dato'].filter(g=>G[g]).map(g=>`<div class="s2grp"><span>${g}</span><div>${G[g].map(([k,v])=>k?`<button type="button" data-k="${k}" class="${k===S2.m?'on':''}" title="${xesc(v.c)}">${v.n}</button>`:`<button type="button" disabled title="Próximamente">${v.n}</button>`).join('')}</div></div>`).join('');
  b.querySelectorAll('[data-k]').forEach(x=>x.onclick=()=>{S2.m=x.dataset.k;s2Todo()})}
/* navegador de fechas: fechas con imagen, nubes del día y paso anterior/siguiente */
function s2Fechas(){if(S2._fe)return S2._fe;const g=new Map();(S2.meta.escenas||[]).forEach(e=>{const o=g.get(e.fecha)||g.set(e.fecha,{n:0,nub:0,pz:0}).get(e.fecha);o.n++;o.nub+=e.nubes;o.pz+=e.piezas});const L=[...g.entries()].map(([f,o])=>({f,nub:o.nub/o.n,pz:o.pz})).sort((a,b)=>a.f<b.f?-1:1);if(!L.length||L[L.length-1].f!==S2.hoy)L.push({f:S2.hoy,nub:null,pz:0,hoy:1});S2._fe=L;return L}
function s2PanelFecha(){const b=$('#s2Fecha'),L=s2Fechas(),f=S2.fecha,ant=[...L].reverse().find(x=>x.f<f),sig=L.find(x=>x.f>f),o=L.find(x=>x.f===f);let mes='';
  const col=L.map(x=>{const lim=x.nub==null?100:Math.max(4,100-x.nub),mm=x.f.slice(0,7),lab=mm!==mes?(mes=mm,`<em>${S2_MES[+mm.slice(5,7)-1]}</em>`):'';
    return`<button type="button" data-f="${x.f}" class="${x.f===f?'on':''}${x.hoy?' hoy':''}" title="${s2F(x.f)}${x.nub!=null?` · ${fmt(x.nub,0)} % nubes · ${fmt(x.pz)} piezas despejadas`:' · hoy (reconstruido)'}">${lab}<i style="height:${lim}%;background:${x.hoy?'#0070C9':lim>70?'#2E9E5B':lim>40?'#9BBF2E':'#C9D1DB'}"></i></button>`}).join('');
  b.innerHTML=`<div class="s2tlh"><b>Imágenes</b><span>altura = % despejado</span><span class="s2tlf">${s2F(f)} · ${o&&o.nub!=null?`☁ ${fmt(o.nub,0)} % nubes`:f===S2.hoy?'hoy, reconstruido':'sin imagen ese día: reconstruido'}</span>
      <button type="button" data-d="-1" ${ant?'':'disabled'} aria-label="Imagen anterior">‹</button><input type="date" id="s2Dia" value="${f}" min="${s2Iso(S2.d0)}" max="${S2.hoy}" aria-label="Fecha"><button type="button" data-d="1" ${sig?'':'disabled'} aria-label="Imagen siguiente">›</button></div>
    <div class="s2tlc" id="s2Tlc">${col}</div>`;
  b.querySelectorAll('[data-d]').forEach(x=>x.onclick=()=>{const t=+x.dataset.d<0?ant:sig;if(t){S2.fecha=t.f;s2Todo()}});
  b.querySelectorAll('[data-f]').forEach(x=>x.onclick=()=>{S2.fecha=x.dataset.f;s2Todo()});
  $('#s2Dia').onchange=e=>{if(e.target.value){S2.fecha=e.target.value;s2Todo()}};
  const c=$('#s2Tlc'),on=c.querySelector('.on');if(on)c.scrollLeft=on.offsetLeft-c.clientWidth+80}
/* mapa */
function s2Mapa(){const cv=$('#s2Map');if(!cv)return;const sw=$('#s2Sw');if(sw)sw.hidden=!S2.cmp;const m=S2.m,i=s2Idx(),nuevo=!cv._im,im=imap(cv,{maxH:2000});S2.im=im;
  if(nuevo)imBuscar(im,()=>EMBED_PIECES.filter(p=>s2Pasa(s2Pid(p))));
  const C=new Map();EMBED_PIECES.forEach((p,j)=>{const k=s2Pid(p);if(!k||!s2Pasa(k))return;C.set(j,m==='rgb'?'#fff':s2Color(m,s2Val(k,m,i))||'#C9D1DB')});
  const oh=new Set();S2.obs.forEach((L,pid)=>{if(L.some(o=>o[0]===i+S2.d0))oh.add(pid)});S2.obsHoy=oh;
  if(m==='rgb')s2RgbItems(S2.fecha).then(()=>im.render());
  im.draw=v=>{const ctx=v.ctx,ring=r=>{r.forEach((q,k)=>{const[x,y]=v.px(q[0],q[1]);k?ctx.lineTo(x,y):ctx.moveTo(x,y)});ctx.closePath()},poly=P=>{ctx.beginPath();P.forEach(p=>p.forEach(ring))};
    if(m==='rgb'){s2RgbDibujar(im,v);EMBED_PIECES.forEach((p,j)=>{if(!v.vis(j)||!C.has(j))return;ctx.beginPath();ring(p[3]);ctx.strokeStyle='rgba(255,255,255,.55)';ctx.lineWidth=.6;ctx.stroke()});
      if(S2.sel){ctx.beginPath();EMBED_PIECES.forEach(p=>{if(s2Pid(p)===S2.sel)ring(p[3])});ctx.strokeStyle='#FFD400';ctx.lineWidth=3;ctx.stroke()}EMBED_LAYERS.divs.forEach(d=>{poly(d.polys);ctx.strokeStyle='rgba(255,255,255,.9)';ctx.lineWidth=1.2;ctx.stroke()});return}
    if(!v.sat){ctx.fillStyle='#F4F6F9';ctx.fillRect(0,0,v.W,v.H);poly(EMBED_LAYERS.mask);ctx.fillStyle='#E6EAF0';ctx.fill('evenodd')}
    const g=new Map();EMBED_PIECES.forEach((p,j)=>{if(!v.vis(j))return;const c=C.get(j);if(!c)return;(g.get(c)||g.set(c,[]).get(c)).push(p[3])});
    g.forEach((rs,c)=>{ctx.beginPath();rs.forEach(ring);ctx.globalAlpha=v.sat?.88:1;ctx.fillStyle=c;ctx.fill();ctx.globalAlpha=1;ctx.strokeStyle=v.sat?'rgba(255,255,255,.55)':'rgba(14,42,71,.22)';ctx.lineWidth=.5;ctx.stroke()});
    if(S2.sel){ctx.beginPath();EMBED_PIECES.forEach(p=>{if(s2Pid(p)===S2.sel)ring(p[3])});ctx.strokeStyle='#0070C9';ctx.lineWidth=3;ctx.stroke()}
    EMBED_LAYERS.divs.forEach(d=>{poly(d.polys);ctx.strokeStyle=v.sat?'rgba(255,255,255,.75)':'#0E2A47';ctx.lineWidth=1.1;ctx.stroke()})};
  if(!cv._s2c){cv._s2c=1;cv.addEventListener('click',e=>{if(!im.v||!im.v.geo)return;const r=cv.getBoundingClientRect(),[lo,la]=im.v.geo(e.clientX-r.left,e.clientY-r.top),j=pieceAt(lo,la);if(j<0)return;const pid=s2Pid(EMBED_PIECES[j]);if(!pid)return;S2.sel=pid;im.render();s2Izq(true)});
    cv.addEventListener('dblclick',()=>{if(S2.sel){const L=EMBED_PIECES.filter(p=>s2Pid(p)===S2.sel);if(L.length){imIrA(im,L,3);im.render()}}});
    cv.addEventListener('mouseleave',()=>{$('#s2Tip').style.display='none'})}
  if(S2.cmp){const key=S2.div||'all';if(im._vkey!==key){const sel=S2.div?EMBED_PIECES.filter(p=>p[0]===+S2.div):[],bb=bboxPts(sel.length?sel.flatMap(p=>p[3]):EMBED_LAYERS.mask.flatMap(p=>p[0]));if(im.fit(bb,Math.max(480,Math.min(window.innerHeight-200,860))))im._vkey=key}
    s2CmpPrep();im.draw=v=>s2CmpDraw(v,C);im.render();s2CmpLey();return}
  const key=S2.div||'all';if(im._vkey!==key){const sel=S2.div?EMBED_PIECES.filter(p=>p[0]===+S2.div):[],bb=bboxPts(sel.length?sel.flatMap(p=>p[3]):EMBED_LAYERS.mask.flatMap(p=>p[0]));if(im.fit(bb,Math.max(480,Math.min(window.innerHeight-200,860))))im._vkey=key}
  im.render();const M=S2_MOD[m];if(m==='rgb'){const it=S2.rgb&&S2.rgb.get(S2.fecha);$('#s2Ley').innerHTML=`<b>Color natural</b><span>${it&&it.f?`Imagen del ${s2F(it.f)}${it.f!==S2.fecha?' (la más cercana con pocas nubes)':''}`:'Buscando la imagen…'}</span><span>Sentinel-2 · Microsoft Planetary Computer</span>`;return}$('#s2Ley').innerHTML=`<b>${M.n}</b>${M.cl.map((t,k)=>`<span><i style="background:${s2ClCol(m,k)}"></i>${t}</span>`).join('')}<span><i style="background:#C9D1DB"></i>Sin dato</span>`}
/* ---------- gráficos reutilizables ---------- */
function s2Lineas(X,S,o={}){const all=S.flatMap(s=>s.v).filter(x=>x!=null&&!isNaN(x));if(!all.length)return'<p class="note">Sin datos.</p>';
  const W=o.w||620,H=o.h||230,L=46,R=10,T=12,B=o.xt?40:28,lo=Math.min(...all),hi=Math.max(...all),pad=(hi-lo)*.12||.05,y0=lo-pad,y1=hi+pad,Xp=k=>L+(W-L-R)*k/Math.max(X.length-1,1),Y=v=>T+(H-T-B)*(1-(v-y0)/(y1-y0)),dec=o.dec??2;
  let g='';for(let k=0;k<=4;k++){const v=y0+(y1-y0)*k/4;g+=`<line x1="${L}" x2="${W-R}" y1="${Y(v)}" y2="${Y(v)}" stroke="#E5EBF1"/><text x="${L-6}" y="${Y(v)+3}" text-anchor="end" font-size="10" fill="#5B6B7C">${v.toFixed(dec)}</text>`}
  const paso=Math.ceil(X.length/14);X.forEach((x,k)=>{if(k%paso===0)g+=`<text x="${Xp(k)}" y="${H-B+15}" text-anchor="middle" font-size="10" fill="#5B6B7C">${x}</text>`});if(o.xt)g+=`<text x="${(W+L)/2}" y="${H-4}" text-anchor="middle" font-size="10.5" fill="#3D4F63">${o.xt}</text>`;
  S.forEach(s=>{const pts=s.v.map((v,k)=>v==null||isNaN(v)?null:[Xp(k),Y(v),v,X[k]]).filter(Boolean);g+=`<path d="${pts.map((q,k)=>`${k?'L':'M'}${q[0].toFixed(1)},${q[1].toFixed(1)}`).join('')}" fill="none" stroke="${s.c}" stroke-width="${S.length>1?2:2.6}" stroke-linejoin="round"/>`+pts.map(q=>`<circle cx="${q[0]}" cy="${q[1]}" r="2.8" fill="${s.c}"><title>${xesc(s.n)} · ${q[3]} · ${q[2].toFixed(dec+1)}</title></circle>`).join('')});
  return`<svg viewBox="0 0 ${W} ${H}" width="100%">${g}</svg>${S.length>1?`<div class="s2ley2">${S.map(s=>`<span><i style="background:${s.c}"></i>${xesc(s.n)}</span>`).join('')}</div>`:''}`}
function s2Dona(D,unidad){const tot=D.reduce((s,x)=>s+x[1],0);if(!tot)return'<p class="note">Sin datos.</p>';let a=-Math.PI/2,g='';const cx=110,cy=110,R=95,r=55;
  D.forEach(([n,v,c])=>{const b=a+v/tot*2*Math.PI,l=b-a>Math.PI?1:0,p=(t,rr)=>[cx+rr*Math.cos(t),cy+rr*Math.sin(t)];const[x1,y1]=p(a,R),[x2,y2]=p(b,R),[x3,y3]=p(b,r),[x4,y4]=p(a,r);
    g+=`<path d="M${x1},${y1}A${R},${R} 0 ${l} 1 ${x2},${y2}L${x3},${y3}A${r},${r} 0 ${l} 0 ${x4},${y4}Z" fill="${c}" stroke="#fff" stroke-width="1.5"><title>${xesc(n)} · ${fmt(v,0)} ${unidad} (${fmt(v/tot*100,1)} %)</title></path>`;a=b});
  return`<div class="s2dona"><svg viewBox="0 0 220 220" width="200">${g}<text x="110" y="106" text-anchor="middle" font-size="20" font-weight="800" fill="#0E2A47">${fmt(tot,0)}</text><text x="110" y="126" text-anchor="middle" font-size="11" fill="#5B6B7C">${unidad}</text></svg>
    <div class="s2donal">${D.map(([n,v,c])=>`<span><i style="background:${c}"></i>${xesc(n)}<b>${fmt(v,0)}</b><small>${fmt(v/tot*100,0)} %</small></span>`).join('')}</div></div>`}
/* promedio de un modelo agrupado por mes o por edad, ponderado por área (muestra cada 3 días) */
function s2Agrupar(m,claves,kf,keys){const A=s2Info(),acc=new Map(keys.map(k=>[k,[0,0]]));for(let i=0;i<S2.n;i+=3){const d=i+S2.d0;claves.forEach(k=>{const g=kf(k,d);if(g==null)return;const a=acc.get(g);if(!a)return;const x=s2Val(k,m,i);if(x==null||isNaN(x))return;const w=A.get(k).ac||1;a[0]+=x*w;a[1]+=w})}return keys.map(k=>{const a=acc.get(k);return a[1]?a[0]/a[1]:null})}
const s2Meses=()=>{const L=[];for(let d=new Date(S2.d0*864e5);d<=new Date(S2.hoy+'T12:00:00Z');d.setUTCMonth(d.getUTCMonth()+1,1))L.push(d.toISOString().slice(0,7));return L};
/* ---------- panel izquierdo del visor ---------- */
function s2Izq(soloPieza){const el=$('#s2Izq');if(!el)return;if(soloPieza&&$('#s2Pz')){s2Ficha();s2Pieza();$('#s2Ficha').scrollIntoView({behavior:'smooth',block:'nearest'});return}
  if(S2.m==='rgb'){el.innerHTML=`<div class="s2box s2ficha" id="s2Ficha"></div><div class="s2cab"><small>Imagen</small><h2>Color natural (RGB)</h2><p class="s2desc">${S2_MOD.rgb.d} Elige la fecha en la línea de imágenes; si ese día estaba nublado se usa la imagen más cercana con pocas nubes.</p></div><div class="s2box" id="s2Pz"></div>`;s2Ficha();s2Pieza();return}
  const m=S2.m,M=S2_MOD[m],i=s2Idx(),I=s2Info(),P=s2Claves(m),acTot=P.reduce((s,k)=>s+(I.get(k).ac||0),0);
  const cls=[0,0,0,0,0];let acDato=0;P.forEach(k=>{const c=s2Clase(m,s2Val(k,m,i));if(c<0)return;const a=I.get(k).ac||0;cls[c]+=a;acDato+=a});
  const sem=`<div class="s2stk">${cls.map((a,k)=>{const p=acDato?a/acDato*100:0;return p>0?`<b style="flex:${p};background:${s2ClCol(m,k)}" title="${M.cl[k]} · ${fmt(p,1)} %">${p>=7?fmt(p,0)+' %':''}</b>`:''}).join('')}</div>
    <div class="s2stkl">${cls.map((a,k)=>{const p=acDato?a/acDato*100:0;return`<span><i style="background:${s2ClCol(m,k)}"></i>${M.cl[k]}<b>${fmt(p,1)} %</b><small>${fmt(a,0)} ac</small></span>`}).join('')}</div>`;
  const fil=[S2.div?DIVN[S2.div]:'Central Romana',S2.vr,S2.cl].filter(Boolean).join(' · ');
  el.innerHTML=`<div class="s2box s2ficha" id="s2Ficha"></div><div class="s2cab"><small>${xesc(fil)}</small><h2>${M.n}</h2><p>${s2F(S2.fecha)} · ${fmt(acDato,0)} de ${fmt(acTot,0)} acres con dato</p><p class="s2desc">${M.d}</p></div>
    <div class="s2box"><h3>Distribución por clase <small>% del área el ${s2F(S2.fecha)}</small></h3>${acDato?sem:'<p class="note">Sin datos para esta fecha.</p>'}</div>
    <div class="s2box"><h3>Evolución mensual <small>promedio ponderado por área</small>${!S2.div?`<label class="s2chk"><input type="checkbox" id="s2PorDiv"${S2.porDiv?' checked':''}> por división</label>`:''}</h3><div id="s2Evo"></div></div>
    <div class="s2box" id="s2Pz"></div>
    <details class="s2box"><summary><h3>Calidad del dato y comparación con NAX</h3></summary><div id="s2Cal"></div></details>
    <details class="s2box"><summary><h3>Imágenes procesadas <small>${fmt(S2.meta.n_escenas||(S2.meta.escenas||[]).length)} · ${s2F(S2.meta.desde)} al ${s2F(S2.meta.hasta)}</small></h3></summary>${s2Escenas()}</details>`;
  s2Ficha();const pd=$('#s2PorDiv');if(pd)pd.onchange=e=>{S2.porDiv=e.target.checked;s2Evo()};s2Evo();s2Pieza();$('#s2Cal').innerHTML=s2Calidad()}
function s2Evo(){const box=$('#s2Evo');if(!box)return;const m=S2.m;if(m==='dias'||m==='err'){box.innerHTML='<p class="note">Este modelo describe la calidad del dato: ver la validación más abajo.</p>';return}
  const meses=s2Meses(),kf=(k,d)=>s2Iso(d).slice(0,7),grupos=S2.porDiv&&!S2.div?Object.keys(DIVN).map(Number):[0],I=s2Info(),todas=s2Claves(m);
  const S=grupos.map((g,gi)=>({n:g?DIVN[g]:'Promedio',c:g?S2_PAL[gi%S2_PAL.length]:'#0E2A47',v:s2Agrupar(m,g?todas.filter(k=>I.get(k).div===g):todas,kf,meses)})).filter(x=>x.v.some(v=>v!=null));
  box.innerHTML=s2Lineas(meses.map(x=>S2_MES[+x.slice(5,7)-1]+' '+x.slice(2,4)),S,{dec:S2_MOD[m].dec})}
/* pieza seleccionada: serie con relleno de nubes (o humedad), NAX y modelos de NAX */
function s2Pieza(){const box=$('#s2Pz');if(!box)return;const pid=S2.sel,m=S2.m;if(!pid){box.innerHTML=`<h3>Pieza seleccionada</h3><p class="note">Haz clic en una pieza del mapa (o búscala por tablón) para ver su serie con el relleno de nubes.</p>`;return}
  const p=EMBED_PIECES.find(q=>s2Pid(q)===pid),inf=s2Info().get(pid),tit=p&&DIVN[p[0]]?`${DIVN[p[0]]} · Tablón ${p[1]} · Pieza ${p[2]}`:'Pieza fuera de las divisiones',NX=S2.nax&&S2.nax.get(pid),O=(S2.obs.get(pid)||[]),z=S2.Z.get(pid),n=S2.n,W=620,H=240,L=46,R=48,T=12,B=28,X=i=>L+(W-L-R)*i/Math.max(n-1,1),hoyI=s2Idx();
  let g='',ley='',lo,hi,Y,dec=S2_MOD[m].dec;
  const ejes=()=>{for(let k=0;k<=4;k++){const v=lo+(hi-lo)*k/4;g+=`<line x1="${L}" x2="${W-R}" y1="${Y(v)}" y2="${Y(v)}" stroke="#E5EBF1"/><text x="${L-6}" y="${Y(v)+3}" text-anchor="end" font-size="10" fill="#5B6B7C">${v.toFixed(dec)}</text>`}
    s2Meses().forEach(mm=>{const i=s2Dn(mm+'-01')-S2.d0;if(i>=0)g+=`<text x="${X(i)+2}" y="${H-B+14}" font-size="10" fill="#5B6B7C">${S2_MES[+mm.slice(5,7)-1]}</text>`});
    if(inf&&inf.corte!=null&&inf.corte>=S2.d0)g+=`<line x1="${X(inf.corte-S2.d0)}" x2="${X(inf.corte-S2.d0)}" y1="${T}" y2="${H-B}" stroke="#7B4FD6" stroke-width="1.5"/><text x="${X(inf.corte-S2.d0)+3}" y="${T+10}" font-size="10" fill="#7B4FD6">corte</text>`;
    g+=`<line x1="${X(hoyI)}" x2="${X(hoyI)}" y1="${T}" y2="${H-B}" stroke="#EE3B33" stroke-dasharray="3 3"/>`};
  const naxL=(k,mismoEje)=>{const Lx=NX&&NX[k];if(!Lx||!Lx.length)return;const v=Lx.map(x=>x.v),a=Math.min(...v),b=Math.max(...v),Y2=mismoEje?Y:t=>T+(H-T-B)*(1-(t-a)/((b-a)||1));
    Lx.forEach(x=>{const i=s2Dn(x.f)-S2.d0;if(i<0)return;const cx=X(i),cy=Y2(x.v);g+=`<rect x="${cx-5}" y="${cy-5}" width="10" height="10" transform="rotate(45 ${cx} ${cy})" fill="#F28C28" stroke="#fff" stroke-width="1.5"><title>NAX ${xesc(k)} · ${s2F(x.f)} · ${x.v.toFixed(2)}</title></rect>`});
    if(!mismoEje)for(let k2=0;k2<=4;k2++){const t=a+(b-a)*k2/4;g+=`<text x="${W-R+5}" y="${Y2(t)+3}" font-size="10" fill="#F28C28">${t.toFixed(t<10?2:0)}</text>`}
    ley+=`<span><i class="rombo"></i>NAX · ${xesc(k)}${mismoEje?'':' (eje derecho)'}</span>`};
  if(m==='hum'){const Hh=(S2.hum&&S2.hum.get(pid))||[],NXL=NX&&NX.moisture_percentage_ai||[];if(!Hh.length){box.innerHTML=`<h3>${tit}</h3><p class="note">Sin pasadas de radar para esta pieza.</p>`;return}
    const v=Hh.map(x=>x[1]).concat(NXL.map(x=>x.v));lo=Math.min(...v)-3;hi=Math.max(...v)+3;Y=t=>T+(H-T-B)*(1-(t-lo)/(hi-lo));ejes();
    const pts=Hh.map(x=>[X(x[0]-S2.d0),Y(x[1]),x]);g+=`<path d="${pts.map((q,k)=>`${k?'L':'M'}${q[0].toFixed(1)},${q[1].toFixed(1)}`).join('')}" fill="none" stroke="#35978F" stroke-width="2"/>`+pts.map(q=>`<circle cx="${q[0]}" cy="${q[1]}" r="3" fill="#01665E"><title>${s2F(s2Iso(q[2][0]))} · ${q[2][1].toFixed(0)} %</title></circle>`).join('');
    ley=`<span><i style="background:#01665E;border-radius:50%"></i>Modelo propio (cada pasada del radar)</span>`;naxL('moisture_percentage_ai',true)}
  else{const k=m==='dias'||m==='err'||m==='rgb'?'ndvi':m;if(!z){box.innerHTML=`<h3>${tit}</h3><p class="note">Sin imágenes limpias de esta pieza.</p>`;return}dec=S2_MOD[k].dec+1;
    const ser=Array.from(z[k]),ov=O.map(o=>o[{ndvi:1,ndre:2,ndmi:3}[k]]),all=ser.slice(z.first).concat(ov);lo=Math.min(...all)-.03;hi=Math.max(...all)+.03;Y=t=>T+(H-T-B)*(1-(t-lo)/(hi-lo));ejes();
    const up=[],dn=[];for(let i=z.first;i<n;i+=2){const e=s2ErrDe(z.dias[i],i>z.last)||0;up.push(`${X(i).toFixed(1)},${Y(ser[i]+e).toFixed(1)}`);dn.push(`${X(i).toFixed(1)},${Y(ser[i]-e).toFixed(1)}`)}
    g+=`<path d="M${up.join('L')}L${dn.reverse().join('L')}Z" fill="#0070C9" fill-opacity=".12"/>`;
    g+=`<path d="${ser.slice(z.first,z.last+1).map((v,j)=>`${j?'L':'M'}${X(j+z.first).toFixed(1)},${Y(v).toFixed(1)}`).join('')}" fill="none" stroke="#0070C9" stroke-width="2.2"/>`;
    if(z.last<n-1)g+=`<path d="M${X(z.last)},${Y(ser[z.last])}L${X(n-1)},${Y(ser[z.last])}" stroke="#0070C9" stroke-width="2" stroke-dasharray="5 4"/>`;
    O.forEach((o,j)=>{const i=o[0]-S2.d0;g+=`<circle cx="${X(i)}" cy="${Y(ov[j])}" r="3.6" fill="#0E2A47"><title>${s2F(s2Iso(o[0]))} · ${ov[j].toFixed(3)} · ${o[4]} % despejado</title></circle>`});
    ley=`<span><i style="background:#0E2A47;border-radius:50%"></i>Imagen limpia</span><span><i style="background:#0070C9;height:3px"></i>Reconstruido (relleno de nubes)</span><span><i style="background:#0070C9;opacity:.25"></i>Error esperado</span><span><i style="background:#EE3B33;height:2px"></i>Fecha elegida</span>`;
    const nk=NX&&Object.keys(NX),f=k==='ndvi'?nk&&nk.find(x=>/ndvi/i.test(x)):k==='ndmi'?nk&&(nk.find(x=>/leaf_water/i.test(x))||nk.find(x=>/moisture_percentage_ai/i.test(x))):nk&&nk.find(x=>/biomass|lai/i.test(x));if(f)naxL(f,k==='ndvi')}
  const v=m==='rgb'?s2Val(pid,'ndvi',hoyI):s2Val(pid,m,hoyI),mods=NX?Object.keys(NX).sort().map(k=>{const Lx=NX[k],u=Lx[Lx.length-1];return`<span><b>${xesc(k)}</b>${u.v.toFixed(Math.abs(u.v)<10?3:1)}<small>${s2F(u.f)}</small></span>`}).join(''):'';
  box.innerHTML=`<h3>${tit}</h3><p class="s2pzd">${inf?`${xesc(inf.vr)} · ${xesc(inf.cl)} · ${fmt(inf.ac,1)} ac${inf.corte!=null?` · último corte ${s2F(s2Iso(inf.corte))}`:''}`:''}<br>${S2_MOD[m==='rgb'?'ndvi':m].n} el ${s2F(S2.fecha)}: <b>${s2Fmt(m==='rgb'?'ndvi':m,v)}</b>${m!=='hum'&&z?` · ${S2.obsHoy&&S2.obsHoy.has(pid)?'imagen limpia ese día':`reconstruido (imagen más cercana a ${z.dias[hoyI]} días)`}`:''}</p>
    <svg viewBox="0 0 ${W} ${H}" width="100%">${g}</svg><div class="s2ley2">${ley}</div>${mods?`<h4 class="s2h4">Modelos de NAX en esta pieza <small>último valor</small></h4><div class="s2mods">${mods}</div>`:''}`}
/* calidad del dato: validación del relleno, modelo de humedad y comparación con NAX */
function s2Calidad(){const val=S2.meta.validacion||{},NX=S2.meta.nax||{},h=S2.hmeta;
  const vt=(t,tit)=>val[t]&&val[t].length?`<div><h4 class="s2h4">${tit}</h4><table class="s2t"><tr><th>Días a la imagen</th><th class="n">Casos</th><th class="n">Error NDVI</th></tr>${val[t].map(r=>`<tr><td>${r.dias}</td><td class="n">${fmt(r.n)}</td><td class="n"><b>± ${r.rmse.toFixed(3)}</b></td></tr>`).join('')}</table></div>`:'';
  const rc=r=>`<b style="color:${Math.abs(r)>=.8?'#1A9850':Math.abs(r)>=.5?'#B7791F':'#C62828'}">${r.toFixed(2)}</b>`,q=o=>o?`${rc(o.r)} <small>r</small> · ± ${o.rmse.toFixed(1)} pts`:'–';
  const cmp=(NX.comparacion||[]).map(c=>{const o=c.reconstruido||c.observado;return o?`<tr><td>${{ndvi:'Vigor (NDVI)',ndre:'Clorofila (NDRE)',ndmi:'Agua en la planta (NDMI)'}[c.var]}</td><td>${xesc(c.prod)}</td><td class="n">${rc(o.r)}</td><td class="n">${fmt(o.n)}</td></tr>`:''}).join('');
  return`<p class="note">Para saber cuánto confiar en un dato reconstruido, el robot oculta imágenes reales, las reconstruye y mide el error. "Entre imágenes" = el dato queda entre dos imágenes limpias; "Valor de hoy" = cuando la última imagen limpia tiene varios días.</p>
    <div class="s2g2">${vt('interior','Relleno entre imágenes')}${vt('final','Valor de hoy')}</div>
    ${h?`<h4 class="s2h4">Modelo propio de humedad <small>${fmt(h.etiquetas)} valores de NAX · ${fmt(h.piezas)} piezas · ${h.fechas} fechas</small></h4><table class="s2t"><tr><th>Prueba</th><th>Modelo propio</th><th>Sin modelo</th></tr><tr><td>Piezas nunca vistas</td><td>${q(h.piezas_nuevas)}</td><td>${q(h.base_piezas_nuevas)}</td></tr>${h.fechas_futuras?`<tr><td>Fechas futuras</td><td>${q(h.fechas_futuras)}</td><td>${q(h.base_fechas_futuras)}</td></tr>`:''}</table>
      <div class="s2imp">${(h.importancia||[]).slice(0,6).map(([n,v])=>`<div><span>${xesc(n)}</span><i><b style="width:${Math.max(0,v/Math.max(...h.importancia.map(x=>x[1]),1e-9)*100)}%"></b></i></div>`).join('')}</div>`:''}
    ${cmp?`<h4 class="s2h4">Comparación con NAX <small>misma pieza y fecha · correlación</small></h4><table class="s2t"><tr><th>Modelo propio</th><th>Modelo NAX</th><th class="n">r</th><th class="n">Casos</th></tr>${cmp}</table><p class="note">r cerca de 1 = dicen lo mismo; negativo = van en sentido contrario (la humedad del suelo de NAX no es el agua de la planta).</p>`:''}
    ${(NX.modelos||[]).length?`<h4 class="s2h4">Modelos de NAX disponibles para entrenar</h4><div class="s2mods">${NX.modelos.map(x=>`<span><b>${xesc(x.prod)}</b>${fmt(x.piezas)} piezas · ${x.fechas} fechas</span>`).join('')}</div>`:''}`}
const s2Escenas=()=>`<div class="s2esc"><table class="s2t"><tr><th>Fecha</th><th>Escena</th><th class="n">Nubes</th><th class="n">Piezas despejadas</th></tr>${(S2.meta.escenas||[]).slice().reverse().map(e=>`<tr><td>${s2F(e.fecha)}</td><td><small>${xesc(e.id)}</small></td><td class="n">${fmt(e.nubes,0)} %</td><td class="n">${fmt(e.piezas)}</td></tr>`).join('')}</table></div><p class="note">Sentinel-2 L2A (Copernicus) · catálogo abierto Earth Search (AWS) · radar Sentinel-1 RTC (Planetary Computer). Actualizado ${new Date(S2.meta.upd).toLocaleString('es-DO')}.</p>`;
/* ---------- analítica ---------- */
function s2Analitica(el){const I=s2Info(),todas=[...I.keys()].filter(s2Pasa),conD=todas.filter(k=>S2.Z.has(k)),ac=L=>L.reduce((s,k)=>s+(I.get(k).ac||0),0),F=s2Fechas().filter(x=>!x.hoy),ult=F[F.length-1];
  const gaps=F.slice(-12).map((x,i,a)=>i?s2Dn(x.f)-s2Dn(a[i-1].f):null).filter(Boolean).sort((a,b)=>a-b),paso=gaps.length?gaps[Math.floor(gaps.length/2)]:5,prox=ult?s2Iso(s2Dn(ult.f)+paso):null;
  const ed=[0,0,0,0,0,0,0],edL=['0–3 meses','3–6','6–9','9–12','12–15','15–18','> 18 / sin dato'],hoyD=s2Dn(S2.hoy);todas.forEach(k=>{const e=s2Edad(k,hoyD),b=e==null?6:Math.min(6,Math.floor(e/3));ed[b]+=I.get(k).ac||0});
  const vr=new Map();todas.forEach(k=>{const o=I.get(k);vr.set(o.vr,(vr.get(o.vr)||0)+o.ac)});const vrL=[...vr.entries()].sort((a,b)=>b[1]-a[1]),top=vrL.slice(0,9),otras=vrL.slice(9).reduce((s,x)=>s+x[1],0);
  const EC=['#D6E6F5','#85B4DF','#2F7BC0','#1E5E14','#7CB342','#F59E0B','#B0B7C3'];
  const mods=Object.entries(S2_MOD).filter(([k])=>!['dias','err'].includes(k)&&(k!=='hum'||S2.hum));if(!mods.some(([k])=>k===S2.ma))S2.ma='ndvi';
  el.innerHTML=`<div class="s2kpi"><div class="card"><small>Fecha de imagen</small><b>${ult?s2F(ult.f):'–'}</b><em>última imagen Sentinel-2 procesada${ult&&ult.nub!=null?` · ${fmt(ult.nub,0)} % nubes`:''}</em></div>
      <div class="card"><small>Fecha de próxima imagen</small><b>${prox?s2F(prox):'–'}</b><em>estimada: pasa cada ${paso} días</em></div>
      <div class="card"><small>Acres totales</small><b>${fmt(ac(todas),0)}</b><em>${fmt(todas.length)} piezas de la cartografía</em></div>
      <div class="card"><small>Acres analizados</small><b>${fmt(ac(conD),0)}</b><em>piezas con serie satelital (${fmt(ac(conD)/Math.max(ac(todas),1)*100,1)} %)</em></div></div>
    <div class="s2g2"><div class="card"><h3 class="s2h3">Edad de la caña y acres <small>desde el último corte</small></h3>${s2Dona(ed.map((v,i)=>[edL[i],v,EC[i]]).filter(x=>x[1]>0),'acres')}</div>
      <div class="card"><h3 class="s2h3">Variedad y acres</h3>${s2Dona(top.map(([n,v],i)=>[n,v,S2_PAL[i%S2_PAL.length]]).concat(otras?[['Otras',otras,'#C9D1DB']]:[]),'acres')}</div></div>
    <div class="card"><div class="s2tabs s2tabs2" role="tablist">${mods.map(([k,v])=>`<button role="tab" data-k="${k}" aria-selected="${S2.ma===k}">${v.n}</button>`).join('')}</div><div id="s2An"></div></div>`;
  $$('.s2tabs2 button').forEach(b=>b.onclick=()=>{S2.ma=b.dataset.k;s2Analitica(el)});s2AnModelo()}
function s2AnModelo(){const box=$('#s2An');if(!box)return;const m=S2.ma,M=S2_MOD[m],I=s2Info(),todas=s2Claves(m),meses=s2Meses();
  const grupos=!S2.div?[0,...Object.keys(DIVN).map(Number)]:[+S2.div];
  const Sm=grupos.map((g,gi)=>({n:g?DIVN[g]:'Central Romana',c:g?S2_PAL[gi%S2_PAL.length]:'#0E2A47',v:s2Agrupar(m,g?todas.filter(k=>I.get(k).div===g):todas,(k,d)=>s2Iso(d).slice(0,7),meses)})).filter(x=>x.v.some(v=>v!=null));
  const edades=[...Array(19).keys()],Se=grupos.map((g,gi)=>({n:g?DIVN[g]:'Central Romana',c:g?S2_PAL[gi%S2_PAL.length]:'#0E2A47',v:s2Agrupar(m,g?todas.filter(k=>I.get(k).div===g):todas,(k,d)=>{const e=s2Edad(k,d);return e==null||e>18.99?null:Math.floor(e)},edades)})).filter(x=>x.v.some(v=>v!=null));
  const vr=new Map();todas.forEach(k=>{const o=I.get(k);vr.set(o.vr,(vr.get(o.vr)||0)+o.ac)});const tv=[...vr.entries()].sort((a,b)=>b[1]-a[1]).slice(0,6).map(x=>x[0]);
  const Sv=tv.map((v,i)=>({n:v,c:S2_PAL[i%S2_PAL.length],v:s2Agrupar(m,todas.filter(k=>I.get(k).vr===v),(k,d)=>{const e=s2Edad(k,d);return e==null||e>18.99?null:Math.floor(e)},edades)})).filter(x=>x.v.some(v=>v!=null));
  box.innerHTML=`<p class="s2desc">${M.d}</p><div class="s2g2"><div><h3 class="s2h3">Promedio de ${M.n.toLowerCase()} por mes</h3>${s2Lineas(meses.map(x=>S2_MES[+x.slice(5,7)-1]+' '+x.slice(2,4)),Sm,{dec:M.dec})}
      <p class="note">Promedio de cada mes, ponderado por el área de cada pieza, con los valores reconstruidos de cada día (relleno de nubes).</p></div>
    <div><h3 class="s2h3">Promedio de ${M.n.toLowerCase()} por edad (meses)</h3>${s2Lineas(edades.map(String),Se,{dec:M.dec,xt:'Edad de la caña (meses desde el último corte)'})}
      <p class="note">Curva de crecimiento: cada pieza aporta según la edad que tenía en cada fecha. Por ahora hay un año de imágenes, así que no todas las edades tienen piezas de todas las divisiones.</p></div></div>
    <h3 class="s2h3">Curva por edad de las variedades principales</h3>${s2Lineas(edades.map(String),Sv,{dec:M.dec,xt:'Edad de la caña (meses)',w:1240,h:260})}`}

/* ficha de la pieza: por modelo, la última imagen limpia y el valor de la fecha elegida (con relleno de nubes si hace falta) */
function s2Ficha(){const box=$('#s2Ficha');if(!box)return;const pid=S2.sel;if(!pid){box.innerHTML=`<div class="s2fv"><b>Ficha de la pieza</b><span>Haz clic en una pieza del mapa (o búscala por tablón) para ver la última imagen de cada modelo y, si está nublada, el valor reconstruido.</span></div>`;return}
  const P=EMBED_PIECES.filter(p=>s2Pid(p)===pid),p=P[0],inf=s2Info().get(pid),O=S2.obs.get(pid)||[],z=S2.Z.get(pid),i=s2Idx(),d=i+S2.d0,last=[...O].reverse().find(o=>o[0]<=d);
  // silueta de la pieza
  const bb=bboxPts(P.flatMap(q=>q[3])),la=(bb[1]+bb[3])/2*Math.PI/180,sx=Math.cos(la),w=(bb[2]-bb[0])*sx,h=bb[3]-bb[1],sc=56/Math.max(w,h,1e-9),ox=(64-w*sc)/2,oy=(64-h*sc)/2;
  const sil=c=>`<svg viewBox="0 0 64 64" width="50" height="50">${P.map(q=>`<path d="${q[3].map((pt,k)=>`${k?'L':'M'}${(ox+(pt[0]-bb[0])*sx*sc).toFixed(1)},${(oy+(bb[3]-pt[1])*sc).toFixed(1)}`).join('')}Z" fill="${c||'#C9D1DB'}" stroke="#0E2A47" stroke-width="1.2"/>`).join('')}</svg>`;
  const tarjeta=m=>{const M=S2_MOD[m];let ultV=null,ultF=null,hoyV=s2Val(pid,m,i),est='',err=null;
    if(m==='hum'){const L=(S2.hum&&S2.hum.get(pid))||[],u=[...L].reverse().find(x=>x[0]<=d);if(u){ultV=u[1];ultF=s2Iso(u[0])}est=u&&d-u[0]<=12?`pasada de radar hace ${d-u[0]} días`:'sin pasada de radar reciente'}
    else{if(last){ultV=last[{ndvi:1,ndre:2,ndmi:3}[m]];ultF=s2Iso(last[0])}if(z){const dd=z.dias[i];err=s2ErrDe(dd,i>z.last);est=dd===0?'imagen limpia ese día':`reconstruido · imagen más cercana a ${dd} días`}}
    const rell=m!=='hum'&&z&&z.dias[i]>0;
    return`<button type="button" class="s2tj${m===S2.m?' on':''}" data-k="${m}"><div class="s2tjs">${sil(s2Color(m,hoyV))}</div><div class="s2tjt"><small>${M.n}</small>
      <b>${s2Fmt(m,hoyV)}${err!=null&&rell?` <em>± ${err.toFixed(m==='ndvi'?3:2)}</em>`:''}</b>${rell?'<span class="s2tag">relleno de nubes</span>':''}
      <span>${est}</span><span class="s2ult">Última ${m==='hum'?'pasada':'imagen limpia'}: ${ultF?`${s2F(ultF)} · <b>${s2Fmt(m,ultV)}</b>`:'–'}</span></div></button>`};
  const mods=['ndvi','ndre','ndmi'].concat(S2.hum?['hum']:[]);
  box.innerHTML=`<div class="s2fh"><div><small>Ficha de la pieza · ${s2F(S2.fecha)}</small><h3>${p&&DIVN[p[0]]?`${DIVN[p[0]]} · Tablón ${p[1]} · Pieza ${p[2]}`:'Pieza fuera de las divisiones'}</h3>
      <p>${inf?`${xesc(inf.vr)} · ${xesc(inf.cl)} · ${fmt(inf.ac,1)} ac${inf.corte!=null?` · último corte ${s2F(s2Iso(inf.corte))} (${fmt((d-inf.corte)/30.44,1)} meses)`:''}`:''} · ${fmt(O.length)} imágenes limpias en el año</p></div>
      <div class="s2fb"><button type="button" id="s2Zoom">Acercar a la pieza</button><button type="button" id="s2Cerrar" aria-label="Quitar selección">✕</button></div></div>
    <div class="s2rgbs" id="s2Rgbs"><p class="note">Buscando la imagen RGB de la pieza…</p></div>
    <div class="s2tjs-g">${mods.map(tarjeta).join('')}</div>`;
  s2RgbFicha(pid,P,d,last);
  box.querySelectorAll('.s2tj').forEach(b=>b.onclick=()=>{S2.m=b.dataset.k;s2Todo()});
  $('#s2Zoom').onclick=()=>{imIrA(S2.im,P,3);S2.im.render()};$('#s2Cerrar').onclick=()=>{S2.sel=null;S2.im.render();s2Ficha();s2Pieza()}}

/* ---------- imagen RGB (Sentinel-2 L2A, Microsoft Planetary Computer: búsqueda STAC y teselas/recortes ya renderizados) ---------- */
const S2_PC='https://planetarycomputer.microsoft.com/api',S2_PCQ='collection=sentinel-2-l2a&assets=visual&asset_bidx=visual%7C1%2C2%2C3&nodata=0';
async function s2PcBuscar(bbox,desde,hasta,lim=20){const r=await fetch(S2_PC+'/stac/v1/search',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({collections:['sentinel-2-l2a'],bbox,datetime:`${desde}T00:00:00Z/${hasta}T23:59:59Z`,limit:lim,sortby:[{field:'datetime',direction:'desc'}]})});if(!r.ok)return[];const j=await r.json();return(j.features||[]).map(f=>({id:f.id,f:f.properties.datetime.slice(0,10),nub:f.properties['eo:cloud_cover']}))}
/* imágenes del día elegido para el mapa; si ese día no hay o está muy nublado, la más cercana anterior con < 40 % de nubes */
async function s2RgbItems(fecha){S2.rgb=S2.rgb||new Map();if(S2.rgb.has(fecha))return S2.rgb.get(fecha);const o={f:null,ids:[]};S2.rgb.set(fecha,o);
  const bb=bboxPts(EMBED_LAYERS.mask.flatMap(p=>p[0]));try{const L=await s2PcBuscar(bb,s2Iso(s2Dn(fecha)-25),fecha,40);const dias=[...new Set(L.map(x=>x.f))].sort().reverse();
    const ok=dias.find(f=>{const g=L.filter(x=>x.f===f);return g.reduce((s,x)=>s+x.nub,0)/g.length<40})||dias[0];if(ok){o.f=ok;o.ids=L.filter(x=>x.f===ok).map(x=>x.id)}}catch(e){}
  if(S2.m==='rgb'&&S2.fecha===fecha&&S2.im){S2.im.render();s2Mapa()}return o}
const S2_TT=new Map();
function s2RgbDibujar(im,v,it0){const ctx=v.ctx,it=it0||S2.rgb&&S2.rgb.get(S2.fecha);ctx.fillStyle='#1d2a24';ctx.fillRect(0,0,v.W,v.H);if(!it||!it.ids.length)return;
  const W=v.W,H=v.H,zf=Math.log2(im.sc/256),z=Math.max(8,Math.min(16,Math.round(zf))),n=2**z,ts=im.sc/n,ox=im.cx*im.sc-W/2,oy=im.cy*im.sc-H/2;
  it.ids.forEach(id=>{for(let ty=Math.floor(oy/ts);ty<=Math.floor((oy+H)/ts);ty++)for(let tx=Math.floor(ox/ts);tx<=Math.floor((ox+W)/ts);tx++){if(ty<0||ty>=n)continue;const xx=((tx%n)+n)%n,k=id+'/'+z+'/'+xx+'/'+ty;let t=S2_TT.get(k);
    if(!t){t={img:new Image(),ok:false};S2_TT.set(k,t);t.img.crossOrigin='anonymous';t.img.onload=()=>{t.ok=true;im.render()};t.img.onerror=()=>{t.dead=true};t.img.src=`${S2_PC}/data/v1/item/tiles/WebMercatorQuad/${z}/${xx}/${ty}@1x?${S2_PCQ}&item=${encodeURIComponent(id)}`}
    if(t.ok)ctx.drawImage(t.img,tx*ts-ox,ty*ts-oy,ts+.5,ts+.5)}})}
/* recortes RGB de la pieza: fecha elegida y última imagen limpia de la pieza */
async function s2RgbFicha(pid,P,d,last){const box=$('#s2Rgbs');if(!box)return;const b0=bboxPts(P.flatMap(q=>q[3])),la=(b0[1]+b0[3])/2*Math.PI/180,cl=Math.cos(la),cx=(b0[0]+b0[2])/2,cy=(b0[1]+b0[3])/2,half=Math.max((b0[2]-b0[0])*cl,b0[3]-b0[1])*.75+.0015,bb=[cx-half/cl,cy-half*.75,cx+half/cl,cy+half*.75],Wp=360,Hp=270;
  const marco=(it,tit,sub)=>{if(!it)return`<figure class="s2rgb"><div class="s2rgbv">Sin imagen</div><figcaption><b>${tit}</b><span>${sub}</span></figcaption></figure>`;
    const url=`${S2_PC}/data/v1/item/crop/${bb.join(',')}/${Wp}x${Hp}.png?${S2_PCQ}&item=${encodeURIComponent(it.id)}`,ol=P.map(q=>`<path d="${q[3].map((pt,k)=>`${k?'L':'M'}${((pt[0]-bb[0])/(bb[2]-bb[0])*Wp).toFixed(1)},${((bb[3]-pt[1])/(bb[3]-bb[1])*Hp).toFixed(1)}`).join('')}Z" fill="none" stroke="#FFD400" stroke-width="2.2"/>`).join('');
    return`<figure class="s2rgb"><div class="s2rgbi"><img src="${url}" alt="Imagen RGB de la pieza del ${s2F(it.f)}" loading="lazy" onerror="this.parentNode.classList.add('err')"><svg viewBox="0 0 ${Wp} ${Hp}" preserveAspectRatio="none">${ol}</svg></div><figcaption><b>${tit}</b><span>${s2F(it.f)} · ${fmt(it.nub,0)} % nubes en la escena</span></figcaption></figure>`};
  try{const fe=s2Iso(d),L=await s2PcBuscar(bb,s2Iso(Math.min(d,last?last[0]:d)-20),fe,50),cerca=n=>L.reduce((b,x)=>{const dd=Math.abs(s2Dn(x.f)-n);return!b||dd<b.dd||(dd===b.dd&&x.nub<b.x.nub)?{x,dd}:b},null),hoy=(L.find(x=>x.f===fe)||(cerca(d)||{}).x)||null,
      u=last?cerca(last[0]):null,ult=u?u.x:null;
    if(S2.sel!==pid)return;box.innerHTML=marco(hoy,hoy&&hoy.f===fe?'Fecha elegida':'Imagen más cercana a la fecha','')+marco(ult,u&&u.dd===0?'Última imagen limpia de la pieza':`Cerca de la última imagen limpia (${s2F(s2Iso(last[0]))})`,'')+`<p class="s2rgbn">Contorno amarillo = la pieza. Las nubes pueden tapar la escena aunque la pieza esté despejada.</p>`}
  catch(e){box.innerHTML='<p class="note">No se pudo cargar la imagen RGB.</p>'}}

/* ================= COMPARAR: imagen sin relleno vs. con relleno de nubes (cortina deslizable) ================= */
const S2_CI={ndvi:1,ndre:2,ndmi:3};
const s2CmpM=()=>S2_CI[S2.m]?S2.m:'ndvi';
const s2EsImg=f=>s2Fechas().some(x=>x.f===f&&x.nub!=null);
function s2Nublada(){const L=s2Fechas().filter(x=>x.nub!=null&&x.nub>=25&&x.nub<=85&&x.pz>0);return(L[L.length-1]||s2Fechas().filter(x=>x.nub!=null).pop()||{}).f}
function s2CmpBar(){const b=$('#s2Cmpb');if(!b)return;
  if(!S2.cmp){b.innerHTML=`<button type="button" class="s2cmpgo" id="s2CmpOn"><b>⇆ Comparar</b><span>imagen sin relleno vs. con relleno de nubes</span></button>`;$('#s2CmpOn').onclick=()=>{S2.cmp=true;S2.swX=S2.swX||.5;S2.izq=S2.izq||'rgb';if(!s2EsImg(S2.fecha)){const f=s2Nublada();if(f)S2.fecha=f}s2Todo()};return}
  const m=s2CmpM(),M=S2_MOD[m];
  b.innerHTML=`<div class="s2cmpx"><b>⇆ Comparando</b>
    <label>Izquierda<select id="s2Izq2"><option value="rgb"${S2.izq==='rgb'?' selected':''}>Foto real del satélite (con nubes)</option><option value="raw"${S2.izq==='raw'?' selected':''}>${M.n} sin relleno (solo lo que se ve)</option></select></label>
    <span class="s2cmpd">Derecha: <b>${M.n} con relleno de nubes</b></span>
    <button type="button" id="s2Nub">☁ Ir a una fecha nublada</button>
    <button type="button" id="s2Play">${S2.play?'■ Detener':'▶ Animar fechas'}</button>
    <button type="button" id="s2CmpOff" class="s2x" aria-label="Salir de la comparación">✕ Salir</button></div>
    <div class="s2cmps" id="s2CmpS"></div>`;
  $('#s2Izq2').onchange=e=>{S2.izq=e.target.value;s2Mapa()};
  $('#s2Nub').onclick=()=>{const f=s2Nublada();if(f){S2.fecha=f;s2Todo()}};
  $('#s2Play').onclick=()=>s2Animar();
  $('#s2CmpOff').onclick=()=>{S2.cmp=false;s2Parar();s2Todo()}}
function s2Parar(){if(S2.play){clearInterval(S2.play);S2.play=0}const b=$('#s2Play');if(b)b.textContent='▶ Animar fechas'}
function s2Animar(){if(S2.play){s2Parar();return}
  const L=s2Fechas().filter(x=>x.nub!=null).map(x=>x.f);let k=L.indexOf(S2.fecha);if(k<0||k>=L.length-1)k=Math.max(0,L.length-25);
  const paso=()=>{if(!S2.cmp||!$('#s2Map')){s2Parar();return}k=(k+1)%L.length;S2.fecha=L[k];s2PanelFecha();s2Mapa();if(S2.sel)s2Izq(true)};
  S2.play=setInterval(paso,1600);const b=$('#s2Play');if(b)b.textContent='■ Detener'}
function s2CmpPrep(){const i=s2Idx(),d=i+S2.d0,ci=S2_CI[s2CmpM()];const R=new Map();S2.obs.forEach((L,pid)=>{for(const o of L)if(o[0]===d){R.set(pid,o[ci]);break}});S2.rawHoy=R;
  if(S2.izq==='rgb'){S2.rgbX=S2.rgbX||new Map();const f=S2.fecha;if(!S2.rgbX.has(f)){const o={f,ids:[]};S2.rgbX.set(f,o);const bb=bboxPts(EMBED_LAYERS.mask.flatMap(p=>p[0]));
    s2PcBuscar(bb,f,f,40).then(L=>{o.ids=L.map(x=>x.id);o.nub=L.length?L.reduce((a,x)=>a+x.nub,0)/L.length:null;if(S2.fecha===f&&S2.im){S2.im.render();s2CmpLey()}}).catch(()=>{})}}
  if(!S2.pat){const c=document.createElement('canvas');c.width=c.height=10;const g=c.getContext('2d');g.fillStyle='#E9EDF2';g.fillRect(0,0,10,10);g.strokeStyle='#B8C2CE';g.lineWidth=2;g.beginPath();g.moveTo(-2,12);g.lineTo(12,-2);g.stroke();S2.pat=c}
  s2SwInit()}
function s2CmpDraw(v,C){const ctx=v.ctx,im=S2.im,m=s2CmpM(),sx=Math.round(v.W*(S2.swX||.5)),ring=r=>{r.forEach((q,k)=>{const[x,y]=v.px(q[0],q[1]);k?ctx.lineTo(x,y):ctx.moveTo(x,y)});ctx.closePath()},poly=P=>{ctx.beginPath();P.forEach(p=>p.forEach(ring))};
  const piezas=(col,alpha,borde)=>{const g=new Map();EMBED_PIECES.forEach((p,j)=>{if(!v.vis(j))return;const c=col(p,j);if(!c)return;(g.get(c)||g.set(c,[]).get(c)).push(p[3])});
    g.forEach((rs,c)=>{ctx.beginPath();rs.forEach(ring);ctx.globalAlpha=alpha;ctx.fillStyle=c==='PAT'?ctx.createPattern(S2.pat,'repeat'):c;ctx.fill();ctx.globalAlpha=1;ctx.strokeStyle=borde;ctx.lineWidth=.5;ctx.stroke()})};
  const fondo=()=>{ctx.fillStyle='#F4F6F9';ctx.fillRect(0,0,v.W,v.H);poly(EMBED_LAYERS.mask);ctx.fillStyle='#E6EAF0';ctx.fill('evenodd')};
  const divs=c=>{EMBED_LAYERS.divs.forEach(d=>{poly(d.polys);ctx.strokeStyle=c;ctx.lineWidth=1.1;ctx.stroke()})};
  const sel=c=>{if(!S2.sel)return;ctx.beginPath();EMBED_PIECES.forEach(p=>{if(s2Pid(p)===S2.sel)ring(p[3])});ctx.strokeStyle=c;ctx.lineWidth=3;ctx.stroke()};
  const ok=(p)=>{const k=s2Pid(p);return k&&s2Pasa(k)?k:null};
  // izquierda
  ctx.save();ctx.beginPath();ctx.rect(0,0,sx,v.H);ctx.clip();
  if(S2.izq==='rgb'){const it=S2.rgbX&&S2.rgbX.get(S2.fecha);s2RgbDibujar(im,v,it&&it.ids.length?it:{ids:[]});
    if(!(it&&it.ids.length)){ctx.fillStyle='rgba(255,255,255,.85)';ctx.font='600 14px Inter,sans-serif';ctx.textAlign='center';ctx.fillText(it?'Sin foto del satélite ese día':'Bajando la foto del satélite…',sx/2,v.H/2)}
    EMBED_PIECES.forEach((p,j)=>{if(!v.vis(j)||!ok(p))return;ctx.beginPath();ring(p[3]);ctx.strokeStyle='rgba(255,255,255,.5)';ctx.lineWidth=.5;ctx.stroke()});divs('rgba(255,255,255,.9)');sel('#FFD400')}
  else{fondo();piezas(p=>{const k=ok(p);if(!k)return null;const r=S2.rawHoy.get(k);return r==null?'PAT':s2Color(m,r)},1,'rgba(14,42,71,.22)');divs('#0E2A47');sel('#0070C9')}
  ctx.restore();
  // derecha: relleno
  const i=s2Idx();ctx.save();ctx.beginPath();ctx.rect(sx,0,v.W-sx,v.H);ctx.clip();fondo();
  piezas(p=>{const k=ok(p);if(!k)return null;return s2Color(m,s2Val(k,m,i))||'#C9D1DB'},1,'rgba(14,42,71,.22)');divs('#0E2A47');sel('#0070C9');ctx.restore();
  // línea divisoria
  ctx.fillStyle='#fff';ctx.fillRect(sx-1.5,0,3,v.H);ctx.fillStyle='rgba(14,42,71,.35)';ctx.fillRect(sx+1.5,0,1,v.H)}
function s2SwInit(){const sw=$('#s2Sw'),h=$('#s2SwH');if(!sw||sw._ok)return;sw._ok=1;
  const mover=e=>{const r=$('#s2Map').getBoundingClientRect();S2.swX=Math.max(.02,Math.min(.98,(e.clientX-r.left)/r.width));s2SwPos();S2.im&&S2.im.render()};
  h.addEventListener('pointerdown',e=>{e.stopPropagation();e.preventDefault();h.setPointerCapture(e.pointerId);h._d=1;sw.classList.add('dr')});
  h.addEventListener('pointermove',e=>{if(h._d)mover(e)});
  ['pointerup','pointercancel'].forEach(ev=>h.addEventListener(ev,()=>{h._d=0;sw.classList.remove('dr')}));
  ['dblclick','wheel','click'].forEach(ev=>h.addEventListener(ev,e=>e.stopPropagation()));
  h.addEventListener('keydown',e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){S2.swX=Math.max(.02,Math.min(.98,(S2.swX||.5)+(e.key==='ArrowLeft'?-.03:.03)));s2SwPos();S2.im.render();e.preventDefault()}});
  h.tabIndex=0;h.setAttribute('role','slider');h.setAttribute('aria-label','Cortina de comparación');s2SwPos()}
function s2SwPos(){const h=$('#s2SwH');if(h){h.style.left=((S2.swX||.5)*100)+'%';h.setAttribute('aria-valuenow',Math.round((S2.swX||.5)*100))}}
function s2CmpLey(){s2SwPos();const m=s2CmpM(),M=S2_MOD[m],i=s2Idx(),claves=[...s2Info().keys()].filter(k=>s2Pasa(k)&&S2.Z.has(k)),I=s2Info();
  let n=0,a=0,nv=0,av=0,nr=0,ar=0;claves.forEach(k=>{const ac=(I.get(k).ac)||0;n++;a+=ac;if(S2.rawHoy.has(k)){nv++;av+=ac}if(s2Val(k,m,i)!=null){nr++;ar+=ac}});
  const it=S2.rgbX&&S2.rgbX.get(S2.fecha),fe=s2Fechas().find(x=>x.f===S2.fecha),nub=fe&&fe.nub!=null?fe.nub:(it&&it.nub);
  const pv=a?av/a*100:0,pr=a?ar/a*100:0,err=s2ErrDe(10,false);
  $('#s2SwL').innerHTML=S2.izq==='rgb'?`<b>Foto real del satélite</b><small>${s2F(S2.fecha)}${nub!=null?` · ☁ ${fmt(nub,0)} % nubes`:''}</small>`:`<b>Sin relleno</b><small>solo lo que se ve ese día · ${fmt(pv,0)} % del área</small>`;
  $('#s2SwR').innerHTML=`<b>Con relleno de nubes</b><small>reconstrucción · ${fmt(pr,0)} % del área</small>`;
  const S=$('#s2CmpS');if(S)S.innerHTML=`<div class="s2k"><span>Fecha</span><b>${s2F(S2.fecha)}</b><em>${nub!=null?`☁ ${fmt(nub,0)} % de nubes en la escena`:'sin imagen ese día'}</em></div>
    <div class="s2k"><span>Área que se ve ese día</span><b>${fmt(av,0)} ac</b><em>${fmt(pv,0)} % · ${fmt(nv)} piezas</em><i style="width:${pv}%"></i></div>
    <div class="s2k on"><span>Área con dato tras el relleno</span><b>${fmt(ar,0)} ac</b><em>${fmt(pr,0)} % · ${fmt(nr)} piezas</em><i style="width:${pr}%"></i></div>
    <div class="s2k"><span>Cómo se rellena</span><b>Serie de cada pieza</b><em>suavizado Whittaker con todas sus imágenes limpias${err!=null?` · error típico ± ${fmt(err,2)} NDVI a 5–10 días`:''}</em></div>`;
  $('#s2Ley').innerHTML=`<b>${M.n}</b>${M.cl.map((t,k)=>`<span><i style="background:${s2ClCol(m,k)}"></i>${t}</span>`).join('')}<span><i style="background:repeating-linear-gradient(135deg,#E9EDF2 0 3px,#B8C2CE 3px 5px)"></i>Nube / sin dato ese día</span>`}
