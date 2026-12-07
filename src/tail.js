function viewCargar(){
  const m=S.meta;
  const line=(k,t)=>'<div><b>'+t+':</b> '+(m[k]?esc(m[k].name)+' <span class="mut">('+esc(m[k].when)+')</span>':'<span class="mut">sin cargar</span>')+'</div>';
  return '<div class="card"><h3>Cargar archivos del dia</h3>'+
    '<div class="mut" style="margin-bottom:8px">Antes de subir, revisa la fecha de <b>Datos al</b> (arriba a la derecha): se usa para la proyeccion del mes'+(SRV.on?' y para el mail del martes':'')+'.</div>'+
    '<div class="drop" id="drop" onclick="document.getElementById(\'fi\').click()"><b>Arrastra aca los Excel</b> (sell in, sell out, Plan Espacios, objetivos, KPI) o hace clic para elegirlos.<br><span class="mut">Podes subir varios juntos: el tablero reconoce cada archivo por su contenido.'+(SRV.on?' Se guardan en el Google Sheet.':' Quedan guardados en este navegador.')+'</span></div>'+
    '<input type="file" id="fi" accept=".xlsx" multiple style="display:none">'+
    '<div class="status" id="status"></div></div>'+
    '<div class="card"><h3>Datos cargados</h3>'+(SRV.on?'<div><b>Sell out:</b> '+esc(SRV.meta.carga_so||'sin cargar')+'</div><div><b>Sell in:</b> '+esc(SRV.meta.carga_si||'sin cargar')+'</div>':line('so','Sell out')+line('si','Sell in'))+(SRV.on?'<div><b>Plan Espacios:</b> '+esc(SRV.meta.carga_plan||'sin cargar')+'</div>':line('plan','Plan Espacios'))+'<div><b>Stock:</b> <span class="mut">proximamente</span></div></div>'+
    cierreCardHTML()+mailCardHTML();
}

