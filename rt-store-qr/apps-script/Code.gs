/**
 * RT-STORE QR : ระบบเบิกวัสดุด้วย QR Code
 * Google Sheets + Google Apps Script (Web App)
 *
 * ชีตที่ใช้
 *   วัสดุ       รายการวัสดุ 1 แถวต่อ 1 รหัส (คอลัมน์ คงเหลือ/สถานะ เป็นสูตร, คอลัมน์ รูป = ไฟล์ใน Drive หรือลิงก์รูป)
 *   บันทึก      ทุกการเคลื่อนไหว (ยกมา / รับเข้า / เบิก / ปรับยอด) 1 แถวต่อ 1 รายการ
 *   ตั้งค่า      รายชื่อผู้เบิก, ห้อง, PIN ผู้ดูแล, อีเมลแจ้งเตือน
 *   รายงานปีงบ  สรุปรับ/เบิกรายเดือนแบบเดียวกับไฟล์ Excel เดิม (สร้างจากสูตร)
 *   ยกเลิก      ใบเบิกที่ถูกยกเลิก (ย้ายมาจากชีต บันทึก)
 *
 * บัญชีผู้ใช้: บัญชี LPCH RO Workspace (บัญชีเดียวกับ RT Hub) ผ่าน API ของ LPCH (LPCH_URL)
 *   ผู้ดูแลระบบของ LPCH = แอดมินที่นี่อัตโนมัติ · แอดมินเพิ่มคนอื่นจากรายชื่อสมาชิก LPCH ได้ (ชีต ตั้งค่า คอลัมน์ H:I)
 *   Script property LPCH_URL = "-" → ปิดการเชื่อม ใช้ PIN ผู้ดูแลแบบเดิม
 *
 * คงเหลือ = ผลรวมจำนวนทุกแถวในชีต บันทึก ที่ประเภทไม่ใช่ "เบิก" − ผลรวมแถวที่เป็น "เบิก"
 * (แถว "ปรับยอด" ใส่จำนวนติดลบได้)
 */

var SHEET = {
  ITEMS: 'วัสดุ',
  LOG: 'บันทึก',
  SETTINGS: 'ตั้งค่า',
  REPORT: 'รายงานปีงบ',
  VOID: 'ยกเลิก'
};

var TYPE = { OPEN: 'ยกมา', IN: 'รับเข้า', OUT: 'เบิก', ADJ: 'ปรับยอด' };

var ITEM_HEADERS = ['รหัส', 'ชื่อวัสดุ', 'หมวด', 'หน่วย', 'ที่เก็บ', 'จุดสั่งซื้อ', 'คงเหลือ', 'สถานะ', 'หมายเหตุ', 'รูป'];
var QR_COL = 11;                // คอลัมน์ K ของชีต วัสดุ: ภาพ QR (ไฟล์ PNG ในโฟลเดอร์ "RT-STORE QR") · โน้ตของช่อง = รุ่นของไฟล์
var IMG_COL = 10;               // คอลัมน์ J ของชีต วัสดุ: รหัสไฟล์ Google Drive หรือลิงก์รูป
var LOG_HEADERS = ['วันเวลา', 'เลขที่', 'ประเภท', 'รหัส', 'ชื่อวัสดุ', 'จำนวน', 'หน่วย', 'ห้อง', 'ผู้เบิก/ผู้บันทึก', 'หมายเหตุ'];

/** หมวดวัสดุ: ตัวอักษรนำหน้ารหัส และสีบนป้าย */
var CATS = [
  { name: 'วัสดุสำนักงาน', short: 'สำนักงาน', letters: 'ABCD', color: '#2563eb' },
  { name: 'วัสดุงานบ้าน-งานครัว', short: 'งานบ้าน', letters: 'EFGH', color: '#15803d' },
  { name: 'วัสดุรายเดือน', short: 'รายเดือน', letters: 'IJKL', color: '#c2410c' },
  { name: 'วัสดุการแพทย์', short: 'การแพทย์', letters: 'MNOP', color: '#be123c' }
];

/** หัวข้อในชีต ตั้งค่า คอลัมน์ E (อย่าแก้ข้อความหัวข้อ แก้เฉพาะค่าในคอลัมน์ F) */
var SETTING = {
  STORE: 'ชื่อคลัง',
  PIN: 'PIN ผู้ดูแลคลัง',
  EMAIL: 'อีเมลแจ้งเตือนของใกล้หมด',
  UNDO_MIN: 'ยกเลิกใบเบิกได้ภายใน (นาที)',
  URL: 'ลิงก์หน้าเว็บ (เว้นว่างได้)',
  REQUIRE_LOGIN: 'บังคับเข้าสู่ระบบก่อนเบิก (ใช่/ไม่)',
  HUB: 'ลิงก์ชีตข้อมูล RT Hub (ชื่อห้อง)',
  HUB_URL: 'ลิงก์หน้าเว็บ RT Hub (แจ้งเตือนการเบิก)'
};

/** บัญชี LPCH RO Workspace (ระบบบัญชีกลาง ใช้ร่วมกับ LPCH RT Hub, Linac QA) */
var LPCH_URL = 'https://script.google.com/macros/s/AKfycbwBVKgsqip8pavg0H-ibZFcR-9petxW12W3A8eNkO5CI8swiRIk347QMh42JryQJ_k/exec';
var LPCH_CHECK_SECONDS = 300;   // ตรวจบัญชีกับ LPCH ซ้ำทุก 5 นาที (ระงับบัญชีใน LPCH มีผลที่นี่ภายใน 5 นาที)
var ADMIN_COL = 8;              // ชีต ตั้งค่า คอลัมน์ H = ชื่อผู้ใช้ LPCH ของแอดมิน, I = ชื่อ

var REPORT_ROWS = 250;          // จำนวนแถวรายการในรายงาน/สูตร (รองรับวัสดุเพิ่มได้)
var TH_MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];

/* ------------------------------------------------------------------ */
/* Web app                                                             */
/* ------------------------------------------------------------------ */

function doGet(e) {
  var p = (e && e.parameter) || {};
  var labels = p.p === 'labels';
  var out = HtmlService.createHtmlOutputFromFile(labels ? 'Labels' : 'Index');
  // กดจาก LPCH RO Workspace / RT Hub: ลิงก์แนบบัตรผ่าน (?sso=…) ใช้ได้ครั้งเดียว แลกเป็นการเข้าสู่ระบบที่นี่
  if (!labels && p.sso && lpchUrl_()) {
    var tag;
    try {
      var r = lpchFinish_(lpchCall_({ action: 'ssoRedeem', ticket: String(p.sso) }));
      tag = 'window.RT_SSO = ' + JSON.stringify(r) + ';';
    } catch (err) {
      tag = 'window.RT_SSO = ' + JSON.stringify({ error: String(err.message) }) + ';';
    }
    var html = out.getContent();
    var m = /<head(\s[^>]*)?>/i.exec(html);
    var at = m ? m.index + m[0].length : 0;
    out = HtmlService.createHtmlOutput(html.slice(0, at) + '<script>' + tag.replace(/</g, '\\u003c') + '</script>' + html.slice(at));
  }
  out.setTitle(labels ? 'พิมพ์ป้าย QR' : 'เบิกวัสดุ')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, viewport-fit=cover');
  // RT Hub แสดงหน้านี้ใน iframe (RTT/RA Jobs → เบิกวัสดุ) ด้วยลิงก์ ?embed=1 · ลิงก์ปกติยังห้ามเว็บอื่นฝังหน้านี้เหมือนเดิม
  if (p.embed === '1') out.setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
  return out;
}

/** ข้อมูลเริ่มต้นของหน้าเบิก */
function getBoot() {
  var hit = cacheGetBig_(BOOT_KEY);
  if (hit) return hit;
  var boot = buildBoot_();
  cachePutBig_(BOOT_KEY, boot, 600);
  return boot;
}

function buildBoot_() {
  var st = settingsSheet_();
  var rm = roomsFor_(st);
  return {
    store: st.settings.store,
    items: itemsWithBalance_(),
    staff: st.staff,
    rooms: rm.rooms,
    roomAlias: rm.alias,
    notify: hubReady_(st.settings),
    undoMin: st.settings.undoMin,
    cats: CATS.map(function (c) { return { name: c.name, short: c.short, color: c.color, letters: c.letters }; }),
    url: webUrl_(st.settings),
    auth: lpchUrl_() ? 'lpch' : 'pin',
    lpchHome: lpchUrl_(),
    requireLogin: st.settings.requireLogin && !!lpchUrl_(),
    moved: movedMap_(),
    at: new Date().getTime()
  };
}

/* ข้อมูลหน้าร้านเก็บใน cache 10 นาที ล้างทุกครั้งที่มีการเบิก/รับ/ตรวจนับ/แก้ชีต */
var BOOT_KEY = 'boot3';          // เปลี่ยนชื่อเมื่อรูปแบบข้อมูลเปลี่ยน (boot3 = ห้องจาก RT Hub + รุ่นไฟล์ QR)
function bootChanged_() { try { CacheService.getScriptCache().remove(BOOT_KEY); } catch (e) {} }

/** แก้ชีตด้วยมือ (เพิ่มวัสดุ แก้ชื่อ แก้ตั้งค่า) → ล้าง cache ให้หน้าเว็บเห็นข้อมูลใหม่ */
function onEdit() { bootChanged_(); }

function cachePutBig_(key, obj, ttl) {
  try {
    var json = JSON.stringify(obj), size = 25000, parts = {}, n = Math.ceil(json.length / size);
    var id = Utilities.getUuid().slice(0, 8);
    for (var i = 0; i < n; i++) parts[key + ':' + id + ':' + i] = json.slice(i * size, (i + 1) * size);
    var cache = CacheService.getScriptCache();
    cache.putAll(parts, ttl);
    cache.put(key, id + ':' + n, ttl);
  } catch (e) { console.warn('cache put: ' + e); }
}

function cacheGetBig_(key) {
  try {
    var cache = CacheService.getScriptCache();
    var meta = cache.get(key);
    if (!meta) return null;
    var id = meta.split(':')[0], n = Number(meta.split(':')[1]), keys = [];
    for (var i = 0; i < n; i++) keys.push(key + ':' + id + ':' + i);
    var got = cache.getAll(keys), json = '';
    for (var j = 0; j < keys.length; j++) { if (typeof got[keys[j]] !== 'string') return null; json += got[keys[j]]; }
    return JSON.parse(json);
  } catch (e) { return null; }
}

/**
 * เบิกวัสดุ
 * req = { lines: [{code, qty}], person, room, note, force }
 * ถ้าจำนวนที่เบิกมากกว่ายอดในระบบ และไม่ได้ส่ง force จะคืน {needConfirm, short} ให้ถามยืนยันก่อน
 */
function withdraw(req) {
  req = req || {};
  var person = clean_(req.person);
  var room = clean_(req.room);
  var who = signedIn_(req.token);
  if (who) person = who.name;          // เข้าสู่ระบบแล้ว: ใช้ชื่อจากบัญชี LPCH ไม่ใช้ค่าที่หน้าเว็บส่งมา
  else if (lpchUrl_() && settings_().requireLogin) throw new Error('LOGIN_REQUIRED');
  if (!person) throw new Error('กรุณาเลือกชื่อผู้เบิก');
  if (!room) throw new Error('กรุณาเลือกห้องที่นำไปใช้');
  var lines = normLines_(req.lines, false);
  var note = clean_(req.note);

  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  var result;
  try {
    var items = itemMap_();
    var bal = balances_();
    lines.forEach(function (l) {
      if (!items[l.code]) throw new Error('ไม่พบรหัสวัสดุ ' + l.code);
    });
    var short = lines.filter(function (l) { return l.qty > (bal[l.code] || 0); })
      .map(function (l) {
        var it = items[l.code];
        return { code: l.code, name: it.name, unit: it.unit, qty: l.qty, bal: bal[l.code] || 0 };
      });
    if (short.length && !req.force) return { needConfirm: true, short: short };

    var now = new Date();
    var bill = nextBill_('W', now);
    var rows = lines.map(function (l) {
      var it = items[l.code];
      var isShort = short.some(function (s) { return s.code === l.code; });
      return [now, bill, TYPE.OUT, l.code, it.name, l.qty, it.unit, room, person,
        isShort ? joinNote_(note, 'เบิกเกินยอดในระบบ ควรตรวจนับ') : note];
    });
    appendRows_(sheet_(SHEET.LOG), rows);
    bootChanged_();

    var s = settings_();
    var token = Utilities.getUuid();
    CacheService.getScriptCache().put('undo:' + bill, token, Math.min(21600, Math.max(60, s.undoMin * 60)));

    result = {
      bill: bill,
      time: thaiDateTime_(now),
      person: person,
      room: room,
      token: token,
      undoMin: s.undoMin,
      lines: lines.map(function (l) {
        var it = items[l.code];
        var before = bal[l.code] || 0;
        var after = before - l.qty;
        bal[l.code] = after;
        return {
          code: l.code, name: it.name, unit: it.unit, qty: l.qty, bal: after,
          status: status_(after, it.min),
          crossed: status_(before, it.min) === 'ปกติ' && status_(after, it.min) !== 'ปกติ'
        };
      })
    };
  } finally {
    lock.releaseLock();
  }
  var crossed = result.lines.filter(function (l) { return l.crossed; });
  if (crossed.length) notifyLow_(crossed, 'เบิกโดย ' + person + ' (' + room + ') ใบเบิก ' + result.bill);
  hubWithdraw_(result, note);
  return result;
}

