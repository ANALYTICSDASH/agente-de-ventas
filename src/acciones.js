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
