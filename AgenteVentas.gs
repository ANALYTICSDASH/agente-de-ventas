/* ===== MOTOR DE CALCULO (compartido entre el tablero HTML y el Apps Script) ===== */
var MES = ['Ene','Feb','Mar','Abr','May','Jun','Jul','Ago','Sep','Oct','Nov','Dic'];
function mLabel(ym) { ym = String(ym || ''); return ym.length < 6 ? '' : MES[+ym.slice(4, 6) - 1] + ' ' + ym.slice(2, 4); }
function norm(s) { return String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim(); }
var BRAND_ALIAS = { 'AMSTEL LAGER': 'AMSTEL', 'GROLSCH OTROS': 'GROLSCH' };
function brandKey(s) { var k = norm(s); return BRAND_ALIAS[k] || k; }
var EMP_STOP = ['SA', 'S', 'A', 'SRL', 'SAS', 'Y', 'CIA', 'HNOS', 'HERMANOS'];
function empTokens(s) { return norm(s).split(' ').filter(function (t) { return t && EMP_STOP.indexOf(t) < 0; }); }
function sameEmp(a, b) {
  var A = empTokens(a), B = empTokens(b); if (!A.length || !B.length) return false;
  var s = A.length <= B.length ? A : B, l = A.length <= B.length ? B : A;
  return s.every(function (t) { return l.indexOf(t) >= 0; });
}
var BEER = 'CERVEZA', WATERS = ['AGUA MINERAL', 'AGUA SABORIZADA'];
/* Cliente con compra: en cerveza tiene que llevar al menos el equivalente a un six pack de 473 cc (0,02838 HL)
   y en aguas un six pack de 500 cc (0,03 HL), sumando lo del mes. El resto de las familias cuenta con cualquier compra. */
var UMBRAL_CERVEZA_HL = 6 * 0.473 / 100, UMBRAL_AGUA_HL = 6 * 0.5 / 100, UMBRAL_TOL = 0.995;
function famGroup(f) { return f === BEER ? 'c' : (WATERS.indexOf(f) >= 0 ? 'a' : 'o'); }
function newAcum() { return { c: 0, a: 0, o: false, any: false }; }
function sumAcum(m, r, k) { var g = famGroup(r.f); m.any = true; if (g === 'c') m.c += r.q[k]; else if (g === 'a') m.a += r.q[k]; else m.o = true; }
function okBeer(m) { return m.c >= UMBRAL_CERVEZA_HL * UMBRAL_TOL; }
function okWater(m) { return m.a >= UMBRAL_AGUA_HL * UMBRAL_TOL; }
function isBuyer(m) { return !!m && (okBeer(m) || okWater(m) || m.o); }
function cliMonth(rows, nm) {
  var M = []; for (var k = 0; k < nm; k++) M.push(new Map());
  rows.forEach(function (r) { for (var k = 0; k < nm; k++) { if (!r.h[k]) continue; var m = M[k].get(r.ck); if (!m) { m = newAcum(); M[k].set(r.ck, m); } sumAcum(m, r, k); } });
  return M;
}

/* Indicadores CCU League. Cada condicion: m = marca, d = palabras que tiene que tener la descripcion del articulo.
   El cliente cumple el indicador en el mes si cumple TODAS las condiciones (convivencia). */
var LEAGUE = [
  { id: 'MILLER', l: 'MILLER', all: [{ m: 'MILLER' }] },
  { id: 'REMIX', l: 'SCHNEIDER REMIX', all: [{ m: 'SCHNEIDER', d: ['REMIX'] }] },
  { id: 'SNR_AMS', l: 'CONV. SCHNEIDER+AMSTEL', all: [{ m: 'SCHNEIDER' }, { m: 'AMSTEL' }] },
  { id: 'GROLSCH', l: 'GROLSCH', all: [{ m: 'GROLSCH' }] },
  { id: 'FULL', l: 'FULL SPORT', all: [{ m: 'FULL SPORT' }] },
  { id: 'VILLA_LEV', l: 'CONV. VILLAVICENCIO+LEVITE', all: [{ m: 'VILLAVICENCIO' }, { m: 'LEVITE' }] },
  { id: 'COLON_CELIA', l: 'CONV. COLON+LA CELIA', all: [{ m: 'COLON' }, { m: 'LA CELIA' }] },
  { id: 'SPRITZ', l: '1888 SPRITZ', all: [{ d: ['1888', 'SPRITZ'] }] },
  { id: 'STONES', l: 'STONES', all: [{ m: 'STONES' }] }
];
function leagueById(id) { for (var i = 0; i < LEAGUE.length; i++) if (LEAGUE[i].id === id) return LEAGUE[i]; return null; }
function accItems(a) { return a.items && a.items.length ? a.items : (a.marcas || []).map(function (m) { return { t: 'm', v: m }; }); }
function itemLabel(it) { if (it.t === 'l') { var L = leagueById(it.v); return L ? L.l : it.v; } return it.v; }
function compileItems(items) {
  return items.map(function (it) {
    var conds = it.t === 'l' ? ((leagueById(it.v) || {}).all || []) : [{ m: it.v }];
    return { label: itemLabel(it), league: it.t === 'l', conds: conds.map(function (c) { return { bk: c.m ? brandKey(c.m) : null, d: c.d ? c.d.map(norm) : null }; }) };
  });
}
function condMatch(r, c) {
  if (c.bk && r.bk !== c.bk) return false;
  if (c.d) for (var i = 0; i < c.d.length; i++) if (r.nd.indexOf(c.d[i]) < 0) return false;
  return true;
}
function zeros(n) { var a = []; for (var i = 0; i < n; i++) a.push(0); return a; }
function sets(n) { var a = []; for (var i = 0; i < n; i++) a.push(new Set()); return a; }

/* Datos compactos <-> filas */
function packSO(so) {
  return { months: so.months, emps: so.emps, vends: so.vends, clis: so.clis,
    rows: so.rows.map(function (r) { return [r.e, r.ck, r.vk, r.f, r.m, r.a, r.ad, r.q, r.i, r.b, r.h]; }) };
}
function unpackSO(p) {
  var rows = p.rows.map(function (x) { return { e: x[0], ck: x[1], vk: x[2], f: x[3], m: x[4], a: x[5], ad: x[6], q: x[7], i: x[8], b: x[9], h: x[10] }; });
  var so = { months: p.months, emps: p.emps, vends: p.vends, clis: p.clis, rows: rows };
  prepRows(so); return so;
}
function prepRows(so) { so.rows.forEach(function (r) { if (r.bk == null) { r.bk = brandKey(r.m); r.nd = norm(r.ad); } }); }

