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
  URL: 'ลิงก์หน้าเว็บ (เว้นว่างได้)'
};

var REPORT_ROWS = 250;          // จำนวนแถวรายการในรายงาน/สูตร (รองรับวัสดุเพิ่มได้)
var TH_MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];

/* ------------------------------------------------------------------ */
/* Web app                                                             */
/* ------------------------------------------------------------------ */

function doGet(e) {
  var p = (e && e.parameter) || {};
  var labels = p.p === 'labels';
  return HtmlService.createHtmlOutputFromFile(labels ? 'Labels' : 'Index')
    .setTitle(labels ? 'พิมพ์ป้าย QR' : 'เบิกวัสดุ')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, viewport-fit=cover');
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
  return {
    store: st.settings.store,
    items: itemsWithBalance_(),
    staff: st.staff,
    rooms: st.rooms,
    undoMin: st.settings.undoMin,
    cats: CATS.map(function (c) { return { name: c.name, short: c.short, color: c.color }; }),
    url: webUrl_(st.settings),
    at: new Date().getTime()
  };
}

/* ข้อมูลหน้าร้านเก็บใน cache 10 นาที ล้างทุกครั้งที่มีการเบิก/รับ/ตรวจนับ/แก้ชีต */
var BOOT_KEY = 'boot';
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
    return { bill: bill, removed: n };
  } finally {
    lock.releaseLock();
  }
}

/* ------------------------------------------------------------------ */
/* ผู้ดูแลคลัง (ต้องใส่ PIN)                                             */
/* ------------------------------------------------------------------ */

function adminLogin(pin) {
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
  requireAdmin_(adminToken);
  req = req || {};
  var person = clean_(req.person);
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
  requireAdmin_(adminToken);
  req = req || {};
  var person = clean_(req.person);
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
  var low = itemsWithBalance_().filter(function (it) { return it.status !== 'ปกติ'; })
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
  return { low: low, recent: recent };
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

/** ค่าในคอลัมน์ รูป → URL ที่แสดงได้ (รหัสไฟล์ Drive, ลิงก์แชร์ของ Drive หรือ URL รูปทั่วไป) */
function imageUrl_(v) {
  v = String(v === undefined || v === null ? '' : v).trim();
  if (!v) return '';
  if (/^data:image\//.test(v)) return v;
  var id = driveId_(v);
  if (id) return 'https://drive.google.com/thumbnail?id=' + encodeURIComponent(id) + '&sz=w600';
  return /^https:\/\//.test(v) ? v : '';
}

function driveId_(v) {
  if (/^[\w-]{20,}$/.test(v)) return v;
  var m = /drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?(?:export=\w+&)?id=|thumbnail\?id=)([\w-]{20,})/.exec(v);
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
  var img = sh.getMaxColumns() >= IMG_COL ? sh.getRange(2, IMG_COL, n, 1).getValues() : null;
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
      img: img ? imageUrl_(img[i][0]) : ''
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

function itemsWithBalance_() {
  var rows = logRows_();
  var bal = balances_(rows);
  var pop = popularity_(180, rows);
  return readItems_().map(function (it) {
    var b = bal[it.code] || 0;
    return {
      code: it.code, name: it.name, cat: it.cat, unit: it.unit, loc: it.loc, min: it.min,
      bal: b, status: status_(b, it.min), color: catColor_(it.cat), short: catShort_(it.cat),
      pop: pop[it.code] || 0, img: it.img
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
    url: String(map[SETTING.URL] || '').trim()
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

function requireAdmin_(t) {
  if (!t || CacheService.getScriptCache().get('adm:' + t) !== '1') {
    throw new Error('ADMIN_EXPIRED');
  }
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
