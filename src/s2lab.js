/* ================= Laboratorio Sentinel-2 (apartado oculto, solo usuarios en LAB_HASH) ================= */
const S2={meta:null,snap:null,obs:new Map(),idx:'ndvi',vista:'hoy',div:'',sel:null,im:null,carg:false,sinAcceso:false};
const S2_IDX={ndvi:{n:'NDVI',d:'vigor y biomasa',r:[.15,.85]},ndre:{n:'NDRE',d:'clorofila / nitrógeno (borde rojo)',r:[.05,.55]},ndmi:{n:'NDMI',d:'humedad de la planta',r:[-.15,.45]}};
const S2_RAMPA=['#A50026','#E8553F','#F9A65A','#FEE08B','#D9EF8B','#91CF60','#1A9850','#006837'];
const s2Col=(v,[a,b])=>{if(v==null||isNaN(v))return null;const t=Math.max(0,Math.min(.9999,(v-a)/(b-a)));return S2_RAMPA[Math.floor(t*S2_RAMPA.length)]};
const s2ColDias=d=>d==null?null:d<=5?'#1A9850':d<=10?'#91CF60':d<=20?'#FEE08B':d<=40?'#F9A65A':'#A50026';
const s2ColErr=e=>e==null?null:e<=.04?'#1A9850':e<=.07?'#91CF60':e<=.1?'#FEE08B':e<=.15?'#F9A65A':'#A50026';
const s2F=d=>d?d.slice(8,10)+'/'+d.slice(5,7)+'/'+d.slice(0,4):'–';
async function s2Get(id){const r=await fetch('/api/db/'+id,{cache:'no-store'});if(r.status===404){const j=await r.json().catch(()=>({}));if(j.error==='no existe')return{__no:1}}if(!r.ok)return null;return r.json()}
async function s2Show(){const el=$('#s2Body');if(!el)return;
  if(S2.sinAcceso){el.innerHTML='<div class="card"><p>Este apartado no está disponible.</p></div>';return}
  if(!S2.meta&&!S2.carg){S2.carg=true;el.innerHTML='<div class="card"><p class="note">Cargando el laboratorio…</p></div>';
    const[m,s]=await Promise.all([s2Get('s2_meta/actual'),s2Get('s2_snap/actual')]);S2.carg=false;
    if(m&&m.__no&&!(s&&s.r)){const me=await fetch('/api/me').then(r=>r.json()).catch(()=>({}));if(!me.lab){S2.sinAcceso=true;return s2Show()}}
    if(!m||m.__no){el.innerHTML='<div class="card"><p>El robot de Sentinel-2 todavía no ha publicado datos. La primera carga (240 días de imágenes) corre en GitHub y tarda un rato.</p></div>';return}
    S2.meta=m;S2.snap=s&&s.r?s:{r:[],cols:[]}}
  if(!S2.meta)return;s2Draw()}
