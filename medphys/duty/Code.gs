/**
 * LPCH ตารางเวร — Apps Script (ผูกกับ Google Sheet "LPCH ตารางเวร")
 * กลุ่มงานรังสีรักษา · โรงพยาบาลมะเร็งลำปาง
 *
 * หน้าเว็บ = PAGE_URL (GitHub · อัปเดตเองไม่ต้อง Deploy ใหม่ · เก็บไว้ 10 นาที · …/exec?refresh=1 โหลดใหม่ทันที) หรือไฟล์ index ในโปรเจกต์ · แสดงในแถบย่อย "ตารางเวร" ของ LPCH RT Hub (RO Jobs · RTT/RA Jobs · Planning · Nurse)
 * เข้าสู่ระบบ: บัตรผ่านจาก RT Hub (…/exec?embed=1&sso=<บัตร>&team=<ทีม>&theme=light|dark) หรือชื่อผู้ใช้/รหัสผ่าน LPCH RO Workspace
 * ข้อมูล: แท็บ Data (path · json · updatedAt · by) = เอกสาร config/app, teams/<ทีม>, months/<ทีม>_<YYYY-MM>
 *         แท็บ Users = ผู้ที่เคยเข้าใช้ (ให้แอดมินเลือกเป็นผู้จัดเวร) · แท็บ "<ทีม> <YYYY-MM>" = ตารางเวรแบบอ่านง่าย (เขียนใหม่ทุกครั้งที่บันทึก)
 * สิทธิ์: แอดมินหลัก (บัญชีแอดมินของ LPCH RO Workspace + รายชื่อใน ตั้งค่า → ผู้จัดเวร) แก้ได้ทุกทีมและตั้งผู้จัดเวร
 *         ผู้จัดเวรของทีม (config.teamAdmins[ทีม]) แก้ตารางเวรและตั้งค่าของทีมนั้น · คนอื่นดูอย่างเดียว
 * ปฏิทินแผนก RT Hub (2026-12-17.2): …/exec?api=cal&ym=YYYY-MM&sso=<บัตร> หรือ &sid=<เซสชันจากครั้งก่อน> = JSON เวรรายวันของทุกทีม (ชื่อ · รหัสเวร · สี · ไม่มีค่าตอบแทน)
 * เวร S1 (2026-12-18.2): …/exec?api=s1right&sso=<บัตร> = บัญชีนี้เป็นผู้จัดเวรทีมแพทย์ไหม (RT Hub ใช้ให้ผู้จัดเวรแก้เวร S1 ในแจกงานแพทย์ได้)
 * Deploy: Web app · Execute as: Me · Who has access: Anyone
 */
const APP_NAME = 'LPCH ตารางเวร';
const LPCH_URL = 'https://script.google.com/macros/s/AKfycbwBVKgsqip8pavg0H-ibZFcR-9petxW12W3A8eNkO5CI8swiRIk347QMh42JryQJ_k/exec';
const CODE_VERSION = '2026-12-18.2';
const SESSION_SECONDS = 6 * 3600;
const PAGE_URL = 'https://raw.githubusercontent.com/nattayee/nattayee/refs/heads/claude/vigilant-bardeen-py5nxb/medphys/duty/index.html';
const PAGE_CACHE_SECONDS = 600;
const DATA_SHEET = 'Data', USERS_SHEET = 'Users';
const SEED = {};   // ข้อมูลเริ่มต้น (รายชื่อ · เวรเดิม) ใส่เฉพาะในโปรเจกต์ Apps Script ไม่เก็บใน GitHub