/* Recorta el sell out / sell in a un distribuidor (para logins de distribuidor y mails) */
function filterSOByEmp(so, empName) {
  var keep = {}, emps = [], map = {};
  so.emps.forEach(function (e, i) { if (sameEmp(e, empName)) { map[i] = emps.length; emps.push(e); keep[i] = true; } });
  var rows = [], vends = {}, clis = {};
  so.rows.forEach(function (r) {
    if (!keep[r.e]) return;
    var e = map[r.e], ck = e + '|' + r.ck.split('|').slice(1).join('|'), vk = e + '|' + r.vk.split('|').slice(1).join('|');
    if (!vends[vk]) { var v = so.vends[r.vk]; vends[vk] = { e: e, cod: v.cod, name: v.name }; }
    if (!clis[ck]) { var c = so.clis[r.ck]; clis[ck] = { e: e, cod: c.cod, name: c.name, ramo: c.ramo, loc: c.loc }; }
    var n = {}; for (var k in r) n[k] = r[k]; n.e = e; n.ck = ck; n.vk = vk; rows.push(n);
  });
  return { months: so.months, emps: emps, vends: vends, clis: clis, rows: rows };
}
function filterSIByEmp(si, empName) {
  return { months: si.months, brands: si.brands, depots: si.depots.filter(function (d) { return sameEmp(d.emp, empName); }) };
}

/* Proyeccion del mes en curso por dias habiles (lunes a sabado) */
function habiles(y, m, hasta) { var n = 0, last = new Date(y, m, 0).getDate(); for (var d = 1; d <= Math.min(last, hasta); d++) if (new Date(y, m - 1, d).getDay() !== 0) n++; return n; }
function proyFactorFor(ym, datosAl) {
  if (!ym || !datosAl) return 1;
  var p = String(datosAl).split('-').map(Number), y = p[0], m = p[1], d = p[2];
  if (String(y) + String(m).padStart(2, '0') !== String(ym)) return 1;
  var tot = habiles(y, m, 31), el = habiles(y, m, d);
  return el > 0 && el < tot ? tot / el : 1;
}

/* Agregado general: HL, importe, bonif, clientes con compra, cartera, convivencia, sin compra */
function aggSO(rows, convRows, nm) {
  var A = { hl: zeros(nm), imp: zeros(nm), bon: zeros(nm), buy: sets(nm), cart: new Set(), conv: [], beer: [] };
  rows.forEach(function (r) { A.cart.add(r.ck); for (var k = 0; k < nm; k++) { if (!r.h[k]) continue; A.hl[k] += r.q[k]; A.imp[k] += r.i[k]; A.bon[k] += r.b[k]; } });
  var M = cliMonth(rows, nm);
  for (var k = 0; k < nm; k++) M[k].forEach(function (m, ck) { if (isBuyer(m)) A.buy[k].add(ck); });
  var C = convRows ? cliMonth(convRows, nm) : M;
  for (var k2 = 0; k2 < nm; k2++) {
    var be = 0, both = 0;
    C[k2].forEach(function (m) { if (okBeer(m)) { be++; if (okWater(m)) both++; } });
    A.conv.push(be ? both / be : null); A.beer.push(be);
  }
  var L = nm - 1;
  A.sinCompra = L > 0 ? Array.from(A.buy[L - 1]).filter(function (c) { return !A.buy[L].has(c); }).length : 0;
  return A;
}
function groupBy(rows, key) { var g = new Map(); rows.forEach(function (r) { var k = r[key], a = g.get(k); if (!a) { a = []; g.set(k, a); } a.push(r); }); return g; }

/* Estado de cada cliente en el trimestre */
function clientStats(so, rows) {
  var nm = so.months.length, L = nm - 1, out = [];
  groupBy(rows, 'ck').forEach(function (rs, ck) {
    var hl = zeros(nm), has = [], beer = [], water = [], vk = rs[0].vk, ac = [];
    for (var k = 0; k < nm; k++) ac.push(newAcum());
    rs.forEach(function (r) { for (var k = 0; k < nm; k++) { if (!r.h[k]) continue; hl[k] += r.q[k]; sumAcum(ac[k], r, k); } });
    for (var k1 = 0; k1 < nm; k1++) { has.push(isBuyer(ac[k1])); beer.push(okBeer(ac[k1])); water.push(okWater(ac[k1])); }
    var est;
    if (has[L]) est = (L > 0 && !has.slice(0, L).some(Boolean)) ? 'nuevo' : 'activo';
    else if (L > 0 && has[L - 1]) est = 'sin1'; else est = 'sin2';
    out.push({ ck: ck, c: so.clis[ck], vk: vk, v: so.vends[vk], hl: hl, has: has, beer: beer, water: water, est: est, tot: hl.reduce(function (a, b) { return a + b; }, 0) });
  });
  return out;
}

/* Calculo de una accion: por item (marca o indicador League), total (cumple alguno) y combinacion (cumple todos) */
function accCompute(items, rows, nm) {
  var C = compileItems(items), n = C.length;
  var it = C.map(function (c) { return { label: c.label, league: c.league, hl: zeros(nm), c: sets(nm) }; });
  var tot = { hl: zeros(nm), c: sets(nm) }, combo = zeros(nm), cart = new Set(), st = [];
  for (var k = 0; k < nm; k++) st.push(new Map());
  rows.forEach(function (r) {
    cart.add(r.ck);
    var hits = null;
    for (var j = 0; j < n; j++) { var cs = C[j].conds; for (var q = 0; q < cs.length; q++) if (condMatch(r, cs[q])) (hits || (hits = [])).push([j, q]); }
    if (!hits) return;
    for (var k = 0; k < nm; k++) {
      if (!r.h[k]) continue;
      var m = st[k].get(r.ck);
      if (!m) { m = { sat: C.map(function (c) { return c.conds.map(function () { return newAcum(); }); }), hl: zeros(n) }; st[k].set(r.ck, m); }
      var seen = {};
      hits.forEach(function (h) { sumAcum(m.sat[h[0]][h[1]], r, k); if (!seen[h[0]]) { seen[h[0]] = 1; it[h[0]].hl[k] += r.q[k]; m.hl[h[0]] += r.q[k]; } });
      tot.hl[k] += r.q[k];
    }
  });
  for (var k2 = 0; k2 < nm; k2++) {
    st[k2].forEach(function (m, ck) {
      var all = true, any = false;
      m.met = m.sat.map(function (s) { return s.every(isBuyer); });
      m.met.forEach(function (ok, j) { if (ok) { it[j].c[k2].add(ck); any = true; } else all = false; });
      if (any) tot.c[k2].add(ck);
      if (all && n) combo[k2]++;
    });
  }
  return { it: it, tot: tot, combo: combo, cart: cart, st: st, n: n };
}
function accVigenteAt(a, today) { return (!a.desde || a.desde <= today) && (!a.hasta || a.hasta >= today); }

