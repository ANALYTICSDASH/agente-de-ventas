s=open('script_new.js').read()
i=s.index('function viewCargar(){')
s=s[:i]+open('tail.js').read()
s=s.replace('<input type="text" id="lgP" autocomplete="current-password" style="-webkit-text-security:disc">','<input type="password" id="lgP" autocomplete="current-password">')
head=open('head.html').read()
css=""".mcgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:10px}
.mcp{border:1px solid var(--line);border-radius:10px;padding:8px 10px;background:#fff}
.mch{font-weight:800;font-size:12.5px;color:var(--ink);margin-bottom:4px;display:flex;align-items:center;gap:6px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.mcdot{display:inline-block;width:10px;height:10px;border-radius:3px;margin-right:4px;vertical-align:middle}
.mcbars{display:flex;gap:4px;align-items:flex-end;height:120px;border-bottom:1px solid #c2c2c2;padding-top:16px}
.mcb{flex:1;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;height:100%;position:relative;cursor:default}
.mcr{width:100%;max-width:34px;border-radius:4px 4px 0 0;min-height:2px}
.mcv{font-size:10px;color:var(--ink);font-weight:700;margin-bottom:2px;white-space:nowrap}
.mcl{position:absolute;bottom:-16px;font-size:10px;color:var(--mut)}
.mcvars{margin-top:20px;font-size:11.5px;display:grid;gap:1px}
.mcvars div{display:flex;justify-content:space-between}
"""
head=head.replace('@media (max-width:768px)',css+'@media (max-width:768px)',1)
out=head+'<script>\n\'use strict\';\n'+open('engine.js').read()+'\n'+s.replace("'use strict';\n",'',1)+'</script>\n</body>\n</html>\n'
# escapar caracteres no ASCII dentro del script (file:// en celulares)
a=out.index('<script>'); b=out.index('</script>')
sc=''.join(c if ord(c)<128 else ('\\u%04x'%ord(c) if ord(c)<0x10000 else c) for c in out[a:b])
out=out[:a]+sc+out[b:]
open('../agente_ventas.html','w').write(out)
print(len(out), 'TABS' in s.replace('TABS_ALL',''))