/** ยกเลิกใบเบิกของตัวเอง (ภายในเวลาที่ตั้งไว้ ใช้ token ที่ได้ตอนเบิก) */
function undoBill(bill, token) {
  var cache = CacheService.getScriptCache();
  if (!bill || !token || cache.get('undo:' + bill) !== token) {
    throw new Error('ยกเลิกไม่ได้ เนื่องจากเกินเวลาที่กำหนด กรุณาแจ้งผู้ดูแลคลัง');
  }
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var n = voidBill_(bill);
    cache.remove('undo:' + bill);
    bootChanged_();
    hubQueue_('UNDO-' + bill, '↩️ ยกเลิกใบเบิก ' + bill, 'ผู้เบิกกดยกเลิกเอง · ' + n + ' รายการ (ยอดคืนเข้าคลังแล้ว)');
    return { bill: bill, removed: n };
  } finally {
    lock.releaseLock();
  }
}

/* ------------------------------------------------------------------ */
/* ผู้ดูแลคลัง (ต้องใส่ PIN)                                             */
/* ------------------------------------------------------------------ */

function adminLogin(pin) {
  if (lpchUrl_()) throw new Error('ระบบนี้ใช้บัญชี LPCH RO Workspace (บัญชีเดียวกับ RT Hub) เข้าสู่ระบบแทน PIN');
  var cache = CacheService.getScriptCache();
  var fails = Number(cache.get('adminFails') || 0);
  if (fails >= 5) throw new Error('ใส่ PIN ผิดหลายครั้ง กรุณารอ 10 นาที');
  var s = settings_();
  if (!s.pin) throw new Error('ยังไม่ได้ตั้ง PIN ในชีต ตั้งค่า');
  if (String(pin || '').trim() !== s.pin) {
    cache.put('adminFails', String(fails + 1), 600);
    throw new Error('PIN ไม่ถูกต้อง');
  }
  var t = Utilities.getUuid();
  cache.put('adm:' + t, '1', 21600);
  return t;
}

/** รับของเข้าคลัง  req = { lines: [{code, qty}], person, note } */
function receive(req, adminToken) {
  var me = requireAdmin_(adminToken);
  req = req || {};
  var person = me ? me.name : clean_(req.person);
  if (!person) throw new Error('กรุณาเลือกชื่อผู้รับของ');
  var lines = normLines_(req.lines, false);
  var note = clean_(req.note);
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var items = itemMap_();
    var bal = balances_();
    lines.forEach(function (l) { if (!items[l.code]) throw new Error('ไม่พบรหัสวัสดุ ' + l.code); });
    var now = new Date();
    var bill = nextBill_('R', now);
    appendRows_(sheet_(SHEET.LOG), lines.map(function (l) {
      var it = items[l.code];
      return [now, bill, TYPE.IN, l.code, it.name, l.qty, it.unit, '', person, note];
    }));
    bootChanged_();
    return {
      bill: bill, time: thaiDateTime_(now), person: person,
      lines: lines.map(function (l) {
        var it = items[l.code];
        var after = (bal[l.code] || 0) + l.qty;
        bal[l.code] = after;
        return { code: l.code, name: it.name, unit: it.unit, qty: l.qty, bal: after, status: status_(after, it.min) };
      })
    };
  } finally {
    lock.releaseLock();
  }
}

/**
 * ตรวจนับ: ใส่จำนวนที่นับได้จริง ระบบบันทึก "ปรับยอด" เฉพาะรายการที่ไม่ตรง
 * req = { lines: [{code, counted}], person, note }
 */
function stockCount(req, adminToken) {
  var me = requireAdmin_(adminToken);
  req = req || {};
  var person = me ? me.name : clean_(req.person);
  if (!person) throw new Error('กรุณาเลือกชื่อผู้ตรวจนับ');
  var lines = normLines_(req.lines, true);
  var note = clean_(req.note);
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var items = itemMap_();
    var bal = balances_();
    lines.forEach(function (l) { if (!items[l.code]) throw new Error('ไม่พบรหัสวัสดุ ' + l.code); });
    var now = new Date();
    var diffs = lines.filter(function (l) { return l.qty !== (bal[l.code] || 0); });
    var bill = diffs.length ? nextBill_('C', now) : '';
    if (diffs.length) {
      appendRows_(sheet_(SHEET.LOG), diffs.map(function (l) {
        var it = items[l.code];
        var sys = bal[l.code] || 0;
        return [now, bill, TYPE.ADJ, l.code, it.name, l.qty - sys, it.unit, '', person,
          joinNote_('ตรวจนับได้ ' + l.qty + ' ในระบบ ' + sys, note)];
      }));
      bootChanged_();
    }
    return {
      bill: bill, time: thaiDateTime_(now), person: person,
      lines: lines.map(function (l) {
        var it = items[l.code];
        var sys = bal[l.code] || 0;
        return { code: l.code, name: it.name, unit: it.unit, counted: l.qty, system: sys, diff: l.qty - sys, status: status_(l.qty, it.min) };
      })
    };
  } finally {
    lock.releaseLock();
  }
}

/** ภาพรวมสำหรับผู้ดูแล: ของใกล้หมด + รายการล่าสุด */
function adminOverview(adminToken) {
  requireAdmin_(adminToken);
  var rows = logRows_();
  var low = itemsWithBalance_(rows).filter(function (it) { return it.status !== 'ปกติ'; })
    .sort(function (a, b) { return (a.status === 'หมด' ? 0 : 1) - (b.status === 'หมด' ? 0 : 1) || (a.code < b.code ? -1 : 1); });
  var sh = sheet_(SHEET.LOG);
  var last = sh.getLastRow();
  var n = Math.min(40, Math.max(0, last - 1));
  var recent = n ? sh.getRange(last - n + 1, 1, n, LOG_HEADERS.length).getValues().reverse().map(function (r) {
    return {
      time: r[0] instanceof Date ? thaiDateTime_(r[0]) : String(r[0]),
      bill: String(r[1]), type: String(r[2]), code: String(r[3]), name: String(r[4]),
      qty: Number(r[5]) || 0, unit: String(r[6]), room: String(r[7]), person: String(r[8]), note: String(r[9])
    };
  }) : [];
  return { low: low, recent: recent, qrFolder: qrFolderUrl_(), years: exportYears_(rows) };
}

/** ประวัติการเบิกของผู้เบิกคนหนึ่ง (ใบล่าสุดก่อน สูงสุด 20 ใบ) */
function myHistory(person) {
  person = clean_(person);
  if (!person) return [];
  var sh = sheet_(SHEET.LOG);
  var n = sh.getLastRow() - 1;
  if (n < 1) return [];
  var bills = {};
  var order = [];
  sh.getRange(2, 1, n, LOG_HEADERS.length).getValues().forEach(function (r) {
    if (String(r[2]).trim() !== TYPE.OUT || String(r[8]).trim() !== person) return;
    var b = String(r[1]);
    if (!bills[b]) {
      bills[b] = { bill: b, time: r[0] instanceof Date ? thaiDateTime_(r[0]) : String(r[0]), ts: r[0] instanceof Date ? r[0].getTime() : 0, room: String(r[7]), lines: [] };
      order.push(b);
    }
    bills[b].lines.push({ code: String(r[3]), name: String(r[4]), qty: Number(r[5]) || 0, unit: String(r[6]) });
  });
  return order.map(function (b) { return bills[b]; })
    .sort(function (a, b) { return b.ts - a.ts; })
    .slice(0, 20)
    .map(function (x) { return { bill: x.bill, time: x.time, room: x.room, lines: x.lines }; });
}

/* ------------------------------------------------------------------ */
/* บัญชี LPCH RO Workspace (บัญชีเดียวกับ LPCH RT Hub)                  */
/* ------------------------------------------------------------------ */

function lpchUrl_() {
  var v = null;
  try { v = PropertiesService.getScriptProperties().getProperty('LPCH_URL'); } catch (e) { v = null; }
  v = String(v === null || v === undefined || v === '' ? LPCH_URL : v).trim();
  return v === '-' ? '' : v;
}

/** เรียก API ของ LPCH RO Workspace (doPost) หนึ่งครั้ง · โยนข้อความผิดพลาดของ LPCH */
function lpchCall_(req) {
  var url = lpchUrl_();
  if (!url) throw new Error('ยังไม่ได้เชื่อมกับ LPCH RO Workspace');
  var res = UrlFetchApp.fetch(url, { method: 'post', contentType: 'application/json', payload: JSON.stringify(req), muteHttpExceptions: true });
  var out = null;
  try { out = JSON.parse(res.getContentText('UTF-8')); } catch (e) { out = null; }
  if (!out) throw new Error('เชื่อมต่อ LPCH RO Workspace ไม่ได้ (HTTP ' + res.getResponseCode() + ')');
  if (!out.ok) throw new Error(out.error || 'LPCH RO Workspace ตอบกลับไม่สำเร็จ');
  return out;
}

function lpchProfile_(u) {
  if (!u || !u.username) return { error: 'ไม่พบบัญชี LPCH RO Workspace' };
  if (u.status && u.status !== 'active') return { error: 'บัญชี ' + u.username + ' ถูกระงับการใช้งาน' };
  return {
    username: String(u.username),
    name: String(u.fullName || u.username).trim(),
    role: String(u.role || ''),
    email: String(u.email || '').trim().toLowerCase(),
    lpchAdmin: u.isAdmin === true || String(u.isAdmin).toUpperCase() === 'TRUE'
  };
}

/** บัญชีเบื้องหลัง token ของหน้าเว็บ: ถาม LPCH ("me") แล้วเชื่อผลไว้ LPCH_CHECK_SECONDS วินาที */
function lpchUser_(token) {
  token = String(token || '');
  if (!/^[\w-]{20,200}$/.test(token)) return { error: 'กรุณาเข้าสู่ระบบ', expired: true };
  var cache = CacheService.getScriptCache(), key = 'lpch_' + token;
  var hit = cache.get(key);
  if (hit) return JSON.parse(hit);
  var p;
  try {
    p = lpchProfile_(lpchCall_({ action: 'me', token: token }).user);
  } catch (e) {
    if (e.message !== 'session_expired') throw e;   // LPCH ติดต่อไม่ได้: แจ้งตามจริง ไม่ออกจากระบบให้
    p = { error: 'การเข้าสู่ระบบหมดอายุ กรุณาเข้าสู่ระบบอีกครั้ง', expired: true };
  }
  cache.put(key, JSON.stringify(p), LPCH_CHECK_SECONDS);
  return p;
}

/** คนที่เข้าสู่ระบบอยู่ (หรือ null ถ้าไม่ได้ส่ง token / หมดอายุ) */
function signedIn_(token) {
  if (!token || !lpchUrl_()) return null;
  var p = lpchUser_(token);
  return p.error ? null : p;
}

function lpchFinish_(out) {
  var p = lpchProfile_(out.user);
  if (p.error) {
    try { lpchCall_({ action: 'logout', token: out.token }); } catch (e) {}
    throw new Error(p.error);
  }
  CacheService.getScriptCache().put('lpch_' + out.token, JSON.stringify(p), LPCH_CHECK_SECONDS);
  return { token: out.token, user: publicMe_(p) };
}