function s2Datos(){const M=new Map();(S2.snap.r||[]).forEach(r=>M.set(r[0],{id:r[0],ndvi:r[1],ndre:r[2],ndmi:r[3],ult:r[4],dias:r[5],err:r[6],nobs:r[7]}));return M}
const s2Div=pid=>{if(!S2.pdiv){S2.pdiv=new Map();EMBED_PIECES.forEach(p=>{const k=s2Pid(p);if(k)S2.pdiv.set(k,p[0])})}return S2.pdiv.get(pid)};
const s2Pid=p=>p[4]!==undefined&&p[4]!==null?String(p[4]):'';   // clave: índice del registro de la cartografía (igual que el robot)
function s2Draw(){const el=$('#s2Body'),m=S2.meta,D=s2Datos(),I=S2_IDX[S2.idx];
  const L=[...D.values()].filter(x=>!S2.div||s2Div(x.id)===+S2.div),med=a=>{const b=a.filter(v=>v!=null).sort((x,y)=>x-y);return b.length?b[Math.floor(b.length/2)]:null};
  const E=m.escenas||[],ult=E[E.length-1],nE=E.length,val=m.validacion||{};
  const vt=(t,tit)=>val[t]&&val[t].length?`<div><h3 class="s2h">${tit}</h3><table class="s2t"><tr><th>Días a la imagen más cercana</th><th class="n">Casos</th><th class="n">Error (RMSE NDVI)</th><th class="n">Sesgo</th></tr>${val[t].map(r=>`<tr><td>${r.dias}</td><td class="n">${fmt(r.n)}</td><td class="n"><b>${r.rmse.toFixed(3)}</b></td><td class="n">${r.sesgo>0?'+':''}${r.sesgo.toFixed(3)}</td></tr>`).join('')}</table></div>`:'';
  const NX=m.nax||{},CMP=(NX.comparacion||[]),MOD=(NX.modelos||[]);
  const intro=`<div class="card s2intro"><div><i>1</i><b>Imágenes</b><span>Cada 2 a 5 días pasa Sentinel-2. El robot baja cada imagen nueva y descarta nubes y sombras.</span></div><div><i>2</i><b>Índices por pieza</b><span>Promedio de NDVI, NDRE y NDMI de cada pieza (sin los 10 m de orilla) cuando al menos 60 % está despejada.</span></div><div><i>3</i><b>Relleno de nubes</b><span>Entre imágenes, la serie de cada pieza se reconstruye y cada dato lleva su error esperado, medido ocultando imágenes reales.</span></div><div><i>4</i><b>Comparación con NAX</b><span>Los modelos de NAX sirven de referencia y de "maestro" para entrenar los modelos propios.</span></div></div>`;
  const nxTxt=c=>{const o=c.reconstruido||c.observado;return o?`<tr><td><b>${S2_IDX[c.var].n}</b> propio</td><td>${xesc(c.prod)} <small>(NAX)</small></td><td class="n"><b style="color:${Math.abs(o.r)>=.8?'#1A9850':Math.abs(o.r)>=.5?'#B7791F':'#C62828'}">${o.r.toFixed(2)}</b></td><td class="n">${c.var==='ndvi'?o.rmse.toFixed(3):'–'}</td><td class="n">${c.var==='ndvi'?(o.sesgo>0?'+':'')+o.sesgo.toFixed(3):'–'}</td><td class="n">${fmt(o.n)}</td></tr>`:''};
  const scat=c=>{const P=c&&c.muestra;if(!P||!P.length)return'';const W=300,H=260,L=36,T=10,X=v=>L+(W-L-10)*(v-0)/(1-0),Y=v=>T+(H-T-28)*(1-v);let g=`<line x1="${X(0)}" y1="${Y(0)}" x2="${X(1)}" y2="${Y(1)}" stroke="#EE3B33" stroke-dasharray="4 3"/>`;for(let k=0;k<=4;k++){const v=k/4;g+=`<text x="${L-5}" y="${Y(v)+3}" font-size="9" text-anchor="end" fill="#5B6B7C">${v.toFixed(2)}</text><text x="${X(v)}" y="${H-12}" font-size="9" text-anchor="middle" fill="#5B6B7C">${v.toFixed(2)}</text>`}P.forEach(([a,b])=>{g+=`<circle cx="${X(a).toFixed(1)}" cy="${Y(b).toFixed(1)}" r="2" fill="#0070C9" fill-opacity=".45"/>`});return`<svg viewBox="0 0 ${W} ${H}" class="s2sc">${g}<text x="${(W+L)/2}" y="${H}" font-size="10" text-anchor="middle" fill="#3D4F63">NDVI de NAX</text><text transform="translate(10,${H/2}) rotate(-90)" font-size="10" text-anchor="middle" fill="#3D4F63">NDVI propio</text></svg>`};
  const nxCard=MOD.length?`<div class="card"><h2 class="s2h2">Comparación con NAX <small>mismas piezas y fechas</small></h2><div class="s2g2"><div><table class="s2t"><tr><th>Índice</th><th>Modelo NAX</th><th class="n">Correlación (r)</th><th class="n">Diferencia (RMSE)</th><th class="n">Sesgo</th><th class="n">Casos</th></tr>${CMP.map(nxTxt).join('')||'<tr><td colspan="6">Sin fechas en común todavía.</td></tr>'}</table>
      <p class="note">r cerca de 1 = los dos dicen lo mismo; cerca de 0 = no se parecen; negativo = van en sentido contrario. NDMI y NDRE propios se comparan con modelos de NAX en otras unidades (humedad %, biomasa): solo cuenta la correlación. Se usa la serie propia reconstruida del mismo día de NAX.</p></div><div>${scat(CMP.find(c=>c.var==='ndvi'&&c.muestra))}</div></div>
    <h3 class="s2h">Modelos de NAX disponibles <small>material para entrenar los modelos propios</small></h3><div class="s2mods">${MOD.map(x=>`<span><b>${xesc(x.prod)}</b>${fmt(x.piezas)} piezas · ${x.fechas} fechas<small>${s2F(x.desde)} – ${s2F(x.hasta)}</small></span>`).join('')}</div></div>`:'';
  el.innerHTML=intro+`<div class="s2k">
    <div class="card"><small>Última imagen</small><b>${ult?s2F(ult.fecha):'–'}</b><em>${ult?`${fmt(ult.nubes,0)} % nubes · ${fmt(ult.piezas)} piezas despejadas`:''}</em></div>
    <div class="card"><small>Piezas con dato</small><b>${fmt(L.length)}</b><em>de ${fmt(m.piezas)} piezas de la cartografía</em></div>
    <div class="card"><small>Días a la última imagen limpia</small><b>${med(L.map(x=>x.dias))??'–'}</b><em>mediana por pieza</em></div>
    <div class="card"><small>Error esperado hoy</small><b>${(()=>{const e=med(L.map(x=>x.err));return e==null?'–':'± '+e.toFixed(3)})()}</b><em>NDVI, mediana por pieza</em></div>
    <div class="card"><small>Imágenes procesadas</small><b>${fmt(m.n_escenas||nE)}</b><em>${s2F(m.desde)} al ${s2F(m.hasta)}</em></div></div>
  <div class="card s2c"><div class="s2bar"><div class="s2seg" id="s2Idx">${Object.entries(S2_IDX).map(([k,v])=>`<button data-k="${k}"${k===S2.idx?' class="on"':''} title="${v.d}">${v.n}</button>`).join('')}</div>
    <div class="s2seg" id="s2Vis">${[['hoy','Valor de hoy'],['dias','Días a la última imagen'],['err','Error esperado']].map(([k,t])=>`<button data-k="${k}"${k===S2.vista?' class="on"':''}>${t}</button>`).join('')}</div>
    <label>División <select id="s2Div"><option value="">Todas</option>${Object.entries(DIVN).map(([k,v])=>`<option value="${k}"${String(S2.div)===k?' selected':''}>${v}</option>`).join('')}</select></label></div>
    <div class="s2map"><canvas id="s2Map"></canvas><div class="ttip" id="s2Tip"></div></div><div class="s2ley" id="s2Ley"></div>
    <p class="note">${I.n}: ${I.d}. Valor de hoy = reconstruido con el suavizado de la serie de cada pieza; después de la última imagen limpia se mantiene el último valor. Haz clic en una pieza para ver su serie.</p></div>
  <div class="card" id="s2Serie"><p class="note">Haz clic en una pieza del mapa para ver su serie de ${I.n}.</p></div>
  ${nxCard}
  <div class="card"><h2 class="s2h2">Validación del relleno de nubes</h2><p class="note">Se ocultan imágenes reales y se reconstruyen. <b>Interior</b>: el dato oculto queda entre dos imágenes. <b>Final</b>: el dato de "hoy" cuando la última imagen limpia tiene varios días (se mantiene el último valor).</p><div class="s2g2">${vt('interior','Interior de la serie')}${vt('final','Valor de hoy (final de la serie)')}</div></div>
  <div class="card"><h2 class="s2h2">Imágenes Sentinel-2 procesadas <small>${m.fuente||''}</small></h2><div class="s2esc"><table class="s2t"><tr><th>Fecha</th><th>Escena</th><th class="n">Nubes</th><th class="n">Piezas despejadas</th></tr>${E.slice().reverse().slice(0,60).map(e=>`<tr><td>${s2F(e.fecha)}</td><td><small>${xesc(e.id)}</small></td><td class="n">${fmt(e.nubes,0)} %</td><td class="n">${fmt(e.piezas)}</td></tr>`).join('')}</table></div>
    <p class="note">Actualizado ${new Date(m.upd).toLocaleString('es-DO')} · ${fmt(m.observaciones)} observaciones guardadas.</p></div>`;
  $$('#s2Idx button').forEach(b=>b.onclick=()=>{S2.idx=b.dataset.k;s2Draw()});$$('#s2Vis button').forEach(b=>b.onclick=()=>{S2.vista=b.dataset.k;s2Draw()});$('#s2Div').onchange=e=>{S2.div=e.target.value;s2Draw()};
  s2Mapa(D);if(S2.sel)s2Serie(S2.sel)}
