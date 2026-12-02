
'use strict';
/* =====================================================================
   AGENTE DE VENTAS - tablero sell in / sell out por distribuidor,
   vendedor y cliente. Archivo unico, sin dependencias externas.
   Lee los .xlsx con un lector propio (zip + xml) y guarda los datos
   en IndexedDB del navegador.
   ===================================================================== */

/* ---------------- Lector XLSX propio ---------------- */
async function readXlsx(buf,wantSheet){
  const u8=new Uint8Array(buf), dv=new DataView(buf), td=new TextDecoder();
  let eocd=-1;
  for(let i=u8.length-22;i>=Math.max(0,u8.length-70000);i--){ if(dv.getUint32(i,true)===0x06054b50){eocd=i;break;} }
  if(eocd<0) throw new Error('El archivo no parece un .xlsx valido');
  const n=dv.getUint16(eocd+10,true); let p=dv.getUint32(eocd+16,true);
  const files={};
  for(let k=0;k<n;k++){
    if(dv.getUint32(p,true)!==0x02014b50) break;
    const meth=dv.getUint16(p+10,true), csz=dv.getUint32(p+20,true), nl=dv.getUint16(p+28,true), el=dv.getUint16(p+30,true), cl=dv.getUint16(p+32,true), lo=dv.getUint32(p+42,true);
    files[td.decode(u8.subarray(p+46,p+46+nl))]={meth,csz,lo};
    p+=46+nl+el+cl;
  }
  async function get(name){
    const f=files[name]; if(!f) return null;
    const lnl=dv.getUint16(f.lo+26,true), lel=dv.getUint16(f.lo+28,true), st=f.lo+30+lnl+lel;
    const data=u8.subarray(st,st+f.csz);
    if(f.meth===0) return td.decode(data);
    const ds=new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return await new Response(ds).text();
  }
  const dec=s=>s.indexOf('&')<0?s:s.replace(/&(lt|gt|amp|quot|apos|#\d+|#x[0-9a-fA-F]+);/g,(m,e)=>e==='lt'?'<':e==='gt'?'>':e==='amp'?'&':e==='quot'?'"':e==='apos'?"'":e[1]==='x'?String.fromCodePoint(parseInt(e.slice(2),16)):String.fromCodePoint(parseInt(e.slice(1),10)));
  const textOf=x=>{let out='';const re=/<t\b[^>]*>([\s\S]*?)<\/t>/g;let m;while((m=re.exec(x)))out+=m[1];return dec(out);};
  /* hoja: la primera del libro */
  let sheetPath=null, sheetName='';
  const wb=await get('xl/workbook.xml'), rels=await get('xl/_rels/workbook.xml.rels');
  if(wb&&rels){
    let m=null;
    if(wantSheet){const all=[...wb.matchAll(/<sheet\b[^>]*?>/g)].map(x=>x[0]);const hit=all.find(t=>{const n=/name="([^"]+)"/.exec(t);return n&&n[1].trim().toLowerCase()===wantSheet.toLowerCase();});if(hit){m=/r:id="([^"]+)"/.exec(hit);sheetName=wantSheet;}}
    if(!m) m=/<sheet\b[^>]*?r:id="([^"]+)"/.exec(wb);
    if(m){const r=new RegExp('<Relationship\\b[^>]*Id="'+m[1]+'"[^>]*>').exec(rels);const t=r&&/Target="([^"]+)"/.exec(r[0]);if(t){sheetPath=t[1].replace(/^\//,'');if(!sheetPath.startsWith('xl/'))sheetPath='xl/'+sheetPath;}}
  }
  if(!sheetPath||!files[sheetPath]) sheetPath=Object.keys(files).filter(k=>/^xl\/worksheets\/sheet\d+\.xml$/.test(k)).sort()[0];
  const sstX=await get('xl/sharedStrings.xml'); const sst=[];
  if(sstX){const re=/<si>([\s\S]*?)<\/si>/g;let m;while((m=re.exec(sstX)))sst.push(textOf(m[1].replace(/<rPh\b[\s\S]*?<\/rPh>/g,'')));}
  const xml=await get(sheetPath); const rows=[];
  const re=/<c\b([^>]*?)(\/>|>([\s\S]*?)<\/c>)/g; let m;
  while((m=re.exec(xml))){
    if(!m[3]) continue;
    const at=m[1], rr=/\br="([A-Z]+)(\d+)"/.exec(at); if(!rr) continue;
    let col=0; for(const ch of rr[1]) col=col*26+(ch.charCodeAt(0)-64); col--;
    const row=+rr[2]-1, tt=/\bt="(\w+)"/.exec(at), t=tt?tt[1]:'n';
    let v;
    if(t==='inlineStr') v=textOf(m[3]);
    else{const vv=/<v>([\s\S]*?)<\/v>/.exec(m[3]); if(!vv) continue; v=vv[1];
      if(t==='s') v=sst[+v]; else if(t==='str'||t==='e') v=dec(v); else if(t==='b') v=v==='1'; else v=parseFloat(v);}
    (rows[row]||(rows[row]=[]))[col]=v;
  }
  for(let i=0;i<rows.length;i++) if(!rows[i]) rows[i]=[];
  rows.sheetName=sheetName;
  return rows;
}

/* ---------------- Utilidades ---------------- */
const CP1252={0x20AC:0x80,0x201A:0x82,0x0192:0x83,0x201E:0x84,0x2026:0x85,0x2020:0x86,0x2021:0x87,0x02C6:0x88,0x2030:0x89,0x0160:0x8A,0x2039:0x8B,0x0152:0x8C,0x017D:0x8E,0x2018:0x91,0x2019:0x92,0x201C:0x93,0x201D:0x94,0x2022:0x95,0x2013:0x96,0x2014:0x97,0x02DC:0x98,0x2122:0x99,0x0161:0x9A,0x203A:0x9B,0x0153:0x9C,0x017E:0x9E,0x0178:0x9F};
const encCache=new Map();
function fixEnc(s){
  if(typeof s!=='string') return s==null?'':String(s);
  s=s.trim(); if(!/[ÂÃ]/.test(s)) return s;
  if(encCache.has(s)) return encCache.get(s);
  let out=s; const b=new Uint8Array(s.length); let ok=true;
  for(let i=0;i<s.length;i++){const c=s.charCodeAt(i); if(c<256) b[i]=c; else if(CP1252[c]) b[i]=CP1252[c]; else {ok=false;break;}}
  if(ok){try{out=new TextDecoder('utf-8',{fatal:true}).decode(b);}catch(e){}}
  encCache.set(s,out); return out;
}
const esc=s=>String(s==null?'':s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const NF1=new Intl.NumberFormat('es-AR',{minimumFractionDigits:1,maximumFractionDigits:1});
const NF0=new Intl.NumberFormat('es-AR',{maximumFractionDigits:0});
const fHL=x=>x==null||isNaN(x)?'-':NF1.format(x);
const fInt=x=>x==null||isNaN(x)?'-':NF0.format(x);
const fMoney=x=>{if(x==null||isNaN(x))return '-';const a=Math.abs(x);return '$ '+(a>=1e6?NF1.format(x/1e6)+' M':a>=1e3?NF0.format(x/1e3)+' K':NF0.format(x));};
const fPct=x=>x==null||!isFinite(x)?'-':NF1.format(x*100)+'%';
const varPct=(a,b)=>b?(a/b-1):null;
function fVar(v){if(v==null||!isFinite(v))return '<span class="mut">-</span>';const c=v>=0?'up':'dn';return '<span class="'+c+'">'+(v>=0?'+':'')+NF1.format(v*100)+'%</span>';}
const normX=s=>norm(fixEnc(s));
const isYM=v=>/^20\d{2}(0[1-9]|1[0-2])$/.test(String(v==null?'':v).trim());

/* ---------------- Parseo de archivos ---------------- */
function detectType(rows){
  for(let r=0;r<Math.min(rows.length,15);r++){
    const line=rows[r].map(x=>normX(x)).join('|');
    if(line.includes('COD CLI')&&line.includes('VENDEDOR')) return 'so';
    if(normX(rows[r][0])==='DISTRIBUIDOR') return 'si';
    if(normX(rows[r][0])==='ESTIMADO DE CIERRE') return 'obj';
    if(normX(rows[r][0])==='KPI') return 'kpi';
    if(line.includes('STOCK')) return 'stock';
  }
  return null;
}
function parseSellOut(rows){
  let h=-1;
  for(let r=0;r<15;r++){const line=rows[r].map(x=>normX(x));if(line.includes('COD CLI')){h=r;break;}}
  if(h<0) throw new Error('No encontre la fila de titulos del sell out (COD CLI)');
  const H=rows[h].map(x=>normX(x)), M=h>0?rows[h-1]:[];
  const idx=names=>{for(const n of names){const i=H.indexOf(n);if(i>=0)return i;}return -1;};
  const c={emp:idx(['DESC EMPRESA','EMPRESA','DISTRIBUIDOR']),cod:idx(['COD CLI']),cli:idx(['DESC CLIENTE','CLIENTE']),ramo:idx(['RAMO']),fam:idx(['FAMILIA']),loc:idx(['LOCALIDAD']),codv:idx(['COD VEND','COD VENDEDOR']),vend:idx(['DESC VENDEDOR','VENDEDOR']),marca:idx(['MARCA']),codart:idx(['COD ARTICULO']),art:idx(['DESC ARTICULO','ARTICULO']),cal:idx(['CALIBRE'])};
  for(const k of ['emp','cod','vend','marca','fam']) if(c[k]<0) throw new Error('Falta la columna '+k.toUpperCase()+' en el sell out');
  /* columnas de metricas: mes en la fila de arriba (se arrastra si viene combinada) */
  const months=[], met=[]; let cur=null;
  for(let j=0;j<H.length;j++){
    if(isYM(M[j])) cur=String(M[j]).trim();
    if(!cur) continue;
    const t=H[j]; let k=null;
    if(t.includes('CANT')) k='q'; else if(t.includes('IMPORTE')) k='i'; else if(t.includes('BONIF')) k='b';
    if(!k) continue;
    if(!months.includes(cur)) months.push(cur);
    met.push({j,k,m:cur});
  }
  months.sort(); met.forEach(x=>x.mi=months.indexOf(x.m));
  if(!months.length) throw new Error('No encontre columnas por mes (AAAAMM) en el sell out');
  const nm=months.length, emps=[], empIx={}, vends={}, clis={}, out=[];
  for(let r=h+1;r<rows.length;r++){
    const R=rows[r]; if(!R||R[c.emp]==null||R[c.emp]==='') continue;
    const emp=fixEnc(R[c.emp]);
    if(!(emp in empIx)){empIx[emp]=emps.length;emps.push(emp);}
    const e=empIx[emp], cod=fixEnc(R[c.cod]), ck=e+'|'+cod, codv=fixEnc(R[c.codv]), vk=e+'|'+codv;
    if(!vends[vk]) vends[vk]={e,cod:codv,name:fixEnc(R[c.vend])||('Vend '+codv)};
    if(!clis[ck]) clis[ck]={e,cod,name:fixEnc(R[c.cli]),ramo:fixEnc(R[c.ramo]).replace(/^\d+\s*-\s*/,'').replace(/^\(\d+\)\s*/,''),loc:fixEnc(R[c.loc])};
    const q=new Array(nm).fill(0), i=new Array(nm).fill(0), b=new Array(nm).fill(0), hs=new Array(nm).fill(0);
    let any=false;
    for(const x of met){const v=R[x.j]; if(v==null||v==='') continue; const n=+v; if(isNaN(n)) continue; hs[x.mi]=1; any=true; if(x.k==='q') q[x.mi]+=n; else if(x.k==='i') i[x.mi]+=n; else b[x.mi]+=n;}
    if(!any) continue;
    out.push({e,ck,vk,f:fixEnc(R[c.fam]).toUpperCase()||'SIN FAMILIA',m:fixEnc(R[c.marca]).toUpperCase()||'SIN MARCA',a:fixEnc(R[c.codart]),ad:fixEnc(R[c.art]),q,i,b,h:hs});
  }
  return {months,emps,vends,clis,rows:out};
}
function parseSellIn(rows){
  let h=-1; for(let r=0;r<15;r++){if(normX(rows[r][0])==='DISTRIBUIDOR'){h=r;break;}}
  if(h<0) throw new Error('No encontre la fila DISTRIBUIDOR en el sell in');
  const B=rows[h], M=rows[h-1]||[], T=rows[h-2]||[];
  const months=[], brands=[], cols=[]; let cm=null, ct=null;
  for(let j=1;j<B.length;j++){
    if(isYM(M[j])) cm=String(M[j]).trim();
    if(T[j]!=null&&String(T[j]).trim()) ct=normX(T[j]);
    if(B[j]==null||!cm) continue;
    const metric=ct&&ct.includes('HL')?'hl':'imp', brand=fixEnc(B[j]).toUpperCase();
    if(!months.includes(cm)) months.push(cm);
    if(!brands.includes(brand)) brands.push(brand);
    cols.push({j,metric,m:cm,brand});
  }
  months.sort(); brands.sort();
  const depots=[];
  for(let r=h+1;r<rows.length;r++){
    const R=rows[r]; if(!R||R[0]==null||!String(R[0]).trim()) continue;
    const parts=String(R[0]).split(';').map(s=>s.trim());
    const d={raw:String(R[0]).trim(),code:parts[0]||'',addr:parts[1]||'',emp:fixEnc(parts[2]||parts[0]),hl:{},imp:{}};
    for(const b of brands){d.hl[b]=new Array(months.length).fill(0);d.imp[b]=new Array(months.length).fill(0);}
    for(const x of cols){const v=+R[x.j]; if(!isNaN(v)) d[x.metric][x.brand][months.indexOf(x.m)]+=v;}
    depots.push(d);
  }
  return {months,brands,depots};
}

/* Plan Espacios: lee la solapa Monitor (clientes, condicion y presencia de vinos/sidras/Levite Cero) */
function parsePlan(rows,fname){
  let h=-1;
  for(let r=0;r<12;r++){const line=(rows[r]||[]).map(x=>normX(x));if(line.includes('CODIGO DE CLIENTE')&&line.includes('RAZON SOCIAL')){h=r;break;}}
  if(h<0) throw new Error('No encontre los titulos de la solapa Monitor (Codigo de Cliente / Razon Social)');
  const H=rows[h].map(x=>normX(x)), ix=n=>H.indexOf(n);
  const c={op:ix('OPERACION'),cod:ix('CODIGO DE CLIENTE'),name:ix('RAZON SOCIAL'),vend:ix('VENDEDOR'),cond:ix('CONDICION')};
  let pv=-1; for(let r=0;r<h+3;r++){const j=(rows[r]||[]).findIndex(x=>normX(x)==='PRESENCIA VINOS SIDRAS');if(j>=0){pv=j;break;}}
  const num=v=>typeof v==='number'?v:0, out=[];
  for(let r=h+1;r<rows.length;r++){
    const R=rows[r]; if(!R||R[c.cod]==null||String(R[c.cod]).trim()===''||normX(R[c.cod])==='CODIGO DE CLIENTE') continue;
    const full=String(R[c.cod]).trim(), cod=full.includes('_')?full.split('_').pop():full;
    out.push({op:fixEnc(R[c.op]),codFull:full,cod,name:fixEnc(R[c.name]),vend:fixEnc(R[c.vend]),cond:fixEnc(R[c.cond]),
      pres:pv>=0?{l0:num(R[pv-1]),vp:num(R[pv]),vm:num(R[pv+1]),vd:num(R[pv+2]),sd:num(R[pv+3])}:{}});
  }
  if(!out.length) throw new Error('La solapa Monitor no tiene clientes');
  return {file:fname,clientes:out};
}

/* ---------------- Almacenamiento (IndexedDB) ---------------- */
const DB={
  open(){return new Promise((res,rej)=>{const r=indexedDB.open('agente_ventas',1);r.onupgradeneeded=()=>r.result.createObjectStore('kv');r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error);});},
  async get(k){try{const db=await this.open();return await new Promise(res=>{const t=db.transaction('kv').objectStore('kv').get(k);t.onsuccess=()=>res(t.result);t.onerror=()=>res(null);});}catch(e){return null;}},
  async set(k,v){try{const db=await this.open();return await new Promise(res=>{const tx=db.transaction('kv','readwrite');tx.objectStore('kv').put(v,k);tx.oncomplete=()=>res(true);tx.onerror=()=>res(false);});}catch(e){return false;}}
};
function lsGet(k,d){try{const v=localStorage.getItem(k);return v==null?d:v;}catch(e){return d;}}
function lsSet(k,v){try{localStorage.setItem(k,v);}catch(e){}}

/* ---------------- Estado ---------------- */
const S={so:null,si:null,meta:{},f:{emp:'',vend:'',fam:'',marca:''},tab:'resumen',cliQ:'',cliEst:'',siEmp:'',siMetric:'hl',siView:'chips',accVer:'vig',kpiEmp:'',kpiVend:'',kpiEdit:false,kpiProy:false,objEmp:'',objItem:'__cz',objEdit:false,peMes:-1,peFil:'',svsBrand:'',svsX:20,mcMed:'hl',mcAll:false,sort:{}};
const TABS_ALL=[['resumen','Resumen'],['vendedores','Vendedores'],['clientes','Clientes'],['marcas','Marcas'],['acciones','Acciones vigentes'],['kpi','KPI'],['plan','Plan Espacios'],['objetivos','Objetivos'],['sellin','Sell in'],['cargar','Cargar datos']];
function tabsList(){if(SRV.on&&!SRV.tok)return [];return TABS_ALL.filter(t=>(t[0]!=='cargar'&&t[0]!=='objetivos'&&t[0]!=='kpi')||SRV.rol==='ADMIN');}

/* ---------------- Proyeccion por dias habiles (lun a sab) ---------------- */
function proyFactor(){if(!S.so)return 1;return proyFactorFor(S.so.months[S.so.months.length-1],document.getElementById('datosAl').value);}

/* ---------------- Motor de agregacion ---------------- */
function filt(opt){
  opt=opt||{}; const f=S.f, so=S.so; if(!so) return [];
  const e=f.emp===''?-1:+f.emp;
  return so.rows.filter(r=>(e<0||r.e===e)&&(!f.vend||r.vk===f.vend)&&(opt.noFam||!f.fam||r.f===f.fam)&&(opt.noMarca||!f.marca||r.m===f.marca));
}
function agg(rows,convRows){return aggSO(rows,convRows,S.so.months.length);}
function cStats(rows){return clientStats(S.so,rows);}
const EST={activo:['Compro este mes','ok'],nuevo:['Nuevo','info'],sin1:['Sin compra este mes','warn'],sin2:['Sin compra hace 2+ meses','bad']};

/* ---------------- Tablas ordenables ---------------- */
function table(id,cols,rows,opt){
  opt=opt||{}; const st=S.sort[id]||opt.sort||null;
  if(st){const col=cols.find(c=>c.k===st.k); if(col){const g=col.sv||(r=>r[col.k]); rows=rows.slice().sort((a,b)=>{const x=g(a),y=g(b);if(x==null&&y==null)return 0;if(x==null)return 1;if(y==null)return -1;return (typeof x==='string'?x.localeCompare(y):x-y)*st.d;});}}
  const lim=opt.limit||rows.length, shown=rows.slice(0,lim);
  let h='<div class="tw"><table><thead><tr>'+cols.map(c=>'<th class="'+(c.n?'n':'')+'" data-t="'+id+'" data-k="'+c.k+'">'+c.l+(st&&st.k===c.k?(st.d>0?' &#9650;':' &#9660;'):'')+'</th>').join('')+'</tr></thead><tbody>';
  h+=shown.map((r,i)=>'<tr'+(opt.click?' class="click" data-t="'+id+'" data-i="'+i+'"':'')+'>'+cols.map(c=>'<td class="'+(c.n?'n':'')+'">'+(c.f?c.f(r):esc(r[c.k]))+'</td>').join('')+'</tr>').join('');
  h+='</tbody>'+(opt.foot?'<tfoot><tr>'+cols.map(c=>'<td class="'+(c.n?'n':'')+'">'+(opt.foot[c.k]!=null?opt.foot[c.k]:'')+'</td>').join('')+'</tr></tfoot>':'')+'</table></div>';
  if(rows.length>lim) h+='<div style="margin-top:8px"><button class="btn sec" data-more="'+id+'">Mostrar todos ('+rows.length+')</button></div>';
  TBL[id]={rows:shown,click:opt.click};
  return h;
}
const TBL={}; const LIMITS={};
document.addEventListener('click',ev=>{
  const th=ev.target.closest('th[data-t]');
  if(th){const id=th.dataset.t,k=th.dataset.k,cur=S.sort[id];S.sort[id]={k,d:cur&&cur.k===k?-cur.d:-1};render();return;}
  const tr=ev.target.closest('tr[data-t]');
  if(tr){const t=TBL[tr.dataset.t]; if(t&&t.click) t.click(t.rows[+tr.dataset.i]); return;}
  const mb=ev.target.closest('[data-more]');
  if(mb){LIMITS[mb.dataset.more]=1e9;render();}
});