function publicMe_(p) {
  return { username: p.username, name: p.name, role: p.role, admin: isStoreAdmin_(p), lpchAdmin: !!p.lpchAdmin };
}

/** หน้าเข้าสู่ระบบ: ชื่อผู้ใช้ (หรืออีเมล) และรหัสผ่านตรวจที่ LPCH ไม่เก็บที่นี่ */
function signIn(username, password) {
  if (!lpchUrl_()) throw new Error('ระบบนี้ยังไม่ได้เชื่อมกับ LPCH RO Workspace');
  username = String(username || '').trim();
  if (!username || !password) throw new Error('กรุณากรอกชื่อผู้ใช้และรหัสผ่าน');
  return lpchFinish_(lpchCall_({ action: 'login', username: username, password: String(password) }));
}

/** หน้าเว็บตรวจว่ายังเข้าสู่ระบบอยู่ และสิทธิ์ผู้ดูแลเปลี่ยนไหม */
function whoAmI(token) {
  var p = lpchUrl_() ? lpchUser_(token) : { error: 'ไม่ได้ใช้บัญชี LPCH', expired: true };
  if (p.error) return { expired: !!p.expired, error: p.error };
  return { user: publicMe_(p) };
}

function signOut(token) {
  if (!token) return true;
  CacheService.getScriptCache().remove('lpch_' + token);
  try { lpchCall_({ action: 'logout', token: String(token) }); } catch (e) {}
  return true;
}

/** ผู้ดูแลระบบของ LPCH เป็นแอดมินเสมอ · คนอื่นต้องอยู่ในรายชื่อแอดมิน (ชีต ตั้งค่า H:I) */
function isStoreAdmin_(p) {
  if (!p || p.error) return false;
  if (p.lpchAdmin) return true;
  var u = String(p.username || '').toLowerCase(), em = String(p.email || '').toLowerCase();
  return storeAdmins_().some(function (a) { var k = a.username.toLowerCase(); return k === u || (em && k === em); });
}

function storeAdmins_() {
  var sh = ss_().getSheetByName(SHEET.SETTINGS);
  if (!sh || sh.getMaxColumns() < ADMIN_COL || sh.getLastRow() < 2) return [];
  var w = Math.min(2, sh.getMaxColumns() - ADMIN_COL + 1);
  return sh.getRange(2, ADMIN_COL, sh.getLastRow() - 1, w).getValues()
    .map(function (r) { return { username: String(r[0]).trim(), name: String(r[1] === undefined ? '' : r[1]).trim() }; })
    .filter(function (a) { return a.username !== ''; });
}

/** รายชื่อแอดมินของ RT-STORE (สำหรับหน้า บัญชี → สิทธิ์) */
function adminsGet(token) {
  var me = requireAdmin_(token);
  return { admins: storeAdmins_(), me: me ? me.username : '', lpchAdmin: !!(me && me.lpchAdmin) };
}

/** บันทึกรายชื่อแอดมินทั้งชุด: list = [{username, name}] */
function adminsSave(list, token) {
  var me = requireAdmin_(token);
  if (!me) throw new Error('ต้องเชื่อมกับ LPCH RO Workspace ก่อนจึงตั้งแอดมินได้');
  var seen = {}, clean = [];
  (list || []).forEach(function (a) {
    var u = clean_(a && a.username).slice(0, 80);
    if (!u || seen[u.toLowerCase()]) return;
    if (!/^[^\s,;<>]+$/.test(u)) throw new Error('ชื่อผู้ใช้ไม่ถูกต้อง: ' + u);
    seen[u.toLowerCase()] = 1;
    clean.push([u, clean_(a.name).slice(0, 80)]);
  });
  if (!me.lpchAdmin && !seen[me.username.toLowerCase()] && !(me.email && seen[me.email])) {
    throw new Error('ต้องมีชื่อของคุณ (' + me.username + ') อยู่ในรายชื่อ กันล็อกตัวเองออก');
  }
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sh = sheet_(SHEET.SETTINGS);
    if (sh.getMaxColumns() < ADMIN_COL + 1) sh.insertColumnsAfter(sh.getMaxColumns(), ADMIN_COL + 1 - sh.getMaxColumns());
    sh.getRange(1, ADMIN_COL, 1, 2).setValues([['แอดมิน (ชื่อผู้ใช้ LPCH)', 'ชื่อ']]);
    var old = Math.max(0, sh.getLastRow() - 1);
    if (old) sh.getRange(2, ADMIN_COL, old, 2).setValues(Array.from({ length: old }, function () { return ['', '']; }));
    if (clean.length) sh.getRange(2, ADMIN_COL, clean.length, 2).setValues(clean);
  } finally {
    lock.releaseLock();
  }
  CacheService.getScriptCache().remove('lpch_' + token);
  return { admins: storeAdmins_() };
}

/** รายชื่อสมาชิก LPCH ที่ใช้งานอยู่ (ชื่อ ตำแหน่ง) ให้แอดมินเลือก · ดึงด้วยบัญชีของแอดมินเอง */
function lpchDirectory(token) {
  requireAdmin_(token);
  var out = lpchCall_({ action: 'directory', token: String(token) });
  return (Array.isArray(out.users) ? out.users : [])
    .map(function (x) { return { username: String(x.username || ''), name: String(x.fullName || x.username || ''), role: String(x.role || '') }; })
    .filter(function (x) { return x.username; })
    .sort(function (a, b) { return a.name.localeCompare(b.name, 'th'); });
}

/* ------------------------------------------------------------------ */
/* แก้ไข / เพิ่มรายการวัสดุ (แอดมิน)                                      */
/* ------------------------------------------------------------------ */

var CODE_RE = /^[A-Z][A-Z0-9-]{1,11}$/;

/**
 * item = { code, name, cat, unit, loc, min, note, isNew, newCode }
 * newCode (ย้ายหมวด) = เปลี่ยนรหัสของรายการเดิม เช่น A05 → M06 · ประวัติในชีต บันทึก และ ยกเลิก เปลี่ยนเป็นรหัสใหม่ตามไปด้วย
 *   ป้าย QR เดิมยังสแกนได้ (เก็บรหัสเดิม → รหัสใหม่ไว้ใน Script property MOVED)
 */
function itemSave(item, token) {
  requireAdmin_(token);
  item = item || {};
  var code = clean_(item.code).toUpperCase();
  var newCode = item.isNew ? '' : clean_(item.newCode).toUpperCase();
  if (newCode === code) newCode = '';
  var name = clean_(item.name).slice(0, 120);
  var cat = clean_(item.cat);
  var unit = clean_(item.unit).slice(0, 20);
  var loc = clean_(item.loc).slice(0, 40);
  var note = clean_(item.note).slice(0, 200);
  var min = item.min === '' || item.min === null || item.min === undefined ? '' : Number(item.min);
  if (!CODE_RE.test(code)) throw new Error('รหัสต้องขึ้นต้นด้วยตัวอักษรภาษาอังกฤษ เช่น M21');
  if (newCode && !CODE_RE.test(newCode)) throw new Error('รหัสใหม่ต้องขึ้นต้นด้วยตัวอักษรภาษาอังกฤษ เช่น M21');
  if (!name) throw new Error('กรุณาใส่ชื่อวัสดุ');
  if (!CATS.some(function (c) { return c.name === cat; })) throw new Error('กรุณาเลือกหมวด');
  if (!unit) throw new Error('กรุณาใส่หน่วย');
  if (min !== '' && (isNaN(min) || min < 0 || Math.floor(min) !== min)) throw new Error('จุดสั่งซื้อต้องเป็นจำนวนเต็ม 0 ขึ้นไป');
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sh = sheet_(SHEET.ITEMS);
    var row = itemRow_(sh, code);
    if (item.isNew) {
      if (row) throw new Error('มีรหัส ' + code + ' อยู่แล้ว');
      row = firstEmptyItemRow_(sh);
      if (row > sh.getMaxRows()) sh.insertRowsAfter(sh.getMaxRows(), row - sh.getMaxRows() + 10);
      sh.getRange(row, 1).setValue(code);
      sh.getRange(row, 7, 1, 2).setFormulas([itemFormulas_(row)]);   // คงเหลือ / สถานะ ของแถวใหม่
      dropAlias_(code);
    } else if (!row) {
      throw new Error('ไม่พบรหัสวัสดุ ' + code);
    }
    var renamed = 0;
    if (newCode) {
      if (itemRow_(sh, newCode)) throw new Error('มีรหัส ' + newCode + ' อยู่แล้ว');
      sh.getRange(row, 1).setValue(newCode);   // สูตร คงเหลือ/สถานะ และรายงานปีงบ อ้างแถวนี้อยู่แล้ว จึงตามรหัสใหม่ไปเอง
      renamed = renameInLogs_(code, newCode);
      moveAlias_(code, newCode);
    }
    sh.getRange(row, 2, 1, 5).setValues([[name, cat, unit, loc, min]]);
    sh.getRange(row, 9).setValue(note);
  } finally {
    lock.releaseLock();
  }
  bootChanged_();
  return {
    code: newCode || code, oldCode: newCode ? code : '', renamed: renamed,
    name: name, cat: cat, unit: unit, loc: loc, min: min === '' ? null : min, note: note, color: catColor_(cat), short: catShort_(cat)
  };
}

/**
 * ลบรายการวัสดุ: ล้างแถวในชีต วัสดุ (เก็บสูตร คงเหลือ/สถานะ ไว้ให้รายการใหม่ใช้แถวนี้ต่อ) และย้ายรูปไปถังขยะ
 * ยอดคงเหลือที่ยังไม่เป็น 0 ถูกบันทึก "ปรับยอด" ให้เป็น 0 · ประวัติเบิก/รับเดิมยังอยู่ในชีต บันทึก
 */
function itemDelete(code, token) {
  var me = requireAdmin_(token);
  code = clean_(code).toUpperCase();
  if (!code) throw new Error('ไม่พบรหัสวัสดุ');
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sh = sheet_(SHEET.ITEMS);
    ensureImageColumn_(sh);
    var row = itemRow_(sh, code);
    if (!row) throw new Error('ไม่พบรหัสวัสดุ ' + code);
    var r = sh.getRange(row, 1, 1, 6).getValues()[0];
    var name = String(r[1]).trim(), unit = String(r[3]).trim();
    var bal = balances_()[code] || 0;
    var now = new Date(), bill = '';
    if (bal !== 0) {
      bill = nextBill_('C', now);
      appendRows_(sheet_(SHEET.LOG), [[now, bill, TYPE.ADJ, code, name, -bal, unit, '', me ? me.name : 'ผู้ดูแลคลัง', 'ลบรายการ (ยอดในระบบ ' + bal + ')']]);
    }
    var img = String(sh.getRange(row, IMG_COL).getValue()).trim(), qrOld = '';
    sh.getRange(row, 1, 1, 6).setValues([['', '', '', '', '', '']]);
    sh.getRange(row, 9, 1, 2).setValues([['', '']]);
    if (sh.getMaxColumns() >= QR_COL) {
      var qc = sh.getRange(row, QR_COL);
      qrOld = qrFileId_(qc.getFormula());
      qc.setValue('');
      qc.setNote('');
    }
    trashImage_(img);
    trashImage_(qrOld);
    dropAlias_(code);
    bootChanged_();
    return { code: code, name: name, adjusted: -bal, bill: bill };
  } finally {
    lock.releaseLock();
  }
}

/** เปลี่ยนรหัสในคอลัมน์ รหัส (D) ของชีต บันทึก และ ยกเลิก · คืนจำนวนแถวที่เปลี่ยน */
function renameInLogs_(from, to) {
  var count = 0;
  [SHEET.LOG, SHEET.VOID].forEach(function (name) {
    var sh = ss_().getSheetByName(name);
    var n = sh ? sh.getLastRow() - 1 : 0;
    if (n < 1) return;
    var rng = sh.getRange(2, 4, n, 1), vals = rng.getValues(), hit = 0;
    vals.forEach(function (r) { if (String(r[0]).trim().toUpperCase() === from) { r[0] = to; hit++; } });
    if (hit) { rng.setValues(vals); count += hit; }
  });
  return count;
}