function s2Mapa(D){const cv=$('#s2Map');if(!cv)return;const I=S2_IDX[S2.idx],colDe=o=>!o?null:S2.vista==='dias'?s2ColDias(o.dias):S2.vista==='err'?s2ColErr(o.err):s2Col(o[S2.idx],I.r);
  const nuevo=!cv._im,im=imap(cv,{maxH:600});S2.im=im;if(nuevo)imBuscar(im,()=>S2.div?EMBED_PIECES.filter(p=>p[0]===+S2.div):EMBED_PIECES);const K=new Map();EMBED_PIECES.forEach((p,i)=>{const o=D.get(s2Pid(p));if(o)K.set(i,o)});
  im.draw=v=>{const ctx=v.ctx,ring=r=>{r.forEach((q,i)=>{const[x,y]=v.px(q[0],q[1]);i?ctx.lineTo(x,y):ctx.moveTo(x,y)});ctx.closePath()},poly=P=>{ctx.beginPath();P.forEach(p=>p.forEach(ring))};
    if(!v.sat){ctx.fillStyle='#F4F6F9';ctx.fillRect(0,0,v.W,v.H);poly(EMBED_LAYERS.mask);ctx.fillStyle='#E6EAF0';ctx.fill('evenodd')}
    const g=new Map();EMBED_PIECES.forEach((p,i)=>{if(!v.vis(i)||(S2.div&&p[0]!==+S2.div))return;const c=colDe(K.get(i))||'#C9D1DB';(g.get(c)||g.set(c,[]).get(c)).push(p[3])});
    g.forEach((rs,c)=>{ctx.beginPath();rs.forEach(ring);ctx.globalAlpha=v.sat?.85:1;ctx.fillStyle=c;ctx.fill();ctx.globalAlpha=1;ctx.strokeStyle=v.sat?'rgba(255,255,255,.6)':'rgba(14,42,71,.25)';ctx.lineWidth=.5;ctx.stroke()});
    if(S2.sel){const i=EMBED_PIECES.findIndex(p=>s2Pid(p)===S2.sel);if(i>=0){ctx.beginPath();ring(EMBED_PIECES[i][3]);ctx.strokeStyle='#0070C9';ctx.lineWidth=3;ctx.stroke()}}
    EMBED_LAYERS.divs.forEach(d=>{poly(d.polys);ctx.strokeStyle=v.sat?'rgba(255,255,255,.75)':'#0E2A47';ctx.lineWidth=1.1;ctx.stroke()})};
  if(!cv._s2c){cv._s2c=1;cv.addEventListener('click',e=>{if(!im.v||!im.v.geo)return;const r=cv.getBoundingClientRect(),[lo,la]=im.v.geo(e.clientX-r.left,e.clientY-r.top),i=pieceAt(lo,la);if(i<0)return;const pid=s2Pid(EMBED_PIECES[i]);if(!pid)return;S2.sel=pid;im.render();s2Serie(pid)});
    cv.addEventListener('mousemove',e=>{if(!im.v||!im.v.geo)return;const r=cv.getBoundingClientRect(),[lo,la]=im.v.geo(e.clientX-r.left,e.clientY-r.top),i=pieceAt(lo,la),t=$('#s2Tip');if(i<0){t.style.display='none';return}const p=EMBED_PIECES[i],o=s2Datos().get(s2Pid(p));
      t.innerHTML=`<b>${DIVN[p[0]]||''} · Tablón ${p[1]} · Pieza ${p[2]}</b><br>${o?`${S2_IDX[S2.idx].n} ${(o[S2.idx]??0).toFixed(3)} · última imagen ${s2F(o.ult)} (${o.dias} días) · error ± ${o.err!=null?o.err.toFixed(3):'–'}`:'Sin imágenes limpias todavía'}`;t.style.left=Math.min(e.clientX-r.left+12,r.width-260)+'px';t.style.top=(e.clientY-r.top+12)+'px';t.style.display='block'});
    cv.addEventListener('mouseleave',()=>{$('#s2Tip').style.display='none'})}
  const key=S2.div||'all';if(im._vkey!==key){const sel=S2.div?EMBED_PIECES.filter(p=>p[0]===+S2.div):[],bb=bboxPts(sel.length?sel.flatMap(p=>p[3]):EMBED_LAYERS.mask.flatMap(p=>p[0]));if(im.fit(bb,im.H||undefined))im._vkey=key}
  im.render();
  const ley=$('#s2Ley');if(S2.vista==='hoy'){const[a,b]=I.r,n=S2_RAMPA.length;ley.innerHTML=S2_RAMPA.map((c,k)=>`<span><i style="background:${c}"></i>${(a+(b-a)*k/n).toFixed(2)}</span>`).join('')+'<span><i style="background:#C9D1DB"></i>sin dato</span>'}
  else if(S2.vista==='dias')ley.innerHTML=[['#1A9850','≤ 5 días'],['#91CF60','6–10'],['#FEE08B','11–20'],['#F9A65A','21–40'],['#A50026','> 40'],['#C9D1DB','sin dato']].map(([c,t])=>`<span><i style="background:${c}"></i>${t}</span>`).join('');
  else ley.innerHTML=[['#1A9850','≤ 0.04'],['#91CF60','0.04–0.07'],['#FEE08B','0.07–0.10'],['#F9A65A','0.10–0.15'],['#A50026','> 0.15'],['#C9D1DB','sin dato']].map(([c,t])=>`<span><i style="background:${c}"></i>± ${t}</span>`).join('')}