/* ---------------- Filtros ---------------- */
function filtersHTML(onlyDV){
  const so=S.so, f=S.f;
  const emps=so.emps.map((n,i)=>'<option value="'+i+'"'+(String(i)===f.emp?' selected':'')+'>'+esc(n)+'</option>').join('');
  const vs=Object.entries(so.vends).filter(([k,v])=>f.emp===''||v.e===+f.emp).sort((a,b)=>a[1].name.localeCompare(b[1].name));
  const vends=vs.map(([k,v])=>'<option value="'+esc(k)+'"'+(k===f.vend?' selected':'')+'>'+esc(v.name)+(f.emp===''?' ('+esc(short(so.emps[v.e]))+')':'')+'</option>').join('');
  const fams=[...new Set(so.rows.map(r=>r.f))].sort().map(x=>'<option'+(x===f.fam?' selected':'')+'>'+esc(x)+'</option>').join('');
  const mrows=f.fam?so.rows.filter(r=>r.f===f.fam):so.rows;
  const marcas=[...new Set(mrows.map(r=>r.m))].sort().map(x=>'<option'+(x===f.marca?' selected':'')+'>'+esc(x)+'</option>').join('');
  return '<div class="filters">'+
    '<label>Distribuidor<select onchange="setF(\'emp\',this.value)"><option value="">Todos</option>'+emps+'</select></label>'+
    '<label>Vendedor<select onchange="setF(\'vend\',this.value)"><option value="">Todos</option>'+vends+'</select></label>'+
    (onlyDV?'':'<label>Familia<select onchange="setF(\'fam\',this.value)"><option value="">Todas</option>'+fams+'</select></label>'+
    '<label>Marca<select onchange="setF(\'marca\',this.value)"><option value="">Todas</option>'+marcas+'</select></label>')+
    '<button class="btn sec" onclick="clearF()">Limpiar</button></div>';
}
const short=s=>String(s).replace(/\b(S\.?A\.?|SRL|S\.R\.L\.?)\b/gi,'').trim();
function setF(k,v){S.f[k]=v; if(k==='emp')S.f.vend=''; if(k==='fam')S.f.marca=''; render();}
function clearF(){S.f={emp:'',vend:'',fam:'',marca:''};render();}

/* ---------------- Vistas ---------------- */
function needSO(){return '<div class="card empty">Todavia no cargaste el <b>sell out</b>. Anda a <a href="#" onclick="go(\'cargar\');return false">Cargar datos</a>.</div>';}
function scopeLabel(){const f=S.f,so=S.so;let s=f.emp===''?'Todos los distribuidores':short(so.emps[+f.emp]);if(f.vend)s+=' / '+so.vends[f.vend].name;if(f.fam)s+=' / '+f.fam;if(f.marca)s+=' / '+f.marca;return s;}

function viewResumen(){
  if(!S.so) return needSO();
  const so=S.so, ms=so.months, L=ms.length-1, P=proyFactor();
  const rows=filt(), A=agg(rows,filt({noFam:true,noMarca:true}));
  const hlP=A.hl[L]*P;
  const k=(t,v,s)=>'<div class="kpi"><div class="t">'+t+'</div><div class="v">'+v+'</div><div class="s">'+s+'</div></div>';
  let h=filtersHTML();
  h+='<div class="mut" style="margin:-4px 0 10px">'+esc(scopeLabel())+' &middot; mes actual: <b>'+mLabel(ms[L])+'</b>'+(P>1?' (parcial, proyeccion x'+NF1.format(P)+' por dias habiles lun-sab)':'')+' &middot; <span title="Cerveza: al menos 0,0284 HL en el mes. Aguas: al menos 0,03 HL. Resto: cualquier compra.">Cliente con compra = cerveza &ge; six pack 473 cc, aguas &ge; six pack 500 cc</span></div>';
  h+='<div class="kpis">'+
    k('HL '+mLabel(ms[L]),fHL(A.hl[L]),'vs '+mLabel(ms[L-1]||'')+': '+fVar(varPct(A.hl[L],A.hl[L-1])))+
    (P>1?k('HL proyectado cierre',fHL(hlP),'vs '+mLabel(ms[L-1])+': '+fVar(varPct(hlP,A.hl[L-1]))):'')+
    k('Importe',fMoney(A.imp[L]),'vs mes ant.: '+fVar(varPct(A.imp[L],A.imp[L-1])))+
    k('Bonificacion',fMoney(A.bon[L]),fPct(A.imp[L]?A.bon[L]/A.imp[L]:null)+' s/importe')+
    k('Clientes con compra',fInt(A.buy[L].size),'mes ant.: '+fInt(L>0?A.buy[L-1].size:null)+' &middot; '+fVar(varPct(A.buy[L].size,L>0?A.buy[L-1].size:0)))+
    k('Cartera trimestre',fInt(A.cart.size),'cobertura '+fPct(A.cart.size?A.buy[L].size/A.cart.size:null))+
    k('Convivencia cerv+agua',fPct(A.conv[L]),'mes ant.: '+fPct(A.conv[L-1]))+
    k('Sin compra este mes',fInt(A.sinCompra),'compraron en '+mLabel(ms[L-1]||'')+' y todavia no')+
  '</div>';
  h+=accResumenHTML()+planResumenHTML()+depthResumenHTML()+leviteHTML();
  /* evolucion */
  const mx=Math.max(...A.hl,hlP)||1, mxc=Math.max(...A.buy.map(s=>s.size))||1;
  const bars=(vals,max,fmt,proy)=>'<div class="bars">'+vals.map((v,i)=>'<div class="bar"><div class="x">'+fmt(v)+'</div><div class="b" style="height:'+(v/max*100)+'%"></div><div class="l">'+mLabel(ms[i])+'</div></div>').join('')+(proy?'<div class="bar"><div class="x">'+fmt(proy)+'</div><div class="b proy" style="height:'+(proy/max*100)+'%"></div><div class="l">Proy. '+mLabel(ms[L])+'</div></div>':'')+'</div>';
  h+='<div class="grid2"><div class="card"><h3>HL por mes</h3>'+bars(A.hl,mx,fHL,P>1?hlP:null)+'</div><div class="card"><h3>Clientes con compra por mes</h3>'+bars(A.buy.map(s=>s.size),mxc,fInt)+'</div></div>';
  /* por familia */
  const fam=[...groupBy(rows,'f')].map(([f,rs])=>{const a=agg(rs);return {f,hl:a.hl,buy:a.buy.map(s=>s.size)};});
  const totL=A.hl[L]||1;
  const mcols=[{k:'f',l:'Familia'}].concat(ms.map((m,i)=>({k:'h'+i,l:'HL '+mLabel(m),n:1,f:r=>fHL(r.hl[i]),sv:r=>r.hl[i]})),[{k:'var',l:'Var',n:1,f:r=>fVar(varPct(r.hl[L]*P,r.hl[L-1])),sv:r=>varPct(r.hl[L]*P,r.hl[L-1])},{k:'sh',l:'Share '+mLabel(ms[L]),n:1,f:r=>fPct(r.hl[L]/totL),sv:r=>r.hl[L]},{k:'cl',l:'Clientes '+mLabel(ms[L]),n:1,f:r=>fInt(r.buy[L]),sv:r=>r.buy[L]}]);
  h+='<div class="card"><h3>Por familia <small>(var del mes actual '+(P>1?'proyectado':'')+' vs mes anterior)</small></h3>'+table('fam',mcols,fam,{sort:{k:'h'+L,d:-1}})+'</div>';
  /* por distribuidor o clientes a recuperar */
  if(S.f.emp===''&&!S.f.vend){
    const ds=[...groupBy(rows,'e')].map(([e,rs])=>{const a=agg(rs,filt({noFam:true,noMarca:true}).filter(r=>r.e===e));return {e,name:so.emps[e],a};});
    const dc=[{k:'name',l:'Distribuidor'}].concat(ms.map((m,i)=>({k:'h'+i,l:'HL '+mLabel(m),n:1,f:r=>fHL(r.a.hl[i]),sv:r=>r.a.hl[i]})),[
      {k:'var',l:'Var',n:1,f:r=>fVar(varPct(r.a.hl[L]*P,r.a.hl[L-1])),sv:r=>varPct(r.a.hl[L]*P,r.a.hl[L-1])},
      {k:'cl',l:'Clientes '+mLabel(ms[L]),n:1,f:r=>fInt(r.a.buy[L].size),sv:r=>r.a.buy[L].size},
      {k:'ca',l:'Cartera',n:1,f:r=>fInt(r.a.cart.size),sv:r=>r.a.cart.size},
      {k:'co',l:'Cobertura',n:1,f:r=>fPct(r.a.buy[L].size/r.a.cart.size),sv:r=>r.a.buy[L].size/r.a.cart.size},
      {k:'cv',l:'Convivencia',n:1,f:r=>fPct(r.a.conv[L]),sv:r=>r.a.conv[L]},
      {k:'sc',l:'Sin compra',n:1,f:r=>fInt(r.a.sinCompra),sv:r=>r.a.sinCompra}]);
    h+='<div class="card"><h3>Por distribuidor <small>(clic para filtrar)</small></h3>'+table('dist',dc,ds,{click:r=>setF('emp',String(r.e))})+'</div>';
  }
  const rec=cStats(rows).filter(c=>c.est==='sin1').sort((a,b)=>b.hl[L-1]-a.hl[L-1]);
  const rc=[{k:'n',l:'Cliente',f:r=>esc(r.c.name),sv:r=>r.c.name},{k:'v',l:'Vendedor',f:r=>esc(r.v.name),sv:r=>r.v.name},{k:'loc',l:'Localidad',f:r=>esc(r.c.loc),sv:r=>r.c.loc},{k:'h1',l:'HL '+mLabel(ms[L-1]||''),n:1,f:r=>fHL(r.hl[L-1]),sv:r=>r.hl[L-1]}];
  h+='<div class="card"><h3>Clientes a recuperar <small>(compraron en '+mLabel(ms[L-1]||'')+' y todavia no en '+mLabel(ms[L])+', ordenados por volumen)</small></h3>'+(rec.length?table('rec',rc,rec,{limit:LIMITS.rec||15,click:r=>openClient(r.ck)}):'<div class="mut">No hay.</div>')+'</div>';
  return h;
}

function viewVendedores(){
  if(!S.so) return needSO();
  const so=S.so, ms=so.months, L=ms.length-1, P=proyFactor();
  const rows=filt(), conv=filt({noFam:true,noMarca:true}), cg=groupBy(conv,'vk');
  const data=[...groupBy(rows,'vk')].map(([vk,rs])=>({vk,v:so.vends[vk],emp:short(so.emps[so.vends[vk].e]),a:agg(rs,cg.get(vk)||[])}));
  data.forEach(d=>{const D=depthStats(cg.get(d.vk)||[],ms.length)[L];d.cat=D.cat;d.mcz=D.marcas.CERVEZA.avg;d.mag=D.marcas.AGUAS.avg;d.lev=leviteStats(cg.get(d.vk)||[],ms.length)[L].avg;});
  const f2=x=>x==null?'-':new Intl.NumberFormat('es-AR',{minimumFractionDigits:2,maximumFractionDigits:2}).format(x);
  const cols=[{k:'n',l:'Vendedor',f:r=>esc(r.v.name)+' <span class="mut">'+esc(r.v.cod)+'</span>',sv:r=>r.v.name}];
  if(S.f.emp==='') cols.push({k:'emp',l:'Distribuidor'});
  cols.push({k:'ca',l:'Cartera',n:1,f:r=>fInt(r.a.cart.size),sv:r=>r.a.cart.size});
  ms.forEach((m,i)=>cols.push({k:'c'+i,l:'Cli '+mLabel(m),n:1,f:r=>fInt(r.a.buy[i].size),sv:r=>r.a.buy[i].size}));
  cols.push({k:'cob',l:'Cobert.',n:1,f:r=>fPct(r.a.buy[L].size/r.a.cart.size),sv:r=>r.a.buy[L].size/r.a.cart.size});
  ms.forEach((m,i)=>cols.push({k:'h'+i,l:'HL '+mLabel(m),n:1,f:r=>fHL(r.a.hl[i]),sv:r=>r.a.hl[i]}));
  if(P>1) cols.push({k:'pr',l:'HL proy.',n:1,f:r=>fHL(r.a.hl[L]*P),sv:r=>r.a.hl[L]*P});
  cols.push({k:'var',l:'Var'+(P>1?' proy.':''),n:1,f:r=>fVar(varPct(r.a.hl[L]*P,r.a.hl[L-1])),sv:r=>varPct(r.a.hl[L]*P,r.a.hl[L-1])});
  cols.push({k:'cv',l:'Conviv.',n:1,f:r=>fPct(r.a.conv[L]),sv:r=>r.a.conv[L]});
  cols.push({k:'cat',l:'Categ. x PDV',n:1,f:r=>f2(r.cat),sv:r=>r.cat});
  cols.push({k:'mcz',l:'Marcas cerv.',n:1,f:r=>f2(r.mcz),sv:r=>r.mcz});
  cols.push({k:'mag',l:'Marcas aguas',n:1,f:r=>f2(r.mag),sv:r=>r.mag});
  cols.push({k:'lev',l:'Sabores Levite',n:1,f:r=>f2(r.lev),sv:r=>r.lev});
  cols.push({k:'sc',l:'Sin compra',n:1,f:r=>r.a.sinCompra?'<span class="tag warn">'+fInt(r.a.sinCompra)+'</span>':'0',sv:r=>r.a.sinCompra});
  const T=agg(rows,conv), TD=depthStats(conv,ms.length)[L], foot={lev:f2(leviteStats(conv,ms.length)[L].avg),cat:f2(TD.cat),mcz:f2(TD.marcas.CERVEZA.avg),mag:f2(TD.marcas.AGUAS.avg),n:'Total',ca:fInt(T.cart.size),cob:fPct(T.buy[L].size/T.cart.size),pr:fHL(T.hl[L]*P),var:fVar(varPct(T.hl[L]*P,T.hl[L-1])),cv:fPct(T.conv[L]),sc:fInt(T.sinCompra)};
  ms.forEach((m,i)=>{foot['c'+i]=fInt(T.buy[i].size);foot['h'+i]=fHL(T.hl[i]);});
  return filtersHTML()+'<div class="card"><h3>Vendedores <small>'+esc(scopeLabel())+' &middot; clic en un vendedor para ver sus clientes</small></h3>'+table('vend',cols,data,{sort:{k:'h'+L,d:-1},foot,click:r=>{S.f.emp=String(r.v.e);S.f.vend=r.vk;go('clientes');}})+'</div>';
}