/** รหัสเดิม → รหัสใหม่ ของรายการที่ย้ายหมวด (ให้ป้าย QR เดิมยังสแกนได้) */
function movedMap_() {
  try { return JSON.parse(PropertiesService.getScriptProperties().getProperty('MOVED') || '{}') || {}; } catch (e) { return {}; }
}
function saveMoved_(m) { PropertiesService.getScriptProperties().setProperty('MOVED', JSON.stringify(m)); }
function moveAlias_(from, to) {
  var m = movedMap_();
  Object.keys(m).forEach(function (k) { if (m[k] === from) m[k] = to; });
  m[from] = to;
  delete m[to];
  saveMoved_(m);
}
/** รหัสนี้ถูกลบ หรือถูกใช้เป็นรายการใหม่: เลิกจับคู่รหัสเดิมที่ชี้มา/ชี้ไป */
function dropAlias_(code) {
  var m = movedMap_(), changed = false;
  Object.keys(m).forEach(function (k) { if (k === code || m[k] === code) { delete m[k]; changed = true; } });
  if (changed) saveMoved_(m);
}

function firstEmptyItemRow_(sh) {
  var n = Math.max(1, sh.getLastRow() - 1);
  var codes = sh.getRange(2, 1, n, 1).getValues();
  for (var i = 0; i < codes.length; i++) if (String(codes[i][0]).trim() === '') return i + 2;
  return n + 2;
}

/* ------------------------------------------------------------------ */
/* รูปสินค้า (ผู้ดูแลอัปโหลดจากหน้าเว็บ เก็บใน Google Drive)              */
/* ------------------------------------------------------------------ */

/** บันทึกรูปของวัสดุ  dataUrl = "data:image/jpeg;base64,..." (หน้าเว็บย่อรูปให้แล้ว) */
function setItemImage(code, dataUrl, adminToken) {
  requireAdmin_(adminToken);
  code = String(code || '').trim().toUpperCase();
  var m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+\/=]+)$/.exec(String(dataUrl || ''));
  if (!m) throw new Error('ไฟล์รูปไม่ถูกต้อง ใช้รูป JPG หรือ PNG');
  if (m[2].length > 5 * 1024 * 1024) throw new Error('รูปใหญ่เกินไป');
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sh = sheet_(SHEET.ITEMS);
    ensureImageColumn_(sh);
    var row = itemRow_(sh, code);
    if (!row) throw new Error('ไม่พบรหัสวัสดุ ' + code);
    var name = String(sh.getRange(row, 2).getValue()).trim();
    var ext = m[1] === 'image/png' ? 'png' : m[1] === 'image/webp' ? 'webp' : 'jpg';
    var file = imageFolder_().createFile(Utilities.newBlob(Utilities.base64Decode(m[2]), m[1], code + ' ' + name + '.' + ext));
    try {
      file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    } catch (e) {
      throw new Error('บันทึกรูปแล้วแต่ตั้งค่าแชร์ไม่ได้ (บัญชีนี้อาจไม่อนุญาตแชร์แบบมีลิงก์): ' + e.message);
    }
    var old = String(sh.getRange(row, IMG_COL).getValue()).trim();
    sh.getRange(row, IMG_COL).setValue(file.getId());
    trashImage_(old);
    bootChanged_();
    return { code: code, img: imageUrl_(file.getId()) };
  } finally {
    lock.releaseLock();
  }
}

function removeItemImage(code, adminToken) {
  requireAdmin_(adminToken);
  code = String(code || '').trim().toUpperCase();
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sh = sheet_(SHEET.ITEMS);
    ensureImageColumn_(sh);
    var row = itemRow_(sh, code);
    if (!row) throw new Error('ไม่พบรหัสวัสดุ ' + code);
    var old = String(sh.getRange(row, IMG_COL).getValue()).trim();
    sh.getRange(row, IMG_COL).setValue('');
    trashImage_(old);
    bootChanged_();
    return { code: code, img: '' };
  } finally {
    lock.releaseLock();
  }
}

/**
 * ค่าในคอลัมน์ รูป → URL ที่แสดงได้ (รหัสไฟล์ Drive, ลิงก์แชร์ของ Drive หรือ URL รูปทั่วไป)
 * รูปใน Drive ใช้ลิงก์ lh3 ตรง ๆ: ลิงก์ drive.google.com/thumbnail ต้องเด้งข้ามโดเมน ซึ่ง Safari บน iPhone บล็อกเมื่อหน้านี้อยู่ใน iframe (เช่นใน RT Hub)
 */
function imageUrl_(v) {
  v = String(v === undefined || v === null ? '' : v).trim();
  if (!v) return '';
  if (/^data:image\//.test(v)) return v;
  var id = driveId_(v);
  if (id) return 'https://lh3.googleusercontent.com/d/' + encodeURIComponent(id) + '=w600';
  return /^https:\/\//.test(v) ? v : '';
}

function driveId_(v) {
  if (/^[\w-]{20,}$/.test(v)) return v;
  var m = /(?:drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?(?:export=\w+&)?id=|thumbnail\?id=)|lh3\.googleusercontent\.com\/d\/)([\w-]{20,})/.exec(v);
  return m ? m[1] : '';
}

function trashImage_(v) {
  if (!/^[\w-]{20,}$/.test(v)) return;   // ลบเฉพาะไฟล์ที่ระบบอัปโหลดเอง (เก็บเป็นรหัสไฟล์)
  try { DriveApp.getFileById(v).setTrashed(true); } catch (e) { console.warn('ลบรูปเก่าไม่ได้: ' + e); }
}

/** โฟลเดอร์ "RT-STORE รูปวัสดุ" อยู่ข้างไฟล์ชีต (สร้างครั้งแรกที่ใช้) */
function imageFolder_() {
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty('IMG_FOLDER');
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) {} }
  var parent = null;
  try { parent = DriveApp.getFileById(ss_().getId()).getParents().next(); } catch (e) {}
  var folder = (parent || DriveApp).createFolder('RT-STORE รูปวัสดุ');
  props.setProperty('IMG_FOLDER', folder.getId());
  return folder;
}

function ensureImageColumn_(sh) {
  if (sh.getMaxColumns() < IMG_COL) sh.insertColumnsAfter(sh.getMaxColumns(), IMG_COL - sh.getMaxColumns());
  if (String(sh.getRange(1, IMG_COL).getValue()).trim() === '') sh.getRange(1, IMG_COL).setValue(ITEM_HEADERS[IMG_COL - 1]);
}

function itemRow_(sh, code) {
  var n = sh.getLastRow() - 1;
  if (n < 1) return 0;
  var codes = sh.getRange(2, 1, n, 1).getValues();
  for (var i = 0; i < codes.length; i++) if (String(codes[i][0]).trim().toUpperCase() === code) return i + 2;
  return 0;
}

/* ------------------------------------------------------------------ */
/* หน้าพิมพ์ป้าย QR                                                    */
/* ------------------------------------------------------------------ */

function labelData() {
  var s = settings_();
  return {
    store: s.store,
    url: webUrl_(),
    cats: CATS.map(function (c) { return { name: c.name, short: c.short, color: c.color }; }),
    items: readItems_().map(function (it) {
      return { code: it.code, name: it.name, cat: it.cat, unit: it.unit, loc: it.loc, color: catColor_(it.cat), short: catShort_(it.cat) };
    })
  };
}

/* ------------------------------------------------------------------ */
/* เมนูในชีต, ติดตั้ง, แจ้งเตือน                                            */
/* ------------------------------------------------------------------ */

function onOpen() {
  SpreadsheetApp.getUi().createMenu('RT-STORE')
    .addItem('ลิงก์หน้าเบิก และหน้าพิมพ์ป้าย QR', 'showLinks')
    .addSeparator()
    .addItem('ตั้งค่าชีตและสูตร (ติดตั้งครั้งแรก/ซ่อม)', 'setup')
    .addItem('สร้างรายงานปีงบใหม่', 'buildReport')
    .addItem('เปิดอีเมลสรุปของใกล้หมดทุกเช้า', 'installDailyTrigger')
    .addToUi();
}

function showLinks() {
  var url = webUrl_();
  var html = url
    ? '<div style="font-family:sans-serif;line-height:1.7">' +
      '<b>หน้าเบิก (ใช้เป็นป้าย QR หน้าคลัง)</b><br><a target="_blank" href="' + url + '">' + url + '</a><br><br>' +
      '<b>หน้าพิมพ์ป้าย QR</b><br><a target="_blank" href="' + url + '?p=labels">' + url + '?p=labels</a><br><br>' +
      '<b>หน้าผู้ดูแล</b>: เปิดหน้าเบิก แล้วกด "สำหรับผู้ดูแลคลัง" ด้านล่าง</div>'
    : '<div style="font-family:sans-serif">ยังไม่ได้ Deploy เป็น Web app<br>ไปที่ Extensions → Apps Script → Deploy → New deployment</div>';
  SpreadsheetApp.getUi().showModalDialog(HtmlService.createHtmlOutput(html).setWidth(520).setHeight(260), 'RT-STORE');
}

/** สร้างชีตที่ขาด ใส่หัวตาราง สูตร และรูปแบบ (เรียกซ้ำได้ ไม่ลบข้อมูล) */
function setup() {
  var ss = ss_();
  PropertiesService.getScriptProperties().setProperty('SSID', ss.getId());

  var items = ensureSheet_(SHEET.ITEMS, ITEM_HEADERS);
  var log = ensureSheet_(SHEET.LOG, LOG_HEADERS);
  ensureSheet_(SHEET.VOID, LOG_HEADERS.concat(['ยกเลิกเมื่อ']));
  var st = ss.getSheetByName(SHEET.SETTINGS);
  if (!st) {
    st = ss.insertSheet(SHEET.SETTINGS);
    st.getRange(1, 1, 1, 6).setValues([['ผู้เบิก', '', 'ห้อง', '', 'หัวข้อ', 'ค่า']]);
    st.getRange(2, 5, 5, 2).setValues([
      [SETTING.STORE, 'RT-STORE'], [SETTING.PIN, '1234'], [SETTING.EMAIL, ''],
      [SETTING.UNDO_MIN, 15], [SETTING.URL, '']
    ]);
    st.setFrozenRows(1);
  }
  addMissingSettings_(st, [[SETTING.REQUIRE_LOGIN, 'ไม่'], [SETTING.HUB, ''], [SETTING.HUB_URL, '']]);
  ensureQrColumn_(items);

  ensureImageColumn_(items);
  imageFolder_();
  items.getRange(2, 7, REPORT_ROWS, 2).setFormulas(itemFormulaRows_(REPORT_ROWS));
  items.setFrozenRows(1);
  log.setFrozenRows(1);
  log.getRange('A2:A').setNumberFormat('dd/mm/yyyy hh:mm');
  if (!ss.getSheetByName(SHEET.REPORT)) buildReport();
  bootChanged_();
}

/** สร้าง/สร้างใหม่ ชีต รายงานปีงบ (ปีงบตามเซลล์ C2 ถ้ามี ไม่งั้นใช้ปีงบปัจจุบัน) */
function buildReport() {
  var ss = ss_();
  var sh = ss.getSheetByName(SHEET.REPORT);
  var fy = currentFiscalYear_(new Date());
  if (sh) {
    var v = Number(sh.getRange('C2').getValue());
    if (v > 2500) fy = v;
    sh.clear();
  } else {
    sh = ss.insertSheet(SHEET.REPORT);
  }
  var grid = reportGrid_(fy, REPORT_ROWS);
  if (sh.getMaxColumns() < grid[0].length) sh.insertColumnsAfter(sh.getMaxColumns(), grid[0].length - sh.getMaxColumns());
  sh.getRange(1, 1, grid.length, grid[0].length).setValues(grid.map(function (r) {
    return r.map(function (c) { return c === null ? '' : c; });
  }));
  sh.setFrozenRows(5);
  sh.setFrozenColumns(2);
  sh.getRange(4, 6, 1, 24).setNumberFormat('dd/mm/yyyy');
  for (var m = 0; m < 13; m++) sh.getRange(3, 6 + m * 2, 1, 2).merge();
}

function installDailyTrigger() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'dailyLowStockEmail') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('dailyLowStockEmail').timeBased().everyDays(1).atHour(8).create();
  var email = settings_().email;
  SpreadsheetApp.getUi().alert(email
    ? 'ตั้งแล้ว ระบบจะส่งสรุปของใกล้หมดไปที่ ' + email + ' ทุกเช้า (ประมาณ 8 โมง)'
    : 'ตั้งแล้ว แต่ยังไม่ได้ใส่อีเมลในชีต ตั้งค่า');
}

function dailyLowStockEmail() {
  var low = itemsWithBalance_().filter(function (it) { return it.status !== 'ปกติ'; });
  if (low.length) notifyLow_(low, 'สรุปประจำวัน');
}

