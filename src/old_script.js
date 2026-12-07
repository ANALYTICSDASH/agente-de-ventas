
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
const norm=s=>fixEnc(String(s||'')).normalize('NFD').replace(/[̀-ͯ]/g,'').toUpperCase().replace(/[^A-Z0-9]+/g,' ').trim();
const BRAND_ALIAS={'AMSTEL LAGER':'AMSTEL','GROLSCH OTROS':'GROLSCH'};
const brandKey=s=>{const k=norm(s);return BRAND_ALIAS[k]||k;};
const empTokens=s=>norm(s).split(' ').filter(t=>t&&!['SA','S','A','SRL','SAS','Y','CIA','HNOS','HERMANOS'].includes(t));
function sameEmp(a,b){const A=empTokens(a),B=empTokens(b);if(!A.length||!B.length)return false;const [s,l]=A.length<=B.length?[A,B]:[B,A];return s.every(t=>l.includes(t));}
const esc=s=>String(s==null?'':s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const NF1=new Intl.NumberFormat('es-AR',{minimumFractionDigits:1,maximumFractionDigits:1});
const NF0=new Intl.NumberFormat('es-AR',{maximumFractionDigits:0});
const fHL=x=>x==null||isNaN(x)?'-':NF1.format(x);
const fInt=x=>x==null||isNaN(x)?'-':NF0.format(x);
const fMoney=x=>{if(x==null||isNaN(x))return '-';const a=Math.abs(x);return '$ '+(a>=1e6?NF1.format(x/1e6)+' M':a>=1e3?NF0.format(x/1e3)+' K':NF0.format(x));};
const fPct=x=>x==null||!isFinite(x)?'-':NF1.format(x*100)+'%';
const varPct=(a,b)=>b?(a/b-1):null;
function fVar(v){if(v==null||!isFinite(v))return '<span class="mut">-</span>';const c=v>=0?'up':'dn';return '<span class="'+c+'">'+(v>=0?'+':'')+NF1.format(v*100)+'%</span>';}
const MES=['Ene','Feb','Mar','Abr','May','Jun','Jul','Ago','Sep','Oct','Nov','Dic'];
const mLabel=ym=>MES[+String(ym).slice(4,6)-1]+' '+String(ym).slice(2,4);
const isYM=v=>/^20\d{2}(0[1-9]|1[0-2])$/.test(String(v==null?'':v).trim());

/* ---------------- Parseo de archivos ---------------- */
function detectType(rows){
  for(let r=0;r<Math.min(rows.length,15);r++){
    const line=rows[r].map(x=>norm(x)).join('|');
    if(line.includes('COD CLI')&&line.includes('VENDEDOR')) return 'so';
    if(norm(rows[r][0])==='DISTRIBUIDOR') return 'si';
    if(norm(rows[r][0])==='ESTIMADO DE CIERRE') return 'obj';
    if(norm(rows[r][0])==='KPI'||(rows[r].some(x=>norm(x)==='KPI')&&rows[r].filter(x=>x!=null&&String(x).trim()!=='').length<=2)) return 'kpi';
    if(line.includes('FAMILIA')&&line.includes('PTO MEDIO')) return 'kpi';
    if(line.includes('STOCK')) return 'stock';
  }
  return null;
}
function parseSellOut(rows){
  let h=-1;
  for(let r=0;r<15;r++){const line=rows[r].map(x=>norm(x));if(line.includes('COD CLI')){h=r;break;}}
  if(h<0) throw new Error('No encontre la fila de titulos del sell out (COD CLI)');
  const H=rows[h].map(x=>norm(x)), M=h>0?rows[h-1]:[];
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
  let h=-1; for(let r=0;r<15;r++){if(norm(rows[r][0])==='DISTRIBUIDOR'){h=r;break;}}
  if(h<0) throw new Error('No encontre la fila DISTRIBUIDOR en el sell in');
  const B=rows[h], M=rows[h-1]||[], T=rows[h-2]||[];
  const months=[], brands=[], cols=[]; let cm=null, ct=null;
  for(let j=1;j<B.length;j++){
    if(isYM(M[j])) cm=String(M[j]).trim();
    if(T[j]!=null&&String(T[j]).trim()) ct=norm(T[j]);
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
const S={so:null,si:null,meta:{},f:{emp:'',vend:'',fam:'',marca:''},tab:'resumen',cliQ:'',cliEst:'',siEmp:'',siMetric:'hl',siView:'chips',accVer:'vig',kpiEmp:'',kpiVend:'',kpiEdit:false,kpiProy:false,objEmp:'',objItem:'__cz',objEdit:false,peMes:-1,peFil:'',svsBrand:'',svsX:20,sort:{}};
const TABS=[['resumen','Resumen'],['vendedores','Vendedores'],['clientes','Clientes'],['marcas','Marcas'],['acciones','Acciones vigentes'],['sellin','Sell in'],['cargar','Cargar datos']];
const BEER='CERVEZA', WATERS=['AGUA MINERAL','AGUA SABORIZADA'];

/* ---------------- Proyeccion por dias habiles (lun a sab) ---------------- */
function habiles(y,m,hasta){let n=0;const last=new Date(y,m,0).getDate();for(let d=1;d<=Math.min(last,hasta);d++){if(new Date(y,m-1,d).getDay()!==0)n++;}return n;}
function proyFactor(){
  if(!S.so) return 1; const ym=S.so.months[S.so.months.length-1];
  const v=document.getElementById('datosAl').value; if(!v) return 1;
  const [y,m,d]=v.split('-').map(Number);
  if(String(y)+String(m).padStart(2,'0')!==ym) return 1;
  const tot=habiles(y,m,31), el=habiles(y,m,d);
  return el>0&&el<tot?tot/el:1;
}

/* ---------------- Motor de agregacion ---------------- */
function filt(opt){
  opt=opt||{}; const f=S.f, so=S.so; if(!so) return [];
  const e=f.emp===''?-1:+f.emp;
  return so.rows.filter(r=>(e<0||r.e===e)&&(!f.vend||r.vk===f.vend)&&(opt.noFam||!f.fam||r.f===f.fam)&&(opt.noMarca||!f.marca||r.m===f.marca));
}
function agg(rows,convRows){
  const nm=S.so.months.length, A={hl:new Array(nm).fill(0),imp:new Array(nm).fill(0),bon:new Array(nm).fill(0),buy:[],cart:new Set(),conv:new Array(nm).fill(null),beer:new Array(nm).fill(0)};
  for(let k=0;k<nm;k++) A.buy.push(new Set());
  for(const r of rows){A.cart.add(r.ck);for(let k=0;k<nm;k++){if(!r.h[k])continue;A.hl[k]+=r.q[k];A.imp[k]+=r.i[k];A.bon[k]+=r.b[k];A.buy[k].add(r.ck);}}
  const cr=convRows||rows;
  for(let k=0;k<nm;k++){
    const be=new Set(), wa=new Set();
    for(const r of cr){if(!r.h[k])continue;if(r.f===BEER)be.add(r.ck);else if(WATERS.includes(r.f))wa.add(r.ck);}
    let both=0; be.forEach(c=>{if(wa.has(c))both++;});
    A.conv[k]=be.size?both/be.size:null; A.beer[k]=be.size;
  }
  const L=nm-1;
  A.sinCompra=L>0?[...A.buy[L-1]].filter(c=>!A.buy[L].has(c)).length:0;
  return A;
}
function groupBy(rows,key){const g=new Map();for(const r of rows){const k=r[key];let a=g.get(k);if(!a){a=[];g.set(k,a);}a.push(r);}return g;}
function clientStats(rows){
  const nm=S.so.months.length, L=nm-1, by=groupBy(rows,'ck'), out=[];
  for(const [ck,rs] of by){
    const hl=new Array(nm).fill(0), has=new Array(nm).fill(false), beer=new Array(nm).fill(false), water=new Array(nm).fill(false);
    let vk=rs[0].vk, imp=0;
    for(const r of rs){for(let k=0;k<nm;k++){if(!r.h[k])continue;hl[k]+=r.q[k];has[k]=true;if(k===L)imp+=r.i[k];if(r.f===BEER)beer[k]=true;if(WATERS.includes(r.f))water[k]=true;}}
    const c=S.so.clis[ck];
    let est;
    if(has[L]) est=(L>0&&!has.slice(0,L).some(Boolean))?'nuevo':'activo';
    else if(L>0&&has[L-1]) est='sin1'; else est='sin2';
    out.push({ck,c,vk,v:S.so.vends[vk],hl,has,beer,water,est,imp,tot:hl.reduce((a,b)=>a+b,0)});
  }
  return out;
}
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
  const rec=clientStats(rows).filter(c=>c.est==='sin1').sort((a,b)=>b.hl[L-1]-a.hl[L-1]);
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
  let cs=clientStats(filt());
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
  return filtersHTML()+'<div class="card"><h3>Marcas <small>'+esc(scopeLabel())+' &middot; cobertura sobre '+fInt(cart)+' clientes de la cartera &middot; "Sin compra" = compraron la marca en '+mLabel(ms[L-1]||'')+' y no en '+mLabel(ms[L])+' &middot; clic para ver esos clientes</small></h3>'+table('marca',cols,data,{sort:{k:'h'+L,d:-1},click:r=>{S.f.marca=r.m;S.f.fam='';S.cliEst='sin1';go('clientes');}})+'</div>';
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

/* ---------------- Acciones vigentes ---------------- */
let ACC=[]; try{ACC=JSON.parse(lsGet('av_acciones','[]'))||[];}catch(e){ACC=[];}
function saveAcc(){lsSet('av_acciones',JSON.stringify(ACC));}
const todayStr=()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');};
const fDate=s=>s?s.split('-').reverse().join('/'):'';
function accVigente(a){const t=todayStr();return (!a.desde||a.desde<=t)&&(!a.hasta||a.hasta>=t);}
function accRows(a){
  const so=S.so, f=S.f, e=f.emp===''?-1:+f.emp;
  return so.rows.filter(r=>(e<0||r.e===e)&&(!f.vend||r.vk===f.vend)&&(!a.emp||sameEmp(a.emp,so.emps[r.e])));
}
function accStats(a,scope){
  const nm=S.so.months.length, set=new Set(a.marcas), mk=()=>Array.from({length:nm},()=>new Set());
  const per={}; a.marcas.forEach(m=>per[m]={hl:new Array(nm).fill(0),c:mk()});
  const tot={hl:new Array(nm).fill(0),c:mk()}, cliB=Array.from({length:nm},()=>new Map()), cliH=Array.from({length:nm},()=>new Map()), cart=new Set();
  for(const r of scope){
    cart.add(r.ck); if(!set.has(r.m)) continue; const p=per[r.m];
    for(let k=0;k<nm;k++){
      if(!r.h[k]) continue;
      p.hl[k]+=r.q[k]; p.c[k].add(r.ck); tot.hl[k]+=r.q[k]; tot.c[k].add(r.ck);
      let s=cliB[k].get(r.ck); if(!s){s=new Set();cliB[k].set(r.ck,s);} s.add(r.m);
      let hm=cliH[k].get(r.ck); if(!hm){hm={};cliH[k].set(r.ck,hm);} hm[r.m]=(hm[r.m]||0)+r.q[k];
    }
  }
  const combo=cliB.map(m=>{let n=0;m.forEach(s=>{if(s.size===set.size)n++;});return n;});
  return {per,tot,combo,cart,cliB,cliH};
}
function progBar(t,real,obj){
  const p=obj?real/obj:0, c=p>=1?'var(--ok)':p>=.8?'var(--warn)':'var(--bad)';
  return '<div class="kpi"><div class="t">'+t+'</div><div class="v">'+fPct(p)+'</div><div style="background:#eef2f8;border-radius:6px;height:8px;overflow:hidden;margin:4px 0"><div style="width:'+Math.min(100,p*100)+'%;height:100%;background:'+c+'"></div></div><div class="s">'+(t.includes('HL')?fHL(real)+' de '+fHL(obj):fInt(real)+' de '+fInt(obj))+'</div></div>';
}
function accCard(a){
  const so=S.so, ms=so.months, L=ms.length-1, P=proyFactor();
  const scope=accRows(a), st=accStats(a,scope), cart=st.cart.size, multi=a.marcas.length>1;
  const rows=a.marcas.map(m=>({lab:m,hl:st.per[m].hl,c:st.per[m].c.map(s=>s.size)}));
  if(multi){rows.push({lab:'TOTAL ACCION (compra alguna)',hl:st.tot.hl,c:st.tot.c.map(s=>s.size),b:1});rows.push({lab:'COMBINACION (compra todas)',hl:null,c:st.combo,b:1});}
  const cols=[{k:'lab',l:'Marca',f:r=>r.b?'<b>'+esc(r.lab)+'</b>':esc(r.lab)}];
  ms.forEach((m,i)=>cols.push({k:'h'+i,l:'HL '+mLabel(m),n:1,f:r=>r.hl?fHL(r.hl[i]):'<span class="mut">-</span>'}));
  if(P>1) cols.push({k:'pr',l:'HL proy.',n:1,f:r=>r.hl?fHL(r.hl[L]*P):'<span class="mut">-</span>'});
  cols.push({k:'vh',l:'Var HL',n:1,f:r=>r.hl?fVar(varPct(r.hl[L]*P,r.hl[L-1])):'<span class="mut">-</span>'});
  ms.forEach((m,i)=>cols.push({k:'c'+i,l:'CCC '+mLabel(m),n:1,f:r=>fInt(r.c[i])}));
  cols.push({k:'vc',l:'Var CCC',n:1,f:r=>fVar(varPct(r.c[L],r.c[L-1]))});
  cols.push({k:'cob',l:'Cobert.',n:1,f:r=>fPct(cart?r.c[L]/cart:null)});
  const vig=accVigente(a);
  let h='<div class="card"><div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;align-items:start"><div><h3 style="margin-bottom:4px">'+esc(a.nombre)+' <span class="tag '+(vig?'ok':'bad')+'">'+(vig?'Vigente':'Fuera de vigencia')+'</span></h3>'+
    '<div class="mut" style="font-size:12px">'+(a.desde||a.hasta?'Vigencia: '+(fDate(a.desde)||'...')+' al '+(fDate(a.hasta)||'...')+' &middot; ':'')+(a.emp?esc(a.emp):'Todos los distribuidores')+' &middot; cartera '+fInt(cart)+' clientes'+(a.nota?' &middot; '+esc(a.nota):'')+'</div></div>'+
    '<div style="display:flex;gap:6px"><button class="btn sec" onclick="openAccForm(\''+a.id+'\')">Editar</button><button class="btn sec" onclick="dupAcc(\''+a.id+'\')">Duplicar</button><button class="btn sec" onclick="delAcc(\''+a.id+'\')">Eliminar</button></div></div>';
  const objC=a.objSobre==='combo'&&multi?st.combo[L]:st.tot.c[L].size;
  if(a.objHL||a.objCCC) h+='<div class="kpis" style="margin:10px 0">'+(a.objHL?progBar('Objetivo HL '+mLabel(ms[L])+(P>1?' (proy.)':''),st.tot.hl[L]*P,+a.objHL):'')+(a.objCCC?progBar('Objetivo CCC '+(a.objSobre==='combo'&&multi?'combinacion':'')+' '+mLabel(ms[L]),objC,+a.objCCC):'')+'</div>';
  h+='<div style="margin-top:10px">'+table('acc_'+a.id,cols,rows)+'</div>';
  /* por vendedor */
  const vg=groupBy(scope,'vk');
  const vr=[...vg].map(([vk,rs])=>{const s=accStats(a,rs);return {vk,v:so.vends[vk],emp:short(so.emps[so.vends[vk].e]),cart:s.cart.size,hl:s.tot.hl,c:s.tot.c.map(x=>x.size),combo:s.combo};}).filter(r=>r.cart);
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
  vc.push({k:'fa',l:'No compran',n:1,f:r=>'<span class="tag warn">'+fInt(r.cart-r.c[L])+'</span>',sv:r=>r.cart-r.c[L]});
  h+='<details style="margin-top:10px"><summary style="cursor:pointer;font-weight:700;color:var(--pri)">Por vendedor ('+vr.length+') &middot; clic en un vendedor para ver sus clientes</summary><div style="margin-top:8px">'+table('accv_'+a.id,vc,vr,{sort:{k:'h2',d:-1},click:r=>openAccCli(a.id,r.vk)})+'</div></details>';
  h+='<div style="margin-top:8px"><button class="btn sec" onclick="openAccCli(\''+a.id+'\',\'\')">Ver clientes de toda la accion</button></div></div>';
  return h;
}
function viewAcciones(){
  if(!S.so) return needSO();
  const list=ACC.filter(a=>S.accVer==='todas'||accVigente(a));
  const nv=ACC.filter(a=>!accVigente(a)).length;
  let h=filtersHTML(true);
  h+='<div class="filters" style="justify-content:space-between"><button class="btn" onclick="openAccForm()">+ Nueva accion</button>'+
    '<span class="seg"><button class="'+(S.accVer!=='todas'?'on':'')+'" onclick="S.accVer=\'vig\';render()">Vigentes ('+(ACC.length-nv)+')</button><button class="'+(S.accVer==='todas'?'on':'')+'" onclick="S.accVer=\'todas\';render()">Todas ('+ACC.length+')</button></span></div>';
  h+='<div class="mut" style="margin:-4px 0 10px;font-size:12px">'+esc(S.f.emp===''?'Todos los distribuidores':short(S.so.emps[+S.f.emp]))+(S.f.vend?' / '+esc(S.so.vends[S.f.vend].name):'')+' &middot; CCC = clientes con compra de la marca en el mes. Combinacion = clientes que compraron todas las marcas de la accion en el mismo mes.</div>';
  if(!list.length) h+='<div class="card empty">'+(ACC.length?'No hay acciones vigentes. Toca "Todas" para ver las vencidas.':'Todavia no armaste ninguna accion. Toca <b>+ Nueva accion</b>, elegi una o varias marcas y el tablero te sigue el volumen y los CCC.')+'</div>';
  return h+list.map(accCard).join('');
}
function accBrands(){
  const m=new Map(); for(const r of S.so.rows){if(!m.has(r.m))m.set(r.m,r.f);}
  const by={}; m.forEach((f,b)=>{(by[f]=by[f]||[]).push(b);});
  Object.values(by).forEach(a=>a.sort()); return by;
}
function openAccForm(id){
  const a=ACC.find(x=>x.id===id)||{nombre:'',marcas:[],emp:'',desde:todayStr(),hasta:'',objHL:'',objCCC:'',objSobre:'alguna',nota:''};
  const by=accBrands(), sel=new Set(a.marcas);
  const fams=Object.keys(by).sort((x,y)=>(x===BEER?-1:y===BEER?1:x.localeCompare(y)));
  const inp=(id2,l,v,t)=>'<label>'+l+'<input type="'+(t||'text')+'" id="'+id2+'" value="'+esc(v||'')+'"></label>';
  document.getElementById('modalBody').innerHTML='<h3 style="margin:0 0 10px;color:var(--pri)">'+(id?'Editar accion':'Nueva accion')+'</h3>'+
    '<div class="filters" style="border:0;padding:0">'+inp('afN','Nombre de la accion',a.nombre)+
    '<label>Distribuidor<select id="afE"><option value="">Todos</option>'+S.so.emps.map(e=>'<option'+(e===a.emp?' selected':'')+'>'+esc(e)+'</option>').join('')+'</select></label>'+
    inp('afD','Desde',a.desde,'date')+inp('afH','Hasta',a.hasta,'date')+'</div>'+
    '<div class="filters" style="border:0;padding:0">'+inp('afO','Objetivo HL del mes (opcional)',a.objHL,'number')+inp('afC','Objetivo CCC del mes (opcional)',a.objCCC,'number')+
    '<label>Objetivo CCC sobre<select id="afS"><option value="alguna"'+(a.objSobre!=='combo'?' selected':'')+'>Clientes que compran alguna</option><option value="combo"'+(a.objSobre==='combo'?' selected':'')+'>Combinacion (todas)</option></select></label>'+inp('afT','Nota',a.nota)+'</div>'+
    '<div style="display:flex;justify-content:space-between;align-items:end;margin:6px 0"><b style="color:var(--pri)">Marcas a seguir <span id="afCnt" class="mut"></span></b><input type="search" id="afQ" placeholder="Buscar marca"></div>'+
    '<div id="afM" style="max-height:45vh;overflow:auto;border:1px solid var(--line);border-radius:8px;padding:8px">'+fams.map(f=>'<div class="afF" style="margin-bottom:8px"><div class="mut" style="font-size:11px;font-weight:700;margin-bottom:4px">'+esc(f)+'</div><div class="chips">'+by[f].map(b=>'<label class="afB chip '+(sel.has(b)?'ok':'')+'" style="cursor:pointer;background:'+(sel.has(b)?'':'#f1f4f9')+'"><input type="checkbox" value="'+esc(b)+'"'+(sel.has(b)?' checked':'')+' style="margin:0 4px 0 0;vertical-align:middle">'+esc(b)+'</label>').join('')+'</div></div>').join('')+'</div>'+
    '<div style="display:flex;gap:8px;justify-content:flex-end;margin-top:12px"><button class="btn sec" onclick="closeModal()">Cancelar</button><button class="btn" onclick="saveAccForm(\''+(id||'')+'\')">Guardar accion</button></div>';
  const box=document.getElementById('afM'), cnt=()=>{document.getElementById('afCnt').textContent='('+box.querySelectorAll('input:checked').length+' elegidas)';};
  box.onchange=e=>{const l=e.target.closest('.afB');if(l){l.classList.toggle('ok',e.target.checked);l.style.background=e.target.checked?'':'#f1f4f9';}cnt();};
  document.getElementById('afQ').oninput=e=>{const q=norm(e.target.value);box.querySelectorAll('.afB').forEach(l=>l.style.display=!q||norm(l.textContent).includes(q)?'':'none');box.querySelectorAll('.afF').forEach(f=>f.style.display=[...f.querySelectorAll('.afB')].some(l=>l.style.display!=='none')?'':'none');};
  cnt(); document.getElementById('modal').classList.add('on');
}
function saveAccForm(id){
  const g=x=>document.getElementById(x).value.trim();
  const marcas=[...document.querySelectorAll('#afM input:checked')].map(i=>i.value);
  if(!g('afN')){alert('Ponele un nombre a la accion');return;}
  if(!marcas.length){alert('Elegi al menos una marca');return;}
  const a={id:id||('a'+Date.now()),nombre:g('afN'),emp:g('afE'),desde:g('afD'),hasta:g('afH'),objHL:g('afO'),objCCC:g('afC'),objSobre:g('afS'),nota:g('afT'),marcas};
  const i=ACC.findIndex(x=>x.id===id); if(i>=0) ACC[i]=a; else ACC.unshift(a);
  saveAcc(); closeModal(); S.tab='acciones'; render();
}
function delAcc(id){const a=ACC.find(x=>x.id===id);if(a&&confirm('Eliminar la accion "'+a.nombre+'"?')){ACC=ACC.filter(x=>x.id!==id);saveAcc();render();}}
function dupAcc(id){const a=ACC.find(x=>x.id===id);if(!a)return;ACC.unshift({...a,id:'a'+Date.now(),nombre:a.nombre+' (copia)',marcas:a.marcas.slice()});saveAcc();render();}
let ACC_CLI=null;
function openAccCli(id,vk,fil){
  const a=ACC.find(x=>x.id===id); if(!a) return;
  const so=S.so, ms=so.months, L=ms.length-1;
  let scope=accRows(a); if(vk) scope=scope.filter(r=>r.vk===vk);
  const st=accStats(a,scope), n=a.marcas.length, cv=new Map(); scope.forEach(r=>{if(!cv.has(r.ck))cv.set(r.ck,r.vk);});
  let cl=[...st.cart].map(ck=>{const hm=st.cliH[L].get(ck)||{}, hp=st.cliH[L-1]?st.cliH[L-1].get(ck)||{}:{};const k=a.marcas.filter(m=>m in hm).length;
    return {ck,c:so.clis[ck],v:so.vends[cv.get(ck)],hm,hp,k,est:k===n?'todas':k?'algunas':'ninguna'};});
  const cnt={todas:0,algunas:0,ninguna:0}; cl.forEach(c=>cnt[c.est]++);
  fil=fil||''; if(fil==='falta') cl=cl.filter(c=>c.k<n); else if(fil) cl=cl.filter(c=>c.est===fil);
  const sc=c=>a.marcas.reduce((s,m)=>s+(c.hp[m]||0),0);
  cl.sort((x,y)=>x.k-y.k||sc(y)-sc(x));
  ACC_CLI={a,cl};
  const cols=[{k:'n',l:'Cliente',f:r=>esc(r.c.name)+' <span class="mut">'+esc(r.c.cod)+'</span>',sv:r=>r.c.name},{k:'loc',l:'Localidad',f:r=>esc(r.c.loc),sv:r=>r.c.loc}];
  if(!vk) cols.push({k:'v',l:'Vendedor',f:r=>esc(r.v.name),sv:r=>r.v.name});
  a.marcas.forEach((m,i)=>cols.push({k:'m'+i,l:esc(m),n:1,f:r=>m in r.hm?'<span class="tag ok">'+fHL(r.hm[m])+'</span>':(m in r.hp?'<span class="tag warn">No ('+fHL(r.hp[m])+' en '+mLabel(ms[L-1])+')</span>':'<span class="tag bad">No</span>'),sv:r=>r.hm[m]||0}));
  const opt=(v,t)=>'<option value="'+v+'"'+(fil===v?' selected':'')+'>'+t+'</option>';
  document.getElementById('modalBody').innerHTML='<h3 style="margin:0 0 4px;color:var(--pri)">'+esc(a.nombre)+(vk?' &middot; '+esc(so.vends[vk].name):'')+'</h3>'+
    '<div class="mut" style="margin-bottom:10px;font-size:12px">Compra de cada marca en '+mLabel(ms[L])+'. En amarillo, los que la compraron en '+mLabel(ms[L-1]||'')+' y este mes todavia no.</div>'+
    '<div class="filters" style="border:0;padding:0"><label>Mostrar<select onchange="openAccCli(\''+id+'\',\''+(vk||'')+'\',this.value)">'+opt('','Todos ('+st.cart.size+')')+(n>1?opt('falta','Les falta alguna marca ('+(cnt.algunas+cnt.ninguna)+')')+opt('algunas','Compran algunas ('+cnt.algunas+')'):'')+opt('ninguna','No compran ninguna ('+cnt.ninguna+')')+opt('todas',(n>1?'Compran todas':'Compran')+' ('+cnt.todas+')')+'</select></label><button class="btn" onclick="exportAccCli()">Descargar CSV</button></div>'+
    table('acccli',cols,cl,{limit:LIMITS.acccli||300,click:r=>openClient(r.ck)});
  document.getElementById('modal').classList.add('on');
}
function exportAccCli(){
  const {a,cl}=ACC_CLI, L=S.so.months.length-1;
  const head=['Distribuidor','Cod','Cliente','Localidad','Vendedor'].concat(a.marcas.map(m=>m+' HL '+mLabel(S.so.months[L])));
  const lines=[head.join(';')].concat(cl.map(r=>[S.so.emps[r.c.e],r.c.cod,r.c.name,r.c.loc,r.v.name].concat(a.marcas.map(m=>m in r.hm?String(Math.round(r.hm[m]*100)/100).replace('.',','):'NO')).map(x=>'"'+String(x).replace(/"/g,'""')+'"').join(';')));
  const el=document.createElement('a'); el.href=URL.createObjectURL(new Blob(['﻿'+lines.join('\r\n')],{type:'text/csv'})); el.download='accion_'+a.nombre.replace(/[^\w]+/g,'_')+'.csv'; el.click();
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
