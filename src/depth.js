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