/* ------------------------------------------------------------------ */
/* สูตรในชีต (ใช้ทั้งตอน setup และตอนสร้างไฟล์เริ่มต้น)                        */
/* ------------------------------------------------------------------ */

function q_(name) { return "'" + name + "'"; }

/** สูตร คงเหลือ / สถานะ ของชีต วัสดุ แถวที่ row */
function itemFormulas_(row) {
  var L = q_(SHEET.LOG);
  var r = String(row);
  var bal = '=IF($A' + r + '="","",SUMIFS(' + L + '!$F:$F,' + L + '!$D:$D,$A' + r + ',' + L + '!$C:$C,"<>' + TYPE.OUT + '")' +
    '-SUMIFS(' + L + '!$F:$F,' + L + '!$D:$D,$A' + r + ',' + L + '!$C:$C,"' + TYPE.OUT + '"))';
  var st = '=IF($A' + r + '="","",IF($G' + r + '<=0,"หมด",IF(AND($F' + r + '<>"",$G' + r + '<=$F' + r + '),"ใกล้หมด","ปกติ")))';
  return [bal, st];
}

function itemFormulaRows_(n) {
  var out = [];
  for (var i = 0; i < n; i++) out.push(itemFormulas_(i + 2));
  return out;
}

/**
 * ตารางรายงานปีงบ (A1:AG{5+n})
 * แถว 3 = ชื่อเดือน, แถว 4 = วันที่ 1 ของเดือน, แถว 5 = ประเภท (รับเข้า/เบิก) ที่สูตรอ้างอิง
 */
function reportGrid_(fy, n) {
  var L = q_(SHEET.LOG);
  var I = q_(SHEET.ITEMS);
  var cols = 33; // A..AG
  var row = function () { var a = []; for (var i = 0; i < cols; i++) a.push(null); return a; };
  var g = [row(), row(), row(), row(), row()];
  g[0][0] = 'รายงานการรับและเบิกวัสดุ แยกรายเดือน';
  g[1][0] = 'ปีงบประมาณ (พ.ศ.)';
  g[1][2] = fy;
  g[1][4] = '="ตั้งแต่ 1 ต.ค. "&($C$2-1)&" ถึง 30 ก.ย. "&$C$2&"  (แก้ปีงบที่ช่อง C2)"';
  g[2][4] = 'เดือน';
  g[3][4] = 'วันที่ 1 ของเดือน';
  ['รหัส', 'ชื่อวัสดุ', 'หมวด', 'หน่วย', 'ยกมา'].forEach(function (h, i) { g[4][i] = h; });
  for (var m = 0; m < 12; m++) {
    var c1 = 5 + m * 2;          // คอลัมน์ รับเข้า (0-based)
    var a1 = colA1_(c1);
    g[3][c1] = m === 0 ? '=DATE($C$2-544,10,1)' : '=EDATE(' + colA1_(c1 - 2) + '4,1)';
    g[3][c1 + 1] = '=' + a1 + '4';
    g[2][c1] = '=CHOOSE(MONTH(' + a1 + '4),' + TH_MONTHS.map(function (x) { return '"' + x + '"'; }).join(',') + ')&" "&RIGHT(YEAR(' + a1 + '4)+543,2)';
    g[4][c1] = TYPE.IN;
    g[4][c1 + 1] = TYPE.OUT;
  }
  g[2][29] = 'รวมทั้งปี';
  g[4][29] = TYPE.IN;
  g[4][30] = TYPE.OUT;
  g[4][31] = 'ปรับยอด/ยกมา';
  g[4][32] = 'คงเหลือ';
  for (var i = 0; i < n; i++) {
    var r = 6 + i;
    var src = 2 + i;
    var R = String(r);
    var line = row();
    line[0] = '=IF(' + I + '!$A' + src + '="","",' + I + '!$A' + src + ')';
    line[1] = '=IF($A' + R + '="","",' + I + '!$B' + src + ')';
    line[2] = '=IF($A' + R + '="","",' + I + '!$C' + src + ')';
    line[3] = '=IF($A' + R + '="","",' + I + '!$D' + src + ')';
    line[4] = '=IF($A' + R + '="","",SUMIFS(' + L + '!$F:$F,' + L + '!$D:$D,$A' + R + ',' + L + '!$C:$C,"<>' + TYPE.OUT + '",' + L + '!$A:$A,"<"&$F$4)' +
      '-SUMIFS(' + L + '!$F:$F,' + L + '!$D:$D,$A' + R + ',' + L + '!$C:$C,"' + TYPE.OUT + '",' + L + '!$A:$A,"<"&$F$4))';
    for (var c = 5; c < 29; c++) {
      var A = colA1_(c);
      line[c] = '=IF($A' + R + '="","",SUMIFS(' + L + '!$F:$F,' + L + '!$D:$D,$A' + R + ',' + L + '!$C:$C,' + A + '$5,' +
        L + '!$A:$A,">="&' + A + '$4,' + L + '!$A:$A,"<"&EDATE(' + A + '$4,1)))';
    }
    line[29] = '=IF($A' + R + '="","",SUMIF($F$5:$AC$5,AD$5,$F' + R + ':$AC' + R + '))';
    line[30] = '=IF($A' + R + '="","",SUMIF($F$5:$AC$5,AE$5,$F' + R + ':$AC' + R + '))';
    line[31] = '=IF($A' + R + '="","",SUMIFS(' + L + '!$F:$F,' + L + '!$D:$D,$A' + R + ',' + L + '!$C:$C,"' + TYPE.ADJ + '",' + L + '!$A:$A,">="&$F$4,' + L + '!$A:$A,"<"&EDATE($F$4,12))' +
      '+SUMIFS(' + L + '!$F:$F,' + L + '!$D:$D,$A' + R + ',' + L + '!$C:$C,"' + TYPE.OPEN + '",' + L + '!$A:$A,">="&$F$4,' + L + '!$A:$A,"<"&EDATE($F$4,12)))';
    line[32] = '=IF($A' + R + '="","",E' + R + '+AD' + R + '-AE' + R + '+AF' + R + ')';
    g.push(line);
  }
  return g;
}

function colA1_(i) { // 0-based → A1 column letters
  var s = '';
  i += 1;
  while (i > 0) { var m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); }
  return s;
}

/* ------------------------------------------------------------------ */
/* อ่าน/เขียนข้อมูล                                                     */
/* ------------------------------------------------------------------ */

function ss_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (ss) return ss;
  var id = PropertiesService.getScriptProperties().getProperty('SSID');
  if (!id) throw new Error('ไม่พบไฟล์ชีต กรุณาเปิดชีตแล้วเลือกเมนู RT-STORE → ตั้งค่าชีตและสูตร หนึ่งครั้ง');
  return SpreadsheetApp.openById(id);
}

function sheet_(name) {
  var sh = ss_().getSheetByName(name);
  if (!sh) throw new Error('ไม่พบชีต "' + name + '"');
  return sh;
}

function ensureSheet_(name, headers) {
  var ss = ss_();
  var sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.getRange(1, 1, 1, headers.length).setValues([headers]);
  }
  return sh;
}

function readItems_() {
  var sh = sheet_(SHEET.ITEMS);
  var n = sh.getLastRow() - 1;
  if (n < 1) return [];
  // อ่าน A:F และ รูป (J) แยกกัน ไม่แตะคอลัมน์สูตร G:H จะได้ไม่ต้องรอชีตคำนวณ
  var a = sh.getRange(2, 1, n, 6).getValues();
  var extra = sh.getMaxColumns() >= 9 ? sh.getRange(2, 9, n, Math.min(2, sh.getMaxColumns() - 8)).getValues() : null;   // I = หมายเหตุ, J = รูป
  var qr = sh.getMaxColumns() >= QR_COL ? sh.getRange(2, QR_COL, n, 1).getNotes() : null;   // K = QR (โน้ต = รุ่นของไฟล์ QR)
  var out = [];
  a.forEach(function (r, i) {
    if (String(r[0]).trim() === '') return;
    var min = r[5] === '' || r[5] === null ? null : Number(r[5]);
    out.push({
      code: String(r[0]).trim().toUpperCase(),
      name: String(r[1]).trim(),
      cat: String(r[2]).trim(),
      unit: String(r[3]).trim(),
      loc: String(r[4]).trim(),
      min: isNaN(min) ? null : min,
      note: extra ? String(extra[i][0]).trim() : '',
      img: extra && extra[i].length > 1 ? imageUrl_(extra[i][1]) : '',
      qr: qr ? String(qr[i][0] || '').trim() : ''
    });
  });
  return out;
}

function itemMap_() {
  var m = {};
  readItems_().forEach(function (it) { m[it.code] = it; });
  return m;
}

/** คำนวณคงเหลือจากชีต บันทึก (ตรรกะเดียวกับสูตรในชีต วัสดุ) */
/** อ่านชีต บันทึก คอลัมน์ A:F ครั้งเดียว (วันเวลา เลขที่ ประเภท รหัส ชื่อ จำนวน) */
function logRows_() {
  var sh = sheet_(SHEET.LOG);
  var n = sh.getLastRow() - 1;
  return n < 1 ? [] : sh.getRange(2, 1, n, 6).getValues();
}

function balances_(rows) {
  var bal = {};
  (rows || logRows_()).forEach(function (r) {
    var code = String(r[3]).trim().toUpperCase();
    if (!code) return;
    var q = Number(r[5]) || 0;
    bal[code] = (bal[code] || 0) + (String(r[2]).trim() === TYPE.OUT ? -q : q);
  });
  return bal;
}

function itemsWithBalance_(rows) {
  rows = rows || logRows_();
  var bal = balances_(rows);
  var pop = popularity_(180, rows);
  return readItems_().map(function (it) {
    var b = bal[it.code] || 0;
    return {
      code: it.code, name: it.name, cat: it.cat, unit: it.unit, loc: it.loc, min: it.min,
      bal: b, status: status_(b, it.min), color: catColor_(it.cat), short: catShort_(it.cat),
      pop: pop[it.code] || 0, img: it.img, note: it.note, qr: it.qr
    };
  });
}

/** จำนวนครั้งที่ถูกเบิกในช่วง days วันล่าสุด (ใช้แสดง "เบิกบ่อย") */
function popularity_(days, rows) {
  var out = {};
  var since = new Date().getTime() - days * 86400000;
  (rows || logRows_()).forEach(function (r) { // A:D = วันเวลา เลขที่ ประเภท รหัส
    if (String(r[2]).trim() !== TYPE.OUT) return;
    if (!(r[0] instanceof Date) || r[0].getTime() < since) return;
    var code = String(r[3]).trim().toUpperCase();
    out[code] = (out[code] || 0) + 1;
  });
  return out;
}

function status_(bal, min) {
  if (bal <= 0) return 'หมด';
  if (min !== null && min !== undefined && bal <= min) return 'ใกล้หมด';
  return 'ปกติ';
}

function settings_() {
  var sh = ss_().getSheetByName(SHEET.SETTINGS);
  return parseSettings_((sh && sh.getLastRow() > 1) ? sh.getRange(2, 1, sh.getLastRow() - 1, 6).getValues() : []);
}

/** เพิ่มแถวตั้งค่าที่ยังไม่มี (สำหรับชีตที่สร้างจากรุ่นก่อน) ต่อท้ายคอลัมน์ E:F */
function addMissingSettings_(st, pairs) {
  var last = Math.max(st.getLastRow(), 1);
  var keys = last > 1 ? st.getRange(2, 5, last - 1, 1).getValues().map(function (r) { return String(r[0]).trim(); }) : [];
  var lastE = 1;
  keys.forEach(function (k, i) { if (k) lastE = i + 2; });
  pairs.forEach(function (p) {
    if (keys.indexOf(p[0]) >= 0) return;
    lastE++;
    st.getRange(lastE, 5, 1, 2).setValues([p]);
  });
}

function parseSettings_(rows) {
  var map = {};
  rows.forEach(function (r) {
    var k = String(r[4]).trim();
    if (k) map[k] = r[5];
  });
  var undo = Number(map[SETTING.UNDO_MIN]);
  return {
    store: String(map[SETTING.STORE] || 'RT-STORE').trim(),
    pin: String(map[SETTING.PIN] === undefined ? '' : map[SETTING.PIN]).trim(),
    email: String(map[SETTING.EMAIL] || '').trim(),
    undoMin: undo > 0 ? undo : 15,
    url: String(map[SETTING.URL] || '').trim(),
    hub: String(map[SETTING.HUB] || '').trim(),
    hubUrl: String(map[SETTING.HUB_URL] || '').trim(),
    requireLogin: /^(ใช่|yes|true|1)$/i.test(String(map[SETTING.REQUIRE_LOGIN] || '').trim())
  };
}

