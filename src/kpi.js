/* ---------------- KPI (solo admin) ---------------- */
function kpiMes(){return S.so?S.so.months[S.so.months.length-1]:null;}
function kpiCfg(){const ym=kpiMes();kpiUse(ym);S.kpi=S.kpi||{meses:{}};S.kpi.meses=S.kpi.meses||{};const c=S.kpi.meses[ym]||(S.kpi.meses[ym]={gen:{},adj:{},man:{},planModo:'alguno'});if(!c.modo){c.modo='prom';c.inc=5;c.base='cerrados';}c.var=c.var||{};c.tasas=c.tasas||{cz:2.5,ag:2};return c;}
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
  if(vk) h+='<div class="mut" style="margin:-6px 0 10px;font-size:12px">A nivel vendedor no entran los indicadores manuales ('+esc([...new Set(KPI_DEFS.filter(d=>d.t==='man').map(d=>kpiCat(d.c).l))].join(', '))+'), que se cargan por distribuidor: el puntaje es sobre lo medible.</div>';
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
  h+='<div class="card"><h3>Tablero KPI <small>'+mLabel(ms[L])+' &middot; esquema '+esc(kpiEsquema(ms[L]).nombre)+(P>1?' (mes en curso: el volumen se puede ver proyectado)':'')+' &middot; % = alcance / objetivo con tope 100% &middot; puntos = % x peso</small></h3><div class="tw" style="max-height:none"><table><thead><tr><th>Indicador</th><th class="n">Peso</th><th class="n">Objetivo</th><th class="n">Alcance</th><th class="n">Proy.</th><th class="n">'+mLabel(ms[L-1]||'')+'</th><th class="n">%</th><th class="n">Puntos</th><th class="n">Falta</th></tr></thead><tbody>'+rows+
    '</tbody><tfoot><tr><td>Total</td><td class="n">100%</td><td></td><td></td><td></td><td></td><td class="n">'+fPct(maxW?tot/maxW:null)+'</td><td class="n">'+f2(tot)+'</td><td></td></tr></tfoot></table></div></div>';
  if(!vk) h+=kpiVarHTML(e,useP);
  /* ranking por distribuidor o vendedor */
  const sc=list=>list.map(([lab,ee,vv])=>{const rr=kpiRows(ee,vv).filter(r=>r.peso>0&&!r.na);const t=rr.reduce((s,r)=>s+(pts(r)||0),0),w=rr.filter(r=>r.pct!=null).reduce((s,r)=>s+r.peso,0);return {lab,t,w,n:w?t/w:null};});
  const rk=e<0?sc(S.so.emps.map((x,i)=>[x,i,''])):sc(vends.map(([k,v])=>[v.name,e,k]));
  h+='<div class="card"><h3>'+(e<0?'Puntaje por distribuidor':'Puntaje por vendedor')+' <small>'+(e<0?'':'sobre lo medible (sin los indicadores manuales)')+'</small></h3>'+table('kpirk',[{k:'lab',l:e<0?'Distribuidor':'Vendedor'},{k:'t',l:'Puntaje',n:1,f:r=>f2(r.t)},{k:'w',l:'Peso medible',n:1,f:r=>fPct(r.w)},{k:'n',l:'Sobre lo medible',n:1,f:r=>bar(r.n),sv:r=>r.n}],rk,{sort:{k:'n',d:-1}})+'</div>';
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
  if(KPI_DEFS.some(d=>d.t==='plan')) h+='<div class="filters" style="border:0;box-shadow:none;padding:10px 0 0"><label>Clientes foco: cuenta como cumplido el Plan Espacios si<select id="kpiPlanModo"><option value="alguno"'+(cfg.planModo==='alguno'?' selected':'')+'>cumple cerveza o agua</option><option value="ccu"'+(cfg.planModo==='ccu'?' selected':'')+'>cumple cerveza</option><option value="ado"'+(cfg.planModo==='ado'?' selected':'')+'>cumple agua</option><option value="ambos"'+(cfg.planModo==='ambos'?' selected':'')+'>cumple los dos</option></select></label></div>';
  h+='</div>';
  h+='<div class="card"><h3>Indicadores manuales <small>no salen del sell out: carga el objetivo y el alcance de cada distribuidor'+(man.some(d=>d.agg==='avg')?' (en los porcentajes usa 0,8 = 80%)':'')+'</small></h3><div class="tw" style="max-height:none"><table><thead><tr><th>Indicador</th><th class="n">Objetivo general</th>'+S.so.emps.map(x=>'<th class="n">'+esc(short(x))+'<br><span style="font-weight:500;text-transform:none">objetivo / alcance</span></th>').join('')+'</tr></thead><tbody>'+
    man.map(d=>'<tr><td>'+esc(kpiCat(d.c).l)+' &middot; <b>'+esc(d.l)+'</b></td><td class="n">'+inp('data-kg="'+d.id+'"',cfg.gen[d.id],null,80)+'</td>'+S.so.emps.map(x=>{const m=(cfg.man[x]||{})[d.id]||{};return '<td class="n">'+inp('data-km="'+esc(x)+'|'+d.id+'|obj"',m.obj,cfg.gen[d.id]!=null?cfg.gen[d.id]:'',70)+' '+inp('data-km="'+esc(x)+'|'+d.id+'|alc"',m.alc,'',70)+'</td>';}).join('')+'</tr>').join('')+'</tbody></table></div></div>';
  if(e>=0){
    const emp=S.so.emps[e], vends=Object.entries(S.so.vends).filter(([k,v])=>v.e===e&&D.v3.has(k)).sort((a,b)=>a[1].name.localeCompare(b[1].name));
    h+='<div class="card"><h3>Apertura por vendedor &middot; '+esc(short(emp))+' <small>gris = propuesto; escribi un numero para ajustarlo</small></h3><div class="tw"><table><thead><tr><th>Indicador</th><th class="n">Obj. distrib.</th>'+vends.map(([k,v])=>'<th class="n">'+esc(v.name)+'</th>').join('')+'<th class="n">Suma</th></tr></thead><tbody>'+
      auto.map(d=>{const oe=kpiObjE(d,e,D,cfg);let sum=0;const cells=vends.map(([k])=>{const te=(D.e3.get(e)||{})[d.id]||0,w=(D.v3.get(k)||{})[d.id]||0,prop=prom?kpiProm(d,D,'v',k):(oe!=null&&te?kpiRound(d,oe*w/te):null);sum+=kpiObjV(d,k,D,cfg)||0;return '<td class="n"><span class="mut" style="font-size:11px">'+fmtP(d,prop)+'</span> '+inp('data-ka="V|'+esc(k)+'|'+d.id+'"',cfg.adj['V|'+k+'|'+d.id],fmtP(d,prop),64)+'</td>';}).join('');
        return '<tr><td><b>'+esc(d.l)+'</b></td><td class="n">'+fmtP(d,oe)+'</td>'+cells+'<td class="n">'+(oe!=null?'<span class="'+(Math.abs(sum-oe)<1?'up':'dn')+'">'+fmtP(d,sum)+'</span>':'')+'</td></tr>';}).join('')+'</tbody></table></div></div>';
  }
  h+=kpiVarEditHTML(inp);
  h+='<div style="display:flex;gap:8px;margin-bottom:14px"><button class="btn" onclick="saveKpiForm()">Guardar objetivos</button><button class="btn sec" onclick="if(confirm(\'Borrar todos los ajustes manuales y volver al propuesto?\')){kpiCfg().adj={};saveKpi();}">Volver todo al propuesto</button></div>';
  return h;
}
async function saveKpiForm(){
  const cfg=kpiCfg();
  document.querySelectorAll('[data-kg]').forEach(i=>{if(i.value==='')delete cfg.gen[i.dataset.kg];else cfg.gen[i.dataset.kg]=+i.value;});
  document.querySelectorAll('[data-ka]').forEach(i=>{if(i.value==='')delete cfg.adj[i.dataset.ka];else cfg.adj[i.dataset.ka]=+i.value;});
  document.querySelectorAll('[data-km]').forEach(i=>{const [emp,id,f]=i.dataset.km.split('|');cfg.man[emp]=cfg.man[emp]||{};cfg.man[emp][id]=cfg.man[emp][id]||{};if(i.value==='')delete cfg.man[emp][id][f];else cfg.man[emp][id][f]=+i.value;});
  document.querySelectorAll('[data-kv]').forEach(i=>{const [emp,f]=i.dataset.kv.split('|');cfg.var[emp]=cfg.var[emp]||{};if(i.value==='')delete cfg.var[emp][f];else cfg.var[emp][f]=+i.value;});
  document.querySelectorAll('[data-kt]').forEach(i=>{if(i.value!=='')cfg.tasas[i.dataset.kt]=+i.value;});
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
  kpiCfg();
  let h=-1; for(let r=0;r<10;r++){const L=(rows[r]||[]).map(x=>normX(x));if(L.includes('OBJETIVO')&&L.includes('FAMILIA')){h=r;break;}}
  if(h<0) throw new Error('No encontre la fila de titulos (FAMILIA / OBJETIVO)');
  const H=rows[h].map(x=>normX(x)), cC=H.indexOf('CATEGORIA'), cF=H.indexOf('FAMILIA'), cO=H.indexOf('OBJETIVO');
  const map={}; KPI_DEFS.forEach(d=>kpiXKeys(d).forEach(k=>map[k]=d.id));
  const gen={}, rec=new Set(); let cat='';
  for(let r=h+1;r<rows.length;r++){
    const R=rows[r]||[]; if(R[cC]!=null&&String(R[cC]).trim()) cat=normX(R[cC]);
    if(R[cF]==null) continue;
    const id=map[cat+'|'+normX(R[cF])]; if(!id) continue; rec.add(id);
    if(R[cO]!=null&&R[cO]!==''&&!isNaN(+R[cO])) gen[id]=+R[cO];
  }
  if(!rec.size) throw new Error('No reconoci ningun indicador del Excel KPI');
  const falt=KPI_DEFS.filter(d=>!rec.has(d.id)).map(d=>kpiCat(d.c).l+' '+d.l);
  return {gen,rec:rec.size,falt};
}