/* Sell in: estado de una marca en un deposito. bad = nada en el trimestre, warn = nada en el ultimo mes, ok = compro */
function siStatus(d, b, L) { var v = d.hl[b] || []; var t = v.reduce(function (a, x) { return a + x; }, 0); return t <= 0 ? 'bad' : v[L] > 0 ? 'ok' : 'warn'; }
/* ===== FIN MOTOR ===== */

/* ===== PLAN ESPACIOS (modelo de la solapa Monitor, sin facing ni visitas) ===== */
var PE_PREM = ['HEINEKEN', 'MILLER', 'WARSTEINER', 'SOL', 'KUNSTMANN', 'BLUE MOON', 'BIECKERT'];
var PE_MAIN = ['SCHNEIDER', 'AMSTEL', 'SANTA FE', 'CORDOBA', 'SALTA', 'NORTE'];
var PE_VP = ['LA CELIA', 'O 61', 'GRAFFIGNA'], PE_VM = ['COLON', 'EUGENIO BUSTOS', 'SANTA SILVIA'], PE_SD = ['SAENZ BRIONES', 'PEHUENIA', 'REAL', 'LA VICTORIA'];
var PE_SABORES = ['POMELO ROSADO', 'POMELO', 'MANZANA', 'NARANJA', 'PERA', 'LIMONADA'];
var PE_SABORES_CERO = ['POMELO', 'MANZANA', 'NARANJA'];
var PE_MIN_GRUPO_HL = 0.22;   /* 0,11 x target 2 de la solapa Resumen */
var PE_MIN_SABORES = 4, PE_BULTOS_CCU = 7, PE_BULTOS_ADO = 5;
var PE_REQ = [
  { k: 'prem', g: 'ccu', l: 'Premium' }, { k: 'low', g: 'ccu', l: 'Low Premium' }, { k: 'main', g: 'ccu', l: 'Main' },
  { k: 'vp', g: 'ccu', l: 'Vino Premium' }, { k: 'vm', g: 'ccu', l: 'Vino Main' }, { k: 'vd', g: 'ccu', l: 'Vino Dulce' }, { k: 'sd', g: 'ccu', l: 'Sidra' },
  { k: 'sab', g: 'ado', l: 'Sabores Levite' }, { k: 'puras', g: 'ado', l: 'Puras (VV + VDS)' }, { k: 'l0', g: 'ado', l: 'Levite Cero' }
];
/* Clasifica una fila del sell out en el grupo del plan. Devuelve [grupo, clave] o null. */
function peClass(r) {
  var b = r.bk, d = ' ' + r.nd + ' ';
  if (b === 'GROLSCH') return /ROJA| IPA /.test(d) ? ['low', 'GROLSCH ' + (d.indexOf(' IPA ') >= 0 ? 'IPA' : 'ROJA')] : ['prem', 'GROLSCH'];
  if (PE_PREM.indexOf(b) >= 0) return ['prem', b];
  if (b === 'IMPERIAL') return ['low', 'IMPERIAL'];
  if (b === 'SALTA CAUTIVA') return /BLEND|NEGRA/.test(d) ? null : ['low', 'SALTA CAUTIVA'];
  if (PE_MAIN.indexOf(b) >= 0) return ['main', b];
  if (b === 'COLON') return / DUL/.test(d) ? ['vd', 'COLON DULCE'] : ['vm', 'COLON'];
  if (PE_VP.indexOf(b) >= 0) return ['vp', b];
  if (PE_VM.indexOf(b) >= 0) return ['vm', b];
  if (PE_SD.indexOf(b) >= 0) return ['sd', b];
  if (b === 'LEVITE CERO') { for (var i = 0; i < PE_SABORES_CERO.length; i++) if (d.indexOf(' ' + PE_SABORES_CERO[i] + ' ') >= 0) return ['sab', PE_SABORES_CERO[i] + ' CERO']; return ['l0only', 'LEVITE CERO']; }
  if (b === 'LEVITE') { for (var j = 0; j < PE_SABORES.length; j++) if (d.indexOf(' ' + PE_SABORES[j] + ' ') >= 0) return ['sab', PE_SABORES[j]]; return null; }
  if (b === 'VILLAVICENCIO' || b === 'VILLA DEL SUR') return ['puras', b];
  return null;
}
function peEmpIndex(so, op) { for (var i = 0; i < so.emps.length; i++) if (sameEmp(so.emps[i], op)) return i; return -1; }
/* Calcula el plan para cada cliente y cada mes */
function planCompute(plan, so) {
  var nm = so.months.length, byCk = {}, out = [];
  so.rows.forEach(function (r) { (byCk[r.ck] = byCk[r.ck] || []).push(r); });
  plan.clientes.forEach(function (pc) {
    var e = peEmpIndex(so, pc.op), ck = e >= 0 ? e + '|' + pc.cod : null, rs = (ck && byCk[ck]) || [];
    var meses = [];
    for (var k = 0; k < nm; k++) {
      var g = { prem: 0, low: 0, main: 0 }, br = {}, hl = 0;
      rs.forEach(function (r) {
        if (!r.h[k]) return; hl += r.q[k];
        var c = peClass(r); if (!c) return;
        if (c[0] === 'prem' || c[0] === 'low' || c[0] === 'main') g[c[0]] += r.q[k];
        var key = c[0] + '|' + c[1]; br[key] = (br[key] || 0) + r.q[k];
        if (r.bk === 'LEVITE CERO') br['l0|LEVITE CERO'] = (br['l0|LEVITE CERO'] || 0) + r.q[k];
      });
      var pos = function (grp) { return Object.keys(br).filter(function (x) { return x.indexOf(grp + '|') === 0 && br[x] > 0; }).map(function (x) { return x.split('|')[1]; }); };
      var p = pc.pres || {};
      var vp = pos('vp'), vm = pos('vm'), vd = pos('vd'), sd = pos('sd'), sab = pos('sab'), puras = pos('puras'), l0 = (br['l0|LEVITE CERO'] || 0) > 0;
      var req = {
        prem: g.prem >= PE_MIN_GRUPO_HL * UMBRAL_TOL, low: g.low >= PE_MIN_GRUPO_HL * UMBRAL_TOL, main: g.main >= PE_MIN_GRUPO_HL * UMBRAL_TOL,
        vp: vp.length > 0 || p.vp > 0, vm: vm.length > 0 || p.vm > 0, vd: vd.length > 0 || p.vd > 0, sd: sd.length > 0 || p.sd > 0,
        sab: sab.length >= PE_MIN_SABORES, puras: puras.length >= 2, l0: l0 || p.l0 > 0
      };
      var acepta = String(pc.cond || '').trim().toUpperCase() === 'ACEPTA';
      var ccu = acepta && PE_REQ.filter(function (x) { return x.g === 'ccu'; }).every(function (x) { return req[x.k]; });
      var ado = acepta && PE_REQ.filter(function (x) { return x.g === 'ado'; }).every(function (x) { return req[x.k]; });
      meses.push({ hl: hl, g: g, vp: vp, vm: vm, vd: vd, sd: sd, sab: sab, puras: puras, l0: l0, req: req, ccu: ccu, ado: ado,
        bultos: (ccu ? PE_BULTOS_CCU : 0) + (ado ? PE_BULTOS_ADO : 0), falta: PE_REQ.filter(function (x) { return !req[x.k]; }).map(function (x) { return x.l; }) });
    }
    out.push({ pc: pc, ck: ck, e: e, vk: rs.length ? rs[0].vk : null, acepta: String(pc.cond || '').trim().toUpperCase() === 'ACEPTA', m: meses });
  });
  return out;
}
function filterPlanByEmp(plan, empName) { return { file: plan.file, clientes: plan.clientes.filter(function (c) { return sameEmp(c.op, empName); }) }; }