function doGet(e) {
  const p = (e && e.parameter) || {};
  if (p.ping) return ContentService.createTextOutput(JSON.stringify({ app: 'lpch-duty', codeVersion: CODE_VERSION })).setMimeType(ContentService.MimeType.JSON);
  if (p.api === 's1right') {   // 2026-12-18.2: RT Hub (Code.gs ฝั่งเซิร์ฟเวอร์) ถามว่าบัญชีนี้เป็นผู้จัดเวรทีมแพทย์ไหม → ให้แก้เวร S1 ในแจกงานแพทย์ได้
    let out;
    try { out = s1RightApi_(p); } catch (err) { out = { ok: false, error: String(err && err.message || err) }; }
    return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
  }
  if (p.api === 'cal') {
    let out;
    try { out = calApi_(p); } catch (err) { out = { ok: false, error: String(err && err.message || err) }; }
    return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
  }
  const vars = { DUTY_TEAM: String(p.team || '').slice(0, 40), DUTY_THEME: /^(light|dark)$/.test(p.theme || '') ? p.theme : '', DUTY_EMBED: p.embed ? 1 : 0 };
  if (p.sso) {
    try {
      const out = lpchCall_({ action: 'ssoRedeem', ticket: String(p.sso).slice(0, 500) });
      vars.DUTY_SID = newSession_(profile_(out.user), out.token);
    } catch (err) { vars.DUTY_ERR = String(err && err.message || err); }
  }
  const html = page_(!!p.refresh);
  const tag = '<script>' + Object.keys(vars).map(k => 'window.' + k + '=' + JSON.stringify(vars[k]).replace(/</g, '\\u003c') + ';').join('') + '</script>';
  const m = /<head(\s[^>]*)?>/i.exec(html), at = m ? m.index + m[0].length : 0;
  return HtmlService.createHtmlOutput(html.slice(0, at) + tag + html.slice(at))
    .setTitle('ตารางเวร')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

/* ---------- หน้าเว็บ: GitHub (แคชเป็นชิ้นละ 30,000 ตัวอักษร) หรือไฟล์ index ในโปรเจกต์ ---------- */
function page_(refresh) {
  const ok = h => !!h && /<\/html>\s*$/i.test(h), c = CacheService.getScriptCache();
  let html = '';
  if (!refresh) { const n = +(c.get('page_n') || 0); if (n) { const keys = []; for (let i = 0; i < n; i++) keys.push('page_' + i); const got = c.getAll(keys); html = keys.every(k => got[k] != null) ? keys.map(k => got[k]).join('') : ''; } }
  if (!ok(html)) {
    try { const r = UrlFetchApp.fetch(PAGE_URL + '?t=' + Date.now(), { muteHttpExceptions: true }); html = r.getResponseCode() === 200 ? r.getContentText('UTF-8') : ''; } catch (e) { html = ''; }
    if (ok(html)) { const parts = {}; let n = 0; for (let i = 0; i < html.length; i += 30000) parts['page_' + (n++)] = html.slice(i, i + 30000); parts.page_n = String(n); try { c.putAll(parts, PAGE_CACHE_SECONDS); } catch (e) { /* แคชเต็ม */ } }
  }
  if (ok(html)) return html;
  try { return HtmlService.createHtmlOutputFromFile('index').getContent(); } catch (e) { /* ไม่มีไฟล์ index */ }
  return '<!doctype html><html><head><meta charset="utf-8"></head><body><p style="font:16px sans-serif;padding:24px">โหลดหน้าตารางเวรไม่ได้ ลองกดโหลดใหม่อีกครั้ง</p></body></html>';
}

/* ---------- LPCH RO Workspace ---------- */
function lpchCall_(req) {
  let res = null, out = null;
  for (let i = 0; i < 3; i++) {
    try { res = UrlFetchApp.fetch(LPCH_URL, { method: 'post', contentType: 'application/json', payload: JSON.stringify(req), muteHttpExceptions: true }); }
    catch (e) { if (i >= 1) throw new Error('เชื่อมต่อ LPCH RO Workspace ไม่ได้ชั่วคราว ลองใหม่อีกครั้ง'); Utilities.sleep(1200); continue; }
    try { out = JSON.parse(res.getContentText('UTF-8')); } catch (e) { out = null; }
    if (out && !out.ok && /lock|busy|timeout/i.test(String(out.error || '')) && i < 2) { Utilities.sleep(1500); continue; }
    break;
  }
  if (!out) throw new Error('เชื่อมต่อ LPCH RO Workspace ไม่ได้ (HTTP ' + (res ? res.getResponseCode() : '-') + ')');
  if (!out.ok) throw new Error(out.error === 'session_expired' ? 'บัตรผ่านหมดอายุ กดโหลดใหม่' : (out.error || 'LPCH RO Workspace ตอบกลับไม่สำเร็จ'));
  return out;
}
function profile_(u) {
  if (!u || !u.username) throw new Error('ไม่พบบัญชี LPCH RO Workspace');
  return { username: String(u.username), name: String(u.fullName || u.username), role: String(u.role || ''),
    lpchAdmin: u.isAdmin === true || String(u.isAdmin).toUpperCase() === 'TRUE' };
}
function newSession_(p, tok) {
  if (tok) p.tok = String(tok);   // token ของ LPCH (ใช้ดึงรายชื่อสมาชิก RT Hub / LPCH · ไม่ส่งให้หน้าเว็บ)
  const sid = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
  CacheService.getScriptCache().put('ses_' + sid, JSON.stringify(p), SESSION_SECONDS);
  try { touchUser_(p); } catch (e) { console.log('users ' + e); }
  return sid;
}
function me_(sid) {
  sid = String(sid || '');
  if (!/^[a-f0-9]{64}$/.test(sid)) throw new Error('SESSION: กรุณาเข้าสู่ระบบ');
  const c = CacheService.getScriptCache(), v = c.get('ses_' + sid);
  if (!v) throw new Error('SESSION: การเข้าสู่ระบบหมดอายุ กดโหลดใหม่หรือเข้าสู่ระบบอีกครั้ง');
  c.put('ses_' + sid, v, SESSION_SECONDS);
  return JSON.parse(v);
}
/** ฟอร์มเข้าสู่ระบบในหน้าเว็บ (เปิดลิงก์ตรง ไม่ผ่าน RT Hub) · รหัสผ่านตรวจที่ LPCH ไม่เก็บที่นี่ */
function login(username, password) {
  const out = lpchCall_({ action: 'login', username: String(username || ''), password: String(password || '') });
  const sid = newSession_(profile_(out.user), out.token);
  return load(sid);
}

/* ---------- ข้อมูล ---------- */
function book_() { return SpreadsheetApp.getActiveSpreadsheet(); }
function sheet_(name, head) {
  const b = book_();
  let sh = b.getSheetByName(name);
  if (!sh) { sh = b.insertSheet(name); sh.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight('bold'); sh.setFrozenRows(1); }
  return sh;
}
function dataSheet_() { return sheet_(DATA_SHEET, ['path', 'json', 'updatedAt', 'by']); }
function readAll_() {
  const sh = dataSheet_(), n = sh.getLastRow();
  const docs = {};
  if (n >= 2) sh.getRange(2, 1, n - 1, 4).getValues().forEach((r, i) => {
    const p = String(r[0] || '');
    if (!p) return;
    try { docs[p] = { data: JSON.parse(String(r[1] || 'null')), at: Number(r[2]) || 0, by: String(r[3] || ''), row: i + 2 }; } catch (e) { /* แถวเสีย */ }
  });
  if (!Object.keys(docs).length) return seed_();
  return docs;
}
function seed_() {
  const sh = dataSheet_(), now = Date.now(), rows = Object.keys(SEED).map(p => [p, JSON.stringify(SEED[p]), now, 'seed']);
  if (rows.length) sh.getRange(2, 1, rows.length, 4).setValues(rows);
  const docs = {};
  rows.forEach((r, i) => { docs[r[0]] = { data: SEED[r[0]], at: now, by: 'seed', row: i + 2 }; });
  return docs;
}
function cfgOf_(docs) {
  const c = (docs['config/app'] && docs['config/app'].data) || {};
  return { superAdmins: Array.isArray(c.superAdmins) ? c.superAdmins.map(lc_) : [], teamAdmins: c.teamAdmins && typeof c.teamAdmins === 'object' ? c.teamAdmins : {} };
}
const lc_ = s => String(s || '').trim().toLowerCase();
function grpOf_(docs, team, user) {
  const c = (docs['config/app'] && docs['config/app'].data) || {}, g = c.grpAdmins && c.grpAdmins[team], u = lc_(user);
  if (!g || typeof g !== 'object') return null;
  const k = Object.keys(g).find(x => lc_(x) === u);
  return k != null && typeof g[k] === 'string' ? g[k] : null;
}
function rights_(p, docs) {
  const c = cfgOf_(docs), u = lc_(p.username);
  const sup = !!p.lpchAdmin || c.superAdmins.indexOf(u) >= 0;
  const teams = Object.keys(c.teamAdmins).filter(t => (c.teamAdmins[t] || []).map(lc_).indexOf(u) >= 0);
  return { sup: sup, teams: teams, noOwner: !c.superAdmins.length };
}
function meOut_(p, r) { return { username: p.username, name: p.name, role: p.role, sup: r.sup, teams: r.teams, noOwner: r.noOwner }; }

function load(sid) {
  const p = me_(sid), docs = readAll_(), r = rights_(p, docs), out = {};
  Object.keys(docs).forEach(k => { out[k] = { data: docs[k].data, at: docs[k].at }; });
  return { sid: sid, me: meOut_(p, r), docs: out, users: users_(p), now: Date.now(), v: CODE_VERSION };
}
function changes(sid, since) {
  const p = me_(sid), docs = readAll_(), r = rights_(p, docs), out = {};
  since = Number(since) || 0;
  Object.keys(docs).forEach(k => { if (docs[k].at > since) out[k] = { data: docs[k].data, at: docs[k].at }; });
  return { me: meOut_(p, r), docs: out, now: Date.now() };
}
/** บันทึกเอกสาร · data = null ลบ */
function save(sid, path, data) {
  const p = me_(sid);
  path = String(path || '');
  if (!/^(config\/app|teams\/[\w-]{1,40}|months\/[\w-]{1,40}_\d{4}-\d{2})$/.test(path)) throw new Error('ที่อยู่ข้อมูลไม่ถูกต้อง');
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const docs = readAll_(), r = rights_(p, docs), cur = docs[path];
    if (path === 'config/app') {
      if (!r.sup) {
        if (!r.teams.length) throw new Error('ดูอย่างเดียว: คุณไม่ได้เป็นผู้จัดเวร');
        const old = (cur && cur.data) || {};
        data = Object.assign({}, old, { holidays: data && data.holidays });   // ผู้จัดเวรแก้ได้เฉพาะวันหยุด
      }
    } else {
      const team = path.startsWith('teams/') ? path.slice(6) : path.slice(7).replace(/_\d{4}-\d{2}$/, '');
      if (!r.sup && r.teams.indexOf(team) < 0) throw new Error('ดูอย่างเดียว: คุณไม่ได้เป็นผู้จัดเวรของทีมนี้');
      if (path.startsWith('teams/') && !cur && !r.sup) throw new Error('เพิ่มทีมได้เฉพาะแอดมินหลัก');
      if (path.startsWith('teams/') && data == null && !r.sup) throw new Error('ลบทีมได้เฉพาะแอดมินหลัก');
      // 2026-12-18.1: ผู้จัดเวรที่ตั้งกลุ่มงานไว้ (config/app grpAdmins[ทีม][บัญชี] = กลุ่ม) แก้ได้เฉพาะแถวของกลุ่มนั้น · แถวอื่นใช้ของเดิมในชีต
      const g = r.sup ? null : grpOf_(docs, team, p.username);
      if (g != null && path.startsWith('months/') && data && typeof data === 'object') {
        const td = (docs['teams/' + team] || {}).data || {}, staff = Array.isArray(td.staff) ? td.staff : [], old = (cur && cur.data) || {};
        const mine = id => staff.some(s => s && s.id === id && String(s.group || '') === g);
        ['c', 'l'].forEach(k => {
          const o = old[k] && typeof old[k] === 'object' ? old[k] : {}, n = data[k] && typeof data[k] === 'object' ? data[k] : {}, out = {};
          Object.keys(n).forEach(id => { if (mine(id)) out[id] = n[id]; });
          Object.keys(o).forEach(id => { if (!mine(id)) out[id] = o[id]; });
          data[k] = out;
        });
      }
      if (g != null && path.startsWith('teams/') && data && cur && cur.data) {   // ลบ/ย้ายกลุ่มคนของกลุ่มอื่นไม่ได้
        const keep = (cur.data.staff || []).filter(s => s && String(s.group || '') !== g), ids = new Set(keep.map(s => s.id));
        data.staff = keep.concat((Array.isArray(data.staff) ? data.staff : []).filter(s => s && !ids.has(s.id) && String(s.group || '') === g));
      }
    }
    const json = data == null ? '' : JSON.stringify(data);
    if (json.length > 49000) throw new Error('ข้อมูลใหญ่เกินไป');
    const sh = dataSheet_(), now = Date.now();
    if (cur && data == null) sh.deleteRow(cur.row);
    else if (cur) sh.getRange(cur.row, 2, 1, 3).setValues([[json, now, p.username]]);
    else if (data != null) sh.appendRow([path, json, now, p.username]);
    if (path.startsWith('months/') && data) { try { writeView_(docs, path, data); } catch (e) { console.log('view ' + e); } }
    return { at: now };
  } finally { lock.releaseLock(); }
}
/** ยังไม่มีแอดมินหลัก: คนแรกที่กดเป็นแอดมินหลัก */
function claimOwner(sid) {
  const p = me_(sid), lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const docs = readAll_(), c = (docs['config/app'] && docs['config/app'].data) || {};
    if (Array.isArray(c.superAdmins) && c.superAdmins.length) throw new Error('มีแอดมินหลักแล้ว');
    c.superAdmins = [p.username];
    const sh = dataSheet_(), now = Date.now(), cur = docs['config/app'];
    if (cur) sh.getRange(cur.row, 2, 1, 3).setValues([[JSON.stringify(c), now, p.username]]);
    else sh.appendRow(['config/app', JSON.stringify(c), now, p.username]);
  } finally { lock.releaseLock(); }
  return load(sid);
}

