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
