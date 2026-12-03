/* ---------------- Conexion con el Apps Script (modo servidor) ----------------
   Si API_URL esta vacia el tablero funciona en modo local (los datos quedan en este navegador).
   Con API_URL: login, los datos y las acciones viven en el Google Sheet / Drive y cada distribuidor ve solo lo suyo. */
const API_URL='https://script.google.com/macros/s/AKfycbxpjs5WDnQ1PCT8FyWrmZmj2g2O8vzS_gh9ZBEXeOCzhdeapopdyMhxZKXj5jD3Q2cvKQ/exec';
const SRV={on:false,url:'',tok:'',rol:'ADMIN',emp:'',user:'',meta:{},cierre:'',cierres:[],cierreInfo:null};
SRV.url=(API_URL||lsGet('av_api','')).trim(); SRV.on=!!SRV.url;
/* Pide al Apps Script: primero con fetch (CORS) y si no anda, con JSONP. Si fallan los dos, dice por que. */
async function jsonp(params,timeoutMs){
  const qs=Object.entries(params).map(([k,v])=>k+'='+encodeURIComponent(v)).join('&');
  let err1='';
  try{
    const ctl=new AbortController(), tt=setTimeout(()=>ctl.abort(),timeoutMs||90000);
    const r=await fetch(SRV.url+(SRV.url.includes('?')?'&':'?')+qs,{signal:ctl.signal,redirect:'follow',credentials:'omit'});
    clearTimeout(tt);
    const txt=await r.text();
    try{return JSON.parse(txt);}catch(e){err1='respuesta no JSON (HTTP '+r.status+'): '+txt.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').slice(0,160);}
  }catch(e){err1=e.name==='AbortError'?'tiempo agotado':(e.message||String(e));}
  try{return await jsonpScript(params,timeoutMs);}
  catch(e){throw new Error(e.message+' | Detalle: '+err1);}
}
function jsonpScript(params,timeoutMs){
  return new Promise((res,rej)=>{
    const cb='__av'+Date.now()+Math.floor(Math.random()*1e6), s=document.createElement('script');
    const t=setTimeout(()=>{cleanup();rej(new Error('El servidor no respondio a tiempo'));},timeoutMs||90000);
    function cleanup(){clearTimeout(t);try{delete window[cb];}catch(e){window[cb]=undefined;}s.remove();}
    window[cb]=d=>{cleanup();res(d);};
    s.onerror=()=>{cleanup();rej(new Error('No pude conectarme con el Apps Script ('+params.action+'). URL usada: '+SRV.url.slice(0,60)+'... Revisa que sea la que termina en /exec y que este publicado para "Cualquier persona".'));};
    s.src=SRV.url+(SRV.url.includes('?')?'&':'?')+Object.entries(Object.assign({callback:cb},params)).map(([k,v])=>k+'='+encodeURIComponent(v)).join('&');
    document.head.appendChild(s);
  });
}
async function post(body){await fetch(SRV.url,{method:'POST',mode:'no-cors',headers:{'Content-Type':'text/plain'},body:JSON.stringify(body)});}
async function gzB64(str){
  const buf=await new Response(new Blob([str]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer();
  const u=new Uint8Array(buf); let s=''; for(let i=0;i<u.length;i+=0x8000) s+=String.fromCharCode.apply(null,u.subarray(i,i+0x8000)); return btoa(s);
}
async function unGzB64(b64){
  const bin=atob(b64), u=new Uint8Array(bin.length); for(let i=0;i<bin.length;i++) u[i]=bin.charCodeAt(i);
  return await new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
}
const Store={
  async saveAcc(a){
    if(enCierre())return;
    if(!SRV.on){lsSet('av_acciones',JSON.stringify(ACC));return;}
    await post({action:'saveAccion',t:SRV.tok,accion:a}); await refreshAcc(a.id);
  },
  async delAcc(id){
    if(enCierre())return;
    if(!SRV.on){lsSet('av_acciones',JSON.stringify(ACC));return;}
    await post({action:'delAccion',t:SRV.tok,id}); await refreshAcc();
  }
};
async function refreshAcc(expectId){
  for(let i=0;i<6;i++){
    try{const r=await jsonp({action:'acciones',t:SRV.tok});if(r.ok){ACC=r.acciones;if(!expectId||ACC.some(a=>a.id===expectId))return;}}catch(e){}
    await new Promise(r=>setTimeout(r,1500));
  }
  toast('No pude confirmar que la accion se guardo en el Sheet. Recarga la pagina para verificar.');
}
function toast(t){let el=document.getElementById('toast');if(!el){el=document.createElement('div');el.id='toast';el.style.cssText='position:fixed;bottom:18px;left:50%;transform:translateX(-50%);background:#1b2333;color:#fff;padding:10px 16px;border-radius:10px;z-index:99;font-size:13px;max-width:90vw';document.body.appendChild(el);}el.textContent=t;el.style.display='block';clearTimeout(el._t);el._t=setTimeout(()=>el.style.display='none',5000);}

function viewLogin(msg){
  return '<div class="card" style="max-width:380px;margin:40px auto"><h3>Ingresar</h3>'+(msg?'<div class="dn" style="margin-bottom:8px">'+esc(msg)+'</div>':'')+
    '<div class="filters" style="border:0;padding:0;flex-direction:column;align-items:stretch"><label>Usuario<input type="text" id="lgU" autocomplete="username"></label><label>Clave<input type="text" id="lgP" autocomplete="current-password" style="-webkit-text-security:disc"></label><button class="btn" id="lgB" onclick="doLogin()">Entrar</button></div></div>';
}
async function doLogin(){
  const u=document.getElementById('lgU').value.trim(), p=document.getElementById('lgP').value;
  const b=document.getElementById('lgB'); b.disabled=true; b.textContent='Entrando...';
  try{
    const r=await jsonp({action:'login',u,p});
    if(!r.ok) throw new Error(r.error||'Usuario o clave incorrectos');
    SRV.tok=r.t; lsSet('av_tok',r.t); await loadServerData();
  }catch(e){document.getElementById('main').innerHTML=viewLogin(e.message);bindLogin();}
}
function bindLogin(){const p=document.getElementById('lgP');if(p)p.onkeydown=e=>{if(e.key==='Enter')doLogin();};}
async function loadServerData(cid){
  cid=cid||'';
  document.getElementById('main').innerHTML='<div class="card empty">Cargando '+(cid?'el cierre de '+esc(mLabel(cid)):'datos')+'...</div>';
  let r; try{r=await jsonp({action:'data',t:SRV.tok,cie:cid});}catch(e){document.getElementById('main').innerHTML='<div class="card empty">El servidor tardo en responder, reintentando...</div>';await new Promise(x=>setTimeout(x,3000));r=await jsonp({action:'data',t:SRV.tok,cie:cid});}
  if(!r.ok&&cid&&r.error!=='sesion'){toast(r.error);return loadServerData('');}
  if(!r.ok){lsSet('av_tok','');SRV.tok='';S.tab='login';document.getElementById('main').innerHTML=viewLogin(r.error==='sesion'?'Tu sesion vencio, volve a ingresar.':r.error);bindLogin();renderNav();return;}
  SRV.rol=r.rol; SRV.emp=r.emp||''; SRV.user=r.user; SRV.meta=r.meta||{};
  SRV.cierre=r.cierre||''; SRV.cierres=r.cierres||[]; SRV.cierreInfo=SRV.cierre?{id:SRV.cierre,datosAl:r.cierreDatosAl,guardado:r.cierreGuardado}:null;
  const B=await fetchParts(r.parts||{},SRV.cierre,r.direct);
  S.so=B.so?unpackSO(JSON.parse(await unGzB64(B.so))):null;
  S.si=B.si?JSON.parse(await unGzB64(B.si)):null;
  S.plan=B.plan?JSON.parse(await unGzB64(B.plan)):null;
  S.obj=B.obj?JSON.parse(await unGzB64(B.obj)):null;
  S.kpi=B.kpi?JSON.parse(await unGzB64(B.kpi)):null;
  ACC=r.acciones||[];
  let da=SRV.meta.datosAl; if(SRV.cierre){da=SRV.cierreInfo.datosAl||'';if(!da||da.replace(/-/g,'').slice(0,6)>SRV.cierre)da=finDeMes(SRV.cierre);}
  if(da) document.getElementById('datosAl').value=da;
  S.f={emp:'',vend:'',fam:'',marca:''};
  if(!S.tab||S.tab==='login'||(SRV.cierre&&S.tab==='cargar')||!S.so) S.tab=S.so?'resumen':(SRV.rol==='ADMIN'?'cargar':'resumen');
  updHeader(); render();
}
/* Baja los datos en partes, de a 4 en paralelo, con un reintento por parte */
async function fetchParts(parts,cid,direct){
  const jobs=[]; Object.entries(parts).forEach(([k,n])=>{for(let i=0;i<n;i++)jobs.push({k,i});});
  const got={}, total=jobs.length; let done=0;
  const msg=()=>{const el=document.getElementById('main');if(el)el.innerHTML='<div class="card empty">Cargando datos... '+done+' de '+total+'</div>';};
  msg();
  async function one(j){
    for(let t=0;t<3;t++){try{const r=await jsonp({action:'part',t:SRV.tok,cie:cid||'',k:j.k,i:j.i,d:direct?'1':''},60000);if(r.ok){(got[j.k]=got[j.k]||[])[j.i]=r.d;done++;msg();return;}if(t===2)throw new Error(r.error);}catch(e){if(t===2)throw e;}await new Promise(r=>setTimeout(r,800));}
  }
  let p=0; const worker=async()=>{while(p<jobs.length){const j=jobs[p++];await one(j);}};
  await Promise.all([worker(),worker(),worker(),worker()]);
  const out={}; Object.keys(got).forEach(k=>out[k]=got[k].join('')); return out;
}
function logout(){lsSet('av_tok','');SRV.tok='';SRV.cierre='';SRV.cierres=[];SRV.cierreInfo=null;S.so=null;S.si=null;ACC=[];S.tab='login';updHeader();render();}

/* Subida del dia (admin): parsea en el navegador, comprime y manda al Apps Script */
function enCierre(){if(SRV.on&&SRV.cierre){toast('Estas viendo el cierre de '+mLabel(SRV.cierre)+': no se guardan cambios. Volve a los datos actuales.');return true;}return false;}
async function uploadKind(kind,obj,log){
  if(enCierre()){log('<span class="dn">No se guardo: estas viendo un cierre.</span>');return false;}
  const payload=kind==='so'?JSON.stringify(packSO(obj)):JSON.stringify(obj);
  const gz=await gzB64(payload);
  log('Subiendo '+({so:'sell out',si:'sell in',plan:'Plan Espacios',obj:'objetivos',kpi:'KPI'}[kind])+' al Sheet ('+fInt(gz.length/1024)+' KB)...');
  const before=(SRV.meta['carga_'+kind]||'');
  await post({action:'upload',t:SRV.tok,kind,gz,datosAl:document.getElementById('datosAl').value});
  for(let i=0;i<40;i++){
    await new Promise(r=>setTimeout(r,2000));
    try{const st=await jsonp({action:'status',t:SRV.tok});if(st.ok&&st.meta&&st.meta['carga_'+kind]&&st.meta['carga_'+kind]!==before){SRV.meta=st.meta;log('<span class="up">Guardado en el servidor.</span>');return true;}}catch(e){}
  }
  log('<span class="dn">No pude confirmar la subida. Proba recargar la pagina.</span>'); return false;
}
function mailCardHTML(){
  if(!SRV.on) return '<div class="card"><h3>Mail semanal a los distribuidores</h3><div class="mut">Para mandar mails hay que conectar el tablero con el Apps Script (ver instrucciones). Despues pega aca la URL de la implementacion:</div><div class="filters" style="border:0;padding:8px 0 0"><label>URL del Apps Script<input type="text" id="apiUrl" style="min-width:320px" placeholder="https://script.google.com/macros/s/.../exec"></label><button class="btn" onclick="setApi()">Conectar</button></div></div>';
  const m=SRV.meta||{};
  return '<div class="card"><h3>Mail semanal a los distribuidores</h3>'+
    '<div>Sale solo los <b>martes a las '+esc(m.horaEnvio||10)+' hs</b> a los mails de la pestana <b>contactos</b> del Sheet. Si los datos no se cargaron desde el lunes, no sale y te llega un aviso.</div>'+
    '<div class="mut" style="margin:6px 0">Ultima carga: '+esc(m.ultimaCarga||'-')+' &middot; Ultimo envio: '+esc(m.ultimoEnvio||'-')+'</div>'+
    '<div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn sec" onclick="sendMail(\'prueba\')">Enviarme una prueba</button><button class="btn" onclick="sendMail(\'real\')">Enviar ahora a los distribuidores</button></div><div id="mailSt" class="status"></div></div>';
}
function setApi(){const v=document.getElementById('apiUrl').value.trim();if(!/^https:\/\/script\.google\.com\//.test(v)){alert('Pega la URL que termina en /exec');return;}lsSet('av_api',v);location.reload();}
async function sendMail(modo){
  if(modo==='real'&&!confirm('Mandar ahora el mail semanal a todos los distribuidores de la pestana contactos?'))return;
  const st=document.getElementById('mailSt'); st.innerHTML='Enviando...';
  const before=SRV.meta.ultimoEnvio||'';
  await post({action:'sendMail',t:SRV.tok,modo});
  for(let i=0;i<200;i++){
    await new Promise(r=>setTimeout(r,i<5?2000:4000));
    try{const s=await jsonp({action:'status',t:SRV.tok});
      if(s.ok&&s.meta.ultimoEnvio!==before){SRV.meta=s.meta;const d=s.meta.ultimoEnvioDetalle||'Enviado';st.innerHTML='<span class="'+(/^Error|Con error/.test(d)||/Con error/.test(d)?'dn':'up')+'">'+esc(d)+'</span>';return;}
      if(s.ok&&s.meta.envioEstado)st.innerHTML=esc(s.meta.envioEstado)+' <span style="opacity:.6">(puede tardar unos minutos)</span>';}catch(e){}
  }
  st.innerHTML='<span class="dn">Sigue sin confirmarse despues de 12 minutos. Revisa la pestana ENVIOS del Sheet y tu bandeja de enviados.</span>';
}

/* ---------------- Cierres de mes ---------------- */
function finDeMes(ym){const y=+ym.slice(0,4),m=+ym.slice(4,6),d=new Date(y,m,0).getDate();return y+'-'+String(m).padStart(2,'0')+'-'+String(d).padStart(2,'0');}
async function verCierre(cid){closeModal&&closeModal();await loadServerData(cid||'');}
function cierreSelectHTML(){
  if(!SRV.on||!SRV.tok||!SRV.cierres.length) return '';
  return '<label class="cierre-sel">Ver <select onchange="verCierre(this.value)"><option value="">Datos actuales</option>'+
    SRV.cierres.map(c=>'<option value="'+esc(c.id)+'"'+(SRV.cierre===c.id?' selected':'')+'>Cierre '+esc(mLabel(c.id))+'</option>').join('')+'</select></label>';
}
function cierreBannerHTML(){
  if(!SRV.cierre) return '';
  const c=SRV.cierreInfo||{};
  return '<div class="cierre-banner"><div><b>Estas viendo el cierre de '+esc(mLabel(SRV.cierre))+'</b> <span>Foto de los datos guardada el '+esc(c.guardado||'-')+(c.datosAl?' &middot; datos al '+esc(c.datosAl.split('-').reverse().join('/')):'')+'. Solo lectura.</span></div><button class="btn sec" onclick="verCierre(\'\')">Volver a los datos actuales</button></div>';
}
function cierreCardHTML(){
  if(!SRV.on) return '<div class="card"><h3>Cierres de mes</h3><div class="mut">Los cierres se guardan en el servidor: conecta el tablero con el Apps Script para usarlos.</div></div>';
  const ms=[...new Set([...(S.so?S.so.months:[]),...(S.si?S.si.months:[])])].sort().reverse();
  const lista=SRV.cierres.length?'<table class="tbl"><thead><tr><th>Mes</th><th>Guardado</th><th>Como</th><th></th></tr></thead><tbody>'+
    SRV.cierres.map(c=>'<tr><td><b>'+esc(mLabel(c.id))+'</b></td><td>'+esc(c.guardado)+'</td><td>'+esc(c.como)+'</td><td><button class="btn sec" style="min-height:30px;padding:4px 10px;font-size:12px" onclick="verCierre(\''+esc(c.id)+'\')">Ver</button></td></tr>').join('')+'</tbody></table>':'<div class="mut">Todavia no hay cierres guardados.</div>';
  return '<div class="card"><h3>Cierres de mes</h3>'+
    '<div>Cuando subis un sell out o sell in que ya trae un <b>mes nuevo</b>, el tablero guarda solo una foto de como quedo el mes anterior (sell out, sell in, Plan Espacios, objetivos, KPI y acciones). Despues la abris desde el selector <b>Ver</b> de arriba.</div>'+
    '<div class="mut" style="margin:6px 0 10px">Tambien podes guardarla a mano, por ejemplo despues de la ultima carga del mes. Si ese mes ya tenia cierre, se reemplaza.</div>'+
    (ms.length?'<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:10px"><select id="cierreMes">'+ms.map(m=>'<option value="'+m+'">'+esc(mLabel(m))+'</option>').join('')+'</select><button class="btn" onclick="guardarCierre()">Guardar cierre ahora</button></div>':'')+
    '<div id="cierreSt" class="status"></div>'+lista+'</div>';
}
async function guardarCierre(){
  if(enCierre())return;
  const mes=document.getElementById('cierreMes').value, st=document.getElementById('cierreSt');
  if(SRV.cierres.some(c=>c.id===mes)&&!confirm('Ya hay un cierre de '+mLabel(mes)+'. Reemplazarlo con los datos de ahora?'))return;
  st.innerHTML='Guardando el cierre de '+esc(mLabel(mes))+'...';
  const before=SRV.meta.ultimoCierre||'';
  await post({action:'cierre',t:SRV.tok,mes});
  for(let i=0;i<40;i++){
    await new Promise(r=>setTimeout(r,2000));
    try{const s=await jsonp({action:'status',t:SRV.tok});if(s.ok&&s.meta.ultimoCierre&&s.meta.ultimoCierre!==before){SRV.meta=s.meta;
      const l=await jsonp({action:'cierres',t:SRV.tok});if(l.ok)SRV.cierres=l.cierres;updHeader();render();
      const s2=document.getElementById('cierreSt');if(s2)s2.innerHTML='<span class="up">'+esc(s.meta.ultimoCierreDetalle||'Cierre guardado')+'</span>';return;}}catch(e){}
  }
  st.innerHTML='<span class="dn">No pude confirmar el cierre. Revisa la pestana CIERRES del Sheet.</span>';
}