/* ---------- ปฏิทินแผนก RT Hub: เวรรายวัน (อ่านอย่างเดียว) ----------
 * เข้าสู่ระบบด้วยบัตรผ่านจาก RT Hub (sso) ครั้งแรก แล้วใช้ sid ที่ส่งกลับไปในครั้งถัดไป · ทุกคนที่เข้าสู่ระบบได้ดูได้ (เหมือนหน้าตารางเวร)
 * ส่งเฉพาะที่ปฏิทินใช้: ทีม (ชื่อ · ชนิด · รหัสเวร · สี) · บุคลากร (ชื่อ · รหัสแพทย์ · บัญชี · กลุ่มงาน) · เวรของเดือนที่ขอ (ไม่เกิน 3 เดือน) · ไม่ส่งค่าตอบแทน ผู้จัดเวร หรือรายชื่อผู้ใช้
 */
function calApi_(p) {
  let sid = String(p.sid || '');
  try { me_(sid); } catch (e) {
    if (!p.sso) return { ok: false, error: 'SESSION: กรุณาเข้าสู่ระบบ' };
    const out = lpchCall_({ action: 'ssoRedeem', ticket: String(p.sso).slice(0, 500) });
    sid = newSession_(profile_(out.user), out.token);
  }
  const yms = String(p.ym || '').split(',').filter(x => /^\d{4}-\d{2}$/.test(x)).slice(0, 3);
  const docs = readAll_(), c = (docs['config/app'] && docs['config/app'].data) || {};
  const ids = Object.keys(docs).filter(k => k.indexOf('teams/') === 0 && docs[k].data).map(k => k.slice(6));
  const order = (Array.isArray(c.order) ? c.order.map(String) : []).filter(id => ids.indexOf(id) >= 0);
  ids.forEach(id => { if (order.indexOf(id) < 0) order.push(id); });
  const s_ = v => String(v == null ? '' : v);
  const teams = order.map(id => {
    const t = docs['teams/' + id].data || {};
    return { id: id, name: s_(t.name), kind: s_(t.kind),
      shifts: (Array.isArray(t.shifts) ? t.shifts : []).filter(z => z && z.code).map(z => ({ code: s_(z.code), name: s_(z.name), time: s_(z.time), color: s_(z.color) })),
      staff: (Array.isArray(t.staff) ? t.staff : []).filter(z => z && z.id).map(z => ({ id: s_(z.id), name: s_(z.name), hub: s_(z.hub), user: s_(z.user), group: s_(z.group) })) };
  });
  const months = {};
  yms.forEach(ym => order.forEach(id => { const d = docs['months/' + id + '_' + ym]; if (d && d.data && d.data.c) months[id + '_' + ym] = { c: d.data.c }; }));
  return { ok: true, sid: sid, at: Date.now(), teams: teams, months: months, v: CODE_VERSION };
}