/** รายชื่อในคอลัมน์ col ของชีต ตั้งค่า (1 = ผู้เบิก, 3 = ห้อง) */
function settingList_(col) {
  return col === 1 ? settingsSheet_().staff : settingsSheet_().rooms;
}

/** อ่านชีต ตั้งค่า A:F ครั้งเดียว: รายชื่อผู้เบิก (A), ห้อง (C), หัวข้อ/ค่า (E:F) */
function settingsSheet_() {
  var sh = ss_().getSheetByName(SHEET.SETTINGS);
  var rows = (sh && sh.getLastRow() > 1) ? sh.getRange(2, 1, sh.getLastRow() - 1, 6).getValues() : [];
  var list = function (c) { return rows.map(function (r) { return String(r[c]).trim(); }).filter(function (v) { return v !== ''; }); };
  return { settings: parseSettings_(rows), staff: list(0), rooms: list(2) };
}

function appendRows_(sh, rows) {
  if (!rows.length) return;
  var start = sh.getLastRow() + 1;
  sh.getRange(start, 1, rows.length, rows[0].length).setValues(rows);
  sh.getRange(start, 1, rows.length, 1).setNumberFormat('dd/mm/yyyy hh:mm');
}

/** เลขที่เอกสาร เช่น W6912-007 (W=เบิก R=รับเข้า C=ตรวจนับ, ปี พ.ศ. 2 หลัก + เดือน) */
function nextBill_(prefix, d) {
  var key = prefix + pad_((d.getFullYear() + 543) % 100, 2) + pad_(d.getMonth() + 1, 2) + '-';
  var sh = sheet_(SHEET.LOG);
  var max = 0;
  if (sh.getLastRow() > 1) {
    sh.getRange(2, 2, sh.getLastRow() - 1, 1).getValues().forEach(function (r) {
      var b = String(r[0]);
      if (b.indexOf(key) === 0) max = Math.max(max, Number(b.slice(key.length)) || 0);
    });
  }
  return key + pad_(max + 1, 3);
}

function voidBill_(bill) {
  var sh = sheet_(SHEET.LOG);
  var n = sh.getLastRow() - 1;
  if (n < 1) throw new Error('ไม่พบใบเบิก ' + bill);
  var vals = sh.getRange(2, 1, n, LOG_HEADERS.length).getValues();
  var rows = [];
  vals.forEach(function (r, i) { if (String(r[1]) === bill) rows.push(i + 2); });
  if (!rows.length) throw new Error('ไม่พบใบเบิก ' + bill);
  var archive = ensureSheet_(SHEET.VOID, LOG_HEADERS.concat(['ยกเลิกเมื่อ']));
  var now = new Date();
  appendRows_(archive, rows.map(function (r) { return vals[r - 2].concat([now]); }));
  rows.reverse().forEach(function (r) { sh.deleteRow(r); });
  return rows.length;
}

/**
 * ตรวจสิทธิ์ผู้ดูแลคลังทุกคำสั่งฝั่งเซิร์ฟเวอร์ · คืนบัญชี LPCH ของผู้ใช้ (โหมด PIN คืน null)
 * ADMIN_EXPIRED = ต้องเข้าสู่ระบบใหม่ · NOT_ADMIN = เข้าสู่ระบบแล้วแต่ไม่ใช่แอดมิน
 */
function requireAdmin_(t) {
  if (lpchUrl_()) {
    var p = lpchUser_(t);
    if (p.error) throw new Error(p.expired ? 'ADMIN_EXPIRED' : p.error);
    if (!isStoreAdmin_(p)) throw new Error('NOT_ADMIN: บัญชี ' + p.name + ' ยังไม่มีสิทธิ์ผู้ดูแลคลัง ขอให้แอดมินเพิ่มชื่อที่ บัญชี → สิทธิ์');
    return p;
  }
  if (!t || CacheService.getScriptCache().get('adm:' + t) !== '1') {
    throw new Error('ADMIN_EXPIRED');
  }
  return null;
}

/** รวมรายการซ้ำ ตรวจจำนวน (allowZero = ตรวจนับ ใส่ 0 ได้) */
function normLines_(lines, allowZero) {
  if (!lines || !lines.length) throw new Error('ยังไม่มีรายการ');
  var merged = {};
  var order = [];
  lines.forEach(function (l) {
    var code = String(l.code || '').trim().toUpperCase();
    var raw = l.qty !== undefined ? l.qty : l.counted;
    var qty = Number(raw);
    if (!code) return;
    if (raw === '' || raw === null || isNaN(qty) || qty < 0 || (!allowZero && qty === 0) || Math.floor(qty) !== qty) {
      throw new Error('จำนวนของ ' + code + ' ไม่ถูกต้อง');
    }
    if (merged[code] === undefined) { merged[code] = 0; order.push(code); }
    merged[code] = allowZero ? qty : merged[code] + qty;
  });
  if (!order.length) throw new Error('ยังไม่มีรายการ');
  return order.map(function (c) { return { code: c, qty: merged[c] }; });
}

function notifyLow_(list, context) {
  var email = settings_().email;
  if (!email) return;
  try {
    var body = list.map(function (it) {
      return it.code + '  ' + it.name + '  เหลือ ' + it.bal + ' ' + it.unit + (it.status === 'หมด' ? '  (หมด)' : '');
    }).join('\n');
    MailApp.sendEmail(email, '[' + settings_().store + '] วัสดุใกล้หมด ' + list.length + ' รายการ',
      context + '\n\n' + body + '\n\nดูรายละเอียดในชีต ' + SHEET.ITEMS + ' (คอลัมน์ สถานะ)');
  } catch (err) {
    console.warn('ส่งอีเมลไม่สำเร็จ: ' + err);
  }
}

function webUrl_(s) {
  s = s || settings_();
  if (s.url) return s.url;
  try { return ScriptApp.getService().getUrl() || ''; } catch (e) { return ''; }
}

function catColor_(cat) {
  for (var i = 0; i < CATS.length; i++) if (CATS[i].name === cat) return CATS[i].color;
  return '#475569';
}

function catShort_(cat) {
  for (var i = 0; i < CATS.length; i++) if (CATS[i].name === cat) return CATS[i].short;
  return cat || 'อื่นๆ';
}

function currentFiscalYear_(d) {
  return d.getFullYear() + 543 + (d.getMonth() >= 9 ? 1 : 0);
}

function thaiDateTime_(d) {
  return d.getDate() + ' ' + TH_MONTHS[d.getMonth()] + ' ' + String(d.getFullYear() + 543).slice(-2) +
    ' ' + pad_(d.getHours(), 2) + ':' + pad_(d.getMinutes(), 2) + ' น.';
}

function pad_(n, w) { var s = String(n); while (s.length < w) s = '0' + s; return s; }
function clean_(v) { return String(v === undefined || v === null ? '' : v).trim().slice(0, 200); }
function joinNote_(a, b) { return [a, b].filter(function (x) { return x; }).join(' · '); }

/* ------------------------------------------------------------------ */
/* ชื่อห้องจาก RT Hub (อ่านชีต Config ของ RT Hub โดยตรง ไม่ต้องแก้ RT Hub)  */
/* ------------------------------------------------------------------ */

var HUB_CACHE_SECONDS = 1800;   // เปลี่ยนชื่อห้องใน RT Hub แล้วคลังตามภายในประมาณ 30 นาที (หรือกด ดึงชื่อห้องใหม่)

/** รหัสไฟล์จากลิงก์ Google Sheet หรือรหัสไฟล์ตรงๆ */
function sheetIdOf_(v) {
  v = String(v || '').trim();
  var m = /\/d\/([\w-]{20,})/.exec(v) || /^([\w-]{20,})$/.exec(v);
  return m ? m[1] : '';
}

/**
 * ห้องจากตั้งค่าของ RT Hub: { ok, tx: ห้องฉาย (ลำดับเดียวกับ Linac 1/2/3), ct: ห้อง CT, err }
 * RT Hub เก็บตั้งค่าในชีต Config (คอลัมน์ A = ชื่อ, B = JSON) · rooms = ["Infinity-6023", …] · ct.rooms = [{ id, label }]
 */
function hubRooms_(force, link) {
  var id = sheetIdOf_(link === undefined ? settings_().hub : link);
  if (!id) return null;
  var cache = CacheService.getScriptCache(), key = 'hubRooms:' + id;
  if (!force) { var hit = cache.get(key); if (hit) { try { return JSON.parse(hit); } catch (e) {} } }
  var out;
  try {
    var sh = SpreadsheetApp.openById(id).getSheetByName('Config');
    if (!sh) throw new Error('ไม่พบชีต Config ในไฟล์นี้ (ต้องเป็นไฟล์ข้อมูลของ RT Hub)');
    var rows = sh.getLastRow() > 1 ? sh.getRange(2, 1, sh.getLastRow() - 1, 2).getValues() : [], cfg = {};
    rows.forEach(function (r) { var k = String(r[0]).trim(); if (k === 'rooms' || k === 'ct') { try { cfg[k] = JSON.parse(r[1]); } catch (e) {} } });
    var str = function (v) { return String(v === null || v === undefined ? '' : v).trim().slice(0, 40); };
    var tx = (Array.isArray(cfg.rooms) ? cfg.rooms : []).map(str).filter(Boolean);
    var ct = (cfg.ct && Array.isArray(cfg.ct.rooms) ? cfg.ct.rooms : []).map(function (r) { return str(r && typeof r === 'object' ? (r.label || r.id) : r); }).filter(Boolean);
    if (!tx.length && !ct.length) throw new Error('ไม่พบรายชื่อห้องในตั้งค่าของ RT Hub');
    out = { ok: true, tx: tx, ct: ct, at: new Date().getTime() };
  } catch (e) {
    out = { ok: false, tx: [], ct: [], err: String(e && e.message || e).slice(0, 200) };
  }
  try { cache.put(key, JSON.stringify(out), out.ok ? HUB_CACHE_SECONDS : 300); } catch (e) {}
  return out;
}

/**
 * ห้องให้เลือกตอนเบิก = ห้องฉาย + ห้อง CT จาก RT Hub + ห้องอื่นของคลัง (คอลัมน์ ห้อง ในชีต ตั้งค่า)
 * ในชีต ตั้งค่า: Linac 1/2/3 = ห้องฉายลำดับที่ 1/2/3 ของ RT Hub · CT-Sim = ห้อง CT ของ RT Hub (ไม่แสดงซ้ำ)
 * alias = ชื่อเดิม → ชื่อจาก RT Hub (มือถือที่จำห้องเดิมไว้เปลี่ยนให้เอง)
 */
function roomsFor_(st) {
  var store = st.rooms, hub = st.settings.hub ? hubRooms_(false, st.settings.hub) : null;
  if (!hub || !hub.ok) return { rooms: store, alias: {} };
  var out = [], alias = {}, rest = [], other = [];
  var add = function (r) { if (r && out.indexOf(r) < 0) out.push(r); };
  hub.tx.forEach(add);
  hub.ct.forEach(add);
  store.forEach(function (r) {
    var m = /^linac\s*(\d+)$/i.exec(r);
    if (m && hub.tx[Number(m[1]) - 1]) { alias[r] = hub.tx[Number(m[1]) - 1]; return; }
    if (/^ct[\s-]*sim$/i.test(r) && hub.ct.length) { alias[r] = hub.ct[0]; return; }
    (/อื่น/.test(r) ? other : rest).push(r);
  });
  rest.forEach(add);
  other.forEach(add);
  return { rooms: out, alias: alias };
}

