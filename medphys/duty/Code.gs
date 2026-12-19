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
 * ปฏิทินแผนก RT Hub (2026-12-17.2): …/exec?api=cal&ym=YYYY-MM&sso=<บัตร> หรือ &ses=<เซสชันจากครั้งก่อน> (รุ่นก่อน 2026-12-18.4: &sid=) = JSON เวรรายวันของทุกทีม (ชื่อ · รหัสเวร · สี · ไม่มีค่าตอบแทน)
 * เวร S1 (2026-12-18.2): …/exec?api=s1right&sso=<บัตร> = บัญชีนี้เป็นผู้จัดเวรทีมแพทย์ไหม (RT Hub ใช้ให้ผู้จัดเวรแก้เวร S1 ในแจกงานแพทย์ได้)
 * นำเข้าปฏิทิน (2026-12-18.3): …/exec?api=icslink&g=<อาชีพ>&sid|sso = ลิงก์ปฏิทินส่วนตัว (ผูกบัญชี + อีเมลที่ลงทะเบียนไว้ใน RT Hub / LPCH RO Workspace)
 *   …/exec?api=icsmail&g=… = ส่งลิงก์ไปที่อีเมลที่ลงทะเบียนเท่านั้น (Apple Calendar) · …/exec?ics=<ลิงก์> = ปฏิทิน .ics ที่ Google / Apple ดึงเอง
 *   Deploy ครั้งแรกหลังรุ่นนี้ต้องกดอนุญาตสิทธิ์ส่งอีเมล (MailApp) เพิ่ม
 * 2026-12-18.4: เซสชันส่งเป็น &ses=<sid> (Google ตอบ 400 "Page Not Found" ไม่มี CORS เมื่อ URL มี &sid= ค่ายาว · ยังรับ &sid= สั้น ๆ แบบเดิม)
 * 2026-12-18.5: อีเมลลิงก์ Google ใช้ cid=webcal:// (Google ขึ้น Unable to add calendar กับ cid=https://) + ลิงก์ตรงสำหรับ เพิ่มปฏิทิน → จาก URL
 * Deploy: Web app · Execute as: Me · Who has access: Anyone
 */
const APP_NAME = 'LPCH ตารางเวร';
const LPCH_URL = 'https://script.google.com/macros/s/AKfycbwBVKgsqip8pavg0H-ibZFcR-9petxW12W3A8eNkO5CI8swiRIk347QMh42JryQJ_k/exec';
const CODE_VERSION = '2026-12-18.5';
const SESSION_SECONDS = 6 * 3600;
const PAGE_URL = 'https://raw.githubusercontent.com/nattayee/nattayee/refs/heads/claude/vigilant-bardeen-py5nxb/medphys/duty/index.html';
const PAGE_CACHE_SECONDS = 600;
const DATA_SHEET = 'Data', USERS_SHEET = 'Users', USERS_HEAD = ['username', 'ชื่อ', 'ตำแหน่ง', 'เข้าใช้ล่าสุด', 'อีเมล'];
const SEED = {};   // ข้อมูลเริ่มต้น (รายชื่อ · เวรเดิม) ใส่เฉพาะในโปรเจกต์ Apps Script ไม่เก็บใน GitHub