/* ===== OBJETIVADOR ===== */
var OBJ_GROUPS = [
  { g: 'Estrategicas', sec: 'Cerveza', items: [['Heineken'], ['Imperial'], ['Miller'], ['Schneider']] },
  { g: 'Game Changer', sec: 'Cerveza', items: [['Amstel Lager', ['AMSTEL']], ['Amstel Premium', []], ['Salta Cautiva']] },
  { g: 'Incubator', sec: 'Cerveza', items: [['Stones'], ['Grolsch'], ['Warsteiner'], ['Bieckert']] },
  { g: 'Pilares', sec: 'Cerveza', items: [['Santa Fe'], ['Salta'], ['Norte'], ['Cordoba']] },
  { g: 'Tacticas', sec: 'Cerveza', items: [['Kunstmann'], ['Blue Moon'], ['Palermo'], ['Isenbeck'], ['Iguana'], ['Dia', []]] },
  { g: 'Sidras', sec: 'Otros', items: [['1888', ['SAENZ BRIONES']], ['Real'], ['La Victoria'], ['Pehuenia']] },
  { g: 'Vinos', sec: 'Otros', items: [['Colon Varietales', ['COLON']], ['Colon Selecto', ['COLON']], ['Eugenio Bustos'], ['Graffigna'], ['La Celia'], ['O 61']] },
  { g: 'Aguas', sec: 'Otros', items: [['Villavicencio'], ['Villa del Sur'], ['Levite'], ['Levite Cero'], ['Full Sport'], ['Brio'], ['Ser']] },
  { g: 'Otros', sec: 'Otros', items: [['Pernod Ricard', []], ['Pura Frutta'], ['Licores', []], ['Pisco', []], ['Generosos', []]] }
];
function objItems() {
  var out = [];
  OBJ_GROUPS.forEach(function (G) { G.items.forEach(function (it) { out.push({ k: norm(it[0]), l: it[0], g: G.g, sec: G.sec, brands: (it[1] || [it[0]]).map(brandKey) }); }); });
  return out;
}
/* Empresas del sell in (agrupa depositos) */
function siCompanies(si) {
  var c = [];
  si.depots.forEach(function (d) { var x = c.filter(function (y) { return sameEmp(y.emp, d.emp); })[0]; if (!x) { x = { emp: d.emp, deps: [] }; c.push(x); } x.deps.push(d); });
  return c;
}
/* Abre cada objetivo de marca por empresa segun el peso de esa marca en el sell in del trimestre.
   Si la marca no tiene sell in, usa el peso total del sell in de cada empresa. */
function objAlloc(vals, si) {
  var items = objItems(), comps = siCompanies(si), L = si.months.length - 1;
  var bkMap = {}; si.brands.forEach(function (b) { (bkMap[brandKey(b)] = bkMap[brandKey(b)] || []).push(b); });
  var sumC = function (c, brands, onlyL) {
    var t = 0; c.deps.forEach(function (d) { brands.forEach(function (bk) { (bkMap[bk] || []).forEach(function (b) { var v = d.hl[b] || []; if (onlyL) t += v[L] || 0; else v.forEach(function (x) { t += x; }); }); }); }); return t;
  };
  var allBk = Object.keys(bkMap);
  var tot = comps.map(function (c) { return sumC(c, allBk); }), totAll = tot.reduce(function (a, b) { return a + b; }, 0);
  var res = comps.map(function (c) { return { emp: c.emp, deps: c.deps, peso: 0, it: {} }; });
  res.forEach(function (r, i) { r.peso = totAll ? tot[i] / totAll : 0; });
  items.forEach(function (it) {
    var v = +vals[it.k] || 0;
    var w = comps.map(function (c) { return it.brands.length ? sumC(c, it.brands) : 0; }), tw = w.reduce(function (a, b) { return a + b; }, 0);
    var fb = !tw;
    comps.forEach(function (c, i) {
      var share = fb ? (totAll ? tot[i] / totAll : 0) : w[i] / tw;
      res[i].it[it.k] = { obj: v * share, share: share, fb: fb, real: it.brands.length && !fb ? sumC(c, it.brands, true) : (it.brands.length ? sumC(c, it.brands, true) : null), sinSI: fb };
    });
  });
  /* marcas que el sell in no separa (Colon Varietales / Colon Selecto): el sell in real se reparte segun el objetivo de cada una */
  var byB = {}; items.forEach(function (it) { if (it.brands.length) { var k = it.brands.join('+'); (byB[k] = byB[k] || []).push(it); } });
  Object.keys(byB).forEach(function (k) {
    var grp = byB[k]; if (grp.length < 2) return;
    res.forEach(function (r) {
      var tot = grp.reduce(function (a, it) { return a + (r.it[it.k].obj || 0); }, 0), real = r.it[grp[0].k].real;
      grp.forEach(function (it) { r.it[it.k].real = real == null ? null : (tot ? real * r.it[it.k].obj / tot : real / grp.length); r.it[it.k].compartida = true; });
    });
  });
  return { items: items, comps: res, ym: si.months[L] };
}

/* ===== PROFUNDIDAD DE COMPRA POR PDV =====
   Marcas promedio: marcas distintas que compra cada PDV dentro de cada grupo (solo PDV que compran ese grupo).
   Categorias promedio: familias distintas que compra cada PDV (sobre los PDV con compra). */