/* observaciones de una división (en partes) */
async function s2Obs(div){if(S2.obs.has(div))return S2.obs.get(div);const ids=(S2.meta.partes||[]).filter(x=>x.split('-')[0]===String(div)),M=new Map();
  for(const id of ids){const d=await s2Get('s2_obs/'+id);if(!d||d.__no)continue;d.r.forEach(r=>{const pid=d.p[r[0]];(M.get(pid)||M.set(pid,[]).get(pid)).push({f:d.f[r[1]],ndvi:r[2]/1e4,ndre:r[3]/1e4,ndmi:r[4]/1e4,desp:r[5]})})}
  M.forEach(L=>L.sort((a,b)=>a.f<b.f?-1:1));S2.obs.set(div,M);return M}
async function s2Nax(div){S2.nax=S2.nax||new Map();if(S2.nax.has(div))return S2.nax.get(div);const ids=(S2.meta.nax_partes||[]).filter(x=>x.split('-')[0]===String(div)),M=new Map();
  for(const id of ids){const d=await s2Get('s2_nax/'+id);if(!d||d.__no)continue;d.r.forEach(r=>{const pid=d.p[r[0]],k=d.prods[r[2]];const o=M.get(pid)||M.set(pid,{}).get(pid);(o[k]||(o[k]=[])).push({f:d.f[r[1]],v:r[3]})})}
  M.forEach(o=>Object.values(o).forEach(L=>L.sort((a,b)=>a.f<b.f?-1:1)));S2.nax.set(div,M);return M}