/** สถานะการเชื่อม RT Hub (หน้า ผู้ดูแล → เชื่อมต่อ) · force = อ่านชีต RT Hub ใหม่ ไม่ใช้ค่าที่จำไว้ */
function hubStatus(force, token) {
  var me = requireAdmin_(token);
  var st = settingsSheet_(), s = st.settings, hub = s.hub ? hubRooms_(!!force, s.hub) : null;
  if (force) bootChanged_();
  var people = notifyTo_(), k = me ? String(me.username || '').toLowerCase() : '';
  var out = {
    link: s.hub, url: s.hubUrl, hub: hub, rooms: roomsFor_(st).rooms, store: st.rooms,
    notify: { lpch: !!lpchUrl_(), ready: hubReady_(s) && !!(hub && hub.ok), people: people, last: [],
      me: me ? { username: k, name: me.name || k, on: people.some(function (p) { return p.username === k; }) } : null }
  };
  if (out.notify.ready) {
    try {
      var sh = SpreadsheetApp.openById(sheetIdOf_(s.hub)).getSheetByName(HUB_QSHEET);
      if (sh && sh.getLastRow() > 1) {
        var n = Math.min(6, sh.getLastRow() - 1);
        out.notify.last = sh.getRange(sh.getLastRow() - n + 1, 1, n, 6).getValues().reverse().map(function (r) {
          return { id: String(r[0]), at: r[1] instanceof Date ? r[1].toISOString() : String(r[1]), title: String(r[3]), result: String(r[5]) };
        });
      }
    } catch (e) { /* อ่านไม่ได้: ไม่แสดงรายการล่าสุด */ }
  }
  return out;
}

/** เขียนค่าหนึ่งช่องในชีต ตั้งค่า (คอลัมน์ E = ชื่อ, F = ค่า) */
function setSetting_(key, value) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sh = sheet_(SHEET.SETTINGS);
    addMissingSettings_(sh, [[key, '']]);
    var n = Math.max(sh.getLastRow() - 1, 1), keys = sh.getRange(2, 5, n, 1).getValues();
    for (var i = 0; i < keys.length; i++) {
      if (String(keys[i][0]).trim() === key) { sh.getRange(i + 2, 6).setValue(value); break; }
    }
  } finally {
    lock.releaseLock();
  }
}

/** บันทึกลิงก์ RT Hub: ชีตข้อมูล (ชื่อห้อง) + หน้าเว็บ …/exec (แจ้งเตือนการเบิก) · ว่าง = เลิกเชื่อม */
function hubSave(link, url, token) {
  requireAdmin_(token);
  link = clean_(link);
  url = clean_(url).replace(/\/(dev|exec)(\?.*)?$/, '/exec').replace(/\?.*$/, '');
  if (link && !sheetIdOf_(link)) throw new Error('วางลิงก์ Google Sheet ข้อมูลของ RT Hub (https://docs.google.com/spreadsheets/d/…)');
  if (url && !HUB_EXEC_RE.test(url)) throw new Error('ลิงก์หน้าเว็บ RT Hub ต้องเป็นลิงก์ https://script.google.com/macros/s/…/exec');
  setSetting_(SETTING.HUB, link ? 'https://docs.google.com/spreadsheets/d/' + sheetIdOf_(link) + '/edit' : '');
  setSetting_(SETTING.HUB_URL, url);
  bootChanged_();
  return hubStatus(true, token);
}

/* ------------------------------------------------------------------ */
/* แจ้งเตือนการเบิกผ่าน RT Hub                                         */
/* (ข้อความส่วนตัวใน RT Hub + Telegram ส่วนตัวที่เชื่อมไว้ใน RT Hub)     */
/* ------------------------------------------------------------------ */
/*
 * ทุกการเบิก / ยกเลิกใบเบิก: เก็บข้อความไว้ใน Script property (เร็ว การเบิกไม่ช้าลง) แล้วหน้าเว็บเรียก hubFlush() ต่อเบื้องหลัง
 * hubFlush เขียนแถวลงชีต RTStoreQueue ในไฟล์ข้อมูลของ RT Hub แล้วเรียก …/exec ของ RT Hub (POST a=store)
 * RT Hub ส่งเข้ากล่องข้อความส่วนตัว + สำเนาเข้า Telegram ส่วนตัวที่ผู้รับเชื่อมไว้ใน RT Hub แล้วเขียนผลกลับในแถวเดียวกัน
 * (RT Hub เชื่อถือเฉพาะแถวในไฟล์ข้อมูลของตัวเอง ไม่ต้องมีรหัสลับ) · ส่งไม่สำเร็จ = แถวรออยู่ RT Hub ส่งครั้งถัดไปที่ถูกเรียก
 * ผู้รับ = แอดมินของคลัง (ผู้ดูแล → สิทธิ์) ที่ไม่ได้ปิดรับ + ผู้ดูแลระบบ LPCH ที่กดรับเอง · ต้องเชื่อม LPCH (ใช้ชื่อผู้ใช้เดียวกับ RT Hub)
 */
var HUBQ_PREFIX = 'HUBQ:', NOTIFY_PREF = 'NOTIFY_PREF', HUB_QSHEET = 'RTStoreQueue';
var HUB_QHEAD = ['id', 'เวลา', 'ถึง (ชื่อผู้ใช้ LPCH=ชื่อ)', 'หัวข้อ', 'ข้อความ', 'ผล (RT Hub เขียน)'];
var HUB_EXEC_RE = /^https:\/\/script\.google\.com\/(?:a\/macros\/[\w.-]+|macros)\/s\/[\w-]{20,}\/exec$/;

function hubReady_(s) { s = s || settings_(); return !!(lpchUrl_() && sheetIdOf_(s.hub) && HUB_EXEC_RE.test(s.hubUrl || '')); }
function notifyPrefs_() {
  try { var o = JSON.parse(PropertiesService.getScriptProperties().getProperty(NOTIFY_PREF) || '{}'); return o && typeof o === 'object' ? o : {}; } catch (e) { return {}; }
}

/** ผู้รับแจ้งเตือน [{ username, name }] */
function notifyTo_() {
  if (!lpchUrl_()) return [];
  var pref = notifyPrefs_(), out = [], seen = {};
  storeAdmins_().forEach(function (a) {
    var k = String(a.username || '').trim().toLowerCase();
    if (!k || seen[k] || (pref[k] && pref[k].on === false)) return;
    seen[k] = 1; out.push({ username: k, name: a.name || a.username });
  });
  Object.keys(pref).forEach(function (k) {
    if (!seen[k] && pref[k] && pref[k].on === true) { seen[k] = 1; out.push({ username: k, name: pref[k].name || k }); }
  });
  return out;
}

/** เก็บข้อความไว้ส่ง (ไม่เปิดไฟล์อื่น ใช้เวลาน้อย) · คืน true เมื่อเก็บแล้ว */
function hubQueue_(id, title, text, to) {
  try {
    if (!hubReady_()) return false;
    to = to || notifyTo_();
    if (!to.length) return false;
    var props = PropertiesService.getScriptProperties();
    var waiting = Object.keys(props.getProperties()).filter(function (k) { return k.indexOf(HUBQ_PREFIX) === 0; }).sort();
    waiting.slice(0, Math.max(0, waiting.length - 49)).forEach(function (k) { props.deleteProperty(k); });   // ค้างเกิน 50 = ทิ้งข้อความเก่าสุด
    var at = new Date();
    props.setProperty(HUBQ_PREFIX + at.getTime().toString(36) + Utilities.getUuid().slice(0, 4), JSON.stringify({
      id: String(id).slice(0, 60), at: at.toISOString(),
      to: to.map(function (t) { return t.username + '=' + String(t.name || t.username).replace(/[,=\n]/g, ' ').slice(0, 60); }).join(', '),
      title: String(title).slice(0, 120), text: String(text).slice(0, 1000)
    }));
    return true;
  } catch (e) { console.warn('hubQueue_: ' + (e && e.message)); return false; }
}

/** ข้อความแจ้งการเบิก: ใบเบิก ผู้เบิก ห้อง รายการ ยอดคงเหลือ ของใกล้หมด */
function hubWithdraw_(r, note) {
  var lines = r.lines.map(function (l) {
    return '• ' + l.name + ' (' + l.code + ') ' + l.qty + ' ' + l.unit + ' · เหลือ ' + l.bal + (l.status === 'หมด' ? ' 🔴 หมด' : l.status === 'ใกล้หมด' ? ' 🟠 ใกล้หมด' : '');
  });
  var text = 'ผู้เบิก ' + r.person + ' · ห้อง ' + r.room + '\n', more = 0;
  while (lines.length && (text + lines.join('\n')).length > 850) { lines.pop(); more++; }
  text += lines.join('\n') + (more ? '\n… และอีก ' + more + ' รายการ' : '') + (note ? '\nหมายเหตุ: ' + String(note).slice(0, 100) : '') + '\n' + r.time;
  return hubQueue_(r.bill, '🧾 เบิกวัสดุ ' + r.bill, text);
}

function hubQueueSheet_(link) {
  var ss = SpreadsheetApp.openById(sheetIdOf_(link)), sh = ss.getSheetByName(HUB_QSHEET);
  if (!sh) {
    sh = ss.insertSheet(HUB_QSHEET);
    sh.getRange(1, 1, 1, HUB_QHEAD.length).setValues([HUB_QHEAD]);
    try { sh.setFrozenRows(1); sh.getRange(1, 1, 1, HUB_QHEAD.length).setFontWeight('bold'); } catch (e) {}
  }
  return sh;
}

/**
 * ส่งข้อความที่ค้างให้ RT Hub (หน้าเว็บเรียกต่อเบื้องหลังหลังเบิก / ยกเลิกใบเบิก · ใครเรียกก็ได้: ส่งเฉพาะที่ระบบเก็บไว้เอง)
 * คืน { sent: จำนวนแถวที่เขียน, hub: 'ok' | ข้อความผิดพลาด }
 */
function hubFlush() {
  var props = PropertiesService.getScriptProperties();
  var keys = Object.keys(props.getProperties()).filter(function (k) { return k.indexOf(HUBQ_PREFIX) === 0; }).sort();
  if (!keys.length) return { sent: 0 };
  var s = settings_();
  if (!hubReady_(s)) { keys.forEach(function (k) { props.deleteProperty(k); }); return { sent: 0 }; }
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) return { sent: 0, busy: true };   // อีกคำขอกำลังส่ง
  var rows = [];
  try {
    keys.forEach(function (k) {
      var v = props.getProperty(k);   // อ่านใหม่ภายใต้ล็อก
      if (!v) return;
      try { var x = JSON.parse(v); rows.push({ k: k, r: [x.id, x.at, x.to, x.title, x.text, ''] }); } catch (e) { props.deleteProperty(k); }
    });
    if (rows.length) {
      var sh = hubQueueSheet_(s.hub);
      sh.getRange(sh.getLastRow() + 1, 1, rows.length, 6).setNumberFormat('@').setValues(rows.map(function (x) { return x.r; }));
      rows.forEach(function (x) { props.deleteProperty(x.k); });
    }
  } catch (e) {
    return { sent: 0, hub: 'เขียนชีต RT Hub ไม่ได้: ' + String(e && e.message || e).slice(0, 150) };
  } finally {
    lock.releaseLock();
  }
  return { sent: rows.length, hub: hubPing_(s.hubUrl) };
}

/** เรียก RT Hub ให้ส่งแถวที่รออยู่ทันที */
function hubPing_(url) {
  try {
    var res = UrlFetchApp.fetch(url, { method: 'post', payload: { a: 'store' }, muteHttpExceptions: true, followRedirects: true });
    var j = null;
    try { j = JSON.parse(res.getContentText()); } catch (e) { return 'RT Hub ยังไม่รองรับ (Deploy Code.gs ของ RT Hub รุ่นที่มี doPost) · HTTP ' + res.getResponseCode(); }
    return j && j.ok ? 'ok' : 'RT Hub: ' + ((j && j.err) || 'ส่งไม่สำเร็จ');
  } catch (e) { return 'เรียก RT Hub ไม่ได้: ' + String(e && e.message || e).slice(0, 150); }
}

/** รับ / ไม่รับแจ้งเตือนการเบิก (ของตัวเอง) */
function notifyMe(on, token) {
  var me = requireAdmin_(token);
  if (!me) throw new Error('ใช้ได้เมื่อเข้าสู่ระบบด้วยบัญชี LPCH (RT Hub)');
  var pref = notifyPrefs_(), k = String(me.username).toLowerCase();
  pref[k] = { on: !!on, name: me.name || me.username };
  PropertiesService.getScriptProperties().setProperty(NOTIFY_PREF, JSON.stringify(pref));
  return hubStatus(false, token);
}

