
/* =====================================================================
   AGENTE DE VENTAS - backend en Google Apps Script
   - Guarda sell out / sell in (comprimidos) en una carpeta de Drive
   - Login por usuario (pestana credenciales): ADMIN ve todo, DISTRI solo lo suyo
   - Acciones vigentes en la pestana acciones
   - Mail semanal automatico (martes) a los dueños de cada distribuidor (pestana contactos)
   Primera vez: ejecutar setup() desde el editor y aceptar los permisos.
   ===================================================================== */
var HORA_ENVIO = 10;            // hora del mail de los martes
var SESION_SEG = 6 * 60 * 60;   // duracion del login
var CHUNK = 90000;              // tamano de cada parte de datos (la cache acepta hasta 100 KB por valor)

function SS_() { return SpreadsheetApp.getActive(); }
function TZ_() { return Session.getScriptTimeZone() || 'America/Argentina/Cordoba'; }
function P_() { return PropertiesService.getScriptProperties(); }
function nowTxt_() { return Utilities.formatDate(new Date(), TZ_(), 'dd/MM/yyyy HH:mm'); }
function todayIso_() { return Utilities.formatDate(new Date(), TZ_(), 'yyyy-MM-dd'); }

/* ---------- Configuracion inicial ---------- */
function setup() {
  var ss = SS_();
  hoja_('credenciales', ['USUARIO', 'CLAVE', 'ROL', 'DISTRIBUIDOR'], [['admin', 'PONER_CLAVE', 'ADMIN', '']]);
  hoja_('contactos', ['DISTRIBUIDOR', 'MAIL', 'NOMBRE'], [['MYS', '', ''], ['REGION CENTRO', '', ''], ['TRUCCO', '', '']]);
  hoja_('acciones', ['ID', 'NOMBRE', 'JSON', 'ACTUALIZADO'], []);
  hoja_('ENVIOS', ['FECHA', 'MODO', 'DISTRIBUIDOR', 'PARA', 'ESTADO'], []);
  hojaCierres_();
  if (!P_().getProperty('FOLDER_ID')) {
    var f = DriveApp.createFolder('AgenteVentas_datos');
    P_().setProperty('FOLDER_ID', f.getId());
  }
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'envioSemanal') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('envioSemanal').timeBased().onWeekDay(ScriptApp.WeekDay.TUESDAY).atHour(HORA_ENVIO).create();
  Logger.log('Listo. Carpeta de datos: ' + P_().getProperty('FOLDER_ID') + '. Mail semanal: martes ' + HORA_ENVIO + ' hs (' + TZ_() + ').');
}
function hoja_(nombre, head, filas) {
  var ss = SS_(), sh = ss.getSheetByName(nombre);
  if (sh) return sh;
  sh = ss.insertSheet(nombre);
  sh.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight('bold');
  if (filas.length) sh.getRange(2, 1, filas.length, head.length).setValues(filas);
  sh.setFrozenRows(1);
  return sh;
}
function filas_(nombre) {
  var sh = SS_().getSheetByName(nombre); if (!sh || sh.getLastRow() < 2) return [];
  var v = sh.getDataRange().getValues(), h = v[0].map(function (x) { return String(x).trim().toUpperCase(); });
  return v.slice(1).map(function (r, i) { var o = { _row: i + 2 }; h.forEach(function (k, j) { o[k] = r[j]; }); return o; });
}

/* ---------- Web app ---------- */
function doGet(e) {
  var p = (e && e.parameter) || {}, out;
  if (!p.action) return ContentService.createTextOutput('Agente de Ventas OK');
  try { out = rutaGet_(p); } catch (err) { out = { ok: false, error: String(err && err.message || err) }; }
  var txt = JSON.stringify(out);
  if (p.callback) return ContentService.createTextOutput(p.callback + '(' + txt + ')').setMimeType(ContentService.MimeType.JAVASCRIPT);
  return ContentService.createTextOutput(txt).setMimeType(ContentService.MimeType.JSON);
}
function doPost(e) {
  var out;
  try { out = rutaPost_(JSON.parse(e.postData.contents)); } catch (err) { out = { ok: false, error: String(err && err.message || err) }; }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}