/* Clientes que no cumplen un indicador de compradores en el mes, con su historia del trimestre */
let KPI_FALT=null;
function openKpiFaltan(id,fil){
  kpiCfg();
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

/* ---------------- Variable a cobrar: sell in con impuestos x tasa, ajustado por el puntaje ---------------- */
function kpiVarCalc(e,useP){
  const cfg=kpiCfg(), emp=S.so.emps[e], v=cfg.var[emp]||{}, rs=kpiRows(e,''), sc=rs.filter(r=>r.peso>0&&!r.na).reduce((s,r)=>s+((useP?r.ptsP:r.pts)||0),0);
  const cz=v.cz!=null?v.cz*(cfg.tasas.cz||0)/100:null, ag=v.ag!=null?v.ag*(cfg.tasas.ag||0)/100:null;
  return {emp,v,sc,cz,ag,al100:(cz||0)+(ag||0),alc:((cz||0)+(ag||0))*sc,has:v.cz!=null||v.ag!=null,tasas:cfg.tasas};
}
function kpiVarHTML(e,useP){
  const fm=x=>x==null?'<span class="mut">-</span>':'$ '+fInt(x);
  const list=e>=0?[kpiVarCalc(e,useP)]:S.so.emps.map((x,i)=>kpiVarCalc(i,useP));
  if(!list.some(x=>x.has)) return '<div class="card"><h3>Variable a cobrar <small>'+mLabel(kpiMes())+'</small></h3><div class="mut">Carga el sell in con impuestos del mes de cada distribuidor en <b>Objetivos y ajustes</b> y aca ves cuanto cobra segun su puntaje.</div></div>';
  const t=list[0].tasas;
  return '<div class="card"><h3>Variable a cobrar <small>'+mLabel(kpiMes())+' &middot; cerveza '+String(t.cz).replace('.',',')+'% y aguas '+String(t.ag).replace('.',',')+'% del sell in con impuestos, por el puntaje'+(useP?' proyectado':'')+'</small></h3><div class="tw" style="max-height:none"><table><thead><tr><th>Distribuidor</th><th class="n">Sell in cerveza $</th><th class="n">Variable cerveza al 100%</th><th class="n">Sell in aguas $</th><th class="n">Variable aguas al 100%</th><th class="n">Total al 100%</th><th class="n">Puntaje</th><th class="n">A cobrar</th><th class="n">Queda en la mesa</th></tr></thead><tbody>'+
    list.map(x=>'<tr><td><b>'+esc(short(x.emp))+'</b></td><td class="n">'+fm(x.v.cz)+'</td><td class="n">'+fm(x.cz)+'</td><td class="n">'+fm(x.v.ag)+'</td><td class="n">'+fm(x.ag)+'</td><td class="n">'+fm(x.has?x.al100:null)+'</td><td class="n">'+new Intl.NumberFormat('es-AR',{minimumFractionDigits:2,maximumFractionDigits:2}).format(x.sc)+'</td><td class="n"><b class="up">'+fm(x.has?x.alc:null)+'</b></td><td class="n"><span class="dn">'+fm(x.has?x.al100-x.alc:null)+'</span></td></tr>').join('')+
    (list.length>1?'<tr style="font-weight:800"><td>Total</td><td class="n">'+fm(list.reduce((s,x)=>s+(x.v.cz||0),0))+'</td><td class="n">'+fm(list.reduce((s,x)=>s+(x.cz||0),0))+'</td><td class="n">'+fm(list.reduce((s,x)=>s+(x.v.ag||0),0))+'</td><td class="n">'+fm(list.reduce((s,x)=>s+(x.ag||0),0))+'</td><td class="n">'+fm(list.reduce((s,x)=>s+x.al100,0))+'</td><td></td><td class="n">'+fm(list.reduce((s,x)=>s+x.alc,0))+'</td><td class="n">'+fm(list.reduce((s,x)=>s+x.al100-x.alc,0))+'</td></tr>':'')+
    '</tbody></table></div><div class="mut" style="font-size:12px;margin-top:6px">A cobrar = total al 100% x puntaje (sobre 1,00). Los indicadores manuales que no cargues cuentan como 0.</div></div>';
}
function kpiVarEditHTML(inp){
  const cfg=kpiCfg();
  return '<div class="card"><h3>Variable a cobrar <small>sell in con impuestos del mes, en pesos, por distribuidor</small></h3>'+
    '<div class="filters" style="border:0;box-shadow:none;padding:0 0 10px"><label>Tasa cerveza %'+inp('data-kt="cz"',cfg.tasas.cz,null,80)+'</label><label>Tasa aguas %'+inp('data-kt="ag"',cfg.tasas.ag,null,80)+'</label></div>'+
    '<div class="tw" style="max-height:none"><table><thead><tr><th>Distribuidor</th><th class="n">Sell in cerveza con impuestos $</th><th class="n">Sell in aguas con impuestos $</th></tr></thead><tbody>'+
    S.so.emps.map(x=>{const v=cfg.var[x]||{};return '<tr><td><b>'+esc(short(x))+'</b></td><td class="n">'+inp('data-kv="'+esc(x)+'|cz"',v.cz,'',150)+'</td><td class="n">'+inp('data-kv="'+esc(x)+'|ag"',v.ag,'',150)+'</td></tr>';}).join('')+
    '</tbody></table></div></div>';
}