const s2NaxDe=(o,idx)=>{if(!o)return null;const k=Object.keys(o),f=idx==='ndvi'?k.find(x=>/ndvi/i.test(x)&&!/evol|anom|median|optim/i.test(x)):idx==='ndmi'?(k.find(x=>/humidity_noclouds/i.test(x))||k.find(x=>/humidity|moisture/i.test(x))):(k.find(x=>/biomass/i.test(x))||k.find(x=>/^lai/i.test(x)));return f?{k:f,L:o[f]}:null};
/* suavizado de Whittaker (d = 2) con un sistema de banda: el mismo que usa el robot */
function s2Whit(y,w,lam=50){const n=y.length;if(n<3)return y.slice();const A=Array.from({length:n},()=>[0,0,0]),b=y.map((v,i)=>w[i]*(isNaN(v)?0:v));
  for(let i=0;i<n;i++)A[i][0]=w[i];for(let k=0;k<n-2;k++){const c=[1,-2,1];for(let p=0;p<3;p++)for(let q=p;q<3;q++){const i=k+p,j=k+q,v=lam*c[p]*c[q];A[i][j-i]+=v}}
  // Cholesky de banda (ancho 2)
  const L=Array.from({length:n},()=>[0,0,0]);for(let i=0;i<n;i++){for(let j=Math.max(0,i-2);j<=i;j++){let s=A[j][i-j];for(let k=Math.max(0,i-2);k<j;k++)s-=L[i][i-k]*L[j][j-k];if(i===j)L[i][0]=Math.sqrt(Math.max(s,1e-12));else L[i][i-j]=s/L[j][0]}}
  const z=new Array(n);for(let i=0;i<n;i++){let s=b[i];for(let k=Math.max(0,i-2);k<i;k++)s-=L[i][i-k]*z[k];z[i]=s/L[i][0]}
  const x=new Array(n);for(let i=n-1;i>=0;i--){let s=z[i];for(let k=i+1;k<=Math.min(n-1,i+2);k++)s-=L[k][k-i]*x[k];x[i]=s/L[i][0]}return x}