function doGet(e) {
  const p = (e && e.parameter) || {};
  if (p.ping) return ContentService.createTextOutput(JSON.stringify({ app: 'lpch-duty', codeVersion: CODE_VERSION })).setMimeType(ContentService.MimeType.JSON);
  if (p.api === 's1right') {   // 2026-12-18.2: RT Hub (Code.gs ฝั่งเซิร์ฟเวอร์) ถามว่าบัญชีนี้เป็นผู้จัดเวรทีมแพทย์ไหม → ให้แก้เวร S1 ในแจกงานแพทย์ได้
    let out;
    try { out = s1RightApi_(p); } catch (err) { out = { ok: false, error: String(err && err.message || err) }; }
    return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
  }
  if (p.ics) return ContentService.createTextOutput(icsFeed_(String(p.ics))).setMimeType(ContentService.MimeType.ICAL);
  if (p.api === 'icslink' || p.api === 'icsmail') {
    let out;
    try { out = icsLinkApi_(p, p.api === 'icsmail'); } catch (err) { out = { ok: false, error: String(err && err.message || err) }; }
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
    email: mailOk_(u.email) ? lc_(u.email) : '',   // 2026-12-18.3: อีเมลที่ลงทะเบียนไว้ (บัญชีของฉัน ใน RT Hub) · ใช้ผูกลิงก์ปฏิทิน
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
const mailOk_ = v => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(v || '').trim());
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
  let sid = String(p.ses || p.sid || '');   // 2026-12-18.4: ส่งเป็น &ses= (Google ปฏิเสธลิงก์ที่มี &sid= ยาว ๆ ด้วยหน้า Page Not Found)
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

/* ---------- นำเข้าปฏิทิน Google / Apple (2026-12-18.3) ----------
 * ลิงก์ปฏิทิน = …/exec?ics=<ข้อมูล>.<ลายเซ็น> · ข้อมูล = { u: บัญชี, e: อีเมลที่ลงทะเบียน, g: อาชีพ, n: รอบลิงก์ } · ลายเซ็น HMAC-SHA256 ด้วยรหัสลับของโปรเจกต์ (ICS_SECRET · สร้างเองครั้งแรก)
 * ขอลิงก์ได้เฉพาะบัญชีที่ลงทะเบียนอีเมลไว้ใน RT Hub (บัญชีของฉัน = LPCH RO Workspace) · Google: เปิด Google Calendar ด้วยบัญชีอีเมลนั้น (authuser)
 *   Apple: ส่งลิงก์ไปที่อีเมลนั้นเท่านั้น (เปิดอีเมลบน iPhone / iPad / Mac แล้วกดลิงก์)
 * ปฏิทินดึงข้อมูลเอง: ตรวจลายเซ็น + อีเมลปัจจุบันของบัญชี (แท็บ Users) ต้องตรงกับในลิงก์ + รอบลิงก์ล่าสุด · เปลี่ยนอีเมลหรือกด ยกเลิกลิงก์เดิม = ลิงก์เก่าว่างทันที
 * อาชีพ (เหมือนปฏิทินแผนก RT Hub): mp · ro (แพทย์) · rtt (RTT/RA) · ns (Nurse) · t-<ทีม> · me = เวรของฉัน (บุคลากรที่ผูกบัญชีนี้)
 * ช่วงเวลา: เดือนก่อน ถึง 12 เดือนข้างหน้า · ไม่นับ X / Vac · เวรที่มีเวลา (เช่น 08:30-16:30) เป็นนัดตามเวลา (ข้ามคืนได้) · ไม่มีเวลา = ทั้งวัน
 */
const ICS_OFF = ['X', 'Vac'], ICS_G = { mp: 'MP', ro: 'แพทย์', rtt: 'RTT/RA', ns: 'Nurse', me: 'เวรของฉัน' };
function icsSecret_() {
  const pr = PropertiesService.getScriptProperties();
  let k = pr.getProperty('ICS_SECRET');
  if (!k || k.length < 32) { k = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, ''); pr.setProperty('ICS_SECRET', k); }
  return k;
}
const icsB64_ = s => Utilities.base64EncodeWebSafe(s, Utilities.Charset.UTF_8).replace(/=+$/, '');
function icsSig_(body) { return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(body, icsSecret_())).replace(/=+$/, '').slice(0, 32); }
function icsRound_(user) { return +(PropertiesService.getScriptProperties().getProperty('icsn_' + lc_(user)) || 0); }
function icsToken_(o) { const body = icsB64_(JSON.stringify(o)); return body + '.' + icsSig_(body); }
function icsRead_(tok) {
  const m = /^([A-Za-z0-9_-]{8,600})\.([A-Za-z0-9_-]{32})$/.exec(String(tok || ''));
  if (!m || icsSig_(m[1]) !== m[2]) return null;
  let o = null;
  try { o = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(m[1] + '==='.slice((m[1].length + 3) % 4))).getDataAsString('UTF-8')); } catch (e) { o = null; }
  return o && o.u && o.e && o.g ? o : null;
}
// อาชีพของบุคลากร (เหมือน dutyG ใน RT Hub)
function icsGrp_(t, s) {
  const name = String(t.name || ''), kind = String(t.kind || '');
  if (kind === 'doctor') return 'ro';
  if (kind === 'nurse') return 'ns';
  if (/ฟิสิกส์/.test(name)) return 'mp';
  if (kind === 'rt') return s && /ฟิสิกส์/.test(String(s.group || '')) ? 'mp' : 'rtt';
  return 't-' + t.id;
}
function icsTeams_(docs) {
  return Object.keys(docs).filter(k => k.indexOf('teams/') === 0 && docs[k].data).map(k => Object.assign({}, docs[k].data, { id: k.slice(6) }));
}
function icsGroupName_(g, teams) {
  if (g !== 'me' && !teams.some(t => (Array.isArray(t.staff) ? t.staff : []).some(s => s && icsGrp_(t, s) === g))) return '';   // อาชีพที่ไม่มีบุคลากรในตารางเวร
  if (ICS_G[g]) return ICS_G[g];
  const t = teams.filter(x => 't-' + x.id === g)[0];
  return t ? String(t.name || t.id) : '';
}
/** api=icslink (ลิงก์) · api=icsmail (ส่งลิงก์ไปที่อีเมลที่ลงทะเบียน) · &reset=1 = ยกเลิกลิงก์เดิมทั้งหมดของบัญชีนี้ก่อน */
function icsLinkApi_(p, mail) {
  let sid = String(p.ses || p.sid || ''), me = null;
  try { me = me_(sid); } catch (e) { me = null; }
  if (me && me.email === undefined) me = null;   // เซสชันจากรุ่นก่อน (ยังไม่รู้อีเมล) = ขอบัตรผ่านใหม่
  if (!me) {
    if (!p.sso) return { ok: false, error: 'SESSION: กรุณาเข้าสู่ระบบ' };
    const out = lpchCall_({ action: 'ssoRedeem', ticket: String(p.sso).slice(0, 500) });
    me = profile_(out.user); sid = newSession_(me, out.token);
  }
  const email = mailOk_(me.email) ? lc_(me.email) : '';
  if (!email) return { ok: false, sid: sid, noEmail: true, error: 'บัญชีนี้ยังไม่ได้ลงทะเบียนอีเมลใน RT Hub · กรอกอีเมลที่ บัญชีของฉัน ก่อน แล้วออกจากระบบ-เข้าใหม่' };
  const docs = readAll_(), teams = icsTeams_(docs), g = String(p.g || '');
  if (!/^(mp|ro|rtt|ns|me|t-[A-Za-z0-9_-]{1,40})$/.test(g) || !icsGroupName_(g, teams)) return { ok: false, sid: sid, error: 'ไม่พบอาชีพนี้ในตารางเวร' };
  try { touchUser_(me); } catch (e) { console.log('users ' + e); }   // อีเมลล่าสุดลงแท็บ Users (ใช้ตรวจตอนปฏิทินดึงข้อมูล)
  const pr = PropertiesService.getScriptProperties(), key = 'icsn_' + lc_(me.username);
  if (p.reset) pr.setProperty(key, String(icsRound_(me.username) + 1));
  const base = icsBase_();
  if (!base) return { ok: false, sid: sid, error: 'ยังไม่ได้ Deploy ตารางเวรเป็น Web app' };
  const url = base + '?ics=' + icsToken_({ u: lc_(me.username), e: email, g: g, n: icsRound_(me.username) });
  const name = 'เวร ' + icsGroupName_(g, teams) + ' · LPCH';
  if (mail) {
    const c = CacheService.getScriptCache(), ck = 'icsm_' + lc_(me.username);
    if (c.get(ck)) return { ok: false, sid: sid, error: 'เพิ่งส่งลิงก์ไปเมื่อครู่ รอ 1 นาทีแล้วลองใหม่ (ดูในกล่องจดหมายขยะด้วย)' };
    c.put(ck, '1', 60);
    const web = url.replace(/^https:/, 'webcal:');
    MailApp.sendEmail({ to: email, subject: 'ลิงก์ปฏิทิน ' + name,
      body: ['ลิงก์ปฏิทินเวร "' + icsGroupName_(g, teams) + '" สำหรับบัญชี ' + me.username, '',
        'Apple (iPhone / iPad / Mac): เปิดอีเมลนี้บนเครื่อง แล้วกดลิงก์นี้ → สมัครรับ (Subscribe)', web, '',
        'Google Calendar (บัญชี ' + email + '): https://calendar.google.com/calendar/r?authuser=' + encodeURIComponent(email) + '&cid=' + encodeURIComponent(web), '',
        'ถ้า Google ขึ้น Unable to add calendar: Google Calendar บนคอมพิวเตอร์ → การตั้งค่า → เพิ่มปฏิทิน → จาก URL → วางลิงก์นี้', url, '',
        'ลิงก์นี้เป็นของบัญชีนี้เท่านั้น อย่าส่งต่อ · ถ้าเปลี่ยนอีเมลใน RT Hub ลิงก์เดิมจะว่างทันที · ขอลิงก์ใหม่ได้ที่ RT Hub → ปฏิทินแผนก → นำเข้าปฏิทิน'].join('\n'),
      name: APP_NAME });
  }
  return { ok: true, sid: sid, email: email, url: url, name: name, sent: !!mail, v: CODE_VERSION };
}
function icsBase_() {
  const pin = String(PropertiesService.getScriptProperties().getProperty('ICS_BASE') || '');
  if (/^https:\/\/script\.google\.com\/.+\/exec$/.test(pin)) return pin;
  try { const u = String(ScriptApp.getService().getUrl() || ''); return /\/exec$/.test(u) ? u : ''; } catch (e) { return ''; }
}
// อีเมลปัจจุบันของบัญชี (แท็บ Users คอลัมน์ อีเมล)
function icsMailOf_(user) {
  const sh = book_().getSheetByName(USERS_SHEET);
  if (!sh || sh.getLastRow() < 2) return '';
  const r = sh.getRange(2, 1, sh.getLastRow() - 1, 5).getValues().filter(x => lc_(x[0]) === lc_(user))[0];
  return r ? lc_(r[4]) : '';
}
/** ปฏิทิน .ics ของลิงก์ (ลิงก์ใช้ไม่ได้ = ปฏิทินว่างพร้อมชื่อบอกเหตุผล) */
function icsFeed_(tok) {
  const o = icsRead_(tok);
  let why = '';
  if (!o) why = 'ลิงก์ไม่ถูกต้อง';
  else if (icsMailOf_(o.u) !== lc_(o.e)) why = 'อีเมลไม่ตรงกับที่ลงทะเบียนใน RT Hub';
  else if (+o.n !== icsRound_(o.u)) why = 'ลิงก์ถูกยกเลิกแล้ว';
  const docs = why ? {} : readAll_(), teams = why ? [] : icsTeams_(docs);
  const gname = why ? '' : icsGroupName_(o.g, teams);
  if (!why && !gname) why = 'ไม่พบอาชีพนี้ในตารางเวร';
  const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//LPCH//Duty//TH', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'X-WR-CALNAME:' + icsEsc_(why ? 'เวร LPCH (' + why + ')' : 'เวร ' + gname + ' · LPCH'), 'X-WR-TIMEZONE:Asia/Bangkok',
    'REFRESH-INTERVAL;VALUE=DURATION:PT6H', 'X-PUBLISHED-TTL:PT6H',
    'BEGIN:VTIMEZONE', 'TZID:Asia/Bangkok', 'BEGIN:STANDARD', 'DTSTART:19700101T000000', 'TZOFFSETFROM:+0700', 'TZOFFSETTO:+0700', 'TZNAME:ICT', 'END:STANDARD', 'END:VTIMEZONE'];
  if (!why) icsEvents_(o, docs, teams).forEach(x => L.push.apply(L, x));
  L.push('END:VCALENDAR');
  return L.map(icsFold_).join('\r\n') + '\r\n';
}
function icsEvents_(o, docs, teams) {
  const now = new Date(), y0 = now.getFullYear(), m0 = now.getMonth(), stamp = Utilities.formatDate(now, 'UTC', "yyyyMMdd'T'HHmmss'Z'");
  const yms = []; for (let i = -1; i <= 12; i++) { const d = new Date(y0, m0 + i, 1); yms.push(d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2)); }
  const ev = {}, keys = [];
  teams.forEach(t => {
    const staff = (Array.isArray(t.staff) ? t.staff : []).filter(s => s && s.id && (o.g === 'me' ? lc_(s.user) === lc_(o.u) : icsGrp_(t, s) === o.g));
    if (!staff.length) return;
    const shifts = Array.isArray(t.shifts) ? t.shifts : [];
    yms.forEach(ym => {
      const d = docs['months/' + t.id + '_' + ym], c = d && d.data && d.data.c;
      if (!c) return;
      staff.forEach(s => {
        const row = c[s.id] || {};
        Object.keys(row).forEach(day => {
          const code = String(row[day] || '').trim(), dn = +day;
          if (!code || ICS_OFF.indexOf(code) >= 0 || !(dn >= 1 && dn <= 31)) return;
          const date = ym + '-' + ('0' + dn).slice(-2), k = date + '|' + t.id + '|' + code;
          if (!ev[k]) { ev[k] = { date: date, t: t, code: code, sh: shifts.filter(z => z && z.code === code)[0] || null, names: [] }; keys.push(k); }
          ev[k].names.push(String(s.name || s.id));
        });
      });
    });
  });
  keys.sort();
  return keys.map(k => {
    const x = ev[k], sh = x.sh || {}, label = String(sh.name || ''), tm = icsTime_(sh.time), ymd = x.date.replace(/-/g, '');
    const sum = o.g === 'me' ? 'เวร ' + x.code + (label ? ' ' + label : '') : x.code + ' · ' + x.names.join(', ');
    const desc = [String(x.t.name || x.t.id), x.code + (label ? ' = ' + label : '') + (sh.time ? ' (' + sh.time + ')' : '')].concat(o.g === 'me' ? [] : x.names).join('\n');
    const out = ['BEGIN:VEVENT', 'UID:' + (ymd + '-' + x.t.id + '-' + x.code + '-' + o.g).replace(/[^A-Za-z0-9_-]/g, '_') + '@lpch-duty', 'DTSTAMP:' + stamp];
    if (tm) {
      const end = tm[2] <= tm[0] ? icsNext_(x.date) : x.date;
      out.push('DTSTART;TZID=Asia/Bangkok:' + ymd + 'T' + tm[1], 'DTEND;TZID=Asia/Bangkok:' + end.replace(/-/g, '') + 'T' + tm[3]);
    } else out.push('DTSTART;VALUE=DATE:' + ymd, 'DTEND;VALUE=DATE:' + icsNext_(x.date).replace(/-/g, ''));
    out.push('SUMMARY:' + icsEsc_(sum), 'DESCRIPTION:' + icsEsc_(desc), 'TRANSP:TRANSPARENT', 'END:VEVENT');
    return out;
  });
}
// "08:30-16:30" / "16.30 - 08.30" → [นาทีเริ่ม, HHMMSS, นาทีจบ, HHMMSS] · อ่านไม่ได้ = null (ทั้งวัน)
function icsTime_(v) {
  const m = /(\d{1,2})[:.](\d{2})\s*[-–~]\s*(\d{1,2})[:.](\d{2})/.exec(String(v || ''));
  if (!m) return null;
  const a = +m[1] * 60 + +m[2], b = +m[3] * 60 + +m[4];
  if (+m[1] > 24 || +m[3] > 24 || +m[2] > 59 || +m[4] > 59) return null;
  const f = n => { n = n % 1440; return ('0' + Math.floor(n / 60)).slice(-2) + ('0' + (n % 60)).slice(-2) + '00'; };
  return [a, f(a), b, f(b)];
}
function icsNext_(date) { const d = new Date(Date.UTC(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8, 10) + 1)); return d.toISOString().slice(0, 10); }
const icsEsc_ = s => String(s == null ? '' : s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
// พับบรรทัดเกิน 75 ไบต์ (UTF-8) ตาม RFC 5545
function icsFold_(line) {
  const out = []; let cur = '', n = 0;
  for (const ch of line) {
    const c = ch.codePointAt(0), b = c < 0x80 ? 1 : c < 0x800 ? 2 : c < 0x10000 ? 3 : 4;
    if (n + b > (out.length ? 74 : 75)) { out.push(cur); cur = ''; n = 0; }
    cur += ch; n += b;
  }
  out.push(cur);
  return out.join('\r\n ');
}

/* ---------- ผู้ใช้ ---------- */
function touchUser_(p) {
  if (!p || !p.username) return;
  const sh = sheet_(USERS_SHEET, USERS_HEAD), n = sh.getLastRow();
  if (String(sh.getRange(1, 5).getValue() || '') !== USERS_HEAD[4]) sh.getRange(1, 5).setValue(USERS_HEAD[4]).setFontWeight('bold');
  const names = n >= 2 ? sh.getRange(2, 1, n - 1, 1).getValues().map(r => lc_(r[0])) : [];
  const i = names.indexOf(lc_(p.username)), row = [p.username, p.name, p.role, new Date(), String(p.email || '')];
  if (i >= 0) sh.getRange(i + 2, 1, 1, 5).setValues([row]); else sh.appendRow(row);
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