function sesion_(t) { if (!t) return null; var s = CacheService.getScriptCache().get('tok_' + t); return s ? JSON.parse(s) : null; }
function meta_() {
  var p = P_().getProperties();
  return { carga_so: p.carga_so || '', carga_si: p.carga_si || '', carga_plan: p.carga_plan || '', ultimaCarga: p.ultimaCargaTxt || '', datosAl: p.datosAl || '', ultimoEnvio: p.ultimoEnvio || '', ultimoEnvioDetalle: p.ultimoEnvioDetalle || '', envioEstado: p.envioEstado || '', ultimoCierre: p.ultimoCierre || '', ultimoCierreDetalle: p.ultimoCierreDetalle || '', horaEnvio: HORA_ENVIO };
}
function rutaGet_(p) {
  if (p.action === 'login') {
    var u = String(p.u || '').trim().toLowerCase(), c = String(p.p || '');
    var f = filas_('credenciales').filter(function (r) { return String(r.USUARIO).trim().toLowerCase() === u && String(r.CLAVE) === c; })[0];
    if (!f) return { ok: false, error: 'Usuario o clave incorrectos' };
    var t = Utilities.getUuid(), ses = { user: String(f.USUARIO), rol: String(f.ROL || 'DISTRI').toUpperCase(), emp: String(f.DISTRIBUIDOR || '') };
    CacheService.getScriptCache().put('tok_' + t, JSON.stringify(ses), SESION_SEG);
    return { ok: true, t: t, rol: ses.rol };
  }
  var s = sesion_(p.t); if (!s) return { ok: false, error: 'sesion' };
  if (p.action === 'status') return { ok: true, meta: meta_() };
  if (p.action === 'acciones') return { ok: true, acciones: acciones_(s) };
  if (p.action === 'cierres') return { ok: true, cierres: cierres_().map(function (c) { delete c._row; return c; }) };
  if (p.action === 'data') {
    var cid = String(p.cie || ''), lista = cierres_(), ci = null;
    if (cid) { ci = lista.filter(function (c) { return c.id === cid; })[0]; if (!ci) return { ok: false, error: 'No existe el cierre ' + cid }; }
    var out = { ok: true, rol: s.rol, emp: s.emp, user: s.user, meta: meta_(), acciones: cid ? accionesCierre_(s, cid) : acciones_(s), cierre: cid, cierreDatosAl: ci ? ci.datosAl : '', cierreGuardado: ci ? ci.guardado : '',
      cierres: lista.map(function (c) { return { id: c.id, guardado: c.guardado, como: c.como, datosAl: c.datosAl }; }) }, blobs = {};
    if (s.rol === 'ADMIN') {
      /* admin: no lee nada aca (asi responde rapido); cada parte se lee directo de Drive */
      var dp = {};
      ['so', 'si', 'plan', 'obj', 'kpi'].forEach(function (k) { var f = archivo_(k, cid); if (f) { var n = 4 * Math.ceil(f.getSize() / 3); dp[k] = Math.max(1, Math.ceil(n / CHUNK)); } });
      out.parts = dp; out.direct = true;
      return out;
    }
    else {
      var so = leerJSON_('so', cid), si = leerJSON_('si', cid);
      if (so) blobs.so = gzB64_(JSON.stringify(packSO(filterSOByEmp(unpackSO(so), s.emp))));
      if (si) blobs.si = gzB64_(JSON.stringify(filterSIByEmp(si, s.emp)));
      var pl = leerJSON_('plan', cid); if (pl) blobs.plan = gzB64_(JSON.stringify(filterPlanByEmp(pl, s.emp)));
    }
    /* los datos van en partes chicas (las respuestas grandes las corta el navegador) */
    var cache = CacheService.getScriptCache(), parts = {}, lote = {}, nl = 0;
    Object.keys(blobs).forEach(function (k) {
      var b = blobs[k]; if (!b) return;
      var n = Math.ceil(b.length / CHUNK); parts[k] = n;
      for (var i = 0; i < n; i++) { lote['blob_' + p.t + '_' + (cid || 'act') + '_' + k + '_' + i] = b.substr(i * CHUNK, CHUNK); if (++nl >= 8) { cache.putAll(lote, SESION_SEG); lote = {}; nl = 0; } }
    });
    if (nl) cache.putAll(lote, SESION_SEG);
    out.parts = parts;
    return out;
  }
  if (p.action === 'part') {
    if (p.d === '1') {
      if (s.rol !== 'ADMIN') return { ok: false, error: 'Sin permiso' };
      if (['so', 'si', 'plan', 'obj', 'kpi'].indexOf(p.k) < 0) return { ok: false, error: 'Tipo invalido' };
      var b64 = leerB64_(p.k, String(p.cie || '')), i = +p.i || 0;
      return b64 ? { ok: true, d: b64.substr(i * CHUNK, CHUNK), n: Math.ceil(b64.length / CHUNK) } : { ok: false, error: 'No hay ' + p.k };
    }
    var v = CacheService.getScriptCache().get('blob_' + p.t + '_' + (p.cie || 'act') + '_' + p.k + '_' + p.i);
    return v ? { ok: true, d: v } : { ok: false, error: 'parte vencida, recarga la pagina' };
  }
  return { ok: false, error: 'Accion desconocida' };
}
function rutaPost_(b) {
  var s = sesion_(b.t); if (!s) return { ok: false, error: 'sesion' };
  if (s.rol !== 'ADMIN') return { ok: false, error: 'Sin permiso' };
  var lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    if (b.action === 'upload') {
      try { autoCierre_(b.kind, b.gz); } catch (e) { P_().setProperty('ultimoCierreDetalle', 'No pude guardar el cierre automatico: ' + (e.message || e)); }
      guardarGz_(b.kind, b.gz);
      var pr = {}; pr['carga_' + b.kind] = nowTxt_(); pr.ultimaCarga = String(Date.now()); pr.ultimaCargaTxt = nowTxt_();
      if (b.datosAl) pr.datosAl = b.datosAl;
      P_().setProperties(pr);
      return { ok: true };
    }
    if (b.action === 'cierre') { guardarCierre_(b.mes, 'manual'); return { ok: true }; }
    if (b.action === 'saveAccion') { guardarAccion_(b.accion); return { ok: true }; }
    if (b.action === 'delAccion') { borrarAccion_(b.id); return { ok: true }; }
    if (b.action === 'sendMail') { lock.releaseLock(); return enviar_(b.modo === 'real' ? 'real' : 'prueba'); }
  } finally { try { lock.releaseLock(); } catch (e) {} }
  return { ok: false, error: 'Accion desconocida' };
}

/* ---------- Datos en Drive ---------- */
function carpeta_() { var id = P_().getProperty('FOLDER_ID'); if (!id) throw new Error('Falta ejecutar setup()'); return DriveApp.getFolderById(id); }
function archivo_(kind, cid) { var it = carpetaDe_(cid).getFilesByName(kind + '.json.gz'); return it.hasNext() ? it.next() : null; }

/* ---------- Cierres de mes: copia fija de todos los datos al terminar cada mes ---------- */
function carpetaCierres_() { var c = carpeta_(), it = c.getFoldersByName('cierres'); return it.hasNext() ? it.next() : c.createFolder('cierres'); }
function carpetaDe_(cid) {
  if (!cid) return carpeta_();
  cid = String(cid); if (!/^\d{6}$/.test(cid)) throw new Error('Cierre invalido');
  var it = carpetaCierres_().getFoldersByName(cid); if (!it.hasNext()) throw new Error('No existe el cierre ' + cid);
  return it.next();
}
function hojaCierres_() { return hoja_('CIERRES', ['MES', 'GUARDADO', 'COMO', 'DATOS_AL', 'ULTIMA_CARGA'], []); }
function cierres_() {
  hojaCierres_();
  return filas_('CIERRES').map(function (r) {
    var m = r.MES instanceof Date ? Utilities.formatDate(r.MES, TZ_(), 'yyyyMM') : String(r.MES).replace(/\D/g, '');
    var da = r.DATOS_AL instanceof Date ? Utilities.formatDate(r.DATOS_AL, TZ_(), 'yyyy-MM-dd') : String(r.DATOS_AL || '');
    var g = r.GUARDADO instanceof Date ? Utilities.formatDate(r.GUARDADO, TZ_(), 'dd/MM/yyyy HH:mm') : String(r.GUARDADO || '');
    return { id: m, guardado: g, como: String(r.COMO || ''), datosAl: da, _row: r._row };
  }).filter(function (c) { return /^\d{6}$/.test(c.id); }).sort(function (a, b) { return a.id < b.id ? 1 : -1; });
}
function guardarCierre_(mes, como) {
  mes = String(mes); if (!/^\d{6}$/.test(mes)) throw new Error('Mes invalido');
  var cc = carpetaCierres_(), it = cc.getFoldersByName(mes);
  while (it.hasNext()) it.next().setTrashed(true);
  var dst = cc.createFolder(mes);
  ['so', 'si', 'plan', 'obj', 'kpi'].forEach(function (k) { var f = archivo_(k); if (f) f.makeCopy(k + '.json.gz', dst); });
  var acc = todasAcciones_().map(function (a) { delete a._row; return a; });
  dst.createFile(Utilities.newBlob(Utilities.gzip(Utilities.newBlob(JSON.stringify(acc), 'application/json')).getBytes(), 'application/gzip', 'acc.json.gz'));
  var sh = hojaCierres_();
  cierres_().filter(function (c) { return c.id === mes; }).sort(function (a, b) { return b._row - a._row; }).forEach(function (c) { sh.deleteRow(c._row); });
  sh.appendRow(["'" + mes, nowTxt_(), como, "'" + (P_().getProperty('datosAl') || ''), P_().getProperty('ultimaCargaTxt') || '']);
  P_().setProperties({ ultimoCierre: nowTxt_() + ' ' + mes, ultimoCierreDetalle: 'Cierre de ' + mLabel(mes) + ' guardado (' + como + ')' });
}
function ultimoMes_(o) { var m = o && o.months; return m && m.length ? m.slice().sort()[m.length - 1] : ''; }
/* Al subir un sell out o sell in que trae un mes nuevo, guarda antes el cierre del mes que termino (si no estaba guardado) */
function autoCierre_(kind, b64) {
  if (kind !== 'so' && kind !== 'si') return;
  var viejo = leerJSON_(kind); if (!viejo) return;
  var nuevo = JSON.parse(Utilities.ungzip(Utilities.newBlob(Utilities.base64Decode(b64), 'application/x-gzip')).getDataAsString('UTF-8'));
  var mV = ultimoMes_(viejo), mN = ultimoMes_(nuevo);
  if (!mV || !mN || mN <= mV) return;
  if (cierres_().some(function (c) { return c.id === mV; })) return;
  guardarCierre_(mV, 'automatico al cargar ' + mLabel(mN));
}
function guardarGz_(kind, b64) {
  if (['so', 'si', 'plan', 'obj', 'kpi'].indexOf(kind) < 0) throw new Error('Tipo invalido');
  var blob = Utilities.newBlob(Utilities.base64Decode(b64), 'application/gzip', kind + '.json.gz');
  var old = carpeta_().getFilesByName(kind + '.json.gz'); while (old.hasNext()) old.next().setTrashed(true);
  carpeta_().createFile(blob);
}
function leerB64_(kind, cid) { var f = archivo_(kind, cid); return f ? Utilities.base64Encode(f.getBlob().getBytes()) : null; }
function leerJSON_(kind, cid) {
  var f = archivo_(kind, cid); if (!f) return null;
  var b = f.getBlob().setContentType('application/x-gzip');
  return JSON.parse(Utilities.ungzip(b).getDataAsString('UTF-8'));
}
function gzB64_(str) { return Utilities.base64Encode(Utilities.gzip(Utilities.newBlob(str, 'application/json')).getBytes()); }

