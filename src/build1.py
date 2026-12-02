import re
s=open('old_script.js').read()
def R(a,b,cnt=1):
    global s
    assert s.count(a)==cnt,(a[:60],s.count(a)); s=s.replace(a,b)
for pre in ["const norm=s=>","const BRAND_ALIAS=","const brandKey=","const empTokens=","function sameEmp(a,b)","const MES=","const mLabel=","const BEER='CERVEZA'","function habiles(y,m,hasta)","function groupBy(rows,key)"]:
    i=s.index(pre); j=s.index('\n',i); s=s[:i]+s[j+1:]
R("const isYM=","const normX=s=>norm(fixEnc(s));\nconst isYM=")
i=s.index('function detectType'); j=s.index('/* ---------------- Almacenamiento')
s=s[:i]+re.sub(r'(?<![\w.])norm\(','normX(',s[i:j])+s[j:]
i=s.index('function proyFactor(){'); j=s.index('/* ---------------- Motor de agregacion')
s=s[:i]+"function proyFactor(){if(!S.so)return 1;return proyFactorFor(S.so.months[S.so.months.length-1],document.getElementById('datosAl').value);}\n\n"+s[j:]
i=s.index('function agg(rows,convRows){'); j=s.index('const EST=')
s=s[:i]+"function agg(rows,convRows){return aggSO(rows,convRows,S.so.months.length);}\nfunction cStats(rows){return clientStats(S.so,rows);}\n"+s[j:]
s=s.replace('clientStats(filt','cStats(filt').replace('=clientStats(rows)','=cStats(rows)')
i=s.index('/* ---------------- Acciones vigentes'); j=s.index('function viewCargar(){')
s=s[:i]+open('acciones.js').read()+'\n'+open('plan.js').read()+'\n'+open('obj.js').read()+'\n'+open('depth.js').read()+'\n'+open('kpi.js').read()+'\n'+open('chart.js').read()+'\n'+open('srv.js').read()+'\n'+s[j:]
R("svsX:20,sort:{}};","svsX:20,mcMed:'hl',mcAll:false,sort:{}};")
R("const TABS=[['resumen','Resumen'],['vendedores','Vendedores'],['clientes','Clientes'],['marcas','Marcas'],['acciones','Acciones vigentes'],['sellin','Sell in'],['cargar','Cargar datos']];",
"const TABS_ALL=[['resumen','Resumen'],['vendedores','Vendedores'],['clientes','Clientes'],['marcas','Marcas'],['acciones','Acciones vigentes'],['kpi','KPI'],['plan','Plan Espacios'],['objetivos','Objetivos'],['sellin','Sell in'],['cargar','Cargar datos']];\nfunction tabsList(){if(SRV.on&&!SRV.tok)return [];return TABS_ALL.filter(t=>(t[0]!=='cargar'&&t[0]!=='objetivos'&&t[0]!=='kpi')||SRV.rol==='ADMIN');}")
R("  '</div>';\n  /* evolucion */","  '</div>';\n  h+=accResumenHTML()+planResumenHTML()+depthResumenHTML()+leviteHTML();\n  /* evolucion */")
R("  return filtersHTML()+'<div class=\"card\"><h3>Marcas <small>'","  return filtersHTML()+marcasChartHTML(data,cart)+'<div class=\"card\"><h3>Marcas <small>'")
open('script_new.js','w').write(s)
print('ok', s.count('clientStats('))