async function s2Serie(pid){const box=$('#s2Serie');if(!box)return;const div=s2Div(pid),p=EMBED_PIECES.find(q=>s2Pid(q)===pid),I=S2_IDX[S2.idx];
  box.innerHTML='<p class="note">Cargando la serie…</p>';const[M,NXM]=await Promise.all([s2Obs(div),s2Nax(div).catch(()=>new Map())]),O=(M.get(pid)||[]),o=s2Datos().get(pid),NX=s2NaxDe(NXM.get(pid),S2.idx);
  if(!O.length){box.innerHTML=`<h2 class="s2h2">${p?`${DIVN[p[0]]} · Tablón ${p[1]} · Pieza ${p[2]}`:'Pieza'}</h2><p class="note">Sin imágenes limpias de esta pieza en el período.</p>`;return}
  const t0=Date.parse(O[0].f),hoy=Date.parse(S2.meta.hoy),n=Math.round((hoy-t0)/864e5)+1,y=new Array(n).fill(NaN),w=new Array(n).fill(0);O.forEach(r=>{const i=Math.round((Date.parse(r.f)-t0)/864e5);if(i>=0&&i<n){y[i]=r[S2.idx];w[i]=1}});
  const last=w.lastIndexOf(1),z=s2Whit(y,w);for(let i=last+1;i<n;i++)z[i]=z[last];
  const misma=NX&&S2.idx==='ndvi',NXv=NX?NX.L.filter(x=>Date.parse(x.f)>=t0):[],W=900,H=260,Lm=46,R=NX&&!misma?50:14,T=14,B=30,vals=O.map(r=>r[S2.idx]).concat(z,misma?NXv.map(x=>x.v):[]),lo=Math.min(...vals)-.03,hi=Math.max(...vals)+.03,X=i=>Lm+(W-Lm-R)*i/Math.max(n-1,1),Y=v=>T+(H-T-B)*(1-(v-lo)/(hi-lo));
  let g='';for(let k=0;k<=4;k++){const v=lo+(hi-lo)*k/4;g+=`<line x1="${Lm}" x2="${W-R}" y1="${Y(v)}" y2="${Y(v)}" stroke="#E5EBF1"/><text x="${Lm-6}" y="${Y(v)+3}" text-anchor="end" font-size="10" fill="#5B6B7C">${v.toFixed(2)}</text>`}
  for(let d=new Date(t0);d<=hoy;d.setUTCMonth(d.getUTCMonth()+1)){const m=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth(),1)),i=Math.round((m-t0)/864e5);if(i<0)continue;g+=`<line x1="${X(i)}" x2="${X(i)}" y1="${T}" y2="${H-B}" stroke="#F0F3F6"/><text x="${X(i)+3}" y="${H-B+14}" font-size="10" fill="#5B6B7C">${['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'][m.getUTCMonth()]}</text>`}
  const pathR=z.slice(0,last+1).map((v,i)=>`${i?'L':'M'}${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join(''),pathH=last<n-1?`M${X(last)},${Y(z[last])}L${X(n-1)},${Y(z[last])}`:'';
  g+=`<path d="${pathR}" fill="none" stroke="#0070C9" stroke-width="2.2"/>${pathH?`<path d="${pathH}" fill="none" stroke="#0070C9" stroke-width="2" stroke-dasharray="5 4"/>`:''}`;
  if(NXv.length){const lo2=Math.min(...NXv.map(x=>x.v)),hi2=Math.max(...NXv.map(x=>x.v)),Y2=misma?Y:v=>T+(H-T-B)*(1-(v-lo2)/((hi2-lo2)||1)),pts=NXv.map(x=>[X(Math.round((Date.parse(x.f)-t0)/864e5)),Y2(x.v),x]);
    g+=`<path d="${pts.map((q,i)=>`${i?'L':'M'}${q[0].toFixed(1)},${q[1].toFixed(1)}`).join('')}" fill="none" stroke="#F28C28" stroke-width="1.6"/>`+pts.map(q=>`<rect x="${q[0]-5}" y="${q[1]-5}" width="10" height="10" stroke="#fff" stroke-width="1.5" transform="rotate(45 ${q[0]} ${q[1]})" fill="#F28C28"><title>NAX ${xesc(NX.k)} · ${s2F(q[2].f)} · ${q[2].v.toFixed(3)}</title></rect>`).join('');
    if(!misma)for(let k=0;k<=4;k++){const v=lo2+(hi2-lo2)*k/4;g+=`<text x="${W-R+6}" y="${Y2(v)+3}" font-size="10" fill="#F28C28">${v.toFixed(v<10?2:0)}</text>`}}
  O.forEach(r=>{const i=Math.round((Date.parse(r.f)-t0)/864e5);g+=`<circle cx="${X(i)}" cy="${Y(r[S2.idx])}" r="3.6" fill="#0E2A47"><title>${s2F(r.f)} · ${I.n} ${r[S2.idx].toFixed(3)} · ${r.desp} % despejado</title></circle>`});
  box.innerHTML=`<h2 class="s2h2">${p?`${DIVN[p[0]]} · Tablón ${p[1]} · Pieza ${p[2]}`:pid} <small>${I.n} · ${O.length} imágenes limpias</small></h2>
    <svg viewBox="0 0 ${W} ${H}" width="100%" class="s2svg">${g}</svg>
    <div class="s2ley"><span><i style="background:#0E2A47;border-radius:50%"></i>Imagen limpia (observado)</span><span><i style="background:#0070C9;height:3px"></i>Serie reconstruida</span><span><i style="background:repeating-linear-gradient(90deg,#0070C9 0 5px,transparent 5px 9px);height:3px"></i>Sin imagen nueva: se mantiene el último valor</span>${NX?`<span><i style="background:#F28C28"></i>NAX · ${xesc(NX.k)}${misma?'':' (escala de la derecha)'}</span>`:''}</div>
    ${(()=>{const X2=NXM.get(pid);if(!X2)return'';const K=Object.keys(X2).sort();return`<h3 class="s2h">Modelos de NAX en esta pieza <small>último valor de cada modelo</small></h3><div class="s2mods">${K.map(k=>{const L=X2[k],u=L[L.length-1];return`<span><b>${xesc(k)}</b>${u.v.toFixed(Math.abs(u.v)<10?3:1)}<small>${s2F(u.f)} · ${L.length} fecha${L.length>1?'s':''}</small></span>`}).join('')}</div>`})()}
    ${o?`<p class="note">Hoy: <b>${I.n} ${(o[S2.idx]??0).toFixed(3)}</b> · última imagen limpia ${s2F(o.ult)} (hace ${o.dias} días) · error esperado ± ${o.err!=null?o.err.toFixed(3):'–'} (NDVI).</p>`:''}`}
