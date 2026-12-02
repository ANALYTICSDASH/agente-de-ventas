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
        const bar=(v,c,t)=>'<div class="mcb" title="'+t+' '+mLabel(m)+': '+fHL(v)+' HL"><div class="mcv">'+fHL(v)+'</div><div class="mcr" style="max-width:46px;height:'+(v/mx*100)+'%;background:'+c+'"></div></div>';
        return '<div style="flex:1;min-width:110px"><div style="display:flex;gap:6px;align-items:flex-end;height:170px;border-bottom:1px solid #c2c2c2;padding-top:16px">'+bar(SI[i],'#257de0','Sell in')+bar(SO[i],'#f47230','Sell out')+'</div>'+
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