var DEPTH_GRUPOS = [{ k: 'CERVEZA', fams: ['CERVEZA'] }, { k: 'AGUAS', fams: ['AGUA MINERAL', 'AGUA SABORIZADA'] }, { k: 'VINOS', fams: ['VINOS'] }, { k: 'SIDRA', fams: ['SIDRA'] }];
var DEPTH_CATS = ['CERVEZA', 'AGUA MINERAL', 'AGUA SABORIZADA', 'VINOS', 'SIDRA', 'SUP HIDROELEC', 'JUGOS'];
function famMin(f) { return f === BEER ? UMBRAL_CERVEZA_HL * UMBRAL_TOL : (WATERS.indexOf(f) >= 0 ? UMBRAL_AGUA_HL * UMBRAL_TOL : 1e-9); }
function depthByClient(rows, nm) {
  /* por mes: Map ck -> { fam: {total, marcas:{marca:hl}} } */
  var M = []; for (var k = 0; k < nm; k++) M.push(new Map());
  rows.forEach(function (r) {
    if (DEPTH_CATS.indexOf(r.f) < 0) return;
    for (var k = 0; k < nm; k++) {
      if (!r.h[k]) continue;
      var c = M[k].get(r.ck); if (!c) { c = {}; M[k].set(r.ck, c); }
      var f = c[r.f] || (c[r.f] = { t: 0, m: {} }); f.t += r.q[k]; f.m[r.m] = (f.m[r.m] || 0) + r.q[k];
    }
  });
  var out = [];
  for (var k2 = 0; k2 < nm; k2++) {
    var per = new Map();
    M[k2].forEach(function (c, ck) {
      var cats = DEPTH_CATS.filter(function (f) { return c[f] && c[f].t >= famMin(f); }).length;
      var marcas = {};
      DEPTH_GRUPOS.forEach(function (G) {
        var n = 0; G.fams.forEach(function (f) { if (!c[f]) return; var mn = famMin(f); Object.keys(c[f].m).forEach(function (m) { if (c[f].m[m] >= mn) n++; }); });
        marcas[G.k] = n;
      });
      per.set(ck, { cats: cats, marcas: marcas });
    });
    out.push(per);
  }
  return out;
}
function depthStats(rows, nm) {
  var D = depthByClient(rows, nm);
  return D.map(function (per) {
    var nCli = 0, sumCat = 0, dist = zeros(DEPTH_CATS.length + 1), g = {};
    DEPTH_GRUPOS.forEach(function (G) { g[G.k] = { n: 0, s: 0 }; });
    per.forEach(function (x) {
      if (x.cats > 0) { nCli++; sumCat += x.cats; dist[x.cats]++; }
      DEPTH_GRUPOS.forEach(function (G) { var m = x.marcas[G.k]; if (m > 0) { g[G.k].n++; g[G.k].s += m; } });
    });
    var marcas = {}; DEPTH_GRUPOS.forEach(function (G) { marcas[G.k] = { avg: g[G.k].n ? g[G.k].s / g[G.k].n : null, n: g[G.k].n }; });
    return { cat: nCli ? sumCat / nCli : null, nCli: nCli, dist: dist, marcas: marcas, per: per };
  });
}


/* ===== SABORES DE LEVITE (tabla de Matias: descripcion del articulo -> sabor) =====
   Si aparece un SKU nuevo que no esta en la tabla, el sabor se saca de la descripcion. */
var LEVITE_SABOR_SKU = {
"LEVITE LIMONADA 1500CC X6": "LIMONADA",
"LEVITE LIMONADA 500 CC X12": "LIMONADA",
"LEVITE CERO MANZANA SG 500CC 1 X 12": "MANZANA CERO",
"LEVITE MANZANA SG 1500CC F 1 X 6": "MANZANA",
"LEVITE MANZANA SG 2250CC F 1 X 6": "MANZANA",
"LEVITE MANZANA SG 500CC 1 X 12": "MANZANA",
"LEVITE NARANJA SG 1500CC F 1 X 6": "NARANJA",
"LEVITE NARANJA SG 500CC 1 X 12": "NARANJA",
"LEVITE NARANJA SG 2250CC F 1 X 6": "NARANJA",
"LEVITE CERO NARANJA SG 1500CC F 1 X 6": "NARANJA CERO",
"LEVITE CERO NARANJA SG 500CC 1 X 12": "NARANJA CERO",
"LEVITE PERA SG 1500CC F 1 X 6": "PERA",
"LEVITE PERA SG 500CC 1 X 12": "PERA",
"LEVITE POMELO SG 1500CC F 1 X 6": "POMELO",
"LEVITE POMELO SG 500CC 1 X 12": "POMELO",
"LEVITE POMELO SG 2250CC F 1 X 6": "POMELO",
"LEVITE CERO POMELO SG 1500CC F 1 X 6": "POMELO CERO",
"LEVITE CERO POMELO SG 1500CC F BE X6": "POMELO CERO",
"LEVITE CERO POMELO SG 500 CC BE X12": "POMELO CERO",
"LEVITE CERO POMELO SG 500CC 1 X 12": "POMELO CERO",
"LEVITE POMELO ROSADO 1500CC": "POMELO ROSADO",
"LEVITE POMELO ROSADO 500CC": "POMELO ROSADO",
"LEVITE POMELO 500CC AL X6": "POMELO",
"LEVITE CERO POMELO SG 2250CC F 1 X 6": "POMELO CERO",
"LEVITE CERO NARANJA SG 2250CC F 1 X 6": "NARANJA CERO",
"LEVITE PERA 500CC AL X6": "PERA",
"LEVITE NARANJA 500CC AL X6": "NARANJA",
"LEVITE MANZANA 500CC AL X6": "MANZANA",
"LEVITE POMELO ROSADO 500CC BE X6": "POMELO ROSADO",
"LEVITE LIMONADA 500CC BE X6": "LIMONADA",
"LEVITE POMELO ROSADO 2250CC": "POMELO ROSADO",
"LEVITE LIMONADA 2250CC X6": "LIMONADA",
"LEVITE CERO MANZANA SG 1500CC F 1 X 6": "MANZANA CERO",
"LEVITE MANZANA SG 500CC NEW BE X12": "MANZANA",
"LEVITE PERA SG 500CC NEW BE X12": "PERA",
"LEVITE CERO POMELO 500CC AL X6": "POMELO CERO",
"LEVITE MANZANA SG 2250CC F BE X6": "MANZANA",
"LEVITE NARANJA SG 500CC NEW BE X12": "NARANJA",
"LEVITE CERO MANZANA SG 2250CC F 1 X 6": "MANZANA",
"LEVITE NARANJA SG 2250CC F BE X6": "NARANJA",
"LEVITE CERO MANZANA 500CC AL X6": "MANZANA CERO",
"LEVITE MANZANA SG 1500CC F BE X6": "MANZANA",
"LEVITE PERA SG 1500CC F BE X6": "PERA",
"LEVITE NARANJA SG 1500CC F BE X6": "NARANJA",
"LEVITE LIMONADA 1500CC X1": "LIMONADA",
"LEVITE CERO MANZANA SG 1500CC F BE X6": "MANZANA"
};
var LEVITE_SABORES = ['LIMONADA', 'MANZANA', 'NARANJA', 'PERA', 'POMELO', 'POMELO ROSADO', 'MANZANA CERO', 'NARANJA CERO', 'POMELO CERO'];
function levSabor(r) {
  if (r.bk !== 'LEVITE' && r.bk !== 'LEVITE CERO') return null;
  var t = LEVITE_SABOR_SKU[r.nd]; if (t) return t;
  var d = ' ' + r.nd + ' ', cero = r.bk === 'LEVITE CERO' || d.indexOf(' CERO ') >= 0, f = null;
  ['POMELO ROSADO', 'POMELO', 'MANZANA', 'NARANJA', 'PERA', 'LIMONADA'].some(function (x) { if (d.indexOf(' ' + x + ' ') >= 0) { f = x; return true; } return false; });
  if (!f) return null;
  return cero && f !== 'POMELO ROSADO' && f !== 'LIMONADA' ? f + ' CERO' : f;
}
/* Sabores distintos por PDV y mes (cada sabor cuenta desde un six pack de 500 cc, igual que las aguas) */
function leviteStats(rows, nm) {
  var M = []; for (var k = 0; k < nm; k++) M.push(new Map());
  rows.forEach(function (r) {
    var s = levSabor(r); if (!s) return;
    for (var k = 0; k < nm; k++) { if (!r.h[k]) continue; var c = M[k].get(r.ck); if (!c) { c = {}; M[k].set(r.ck, c); } c[s] = (c[s] || 0) + r.q[k]; }
  });
  var mn = UMBRAL_AGUA_HL * UMBRAL_TOL;
  return M.map(function (mp) {
    var per = new Map(), n = 0, sum = 0, dist = zeros(LEVITE_SABORES.length + 1), bySab = {};
    LEVITE_SABORES.forEach(function (s) { bySab[s] = 0; });
    mp.forEach(function (c, ck) {
      var ss = Object.keys(c).filter(function (s) { return c[s] >= mn; });
      per.set(ck, ss);
      if (ss.length) { n++; sum += ss.length; dist[Math.min(ss.length, LEVITE_SABORES.length)]++; ss.forEach(function (s) { bySab[s] = (bySab[s] || 0) + 1; }); }
    });
    return { avg: n ? sum / n : null, n: n, dist: dist, bySab: bySab, per: per };
  });
}