/* ---------- Acciones ---------- */
function todasAcciones_() { return filas_('acciones').map(function (r) { try { var a = JSON.parse(r.JSON); a._row = r._row; return a; } catch (e) { return null; } }).filter(Boolean); }
function acciones_(s) {
  return todasAcciones_().filter(function (a) { return s.rol === 'ADMIN' || !a.emp || sameEmp(a.emp, s.emp); }).map(function (a) { delete a._row; return a; });
}
function accionesCierre_(s, cid) {
  var f = archivo_('acc', cid), a = [];
  if (f) try { a = JSON.parse(Utilities.ungzip(f.getBlob().setContentType('application/x-gzip')).getDataAsString('UTF-8')); } catch (e) { a = []; }
  return a.filter(function (x) { return s.rol === 'ADMIN' || !x.emp || sameEmp(x.emp, s.emp); });
}
function guardarAccion_(a) {
  var sh = SS_().getSheetByName('acciones'), ex = todasAcciones_().filter(function (x) { return x.id === a.id; })[0];
  var row = [a.id, a.nombre, JSON.stringify(a), nowTxt_()];
  if (ex) sh.getRange(ex._row, 1, 1, 4).setValues([row]); else sh.appendRow(row);
}
function borrarAccion_(id) {
  var ex = todasAcciones_().filter(function (x) { return x.id === id; })[0];
  if (ex) SS_().getSheetByName('acciones').deleteRow(ex._row);
}

/* ---------- Mail semanal ---------- */
function envioSemanal() {
  var ult = +(P_().getProperty('ultimaCarga') || 0), now = new Date();
  var lunes = new Date(now); lunes.setHours(0, 0, 0, 0); lunes.setDate(lunes.getDate() - ((lunes.getDay() + 6) % 7));
  if (ult < lunes.getTime()) {
    var cuando = P_().getProperty('ultimaCargaTxt') || 'nunca';
    MailApp.sendEmail(Session.getEffectiveUser().getEmail(), 'Agente de Ventas: el mail semanal NO salio',
      'No salio el mail semanal a los distribuidores porque los datos no se actualizaron desde el lunes (ultima carga: ' + cuando + ').\n\n' +
      'Carga el sell out y el sell in en el tablero y despues toca "Enviar ahora a los distribuidores" en la solapa Cargar datos.');
    P_().setProperties({ ultimoEnvio: nowTxt_(), ultimoEnvioDetalle: 'No salio: datos sin actualizar (ultima carga ' + cuando + '). Se te aviso por mail.' });
    return;
  }
  enviar_('real');
}
function enviarPruebaDesdeEditor() { Logger.log(JSON.stringify(enviar_('prueba'))); }

function contactos_() {
  var by = {};
  filas_('contactos').forEach(function (r) {
    var d = String(r.DISTRIBUIDOR || '').trim(), m = String(r.MAIL || '').trim(); if (!d) return;
    (by[d] = by[d] || []); if (m) m.split(/[;, ]+/).forEach(function (x) { if (x) by[d].push(x); });
  });
  return Object.keys(by).map(function (d) { return { emp: d, mails: by[d] }; });
}
function enviar_(modo) {
  P_().setProperty('envioEstado', 'Armando los datos...');
  try { return enviarInterno_(modo); }
  catch (e) { P_().setProperties({ ultimoEnvio: nowTxt_(), ultimoEnvioDetalle: 'Error: ' + (e.message || e), envioEstado: '' }); return { ok: false, error: String(e.message || e) }; }
}
function enviarInterno_(modo) {
  var so0 = leerJSON_('so'); if (!so0) throw new Error('No hay sell out cargado');
  var so = unpackSO(so0), si = leerJSON_('si'), acc = todasAcciones_(), datosAl = P_().getProperty('datosAl') || todayIso_();
  var plan = leerJSON_('plan'), kpi = leerJSON_('kpi'), obj = leerJSON_('obj');
  /* lo que se calcula una sola vez sobre todos los distribuidores */
  var planRes = plan ? planCompute(plan, so) : null;
  var kcfg = kpiCfgMes_(kpi, so.months[so.months.length - 1]);
  var K = kpiServer_(so, planRes, kcfg, datosAl);
  var OA = null; if (si && obj && obj.meses) { var om = obj.meses[si.months[si.months.length - 1]]; if (om && om.vals && Object.keys(om.vals).length) OA = { alloc: objAlloc(om.vals, si), meta: om.meta }; }
  var ctx = { soFull: so, siFull: si, plan: plan, planRes: planRes, K: K, OA: OA, datosAl: datosAl, acc: acc };
  var admin = Session.getEffectiveUser().getEmail(), log = SS_().getSheetByName('ENVIOS'), ok = 0, det = [];
  var cts = contactos_();
  cts.forEach(function (c, i) {
    P_().setProperty('envioEstado', 'Enviando ' + c.emp + ' (' + (i + 1) + ' de ' + cts.length + ')...');
    var estado, para = modo === 'prueba' ? admin : c.mails.join(',');
    try {
      if (!para) throw new Error('sin mail cargado en la pestana contactos');
      var soF = filterSOByEmp(so, c.emp); if (!soF.rows.length) throw new Error('no encontre "' + c.emp + '" en el sell out');
      var rep = reporte_(soF.emps[0], soF, si ? filterSIByEmp(si, c.emp) : null, ctx);
      GmailApp.sendEmail(para, (modo === 'prueba' ? '[PRUEBA] ' : '') + rep.asunto, rep.texto, { htmlBody: rep.html, attachments: rep.adjuntos, name: 'Agente de Ventas' });
      estado = 'OK'; ok++;
    } catch (e) { estado = 'ERROR: ' + (e.message || e); det.push(c.emp + ': ' + (e.message || e)); }
    log.appendRow([nowTxt_(), modo, c.emp, para, estado]);
  });
  var txt = (modo === 'prueba' ? 'Prueba: ' + ok + ' mails enviados a ' + admin : ok + ' mails enviados a los distribuidores') + (det.length ? '. Con error: ' + det.join(' | ') : '');
  P_().setProperties({ ultimoEnvio: nowTxt_(), ultimoEnvioDetalle: txt, envioEstado: '' });
  return { ok: true, detalle: txt };
}