function viewClientes(){
  if(!S.so) return needSO();
  const so=S.so, ms=so.months, L=ms.length-1;
  let cs=cStats(filt());
  const DP=depthStats(filt({noFam:true,noMarca:true}),ms.length)[L].per; cs.forEach(x=>{const d=DP.get(x.ck);x.cats=d?d.cats:0;x.mcz=d?d.marcas.CERVEZA:0;}); const LP=leviteStats(filt({noFam:true,noMarca:true}),ms.length)[L].per; cs.forEach(x=>{x.lev=LP.get(x.ck)||[];});
  const counts={}; cs.forEach(c=>counts[c.est]=(counts[c.est]||0)+1);
  const noWater=S.f.marca||S.f.fam?null:cs.filter(c=>c.beer[L]&&!c.water[L]).length;
  if(S.cliEst==='sinagua') cs=cs.filter(c=>c.beer[L]&&!c.water[L]); else if(S.cliEst) cs=cs.filter(c=>c.est===S.cliEst);
  const q=norm(S.cliQ); if(q) cs=cs.filter(c=>norm(c.c.name+' '+c.c.cod+' '+c.c.loc).includes(q));
  const opt=(v,t)=>'<option value="'+v+'"'+(S.cliEst===v?' selected':'')+'>'+t+'</option>';
  let h=filtersHTML();
  h+='<div class="filters"><label>Buscar cliente<input type="search" id="cliQ" value="'+esc(S.cliQ)+'" placeholder="Nombre, codigo o localidad"></label>'+
    '<label>Estado<select onchange="S.cliEst=this.value;render()">'+opt('','Todos')+opt('activo','Compro este mes ('+(counts.activo||0)+')')+opt('nuevo','Nuevos ('+(counts.nuevo||0)+')')+opt('sin1','Sin compra este mes ('+(counts.sin1||0)+')')+opt('sin2','Sin compra hace 2+ meses ('+(counts.sin2||0)+')')+(noWater!=null?opt('sinagua','Cerveza sin agua este mes ('+noWater+')'):'')+'</select></label>'+
    '<button class="btn" onclick="exportClientes()">Descargar CSV</button></div>';
  const cols=[{k:'cod',l:'Cod',f:r=>esc(r.c.cod),sv:r=>+r.c.cod||r.c.cod},{k:'n',l:'Cliente',f:r=>esc(r.c.name),sv:r=>r.c.name},{k:'ramo',l:'Ramo',f:r=>esc(r.c.ramo),sv:r=>r.c.ramo},{k:'loc',l:'Localidad',f:r=>esc(r.c.loc),sv:r=>r.c.loc},{k:'v',l:'Vendedor',f:r=>esc(r.v.name),sv:r=>r.v.name}];
  ms.forEach((m,i)=>cols.push({k:'h'+i,l:'HL '+mLabel(m),n:1,f:r=>r.has[i]?fHL(r.hl[i]):(r.hl[i]?'<span class="mut" title="Menos de un six pack: no cuenta como compra">'+fHL(r.hl[i])+'</span>':'<span class="mut">-</span>'),sv:r=>r.hl[i]}));
  cols.push({k:'cats',l:'Categ. '+mLabel(ms[L]),n:1,f:r=>r.cats?fInt(r.cats):'<span class="mut">0</span>',sv:r=>r.cats});
  cols.push({k:'mcz',l:'Marcas cerv.',n:1,f:r=>r.mcz?fInt(r.mcz):'<span class="mut">0</span>',sv:r=>r.mcz});
  cols.push({k:'lev',l:'Sabores Lev.',n:1,f:r=>r.lev.length?'<span title="'+esc(r.lev.join(', '))+'">'+r.lev.length+'</span>':'<span class="mut">0</span>',sv:r=>r.lev.length});
  cols.push({k:'est',l:'Estado',f:r=>'<span class="tag '+EST[r.est][1]+'">'+EST[r.est][0]+'</span>',sv:r=>r.est});
  cols.push({k:'cv',l:'Agua '+mLabel(ms[L]),f:r=>r.beer[L]?(r.water[L]?'<span class="tag ok">Si</span>':'<span class="tag warn">No</span>'):'<span class="mut">-</span>',sv:r=>r.beer[L]?(r.water[L]?2:1):0});
  CLI_EXPORT=cs;
  h+='<div class="card"><h3>Clientes <small>'+esc(scopeLabel())+' &middot; '+fInt(cs.length)+' clientes &middot; clic para ver el detalle</small></h3>'+(cs.length?table('cli',cols,cs,{sort:{k:'h'+L,d:-1},limit:LIMITS.cli||300,click:r=>openClient(r.ck)}):'<div class="empty">Sin resultados</div>')+'</div>';
  return h;
}
let CLI_EXPORT=[];
function exportClientes(){
  const ms=S.so.months, L=ms.length-1;
  const head=['Distribuidor','Cod','Cliente','Ramo','Localidad','Vendedor'].concat(ms.map(m=>'HL '+mLabel(m)),['Estado','Agua '+mLabel(ms[L])]);
  const lines=[head.join(';')].concat(CLI_EXPORT.map(r=>[S.so.emps[r.c.e],r.c.cod,r.c.name,r.c.ramo,r.c.loc,r.v.name].concat(r.hl.map(x=>String(Math.round(x*100)/100).replace('.',',')),[EST[r.est][0],r.beer[L]?(r.water[L]?'Si':'No'):'']).map(x=>'"'+String(x).replace(/"/g,'""')+'"').join(';')));
  const a=document.createElement('a'); a.href=URL.createObjectURL(new Blob(['﻿'+lines.join('\r\n')],{type:'text/csv'})); a.download='clientes_'+scopeLabel().replace(/[^\w]+/g,'_')+'.csv'; a.click();
}
function openClient(ck){
  const so=S.so, ms=so.months, L=ms.length-1, c=so.clis[ck];
  const rs=so.rows.filter(r=>r.ck===ck);
  const vn=[...new Set(rs.map(r=>so.vends[r.vk].name))].join(', ');
  const by=(key,lab)=>[...groupBy(rs,key)].map(([k,x])=>{const hl=new Array(ms.length).fill(0),ac=ms.map(()=>newAcum());x.forEach(r=>r.h.forEach((v,i)=>{if(v){hl[i]+=r.q[i];sumAcum(ac[i],r,i);}}));const has=ac.map(isBuyer);return {k,lab:lab(x[0]),f:x[0].f,hl,has,tot:hl.reduce((a,b)=>a+b,0),drop:!has[L]&&has.slice(0,L).some(Boolean)};}).sort((a,b)=>b.tot-a.tot);
  const marcas=by('m',r=>r.m), skus=by('a',r=>r.ad);
  const cols=[{k:'lab',l:'Marca'},{k:'f',l:'Familia'}].concat(ms.map((m,i)=>({k:'h'+i,l:'HL '+mLabel(m),n:1,f:r=>r.has[i]?fHL(r.hl[i]):(r.hl[i]?'<span class="mut" title="Menos de un six pack: no cuenta como compra">'+fHL(r.hl[i])+'</span>':'<span class="mut">-</span>'),sv:r=>r.hl[i]})),[{k:'d',l:'',f:r=>r.drop?'<span class="tag warn">Dejo de comprar</span>':(!r.has.slice(0,L).some(Boolean)?'<span class="tag info">Nueva</span>':''),sv:r=>r.drop?1:0}]);
  const scols=[{k:'lab',l:'Articulo'}].concat(ms.map((m,i)=>({k:'h'+i,l:mLabel(m),n:1,f:r=>r.has[i]?fHL(r.hl[i]):(r.hl[i]?'<span class="mut" title="Menos de un six pack: no cuenta como compra">'+fHL(r.hl[i])+'</span>':'<span class="mut">-</span>'),sv:r=>r.hl[i]})),[{k:'d',l:'',f:r=>r.drop?'<span class="tag warn">Dejo</span>':'',sv:r=>r.drop?1:0}]);
  const drops=marcas.filter(m=>m.drop).map(m=>m.lab);
  const acL=newAcum(); rs.forEach(r=>{if(r.h[L])sumAcum(acL,r,L);});
  document.getElementById('modalBody').innerHTML='<h3 style="margin:0 0 4px;color:var(--pri)">'+esc(c.name)+'</h3><div class="mut" style="margin-bottom:10px">Cod '+esc(c.cod)+' &middot; '+esc(short(so.emps[c.e]))+' &middot; '+esc(c.ramo)+' &middot; '+esc(c.loc)+' &middot; Vendedor: '+esc(vn)+'</div>'+
    '<div class="chips" style="margin-bottom:10px"><span class="chip '+(okBeer(acL)?'ok':'bad')+'">Cerveza '+mLabel(ms[L])+' '+fHL(acL.c)+' HL</span><span class="chip '+(okWater(acL)?'ok':'bad')+'">Agua '+mLabel(ms[L])+' '+fHL(acL.a)+' HL</span>'+(drops.length?'<span class="chip warn">Dejo de comprar: '+esc(drops.join(', '))+'</span>':'')+'</div>'+
    '<h4 style="margin:6px 0">Por marca</h4>'+table('cm',cols,marcas)+'<h4 style="margin:14px 0 6px">Por articulo</h4>'+table('cs',scols,skus);
  document.getElementById('modal').classList.add('on');
}
function closeModal(){document.getElementById('modal').classList.remove('on');}

function viewMarcas(){
  if(!S.so) return needSO();
  const so=S.so, ms=so.months, L=ms.length-1, P=proyFactor();
  const rows=filt({noMarca:true}), cart=new Set(rows.map(r=>r.ck)).size;
  const data=[...groupBy(rows,'m')].map(([m,rs])=>{const a=agg(rs);return {m,f:rs[0].f,a,lost:L>0?[...a.buy[L-1]].filter(c=>!a.buy[L].has(c)).length:0};});
  const cols=[{k:'m',l:'Marca'},{k:'f',l:'Familia'}];
  ms.forEach((m,i)=>cols.push({k:'h'+i,l:'HL '+mLabel(m),n:1,f:r=>fHL(r.a.hl[i]),sv:r=>r.a.hl[i]}));
  cols.push({k:'var',l:'Var'+(P>1?' proy.':''),n:1,f:r=>fVar(varPct(r.a.hl[L]*P,r.a.hl[L-1])),sv:r=>varPct(r.a.hl[L]*P,r.a.hl[L-1])});
  ms.forEach((m,i)=>cols.push({k:'c'+i,l:'Cli '+mLabel(m),n:1,f:r=>fInt(r.a.buy[i].size),sv:r=>r.a.buy[i].size}));
  cols.push({k:'cob',l:'Cobert.',n:1,f:r=>fPct(r.a.buy[L].size/cart),sv:r=>r.a.buy[L].size/cart});
  cols.push({k:'lost',l:'Sin compra',n:1,f:r=>r.lost?'<span class="tag warn">'+fInt(r.lost)+'</span>':'0',sv:r=>r.lost});
  return filtersHTML()+marcasChartHTML(data,cart)+'<div class="card"><h3>Marcas <small>'+esc(scopeLabel())+' &middot; cobertura sobre '+fInt(cart)+' clientes de la cartera &middot; "Sin compra" = compraron la marca en '+mLabel(ms[L-1]||'')+' y no en '+mLabel(ms[L])+' &middot; clic para ver esos clientes</small></h3>'+table('marca',cols,data,{sort:{k:'h'+L,d:-1},click:r=>{S.f.marca=r.m;S.f.fam='';S.cliEst='sin1';go('clientes');}})+'</div>';
}

function viewSellIn(){
  if(!S.si) return '<div class="card empty">Todavia no cargaste el <b>sell in</b>. Anda a <a href="#" onclick="go(\'cargar\');return false">Cargar datos</a>.</div>';
  const si=S.si, ms=si.months, L=ms.length-1, met=S.siMetric, fm=met==='hl'?fHL:fMoney;
  const emps=[...new Set(si.depots.map(d=>d.emp))];
  const deps=si.depots.filter(d=>!S.siEmp||d.emp===S.siEmp);
  const seg=(k,v,t)=>'<button class="'+(S[k]===v?'on':'')+'" onclick="S.'+k+'=\''+v+'\';render()">'+t+'</button>';
  let h='<div class="filters"><label>Distribuidor<select onchange="S.siEmp=this.value;render()"><option value="">Todos</option>'+emps.map(e=>'<option'+(e===S.siEmp?' selected':'')+'>'+esc(e)+'</option>').join('')+'</select></label>'+
    '<label>Vista<span class="seg">'+seg('siView','chips','Marcas por deposito')+seg('siView','matriz','Matriz')+seg('siView','sivso','Sell in vs sell out')+'</span></label>'+
    '<label>Medida<span class="seg">'+seg('siMetric','hl','HL')+seg('siMetric','imp','Venta bruta $')+'</span></label></div>';
  const st=(d,b)=>{const v=d.hl[b];const tot=v.reduce((a,x)=>a+x,0);return tot<=0?'bad':v[L]>0?'ok':'warn';};
  const tri=ms.map(mLabel).join(' - ');
  h+='<div class="legend"><span class="chip ok">Compro en '+mLabel(ms[L])+'</span><span class="chip warn">Compro en el trimestre pero no en '+mLabel(ms[L])+'</span><span class="chip bad">No compro en todo el trimestre</span><span class="mut">Trimestre: '+tri+'</span></div>';
  if(S.siView==='chips'){
    /* resumen: marcas faltantes por deposito */
    const res=deps.map(d=>{const s={ok:[],warn:[],bad:[]};si.brands.forEach(b=>s[st(d,b)].push(b));return {d,s};});
    const rc=[{k:'emp',l:'Distribuidor',f:r=>esc(r.d.emp),sv:r=>r.d.emp},{k:'dep',l:'Deposito',f:r=>esc(r.d.code+' - '+r.d.addr),sv:r=>r.d.code},
      {k:'ok',l:'Compradas '+mLabel(ms[L]),n:1,f:r=>r.s.ok.length+' / '+si.brands.length,sv:r=>r.s.ok.length},
      {k:'warn',l:'Sin compra '+mLabel(ms[L]),n:1,f:r=>r.s.warn.length?'<span class="tag warn">'+r.s.warn.length+'</span>':'0',sv:r=>r.s.warn.length},
      {k:'bad',l:'Sin compra trimestre',n:1,f:r=>r.s.bad.length?'<span class="tag bad">'+r.s.bad.length+'</span>':'0',sv:r=>r.s.bad.length},
      {k:'hl',l:(met==='hl'?'HL ':'$ ')+mLabel(ms[L]),n:1,f:r=>fm(si.brands.reduce((a,b)=>a+r.d[met][b][L],0)),sv:r=>si.brands.reduce((a,b)=>a+r.d[met][b][L],0)}];
    h+='<div class="card"><h3>Resumen por deposito</h3>'+table('sires',rc,res)+'</div>';
    h+=deps.map(d=>{
      const chips=lvl=>si.brands.filter(b=>st(d,b)===lvl).map(b=>{const v=d[met][b];return '<span class="chip '+lvl+'" title="'+ms.map((m,i)=>mLabel(m)+': '+fm(v[i])).join(' | ')+'">'+esc(b)+(lvl!=='bad'?' <span style="font-weight:500">'+fm(v.reduce((a,x)=>a+x,0))+'</span>':'')+'</span>';}).join('');
      const bad=chips('bad'), warn=chips('warn');
      return '<div class="depot"><div class="hd"><b>'+esc(d.emp)+'</b><span class="mut">Deposito '+esc(d.code)+' &middot; '+esc(d.addr)+'</span></div>'+
        (bad?'<div style="margin-bottom:6px"><div class="mut" style="font-size:12px;margin-bottom:4px">No compro en el trimestre</div><div class="chips">'+bad+'</div></div>':'')+
        (warn?'<div style="margin-bottom:6px"><div class="mut" style="font-size:12px;margin-bottom:4px">Compro en el trimestre pero no en '+mLabel(ms[L])+'</div><div class="chips">'+warn+'</div></div>':'')+
        '<div><div class="mut" style="font-size:12px;margin-bottom:4px">Compro en '+mLabel(ms[L])+' (total trimestre)</div><div class="chips">'+chips('ok')+'</div></div></div>';
    }).join('');
  } else if(S.siView==='matriz'){
    let t='<div class="tw heat"><table><thead><tr><th>Marca</th>'+deps.map(d=>'<th class="n" colspan="'+ms.length+'">'+esc(short(d.emp))+'<br><span class="mut" style="font-weight:500">'+esc(d.addr)+'</span></th>').join('')+'</tr><tr><th></th>'+deps.map(()=>ms.map(m=>'<th class="n">'+mLabel(m)+'</th>').join('')).join('')+'</tr></thead><tbody>';
    t+=si.brands.map(b=>'<tr><td><b>'+esc(b)+'</b></td>'+deps.map(d=>{const s=st(d,b);return d[met][b].map(v=>'<td class="n '+(s==='bad'?'c0':v>0?'c2':'c1')+'">'+(v?fm(v):'-')+'</td>').join('');}).join('')+'</tr>').join('');
    t+='</tbody></table></div>';
    h+='<div class="card"><h3>Matriz marca x deposito</h3>'+t+'</div>';
  } else {
    if(!S.so){h+='<div class="card empty">Carga tambien el sell out para comparar.</div>';return h;}
    const so=S.so, cmpEmps=so.emps.map((e,ei)=>({e,ei,deps:si.depots.filter(d=>sameEmp(d.emp,e))})).filter(x=>x.deps.length&&(!S.siEmp||sameEmp(S.siEmp,x.e)));
    if(!cmpEmps.length){h+='<div class="card empty">No encontre distribuidores en comun entre el sell in y el sell out.</div>';return h;}
    const MU=[...new Set(ms.concat(so.months))].sort(), nU=MU.length, siIx=ms.map(m=>MU.indexOf(m)), soIx=so.months.map(m=>MU.indexOf(m));
    const ccu=new Set(si.brands.map(brandKey)), X=+S.svsX||20;
    const allBrands=new Set();
    const blocks=cmpEmps.map(x=>{
      const brands=new Map();
      const B=k=>{if(!brands.has(k))brands.set(k,{b:k,ccu:ccu.has(k),si:zeros(nU),so:zeros(nU)});return brands.get(k);};
      x.deps.forEach(d=>si.brands.forEach(b=>{const v=d.hl[b];v.forEach((z,i)=>{if(z)B(brandKey(b)).si[siIx[i]]+=z;});}));
      so.rows.forEach(r=>{if(r.e!==x.ei||!r.m)return;const o=B(r.bk);r.h.forEach((h2,i)=>{if(h2)o.so[soIx[i]]+=r.q[i];});});
      const data=[...brands.values()].map(o=>({...o,st:o.si.reduce((a,v)=>a+v,0),ot:o.so.reduce((a,v)=>a+v,0)})).filter(o=>o.st||o.ot);
      data.forEach(o=>{o.dif=o.st-o.ot;o.rat=o.ot?o.st/o.ot:null;if(o.ccu)allBrands.add(o.b);});
      return {x,data};
    });
    const sel=S.svsBrand||'';
    h+='<div class="filters"><label>Marca<select onchange="S.svsBrand=this.value;render()"><option value="">Todas las marcas CCU</option>'+[...allBrands].sort().map(b=>'<option'+(b===sel?' selected':'')+'>'+esc(b)+'</option>').join('')+'</select></label>'+
      '<label>Alerta si el SO supera al SI en mas de (%)<input type="number" value="'+X+'" style="width:90px" onchange="S.svsX=this.value;render()"></label>'+
      '<div class="legend" style="margin:0 0 6px"><span><span class="mcdot" style="background:#257de0"></span>Sell in (compra a CCU)</span><span><span class="mcdot" style="background:#f47230"></span>Sell out (venta a clientes)</span></div></div>';
    h+=blocks.map(({x,data})=>{
      const use=data.filter(o=>o.ccu&&(!sel||o.b===sel));
      const SI=zeros(nU), SO=zeros(nU); use.forEach(o=>o.si.forEach((v,i)=>{SI[i]+=v;SO[i]+=o.so[i];}));
      const mx=Math.max(...SI,...SO)||1; let acc=0;
      const groups=MU.map((m,i)=>{acc+=SI[i]-SO[i];const d=SI[i]-SO[i];
        const bar=(v,c,t)=>'<div class="mcb" style="flex:0 0 56px" title="'+t+' '+mLabel(m)+': '+fHL(v)+' HL"><div class="mcv">'+fHL(v)+'</div><div class="mcr" style="max-width:46px;height:'+(v/mx*100)+'%;background:'+c+'"></div></div>';
        return '<div style="flex:1;min-width:110px"><div style="display:flex;gap:6px;justify-content:center;align-items:flex-end;height:170px;border-bottom:1px solid #c2c2c2;padding-top:16px">'+bar(SI[i],'#257de0','Sell in')+bar(SO[i],'#f47230','Sell out')+'</div>'+
          '<div style="text-align:center;font-size:12px;color:var(--mut);margin-top:4px">'+mLabel(m)+'</div>'+
          '<div style="text-align:center;font-size:12px">SI - SO: <span class="'+(d>=0?'up':'dn')+'">'+fHL(d)+'</span></div>'+
          '<div style="text-align:center;font-size:12px">Acumulado: <b class="'+(acc>=0?'up':'dn')+'">'+fHL(acc)+'</b></div></div>';}).join('');
      const alerts=data.filter(o=>o.ccu&&o.ot>0&&(o.st===0||o.ot>o.st*(1+X/100))).sort((a,b)=>a.dif-b.dif);
      const noCCU=data.filter(o=>!o.ccu&&o.ot>0).sort((a,b)=>b.ot-a.ot);
      const cols=[{k:'b',l:'Marca'}].concat(MU.map((m,i)=>({k:'s'+i,l:'SI '+mLabel(m),n:1,f:r=>fHL(r.si[i]),sv:r=>r.si[i]})),MU.map((m,i)=>({k:'o'+i,l:'SO '+mLabel(m),n:1,f:r=>fHL(r.so[i]),sv:r=>r.so[i]})),[
        {k:'st',l:'SI trim.',n:1,f:r=>fHL(r.st),sv:r=>r.st},{k:'ot',l:'SO trim.',n:1,f:r=>fHL(r.ot),sv:r=>r.ot},
        {k:'dif',l:'SI - SO',n:1,f:r=>'<span class="'+(r.dif>=0?'up':'dn')+'">'+fHL(r.dif)+'</span>',sv:r=>r.dif},
        {k:'rat',l:'SI / SO',n:1,f:r=>r.rat==null?'<span class="tag info">Sin SO</span>':r.st===0?'<span class="tag bad">Sin SI</span>':fPct(r.rat),sv:r=>r.rat}]);
      return '<div class="card"><h3>'+esc(x.e)+' <small>'+(sel?esc(sel):'todas las marcas CCU')+' &middot; depositos: '+x.deps.map(d=>esc(d.addr)).join(', ')+'</small></h3>'+
        (use.length?'<div style="display:flex;gap:16px;overflow-x:auto">'+groups+'</div>':'<div class="mut">Sin movimiento de esta marca.</div>')+
        (!sel?(alerts.length?'<div style="margin-top:12px"><b class="dn">Vendio mas de lo que compro (SO &gt; SI +'+X+'% en el trimestre):</b><div class="chips" style="margin-top:6px">'+alerts.map(o=>'<span class="chip bad" style="cursor:pointer" onclick="S.svsBrand=\''+esc(o.b)+'\';render()" title="SI '+fHL(o.st)+' / SO '+fHL(o.ot)+'">'+esc(o.b)+' '+fHL(o.dif)+'</span>').join('')+'</div></div>':'<div class="up" style="margin-top:10px">Ninguna marca vende mas de lo que compra por encima del '+X+'%.</div>')+
          (noCCU.length?'<div class="mut" style="margin-top:8px;font-size:12px">Fuera de la comparacion (no estan en el sell in): '+noCCU.map(o=>esc(o.b)+' '+fHL(o.ot)+' HL').join(', ')+'</div>':''):'')+
        '<details style="margin-top:10px"><summary style="cursor:pointer;font-weight:700;color:var(--pri)">Ver tabla por marca</summary><div style="margin-top:8px">'+table('svs'+x.ei,cols,data,{sort:{k:'st',d:-1}})+'</div></details></div>';
    }).join('');
    h+='<div class="mut" style="font-size:12px">Acumulado positivo: el distribuidor compro mas de lo que vendio (se carga de stock). Negativo: vendio mas de lo que compro (consume stock, posible quiebre). En las alertas, clic en una marca para ver su grafico. Cuando subas el stock lo cruzamos para sacar dias de cobertura.</div>';
  }
  return h;
}

/* ---------------- Acciones vigentes (marcas, combinaciones e indicadores CCU League) ---------------- */
let ACC=[];
const todayStr=()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');};
const fDate=s=>s?s.split('-').reverse().join('/'):'';
function accVigente(a){return accVigenteAt(a,todayStr());}
const canEdit=()=>!SRV.on||SRV.rol==='ADMIN';
function accRows(a){
  const so=S.so, f=S.f, e=f.emp===''?-1:+f.emp;
  return so.rows.filter(r=>(e<0||r.e===e)&&(!f.vend||r.vk===f.vend)&&(!a.emp||sameEmp(a.emp,so.emps[r.e])));
}
function progBar(t,real,obj,isHL){
  const p=obj?real/obj:0, c=p>=1?'var(--ok)':p>=.8?'var(--warn)':'var(--bad)';
  return '<div class="kpi"><div class="t">'+t+'</div><div class="v">'+fPct(p)+'</div><div style="background:#eef2f8;border-radius:6px;height:8px;overflow:hidden;margin:4px 0"><div style="width:'+Math.min(100,p*100)+'%;height:100%;background:'+c+'"></div></div><div class="s">'+(isHL?fHL(real)+' de '+fHL(obj):fInt(real)+' de '+fInt(obj))+'</div></div>';
}
function accSummary(a,rows){
  const nm=S.so.months.length, L=nm-1, P=proyFactor(), items=accItems(a), R=accCompute(items,rows,nm), multi=items.length>1;
  const ccc=a.objSobre==='combo'&&multi?R.combo:R.tot.c.map(s=>s.size);
  return {R,items,multi,L,P,hlP:R.tot.hl[L]*P,hl1:R.tot.hl[L-1],ccc:ccc[L],ccc1:ccc[L-1]};
}
function itemTag(it){return it.t==='l'?'<span class="tag info" style="margin-right:4px">League</span>':'';}
function accCard(a){
  const so=S.so, ms=so.months, L=ms.length-1, P=proyFactor();
  const scope=accRows(a), items=accItems(a), R=accCompute(items,scope,ms.length), cart=R.cart.size, multi=items.length>1;
  const rows=R.it.map((x,j)=>({lab:x.label,tag:itemTag(items[j]),hl:x.hl,c:x.c.map(s=>s.size)}));
  if(multi){rows.push({lab:'TOTAL ACCION (cumple alguna)',hl:R.tot.hl,c:R.tot.c.map(s=>s.size),b:1});rows.push({lab:'COMBINACION (cumple todas)',hl:null,c:R.combo,b:1});}
  const cols=[{k:'lab',l:'Marca / indicador',f:r=>(r.tag||'')+(r.b?'<b>'+esc(r.lab)+'</b>':esc(r.lab))}];
  ms.forEach((m,i)=>cols.push({k:'h'+i,l:'HL '+mLabel(m),n:1,f:r=>r.hl?fHL(r.hl[i]):'<span class="mut">-</span>'}));
  if(P>1) cols.push({k:'pr',l:'HL proy.',n:1,f:r=>r.hl?fHL(r.hl[L]*P):'<span class="mut">-</span>'});
  cols.push({k:'vh',l:'Var HL',n:1,f:r=>r.hl?fVar(varPct(r.hl[L]*P,r.hl[L-1])):'<span class="mut">-</span>'});
  ms.forEach((m,i)=>cols.push({k:'c'+i,l:'CCC '+mLabel(m),n:1,f:r=>fInt(r.c[i])}));
  cols.push({k:'vc',l:'Var CCC',n:1,f:r=>fVar(varPct(r.c[L],r.c[L-1]))});
  cols.push({k:'cob',l:'Cobert.',n:1,f:r=>fPct(cart?r.c[L]/cart:null)});
  const vig=accVigente(a);
  let h='<div class="card" id="acc_'+a.id+'"><div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;align-items:start"><div><h3 style="margin-bottom:4px">'+esc(a.nombre)+' <span class="tag '+(vig?'ok':'bad')+'">'+(vig?'Vigente':'Fuera de vigencia')+'</span></h3>'+
    '<div class="mut" style="font-size:12px">'+(a.desde||a.hasta?'Vigencia: '+(fDate(a.desde)||'...')+' al '+(fDate(a.hasta)||'...')+' &middot; ':'')+(a.emp?esc(a.emp):'Todos los distribuidores')+' &middot; cartera '+fInt(cart)+' clientes'+(a.nota?' &middot; '+esc(a.nota):'')+'</div></div>'+
    (canEdit()?'<div style="display:flex;gap:6px"><button class="btn sec" onclick="openAccForm(\''+a.id+'\')">Editar</button><button class="btn sec" onclick="dupAcc(\''+a.id+'\')">Duplicar</button><button class="btn sec" onclick="delAcc(\''+a.id+'\')">Eliminar</button></div>':'')+'</div>';
  const objC=(a.objSobre==='combo'&&multi?R.combo[L]:R.tot.c[L].size);
  if(a.objHL||a.objCCC) h+='<div class="kpis" style="margin:10px 0">'+(a.objHL?progBar('Objetivo HL '+mLabel(ms[L])+(P>1?' (proy.)':''),R.tot.hl[L]*P,+a.objHL,1):'')+(a.objCCC?progBar('Objetivo CCC '+(a.objSobre==='combo'&&multi?'combinacion ':'')+mLabel(ms[L]),objC,+a.objCCC):'')+'</div>';
  h+='<div style="margin-top:10px">'+table('acc_'+a.id,cols,rows)+'</div>';
  const vr=[...groupBy(scope,'vk')].map(([vk,rs])=>{const s=accCompute(items,rs,ms.length);return {vk,v:so.vends[vk],emp:short(so.emps[so.vends[vk].e]),cart:s.cart.size,hl:s.tot.hl,c:s.tot.c.map(x=>x.size),combo:s.combo};}).filter(r=>r.cart);
  const vc=[{k:'n',l:'Vendedor',f:r=>esc(r.v.name),sv:r=>r.v.name}];
  if(S.f.emp===''&&!a.emp) vc.push({k:'emp',l:'Distribuidor'});
  vc.push({k:'ca',l:'Cartera',n:1,f:r=>fInt(r.cart),sv:r=>r.cart});
  vc.push({k:'h1',l:'HL '+mLabel(ms[L-1]||''),n:1,f:r=>fHL(r.hl[L-1]),sv:r=>r.hl[L-1]});
  vc.push({k:'h2',l:'HL '+mLabel(ms[L])+(P>1?' proy.':''),n:1,f:r=>fHL(r.hl[L]*P),sv:r=>r.hl[L]*P});
  vc.push({k:'vh',l:'Var',n:1,f:r=>fVar(varPct(r.hl[L]*P,r.hl[L-1])),sv:r=>varPct(r.hl[L]*P,r.hl[L-1])});
  vc.push({k:'c1',l:'CCC '+mLabel(ms[L-1]||''),n:1,f:r=>fInt(r.c[L-1]),sv:r=>r.c[L-1]});
  vc.push({k:'c2',l:'CCC '+mLabel(ms[L]),n:1,f:r=>fInt(r.c[L]),sv:r=>r.c[L]});
  if(multi) vc.push({k:'cb',l:'Combinacion '+mLabel(ms[L]),n:1,f:r=>fInt(r.combo[L]),sv:r=>r.combo[L]});
  vc.push({k:'cob',l:'Cobert.',n:1,f:r=>fPct(r.c[L]/r.cart),sv:r=>r.c[L]/r.cart});
  vc.push({k:'fa',l:'No cumplen',n:1,f:r=>'<span class="tag warn">'+fInt(r.cart-r.c[L])+'</span>',sv:r=>r.cart-r.c[L]});
  h+='<details style="margin-top:10px"><summary style="cursor:pointer;font-weight:700;color:var(--pri)">Por vendedor ('+vr.length+') &middot; clic en un vendedor para ver sus clientes</summary><div style="margin-top:8px">'+table('accv_'+a.id,vc,vr,{sort:{k:'h2',d:-1},click:r=>openAccCli(a.id,r.vk)})+'</div></details>';
  h+='<div style="margin-top:8px"><button class="btn sec" onclick="openAccCli(\''+a.id+'\',\'\')">Ver clientes de toda la accion</button></div></div>';
  return h;
}
function viewAcciones(){
  if(!S.so) return needSO();
  const list=ACC.filter(a=>S.accVer==='todas'||accVigente(a));
  const nv=ACC.filter(a=>!accVigente(a)).length;
  let h=filtersHTML(true);
  h+='<div class="filters" style="justify-content:space-between">'+(canEdit()?'<button class="btn" onclick="openAccForm()">+ Nueva accion</button>':'<span></span>')+
    '<span class="seg"><button class="'+(S.accVer!=='todas'?'on':'')+'" onclick="S.accVer=\'vig\';render()">Vigentes ('+(ACC.length-nv)+')</button><button class="'+(S.accVer==='todas'?'on':'')+'" onclick="S.accVer=\'todas\';render()">Todas ('+ACC.length+')</button></span></div>';
  h+='<div class="mut" style="margin:-4px 0 10px;font-size:12px">'+esc(S.f.emp===''?'Todos los distribuidores':short(S.so.emps[+S.f.emp]))+(S.f.vend?' / '+esc(S.so.vends[S.f.vend].name):'')+' &middot; CCC = clientes con compra en el mes. Combinacion = clientes que cumplen todos los items de la accion en el mismo mes. Los indicadores League respetan su regla (convivencias, Remix y Spritz por descripcion).</div>';
  if(!list.length) h+='<div class="card empty">'+(ACC.length?'No hay acciones vigentes. Toca "Todas" para ver las vencidas.':'Todavia no hay acciones. '+(canEdit()?'Toca <b>+ Nueva accion</b>, elegi marcas o indicadores CCU League y el tablero te sigue el volumen y los CCC.':''))+'</div>';
  return h+list.map(accCard).join('');
}
/* Bloque de acciones para el Resumen */
function accResumenHTML(){
  const vig=ACC.filter(accVigente); if(!vig.length||!S.so) return '';
  const ms=S.so.months, L=ms.length-1, P=proyFactor();
  const cards=vig.map(a=>{
    const x=accSummary(a,accRows(a));
    const ob=[];
    if(a.objHL) ob.push('HL '+fPct(x.hlP/a.objHL));
    if(a.objCCC) ob.push('CCC '+fPct(x.ccc/a.objCCC));
    const pct=a.objHL?x.hlP/a.objHL:a.objCCC?x.ccc/a.objCCC:null;
    const bar=pct!=null?'<div style="background:#eef2f8;border-radius:6px;height:6px;overflow:hidden;margin-top:6px"><div style="width:'+Math.min(100,pct*100)+'%;height:100%;background:'+(pct>=1?'var(--ok)':pct>=.8?'var(--warn)':'var(--bad)')+'"></div></div>':'';
    return '<div class="kpi" style="cursor:pointer" onclick="goAcc(\''+a.id+'\')"><div class="t">'+esc(a.nombre)+'</div>'+
      '<div style="display:flex;gap:14px;margin:6px 0 2px"><div><div class="v" style="font-size:18px;margin:0">'+fHL(x.hlP)+'</div><div class="s">HL '+mLabel(ms[L])+(P>1?' proy.':'')+' '+fVar(varPct(x.hlP,x.hl1))+'</div></div>'+
      '<div><div class="v" style="font-size:18px;margin:0">'+fInt(x.ccc)+'</div><div class="s">CCC'+(a.objSobre==='combo'&&x.multi?' comb.':'')+' '+fVar(varPct(x.ccc,x.ccc1))+'</div></div></div>'+
      '<div class="s">'+(x.items.length>3?x.items.slice(0,3).map(itemLabel).map(esc).join(' + ')+' y '+(x.items.length-3)+' mas':x.items.map(itemLabel).map(esc).join(' + '))+(ob.length?' &middot; <b>Obj: '+ob.join(' / ')+'</b>':'')+'</div>'+bar+'</div>';
  }).join('');
  return '<div class="card"><h3>Acciones vigentes <small>(clic para ver el detalle)</small></h3><div class="kpis" style="margin:0">'+cards+'</div></div>';
}
function goAcc(id){S.accVer='vig';go('acciones');setTimeout(()=>{const el=document.getElementById('acc_'+id);if(el)el.scrollIntoView({behavior:'smooth'});},50);}
function accBrands(){
  const m=new Map(); for(const r of S.so.rows){if(!m.has(r.m))m.set(r.m,r.f);}
  const by={}; m.forEach((f,b)=>{(by[f]=by[f]||[]).push(b);});
  Object.values(by).forEach(a=>a.sort()); return by;
}
function openAccForm(id){
  const a=ACC.find(x=>x.id===id)||{nombre:'',items:[],emp:'',desde:todayStr(),hasta:'',objHL:'',objCCC:'',objSobre:'alguna',nota:''};
  const items=accItems(a), selM=new Set(items.filter(i=>i.t==='m').map(i=>i.v)), selL=new Set(items.filter(i=>i.t==='l').map(i=>i.v));
  const by=accBrands(), fams=Object.keys(by).sort((x,y)=>(x===BEER?-1:y===BEER?1:x.localeCompare(y)));
  const inp=(id2,l,v,t)=>'<label>'+l+'<input type="'+(t||'text')+'" id="'+id2+'" value="'+esc(v||'')+'"></label>';
  const chip=(t,v,lab,on,title)=>'<label class="afB chip '+(on?'ok':'')+'" title="'+esc(title||'')+'" style="cursor:pointer;background:'+(on?'':'#f1f4f9')+'"><input type="checkbox" data-t="'+t+'" value="'+esc(v)+'"'+(on?' checked':'')+' style="margin:0 4px 0 0;vertical-align:middle">'+esc(lab)+'</label>';
  const leagueTitle=L=>L.all.map(c=>(c.m||'cualquier marca')+(c.d?' con "'+c.d.join('" y "')+'" en el articulo':'')).join(' Y ');
  document.getElementById('modalBody').innerHTML='<h3 style="margin:0 0 10px;color:var(--pri)">'+(id?'Editar accion':'Nueva accion')+'</h3>'+
    '<div class="filters" style="border:0;padding:0">'+inp('afN','Nombre de la accion',a.nombre)+
    '<label>Distribuidor<select id="afE"><option value="">Todos</option>'+S.so.emps.map(e=>'<option'+(e===a.emp?' selected':'')+'>'+esc(e)+'</option>').join('')+'</select></label>'+
    inp('afD','Desde',a.desde,'date')+inp('afH','Hasta',a.hasta,'date')+'</div>'+
    '<div class="filters" style="border:0;padding:0">'+inp('afO','Objetivo HL del mes (opcional)',a.objHL,'number')+inp('afC','Objetivo CCC del mes (opcional)',a.objCCC,'number')+
    '<label>Objetivo CCC sobre<select id="afS"><option value="alguna"'+(a.objSobre!=='combo'?' selected':'')+'>Clientes que cumplen alguno</option><option value="combo"'+(a.objSobre==='combo'?' selected':'')+'>Combinacion (todos)</option></select></label>'+inp('afT','Nota',a.nota)+'</div>'+
    '<div style="margin:6px 0"><b style="color:var(--pri)">CCU League</b> <span class="mut" style="font-size:12px">(pasa el mouse para ver la regla)</span></div>'+
    '<div class="chips" id="afL" style="margin-bottom:10px">'+LEAGUE.map(L=>chip('l',L.id,L.l,selL.has(L.id),leagueTitle(L))).join('')+'</div>'+
    '<div style="display:flex;justify-content:space-between;align-items:end;margin:6px 0"><b style="color:var(--pri)">Marcas <span id="afCnt" class="mut"></span></b><input type="search" id="afQ" placeholder="Buscar marca"></div>'+
    '<div id="afM" style="max-height:38vh;overflow:auto;border:1px solid var(--line);border-radius:8px;padding:8px">'+fams.map(f=>'<div class="afF" style="margin-bottom:8px"><div class="mut" style="font-size:11px;font-weight:700;margin-bottom:4px">'+esc(f)+'</div><div class="chips">'+by[f].map(b=>chip('m',b,b,selM.has(b))).join('')+'</div></div>').join('')+'</div>'+
    '<div style="display:flex;gap:8px;justify-content:flex-end;margin-top:12px"><button class="btn sec" onclick="closeModal()">Cancelar</button><button class="btn" id="afSave" onclick="saveAccForm(\''+(id||'')+'\')">Guardar accion</button></div>';
  const body=document.getElementById('modalBody'), cnt=()=>{document.getElementById('afCnt').textContent='('+body.querySelectorAll('.afB input:checked').length+' items elegidos)';};
  body.onchange=e=>{const l=e.target.closest('.afB');if(l){l.classList.toggle('ok',e.target.checked);l.style.background=e.target.checked?'':'#f1f4f9';cnt();}};
  const box=document.getElementById('afM');
  document.getElementById('afQ').oninput=e=>{const q=norm(e.target.value);box.querySelectorAll('.afB').forEach(l=>l.style.display=!q||norm(l.textContent).includes(q)?'':'none');box.querySelectorAll('.afF').forEach(f=>f.style.display=[...f.querySelectorAll('.afB')].some(l=>l.style.display!=='none')?'':'none');};
  cnt(); document.getElementById('modal').classList.add('on');
}
async function saveAccForm(id){
  const g=x=>document.getElementById(x).value.trim();
  const items=[...document.querySelectorAll('#afL input:checked')].map(i=>({t:'l',v:i.value})).concat([...document.querySelectorAll('#afM input:checked')].map(i=>({t:'m',v:i.value})));
  if(!g('afN')){alert('Ponele un nombre a la accion');return;}
  if(!items.length){alert('Elegi al menos una marca o un indicador League');return;}
  const a={id:id||('a'+Date.now()),nombre:g('afN'),emp:g('afE'),desde:g('afD'),hasta:g('afH'),objHL:g('afO'),objCCC:g('afC'),objSobre:g('afS'),nota:g('afT'),items};
  const i=ACC.findIndex(x=>x.id===id); if(i>=0) ACC[i]=a; else ACC.unshift(a);
  const b=document.getElementById('afSave'); if(b){b.disabled=true;b.textContent='Guardando...';}
  await Store.saveAcc(a); closeModal(); S.tab='acciones'; render();
}
async function delAcc(id){const a=ACC.find(x=>x.id===id);if(a&&confirm('Eliminar la accion "'+a.nombre+'"?')){ACC=ACC.filter(x=>x.id!==id);await Store.delAcc(id);render();}}
async function dupAcc(id){const a=ACC.find(x=>x.id===id);if(!a)return;const n={...a,id:'a'+Date.now(),nombre:a.nombre+' (copia)',items:accItems(a).map(x=>({...x}))};delete n.marcas;ACC.unshift(n);await Store.saveAcc(n);render();}
let ACC_CLI=null;
function openAccCli(id,vk,fil){
  const a=ACC.find(x=>x.id===id); if(!a) return;
  const so=S.so, ms=so.months, L=ms.length-1, items=accItems(a), n=items.length;
  let scope=accRows(a); if(vk) scope=scope.filter(r=>r.vk===vk);
  const R=accCompute(items,scope,ms.length), cv=new Map(); scope.forEach(r=>{if(!cv.has(r.ck))cv.set(r.ck,r.vk);});
  let cl=[...R.cart].map(ck=>{const m=R.st[L].get(ck), p=L>0?R.st[L-1].get(ck):null;const met=m?m.met:items.map(()=>false), metP=p?p.met:items.map(()=>false);const k=met.filter(Boolean).length;
    return {ck,c:so.clis[ck],v:so.vends[cv.get(ck)],met,metP,hl:m?m.hl:zeros(n),hlP:p?p.hl:zeros(n),k,est:k===n?'todas':k?'algunas':'ninguna'};});
  const cnt={todas:0,algunas:0,ninguna:0}; cl.forEach(c=>cnt[c.est]++);
  fil=fil||''; if(fil==='falta') cl=cl.filter(c=>c.k<n); else if(fil) cl=cl.filter(c=>c.est===fil);
  cl.sort((x,y)=>x.k-y.k||y.hlP.reduce((s,v)=>s+v,0)-x.hlP.reduce((s,v)=>s+v,0));
  ACC_CLI={a,items,cl};
  const cols=[{k:'n',l:'Cliente',f:r=>esc(r.c.name)+' <span class="mut">'+esc(r.c.cod)+'</span>',sv:r=>r.c.name},{k:'loc',l:'Localidad',f:r=>esc(r.c.loc),sv:r=>r.c.loc}];
  if(!vk) cols.push({k:'v',l:'Vendedor',f:r=>esc(r.v.name),sv:r=>r.v.name});
  items.forEach((it,j)=>cols.push({k:'m'+j,l:esc(itemLabel(it)),n:1,f:r=>r.met[j]?'<span class="tag ok">'+fHL(r.hl[j])+'</span>':(r.metP[j]?'<span class="tag warn">No (cumplio en '+mLabel(ms[L-1])+')</span>':(r.hl[j]>0?'<span class="tag warn">Parcial</span>':'<span class="tag bad">No</span>')),sv:r=>r.met[j]?1+r.hl[j]:0}));
  const opt=(v,t)=>'<option value="'+v+'"'+(fil===v?' selected':'')+'>'+t+'</option>';
  document.getElementById('modalBody').innerHTML='<h3 style="margin:0 0 4px;color:var(--pri)">'+esc(a.nombre)+(vk?' &middot; '+esc(so.vends[vk].name):'')+'</h3>'+
    '<div class="mut" style="margin-bottom:10px;font-size:12px">Cumplimiento de cada item en '+mLabel(ms[L])+' (HL). Amarillo: lo cumplio en '+mLabel(ms[L-1]||'')+' y este mes todavia no, o compro solo una parte de una convivencia.</div>'+
    '<div class="filters" style="border:0;padding:0"><label>Mostrar<select onchange="openAccCli(\''+id+'\',\''+(vk||'')+'\',this.value)">'+opt('','Todos ('+R.cart.size+')')+(n>1?opt('falta','Les falta algun item ('+(cnt.algunas+cnt.ninguna)+')')+opt('algunas','Cumplen algunos ('+cnt.algunas+')'):'')+opt('ninguna','No cumplen ninguno ('+cnt.ninguna+')')+opt('todas',(n>1?'Cumplen todos':'Cumplen')+' ('+cnt.todas+')')+'</select></label><button class="btn" onclick="exportAccCli()">Descargar CSV</button></div>'+
    table('acccli',cols,cl,{click:r=>openClient(r.ck)});
  document.getElementById('modal').classList.add('on');
}
function exportAccCli(){
  const {a,items,cl}=ACC_CLI, L=S.so.months.length-1;
  const head=['Distribuidor','Cod','Cliente','Localidad','Vendedor'].concat(items.map(it=>itemLabel(it)+' '+mLabel(S.so.months[L])));
  const lines=[head.join(';')].concat(cl.map(r=>[S.so.emps[r.c.e],r.c.cod,r.c.name,r.c.loc,r.v.name].concat(items.map((it,j)=>r.met[j]?String(Math.round(r.hl[j]*100)/100).replace('.',','):'NO')).map(x=>'"'+String(x).replace(/"/g,'""')+'"').join(';')));
  downloadCSV(lines,'accion_'+a.nombre.replace(/[^\w]+/g,'_')+'.csv');
}
function downloadCSV(lines,name){const el=document.createElement('a');el.href=URL.createObjectURL(new Blob(['﻿'+lines.join('\r\n')],{type:'text/csv'}));el.download=name;el.click();}

/* ---------------- Plan Espacios (vista) ---------------- */
let PE_CACHE=null;
function planData(){
  if(!S.plan||!S.so) return null;
  if(PE_CACHE&&PE_CACHE.so===S.so&&PE_CACHE.plan===S.plan) return PE_CACHE.res;
  const res=planCompute(S.plan,S.so); PE_CACHE={so:S.so,plan:S.plan,res}; return res;
}
function planScope(res){
  const f=S.f, e=f.emp===''?-1:+f.emp;
  return res.filter(x=>(e<0||x.e===e)&&(!f.vend||x.vk===f.vend));
}
const okTag=(ok,t)=>'<span class="tag '+(ok?'ok':'bad')+'">'+(t!=null?t:(ok?'Si':'No'))+'</span>';
function planResumenHTML(){
  const res=planData(); if(!res) return '';
  const ms=S.so.months, L=ms.length-1, sc=planScope(res).filter(x=>x.acepta); if(!sc.length) return '';
  const n=sc.length, c=sc.filter(x=>x.m[L].ccu).length, a=sc.filter(x=>x.m[L].ado).length;
  const c1=L>0?sc.filter(x=>x.m[L-1].ccu).length:null, a1=L>0?sc.filter(x=>x.m[L-1].ado).length:null;
  const k=(t,v,s)=>'<div class="kpi" style="cursor:pointer" onclick="go(\'plan\')"><div class="t">'+t+'</div><div class="v">'+v+'</div><div class="s">'+s+'</div></div>';
  return '<div class="card"><h3>Plan Espacios '+mLabel(ms[L])+' <small>(clic para ver el detalle)</small></h3><div class="kpis" style="margin:0">'+
    k('Cumplen cerveza',fInt(c)+' / '+fInt(n),fPct(c/n)+(c1!=null?' &middot; '+mLabel(ms[L-1])+': '+fInt(c1):''))+
    k('Cumplen agua',fInt(a)+' / '+fInt(n),fPct(a/n)+(a1!=null?' &middot; '+mLabel(ms[L-1])+': '+fInt(a1):''))+
    k('Cumplen los dos',fInt(sc.filter(x=>x.m[L].ccu&&x.m[L].ado).length),'bultos a pagar: '+fInt(sc.reduce((s,x)=>s+x.m[L].bultos,0)))+
  '</div></div>';
}
function viewPlan(){
  if(!S.so) return needSO();
  if(!S.plan) return '<div class="card empty">Todavia no cargaste el <b>Plan Espacios</b>. Subi el Excel del plan (el que tiene la solapa Monitor) en <a href="#" onclick="go(\'cargar\');return false">Cargar datos</a>.</div>';
  const ms=S.so.months, L=ms.length-1, k=S.peMes>=0&&S.peMes<=L?S.peMes:L;
  const res=planScope(planData()), acc=res.filter(x=>x.acepta), n=acc.length;
  const seg=(v,t)=>'<button class="'+(k===v?'on':'')+'" onclick="S.peMes='+v+';render()">'+t+'</button>';
  let h=filtersHTML(true);
  h+='<div class="filters"><label>Mes<span class="seg">'+ms.map((m,i)=>seg(i,mLabel(m)+(i===L?' (en curso)':''))).join('')+'</span></label>'+
    '<div class="mut" style="font-size:12px;max-width:640px">Modelo de la solapa Monitor sin facing ni visitas. Cerveza: Premium, Low Premium y Main con al menos 0,22 HL cada grupo, y al menos una marca de Vino Premium, Vino Main, Vino Dulce y Sidra (compra o presencia del relevamiento). Agua: 4 sabores de Levite o mas, Villavicencio y Villa del Sur, y Levite Cero (compra o presencia). Solo cuentan los clientes que ACEPTAN.</div></div>';
  const cc=acc.filter(x=>x.m[k].ccu).length, ca=acc.filter(x=>x.m[k].ado).length, both=acc.filter(x=>x.m[k].ccu&&x.m[k].ado).length;
  const prev=k>0?{c:acc.filter(x=>x.m[k-1].ccu).length,a:acc.filter(x=>x.m[k-1].ado).length}:null;
  const K=(t,v,s)=>'<div class="kpi"><div class="t">'+t+'</div><div class="v">'+v+'</div><div class="s">'+s+'</div></div>';
  h+='<div class="kpis">'+K('Clientes del plan (aceptan)',fInt(n),fInt(res.length-n)+' no aceptan')+
    K('Cumplen cerveza',fInt(cc),fPct(n?cc/n:null)+(prev?' &middot; '+mLabel(ms[k-1])+': '+fInt(prev.c):''))+
    K('Cumplen agua',fInt(ca),fPct(n?ca/n:null)+(prev?' &middot; '+mLabel(ms[k-1])+': '+fInt(prev.a):''))+
    K('Cumplen los dos',fInt(both),fPct(n?both/n:null))+
    K('Bultos a pagar',fInt(acc.reduce((s,x)=>s+x.m[k].bultos,0)),PE_BULTOS_CCU+' por cerveza, '+PE_BULTOS_ADO+' por agua')+'</div>';
  /* por requisito */
  const rq=PE_REQ.map(r=>({...r,c:acc.filter(x=>x.m[k].req[r.k]).length,p:k>0?acc.filter(x=>x.m[k-1].req[r.k]).length:null}));
  h+='<div class="card"><h3>Cumplimiento por requisito <small>'+mLabel(ms[k])+'</small></h3>'+
    table('pereq',[{k:'g',l:'Grupo',f:r=>r.g==='ccu'?'Cerveza':'Agua'},{k:'l',l:'Requisito'},{k:'c',l:'Cumplen',n:1,f:r=>fInt(r.c)},{k:'pc',l:'%',n:1,f:r=>fPct(n?r.c/n:null),sv:r=>r.c},
      {k:'p',l:k>0?mLabel(ms[k-1]):'',n:1,f:r=>r.p==null?'':fInt(r.p)},{k:'nc',l:'No cumplen',n:1,f:r=>'<span class="tag '+(n-r.c?'bad':'ok')+'">'+fInt(n-r.c)+'</span>',sv:r=>n-r.c}],rq)+'</div>';
  /* por vendedor */
  const vg=new Map(); acc.forEach(x=>{const key=x.vk||'?';if(!vg.has(key))vg.set(key,[]);vg.get(key).push(x);});
  const vr=[...vg].map(([vk,xs])=>({name:vk!=='?'&&S.so.vends[vk]?S.so.vends[vk].name:(xs[0].pc.vend||'Sin ventas'),n:xs.length,c:xs.filter(x=>x.m[k].ccu).length,a:xs.filter(x=>x.m[k].ado).length,b:xs.reduce((s,x)=>s+x.m[k].bultos,0)}));
  h+='<div class="card"><h3>Por vendedor</h3>'+table('pevend',[{k:'name',l:'Vendedor'},{k:'n',l:'Clientes',n:1},{k:'c',l:'Cumplen cerveza',n:1,f:r=>fInt(r.c)+' <span class="mut">('+fPct(r.c/r.n)+')</span>'},{k:'a',l:'Cumplen agua',n:1,f:r=>fInt(r.a)+' <span class="mut">('+fPct(r.a/r.n)+')</span>'},{k:'b',l:'Bultos',n:1}],vr,{sort:{k:'n',d:-1}})+'</div>';
  /* clientes */
  const fil=S.peFil; let cl=res;
  if(fil==='nocc') cl=cl.filter(x=>x.acepta&&!x.m[k].ccu); else if(fil==='noado') cl=cl.filter(x=>x.acepta&&!x.m[k].ado); else if(fil==='ok') cl=cl.filter(x=>x.m[k].ccu&&x.m[k].ado); else if(fil==='casi') cl=cl.filter(x=>x.acepta&&x.m[k].falta.length>0&&x.m[k].falta.length<=2);
  const opt=(v,t)=>'<option value="'+v+'"'+(fil===v?' selected':'')+'>'+t+'</option>';
  const hlT=(v,ok)=>'<span class="tag '+(ok?'ok':'bad')+'">'+fHL(v)+'</span>';
  const lst=(arr,ok,pres)=>ok?'<span class="tag ok" title="'+esc(arr.join(', ')+(pres&&!arr.length?'presencia en relevamiento':''))+'">'+(arr.length?arr.length:'Pres.')+'</span>':'<span class="tag bad">0</span>';
  const cols=[{k:'n',l:'Cliente',f:r=>esc(r.pc.name)+' <span class="mut">'+esc(r.pc.codFull)+'</span>'+(r.acepta?'':' <span class="tag info">'+esc(r.pc.cond||'sin condicion')+'</span>'),sv:r=>r.pc.name},
    {k:'v',l:'Vendedor',f:r=>esc(r.vk&&S.so.vends[r.vk]?S.so.vends[r.vk].name:r.pc.vend),sv:r=>r.pc.vend},
    {k:'hl',l:'HL mes',n:1,f:r=>fHL(r.m[k].hl),sv:r=>r.m[k].hl},
    {k:'pr',l:'Premium',n:1,f:r=>hlT(r.m[k].g.prem,r.m[k].req.prem),sv:r=>r.m[k].g.prem},
    {k:'lo',l:'Low Prem.',n:1,f:r=>hlT(r.m[k].g.low,r.m[k].req.low),sv:r=>r.m[k].g.low},
    {k:'ma',l:'Main',n:1,f:r=>hlT(r.m[k].g.main,r.m[k].req.main),sv:r=>r.m[k].g.main},
    {k:'vp',l:'Vino P',n:1,f:r=>lst(r.m[k].vp,r.m[k].req.vp,1),sv:r=>r.m[k].req.vp?1:0},
    {k:'vm',l:'Vino M',n:1,f:r=>lst(r.m[k].vm,r.m[k].req.vm,1),sv:r=>r.m[k].req.vm?1:0},
    {k:'vd',l:'Vino D',n:1,f:r=>lst(r.m[k].vd,r.m[k].req.vd,1),sv:r=>r.m[k].req.vd?1:0},
    {k:'sd',l:'Sidra',n:1,f:r=>lst(r.m[k].sd,r.m[k].req.sd,1),sv:r=>r.m[k].req.sd?1:0},
    {k:'cc',l:'CERVEZA',f:r=>okTag(r.m[k].ccu,r.m[k].ccu?'CUMPLE':'NO'),sv:r=>r.m[k].ccu?1:0},
    {k:'sa',l:'Sabores',n:1,f:r=>'<span class="tag '+(r.m[k].req.sab?'ok':'bad')+'" title="'+esc(r.m[k].sab.join(', '))+'">'+r.m[k].sab.length+' / '+PE_MIN_SABORES+'</span>',sv:r=>r.m[k].sab.length},
    {k:'pu',l:'Puras',n:1,f:r=>'<span class="tag '+(r.m[k].req.puras?'ok':'bad')+'" title="'+esc(r.m[k].puras.join(', '))+'">'+r.m[k].puras.length+' / 2</span>',sv:r=>r.m[k].puras.length},
    {k:'l0',l:'Lev. Cero',n:1,f:r=>okTag(r.m[k].req.l0,r.m[k].l0?'Si':(r.m[k].req.l0?'Pres.':'No')),sv:r=>r.m[k].req.l0?1:0},
    {k:'ad',l:'AGUA',f:r=>okTag(r.m[k].ado,r.m[k].ado?'CUMPLE':'NO'),sv:r=>r.m[k].ado?1:0},
    {k:'fa',l:'Le falta',f:r=>r.acepta?(r.m[k].falta.length?'<span style="white-space:normal;font-size:11.5px">'+esc(r.m[k].falta.join(', '))+'</span>':'<span class="up">Nada</span>'):'<span class="mut">no acepta</span>',sv:r=>r.m[k].falta.length}];
  PE_EXPORT={cl,k};
  h+='<div class="card"><div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;align-items:end;margin-bottom:8px"><h3 style="margin:0">Clientes del plan <small>'+mLabel(ms[k])+' &middot; '+cl.length+' clientes &middot; pasa el mouse por los numeros para ver las marcas &middot; clic para la ficha</small></h3>'+
    '<div style="display:flex;gap:8px;align-items:end"><label style="font-size:11px;color:var(--mut);font-weight:600;display:flex;flex-direction:column;gap:3px">Mostrar<select onchange="S.peFil=this.value;render()">'+opt('','Todos ('+res.length+')')+opt('nocc','No cumplen cerveza')+opt('noado','No cumplen agua')+opt('casi','Les falta 1 o 2 requisitos')+opt('ok','Cumplen los dos')+'</select></label><button class="btn" onclick="exportPlan()">Descargar CSV</button></div></div>'+
    table('pecli',cols,cl,{sort:{k:'fa',d:1},click:r=>{if(r.ck&&S.so.clis[r.ck])openClient(r.ck);else toast('Este cliente no tiene ventas en el sell out');}})+'</div>';
  return h;
}
let PE_EXPORT=null;
function exportPlan(){
  const {cl,k}=PE_EXPORT, n2=v=>String(Math.round(v*1000)/1000).replace('.',',');
  const head=['Operacion','Codigo','Cliente','Vendedor','Condicion','HL mes','Premium HL','Low Premium HL','Main HL','Vino Premium','Vino Main','Vino Dulce','Sidra','CERVEZA','Sabores Levite','Puras','Levite Cero','AGUA','Bultos','Le falta'];
  const lines=[head.join(';')].concat(cl.map(r=>{const m=r.m[k];return [r.pc.op,r.pc.codFull,r.pc.name,r.vk&&S.so.vends[r.vk]?S.so.vends[r.vk].name:r.pc.vend,r.pc.cond,n2(m.hl),n2(m.g.prem),n2(m.g.low),n2(m.g.main),m.req.vp?'SI':'NO',m.req.vm?'SI':'NO',m.req.vd?'SI':'NO',m.req.sd?'SI':'NO',m.ccu?'CUMPLE':'NO CUMPLE',m.sab.length,m.puras.length,m.req.l0?'SI':'NO',m.ado?'CUMPLE':'NO CUMPLE',m.bultos,m.falta.join(', ')].map(x=>'"'+String(x).replace(/"/g,'""')+'"').join(';');}));
  downloadCSV(lines,'plan_espacios_'+mLabel(S.so.months[k]).replace(' ','_')+'.csv');
}

/* ---------------- Objetivador (solo admin) ---------------- */
/* S.obj = { meses: { 'AAAAMM': { meta: n, vals: { clave: HL } } }, file, notas } */
function objMesActual(){return S.si?S.si.months[S.si.months.length-1]:(S.so?S.so.months[S.so.months.length-1]:null);}
function objVals(){const ym=objMesActual();return (S.obj&&S.obj.meses&&S.obj.meses[ym])||{meta:0,vals:{}};}
/* Lee el Excel de objetivos: columna A nombre, columna B HL. Los totales se ignoran (se recalculan). */
function parseObj(rows,fname){
  const keys=new Set(objItems().map(i=>i.k)), vals={}, notas=[]; let meta=0;
  const fixK=v=>{if(typeof v!=='number')return +String(v).replace(/\./g,'').replace(',','.')||0; if(!Number.isInteger(v)&&v<100){notas.push(v+' leido como '+fInt(Math.round(v*1000)));return Math.round(v*1000);} return v;};
  rows.forEach(r=>{
    if(!r||r[0]==null||r[1]==null||r[1]==='') return;
    const k=normX(r[0]);
    if(k==='META'){meta=fixK(r[1]);return;}
    if(keys.has(k)) vals[k]=fixK(r[1]);
  });
  if(!Object.keys(vals).length) throw new Error('No encontre marcas con objetivo en el Excel');
  return {vals,meta,notas,file:fname};
}
function viewObjetivos(){
  if(!S.si) return '<div class="card empty">Para abrir los objetivos necesito el <b>sell in</b> del trimestre. Cargalo en <a href="#" onclick="go(\'cargar\');return false">Cargar datos</a>.</div>';
  const ym=objMesActual(), O=objVals(), items=objItems(), A=objAlloc(O.vals,S.si), P=proyFactorFor(ym,document.getElementById('datosAl').value);
  const comp=S.objEmp||'';
  let h='<div class="filters" style="justify-content:space-between"><div><b style="color:var(--pri)">Objetivos de '+mLabel(ym)+'</b> <span class="mut">('+(Object.keys(O.vals).length?'cargados':'sin cargar')+') &middot; se abren por distribuidor segun el peso de cada marca en el sell in del trimestre '+S.si.months.map(mLabel).join('-')+'</span></div>'+
    '<div style="display:flex;gap:8px"><button class="btn sec" onclick="S.objEdit=!S.objEdit;render()">'+(S.objEdit?'Cerrar edicion':'Editar objetivos')+'</button></div></div>';
  if(S.objEdit) h+=objEditHTML(O,items);
  /* resumen por empresa */
  const secTot=(c,sec,f)=>items.filter(i=>i.sec===sec).reduce((s,i)=>s+(f(c.it[i.k])||0),0);
  const rows=A.comps.map(c=>({c,emp:c.emp,peso:c.peso,oc:secTot(c,'Cerveza',x=>x.obj),rc:secTot(c,'Cerveza',x=>x.real),oo:secTot(c,'Otros',x=>x.obj),ro:secTot(c,'Otros',x=>x.real)}));
  const pct=(r,o)=>o?r*P/o:null;
  const bar=p=>p==null?'-':'<span class="tag '+(p>=1?'ok':p>=.9?'warn':'bad')+'">'+fPct(p)+'</span>';
  const cols=[{k:'emp',l:'Distribuidor'},{k:'peso',l:'Peso SI trim.',n:1,f:r=>fPct(r.peso)},
    {k:'oc',l:'Obj. cerveza',n:1,f:r=>fHL(r.oc)},{k:'rc',l:'SI cerveza '+mLabel(ym),n:1,f:r=>fHL(r.rc)},{k:'pc',l:'% proy.',n:1,f:r=>bar(pct(r.rc,r.oc)),sv:r=>pct(r.rc,r.oc)},
    {k:'oo',l:'Obj. otros',n:1,f:r=>fHL(r.oo)},{k:'ro',l:'SI otros '+mLabel(ym),n:1,f:r=>fHL(r.ro)},{k:'po',l:'% proy.',n:1,f:r=>bar(pct(r.ro,r.oo)),sv:r=>pct(r.ro,r.oo)}];
  const T=k=>rows.reduce((s,r)=>s+r[k],0);
  h+='<div class="card"><h3>Por distribuidor <small>'+(P>1?'avance proyectado al cierre por dias habiles &middot; ':'')+'clic para ver el detalle por marca</small></h3>'+
    table('objc',cols,rows,{sort:{k:'oc',d:-1},foot:{emp:'Total',peso:'100%',oc:fHL(T('oc')),rc:fHL(T('rc')),pc:bar(pct(T('rc'),T('oc'))),oo:fHL(T('oo')),ro:fHL(T('ro')),po:bar(pct(T('ro'),T('oo')))},click:r=>{S.objEmp=r.emp;render();}})+
    (O.meta?'<div style="margin-top:8px">Meta cerveza: <b>'+fHL(O.meta)+'</b> &middot; objetivo cargado: <b>'+fHL(T('oc'))+'</b> &middot; diferencia: <b class="'+(T('oc')>=O.meta?'up':'dn')+'">'+fHL(T('oc')-O.meta)+'</b></div>':'')+'</div>';
  /* detalle por marca */
  const sel=A.comps.filter(c=>!comp||c.emp===comp);
  h+='<div class="filters"><label>Detalle de<select onchange="S.objEmp=this.value;render()"><option value="">Todos los distribuidores</option>'+A.comps.map(c=>'<option'+(c.emp===comp?' selected':'')+'>'+esc(c.emp)+'</option>').join('')+'</select></label></div>';
  const det=[]; let lastG=null;
  OBJ_GROUPS.forEach(G=>{
    const its=items.filter(i=>i.g===G.g);
    const sum=f=>its.reduce((s,i)=>s+sel.reduce((t,c)=>t+(f(c.it[i.k])||0),0),0);
    its.forEach(i=>{const o=sel.reduce((t,c)=>t+c.it[i.k].obj,0), r=sel.reduce((t,c)=>t+(c.it[i.k].real||0),0), fb=sel.some(c=>c.it[i.k].fb);
      if(o||r) det.push({l:i.l,g:G.g,o,r,fb,noSI:!i.brands.length||fb});});
    det.push({l:'Total '+G.g,g:G.g,o:sum(x=>x.obj),r:sum(x=>x.real),b:1});
  });
  const dc=[{k:'l',l:'Marca',f:r=>r.b?'<b>'+esc(r.l)+'</b>':esc(r.l)+(r.noSI?' <span class="tag info" title="Sin sell in en el trimestre: se abrio por el peso total de cada distribuidor">sin SI</span>':'')},
    {k:'o',l:'Objetivo',n:1,f:r=>r.b?'<b>'+fHL(r.o)+'</b>':fHL(r.o)},{k:'r',l:'SI '+mLabel(ym),n:1,f:r=>r.noSI?'-':fHL(r.r)},
    {k:'pr',l:'Proy.',n:1,f:r=>r.noSI?'-':fHL(r.r*P)},{k:'p',l:'% proy.',n:1,f:r=>r.noSI?'-':bar(pct(r.r,r.o))},{k:'fa',l:'Falta',n:1,f:r=>r.noSI?'-':(r.o-r.r>0?'<span class="dn">'+fHL(r.o-r.r)+'</span>':'<span class="up">OK</span>')}];
  h+='<div class="card"><h3>Objetivo por marca <small>'+(comp?esc(comp):'todos los distribuidores')+'</small></h3>'+table('objd',dc,det)+'</div>';
  /* por cliente */
  if(comp&&S.so){
    const ei=S.so.emps.findIndex(e=>sameEmp(e,comp));
    if(ei<0) h+='<div class="card mut">'+esc(comp)+' no tiene sell out cargado: el objetivo por cliente solo se puede abrir en los distribuidores con sell out.</div>';
    else h+=objClientesHTML(A.comps.find(c=>c.emp===comp),ei,items,ym);
  }
  return h;
}
function objEditHTML(O,items){
  let h='<div class="card"><h3>Cargar objetivos de '+mLabel(objMesActual())+' <small>HL &middot; tambien podes subir tu Excel en Cargar datos</small></h3><div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:12px">';
  OBJ_GROUPS.forEach(G=>{
    h+='<div class="depot" style="margin:0"><div class="hd"><b>'+esc(G.g)+'</b><span class="mut" data-objsum="'+esc(G.g)+'"></span></div>'+G.items.map(it=>{const k=norm(it[0]);return '<div style="display:flex;justify-content:space-between;align-items:center;margin:3px 0"><span>'+esc(it[0])+'</span><input type="number" step="any" data-objk="'+k+'" data-objg="'+esc(G.g)+'" value="'+(O.vals[k]!=null?O.vals[k]:'')+'" style="width:90px;border:1px solid var(--line);border-radius:6px;padding:4px;text-align:right"></div>';}).join('')+'</div>';
  });
  h+='</div><div style="display:flex;gap:10px;align-items:center;margin-top:12px;flex-wrap:wrap"><label style="font-size:12px;font-weight:600">Meta cerveza <input type="number" id="objMeta" value="'+(O.meta||'')+'" style="width:100px;border:1px solid var(--line);border-radius:6px;padding:4px"></label><span id="objTot" class="mut"></span><button class="btn" onclick="saveObjForm()">Guardar objetivos</button></div></div>';
  setTimeout(objRecalcForm,0);
  return h;
}
function objRecalcForm(){
  const ins=[...document.querySelectorAll('[data-objk]')]; if(!ins.length) return;
  const by={}; let cz=0, ot=0;
  ins.forEach(i=>{const v=+i.value||0;by[i.dataset.objg]=(by[i.dataset.objg]||0)+v;const G=OBJ_GROUPS.find(g=>g.g===i.dataset.objg);if(G.sec==='Cerveza')cz+=v;else ot+=v;i.oninput=objRecalcForm;});
  document.querySelectorAll('[data-objsum]').forEach(e=>e.textContent=fHL(by[e.dataset.objsum]||0)+' HL');
  const meta=+document.getElementById('objMeta').value||0;
  document.getElementById('objTot').innerHTML='Total cerveza <b>'+fHL(cz)+'</b>'+(meta?' (meta '+fHL(meta)+', diferencia <span class="'+(cz>=meta?'up':'dn')+'">'+fHL(cz-meta)+'</span>)':'')+' &middot; Total otros <b>'+fHL(ot)+'</b>';
}
async function saveObjForm(){
  const vals={}; document.querySelectorAll('[data-objk]').forEach(i=>{if(i.value!=='')vals[i.dataset.objk]=+i.value;});
  await setObjMes({vals,meta:+document.getElementById('objMeta').value||0});
  S.objEdit=false; toast('Objetivos guardados'); render();
}
async function setObjMes(o){
  const ym=objMesActual(); S.obj=S.obj||{meses:{}}; S.obj.meses=S.obj.meses||{}; S.obj.meses[ym]={vals:o.vals,meta:o.meta};
  if(SRV.on){const log=t=>{};await uploadKind('obj',S.obj,log);} else await DB.set('obj',S.obj);
}
function objClientesHTML(c,ei,items,ym){
  const so=S.so, L=so.months.length-1, rows=so.rows.filter(r=>r.e===ei), Lm=so.months.indexOf(ym);
  const it=S.objItem||'__cz';
  const pick=it==='__cz'?items.filter(i=>i.sec==='Cerveza'):it==='__ot'?items.filter(i=>i.sec==='Otros'):items.filter(i=>i.k===it);
  /* peso de cada cliente en cada marca (sell out del trimestre) */
  const cl=new Map(); const get=ck=>{let x=cl.get(ck);if(!x){x={ck,obj:0,real:0,hist:0};cl.set(ck,x);}return x;};
  const totCli=new Map(); rows.forEach(r=>{let t=0;r.h.forEach((h2,i)=>{if(h2)t+=r.q[i];});totCli.set(r.ck,(totCli.get(r.ck)||0)+t);});
  const totAll=[...totCli.values()].reduce((a,b)=>a+Math.max(0,b),0);
  pick.forEach(i=>{
    const o=c.it[i.k].obj; if(!o&&!i.brands.length) return;
    const w=new Map(); let tw=0;
    rows.forEach(r=>{if(i.brands.indexOf(r.bk)<0)return;let t=0;r.h.forEach((h2,k)=>{if(h2)t+=r.q[k];});w.set(r.ck,(w.get(r.ck)||0)+t);tw+=t;
      if(Lm>=0&&r.h[Lm]) get(r.ck).real+=r.q[Lm];});
    if(tw>0) w.forEach((v,ck)=>{if(v>0){const x=get(ck);x.obj+=o*v/tw;x.hist+=v;}});
    else if(totAll>0) totCli.forEach((v,ck)=>{if(v>0)get(ck).obj+=o*v/totAll;});
  });
  const P=proyFactorFor(ym,document.getElementById('datosAl').value);
  const data=[...cl.values()].filter(x=>x.obj>0.0005||x.real>0).map(x=>({...x,c:so.clis[x.ck],v:so.vends[(rows.find(r=>r.ck===x.ck)||{}).vk]||{name:''},p:x.obj?x.real*P/x.obj:null}));
  OBJ_CLI=data;
  const opts='<option value="__cz"'+(it==='__cz'?' selected':'')+'>Total cerveza</option><option value="__ot"'+(it==='__ot'?' selected':'')+'>Total otros</option>'+items.filter(i=>c.it[i.k].obj>0).map(i=>'<option value="'+i.k+'"'+(it===i.k?' selected':'')+'>'+esc(i.l)+'</option>').join('');
  const cols=[{k:'n',l:'Cliente',f:r=>esc(r.c?r.c.name:r.ck)+' <span class="mut">'+esc(r.c?r.c.cod:'')+'</span>',sv:r=>r.c?r.c.name:''},{k:'v',l:'Vendedor',f:r=>esc(r.v.name),sv:r=>r.v.name},
    {k:'obj',l:'Objetivo',n:1,f:r=>fHL(r.obj)},{k:'real',l:'Sell out '+mLabel(ym),n:1,f:r=>fHL(r.real)},{k:'pr',l:'Proy.',n:1,f:r=>fHL(r.real*P),sv:r=>r.real*P},
    {k:'p',l:'% proy.',n:1,f:r=>r.p==null?'-':'<span class="tag '+(r.p>=1?'ok':r.p>=.9?'warn':'bad')+'">'+fPct(r.p)+'</span>',sv:r=>r.p},{k:'fa',l:'Falta',n:1,f:r=>r.obj-r.real>0?fHL(r.obj-r.real):'<span class="up">OK</span>',sv:r=>r.obj-r.real}];
  return '<div class="card"><div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;align-items:end;margin-bottom:8px"><h3 style="margin:0">Objetivo por cliente <small>'+esc(c.emp)+' &middot; abierto segun el peso de cada cliente en la marca (sell out del trimestre); el avance es sell out porque el sell in no llega a cliente</small></h3>'+
    '<div style="display:flex;gap:8px;align-items:end"><label style="font-size:11px;color:var(--mut);font-weight:600;display:flex;flex-direction:column;gap:3px">Marca / grupo<select onchange="S.objItem=this.value;render()">'+opts+'</select></label><button class="btn" onclick="exportObjCli()">Descargar CSV</button></div></div>'+
    table('objcli',cols,data,{sort:{k:'obj',d:-1},limit:LIMITS.objcli||200,click:r=>{if(S.so.clis[r.ck])openClient(r.ck);}})+'</div>';
}
let OBJ_CLI=[];
function exportObjCli(){
  const n2=v=>String(Math.round(v*1000)/1000).replace('.',',');
  downloadCSV(['Cliente;Codigo;Vendedor;Objetivo HL;Sell out HL'].concat(OBJ_CLI.map(r=>['"'+(r.c?r.c.name:'')+'"',r.c?r.c.cod:'','"'+r.v.name+'"',n2(r.obj),n2(r.real)].join(';'))),'objetivo_clientes.csv');
}

/* ---------------- Profundidad de compra por PDV (marcas y categorias promedio) ---------------- */
function depthResumenHTML(){
  const ms=S.so.months, L=ms.length-1, D=depthStats(filt({noFam:true,noMarca:true}),ms.length);
  const LV=leviteStats(filt({noFam:true,noMarca:true}),ms.length);
  const rowsT=[{l:'Categorias promedio por PDV',sub:'agua, saborizada, cerveza, vino, sidra, sup. H. y jugo',v:D.map(d=>d.cat),n:D[L].nCli}]
    .concat(DEPTH_GRUPOS.map(G=>({l:'Marcas promedio '+G.k.toLowerCase(),sub:G.k==='AGUAS'?'mineral + saborizada':'',v:D.map(d=>d.marcas[G.k].avg),n:D[L].marcas[G.k].n}))).concat([{l:'Sabores promedio Levite',sub:'9 sabores (incluye Cero), sobre los PDV que compran Levite',v:LV.map(d=>d.avg),n:LV[L].n}]);
  const f2=x=>x==null?'-':new Intl.NumberFormat('es-AR',{minimumFractionDigits:2,maximumFractionDigits:2}).format(x);
  const cols=[{k:'l',l:'Indicador',f:r=>'<b>'+esc(r.l)+'</b>'+(r.sub?'<div class="mut" style="font-size:11px">'+esc(r.sub)+'</div>':'')}]
    .concat(ms.map((m,i)=>({k:'m'+i,l:mLabel(m),n:1,f:r=>i===L?'<b>'+f2(r.v[i])+'</b>':f2(r.v[i])})),
    [{k:'var',l:'Var vs '+mLabel(ms[L-1]||''),n:1,f:r=>{const a=r.v[L],b=r.v[L-1];if(a==null||b==null)return '-';const d=Math.round((a-b)*100)/100;if(!d)return '<span class="mut">0,00</span>';return '<span class="'+(d>=0?'up':'dn')+'">'+(d>=0?'+':'')+f2(d)+'</span>';}},
     {k:'n',l:'PDV base '+mLabel(ms[L]),n:1,f:r=>fInt(r.n)}]);
  const dist=D[L].dist, mx=Math.max(...dist.slice(1))||1, tot=D[L].nCli||1;
  const bars='<div style="display:flex;gap:10px;align-items:flex-end;height:150px;padding-top:18px">'+dist.slice(1).map((v,i)=>'<div style="flex:1;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;height:100%;gap:3px" title="'+fInt(v)+' PDV compran '+(i+1)+' categoria'+(i?'s':'')+'"><div style="font-size:11px;font-weight:700">'+fInt(v)+'</div><div style="width:100%;max-width:46px;height:'+(v/mx*100)+'%;min-height:2px;border-radius:5px 5px 0 0;background:var(--m-ink)"></div><div style="font-size:11px;color:var(--mut)">'+(i+1)+'</div></div>').join('')+'</div>'+
    '<div class="mut" style="font-size:11.5px;text-align:center;margin-top:4px">Cantidad de categorias que compra cada PDV en '+mLabel(ms[L])+' &middot; '+fPct(dist.slice(4).reduce((a,b)=>a+b,0)/tot)+' de los PDV compra 4 o mas</div>';
  return '<div class="card"><h3>Profundidad de compra por PDV <small>'+esc(scopeLabel().split(' / ').slice(0,2).join(' / '))+' &middot; cerveza y aguas cuentan desde un six pack por marca; vinos, sidra y el resto con cualquier compra</small></h3>'+
    '<div class="grid2" style="grid-template-columns:3fr 2fr;align-items:start"><div>'+table('depth',cols,rowsT)+'</div><div>'+bars+'</div></div></div>';
}

function leviteHTML(){
  const ms=S.so.months, L=ms.length-1, LV=leviteStats(filt({noFam:true,noMarca:true}),ms.length);
  const rows=LEVITE_SABORES.map(sb=>({sb,v:LV.map(d=>d.bySab[sb]||0)}));
  const n=LV[L].n||1;
  const cols=[{k:'sb',l:'Sabor'}].concat(ms.map((m,i)=>({k:'m'+i,l:'PDV '+mLabel(m),n:1,f:r=>i===L?'<b>'+fInt(r.v[i])+'</b>':fInt(r.v[i]),sv:r=>r.v[i]})),
    [{k:'var',l:'Var',n:1,f:r=>fVar(varPct(r.v[L],r.v[L-1])),sv:r=>varPct(r.v[L],r.v[L-1])},{k:'cob',l:'% de PDV Levite',n:1,f:r=>fPct(r.v[L]/n),sv:r=>r.v[L]}]);
  const dist=LV[L].dist, mx=Math.max(...dist.slice(1))||1;
  const bars='<div style="display:flex;gap:8px;align-items:flex-end;height:150px;padding-top:18px">'+dist.slice(1).map((v,i)=>'<div style="flex:1;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;height:100%;gap:3px" title="'+fInt(v)+' PDV compran '+(i+1)+' sabor'+(i?'es':'')+'"><div style="font-size:11px;font-weight:700">'+fInt(v)+'</div><div style="width:100%;max-width:40px;height:'+(v/mx*100)+'%;min-height:2px;border-radius:5px 5px 0 0;background:#00a37a"></div><div style="font-size:11px;color:var(--mut)">'+(i+1)+'</div></div>').join('')+'</div>'+
    '<div class="mut" style="font-size:11.5px;text-align:center;margin-top:4px">Sabores distintos por PDV en '+mLabel(ms[L])+' &middot; promedio <b>'+(LV[L].avg==null?'-':new Intl.NumberFormat('es-AR',{maximumFractionDigits:2,minimumFractionDigits:2}).format(LV[L].avg))+'</b> sobre '+fInt(LV[L].n)+' PDV &middot; '+fPct(dist.slice(4).reduce((a,b)=>a+b,0)/n)+' compra 4 o mas</div>';
  return '<div class="card"><h3>Sabores de Levite <small>PDV que compran cada sabor (desde un six pack de 500 cc por sabor)</small></h3><div class="grid2" style="grid-template-columns:3fr 2fr;align-items:start"><div>'+table('levsab',cols,rows,{sort:{k:'m'+L,d:-1}})+'</div><div>'+bars+'</div></div></div>';
}

/* ---------------- KPI (solo admin) ---------------- */
function kpiMes(){return S.so?S.so.months[S.so.months.length-1]:null;}
function kpiCfg(){const ym=kpiMes();S.kpi=S.kpi||{meses:{}};S.kpi.meses=S.kpi.meses||{};const c=S.kpi.meses[ym]||(S.kpi.meses[ym]={gen:{},adj:{},man:{},planModo:'alguno'});if(!c.modo){c.modo='prom';c.inc=5;c.base='cerrados';}return c;}
let KPI_CACHE=null;
function kpiData(){
  const cfg=kpiCfg(), pr=S.plan?planData():null;
  if(KPI_CACHE&&KPI_CACHE.so===S.so&&KPI_CACHE.pr===pr&&KPI_CACHE.md===cfg.planModo) return KPI_CACHE.d;
  const cli=kpiPerClient(S.so,pr,cfg.planModo), L=S.so.months.length-1;
  /* sumas del trimestre y del mes por distribuidor y por vendedor */
  const by=(keyF,k)=>{const m=new Map();cli.forEach((x,ck)=>{const key=keyF(x);let o=m.get(key);if(!o){o={};m.set(key,o);}(k<0?x.v:[x.v[k]]).forEach(v=>{for(const id in v)o[id]=(o[id]||0)+(v[id]||0);});});return m;};
  const M=S.so.months.map((m,k)=>({e:by(x=>x.e,k),v:by(x=>x.vk,k),t:kpiSum(cli,()=>true,k)}));
  const d={M,cli,L,tot3:kpiSum(cli,()=>true,-1),totL:kpiSum(cli,()=>true,L),e3:by(x=>x.e,-1),eL:by(x=>x.e,L),v3:by(x=>x.vk,-1),vL:by(x=>x.vk,L),eP:by(x=>x.e,L-1),vP:by(x=>x.vk,L-1),tP:kpiSum(cli,()=>true,L-1)};
  KPI_CACHE={so:S.so,pr,md:cfg.planModo,d}; return d;
}
/* Meses que entran en el promedio: los cerrados del trimestre (si el ultimo esta en curso no entra) o los 3 */
function kpiBaseMeses(){const L=S.so.months.length-1, cfg=kpiCfg();return cfg.base==='todos'||proyFactor()<=1?S.so.months.map((m,i)=>i):S.so.months.map((m,i)=>i).filter(i=>i<L);}
function kpiProm(d,D,lvl,key){const ks=kpiBaseMeses(), cfg=kpiCfg();if(!ks.length)return null;
  const vals=ks.map(k=>lvl==='t'?(D.M[k].t[d.id]||0):((D.M[k][lvl].get(key)||{})[d.id]||0));
  return kpiRound(d,vals.reduce((a,b)=>a+b,0)/ks.length*(1+(+cfg.inc||0)/100));}
const kpiRound=(d,v)=>v==null?null:(d.t==='hl'?Math.round(v*10)/10:Math.round(v));
function kpiObjE(d,e,D,cfg){
  const emp=S.so.emps[e], ov=cfg.adj['E|'+emp+'|'+d.id]; if(ov!=null&&ov!=='') return +ov;
  if(cfg.modo==='prom') return kpiProm(d,D,'e',e);
  const g=+cfg.gen[d.id]; if(!g) return null;
  const t=D.tot3[d.id]||0, w=(D.e3.get(e)||{})[d.id]||0; return t?kpiRound(d,g*w/t):null;
}
function kpiObjV(d,vk,D,cfg){
  const ov=cfg.adj['V|'+vk+'|'+d.id]; if(ov!=null&&ov!=='') return +ov;
  if(cfg.modo==='prom') return kpiProm(d,D,'v',vk);
  const e=S.so.vends[vk].e, oe=kpiObjE(d,e,D,cfg); if(oe==null) return null;
  const te=(D.e3.get(e)||{})[d.id]||0, w=(D.v3.get(vk)||{})[d.id]||0; return te?kpiRound(d,oe*w/te):null;
}
function kpiMan(d,e,cfg){
  if(e>=0){const m=(cfg.man[S.so.emps[e]]||{})[d.id]||{};return {obj:m.obj!=null&&m.obj!==''?+m.obj:(cfg.gen[d.id]!=null&&cfg.gen[d.id]!==''?+cfg.gen[d.id]:null),alc:m.alc!=null&&m.alc!==''?+m.alc:null};}
  const vals=S.so.emps.map((x,i)=>kpiMan(d,i,cfg)).filter(x=>x.alc!=null);
  const alc=!vals.length?null:d.agg==='avg'?vals.reduce((s,x)=>s+x.alc,0)/vals.length:vals.reduce((s,x)=>s+x.alc,0);
  let obj=cfg.gen[d.id]!=null&&cfg.gen[d.id]!==''?+cfg.gen[d.id]:null;
  if(d.agg==='sum'&&obj==null){const o=S.so.emps.map((x,i)=>kpiMan(d,i,cfg).obj).filter(v=>v!=null);obj=o.length?o.reduce((a,b)=>a+b,0):null;}
  return {obj,alc};
}
/* Arma las filas del puntaje para un alcance: total (e=-1), distribuidor (e) o vendedor (vk) */
function kpiRows(e,vk){
  const cfg=kpiCfg(), D=kpiData(), P=proyFactor();
  const cur=vk?(D.vL.get(vk)||{}):e>=0?(D.eL.get(e)||{}):D.totL, prev=vk?(D.vP.get(vk)||{}):e>=0?(D.eP.get(e)||{}):D.tP;
  return KPI_DEFS.map(d=>{
    let obj,alc,man=false;
    if(d.t==='man'){ if(vk) return {d,obj:null,alc:null,na:1}; const m=kpiMan(d,e,cfg); obj=m.obj; alc=m.alc; man=true; }
    else { obj=vk?kpiObjV(d,vk,D,cfg):e>=0?kpiObjE(d,e,D,cfg):(cfg.modo==='prom'?kpiRound(d,S.so.emps.reduce((s2,x,i)=>s2+(kpiObjE(d,i,D,cfg)||0),0)):(cfg.gen[d.id]!==''&&cfg.gen[d.id]!=null?+cfg.gen[d.id]:null)); alc=cur[d.id]||0; }
    const cat=kpiCat(d.c), peso=d.pm*cat.w;
    const pct=obj&&alc!=null?Math.min(alc/obj,1):null, pctP=d.t==='hl'&&obj?Math.min(alc*P/obj,1):pct;
    return {d,cat,peso,obj,alc,prev:d.t==='man'?null:prev[d.id]||0,proy:d.t==='hl'?alc*P:null,pct,pctP,pts:pct!=null?pct*peso:null,ptsP:pctP!=null?pctP*peso:null,man};
  });
}
function viewKpi(){
  if(!S.so) return needSO();
  const ms=S.so.months, L=ms.length-1, cfg=kpiCfg(), P=proyFactor();
  const e=S.kpiEmp===''||S.kpiEmp==null?-1:+S.kpiEmp, vk=e>=0&&S.kpiVend&&S.so.vends[S.kpiVend]&&S.so.vends[S.kpiVend].e===e?S.kpiVend:'';
  const D=kpiData(), R=kpiRows(e,vk);
  const vends=e>=0?Object.entries(S.so.vends).filter(([k,v])=>v.e===e&&(D.v3.get(k)||{}).vol_cz!=null).sort((a,b)=>a[1].name.localeCompare(b[1].name)):[];
  let h='<div class="filters"><label>Distribuidor<select onchange="S.kpiEmp=this.value;S.kpiVend=\'\';render()"><option value="">Total (los 3)</option>'+S.so.emps.map((x,i)=>'<option value="'+i+'"'+(i===e?' selected':'')+'>'+esc(x)+'</option>').join('')+'</select></label>'+
    (e>=0?'<label>Vendedor<select onchange="S.kpiVend=this.value;render()"><option value="">Todo el distribuidor</option>'+vends.map(([k,v])=>'<option value="'+esc(k)+'"'+(k===vk?' selected':'')+'>'+esc(v.name)+'</option>').join('')+'</select></label>':'')+
    '<label>Volumen<span class="seg"><button class="'+(S.kpiProy?'':'on')+'" onclick="S.kpiProy=false;render()">Real</button><button class="'+(S.kpiProy?'on':'')+'" onclick="S.kpiProy=true;render()">Proyectado</button></span></label>'+
    '<button class="btn" onclick="S.kpiEdit=!S.kpiEdit;render()">'+(S.kpiEdit?'Cerrar objetivos':'Objetivos y ajustes')+'</button></div>';
  if(S.kpiEdit) h+=kpiEditHTML(e);
  const useP=!!S.kpiProy, pts=r=>useP?r.ptsP:r.pts, pc=r=>useP?r.pctP:r.pct;
  const scored=R.filter(r=>r.peso>0&&!r.na), tot=scored.reduce((s,r)=>s+(pts(r)||0),0), maxW=scored.filter(r=>r.pct!=null).reduce((s,r)=>s+r.peso,0);
  const bar=p=>p==null?'<span class="mut">-</span>':'<span class="tag '+(p>=1?'ok':p>=.85?'warn':'bad')+'">'+fPct(p)+'</span>';
  const K=(t,v,s)=>'<div class="kpi"><div class="t">'+t+'</div><div class="v">'+v+'</div><div class="s">'+s+'</div></div>';
  const catPts=KPI_CATS.filter(c=>c.w>0).map(c=>{const rs=scored.filter(r=>r.d.c===c.k);return {c,p:rs.reduce((s,r)=>s+(pts(r)||0),0),w:c.w};});
  h+='<div class="kpis">'+K('Puntaje '+mLabel(ms[L]),new Intl.NumberFormat('es-AR',{maximumFractionDigits:2,minimumFractionDigits:2}).format(tot),'sobre 1,00 &middot; '+(vk?esc(S.so.vends[vk].name):e>=0?esc(short(S.so.emps[e])):'total'))+
    K('Sobre lo medible',fPct(maxW?tot/maxW:null),'indicadores medidos: '+fPct(maxW)+' del peso')+
    catPts.map(x=>K(x.c.l,fPct(x.p/x.w),fPct(x.p)+' de '+fPct(x.w))).slice(0,4).join('')+'</div>';
  if(vk) h+='<div class="mut" style="margin:-6px 0 10px;font-size:12px">A nivel vendedor no entran PDV ni Trade (son de carga manual por distribuidor): el puntaje es sobre lo medible.</div>';
  const f2=x=>x==null?'-':new Intl.NumberFormat('es-AR',{maximumFractionDigits:2}).format(x);
  const fmtV=(r,v)=>v==null?'<span class="mut">-</span>':r.d.t==='hl'?fHL(v):r.d.t==='man'&&r.d.agg==='avg'&&v<=1.5?fPct(v):fInt(v);
  let rows='';
  KPI_CATS.forEach(c=>{
    const rs=R.filter(r=>r.d.c===c.k); if(!rs.length) return;
    const cp=rs.reduce((s,r)=>s+(pts(r)||0),0);
    rows+='<tr><td colspan="9" style="background:var(--m-sel);font-weight:800;color:var(--m-ink)">'+esc(c.l)+(c.w?' <span class="mut" style="font-weight:600">&middot; peso '+fPct(c.w)+' &middot; '+f2(cp)+' puntos</span>':'')+'</td></tr>';
    rs.forEach(r=>{
      const clk=['fam','cc','plan'].includes(r.d.t)&&!r.na;
      rows+='<tr'+(clk?' class="click" title="Ver los clientes que faltan" onclick="openKpiFaltan(\''+r.d.id+'\')"':'')+'><td style="padding-left:18px">'+esc(r.d.l)+(clk?' <span class="mut" style="font-size:11px">&#9656; ver faltantes</span>':'')+(r.man?' <span class="tag info">manual</span>':'')+'</td><td class="n">'+(r.peso?fPct(r.peso):'-')+'</td><td class="n">'+fmtV(r,r.obj)+'</td><td class="n"><b>'+(r.na?'<span class="mut">n/a</span>':fmtV(r,r.alc))+'</b></td>'+
        '<td class="n">'+(r.proy!=null?fHL(r.proy):'')+'</td><td class="n">'+(r.prev!=null&&!r.na?fmtV(r,r.prev):'')+'</td><td class="n">'+bar(pc(r))+'</td><td class="n">'+(r.peso&&pts(r)!=null?f2(pts(r)):'-')+'</td><td class="n">'+(clk?'<button class="btn sec" style="min-height:26px;padding:2px 10px;font-size:11.5px;margin-right:6px" onclick="event.stopPropagation();openKpiFaltan(\''+r.d.id+'\')">Ver faltantes</button>':'')+(r.obj&&!r.na&&r.alc!=null&&r.alc<r.obj?'<span class="dn">'+fmtV(r,r.obj-(r.d.t==='hl'&&useP?r.proy:r.alc))+'</span>':(r.obj&&!r.na?'<span class="up">OK</span>':''))+'</td></tr>';
      if(r.d.id==='conv_ag'){const cur=vk?(D.vL.get(vk)||{}):e>=0?(D.eL.get(e)||{}):D.totL;rows+='<tr><td style="padding-left:18px" class="mut">Convivencia (cerveza y agua / cerveza)</td><td></td><td></td><td class="n"><b>'+fInt(cur._both)+'</b></td><td></td><td></td><td class="n">'+fPct(cur.conv_cz?cur._both/cur.conv_cz:null)+'</td><td></td><td></td></tr>';}
    });
  });
  h+='<div class="card"><h3>Tablero KPI <small>'+mLabel(ms[L])+(P>1?' (mes en curso: el volumen se puede ver proyectado)':'')+' &middot; % = alcance / objetivo con tope 100% &middot; puntos = % x peso</small></h3><div class="tw" style="max-height:none"><table><thead><tr><th>Indicador</th><th class="n">Peso</th><th class="n">Objetivo</th><th class="n">Alcance</th><th class="n">Proy.</th><th class="n">'+mLabel(ms[L-1]||'')+'</th><th class="n">%</th><th class="n">Puntos</th><th class="n">Falta</th></tr></thead><tbody>'+rows+
    '</tbody><tfoot><tr><td>Total</td><td class="n">100%</td><td></td><td></td><td></td><td></td><td class="n">'+fPct(maxW?tot/maxW:null)+'</td><td class="n">'+f2(tot)+'</td><td></td></tr></tfoot></table></div></div>';
  /* ranking por distribuidor o vendedor */
  const sc=list=>list.map(([lab,ee,vv])=>{const rr=kpiRows(ee,vv).filter(r=>r.peso>0&&!r.na);const t=rr.reduce((s,r)=>s+(pts(r)||0),0),w=rr.filter(r=>r.pct!=null).reduce((s,r)=>s+r.peso,0);return {lab,t,w,n:w?t/w:null};});
  const rk=e<0?sc(S.so.emps.map((x,i)=>[x,i,''])):sc(vends.map(([k,v])=>[v.name,e,k]));
  h+='<div class="card"><h3>'+(e<0?'Puntaje por distribuidor':'Puntaje por vendedor')+' <small>'+(e<0?'':'sobre lo medible (sin PDV ni Trade)')+'</small></h3>'+table('kpirk',[{k:'lab',l:e<0?'Distribuidor':'Vendedor'},{k:'t',l:'Puntaje',n:1,f:r=>f2(r.t)},{k:'w',l:'Peso medible',n:1,f:r=>fPct(r.w)},{k:'n',l:'Sobre lo medible',n:1,f:r=>bar(r.n),sv:r=>r.n}],rk,{sort:{k:'n',d:-1}})+'</div>';
  return h;
}
function kpiEditHTML(e){
  const cfg=kpiCfg(), D=kpiData(), auto=KPI_DEFS.filter(d=>d.t!=='man'), man=KPI_DEFS.filter(d=>d.t==='man');
  const inp=(attr,val,ph,w)=>'<input type="number" step="any" '+attr+' value="'+(val!=null&&val!==''?val:'')+'"'+(ph!=null?' placeholder="'+ph+'"':'')+' style="width:'+(w||80)+'px;border:1px solid var(--line);border-radius:6px;padding:4px;text-align:right">';
  const fmtP=(d,v)=>v==null?'':(d.t==='hl'?String(Math.round(v*10)/10):String(Math.round(v)));
  const prom=cfg.modo==='prom', bm=kpiBaseMeses().map(i=>mLabel(S.so.months[i])).join(', ');
  let h='<div class="card"><h3>Objetivos de '+mLabel(kpiMes())+' <small>'+(prom?'propuesto = promedio de '+bm+(+cfg.inc?' + '+cfg.inc+'%':'')+', para cada distribuidor y cada vendedor':'objetivo general abierto por el peso de cada uno en los ultimos 3 meses')+'; podes pisar cualquier valor</small></h3>'+
    '<div class="filters" style="border:0;box-shadow:none;padding:0 0 12px"><label>Como armo el objetivo<select id="kpiModo"><option value="prom"'+(prom?' selected':'')+'>Promedio del trimestre + incremento</option><option value="peso"'+(!prom?' selected':'')+'>Objetivo general abierto por peso</option></select></label>'+
    '<label>Incremento %<input type="number" step="any" id="kpiInc" value="'+(cfg.inc!=null?cfg.inc:5)+'" style="min-width:0;width:90px"></label>'+
    '<label>Meses del promedio<select id="kpiBase"><option value="cerrados"'+(cfg.base!=='todos'?' selected':'')+'>Solo meses cerrados</option><option value="todos"'+(cfg.base==='todos'?' selected':'')+'>Los 3 meses</option></select></label>'+
    '<button class="btn sec" onclick="saveKpiForm()">Aplicar</button></div>';
  h+='<div class="tw" style="max-height:none"><table><thead><tr><th>Indicador</th><th class="n">'+(prom?'Objetivo total':'Objetivo general')+'</th><th class="n">Promedio base</th>'+S.so.emps.map(x=>'<th class="n">'+esc(short(x))+'<br><span style="font-weight:500;text-transform:none">propuesto / ajuste</span></th>').join('')+'<th class="n">Suma distrib.</th></tr></thead><tbody>';
  auto.forEach(d=>{
    const sum=S.so.emps.reduce((s,x,i)=>s+(kpiObjE(d,i,D,cfg)||0),0);
    h+='<tr><td>'+esc(kpiCat(d.c).l)+' &middot; <b>'+esc(d.l)+'</b></td><td class="n">'+(prom?'<b>'+fmtP(d,sum)+'</b>':inp('data-kg="'+d.id+'"',cfg.gen[d.id],null,90))+'</td><td class="n mut">'+fmtP(d,(()=>{const ks=kpiBaseMeses();return ks.length?ks.reduce((t,k)=>t+(D.M[k].t[d.id]||0),0)/ks.length:null;})())+'</td>'+
      S.so.emps.map((x,i)=>{const g=+cfg.gen[d.id],t=D.tot3[d.id]||0,w=(D.e3.get(i)||{})[d.id]||0;const prop=prom?kpiProm(d,D,'e',i):(g&&t?kpiRound(d,g*w/t):null);return '<td class="n"><span class="mut" style="font-size:11px">'+fmtP(d,prop)+'</span> '+inp('data-ka="E|'+esc(x)+'|'+d.id+'"',cfg.adj['E|'+x+'|'+d.id],fmtP(d,prop))+'</td>';}).join('')+
      '<td class="n">'+(prom?fmtP(d,sum):cfg.gen[d.id]?'<span class="'+(Math.abs(sum-cfg.gen[d.id])<1?'up':'dn')+'">'+fmtP(d,sum)+'</span>':'')+'</td></tr>';
  });
  h+='</tbody></table></div>';
  h+='<div class="filters" style="border:0;box-shadow:none;padding:10px 0 0"><label>Clientes foco: cuenta como cumplido el Plan Espacios si<select id="kpiPlanModo"><option value="alguno"'+(cfg.planModo==='alguno'?' selected':'')+'>cumple cerveza o agua</option><option value="ccu"'+(cfg.planModo==='ccu'?' selected':'')+'>cumple cerveza</option><option value="ado"'+(cfg.planModo==='ado'?' selected':'')+'>cumple agua</option><option value="ambos"'+(cfg.planModo==='ambos'?' selected':'')+'>cumple los dos</option></select></label></div></div>';
  h+='<div class="card"><h3>Indicadores manuales <small>no salen del sell out: carga el objetivo y el alcance de cada distribuidor (en Repago y Ejecucion usa 0,8 = 80%)</small></h3><div class="tw" style="max-height:none"><table><thead><tr><th>Indicador</th><th class="n">Objetivo general</th>'+S.so.emps.map(x=>'<th class="n">'+esc(short(x))+'<br><span style="font-weight:500;text-transform:none">objetivo / alcance</span></th>').join('')+'</tr></thead><tbody>'+
    man.map(d=>'<tr><td>'+esc(kpiCat(d.c).l)+' &middot; <b>'+esc(d.l)+'</b></td><td class="n">'+inp('data-kg="'+d.id+'"',cfg.gen[d.id],null,80)+'</td>'+S.so.emps.map(x=>{const m=(cfg.man[x]||{})[d.id]||{};return '<td class="n">'+inp('data-km="'+esc(x)+'|'+d.id+'|obj"',m.obj,cfg.gen[d.id]!=null?cfg.gen[d.id]:'',70)+' '+inp('data-km="'+esc(x)+'|'+d.id+'|alc"',m.alc,'',70)+'</td>';}).join('')+'</tr>').join('')+'</tbody></table></div></div>';
  if(e>=0){
    const emp=S.so.emps[e], vends=Object.entries(S.so.vends).filter(([k,v])=>v.e===e&&D.v3.has(k)).sort((a,b)=>a[1].name.localeCompare(b[1].name));
    h+='<div class="card"><h3>Apertura por vendedor &middot; '+esc(short(emp))+' <small>gris = propuesto; escribi un numero para ajustarlo</small></h3><div class="tw"><table><thead><tr><th>Indicador</th><th class="n">Obj. distrib.</th>'+vends.map(([k,v])=>'<th class="n">'+esc(v.name)+'</th>').join('')+'<th class="n">Suma</th></tr></thead><tbody>'+
      auto.map(d=>{const oe=kpiObjE(d,e,D,cfg);let sum=0;const cells=vends.map(([k])=>{const te=(D.e3.get(e)||{})[d.id]||0,w=(D.v3.get(k)||{})[d.id]||0,prop=prom?kpiProm(d,D,'v',k):(oe!=null&&te?kpiRound(d,oe*w/te):null);sum+=kpiObjV(d,k,D,cfg)||0;return '<td class="n"><span class="mut" style="font-size:11px">'+fmtP(d,prop)+'</span> '+inp('data-ka="V|'+esc(k)+'|'+d.id+'"',cfg.adj['V|'+k+'|'+d.id],fmtP(d,prop),64)+'</td>';}).join('');
        return '<tr><td><b>'+esc(d.l)+'</b></td><td class="n">'+fmtP(d,oe)+'</td>'+cells+'<td class="n">'+(oe!=null?'<span class="'+(Math.abs(sum-oe)<1?'up':'dn')+'">'+fmtP(d,sum)+'</span>':'')+'</td></tr>';}).join('')+'</tbody></table></div></div>';
  }
  h+='<div style="display:flex;gap:8px;margin-bottom:14px"><button class="btn" onclick="saveKpiForm()">Guardar objetivos</button><button class="btn sec" onclick="if(confirm(\'Borrar todos los ajustes manuales y volver al propuesto?\')){kpiCfg().adj={};saveKpi();}">Volver todo al propuesto</button></div>';
  return h;
}
async function saveKpiForm(){
  const cfg=kpiCfg();
  document.querySelectorAll('[data-kg]').forEach(i=>{if(i.value==='')delete cfg.gen[i.dataset.kg];else cfg.gen[i.dataset.kg]=+i.value;});
  document.querySelectorAll('[data-ka]').forEach(i=>{if(i.value==='')delete cfg.adj[i.dataset.ka];else cfg.adj[i.dataset.ka]=+i.value;});
  document.querySelectorAll('[data-km]').forEach(i=>{const [emp,id,f]=i.dataset.km.split('|');cfg.man[emp]=cfg.man[emp]||{};cfg.man[emp][id]=cfg.man[emp][id]||{};if(i.value==='')delete cfg.man[emp][id][f];else cfg.man[emp][id][f]=+i.value;});
  const pm=document.getElementById('kpiPlanModo'); if(pm) cfg.planModo=pm.value;
  const mo=document.getElementById('kpiModo'); if(mo){cfg.modo=mo.value;cfg.inc=+document.getElementById('kpiInc').value||0;cfg.base=document.getElementById('kpiBase').value;}
  await saveKpi();
}
async function saveKpi(){
  KPI_CACHE=null;
  if(SRV.on) await uploadKind('kpi',S.kpi,()=>{}); else await DB.set('kpi',S.kpi);
  toast('Objetivos KPI guardados'); render();
}
/* Importa el Excel KPI: toma la columna OBJETIVO como objetivo general */
function parseKpiXlsx(rows){
  let h=-1; for(let r=0;r<10;r++){const L=(rows[r]||[]).map(x=>normX(x));if(L.includes('OBJETIVO')&&L.includes('FAMILIA')){h=r;break;}}
  if(h<0) throw new Error('No encontre la fila de titulos (FAMILIA / OBJETIVO)');
  const H=rows[h].map(x=>normX(x)), cC=H.indexOf('CATEGORIA'), cF=H.indexOf('FAMILIA'), cO=H.indexOf('OBJETIVO');
  const map={}; KPI_DEFS.forEach(d=>{const [a,b]=d.x.split('|');map[norm(a)+'|'+norm(b)]=d.id;});
  const gen={}; let cat='';
  for(let r=h+1;r<rows.length;r++){
    const R=rows[r]||[]; if(R[cC]!=null&&String(R[cC]).trim()) cat=normX(R[cC]);
    if(R[cF]==null||R[cO]==null||R[cO]==='') continue;
    const id=map[cat+'|'+normX(R[cF])]; if(id) gen[id]=+R[cO];
  }
  if(!Object.keys(gen).length) throw new Error('No reconoci ningun indicador del Excel KPI');
  return gen;
}

/* Clientes que no cumplen un indicador de compradores en el mes, con su historia del trimestre */
let KPI_FALT=null;
function openKpiFaltan(id,fil){
  const d=KPI_DEFS.find(x=>x.id===id), D=kpiData(), so=S.so, ms=so.months, L=ms.length-1;
  const e=S.kpiEmp===''||S.kpiEmp==null?-1:+S.kpiEmp, vk=e>=0&&S.kpiVend&&S.so.vends[S.kpiVend]&&S.so.vends[S.kpiVend].e===e?S.kpiVend:'';
  let base=null; if(d.t==='plan'){base=new Set();(planData()||[]).forEach(p=>{if(p.ck&&p.acepta)base.add(p.ck);});}
  const all=[]; D.cli.forEach((x,ck)=>{if((e<0||x.e===e)&&(!vk||x.vk===vk)&&(!base||base.has(ck)))all.push({ck,x});});
  const ok=all.filter(o=>o.x.v[L][id]).length;
  let cl=all.filter(o=>!o.x.v[L][id]).map(o=>{const h=o.x.v.map(v=>v[id]?1:0);const antes=h.slice(0,L).some(Boolean);
    const hl=o.x.v.map(v=>Object.keys(v).filter(k=>k.indexOf('vol_')===0).reduce((s2,k)=>s2+(v[k]||0),0));
    return {ck:o.ck,c:so.clis[o.ck],v:so.vends[o.x.vk]||{name:''},h,antes,ult:h[L-1]?1:0,hl};});
  fil=fil||''; if(fil==='antes') cl=cl.filter(r=>r.antes); else if(fil==='nunca') cl=cl.filter(r=>!r.antes);
  cl.sort((a,b)=>b.ult-a.ult||(b.antes-a.antes)||(b.hl[L]-a.hl[L]));
  KPI_FALT={d,cl,scope:vk?so.vends[vk].name:e>=0?short(so.emps[e]):'Total'};
  const nAntes=all.filter(o=>!o.x.v[L][id]&&o.x.v.slice(0,L).some(v=>v[id])).length, nFal=all.length-ok;
  const opt=(v,t)=>'<option value="'+v+'"'+(fil===v?' selected':'')+'>'+t+'</option>';
  const cols=[{k:'n',l:'Cliente',f:r=>esc(r.c?r.c.name:r.ck)+' <span class="mut">'+esc(r.c?r.c.cod:'')+'</span>',sv:r=>r.c?r.c.name:''},{k:'v',l:'Vendedor',f:r=>esc(r.v.name),sv:r=>r.v.name},{k:'loc',l:'Localidad',f:r=>esc(r.c?r.c.loc:''),sv:r=>r.c?r.c.loc:''}]
    .concat(ms.map((m,i)=>({k:'m'+i,l:mLabel(m),f:r=>r.h[i]?'<span class="tag ok">Si</span>':'<span class="tag '+(i===L?'bad':'info')+'">No</span>',sv:r=>r.h[i]})),
    [{k:'hl',l:'HL '+mLabel(ms[L]),n:1,f:r=>fHL(r.hl[L]),sv:r=>r.hl[L]},{k:'p',l:'Prioridad',f:r=>r.ult?'<span class="tag warn">Recuperar: cumplio en '+mLabel(ms[L-1])+'</span>':r.antes?'<span class="tag info">Cumplio en el trimestre</span>':'<span class="mut">Nunca en el trimestre</span>',sv:r=>r.ult*2+(r.antes?1:0)}]);
  document.getElementById('modalBody').innerHTML='<h3 style="margin:0 0 4px;color:var(--pri)">Faltan en '+esc(d.l)+' &middot; '+esc(KPI_FALT.scope)+'</h3>'+
    '<div class="mut" style="margin-bottom:10px;font-size:12px">'+mLabel(ms[L])+': cumplen <b>'+fInt(ok)+'</b> de '+fInt(all.length)+(d.t==='plan'?' clientes del plan que aceptan':' clientes de la cartera del trimestre')+' &middot; faltan <b>'+fInt(nFal)+'</b>, de los cuales <b>'+fInt(nAntes)+'</b> cumplieron antes en el trimestre. '+(d.t==='plan'?'':'Cuenta desde un six pack en cerveza y aguas.')+'</div>'+
    '<div class="filters" style="border:0;box-shadow:none;padding:0"><label>Mostrar<select onchange="openKpiFaltan(\''+id+'\',this.value)">'+opt('','Todos los que faltan ('+nFal+')')+opt('antes','Cumplieron antes en el trimestre ('+nAntes+')')+opt('nunca','Nunca en el trimestre ('+(nFal-nAntes)+')')+'</select></label><button class="btn" onclick="exportKpiFaltan()">Descargar CSV</button></div>'+
    table('kpifal',cols,cl,{click:r=>{if(S.so.clis[r.ck])openClient(r.ck);}});
  document.getElementById('modal').classList.add('on');
}
function exportKpiFaltan(){
  const {d,cl,scope}=KPI_FALT, ms=S.so.months, L=ms.length-1;
  const head=['Distribuidor','Vendedor','Cod','Cliente','Localidad','Ramo'].concat(ms.map(m=>d.l+' '+mLabel(m)),['HL '+mLabel(ms[L]),'Prioridad']);
  const lines=[head.join(';')].concat(cl.map(r=>[S.so.emps[r.c?r.c.e:0],r.v.name,r.c?r.c.cod:'',r.c?r.c.name:'',r.c?r.c.loc:'',r.c?r.c.ramo:''].concat(r.h.map(x=>x?'SI':'NO'),[String(Math.round(r.hl[L]*100)/100).replace('.',','),r.ult?'Recuperar':r.antes?'Cumplio en el trimestre':'Nunca']).map(x=>'"'+String(x).replace(/"/g,'""')+'"').join(';')));
  downloadCSV(lines,'faltan_'+d.l.replace(/[^\w]+/g,'_')+'_'+scope.replace(/[^\w]+/g,'_')+'.csv');
}

/* ---------------- Grafico de marcas (pequenos multiplos: un panel por marca) ----------------
   Color por familia (fijo, con leyenda); el nombre de la marca va arriba de cada panel. Tono por mes: mas claro = mas viejo. */
const FAM_COLORS={'CERVEZA':'#257de0','AGUA SABORIZADA':'#00b894','AGUA MINERAL':'#6a4ce2','VINOS':'#ec4647','SIDRA':'#f2a600','SUP HIDROELEC':'#f47230','JUGOS':'#008a17','SABORES':'#ee7fac'};
const famColor=f=>FAM_COLORS[f]||'#8a94a6';
function hexA(h,a){const n=parseInt(h.slice(1),16);return 'rgba('+(n>>16)+','+((n>>8)&255)+','+(n&255)+','+a+')';}
function marcasChartHTML(data,cart){
  const so=S.so, ms=so.months, L=ms.length-1, P=proyFactor(), isHL=S.mcMed!=='ccc';
  const val=(r,i)=>isHL?r.a.hl[i]:r.a.buy[i].size;
  const sorted=data.slice().sort((a,b)=>b.a.hl[L]-a.a.hl[L]);
  const list=S.mcAll?sorted:sorted.slice(0,12);
  const fams=[...new Set(list.map(r=>r.f))];
  const panel=r=>{
    const vals=ms.map((m,i)=>val(r,i)), proy=isHL&&P>1?vals[L]*P:null, mx=Math.max(...vals,proy||0)||1, col=famColor(r.f);
    const alphas=ms.map((m,i)=>i===L?1:i===L-1?.62:.35);
    const fmt=isHL?fHL:fInt;
    const bars=vals.map((v,i)=>'<div class="mcb" title="'+esc(r.m)+' &middot; '+mLabel(ms[i])+': '+fmt(v)+(isHL?' HL':' clientes')+'"><div class="mcv">'+fmt(v)+'</div><div class="mcr" style="height:'+(v/mx*100)+'%;background:'+hexA(col,alphas[i])+'"></div><div class="mcl">'+MES[+String(ms[i]).slice(4,6)-1]+'</div></div>').join('')+
      (proy!=null?'<div class="mcb" title="'+esc(r.m)+' &middot; proyeccion '+mLabel(ms[L])+': '+fHL(proy)+' HL"><div class="mcv">'+fHL(proy)+'</div><div class="mcr" style="height:'+(proy/mx*100)+'%;background:repeating-linear-gradient(45deg,'+hexA(col,.85)+','+hexA(col,.85)+' 4px,'+hexA(col,.35)+' 4px,'+hexA(col,.35)+' 8px)"></div><div class="mcl">Proy</div></div>':'');
    const cur=isHL?vals[L]*P:vals[L];
    const vv=(a,b,lab)=>'<div><span class="mut">'+lab+'</span> '+fVar(varPct(a,b))+'</div>';
    const vars=L>=2?vv(vals[L-1],vals[L-2],MES[+String(ms[L-1]).slice(4,6)-1]+' vs '+MES[+String(ms[L-2]).slice(4,6)-1])+vv(cur,vals[L-1],MES[+String(ms[L]).slice(4,6)-1]+(isHL&&P>1?' proy':'')+' vs '+MES[+String(ms[L-1]).slice(4,6)-1])+vv(cur,vals[0],'Trimestre'):L===1?vv(cur,vals[0],'vs mes ant.'):'';
    return '<div class="mcp"><div class="mch"><span class="mcdot" style="background:'+col+'"></span>'+esc(r.m)+'</div><div class="mcbars">'+bars+'</div><div class="mcvars">'+vars+'</div></div>';
  };
  const seg=(v,t)=>'<button class="'+((S.mcMed||'hl')===v?'on':'')+'" onclick="S.mcMed=\''+v+'\';render()">'+t+'</button>';
  return '<div class="card"><div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:8px"><h3 style="margin:0">Venta por marca <small>'+(S.mcAll?'todas las marcas':'las 12 de mas volumen')+' &middot; '+esc(scopeLabel())+'</small></h3>'+
    '<div style="display:flex;gap:8px;align-items:center"><span class="seg">'+seg('hl','HL')+seg('ccc','CCC')+'</span><button class="btn sec" onclick="S.mcAll=!S.mcAll;render()">'+(S.mcAll?'Ver solo 12':'Ver todas ('+data.length+')')+'</button></div></div>'+
    '<div class="legend">'+fams.map(f=>'<span><span class="mcdot" style="background:'+famColor(f)+'"></span>'+esc(f)+'</span>').join('')+'<span class="mut">Barras: '+ms.map(mLabel).join(', ')+(isHL&&P>1?' y proyeccion (rayada)':'')+' &middot; '+(isHL?'HL':'CCC = clientes con compra')+'</span></div>'+
    '<div class="mcgrid">'+list.map(panel).join('')+'</div></div>';
}

/* ---------------- Conexion con el Apps Script (modo servidor) ----------------
   Si API_URL esta vacia el tablero funciona en modo local (los datos quedan en este navegador).
   Con API_URL: login, los datos y las acciones viven en el Google Sheet / Drive y cada distribuidor ve solo lo suyo. */
const API_URL='https://script.google.com/macros/s/AKfycbxpjs5WDnQ1PCT8FyWrmZmj2g2O8vzS_gh9ZBEXeOCzhdeapopdyMhxZKXj5jD3Q2cvKQ/exec';
const SRV={on:false,url:'',tok:'',rol:'ADMIN',emp:'',user:'',meta:{}};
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
    if(!SRV.on){lsSet('av_acciones',JSON.stringify(ACC));return;}
    await post({action:'saveAccion',t:SRV.tok,accion:a}); await refreshAcc(a.id);
  },
  async delAcc(id){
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
async function loadServerData(){
  document.getElementById('main').innerHTML='<div class="card empty">Cargando datos...</div>';
  const r=await jsonp({action:'data',t:SRV.tok});
  if(!r.ok){lsSet('av_tok','');SRV.tok='';S.tab='login';document.getElementById('main').innerHTML=viewLogin(r.error==='sesion'?'Tu sesion vencio, volve a ingresar.':r.error);bindLogin();renderNav();return;}
  SRV.rol=r.rol; SRV.emp=r.emp||''; SRV.user=r.user; SRV.meta=r.meta||{};
  const B=await fetchParts(r.parts||{});
  S.so=B.so?unpackSO(JSON.parse(await unGzB64(B.so))):null;
  S.si=B.si?JSON.parse(await unGzB64(B.si)):null;
  S.plan=B.plan?JSON.parse(await unGzB64(B.plan)):null;
  S.obj=B.obj?JSON.parse(await unGzB64(B.obj)):null;
  S.kpi=B.kpi?JSON.parse(await unGzB64(B.kpi)):null;
  ACC=r.acciones||[];
  if(SRV.meta.datosAl) document.getElementById('datosAl').value=SRV.meta.datosAl;
  S.tab=S.so?'resumen':(SRV.rol==='ADMIN'?'cargar':'resumen');
  updHeader(); render();
}
/* Baja los datos en partes, de a 4 en paralelo, con un reintento por parte */
async function fetchParts(parts){
  const jobs=[]; Object.entries(parts).forEach(([k,n])=>{for(let i=0;i<n;i++)jobs.push({k,i});});
  const got={}, total=jobs.length; let done=0;
  const msg=()=>{const el=document.getElementById('main');if(el)el.innerHTML='<div class="card empty">Cargando datos... '+done+' de '+total+'</div>';};
  msg();
  async function one(j){
    for(let t=0;t<3;t++){try{const r=await jsonp({action:'part',t:SRV.tok,k:j.k,i:j.i},60000);if(r.ok){(got[j.k]=got[j.k]||[])[j.i]=r.d;done++;msg();return;}if(t===2)throw new Error(r.error);}catch(e){if(t===2)throw e;}await new Promise(r=>setTimeout(r,800));}
  }
  let p=0; const worker=async()=>{while(p<jobs.length){const j=jobs[p++];await one(j);}};
  await Promise.all([worker(),worker(),worker(),worker()]);
  const out={}; Object.keys(got).forEach(k=>out[k]=got[k].join('')); return out;
}
function logout(){lsSet('av_tok','');SRV.tok='';S.so=null;S.si=null;ACC=[];S.tab='login';updHeader();render();}

/* Subida del dia (admin): parsea en el navegador, comprime y manda al Apps Script */
async function uploadKind(kind,obj,log){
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
  for(let i=0;i<45;i++){
    await new Promise(r=>setTimeout(r,2000));
    try{const s=await jsonp({action:'status',t:SRV.tok});if(s.ok&&s.meta.ultimoEnvio!==before){SRV.meta=s.meta;st.innerHTML='<span class="up">'+esc(s.meta.ultimoEnvioDetalle||'Enviado')+'</span>';return;}}catch(e){}
  }
  st.innerHTML='<span class="dn">No pude confirmar el envio. Revisa la pestana ENVIOS del Sheet.</span>';
}

function viewCargar(){
  const m=S.meta;
  const line=(k,t)=>'<div><b>'+t+':</b> '+(m[k]?esc(m[k].name)+' <span class="mut">('+esc(m[k].when)+')</span>':'<span class="mut">sin cargar</span>')+'</div>';
  return '<div class="card"><h3>Cargar archivos del dia</h3>'+
    '<div class="drop" id="drop" onclick="document.getElementById(\'fi\').click()"><b>Arrastra aca los Excel</b> (sell in, sell out) o hace clic para elegirlos.<br><span class="mut">Podes subir varios juntos: el tablero reconoce cada archivo por su contenido.</span></div>'+
    '<input type="file" id="fi" accept=".xlsx" multiple style="display:none">'+
    '<div class="status" id="status"></div></div>'+
    '<div class="card"><h3>Datos cargados</h3>'+line('so','Sell out')+line('si','Sell in')+'<div><b>Stock:</b> <span class="mut">proximamente</span></div></div>';
}

/* ---------------- Carga ---------------- */
async function loadFiles(files){
  const st=document.getElementById('status'), log=t=>{if(st)st.innerHTML+=t+'<br>';};
  for(const f of files){
    try{
      log('Leyendo <b>'+esc(f.name)+'</b>...');
      const rows=await readXlsx(await f.arrayBuffer());
      const t=detectType(rows);
      const when=new Date().toLocaleString('es-AR');
      if(t==='so'){S.so=parseSellOut(rows);S.meta.so={name:f.name,when};await DB.set('so',S.so);log('Sell out OK: '+fInt(S.so.rows.length)+' filas, '+S.so.emps.length+' distribuidores, meses '+S.so.months.map(mLabel).join(', '));}
      else if(t==='si'){S.si=parseSellIn(rows);S.meta.si={name:f.name,when};await DB.set('si',S.si);log('Sell in OK: '+S.si.depots.length+' depositos, '+S.si.brands.length+' marcas, meses '+S.si.months.map(mLabel).join(', '));}
      else log('<span class="dn">No reconoci el formato de '+esc(f.name)+'</span>');
    }catch(e){console.error(e);log('<span class="dn">Error en '+esc(f.name)+': '+esc(e.message)+'</span>');}
  }
  await DB.set('meta',S.meta); S.f={emp:'',vend:'',fam:'',marca:''}; updHeader();
  setTimeout(()=>{if(S.tab==='cargar')render();const s2=document.getElementById('status');if(s2&&st)s2.innerHTML=st.innerHTML;},50);
}
function bindDrop(){
  const d=document.getElementById('drop'), fi=document.getElementById('fi'); if(!d) return;
  fi.onchange=()=>loadFiles([...fi.files]);
  d.ondragover=e=>{e.preventDefault();d.classList.add('over');};
  d.ondragleave=()=>d.classList.remove('over');
  d.ondrop=e=>{e.preventDefault();d.classList.remove('over');loadFiles([...e.dataTransfer.files]);};
}

/* ---------------- Render ---------------- */
function go(t){S.tab=t;render();window.scrollTo(0,0);}
function updHeader(){
  const p=[]; if(S.so)p.push('Sell out '+S.so.months.map(mLabel).join('-')); if(S.si)p.push('Sell in '+S.si.months.map(mLabel).join('-'));
  document.getElementById('hdrInfo').textContent=p.length?p.join(' | '):'Sin datos cargados';
}
function render(){
  document.getElementById('nav').innerHTML=TABS.map(([k,t])=>'<button class="'+(S.tab===k?'on':'')+'" onclick="go(\''+k+'\')">'+t+'</button>').join('');
  const V={resumen:viewResumen,vendedores:viewVendedores,clientes:viewClientes,marcas:viewMarcas,acciones:viewAcciones,sellin:viewSellIn,cargar:viewCargar}[S.tab];
  const ae=document.activeElement, focusQ=ae&&ae.id==='cliQ', pos=focusQ?ae.selectionStart:0;
  document.getElementById('main').innerHTML=V();
  bindDrop();
  const q=document.getElementById('cliQ');
  if(q){q.oninput=()=>{S.cliQ=q.value;clearTimeout(q._t);q._t=setTimeout(render,250);}; if(focusQ){q.focus();q.setSelectionRange(pos,pos);}}
}
document.addEventListener('keydown',e=>{if(e.key==='Escape')closeModal();});
document.getElementById('modal').addEventListener('click',e=>{if(e.target.id==='modal')closeModal();});

(async function init(){
  const di=document.getElementById('datosAl');
  const y=new Date(Date.now()-864e5); const def=y.getFullYear()+'-'+String(y.getMonth()+1).padStart(2,'0')+'-'+String(y.getDate()).padStart(2,'0');
  di.value=def;
  di.onchange=()=>render();
  S.so=await DB.get('so'); S.si=await DB.get('si'); S.meta=(await DB.get('meta'))||{};
  if(!S.so&&!S.si) S.tab='cargar';
  updHeader(); render();
})();