/** ส่งข้อความทดสอบถึงตัวเอง (กล่องข้อความ RT Hub + Telegram ที่เชื่อมไว้ใน RT Hub) · คืน { flush, status } */
function notifyTest(token) {
  var me = requireAdmin_(token);
  if (!me) throw new Error('ใช้ได้เมื่อเข้าสู่ระบบด้วยบัญชี LPCH (RT Hub)');
  if (!hubReady_()) throw new Error('ใส่ลิงก์ชีตข้อมูลและลิงก์หน้าเว็บของ RT Hub ก่อน');
  var k = String(me.username).toLowerCase(), store = settings_().store;
  hubQueue_('TEST-' + new Date().getTime().toString(36), '🔔 ทดสอบแจ้งเตือนจาก ' + store,
    'ข้อความแจ้งการเบิกวัสดุจะมาที่กล่องข้อความนี้ และ Telegram ส่วนตัวที่เชื่อมไว้ใน RT Hub', [{ username: k, name: me.name || k }]);
  var f = hubFlush();
  return { flush: f, status: hubStatus(false, token) };
}

/* ------------------------------------------------------------------ */
/* ไฟล์ QR ของวัสดุทุกชิ้น (โฟลเดอร์ "RT-STORE QR" + ภาพในคอลัมน์ QR)      */
/* ------------------------------------------------------------------ */
/*
 * หน้าเว็บของผู้ดูแลวาดภาพ QR (QR + รหัส + ชื่อ) แล้วส่งมาเก็บเป็น PNG ในโฟลเดอร์ Drive "RT-STORE QR" ข้างไฟล์ชีต
 * ช่อง QR (คอลัมน์ K) = =IMAGE(ลิงก์ไฟล์) · โน้ตของช่อง = รุ่นของ QR (รหัส ชื่อ ลิงก์หน้าเว็บ) ถ้าไม่ตรงหน้าเว็บของผู้ดูแลสร้างใหม่ให้เอง
 * รายการใหม่ / ย้ายหมวด / แก้ชื่อ = ได้ไฟล์ใหม่ (ไฟล์เดิมไปถังขยะ) · ลบรายการ = ไฟล์ไปถังขยะ
 */
function qrFolder_() {
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty('QR_FOLDER');
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) {} }
  var parent = null;
  try { parent = DriveApp.getFileById(ss_().getId()).getParents().next(); } catch (e) {}
  var folder = (parent || DriveApp).createFolder('RT-STORE QR');
  props.setProperty('QR_FOLDER', folder.getId());
  return folder;
}
function qrFolderUrl_() {
  var id = PropertiesService.getScriptProperties().getProperty('QR_FOLDER');
  if (!id) return '';
  try { return DriveApp.getFolderById(id).getUrl(); } catch (e) { return ''; }
}
function ensureQrColumn_(sh) {
  if (sh.getMaxColumns() < QR_COL) sh.insertColumnsAfter(sh.getMaxColumns(), QR_COL - sh.getMaxColumns());
  if (String(sh.getRange(1, QR_COL).getValue()).trim() === '') sh.getRange(1, QR_COL).setValue('QR');
}
function qrFileId_(formula) { var m = /\/d\/([\w-]{20,})/.exec(String(formula || '')); return m ? m[1] : ''; }

/**
 * บันทึกไฟล์ QR หลายรายการ · list = [{ code, name, sig, png: 'data:image/png;base64,…' }] (ไม่เกิน 8 ต่อครั้ง)
 * สร้างไฟล์นอกล็อก (Drive ช้า) แล้วค่อยเขียนชีตในล็อก · คืน { done: [{ code, sig }], folder }
 */
function setItemQrs(list, token) {
  requireAdmin_(token);
  list = (Array.isArray(list) ? list : []).slice(0, 8);
  var made = [];
  list.forEach(function (l) {
    var code = clean_(l && l.code).toUpperCase(), sig = clean_(l && l.sig).slice(0, 40);
    var m = /^data:image\/png;base64,([A-Za-z0-9+\/=]+)$/.exec(String((l && l.png) || ''));
    if (!code || !sig || !m) throw new Error('ไฟล์ QR ของ ' + (code || '?') + ' ไม่ถูกต้อง');
    if (m[1].length > 1024 * 1024) throw new Error('ไฟล์ QR ของ ' + code + ' ใหญ่เกินไป');
    made.push({ code: code, sig: sig, b64: m[1], name: clean_(l.name).slice(0, 80) });
  });
  if (!made.length) return { done: [], folder: qrFolderUrl_() };
  var folder = qrFolder_();
  made.forEach(function (x) {
    var file = folder.createFile(Utilities.newBlob(Utilities.base64Decode(x.b64), 'image/png', 'QR ' + x.code + (x.name ? ' ' + x.name : '') + '.png'));
    try { file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch (e) { /* ภาพในชีตอาจไม่ขึ้น แต่ไฟล์ยังใช้ได้ */ }
    x.id = file.getId();
  });
  var done = [], trash = [];
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sh = sheet_(SHEET.ITEMS);
    ensureQrColumn_(sh);
    made.forEach(function (x) {
      var row = itemRow_(sh, x.code);
      if (!row) { trash.push(x.id); return; }   // รายการถูกลบ / ย้ายรหัสระหว่างสร้าง
      var cell = sh.getRange(row, QR_COL), old = qrFileId_(cell.getFormula());
      cell.setFormula('=IMAGE("https://lh3.googleusercontent.com/d/' + x.id + '")');
      cell.setNote(x.sig);
      if (old && old !== x.id) trash.push(old);
      done.push({ code: x.code, sig: x.sig });
    });
  } finally {
    lock.releaseLock();
  }
  trash.forEach(trashImage_);
  if (done.length) bootChanged_();
  return { done: done, folder: qrFolderUrl_() };
}

/* ------------------------------------------------------------------ */
/* ส่งออก Excel (ผู้ดูแล → ภาพรวม → ส่งออก Excel)                      */
/* หน้าเว็บสร้างไฟล์ .xlsx เองจากข้อมูลชุดนี้ ไม่สร้างไฟล์ใน Drive       */
/* ------------------------------------------------------------------ */

var NO_ROOM = 'ไม่ระบุห้อง';

/** เป็นวันเวลาที่ใช้ได้ (ไม่พึ่ง instanceof เผื่อค่ามาจากคนละ realm) */
function isDate_(v) { return Object.prototype.toString.call(v) === '[object Date]' && !isNaN(v.getTime()); }

/** วันเวลา → เลขวันที่แบบ Excel (เวลาตามเขตเวลาของสคริปต์ ปัดเป็นวินาที) */
function excelDate_(d) {
  return Math.round(((d.getTime() - d.getTimezoneOffset() * 60000) / 86400000 + 25569) * 86400) / 86400;
}

/** ปีงบ (พ.ศ.) ที่มีข้อมูลในชีต บันทึก ใหม่ก่อน · มีปีงบปัจจุบันเสมอ */
function exportYears_(rows) {
  var cur = currentFiscalYear_(new Date()), seen = {};
  seen[cur] = 1;
  rows.forEach(function (r) { if (isDate_(r[0])) seen[currentFiscalYear_(r[0])] = 1; });
  return Object.keys(seen).map(Number).filter(function (y) { return y > 2500 && y <= cur + 1; })
    .sort(function (a, b) { return b - a; });
}

/**
 * ข้อมูลไฟล์ Excel ของปีงบ fy (พ.ศ.)
 *   items = คงคลังตอนนี้ · sum = สรุปรับ/เบิกรายเดือน (ตรรกะเดียวกับชีต รายงานปีงบ) + เบิกแยกห้อง · log = บันทึกทุกรายการของปีงบ
 * ยกมา = ยอดก่อน 1 ต.ค. · ปรับยอด/ยกมา = แถว ปรับยอด และ ยกมา ในปีงบ · คงเหลือ = ยกมา + รับเข้า − เบิก + ปรับยอด/ยกมา
 * ห้องเดิม (Linac 1, CT-Sim) นับรวมกับชื่อห้องใน RT Hub
 */
function exportData(fy, token) {
  requireAdmin_(token);
  var now = new Date(), cur = currentFiscalYear_(now);
  fy = Math.round(Number(fy)) || cur;
  if (fy < 2500 || fy > cur + 1) throw new Error('ปีงบประมาณไม่ถูกต้อง');
  var sh = sheet_(SHEET.LOG), n = sh.getLastRow() - 1;
  var rows = n > 0 ? sh.getRange(2, 1, n, LOG_HEADERS.length).getValues() : [];
  var y0 = fy - 544, t0 = new Date(y0, 9, 1).getTime(), t1 = new Date(y0 + 1, 9, 1).getTime();
  var st = settingsSheet_(), rm = roomsFor_(st), items = itemsWithBalance_(rows);
  var by = {}, order = [], bills = {}, log = [];
  var line = function (code, name, cat, unit) {
    if (!by[code]) {
      by[code] = { code: code, name: name, cat: cat, unit: unit, open: 0, m: [], tin: 0, tout: 0, adj: 0, rooms: {} };
      for (var i = 0; i < 12; i++) by[code].m.push([0, 0]);
      order.push(code);
    }
    return by[code];
  };
  items.forEach(function (it) { line(it.code, it.name, it.cat, it.unit); });
  rows.forEach(function (r) {
    var code = String(r[3]).trim().toUpperCase();
    if (!code || !isDate_(r[0])) return;
    var t = r[0].getTime(), q = Number(r[5]) || 0, type = String(r[2]).trim();
    if (t >= t1) return;
    var s = by[code] || line(code, String(r[4]).trim(), '', String(r[6]).trim());
    if (t < t0) { s.open += type === TYPE.OUT ? -q : q; return; }
    var mi = (r[0].getFullYear() - y0) * 12 + r[0].getMonth() - 9;
    if (type === TYPE.IN) { s.m[mi][0] += q; s.tin += q; }
    else if (type === TYPE.OUT) {
      s.m[mi][1] += q; s.tout += q;
      var room = String(r[7]).trim();
      room = rm.alias[room] || room || NO_ROOM;
      s.rooms[room] = (s.rooms[room] || 0) + q;
      var bill = String(r[1]).trim();
      if (bill) { bills[room] = bills[room] || {}; bills[room][bill] = 1; }
    } else s.adj += q;            // ปรับยอด / ยกมา (และประเภทอื่นที่ไม่ใช่ เบิก ซึ่งคงเหลือนับเป็นยอดบวก)
    log.push([excelDate_(r[0]), String(r[1]), type, code, String(r[4]), q, String(r[6]), String(r[7]), String(r[8]), String(r[9])]);
  });
  var sum = order.map(function (c) { return by[c]; }).filter(function (s, i) { return i < items.length || s.open || s.tin || s.tout || s.adj; });
  var used = {};
  sum.forEach(function (s) { Object.keys(s.rooms).forEach(function (r) { used[r] = 1; }); });
  var rooms = rm.rooms.filter(function (r) { return used[r]; });
  Object.keys(used).filter(function (r) { return rooms.indexOf(r) < 0 && r !== NO_ROOM; }).sort().forEach(function (r) { rooms.push(r); });
  if (used[NO_ROOM]) rooms.push(NO_ROOM);
  var months = [];
  for (var i = 0; i < 12; i++) {
    var d = new Date(y0, 9 + i, 1);
    months.push(TH_MONTHS[d.getMonth()] + ' ' + String(d.getFullYear() + 543).slice(-2));
  }
  return {
    store: st.settings.store, fy: fy, years: exportYears_(rows),
    at: excelDate_(now), atText: thaiDateTime_(now),
    stamp: now.getDate() + '-' + (now.getMonth() + 1) + '-' + String(now.getFullYear() + 543).slice(-2),
    range: '1 ต.ค. ' + String(fy - 1).slice(-2) + ' – 30 ก.ย. ' + String(fy).slice(-2),
    months: months, rooms: rooms,
    items: items.map(function (it) {
      return { code: it.code, name: it.name, cat: it.cat, unit: it.unit, loc: it.loc, min: it.min, bal: it.bal, status: it.status, note: it.note };
    }),
    sum: sum.map(function (s) {
      return {
        code: s.code, name: s.name, cat: s.cat, unit: s.unit, open: s.open, m: s.m, tin: s.tin, tout: s.tout, adj: s.adj,
        end: s.open + s.tin - s.tout + s.adj, rooms: rooms.map(function (r) { return s.rooms[r] || 0; })
      };
    }),
    bills: rooms.map(function (r) { return bills[r] ? Object.keys(bills[r]).length : 0; }),
    log: log
  };
}