/* ---------- KPI del lado del servidor (misma logica que la solapa KPI) ---------- */
function kpiCfgMes_(kpi, ym) {
  kpiUse(ym);
  var c = kpi && kpi.meses && kpi.meses[ym]; if (!c) c = { gen: {}, adj: {}, man: {}, planModo: 'alguno' };
  if (!c.modo) { c.modo = 'prom'; c.inc = 5; c.base = 'cerrados'; }
  c.gen = c.gen || {}; c.adj = c.adj || {}; c.man = c.man || {}; c.var = c.var || {}; c.tasas = c.tasas || { cz: 2.5, ag: 2 };
  return c;
}
function kpiServer_(so, planRes, cfg, datosAl) {
  var nm = so.months.length, L = nm - 1, P = proyFactorFor(so.months[L], datosAl);
  var cli = kpiPerClient(so, planRes, cfg.planModo), M = [];
  for (var k = 0; k < nm; k++) M.push({ e: {}, v: {}, t: {} });
  var add = function (o, v) { for (var id in v) o[id] = (o[id] || 0) + (v[id] || 0); };
  cli.forEach(function (x) { for (var k = 0; k < nm; k++) { add(M[k].e[x.e] = M[k].e[x.e] || {}, x.v[k]); add(M[k].v[x.vk] = M[k].v[x.vk] || {}, x.v[k]); add(M[k].t, x.v[k]); } });
  var ks = []; for (var i = 0; i < nm; i++) if (cfg.base === 'todos' || P <= 1 || i < L) ks.push(i);
  var rnd = function (d, v) { return v == null ? null : (d.t === 'hl' ? Math.round(v * 10) / 10 : Math.round(v)); };
  var sum3 = function (lvl, key, id) { var t = 0; for (var k = 0; k < nm; k++) { var o = lvl === 't' ? M[k].t : M[k][lvl][key]; t += (o && o[id]) || 0; } return t; };
  var prom = function (d, lvl, key) { if (!ks.length) return null; var t = 0; ks.forEach(function (k) { var o = M[k][lvl][key]; t += (o && o[d.id]) || 0; }); return rnd(d, t / ks.length * (1 + (+cfg.inc || 0) / 100)); };
  var has = function (v) { return v != null && v !== ''; };
  function objE(d, e) {
    var ov = cfg.adj['E|' + so.emps[e] + '|' + d.id]; if (has(ov)) return +ov;
    if (cfg.modo === 'prom') return prom(d, 'e', e);
    var g = +cfg.gen[d.id], t = sum3('t', null, d.id); return g && t ? rnd(d, g * sum3('e', e, d.id) / t) : null;
  }
  function objV(d, vk) {
    var ov = cfg.adj['V|' + vk + '|' + d.id]; if (has(ov)) return +ov;
    if (cfg.modo === 'prom') return prom(d, 'v', vk);
    var e = so.vends[vk].e, oe = objE(d, e), te = sum3('e', e, d.id); return oe != null && te ? rnd(d, oe * sum3('v', vk, d.id) / te) : null;
  }
  function man(d, e) { var m = (cfg.man[so.emps[e]] || {})[d.id] || {}; return { obj: has(m.obj) ? +m.obj : (has(cfg.gen[d.id]) ? +cfg.gen[d.id] : null), alc: has(m.alc) ? +m.alc : null }; }
  function rows(e, vk) {
    var cur = vk ? (M[L].v[vk] || {}) : (M[L].e[e] || {}), prev = L > 0 ? (vk ? (M[L - 1].v[vk] || {}) : (M[L - 1].e[e] || {})) : {};
    return KPI_DEFS.map(function (d) {
      var o, a, na = false;
      if (d.t === 'man') { if (vk) { na = true; o = null; a = null; } else { var m = man(d, e); o = m.obj; a = m.alc; } }
      else { o = vk ? objV(d, vk) : objE(d, e); a = cur[d.id] || 0; }
      var cat = kpiCat(d.c), peso = d.pm * cat.w, pct = o && a != null ? Math.min(a / o, 1) : null;
      return { d: d, cat: cat, peso: peso, obj: o, alc: a, prev: d.t === 'man' ? null : (prev[d.id] || 0), proy: d.t === 'hl' ? a * P : null, pct: pct, pts: pct != null ? pct * peso : null, na: na, both: cur._both };
    });
  }
  function score(rs) { var s = rs.filter(function (r) { return r.peso > 0 && !r.na; }); var t = 0, w = 0; s.forEach(function (r) { if (r.pts != null) t += r.pts; if (r.pct != null) w += r.peso; }); return { t: t, w: w }; }
  return { cli: cli, M: M, L: L, P: P, rows: rows, score: score, cfg: cfg };
}