/* ---------------- Carga ---------------- */
async function loadFiles(files){
  const st=document.getElementById('status'), log=t=>{const s2=document.getElementById('status');if(s2)s2.innerHTML+=t+'<br>';};
  for(const f of files){
    try{
      log('Leyendo <b>'+esc(f.name)+'</b>...');
      const buf=await f.arrayBuffer();
      let rows=await readXlsx(buf,'Monitor');
      let t=null;
      if(rows.sheetName==='Monitor'){t='plan';} else {t=detectType(rows);}
      const when=new Date().toLocaleString('es-AR');
      if(t==='so'){const so=parseSellOut(rows);prepRows(so);S.so=so;S.meta.so={name:f.name,when};log('Sell out OK: '+fInt(so.rows.length)+' filas, '+so.emps.length+' distribuidores, meses '+so.months.map(mLabel).join(', '));if(SRV.on)await uploadKind('so',so,log);else await DB.set('so',so);}
      else if(t==='si'){const si=parseSellIn(rows);S.si=si;S.meta.si={name:f.name,when};log('Sell in OK: '+si.depots.length+' depositos, '+si.brands.length+' marcas, meses '+si.months.map(mLabel).join(', '));if(SRV.on)await uploadKind('si',si,log);else await DB.set('si',si);}
      else if(t==='kpi'){if(!S.so)throw new Error('Carga primero el sell out: el KPI se guarda para su ultimo mes');const g=parseKpiXlsx(rows);const cfg=kpiCfg();Object.assign(cfg.gen,g.gen);await saveKpi();S.meta.kpi={name:f.name,when};log('KPI OK ('+mLabel(kpiMes())+', esquema '+kpiEsquema(kpiMes()).nombre+'): '+g.rec+' indicadores reconocidos, '+Object.keys(g.gen).length+' con objetivo cargado'+(Object.keys(g.gen).length?'':' (se usa el promedio del trimestre)')+(g.falt.length?'. <span class="dn">No encontre en el Excel: '+esc(g.falt.join(', '))+'</span>':''));}
      else if(t==='obj'){const o=parseObj(rows,f.name);if(!S.si)log('<span class="dn">Ojo: carga tambien el sell in, los objetivos se guardan para su ultimo mes</span>');await setObjMes(o);S.meta.obj={name:f.name,when};log('Objetivos OK ('+mLabel(objMesActual()||'')+'): '+Object.keys(o.vals).length+' marcas'+(o.meta?', meta '+fHL(o.meta):'')+(o.notas.length?'. Numeros con punto: '+o.notas.join('; '):''));}
      else if(t==='plan'){const pl=parsePlan(rows,f.name);S.plan=pl;S.meta.plan={name:f.name,when};log('Plan Espacios OK: '+pl.clientes.length+' clientes ('+pl.clientes.filter(c=>norm(c.cond)==='ACEPTA').length+' aceptan)');if(SRV.on)await uploadKind('plan',pl,log);else await DB.set('plan',pl);}
      else log('<span class="dn">No reconoci el formato de '+esc(f.name)+'</span>');
    }catch(e){console.error(e);log('<span class="dn">Error en '+esc(f.name)+': '+esc(e.message)+'</span>');}
  }
  if(!SRV.on) await DB.set('meta',S.meta);
  S.f={emp:'',vend:'',fam:'',marca:''}; updHeader();
  const keep=(document.getElementById('status')||{}).innerHTML||'';
  if(S.tab==='cargar'){render();const s2=document.getElementById('status');if(s2)s2.innerHTML=keep;}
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
  const ms=S.so?S.so.months:(S.si?S.si.months:null);
  document.getElementById('badgeMes').textContent=(SRV.cierre?'Cierre '+mLabel(SRV.cierre)+' · ':'')+(ms?'Trimestre '+ms.map(mLabel).join(' - '):'Sin datos');
  document.getElementById('badgeMes').classList.toggle('badge-cierre',!!SRV.cierre);
  const p=[]; const cs=cierreSelectHTML(); if(cs) p.push(cs); if(SRV.on&&SRV.tok) p.push('<span class="badge">'+(SRV.rol==='ADMIN'?'Admin':esc(SRV.emp))+'</span>');
  document.getElementById('hdrInfo').innerHTML=p.join(' ')+(SRV.on&&SRV.tok?' <button class="btn sec" style="min-height:30px;padding:4px 10px;font-size:12px" onclick="logout()">Salir</button>':'');
  updPeriod();
}
function updPeriod(){
  const v=document.getElementById('datosAl').value; if(!v) return;
  const [y,m,d]=v.split('-').map(Number), tot=habiles(y,m,31), el=habiles(y,m,d);
  document.getElementById('perFill').style.width=Math.min(100,el/tot*100)+'%';
  document.getElementById('perTxt').innerHTML='Dia habil <strong>'+el+'</strong> de <strong>'+tot+'</strong> &middot; avance del mes <strong>'+fPct(el/tot)+'</strong>';
}
const NAV_GROUPS=[['Ventas',['resumen','vendedores','clientes','marcas']],['Seguimiento',['kpi','acciones','plan','objetivos']],['Distribuidor',['sellin']],['Datos',['cargar']]];
const TAB_INFO={resumen:'Venta del mes, clientes, convivencia y lo que hay que recuperar',vendedores:'Cartera, clientes con compra y volumen de cada vendedor',clientes:'Estado de cada cliente en el trimestre',marcas:'Volumen y cobertura por marca',acciones:'Variables que seguis: marcas, combinaciones y CCU League',plan:'Cumplimiento del Plan Espacios por cliente',objetivos:'Tus objetivos abiertos por distribuidor y cliente',kpi:'Puntaje de KPI por distribuidor y vendedor, con los pesos del Excel KPI',sellin:'Compras de cada distribuidor a CCU y comparacion con su venta',cargar:'Subi los Excel del dia'};
function renderNav(){
  const ok=new Set(tabsList().map(t=>t[0])), name=Object.fromEntries(TABS_ALL);
  document.getElementById('nav').innerHTML=NAV_GROUPS.map(([g,ks])=>{const b=ks.filter(k=>ok.has(k));return b.length?'<div class="nav-g">'+g+'</div>'+b.map(k=>'<button class="nav-b mod-'+k+(S.tab===k?' on':'')+'" onclick="go(\''+k+'\')"><span class="dot"></span>'+name[k]+'</button>').join(''):'';}).join('');
}
function render(){
  renderNav();
  if(SRV.on&&!SRV.tok){const mE=document.getElementById('main');mE.className='mod-resumen';mE.innerHTML=viewLogin();bindLogin();return;}
  if((S.tab==='cargar'||S.tab==='objetivos'||S.tab==='kpi')&&SRV.rol!=='ADMIN') S.tab='resumen';
  if(SRV.cierre&&S.tab==='cargar') S.tab='resumen';
  const V={resumen:viewResumen,vendedores:viewVendedores,clientes:viewClientes,marcas:viewMarcas,acciones:viewAcciones,plan:viewPlan,objetivos:viewObjetivos,kpi:viewKpi,sellin:viewSellIn,cargar:viewCargar}[S.tab]||viewResumen;
  const ae=document.activeElement, focusQ=ae&&ae.id==='cliQ', pos=focusQ?ae.selectionStart:0;
  const mainEl=document.getElementById('main'); mainEl.className='mod-'+(S.tab in TAB_INFO?S.tab:'resumen');
  mainEl.innerHTML=cierreBannerHTML()+'<div class="section-heading"><div><h2>'+(Object.fromEntries(TABS_ALL)[S.tab]||'')+'</h2><p>'+(TAB_INFO[S.tab]||'')+'</p></div></div>'+V();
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
  di.onchange=()=>{if(!SRV.on||SRV.rol==='ADMIN'){updPeriod();render();}else{di.value=SRV.meta.datosAl||def;}};
  if(SRV.on){
    SRV.tok=lsGet('av_tok','');
    if(!SRV.tok){S.tab='login';updHeader();render();return;}
    try{await loadServerData();}catch(e){document.getElementById('main').innerHTML='<div class="card empty dn">'+esc(e.message)+'</div>';}
    return;
  }
  S.so=await DB.get('so'); if(S.so) prepRows(S.so);
  S.si=await DB.get('si'); S.plan=await DB.get('plan'); S.obj=await DB.get('obj'); S.kpi=await DB.get('kpi'); S.meta=(await DB.get('meta'))||{};
  try{ACC=JSON.parse(lsGet('av_acciones','[]'))||[];}catch(e){ACC=[];}
  if(!S.so&&!S.si) S.tab='cargar';
  updHeader(); render();
})();