/* ---------- เวร S1: ผู้จัดเวรทีมแพทย์ (2026-12-18.2) ----------
 * RT Hub เรียกจากเซิร์ฟเวอร์ด้วยบัตรผ่าน LPCH ใบใหม่ของผู้ใช้ (sso) · ตอบเฉพาะบัญชีกับสิทธิ์ · ไม่สร้างเซสชันค้างไว้
 * s1 = แอดมินหลักของตารางเวร หรือ ผู้จัดเวรของทีมแพทย์ (kind = doctor) ที่มีรหัสเวร S1
 */
function s1RightApi_(p) {
  if (!p.sso) return { ok: false, error: 'ไม่มีบัตรผ่าน' };
  const out = lpchCall_({ action: 'ssoRedeem', ticket: String(p.sso).slice(0, 500) });
  const me = profile_(out.user), docs = readAll_(), r = rights_(me, docs);
  const doc = Object.keys(docs).filter(k => k.indexOf('teams/') === 0 && docs[k].data).map(k => ({ id: k.slice(6), t: docs[k].data }))
    .filter(x => String(x.t.kind || '') === 'doctor' && (Array.isArray(x.t.shifts) ? x.t.shifts : []).some(z => z && z.code === 'S1')).map(x => x.id);
  const teams = r.teams.filter(id => doc.indexOf(id) >= 0);
  return { ok: true, user: String(me.username || ''), s1: !!(me.username && (r.sup || teams.length)), sup: !!r.sup, teams: teams, v: CODE_VERSION };
}