/* ===== KPI (modelo del Excel KPI: % = alcance/objetivo con tope 100%, puntos = % x peso indicador x peso categoria) ===== */
var KPI_CATS_V1 = [
  { k: 'VOL', l: 'Volumen', w: 0.25 }, { k: 'CONV', l: 'Convivencia', w: 0.12 }, { k: 'CC', l: 'CC compradores', w: 0.12 },
  { k: 'LEAGUE', l: 'CCU League', w: 0.21 }, { k: 'GOLES', l: 'Goles (informativo)', w: 0 }, { k: 'PDV', l: 'PDV', w: 0.08 },
  { k: 'TRADE', l: 'Trade', w: 0.10 }, { k: 'FOCO', l: 'Clientes foco', w: 0.07 }, { k: 'PENAL', l: 'Penal', w: 0.05 }
];
/* t: hl (HL de familias), fam (compradores de la familia), cc (compradores segun condiciones), plan (Plan Espacios), man (carga manual)
   mode all = tiene que cumplir todas las condiciones; any = alcanza con una. x = como se llama en el Excel (categoria|indicador) */
var KPI_DEFS_V1 = [
  { id: 'vol_cz', c: 'VOL', l: 'Cerveza', u: 'HL', pm: 0.35, t: 'hl', fams: ['CERVEZA'], x: 'VOLUMEN|CERVEZA' },
  { id: 'vol_ag', c: 'VOL', l: 'Aguas', u: 'HL', pm: 0.35, t: 'hl', fams: ['AGUA MINERAL', 'AGUA SABORIZADA'], x: 'VOLUMEN|AGUAS' },
  { id: 'vol_vs', c: 'VOL', l: 'Vinos y sidras', u: 'HL', pm: 0.30, t: 'hl', fams: ['VINOS', 'SIDRA'], x: 'VOLUMEN|VINOS Y SIDRAS' },
  { id: 'conv_cz', c: 'CONV', l: 'Compradores cerveza', pm: 0.5, t: 'fam', g: 'c', x: 'CONVIVENCIA|CERVEZA' },
  { id: 'conv_ag', c: 'CONV', l: 'Compradores agua', pm: 0.5, t: 'fam', g: 'a', x: 'CONVIVENCIA|AGUA' },
  { id: 'cc_hnk', c: 'CC', l: 'Heineken', pm: 0.13, t: 'cc', conds: [{ m: 'HEINEKEN' }], x: 'CC COMPRADORES|HEINEKEN' },
  { id: 'cc_mil', c: 'CC', l: 'Miller', pm: 0.13, t: 'cc', conds: [{ m: 'MILLER' }], x: 'CC COMPRADORES|MILLER' },
  { id: 'cc_imp', c: 'CC', l: 'Imperial', pm: 0.13, t: 'cc', conds: [{ m: 'IMPERIAL' }], x: 'CC COMPRADORES|IMPERIAL' },
  { id: 'cc_ams', c: 'CC', l: 'Amstel', pm: 0.11, t: 'cc', conds: [{ m: 'AMSTEL' }], x: 'CC COMPRADORES|AMSTEL' },
  { id: 'cc_vv', c: 'CC', l: 'Villavicencio', pm: 0.25, t: 'cc', conds: [{ m: 'VILLAVICENCIO' }], x: 'CC COMPRADORES|VILLAVICENCIO' },
  { id: 'cc_lev', c: 'CC', l: 'Levite', pm: 0.25, t: 'cc', conds: [{ m: 'LEVITE' }], x: 'CC COMPRADORES|LEVITE' },
  { id: 'lg_imp', c: 'LEAGUE', l: 'Imperial', pm: 1 / 9, t: 'cc', conds: [{ m: 'IMPERIAL' }], x: 'CCU LEAGUE|IMPERIAL' },
  { id: 'lg_sto', c: 'LEAGUE', l: 'Stones + Sch Remix', pm: 1 / 9, t: 'cc', mode: 'any', conds: [{ m: 'STONES' }, { m: 'SCHNEIDER', d: ['REMIX'] }], x: 'CCU LEAGUE|STONES SCH REMIX' },
  { id: 'lg_sa', c: 'LEAGUE', l: 'Schneider + Amstel', pm: 1 / 9, t: 'cc', conds: [{ m: 'SCHNEIDER' }, { m: 'AMSTEL' }], x: 'CCU LEAGUE|SCHNEIDER AMSTEL' },
  { id: 'lg_gro', c: 'LEAGUE', l: 'Grolsch', pm: 1 / 9, t: 'cc', conds: [{ m: 'GROLSCH' }], x: 'CCU LEAGUE|GROLSCH' },
  { id: 'lg_full', c: 'LEAGUE', l: 'Full Sport', pm: 1 / 9, t: 'cc', conds: [{ m: 'FULL SPORT' }], x: 'CCU LEAGUE|FULL SPORT' },
  { id: 'lg_vl', c: 'LEAGUE', l: 'Villavicencio + Levite', pm: 1 / 9, t: 'cc', conds: [{ m: 'VILLAVICENCIO' }, { m: 'LEVITE' }], x: 'CCU LEAGUE|VILLAVICENCIO LEVITE' },
  { id: 'lg_lch', c: 'LEAGUE', l: 'Levite formato chico (500 cc)', pm: 1 / 9, t: 'cc', mode: 'any', conds: [{ m: 'LEVITE', d: ['500'] }, { m: 'LEVITE CERO', d: ['500'] }], x: 'CCU LEAGUE|LEVITE F CHICO' },
  { id: 'lg_vin', c: 'LEAGUE', l: 'La Celia / Graffigna / O61', pm: 1 / 9, t: 'cc', mode: 'any', conds: [{ m: 'LA CELIA' }, { m: 'GRAFFIGNA' }, { m: 'O 61' }], x: 'CCU LEAGUE|LA CELIA GRAFF O61' },
  { id: 'lg_1888', c: 'LEAGUE', l: 'Lata 1888', pm: 1 / 9, t: 'cc', mode: 'any', conds: [{ m: 'SAENZ BRIONES', d: ['1888', 'LAT'] }], x: 'CCU LEAGUE|LATA 1888' },
  { id: 'gol_gama', c: 'GOLES', l: 'Gama cerveza', pm: 0, t: 'man', x: 'CCU LEAGUE|GAMA CERVEZA' },
  { id: 'gol_na', c: 'GOLES', l: 'CC si cerveza no analcoholicos', pm: 0, t: 'man', x: 'CCU LEAGUE|CC SI CVZA NO ANALCOLICOS' },
  { id: 'pdv_edf', c: 'PDV', l: 'EDF ADO', pm: 1, t: 'man', agg: 'sum', x: 'PDV|EDF ADO' },
  { id: 'tr_store', c: 'TRADE', l: 'Storeday / Miss', pm: 0.35, t: 'man', agg: 'avg', x: 'TRADE|STOREDAY MISS' },
  { id: 'tr_repago', c: 'TRADE', l: 'Repago EDF cerveza', pm: 0.40, t: 'man', agg: 'avg', x: 'TRADE|REPAGO EDF CVZA' },
  { id: 'tr_ejec', c: 'TRADE', l: 'Ejecucion en PDV', pm: 0.25, t: 'man', agg: 'avg', x: 'TRADE|EJECUCION EN PDV' },
  { id: 'foco_plan', c: 'FOCO', l: 'CCC Plan Espacios', pm: 1, t: 'plan', x: 'CLIENTES FOCO|CCC PLAN ESPACIOS' },
  { id: 'pen_imp00', c: 'PENAL', l: 'CC Imperial 00', pm: 1, t: 'cc', conds: [{ m: 'IMPERIAL', d: ['CERO'] }], x: 'PENAL|CC IMPERIAL 00' }
];
/* Esquema desde diciembre 2026 (Excel "Variables DIC"): sale PDV, Trade, Clientes foco y Penal; entran Goles con peso y Lanzamientos */
var KPI_CATS_V2 = [
  { k: 'VOL', l: 'Volumen', w: 0.25 }, { k: 'CONV', l: 'Convivencia', w: 0.12 }, { k: 'CC', l: 'CC compradores', w: 0.12 },
  { k: 'LEAGUE', l: 'CCU League', w: 0.21 }, { k: 'GOLES', l: 'Goles', w: 0.09 }, { k: 'LANZ', l: 'Lanzamientos', w: 0.21 }
];
var KPI_DEFS_V2 = KPI_DEFS_V1.filter(function (d) { return d.c === 'VOL' || d.c === 'CONV' || d.c === 'CC'; }).concat([
  { id: 'lg_mil', c: 'LEAGUE', l: 'Miller', pm: 0.1, t: 'cc', conds: [{ m: 'MILLER' }], x: 'CCU LEAGUE|MILLER' },
  { id: 'lg_rmx', c: 'LEAGUE', l: 'Schneider Remix', pm: 0.1, t: 'cc', conds: [{ m: 'SCHNEIDER', d: ['REMIX'] }], x: 'CCU LEAGUE|REMIX' },
  { id: 'lg_sa', c: 'LEAGUE', l: 'Amstel + Schneider', pm: 0.1, t: 'cc', conds: [{ m: 'SCHNEIDER' }, { m: 'AMSTEL' }], x: 'CCU LEAGUE|AMSTEL Y SCHNEIDER' },
  { id: 'lg_gro', c: 'LEAGUE', l: 'Grolsch', pm: 0.1, t: 'cc', conds: [{ m: 'GROLSCH' }], x: 'CCU LEAGUE|GROLSCH' },
  { id: 'lg_full', c: 'LEAGUE', l: 'Full Sport', pm: 0.1, t: 'cc', conds: [{ m: 'FULL SPORT' }], x: 'CCU LEAGUE|FULL SPORT' },
  { id: 'lg_vl', c: 'LEAGUE', l: 'Villavicencio + Levite', pm: 0.1, t: 'cc', conds: [{ m: 'VILLAVICENCIO' }, { m: 'LEVITE' }], x: 'CCU LEAGUE|VILLAVICENCIO LEVITE' },
  { id: 'lg_lch', c: 'LEAGUE', l: 'Levite formato chico (500 cc)', pm: 0.1, t: 'cc', mode: 'any', conds: [{ m: 'LEVITE', d: ['500'] }, { m: 'LEVITE CERO', d: ['500'] }], x: 'CCU LEAGUE|LEVITE F CHICO' },
  { id: 'lg_vin', c: 'LEAGUE', l: 'La Celia / Graffigna / O61', pm: 0.1, t: 'cc', mode: 'any', conds: [{ m: 'LA CELIA' }, { m: 'GRAFFIGNA' }, { m: 'O 61' }], x: 'CCU LEAGUE|LA CELIA GRAFF O61' },
  { id: 'lg_ston', c: 'LEAGUE', l: 'Stones', pm: 0.1, t: 'cc', conds: [{ m: 'STONES' }], x: 'CCU LEAGUE|STONES' },
  { id: 'lg_spz', c: 'LEAGUE', l: 'Spritz (1888)', pm: 0.1, t: 'cc', conds: [{ m: 'SAENZ BRIONES', d: ['SPRITZ'] }], x: 'CCU LEAGUE|SPRITZ' },
  { id: 'gol_gama', c: 'GOLES', l: 'Gama cerveza', pm: 0.5, t: 'man', x: 'CCU LEAGUE|GAMA CERVEZA' },
  { id: 'gol_na', c: 'GOLES', l: 'CC si cerveza no analcoholicos', pm: 0.5, t: 'man', x: 'CCU LEAGUE|CC SI CVZA NO ANALCOLICOS' },
  { id: 'lz_sto', c: 'LANZ', l: 'Stones', pm: 1 / 3, t: 'cc', conds: [{ m: 'STONES' }], x: 'LANZAMIENTOS|STONE' },
  { id: 'lz_pf', c: 'LANZ', l: 'Pura Frutta', pm: 1 / 3, t: 'cc', conds: [{ m: 'PURA FRUTTA' }], x: ['LANZAMIENTOS|PURA FRUTA', 'LANZAMIENTOS|PURA FRURTA', 'LANZAMIENTOS|PURA FRUTTA'] },
  { id: 'lz_spz', c: 'LANZ', l: 'Spritz (1888)', pm: 1 / 3, t: 'cc', conds: [{ m: 'SAENZ BRIONES', d: ['SPRITZ'] }], x: 'LANZAMIENTOS|SPRITZ' }
]);
/* el Excel de diciembre dice "C COMPRADORES" en lugar de "CC COMPRADORES" */
KPI_DEFS_V1.forEach(function (d) { if (d.c === 'CC') d.x = [d.x, d.x.replace('CC COMPRADORES', 'C COMPRADORES')]; });
/* Cada mes se mide con el esquema vigente en ese mes */
var KPI_ESQUEMAS = [{ desde: '000000', cats: KPI_CATS_V1, defs: KPI_DEFS_V1, nombre: 'hasta noviembre 2026' }, { desde: '202612', cats: KPI_CATS_V2, defs: KPI_DEFS_V2, nombre: 'desde diciembre 2026' }];
function kpiEsquema(ym) { var e = KPI_ESQUEMAS[0]; KPI_ESQUEMAS.forEach(function (x) { if (String(ym || '') >= x.desde) e = x; }); return e; }
var KPI_CATS = KPI_CATS_V2, KPI_DEFS = KPI_DEFS_V2;
function kpiUse(ym) { var e = kpiEsquema(ym); KPI_CATS = e.cats; KPI_DEFS = e.defs; return e; }
/* todos los indicadores de todos los esquemas (se calculan siempre, asi el promedio de meses anteriores existe) */
var KPI_ALL = (function () { var seen = {}, out = []; KPI_ESQUEMAS.forEach(function (e) { e.defs.forEach(function (d) { if (!seen[d.id]) { seen[d.id] = 1; out.push(d); } }); }); return out; })();
function kpiXKeys(d) { return (Array.isArray(d.x) ? d.x : [d.x]).map(function (x) { var p = x.split('|'); return norm(p[0]) + '|' + norm(p[1]); }); }
function kpiCat(k) { for (var i = 0; i < KPI_CATS.length; i++) if (KPI_CATS[i].k === k) return KPI_CATS[i]; return null; }
/* Valor de cada indicador automatico por cliente y por mes */
function kpiPerClient(so, planRes, planModo) {
  var nm = so.months.length, defs = KPI_ALL.filter(function (d) { return d.t === 'cc'; });
  var comp = defs.map(function (d) { return d.conds.map(function (c) { return { bk: brandKey(c.m), d: c.d ? c.d.map(norm) : null }; }); });
  var cli = new Map();
  so.rows.forEach(function (r) {
    var x = cli.get(r.ck);
    if (!x) { x = { e: r.e, vk: r.vk, st: [] }; for (var k0 = 0; k0 < nm; k0++) x.st.push({ hl: {}, fam: newAcum(), cc: defs.map(function (d) { return d.conds.map(function () { return newAcum(); }); }) }); cli.set(r.ck, x); }
    var hits = [];
    for (var j = 0; j < defs.length; j++) for (var q = 0; q < comp[j].length; q++) { var c = comp[j][q]; if (r.bk === c.bk && (!c.d || c.d.every(function (t) { return (' ' + r.nd + ' ').indexOf(t) >= 0; }))) hits.push([j, q]); }
    for (var k = 0; k < nm; k++) {
      if (!r.h[k]) continue; var s = x.st[k];
      s.hl[r.f] = (s.hl[r.f] || 0) + r.q[k]; sumAcum(s.fam, r, k);
      hits.forEach(function (h) { sumAcum(s.cc[h[0]][h[1]], r, k); });
    }
  });
  var planBy = {};
  (planRes || []).forEach(function (p) { if (p.ck) planBy[p.ck] = p; });
  cli.forEach(function (x, ck) {
    x.v = x.st.map(function (s, k) {
      var o = {};
      KPI_ALL.forEach(function (d) {
        if (d.t === 'hl') o[d.id] = d.fams.reduce(function (a, f) { return a + (s.hl[f] || 0); }, 0);
        else if (d.t === 'fam') o[d.id] = (d.g === 'c' ? okBeer(s.fam) : okWater(s.fam)) ? 1 : 0;
      });
      defs.forEach(function (d, j) { var ok = s.cc[j].map(isBuyer); o[d.id] = (d.mode === 'any' ? ok.some(Boolean) : ok.every(Boolean)) ? 1 : 0; });
      o._both = (okBeer(s.fam) && okWater(s.fam)) ? 1 : 0;
      var p = planBy[ck];
      if (p && p.acepta) { var m = p.m[k], md = planModo || 'alguno'; o.foco_plan = (md === 'ccu' ? m.ccu : md === 'ado' ? m.ado : md === 'ambos' ? (m.ccu && m.ado) : (m.ccu || m.ado)) ? 1 : 0; }
      else o.foco_plan = 0;
      return o;
    });
    delete x.st;
  });
  return cli;
}
/* Suma los valores de un grupo de clientes para un mes (o para todos los meses si k = -1) */
function kpiSum(cli, filtro, k) {
  var o = {}; KPI_ALL.forEach(function (d) { if (d.t !== 'man') o[d.id] = 0; }); o._both = 0;
  cli.forEach(function (x, ck) { if (!filtro(x, ck)) return; (k < 0 ? x.v : [x.v[k]]).forEach(function (v) { for (var id in o) o[id] += v[id] || 0; }); });
  return o;
}

/* =====================================================================
   AGENTE DE VENTAS - backend en Google Apps Script
   - Guarda sell out / sell in (comprimidos) en una carpeta de Drive
   - Login por usuario (pestana credenciales): ADMIN ve todo, DISTRI solo lo suyo
   - Acciones vigentes en la pestana acciones
   - Mail semanal automatico (martes) a los due\u00f1os de cada distribuidor (pestana contactos)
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
  var adj = []; try { adj.push(xlsx_(nombre, hojas)); } catch (e) { hojas.forEach(function (hh) { adj.push(Utilities.newBlob('\ufeff' + hh.filas.map(function (r) { return r.map(function (x) { return '"' + String(x).replace(/"/g, '""') + '"'; }).join(';'); }).join('\r\n'), 'text/csv', hh.nombre + '.csv')); }); }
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
