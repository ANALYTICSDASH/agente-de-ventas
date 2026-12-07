/* ===== MOTOR DE CALCULO (compartido entre el tablero HTML y el Apps Script) ===== */
var MES = ['Ene','Feb','Mar','Abr','May','Jun','Jul','Ago','Sep','Oct','Nov','Dic'];
function mLabel(ym) { ym = String(ym || ''); return ym.length < 6 ? '' : MES[+ym.slice(4, 6) - 1] + ' ' + ym.slice(2, 4); }
function norm(s) { return String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim(); }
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