/* ---------- ผู้ใช้ ---------- */
function touchUser_(p) {
  if (!p || !p.username) return;
  const sh = sheet_(USERS_SHEET, ['username', 'ชื่อ', 'ตำแหน่ง', 'เข้าใช้ล่าสุด']), n = sh.getLastRow();
  const names = n >= 2 ? sh.getRange(2, 1, n - 1, 1).getValues().map(r => lc_(r[0])) : [];
  const i = names.indexOf(lc_(p.username)), row = [p.username, p.name, p.role, new Date()];
  if (i >= 0) sh.getRange(i + 2, 1, 1, 4).setValues([row]); else sh.appendRow(row);
}
/** รายชื่อสมาชิก (บัญชีเดียวกับ RT Hub · ดึงจาก LPCH RO Workspace ด้วยบัญชีที่เข้าระบบ · เก็บ 10 นาที) + คนที่เคยเปิดหน้านี้ */
function users_(p) {
  const c = CacheService.getScriptCache(), seen = {}, out = [];
  const add = x => { const k = lc_(x.u); if (!k || seen[k]) return; seen[k] = 1; out.push(x); };
  let dir = null;
  try { dir = JSON.parse(c.get('dir') || 'null'); } catch (e) { dir = null; }
  if (!dir && p && p.tok) {
    try {
      const r = lpchCall_({ action: 'directory', token: p.tok });
      dir = (Array.isArray(r.users) ? r.users : []).map(x => ({ u: String(x.username || ''), n: String(x.fullName || x.username || ''), r: String(x.role || '') })).filter(x => x.u);
      const t = JSON.stringify(dir);
      if (t.length < 90000) c.put('dir', t, 600);
      PropertiesService.getScriptProperties().setProperty('DIR', t.slice(0, 8800));
    } catch (e) { console.log('directory ' + e); dir = null; }
  }
  if (!dir) { try { dir = JSON.parse(PropertiesService.getScriptProperties().getProperty('DIR') || 'null'); } catch (e) { dir = null; } }
  (dir || []).forEach(add);
  const sh = book_().getSheetByName(USERS_SHEET);
  if (sh && sh.getLastRow() >= 2) sh.getRange(2, 1, sh.getLastRow() - 1, 3).getValues().filter(r => r[0]).forEach(r => add({ u: String(r[0]), n: String(r[1]), r: String(r[2]) }));
  return out;
}