/* ---------- Armado del reporte ---------- */
function n1_(x) { if (x == null || isNaN(x)) return '-'; var s = Math.abs(x).toFixed(1).split('.'); return (x < 0 ? '-' : '') + s[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.') + ',' + s[1]; }
function n2_(x) { if (x == null || isNaN(x)) return '-'; var s = Math.abs(x).toFixed(2).split('.'); return (x < 0 ? '-' : '') + s[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.') + ',' + s[1]; }
function n0_(x) { if (x == null || isNaN(x)) return '-'; return (x < 0 ? '-' : '') + String(Math.round(Math.abs(x))).replace(/\B(?=(\d{3})+(?!\d))/g, '.'); }
function pc_(x) { return x == null || !isFinite(x) ? '-' : n1_(x * 100) + '%'; }
function vr_(a, b) { if (!b) return '<span class="m">-</span>'; var v = a / b - 1; return '<b class="' + (v >= 0 ? 'v' : 'r') + '">' + (v >= 0 ? '+' : '') + n1_(v * 100) + '%</b>'; }
function pcTag_(p) { if (p == null) return '-'; return '<span class="p ' + (p >= 1 ? 'p1' : p >= 0.85 ? 'p2' : 'p3') + '">' + pc_(p) + '</span>'; }
function esc_(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
/* estilos por clase para que el mail no pase los 100 KB (Gmail recorta los mails mas largos) */
var MAIL_CSS = '<style>.t{border-collapse:collapse;width:100%;margin:6px 0 14px}.t th{background:#f6f9fd;color:#5b7087;padding:6px 8px;text-align:left;font-size:11px;text-transform:uppercase;border-bottom:1px solid #d3deec}.t th.n{text-align:right}.t td{padding:5px 8px;border-bottom:1px solid #edf1f5;font-size:12px}.t td.n{text-align:right}.t td.g{background:#e9eff7;color:#203f68;font-weight:bold}.r{color:#c0392b}.v{color:#1d7a4f}.m{color:#5b7087}.p{font-weight:bold;padding:1px 7px;border-radius:10px}.p1{background:#e4f3ea;color:#1d7a4f}.p2{background:#fdf1dc;color:#b7791f}.p3{background:#fbe5e3;color:#c0392b}</style>';
var TH = '', TD = '', TDN = 'class="n"';
function tabla_(head, rows, numFrom) {
  return '<table class="t" cellspacing="0" cellpadding="0">' +
    '<tr>' + head.map(function (h, i) { return '<th' + (i >= numFrom ? ' class="n"' : '') + '>' + h + '</th>'; }).join('') + '</tr>' +
    rows.map(function (r) { return '<tr>' + (r._grp ? '<td colspan="' + head.length + '" class="g">' + r[0] + '</td>' : r.map(function (c, i) { return '<td' + (i >= numFrom ? ' class="n"' : '') + '>' + c + '</td>'; }).join('')) + '</tr>'; }).join('') + '</table>';
}
function grp_(t) { var a = [t]; a._grp = true; return a; }
function h2_(t, sub) { return '<h3 style="color:#203f68;font-size:15px;margin:22px 0 4px;border-bottom:2px solid #203f68;padding-bottom:3px">' + t + '</h3>' + (sub ? '<div style="font-size:11.5px;color:#5b7087;margin-bottom:4px">' + sub + '</div>' : ''); }
function kpiBox_(t, v, s) { return '<td style="padding:4px;width:25%"><div style="border:1px solid #d3deec;border-radius:10px;padding:10px 12px;background:#fff"><div style="font-size:10.5px;color:#5b7087;text-transform:uppercase;font-weight:bold">' + t + '</div><div style="font-size:20px;font-weight:bold;color:#101c2a;margin:4px 0 2px">' + v + '</div><div style="font-size:11px;color:#5b7087">' + (s || '') + '</div></div></td>'; }

function reporte_(empName, so, si, ctx) {
  var ms = so.months, nm = ms.length, L = nm - 1, datosAl = ctx.datosAl, P = proyFactorFor(ms[L], datosAl), M = mLabel(ms[L]), M1 = mLabel(ms[L - 1] || '');
  var A = aggSO(so.rows, null, nm), hoy = todayIso_(), fecha = datosAl.split('-').reverse().join('/');
  var eFull = peEmpIndex(ctx.soFull, empName), hojas = [];
  var html = MAIL_CSS + '<div style="font-family:Arial,Helvetica,sans-serif;color:#101c2a;max-width:820px">' +
    '<div style="background:#203f68;color:#fff;padding:14px 18px;border-radius:10px"><div style="font-size:11px;letter-spacing:1px;opacity:.8">AGENTE DE VENTAS &middot; CCU</div><div style="font-size:19px;font-weight:bold">' + esc_(empName) + '</div><div style="font-size:12px;opacity:.85">Reporte semanal &middot; datos al ' + fecha + (P > 1 ? ' &middot; ' + M + ' en curso, proyectado por dias habiles' : '') + '</div></div>';

  /* 1. Resumen */
  html += h2_('1. Resumen ' + M);
  html += '<table cellspacing="0" cellpadding="0" style="width:100%"><tr>' +
    kpiBox_('HL ' + M + (P > 1 ? ' proy.' : ''), n1_(A.hl[L] * P), 'vs ' + M1 + ': ' + vr_(A.hl[L] * P, A.hl[L - 1])) +
    kpiBox_('Clientes con compra', n0_(A.buy[L].size), 'vs ' + M1 + ': ' + vr_(A.buy[L].size, A.buy[L - 1] ? A.buy[L - 1].size : 0)) +
    kpiBox_('Cobertura de cartera', pc_(A.buy[L].size / A.cart.size), n0_(A.cart.size) + ' clientes en el trimestre') +
    kpiBox_('Sin compra este mes', n0_(A.sinCompra), 'compraron en ' + M1 + ' y todavia no') + '</tr><tr>' +
    kpiBox_('Convivencia cerv + agua', pc_(A.conv[L]), M1 + ': ' + pc_(A.conv[L - 1])) +
    kpiBox_('Importe ' + M, '$ ' + n0_(A.imp[L] / 1e6) + ' M', 'vs ' + M1 + ': ' + vr_(A.imp[L], A.imp[L - 1])) +
    kpiBox_('Bonificacion', pc_(A.imp[L] ? A.bon[L] / A.imp[L] : null), 'sobre importe') +
    kpiBox_('HL ' + M1, n1_(A.hl[L - 1]), 'mes cerrado') + '</tr></table>';

  /* 2. KPI */
  if (ctx.K && eFull >= 0) {
    var K = ctx.K, R = K.rows(eFull, ''), S0 = K.score(R);
    html += h2_('2. KPI ' + M, 'Esquema ' + esc_(kpiEsquema(ms[L]).nombre) + '. Puntaje sobre 1,00 con los pesos del KPI. % = alcance / objetivo con tope 100%. Objetivo: ' + (K.cfg.modo === 'prom' ? 'promedio del trimestre' + (+K.cfg.inc ? ' + ' + K.cfg.inc + '%' : '') : 'objetivo general abierto por peso') + ', con los ajustes cargados.');
    html += '<table cellspacing="0" cellpadding="0" style="width:100%"><tr>' + kpiBox_('Puntaje', n2_(S0.t), 'sobre 1,00') + kpiBox_('Sobre lo medido', pc_(S0.w ? S0.t / S0.w : null), 'indicadores medidos: ' + pc_(S0.w) + ' del peso') +
      KPI_CATS.filter(function (c) { return c.w > 0; }).slice(0, 2).map(function (c) { var p = R.filter(function (r) { return r.d.c === c.k; }).reduce(function (s, r) { return s + (r.pts || 0); }, 0); return kpiBox_(c.l, pc_(p / c.w), n2_(p) + ' de ' + n2_(c.w)); }).join('') + '</tr></table>';
    var kr = [];
    KPI_CATS.forEach(function (c) {
      var rs = R.filter(function (r) { return r.d.c === c.k; }); if (!rs.length) return;
      kr.push(grp_(esc_(c.l) + (c.w ? ' &middot; peso ' + pc_(c.w) + ' &middot; ' + n2_(rs.reduce(function (s, r) { return s + (r.pts || 0); }, 0)) + ' puntos' : '')));
      rs.forEach(function (r) {
        var f = function (v) { return v == null ? '-' : r.d.t === 'hl' ? n1_(v) : (r.d.agg === 'avg' && v <= 1.5 ? pc_(v) : n0_(v)); };
        kr.push([esc_(r.d.l), f(r.obj), '<b>' + f(r.alc) + '</b>', r.proy != null ? n1_(r.proy) : '', f(r.prev), pcTag_(r.pct), r.peso ? n2_(r.pts) : '-', r.obj && r.alc != null && r.alc < r.obj ? '<span class="r">' + f(r.obj - r.alc) + '</span>' : (r.obj ? '<span class="v">OK</span>' : '')]);
        if (r.d.id === 'conv_ag') kr.push(['<span style="color:#5b7087">Convivencia (cerveza y agua / cerveza)</span>', '', '<b>' + n0_(r.both) + '</b>', '', '', '', '', '']);
      });
    });
    html += tabla_(['Indicador', 'Objetivo', 'Alcance', 'Proy.', M1, '%', 'Puntos', 'Falta'], kr, 1);
    /* variable a cobrar */
    var vv = (K.cfg.var || {})[ctx.soFull.emps[eFull]] || {}, tz = K.cfg.tasas || { cz: 2.5, ag: 2 };
    if (vv.cz != null || vv.ag != null) {
      var vcz = vv.cz != null ? vv.cz * tz.cz / 100 : 0, vag = vv.ag != null ? vv.ag * tz.ag / 100 : 0, v100 = vcz + vag;
      html += '<div style="font-weight:bold;margin-top:6px">Variable a cobrar</div>' + tabla_(['Concepto', 'Sell in con impuestos', 'Tasa', 'Al 100%'], [
        ['Cerveza', vv.cz != null ? '$ ' + n0_(vv.cz) : '-', n1_(tz.cz) + '%', '$ ' + n0_(vcz)], ['Aguas', vv.ag != null ? '$ ' + n0_(vv.ag) : '-', n1_(tz.ag) + '%', '$ ' + n0_(vag)],
        ['<b>Total al 100%</b>', '', '', '<b>$ ' + n0_(v100) + '</b>'], ['<b>A cobrar con el puntaje ' + n2_(S0.t) + '</b>', '', '', '<b class="v">$ ' + n0_(v100 * S0.t) + '</b>'], ['Queda en la mesa', '', '', '<span class="r">$ ' + n0_(v100 * (1 - S0.t)) + '</span>']], 1);
    }
    /* puntaje por vendedor */
    var vks = Object.keys(ctx.soFull.vends).filter(function (vk) { return ctx.soFull.vends[vk].e === eFull && K.M[L].v[vk]; });
    var vr = vks.map(function (vk) { var s = K.score(K.rows(eFull, vk)); return { n: ctx.soFull.vends[vk].name, t: s.t, w: s.w }; }).sort(function (a, b) { return (b.w ? b.t / b.w : 0) - (a.w ? a.t / a.w : 0); });
    html += '<div style="font-weight:bold;margin-top:6px">Puntaje por vendedor <span style="font-weight:normal;color:#5b7087;font-size:11.5px">(sin los indicadores manuales, que se cargan por distribuidor)</span></div>' +
      tabla_(['Vendedor', 'Puntaje', 'Peso medido', 'Sobre lo medido'], vr.map(function (v) { return [esc_(v.n), n2_(v.t), pc_(v.w), pcTag_(v.w ? v.t / v.w : null)]; }), 1);
    /* faltantes de cada indicador de compradores para el adjunto */
    var cnt = KPI_DEFS.filter(function (d) { return d.t === 'fam' || d.t === 'cc' || d.t === 'plan'; }), base = null;
    if (ctx.planRes) { base = {}; ctx.planRes.forEach(function (p) { if (p.ck && p.acepta) base[p.ck] = 1; }); }
    var ft = [['Indicador', 'Vendedor', 'Cod', 'Cliente', 'Localidad'].concat(ms.map(function (m) { return mLabel(m); }), ['Prioridad'])];
    cnt.forEach(function (d) {
      var lst = [];
      K.cli.forEach(function (x, ck) {
        if (x.e !== eFull || x.v[L][d.id]) return; if (d.t === 'plan' && !(base && base[ck])) return;
        var h = x.v.map(function (v) { return v[d.id] ? 1 : 0; }), antes = h.slice(0, L).some(Boolean); if (!antes) return;
        var c = ctx.soFull.clis[ck] || {}, v = ctx.soFull.vends[x.vk] || {};
        lst.push([d.l, v.name || '', c.cod || '', c.name || '', c.loc || ''].concat(h.map(function (z) { return z ? 'SI' : 'NO'; }), [h[L - 1] ? 'Recuperar' : 'Cumplio en el trimestre']));
      });
      lst.sort(function (a, b) { return (a[a.length - 1] === 'Recuperar' ? 0 : 1) - (b[b.length - 1] === 'Recuperar' ? 0 : 1) || String(a[1]).localeCompare(b[1]); });
      ft = ft.concat(lst);
    });
    if (ft.length > 1) hojas.push({ nombre: 'KPI clientes a recuperar', filas: ft });
    html += '<div style="font-size:11.5px;color:#5b7087">En el Excel adjunto (solapa "KPI clientes a recuperar") van, para cada indicador de compradores, los clientes que cumplieron en el trimestre y en ' + M + ' todavia no.</div>';
  }

  /* 3. Objetivos por marca (sell in) */
  if (ctx.OA) {
    var cp = ctx.OA.alloc.comps.filter(function (c) { return sameEmp(c.emp, empName); })[0];
    if (cp) {
      var Ps = proyFactorFor(ctx.OA.alloc.ym, datosAl), orows = [], tot = { o: 0, r: 0 };
      OBJ_GROUPS.forEach(function (G) {
        var its = ctx.OA.alloc.items.filter(function (i) { return i.g === G.g && cp.it[i.k] && (cp.it[i.k].obj > 0.05 || cp.it[i.k].real > 0); }); if (!its.length) return;
        var go = 0, gr = 0; orows.push(grp_(esc_(G.g)));
        its.forEach(function (i) { var x = cp.it[i.k], nr = x.fb; go += x.obj; if (!nr) gr += x.real || 0; if (G.sec === 'Cerveza') { tot.o += x.obj; if (!nr) tot.r += x.real || 0; }
          orows.push([esc_(i.l) + (nr ? ' <span style="color:#5b7087;font-size:10px">sin sell in</span>' : ''), n1_(x.obj), nr ? '-' : n1_(x.real), nr ? '-' : n1_((x.real || 0) * Ps), nr ? '-' : pcTag_(x.obj ? (x.real || 0) * Ps / x.obj : null)]); });
        orows.push(['<b>Total ' + esc_(G.g) + '</b>', '<b>' + n1_(go) + '</b>', '<b>' + n1_(gr) + '</b>', n1_(gr * Ps), pcTag_(go ? gr * Ps / go : null)]);
      });
      html += h2_('3. Objetivo por marca ' + mLabel(ctx.OA.alloc.ym) + ' (sell in)', 'Lo que compraste a CCU en el mes contra el objetivo de cada marca, en HL. Cerveza: objetivo ' + n1_(tot.o) + ' HL, comprado ' + n1_(tot.r) + ' HL (proyectado ' + pc_(tot.o ? tot.r * Ps / tot.o : null) + ').');
      html += tabla_(['Marca', 'Objetivo', 'Sell in', 'Proy.', '% proy.'], orows, 1);
    }
  }

  /* 4. Vendedores */
  var conv = groupBy(so.rows, 'vk'), vs = [];
  conv.forEach(function (rs, vk) { var a = aggSO(rs, null, nm), dp = depthStats(rs, nm)[L], lv = leviteStats(rs, nm)[L]; vs.push({ v: so.vends[vk], a: a, dp: dp, lv: lv }); });
  vs.sort(function (x, y) { return y.a.hl[L] - x.a.hl[L]; });
  html += h2_('4. Por vendedor', 'Categorias y marcas por PDV: promedio entre los clientes que compran (cerveza y aguas desde un six pack por marca).');
  html += tabla_(['Vendedor', 'HL ' + M1, 'HL ' + M + (P > 1 ? ' proy.' : ''), 'Var', 'CCC ' + M, 'Sin compra', 'Conviv.', 'Categ. x PDV', 'Marcas cerv.', 'Sabores Lev.'], vs.map(function (x) {
    return [esc_(x.v.name), n1_(x.a.hl[L - 1]), n1_(x.a.hl[L] * P), vr_(x.a.hl[L] * P, x.a.hl[L - 1]), n0_(x.a.buy[L].size), n0_(x.a.sinCompra), pc_(x.a.conv[L]), n2_(x.dp.cat), n2_(x.dp.marcas.CERVEZA.avg), n2_(x.lv.avg)];
  }), 1);

  /* 5. Profundidad de compra y sabores de Levite */
  var D = depthStats(so.rows, nm), LV = leviteStats(so.rows, nm);
  var dr = [['Categorias promedio por PDV'].concat(D.map(function (d) { return n2_(d.cat); }), [n0_(D[L].nCli)])]
    .concat(DEPTH_GRUPOS.map(function (G) { return ['Marcas promedio ' + G.k.toLowerCase()].concat(D.map(function (d) { return n2_(d.marcas[G.k].avg); }), [n0_(D[L].marcas[G.k].n)]); }))
    .concat([['Sabores promedio Levite'].concat(LV.map(function (d) { return n2_(d.avg); }), [n0_(LV[L].n)])]);
  html += h2_('5. Profundidad de compra por PDV');
  html += tabla_(['Indicador'].concat(ms.map(mLabel), ['PDV base ' + M]), dr, 1);
  html += '<div style="font-weight:bold;margin-top:4px">Sabores de Levite: PDV que compran cada sabor</div>' +
    tabla_(['Sabor'].concat(ms.map(mLabel), ['% de PDV Levite ' + M]), LEVITE_SABORES.map(function (sb) { return [sb].concat(LV.map(function (d) { return n0_(d.bySab[sb] || 0); }), [pc_(LV[L].n ? (LV[L].bySab[sb] || 0) / LV[L].n : null)]); }).sort(function (a, b) { return parseFloat(String(b[nm]).replace(/\./g, '')) - parseFloat(String(a[nm]).replace(/\./g, '')); }), 1);

  /* 6. Venta por marca */
  var mb = [];
  groupBy(so.rows, 'm').forEach(function (rs, m) { var a = aggSO(rs, null, nm); mb.push({ m: m, f: rs[0].f, a: a }); });
  mb.sort(function (x, y) { return y.a.hl[L] - x.a.hl[L]; });
  html += h2_('6. Venta por marca', 'Las 20 marcas de mas volumen. Var = ' + M + (P > 1 ? ' proyectado' : '') + ' contra ' + M1 + '.');
  html += tabla_(['Marca', 'Familia'].concat(ms.map(function (m) { return 'HL ' + mLabel(m); }), ['Var', 'CCC ' + M1, 'CCC ' + M]), mb.slice(0, 20).map(function (x) {
    return [esc_(x.m), esc_(x.f)].concat(x.a.hl.map(n1_), [vr_(x.a.hl[L] * P, x.a.hl[L - 1]), n0_(x.a.buy[L - 1] ? x.a.buy[L - 1].size : 0), n0_(x.a.buy[L].size)]);
  }), 2);

  /* 7. Acciones vigentes y CCU League */
  var vig = ctx.acc.filter(function (a) { return accVigenteAt(a, hoy) && (!a.emp || sameEmp(a.emp, empName)); });
  if (vig.length) {
    html += h2_('7. Acciones vigentes y CCU League');
    vig.forEach(function (a) {
      var items = accItems(a), R2 = accCompute(items, so.rows, nm), multi = items.length > 1;
      var rows = R2.it.map(function (x) { return [esc_(x.label) + (x.league ? ' <span style="color:#2f5e99;font-size:10px">LEAGUE</span>' : ''), n1_(x.hl[L - 1]), n1_(x.hl[L] * P), vr_(x.hl[L] * P, x.hl[L - 1]), n0_(x.c[L - 1].size), n0_(x.c[L].size), vr_(x.c[L].size, x.c[L - 1].size)]; });
      if (multi) {
        rows.push(['<b>Total (cumple alguno)</b>', n1_(R2.tot.hl[L - 1]), n1_(R2.tot.hl[L] * P), vr_(R2.tot.hl[L] * P, R2.tot.hl[L - 1]), n0_(R2.tot.c[L - 1].size), n0_(R2.tot.c[L].size), vr_(R2.tot.c[L].size, R2.tot.c[L - 1].size)]);
        rows.push(['<b>Combinacion (cumple todos)</b>', '', '', '', n0_(R2.combo[L - 1]), n0_(R2.combo[L]), vr_(R2.combo[L], R2.combo[L - 1])]);
      }
      var ob = [];
      if (a.objHL) ob.push('Objetivo HL: ' + n1_(R2.tot.hl[L] * P) + ' de ' + n1_(+a.objHL) + ' (' + pc_(R2.tot.hl[L] * P / a.objHL) + ')');
      if (a.objCCC) { var cc = a.objSobre === 'combo' && multi ? R2.combo[L] : R2.tot.c[L].size; ob.push('Objetivo CCC: ' + n0_(cc) + ' de ' + n0_(+a.objCCC) + ' (' + pc_(cc / a.objCCC) + ')'); }
      html += '<div style="font-weight:bold;margin-top:10px">' + esc_(a.nombre) + '</div>' + (ob.length ? '<div style="font-size:12px;color:#203f68">' + ob.join(' &middot; ') + '</div>' : '') +
        tabla_(['Marca / indicador', 'HL ' + M1, 'HL ' + M + (P > 1 ? ' proy.' : ''), 'Var', 'CCC ' + M1, 'CCC ' + M, 'Var'], rows, 1);
    });
  }

  /* 8. Plan Espacios */
  if (ctx.plan) {
    var pl = filterPlanByEmp(ctx.plan, empName);
    if (pl.clientes.length) {
      var pr = planCompute(pl, so), acp = pr.filter(function (x) { return x.acepta; }), n = acp.length;
      var cC = acp.filter(function (x) { return x.m[L].ccu; }).length, cA = acp.filter(function (x) { return x.m[L].ado; }).length;
      html += h2_('8. Plan Espacios ' + M, n + ' clientes del plan que aceptan. Sin facing ni visitas.');
      html += '<table cellspacing="0" cellpadding="0" style="width:100%"><tr>' + kpiBox_('Cumplen cerveza', n0_(cC) + ' / ' + n, pc_(n ? cC / n : null) + (L > 0 ? ' &middot; ' + M1 + ': ' + n0_(acp.filter(function (x) { return x.m[L - 1].ccu; }).length) : '')) +
        kpiBox_('Cumplen agua', n0_(cA) + ' / ' + n, pc_(n ? cA / n : null) + (L > 0 ? ' &middot; ' + M1 + ': ' + n0_(acp.filter(function (x) { return x.m[L - 1].ado; }).length) : '')) +
        kpiBox_('Cumplen los dos', n0_(acp.filter(function (x) { return x.m[L].ccu && x.m[L].ado; }).length), '') + kpiBox_('Bultos a pagar', n0_(acp.reduce(function (s, x) { return s + x.m[L].bultos; }, 0)), '7 cerveza, 5 agua') + '</tr></table>';
      html += tabla_(['Requisito', 'Grupo', 'Cumplen', '%'], PE_REQ.map(function (r) { var c = acp.filter(function (x) { return x.m[L].req[r.k]; }).length; return [r.l, r.g === 'ccu' ? 'Cerveza' : 'Agua', n0_(c), pcTag_(n ? c / n : null)]; }), 2);
      var falt = acp.filter(function (x) { return x.m[L].falta.length; }).sort(function (a, b) { return a.m[L].falta.length - b.m[L].falta.length; });
      html += '<div style="font-weight:bold">Clientes del plan y lo que les falta</div>' + tabla_(['Cliente', 'Vendedor', 'Cerveza', 'Agua', 'Le falta'], falt.map(function (x) {
        return [esc_(x.pc.name) + ' <span class="m">' + esc_(x.pc.codFull) + '</span>', esc_(x.vk && so.vends[x.vk] ? so.vends[x.vk].name : x.pc.vend), x.m[L].ccu ? 'CUMPLE' : '<span class="r">NO</span>', x.m[L].ado ? 'CUMPLE' : '<span class="r">NO</span>', esc_(x.m[L].falta.join(', '))];
      }), 9);
      var pt = [['Codigo', 'Cliente', 'Vendedor', 'Premium HL', 'Low Premium HL', 'Main HL', 'Vino Premium', 'Vino Main', 'Vino Dulce', 'Sidra', 'CERVEZA', 'Sabores Levite', 'Puras', 'Levite Cero', 'AGUA', 'Le falta']];
      acp.forEach(function (x) { var m = x.m[L]; pt.push([x.pc.codFull, x.pc.name, x.vk && so.vends[x.vk] ? so.vends[x.vk].name : x.pc.vend, Math.round(m.g.prem * 1000) / 1000, Math.round(m.g.low * 1000) / 1000, Math.round(m.g.main * 1000) / 1000, m.req.vp ? 'SI' : 'NO', m.req.vm ? 'SI' : 'NO', m.req.vd ? 'SI' : 'NO', m.req.sd ? 'SI' : 'NO', m.ccu ? 'CUMPLE' : 'NO CUMPLE', m.sab.length, m.puras.length, m.req.l0 ? 'SI' : 'NO', m.ado ? 'CUMPLE' : 'NO CUMPLE', m.falta.join(', ')]); });
      hojas.push({ nombre: 'Plan Espacios', filas: pt });
    }
  }

  /* 9. Sell in */
  if (si && si.depots.length) {
    var SL = si.months.length - 1;
    html += h2_('9. Sell in: marcas sin compra (' + si.months.map(mLabel).join(' - ') + ')');
    si.depots.forEach(function (d) {
      var warn = [], bad = [];
      si.brands.forEach(function (b) { var s = siStatus(d, b, SL); if (s === 'warn') warn.push(b); else if (s === 'bad') bad.push(b); });
      html += '<div style="margin:6px 0 10px;font-size:12px"><b>Deposito ' + esc_(d.code + ' - ' + d.addr) + '</b><br>' +
        '<span style="color:#b7791f;font-weight:bold">Sin compra en ' + mLabel(si.months[SL]) + ':</span> ' + (warn.length ? esc_(warn.join(', ')) : 'ninguna') + '<br>' +
        '<span style="color:#c0392b;font-weight:bold">Sin compra en el trimestre:</span> ' + (bad.length ? esc_(bad.join(', ')) : 'ninguna') + '</div>';
    });
  }

  /* 10. Clientes sin compra */
  var cs = clientStats(so, so.rows), sin1 = cs.filter(function (c) { return c.est === 'sin1'; }).sort(function (a, b) { return b.hl[L - 1] - a.hl[L - 1]; });
  html += h2_('10. Clientes sin compra en ' + M + ' (compraron en ' + M1 + ')');
  html += tabla_(['Cliente', 'Vendedor', 'Localidad', 'HL ' + M1], sin1.slice(0, 15).map(function (c) { return [esc_(c.c.name) + ' <span class="m">' + esc_(c.c.cod) + '</span>', esc_(c.v.name), esc_(c.c.loc), n1_(c.hl[L - 1])]; }), 3);
  html += '<div style="font-size:12px;color:#5b7087">' + (sin1.length > 15 ? 'Se muestran los 15 de mas volumen de ' + sin1.length + '. ' : '') + 'La lista completa por vendedor va en el Excel adjunto.</div>';
  html += '<div style="font-size:11px;color:#9aa3b2;margin-top:18px">Mail automatico del Agente de Ventas. Clientes con compra: cerveza y aguas desde un six pack.</div></div>';

  var lista = cs.filter(function (c) { return c.est === 'sin1' || c.est === 'sin2'; }).sort(function (a, b) { return a.v.name.localeCompare(b.v.name) || b.hl[L - 1] - a.hl[L - 1]; });
  var tab = [['Vendedor', 'Cod', 'Cliente', 'Localidad', 'Ramo'].concat(ms.map(function (m) { return 'HL ' + mLabel(m); }), ['Estado'])];
  lista.forEach(function (c) { tab.push([c.v.name, c.c.cod, c.c.name, c.c.loc, c.c.ramo].concat(c.hl.map(function (x) { return Math.round(x * 100) / 100; }), [c.est === 'sin1' ? 'Sin compra este mes' : 'Sin compra hace 2+ meses'])); });
  hojas.unshift({ nombre: 'Clientes sin compra', filas: tab });
  var nombre = 'Agente de Ventas ' + empName + ' ' + fecha.replace(/\//g, '-');
  var adj = []; try { adj.push(xlsx_(nombre, hojas)); } catch (e) { hojas.forEach(function (hh) { adj.push(Utilities.newBlob('﻿' + hh.filas.map(function (r) { return r.map(function (x) { return '"' + String(x).replace(/"/g, '""') + '"'; }).join(';'); }).join('\r\n'), 'text/csv', hh.nombre + '.csv')); }); }
  return { asunto: 'Agente de Ventas | ' + empName + ' | datos al ' + fecha, html: html, texto: 'Reporte semanal de ' + empName + '. Abrilo en un cliente de correo que muestre HTML.', adjuntos: adj };
}
/* Excel con una solapa por tema */
function xlsx_(nombre, hojas) {
  var ss = SpreadsheetApp.create(nombre);
  hojas.forEach(function (h, i) {
    var sh = i === 0 ? ss.getSheets()[0].setName(h.nombre) : ss.insertSheet(h.nombre);
    if (!h.filas.length) return;
    sh.getRange(1, 1, h.filas.length, h.filas[0].length).setValues(h.filas);
    sh.getRange(1, 1, 1, h.filas[0].length).setFontWeight('bold').setBackground('#e9eff7'); sh.setFrozenRows(1);
  });
  SpreadsheetApp.flush();
  var blob = UrlFetchApp.fetch('https://docs.google.com/spreadsheets/d/' + ss.getId() + '/export?format=xlsx', { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() } }).getBlob().setName(nombre + '.xlsx');
  DriveApp.getFileById(ss.getId()).setTrashed(true);
  return blob;
}

/* ---------- Diagnostico: ejecutar desde el editor si el tablero no carga los datos ---------- */
function diagnostico() {
  Logger.log('Zona horaria: ' + TZ_() + ' | carpeta: ' + (P_().getProperty('FOLDER_ID') || 'FALTA SETUP'));
  ['so', 'si', 'plan', 'obj'].forEach(function (k) {
    try { var f = archivo_(k); Logger.log(k + ': ' + (f ? Math.round(f.getSize() / 1024) + ' KB' : 'no cargado')); }
    catch (e) { Logger.log(k + ': ERROR ' + e.message); }
  });
  CacheService.getScriptCache().put('tok_diag', JSON.stringify({ user: 'diag', rol: 'ADMIN', emp: '' }), 600);
  var t0 = Date.now(), out;
  try { out = rutaGet_({ action: 'data', t: 'diag' }); Logger.log('partes: ' + JSON.stringify(out.parts)); } catch (e) { Logger.log('data ERROR: ' + e.message); return; }
  var t1 = Date.now(), pt = rutaGet_({ action: 'part', t: 'diag', k: 'so', i: 0, d: '1' }); Logger.log('parte so 0: ok=' + pt.ok + ' | ' + (Date.now() - t1) + ' ms');
  Logger.log('data ok=' + out.ok + (out.error ? ' error=' + out.error : '') + ' | ' + (Date.now() - t0) + ' ms | respuesta ' + Math.round(JSON.stringify(out).length / 1024) + ' KB');
}
