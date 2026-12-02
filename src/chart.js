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