/* ---------- แท็บอ่านง่าย: <ชื่อทีม> <YYYY-MM> ---------- */
function writeView_(docs, path, M) {
  const key = path.slice(7), ym = key.slice(-7), tid = key.slice(0, -8), t = docs['teams/' + tid] && docs['teams/' + tid].data;
  if (!t || !Array.isArray(t.staff)) return;
  const y = +ym.slice(0, 4), m = +ym.slice(5, 7), nd = new Date(y, m, 0).getDate(), dow = ['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส'];
  const name = (String(t.name || tid) + ' ' + ym).replace(/[\[\]:*?\/\\]/g, ' ').slice(0, 90);
  const b = book_();
  let sh = b.getSheetByName(name);
  if (!sh) sh = b.insertSheet(name); else sh.clear();
  const days = []; for (let d = 1; d <= nd; d++) days.push(d);
  const rows = [[String(t.heading || t.name || '')], ['ประจำเดือน ' + ym], ['ลำดับ', 'ชื่อ - นามสกุล', 'ตำแหน่ง'].concat(days).concat(['รวม']),
    ['', '', ''].concat(days.map(d => dow[new Date(y, m - 1, d).getDay()])).concat([''])];
  const c = M.c || {};
  t.staff.forEach((s, i) => {
    const row = c[s.id] || {}, cells = days.map(d => row[d] || '');
    rows.push([i + 1, s.name, s.pos].concat(cells).concat([cells.filter(k => k && k !== 'X' && k !== 'Vac').length]));
  });
  const w = 4 + nd;
  sh.getRange(1, 1, rows.length, w).setValues(rows.map(r => r.concat(Array(w - r.length).fill('')).slice(0, w)));
  sh.getRange(3, 1, 2, w).setFontWeight('bold');
  sh.setFrozenRows(4); sh.setFrozenColumns(2);
  sh.setColumnWidths(4, nd, 34);
}

/* ---------- ตรวจระบบ (เลือกฟังก์ชันนี้แล้วกด Run เพื่ออนุญาตสิทธิ์ครั้งแรก) ---------- */
function checkSetup() {
  const docs = readAll_();
  console.log('เอกสาร ' + Object.keys(docs).length + ' รายการ · ' + Object.keys(docs).join(', '));
  try { lpchCall_({ action: 'ssoRedeem', ticket: 'check' }); } catch (e) { console.log('LPCH: ' + e.message + ' (ข้อความ "บัตรผ่าน…" = เชื่อมต่อได้)'); }
}
