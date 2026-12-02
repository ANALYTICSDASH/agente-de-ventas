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
