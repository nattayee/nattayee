/*
 * ทดสอบ Code.gs ด้วย Apps Script จำลอง
 * ใช้: node dev/test.js [migrated.json]
 * (ไม่มีไฟล์ข้อมูล จะใช้ dev/demo-data.js)
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');
const mock = require('./gas-mock.js');

const code = fs.readFileSync(path.join(__dirname, '../apps-script/Code.gs'), 'utf8');
const ctx = vm.createContext(Object.assign({ console }, mock.globals));
vm.runInContext(code, ctx, { filename: 'Code.gs' });

const dataPath = process.argv[2];
const data = dataPath ? JSON.parse(fs.readFileSync(dataPath, 'utf8')) : require('./demo-data.js');
const settings = [['ชื่อคลัง', 'RT-STORE'], ['PIN ผู้ดูแลคลัง', '2468'], ['อีเมลแจ้งเตือนของใกล้หมด', ''], ['ยกเลิกใบเบิกได้ภายใน (นาที)', 15], ['ลิงก์หน้าเว็บ (เว้นว่างได้)', '']];
mock.seed(Object.assign({ settings }, data), ctx);
mock.props.LPCH_URL = '-';   // ชุดทดสอบแรก: โหมด PIN (ไม่เชื่อม LPCH)

let passed = 0;
function t(name, fn) {
  try { fn(); passed++; console.log('  ok  ' + name); }
  catch (e) { console.log('FAIL  ' + name + '\n      ' + (e.stack || e).toString().split('\n').slice(0, process.env.FULL ? 30 : 3).join('\n      ')); process.exitCode = 1; }
}
function hasDate(v) { return v instanceof Date || (v && typeof v === 'object' && Object.keys(v).some(k => hasDate(v[k]))); }
const run = (fn, ...a) => { const r = ctx[fn](...a); assert(!hasDate(r), fn + ' returned a Date'); return JSON.parse(JSON.stringify(r === undefined ? null : r)); };
const bal = c => run('getBoot').items.find(i => i.code === c).bal;
const logSheet = () => mock.ss.getSheetByName('บันทึก');

const boot = run('getBoot');
const sample = boot.items.filter(i => i.bal >= 3).slice(0, 2).map(i => i.code);
const [A, B] = sample;
const empty = boot.items.find(i => i.bal <= 0).code;

t('getBoot: items, staff, rooms, no Date', () => {
  assert.strictEqual(boot.items.length, data.items.length);
  assert.strictEqual(boot.staff.length, data.staff.length);
  assert.strictEqual(boot.rooms.length, data.rooms.length);
  assert(boot.url.startsWith('https://'));
});

t('balances match migration totals', () => {
  const exp = {};
  data.log.forEach(r => { exp[r[3]] = (exp[r[3]] || 0) + (r[2] === 'เบิก' ? -r[5] : r[5]); });
  boot.items.forEach(i => assert.strictEqual(i.bal, exp[i.code] || 0, i.code));
});

let w1;
t('withdraw 2 lines, duplicates merged', () => {
  const a0 = bal(A), b0 = bal(B);
  w1 = run('withdraw', { lines: [{ code: A, qty: 1 }, { code: B, qty: 1 }, { code: A.toLowerCase(), qty: 1 }], person: boot.staff[0], room: boot.rooms[0] });
  assert.match(w1.bill, /^W\d{4}-\d{3}$/);
  assert.strictEqual(w1.lines.length, 2);
  assert.strictEqual(bal(A), a0 - 2);
  assert.strictEqual(bal(B), b0 - 1);
  assert.strictEqual(w1.lines[0].bal, a0 - 2);
  assert(w1.token);
});

t('bill numbers increase within month', () => {
  const w2 = run('withdraw', { lines: [{ code: B, qty: 1 }], person: boot.staff[1], room: boot.rooms[1] });
  const n1 = Number(w1.bill.split('-')[1]), n2 = Number(w2.bill.split('-')[1]);
  assert.strictEqual(w2.bill.split('-')[0], w1.bill.split('-')[0]);
  assert.strictEqual(n2, n1 + 1);
});

t('withdraw requires person and room', () => {
  assert.throws(() => run('withdraw', { lines: [{ code: A, qty: 1 }], person: '', room: 'x' }), /ผู้เบิก/);
  assert.throws(() => run('withdraw', { lines: [{ code: A, qty: 1 }], person: 'x', room: '' }), /ห้อง/);
});

t('invalid qty / unknown code rejected', () => {
  assert.throws(() => run('withdraw', { lines: [{ code: A, qty: 0 }], person: 'x', room: 'y' }), /จำนวน/);
  assert.throws(() => run('withdraw', { lines: [{ code: A, qty: 1.5 }], person: 'x', room: 'y' }), /จำนวน/);
  assert.throws(() => run('withdraw', { lines: [{ code: 'ZZ99', qty: 1 }], person: 'x', room: 'y' }), /ZZ99/);
  assert.throws(() => run('withdraw', { lines: [], person: 'x', room: 'y' }), /ยังไม่มีรายการ/);
});

t('over-withdraw asks to confirm, force writes note', () => {
  const before = logSheet().getLastRow();
  const r = run('withdraw', { lines: [{ code: empty, qty: 2 }], person: 'x', room: 'y' });
  assert.strictEqual(r.needConfirm, true);
  assert.strictEqual(r.short[0].code, empty);
  assert.strictEqual(logSheet().getLastRow(), before, 'nothing written');
  const f = run('withdraw', { lines: [{ code: empty, qty: 2 }], person: 'x', room: 'y', force: true });
  assert.strictEqual(f.lines[0].status, 'หมด');
  assert.match(String(logSheet().cell(logSheet().getLastRow(), 10)), /เบิกเกินยอด/);
});

t('undo with token restores stock and archives rows', () => {
  const a0 = bal(A);
  const w = run('withdraw', { lines: [{ code: A, qty: 1 }], person: 'x', room: 'y' });
  assert.strictEqual(bal(A), a0 - 1);
  assert.throws(() => run('undoBill', w.bill, 'wrong'), /ยกเลิกไม่ได้/);
  const u = run('undoBill', w.bill, w.token);
  assert.strictEqual(u.removed, 1);
  assert.strictEqual(bal(A), a0);
  const v = mock.ss.getSheetByName('ยกเลิก');
  assert.strictEqual(v.cell(v.getLastRow(), 2), w.bill);
  assert.throws(() => run('undoBill', w.bill, w.token), /ยกเลิกไม่ได้/, 'second undo');
});

t('undo expires after the time window', () => {
  const w = run('withdraw', { lines: [{ code: A, qty: 1 }], person: 'x', room: 'y' });
  mock.clock.offset = 16 * 60 * 1000;
  try { assert.throws(() => run('undoBill', w.bill, w.token), /เกินเวลา/); }
  finally { mock.clock.offset = 0; }
});

let adm;
t('admin PIN: wrong fails, right gives token', () => {
  assert.throws(() => run('adminLogin', '0000'), /PIN ไม่ถูกต้อง/);
  adm = run('adminLogin', '2468');
  assert(adm && adm.length > 10);
  assert.throws(() => run('receive', { lines: [{ code: A, qty: 1 }], person: 'x' }, 'bad'), /ADMIN_EXPIRED/);
});

t('receive adds stock with R bill', () => {
  const a0 = bal(A);
  const r = run('receive', { lines: [{ code: A, qty: 10 }], person: boot.staff[0], note: 'INV-1' }, adm);
  assert.match(r.bill, /^R\d{4}-\d{3}$/);
  assert.strictEqual(bal(A), a0 + 10);
});

t('stock count writes only differences', () => {
  const a0 = bal(A), b0 = bal(B);
  const before = logSheet().getLastRow();
  const r = run('stockCount', { lines: [{ code: A, counted: a0 }, { code: B, counted: b0 + 3 }], person: 'x' }, adm);
  assert.strictEqual(logSheet().getLastRow(), before + 1);
  assert.strictEqual(r.lines.find(l => l.code === B).diff, 3);
  assert.strictEqual(bal(B), b0 + 3);
  assert.strictEqual(bal(A), a0);
  const r2 = run('stockCount', { lines: [{ code: B, counted: 0 }], person: 'x' }, adm);
  assert.strictEqual(r2.lines[0].diff, -(b0 + 3));
  assert.strictEqual(bal(B), 0);
  assert.strictEqual(String(logSheet().cell(logSheet().getLastRow(), 3)), 'ปรับยอด');
});

t('admin overview: low list and recent rows as strings', () => {
  const o = run('adminOverview', adm);
  assert(o.low.some(i => i.code === B));
  assert(o.recent.length > 0 && typeof o.recent[0].time === 'string');
  assert.strictEqual(o.recent[0].type, 'ปรับยอด');
});

t('PIN lockout after 5 failures', () => {
  for (let i = 0; i < 4; i++) assert.throws(() => run('adminLogin', '1'), /PIN/);
  assert.throws(() => run('adminLogin', '2468'), /รอ 10 นาที/);
  mock.clock.offset = 11 * 60 * 1000;
  try { assert(run('adminLogin', '2468')); } finally { mock.clock.offset = 0; }
});

t('low-stock email sent once when crossing reorder point', () => {
  const st = mock.ss.getSheetByName('ตั้งค่า');
  for (let r = 2; r <= st.getLastRow(); r++) if (st.cell(r, 5) === 'อีเมลแจ้งเตือนของใกล้หมด') st.put(r, 6, 'store@example.com');
  const item = run('getBoot').items.find(i => i.min >= 1 && i.code !== A && i.code !== B);
  const C = item.code;
  run('stockCount', { lines: [{ code: C, counted: item.min + 5 }], person: 'x' }, adm);
  const sent0 = mock.sentMail.length;
  run('withdraw', { lines: [{ code: C, qty: 4 }], person: 'x', room: 'y' });
  assert.strictEqual(mock.sentMail.length, sent0, 'still above reorder point');
  run('withdraw', { lines: [{ code: C, qty: 1 }], person: 'x', room: 'y' });
  assert.strictEqual(mock.sentMail.length, sent0 + 1, 'crossed');
  assert.match(mock.sentMail[mock.sentMail.length - 1].body, new RegExp(C));
  run('withdraw', { lines: [{ code: C, qty: 1 }], person: 'x', room: 'y' });
  assert.strictEqual(mock.sentMail.length, sent0 + 1, 'no repeat while already low');
});

t('popularity and personal history', () => {
  const who = 'ทดสอบประวัติ';
  const w = run('withdraw', { lines: [{ code: A, qty: 1 }, { code: B, qty: 1 }], person: who, room: 'y', force: true });
  const items = run('getBoot').items;
  assert(items.find(i => i.code === A).pop >= 1, 'pop counted');
  const h = run('myHistory', who);
  assert.strictEqual(h[0].bill, w.bill);
  assert.strictEqual(h[0].lines.length, 2);
  assert.strictEqual(typeof h[0].time, 'string');
  assert.deepStrictEqual(run('myHistory', ''), []);
  assert.deepStrictEqual(run('myHistory', 'ไม่มีชื่อนี้'), []);
});

t('admin can add, replace and remove a product image', () => {
  const items = mock.ss.getSheetByName('วัสดุ');
  const keepCols = items.maxCols;
  items.maxCols = 9; // ชีตจริงที่สร้างไว้เดิมมี 9 คอลัมน์
  try {
    assert.strictEqual(run('getBoot').items.find(i => i.code === A).img, '', 'no image yet, 9-column sheet still readable');
    const png = 'data:image/png;base64,iVBORw0KGgo=';
    assert.throws(() => run('setItemImage', A, png, 'bad'), /ADMIN_EXPIRED/);
    assert.throws(() => run('setItemImage', A, 'data:text/html;base64,PGI+', adm), /ไฟล์รูป/);
    assert.throws(() => run('setItemImage', 'ZZ99', png, adm), /ZZ99/);
    const r = run('setItemImage', A, png, adm);
    assert.strictEqual(items.maxCols, 10, 'รูป column added');
    assert.strictEqual(items.cell(1, 10), 'รูป');
    assert.strictEqual(r.img, png);
    assert.strictEqual(run('getBoot').items.find(i => i.code === A).img, png);
    run('removeItemImage', A, adm);
    assert.strictEqual(run('getBoot').items.find(i => i.code === A).img, '');
  } finally { items.maxCols = Math.max(keepCols, items.maxCols); }
});

t('image column accepts Drive ids, Drive share links and https urls', () => {
  const id = '1AbCdEfGhIjKlMnOpQrStUvWxYz0123456';
  assert.strictEqual(ctx.imageUrl_(id), 'https://lh3.googleusercontent.com/d/' + id + '=w600');
  assert.strictEqual(ctx.imageUrl_('https://drive.google.com/file/d/' + id + '/view?usp=sharing'), 'https://lh3.googleusercontent.com/d/' + id + '=w600');
  assert.strictEqual(ctx.imageUrl_('https://drive.google.com/thumbnail?id=' + id + '&sz=w600'), 'https://lh3.googleusercontent.com/d/' + id + '=w600');
  assert.strictEqual(ctx.imageUrl_('https://lh3.googleusercontent.com/d/' + id + '=w600'), 'https://lh3.googleusercontent.com/d/' + id + '=w600');
  assert.strictEqual(ctx.imageUrl_('https://example.com/a.jpg'), 'https://example.com/a.jpg');
  assert.strictEqual(ctx.imageUrl_('http://example.com/a.jpg'), '');
  assert.strictEqual(ctx.imageUrl_('javascript:alert(1)'), '');
  assert.strictEqual(ctx.imageUrl_(''), '');
});

t('page data is cached and refreshed after writes and sheet edits', () => {
  const b1 = run('getBoot');
  const b2 = run('getBoot');
  assert.strictEqual(b2.at, b1.at, 'second call served from cache');
  const a0 = b1.items.find(i => i.code === A).bal;
  run('withdraw', { lines: [{ code: A, qty: 1 }], person: 'x', room: 'y', force: true });
  const b3 = run('getBoot');
  assert.strictEqual(b3.items.find(i => i.code === A).bal, a0 - 1, 'cache cleared by withdraw');
  // แก้ชีตด้วยมือ → onEdit ล้าง cache
  const items = mock.ss.getSheetByName('วัสดุ');
  for (let r = 2; r <= items.getLastRow(); r++) if (items.cell(r, 1) === A) items.put(r, 2, 'ชื่อใหม่ทดสอบ');
  assert.notStrictEqual(run('getBoot').items.find(i => i.code === A).name, 'ชื่อใหม่ทดสอบ', 'still cached before onEdit');
  ctx.onEdit({});
  assert.strictEqual(run('getBoot').items.find(i => i.code === A).name, 'ชื่อใหม่ทดสอบ');
  const big = { items: Array.from({ length: 1000 }, (_, i) => ({ code: 'X' + i, name: 'วัสดุทดสอบภาษาไทยยาวๆ ' + i })) };
  ctx.cachePutBig_('t-big', big, 60);
  assert.strictEqual(JSON.stringify(ctx.cacheGetBig_('t-big')), JSON.stringify(big), 'large payload split into chunks and joined back');
  assert(JSON.stringify(big).length > 25000, 'payload really needed several chunks');
});

/* ---------------- บัญชี LPCH RO Workspace (บัญชีเดียวกับ RT Hub) ---------------- */
let tAdmin, tSom;
t('LPCH mode: sign in with LPCH accounts, password checked at LPCH', () => {
  mock.props.LPCH_URL = 'https://lpch.example/exec';
  ctx.bootChanged_();
  const b = run('getBoot');
  assert.strictEqual(b.auth, 'lpch');
  assert.throws(() => run('signIn', 'somchai', 'wrong'), /รหัสผ่านไม่ถูกต้อง/);
  assert.throws(() => run('signIn', 'piti', '1234'), /ระงับ/);
  assert.throws(() => run('adminLogin', '2468'), /บัญชี LPCH/);
  const s1 = run('signIn', 'somchai', '1234');
  assert(s1.token && s1.user.name === 'สมชาย ใจดี' && s1.user.admin === false);
  tSom = s1.token;
  const s2 = run('signIn', 'ADMIN@example.com', '1234');
  assert.strictEqual(s2.user.admin, true, 'LPCH system admin is admin here');
  tAdmin = s2.token;
  assert.strictEqual(run('whoAmI', tSom).user.username, 'somchai');
  assert.strictEqual(run('whoAmI', 'nottherealtoken-xxxxxxxxxxxx').expired, true);
});

t('LPCH mode: only store admins may use admin functions; names come from the account', () => {
  assert.throws(() => run('receive', { lines: [{ code: A, qty: 1 }] }, tSom), /NOT_ADMIN/);
  assert.throws(() => run('receive', { lines: [{ code: A, qty: 1 }] }, 'nottherealtoken-xxxxxxxxxxxx'), /ADMIN_EXPIRED/);
  const r = run('receive', { lines: [{ code: A, qty: 2 }], person: 'ใครก็ได้' }, tAdmin);
  assert.strictEqual(logSheet().cell(logSheet().getLastRow(), 9), 'ผู้ดูแลระบบ (ตัวอย่าง)');
  const w = run('withdraw', { lines: [{ code: A, qty: 1 }], person: 'ชื่อปลอม', room: 'CT-Sim', token: tSom });
  assert.strictEqual(w.person, 'สมชาย ใจดี');
  assert.strictEqual(logSheet().cell(logSheet().getLastRow(), 9), 'สมชาย ใจดี');
  const anon = run('withdraw', { lines: [{ code: A, qty: 1 }], person: 'มานี', room: 'CT-Sim' });
  assert.strictEqual(anon.person, 'มานี', 'without sign-in the picked name is still accepted');
});

t('LPCH mode: optional "sign in before withdrawing" setting', () => {
  const st = mock.ss.getSheetByName('ตั้งค่า');
  st.put(st.getLastRow() + 1, 5, 'บังคับเข้าสู่ระบบก่อนเบิก (ใช่/ไม่)'); st.put(st.getLastRow(), 6, 'ใช่');
  ctx.bootChanged_();
  try {
    assert.strictEqual(run('getBoot').requireLogin, true);
    assert.throws(() => run('withdraw', { lines: [{ code: A, qty: 1 }], person: 'มานี', room: 'CT-Sim' }), /LOGIN_REQUIRED/);
    assert.strictEqual(run('withdraw', { lines: [{ code: A, qty: 1 }], room: 'CT-Sim', token: tSom }).person, 'สมชาย ใจดี');
  } finally { st.put(st.getLastRow(), 6, 'ไม่'); ctx.bootChanged_(); }
});

t('admins pick store admins from the LPCH member list', () => {
  const st = mock.ss.getSheetByName('ตั้งค่า');
  st.maxCols = 6;   // ชีตจริงมี 6 คอลัมน์
  const dir = run('lpchDirectory', tAdmin);
  assert.deepStrictEqual(dir.map(x => x.username).sort(), ['admin', 'manee', 'somchai'], 'active members only');
  assert.throws(() => run('lpchDirectory', tSom), /NOT_ADMIN/);
  run('adminsSave', [{ username: 'somchai', name: 'สมชาย ใจดี' }], tAdmin);
  assert(st.maxCols >= 9, 'columns H:I added');
  assert.strictEqual(st.cell(1, 8), 'แอดมิน (ชื่อผู้ใช้ LPCH)');
  assert.strictEqual(run('whoAmI', tSom).user.admin, true);
  run('receive', { lines: [{ code: A, qty: 1 }] }, tSom);   // now allowed
  assert.throws(() => run('adminsSave', [{ username: 'manee' }], tSom), /กันล็อกตัวเองออก/);
  const g = run('adminsGet', tSom);
  assert.deepStrictEqual(g.admins.map(a => a.username), ['somchai']);
  run('adminsSave', [{ username: 'somchai', name: 'สมชาย ใจดี' }, { username: 'manee', name: 'มานี มีนา' }], tSom);
  assert.deepStrictEqual(run('adminsGet', tAdmin).admins.map(a => a.username), ['somchai', 'manee']);
  run('adminsSave', [], tAdmin);   // LPCH admin may clear the list
  assert.strictEqual(run('whoAmI', tSom).user.admin, false);
  run('adminsSave', [{ username: 'somchai', name: 'สมชาย ใจดี' }], tAdmin);
});

t('admins edit items and add new ones', () => {
  const before = run('getBoot').items.length;
  const e = run('itemSave', { code: A, name: 'ชื่อแก้ไขแล้ว', cat: 'วัสดุการแพทย์', unit: 'กล่อง', loc: 'ชั้น Z', min: 4, note: 'ทดสอบ' }, tSom);
  assert.strictEqual(e.name, 'ชื่อแก้ไขแล้ว');
  const it = run('getBoot').items.find(i => i.code === A);
  assert.strictEqual(it.name, 'ชื่อแก้ไขแล้ว'); assert.strictEqual(it.loc, 'ชั้น Z'); assert.strictEqual(it.min, 4); assert.strictEqual(it.note, 'ทดสอบ');
  const n = run('itemSave', { isNew: true, code: 'p99', name: 'วัสดุใหม่ทดสอบ', cat: 'วัสดุการแพทย์', unit: 'ชิ้น', loc: '', min: '' }, tSom);
  assert.strictEqual(n.code, 'P99');
  const b2 = run('getBoot');
  assert.strictEqual(b2.items.length, before + 1);
  assert.strictEqual(b2.items.find(i => i.code === 'P99').bal, 0);
  const items = mock.ss.getSheetByName('วัสดุ');
  let row = 0; for (let r = 2; r <= items.getLastRow(); r++) if (items.cell(r, 1) === 'P99') row = r;
  assert(/SUMIFS/.test(items.cell(row, 7)), 'balance formula on the new row');
  assert.throws(() => run('itemSave', { isNew: true, code: 'P99', name: 'x', cat: 'วัสดุการแพทย์', unit: 'ชิ้น' }, tSom), /มีรหัส P99 อยู่แล้ว/);
  assert.throws(() => run('itemSave', { isNew: true, code: '99', name: 'x', cat: 'วัสดุการแพทย์', unit: 'ชิ้น' }, tSom), /รหัส/);
  assert.throws(() => run('itemSave', { code: A, name: 'x', cat: 'ไม่มีหมวดนี้', unit: 'ชิ้น' }, tSom), /หมวด/);
  assert.throws(() => run('itemSave', { code: A, name: 'x', cat: 'วัสดุการแพทย์', unit: 'ชิ้น' }, 'nottherealtoken-xxxxxxxxxxxx'), /ADMIN_EXPIRED/);
  run('withdraw', { lines: [{ code: 'P99', qty: 1 }], room: 'CT-Sim', token: tSom, force: true });
});

t('admins move an item to another category with a new code', () => {
  const b0 = run('getBoot'), it0 = b0.items.find(i => i.code === B);
  const logRows = () => logSheet().data.slice(1).filter(r => r && String(r[3]) === B).length;
  const n0 = logRows();
  assert(n0 > 0, 'sample item has history');
  assert.throws(() => run('itemSave', { code: B, newCode: A, name: it0.name, cat: 'วัสดุการแพทย์', unit: it0.unit }, tSom), new RegExp('มีรหัส ' + A + ' อยู่แล้ว'));
  const r = run('itemSave', { code: B, newCode: 'p77', name: it0.name, cat: 'วัสดุการแพทย์', unit: it0.unit, loc: it0.loc, min: '' }, tSom);
  assert.strictEqual(r.code, 'P77'); assert.strictEqual(r.oldCode, B); assert.strictEqual(r.renamed, n0);
  const b1 = run('getBoot');
  assert(!b1.items.some(i => i.code === B), 'old code gone');
  const moved = b1.items.find(i => i.code === 'P77');
  assert.strictEqual(moved.bal, it0.bal, 'balance follows the history');
  assert.strictEqual(moved.cat, 'วัสดุการแพทย์');
  assert.strictEqual(b1.items.length, b0.items.length);
  assert.strictEqual(logRows(), 0);
  assert.strictEqual(b1.moved[B], 'P77', 'old labels still resolve');
  run('itemSave', { code: 'P77', newCode: 'P78', name: it0.name, cat: 'วัสดุการแพทย์', unit: it0.unit }, tSom);
  const m2 = run('getBoot').moved;
  assert.strictEqual(m2[B], 'P78'); assert.strictEqual(m2.P77, 'P78');
  assert.throws(() => run('itemSave', { code: 'P78', newCode: '7X', name: 'x', cat: 'วัสดุการแพทย์', unit: 'ชิ้น' }, tSom), /รหัสใหม่/);
});

t('admins delete an item: stock adjusted to 0, row reused', () => {
  const b0 = run('getBoot'), it0 = b0.items.find(i => i.code === 'P78');
  assert(it0.bal !== 0, 'has stock before delete');
  assert.throws(() => run('itemDelete', 'P78', 'nottherealtoken-xxxxxxxxxxxx'), /ADMIN_EXPIRED/);
  assert.throws(() => run('itemDelete', 'ZZ99', tSom), /ไม่พบรหัสวัสดุ ZZ99/);
  const r = run('itemDelete', 'p78', tSom);
  assert.strictEqual(r.code, 'P78'); assert.strictEqual(r.adjusted, -it0.bal); assert.match(r.bill, /^C/);
  const b1 = run('getBoot');
  assert.strictEqual(b1.items.length, b0.items.length - 1);
  assert(!b1.items.some(i => i.code === 'P78'));
  assert.deepStrictEqual(b1.moved, {}, 'aliases to a deleted item are dropped');
  assert.strictEqual(ctx.balances_()['P78'], 0, 'history nets to zero');
  const items = mock.ss.getSheetByName('วัสดุ');
  let empty = 0; for (let r = 2; r <= items.getLastRow(); r++) if (items.cell(r, 1) === '' && /SUMIFS/.test(items.cell(r, 7))) { empty = r; break; }
  assert(empty, 'cleared row keeps its formulas');
  const n = run('itemSave', { isNew: true, code: 'P78', name: 'รหัสเดิมใช้ใหม่', cat: 'วัสดุการแพทย์', unit: 'ชิ้น' }, tSom);
  assert.strictEqual(n.code, 'P78');
  assert.strictEqual(run('getBoot').items.find(i => i.code === 'P78').bal, 0, 'reused code starts at 0');
  let row = 0; for (let r = 2; r <= items.getLastRow(); r++) if (items.cell(r, 1) === 'P78') row = r;
  assert.strictEqual(row, empty, 'new item fills the cleared row');
  run('itemDelete', 'P78', tSom);
});

t('rooms come from RT Hub settings plus the store\'s other rooms', () => {
  const store = run('getBoot').rooms;
  assert.deepStrictEqual(run('hubStatus', false, tSom).hub, null, 'not linked yet');
  assert.throws(() => run('hubSave', 'not a link', '', tSom), /ลิงก์ Google Sheet/);
  assert.throws(() => run('hubSave', 'https://docs.google.com/spreadsheets/d/' + mock.hub.id + '/edit', '', 'nottherealtoken-xxxxxxxxxxxx'), /ADMIN_EXPIRED/);
  const st = run('hubSave', 'https://docs.google.com/spreadsheets/d/' + mock.hub.id + '/edit#gid=0', '', tSom);
  assert.strictEqual(st.hub.ok, true);
  assert.deepStrictEqual(st.hub.tx, ['Infinity-6023', 'Precise-3461', 'VersaHD-4406']);
  assert.deepStrictEqual(st.hub.ct, ['CT-1 (30)', 'CT-2 (32)']);
  const b = run('getBoot');
  assert.deepStrictEqual(b.rooms.slice(0, 5), ['Infinity-6023', 'Precise-3461', 'VersaHD-4406', 'CT-1 (30)', 'CT-2 (32)']);
  assert(!b.rooms.some(r => /^linac\s*\d$/i.test(r) || /^ct-sim$/i.test(r)), 'placeholders replaced');
  store.filter(r => !/^linac\s*\d$/i.test(r) && !/^ct-sim$/i.test(r)).forEach(r => assert(b.rooms.includes(r), 'keeps ' + r));
  if (b.rooms.some(r => /อื่น/.test(r))) assert(/อื่น/.test(b.rooms[b.rooms.length - 1]), '"other" stays last');
  if (store.includes('Linac 1')) assert.strictEqual(b.roomAlias['Linac 1'], 'Infinity-6023');
  // RT Hub renames a room → store follows after the cache (or "fetch again")
  const cfg = mock.hub.ss.getSheetByName('Config');
  cfg.put(2, 2, JSON.stringify(['Infinity-6023', 'Precise-NEW', 'VersaHD-4406']));
  assert(run('hubStatus', true, tSom).rooms.includes('Precise-NEW'));
  assert(run('getBoot').rooms.includes('Precise-NEW'));
  cfg.put(2, 2, JSON.stringify(['Infinity-6023', 'Precise-3461', 'VersaHD-4406']));
  run('hubStatus', true, tSom);
  // no access / wrong file → store rooms, with the reason for admins
  const bad = run('hubSave', '1MissingSheetIdxxxxxxxxxxxxxx', '', tSom);
  assert.strictEqual(bad.hub.ok, false); assert.match(bad.hub.err, /ไม่มีสิทธิ์/);
  assert.deepStrictEqual(run('getBoot').rooms, store);
  run('hubSave', '', '', tSom);
  assert.deepStrictEqual(run('getBoot').rooms, store);
  run('hubSave', mock.hub.id, '', tSom);
});

t('withdrawal alerts go to store admins through RT Hub (inbox + Telegram linked there)', () => {
  const hub = mock.hub, q = () => hub.ss.getSheetByName('RTStoreQueue');
  const wd = who => run('withdraw', { lines: [{ code: A, qty: 1 }], person: who || 'x', room: 'Plan' });
  wd(); assert.strictEqual(run('hubFlush').sent, 0, 'sheet link only: no alerts');
  assert.strictEqual(run('getBoot').notify, false);
  assert.throws(() => run('hubSave', hub.id, 'https://evil.example.com/macros/s/x/exec', tSom), /script\.google\.com/);
  const st = run('hubSave', hub.id, hub.url.replace('/exec', '/exec?ping=1'), tSom);
  assert.strictEqual(st.url, hub.url);
  assert.strictEqual(st.notify.ready, true);
  assert.deepStrictEqual(st.notify.people.map(p => p.username), ['somchai'], 'store admins by default');
  assert.strictEqual(st.notify.me.on, true);
  assert.strictEqual(run('getBoot').notify, true);
  const w = run('withdraw', { lines: [{ code: A, qty: 1 }], person: 'มานี', room: 'Infinity-6023', note: 'ใช้ด่วน' });
  assert(!q(), 'withdraw itself does not open RT Hub (stays fast)');
  assert.deepStrictEqual(run('hubFlush'), { sent: 1, hub: 'ok' });
  const m = hub.inbox.pop();
  assert.strictEqual(m.to, 'somchai'); assert.strictEqual(m.title, '🧾 เบิกวัสดุ ' + w.bill);
  assert(m.text.includes('มานี') && m.text.includes('Infinity-6023') && m.text.includes(A) && m.text.includes('ใช้ด่วน'), m.text);
  assert.strictEqual(q().cell(1, 1), 'id');
  assert.match(q().cell(q().getLastRow(), 6), /ส่งแล้ว .* ข้อความส่วนตัว 1 คน · Telegram 0 คน · ยังไม่เชื่อม Telegram: สมชาย ใจดี/);
  assert.strictEqual(run('hubFlush').sent, 0, 'nothing sent twice');
  run('undoBill', w.bill, w.token); run('hubFlush');
  assert.match(hub.inbox.pop().title, new RegExp('ยกเลิกใบเบิก ' + w.bill));
  // LPCH system admin opts in, store admin opts out
  run('notifyMe', true, tAdmin);
  run('notifyMe', false, tSom);
  assert.deepStrictEqual(run('hubStatus', false, tAdmin).notify.people.map(p => p.username), ['admin']);
  wd(); run('hubFlush');
  assert.deepStrictEqual(hub.inbox.splice(0).map(x => [x.to, x.tg]), [['admin', true]]);
  run('notifyMe', true, tSom);
  assert.throws(() => run('notifyMe', true, 'nottherealtoken-xxxxxxxxxxxx'), /ADMIN_EXPIRED/);
  // RT Hub not updated yet (no doPost): rows wait in its sheet and go out with the next successful call
  hub.down = true;
  wd();
  const f2 = run('hubFlush'); assert.strictEqual(f2.sent, 1); assert.match(f2.hub, /ยังไม่รองรับ/);
  assert.strictEqual(q().cell(q().getLastRow(), 6), '');
  hub.down = false;
  wd(); run('hubFlush');
  assert.strictEqual(hub.inbox.splice(0).length, 4, 'two bills × two admins');
  // test message to myself only, result readable in the status
  const tr = run('notifyTest', tSom);
  assert.strictEqual(tr.flush.hub, 'ok');
  assert.deepStrictEqual(hub.inbox.splice(0).map(x => x.to), ['somchai']);
  assert.match(tr.status.notify.last[0].title, /ทดสอบ/); assert.match(tr.status.notify.last[0].result, /^ส่งแล้ว/);
  // long bills are cut to fit
  const many = run('getBoot').items.filter(i => i.bal > 0).slice(0, 25).map(i => ({ code: i.code, qty: 1 }));
  run('withdraw', { lines: many, person: 'x', room: 'Plan' }); run('hubFlush');
  const big = hub.inbox.splice(0)[0];
  assert(big.text.length <= 1000 && /และอีก \d+ รายการ/.test(big.text), big.text.length);
  // RT Hub file unreadable → withdraw unaffected, alert kept and sent once fixed
  const realOpen = ctx.SpreadsheetApp.openById;
  ctx.SpreadsheetApp.openById = id => { if (id === hub.id) throw new Error('no access'); return realOpen(id); };
  try { wd(); assert.match(run('hubFlush').hub, /เขียนชีต RT Hub ไม่ได้/); }
  finally { ctx.SpreadsheetApp.openById = realOpen; }
  assert.strictEqual(run('hubFlush').sent, 1); hub.inbox.length = 0;
  // no web link → nothing queued
  run('hubSave', hub.id, '', tSom);
  wd(); assert.strictEqual(run('hubFlush').sent, 0);
  run('hubSave', hub.id, hub.url, tSom);
});

t('QR files: one PNG per item in Drive, shown in column K, replaced and trashed', () => {
  const B = run('getBoot').items.find(i => i.code !== A).code;
  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  assert.throws(() => run('setItemQrs', [{ code: A, sig: 's1', png: png }], 'nottherealtoken-xxxxxxxxxxxx'), /ADMIN_EXPIRED/);
  assert.throws(() => run('setItemQrs', [{ code: A, sig: 's1', png: 'data:image/jpeg;base64,AAAA' }], tSom), /ไม่ถูกต้อง/);
  assert.strictEqual(run('getBoot').items.find(i => i.code === A).qr, '');
  const r = run('setItemQrs', [{ code: A, name: 'ชิ้นเอ', sig: 's1', png: png }, { code: B, name: 'ชิ้นบี', sig: 's1b', png: png }, { code: 'ZZ99', sig: 'x', png: png }], tSom);
  assert.deepStrictEqual(r.done.map(d => d.code), [A, B], 'unknown code skipped');
  assert(r.folder, 'folder link for admins');
  const items = mock.ss.getSheetByName('วัสดุ');
  let row = 0; for (let i = 2; i <= items.getLastRow(); i++) if (items.cell(i, 1) === A) row = i;
  const f1 = items.cell(row, 11);
  assert.match(f1, /^=IMAGE\("https:\/\/lh3\.googleusercontent\.com\/d\/[\w-]{20,}"\)$/);
  assert.strictEqual(items.getRange(row, 11).getNote(), 's1');
  assert.strictEqual(items.cell(1, 11), 'QR');
  const made = mock.globals.DriveApp.created.filter(c => /QR/.test(c.folder));
  assert(made.some(c => c.name === 'QR ' + A + ' ชิ้นเอ.png'));
  assert(mock.globals.DriveApp.trashed.length >= 0);
  const stray = made.find(c => /ZZ99/.test(c.name));
  assert(mock.globals.DriveApp.trashed.includes(stray.id), 'file for unknown code trashed');
  assert.strictEqual(run('getBoot').items.find(i => i.code === A).qr, 's1', 'version visible to the page');
  // regenerate (name / code changed) → old file trashed
  const old = ctx.qrFileId_(f1);
  run('setItemQrs', [{ code: A, name: 'ชิ้นเอ ใหม่', sig: 's2', png: png }], tSom);
  assert(mock.globals.DriveApp.trashed.includes(old));
  assert.strictEqual(run('getBoot').items.find(i => i.code === A).qr, 's2');
  // delete the item → QR file trashed and cell cleared
  const nw = run('itemSave', { isNew: true, code: 'P90', name: 'ทดสอบ QR', cat: 'วัสดุการแพทย์', unit: 'ชิ้น' }, tSom);
  run('setItemQrs', [{ code: nw.code, sig: 'p', png: png }], tSom);
  let prow = 0; for (let i = 2; i <= items.getLastRow(); i++) if (items.cell(i, 1) === 'P90') prow = i;
  const pid = ctx.qrFileId_(items.cell(prow, 11));
  run('itemDelete', 'P90', tSom);
  assert(mock.globals.DriveApp.trashed.includes(pid));
  assert.strictEqual(items.cell(prow, 11), ''); assert.strictEqual(items.getRange(prow, 11).getNote(), '');
  assert(run('adminOverview', tSom).qrFolder);
});

t('Excel export: one fiscal year from the log, and a valid .xlsx built by the page', () => {
  assert.throws(() => run('exportData', 2570, 'nottherealtoken-xxxxxxxxxxxx'), /ADMIN_EXPIRED/);
  const cur = ctx.currentFiscalYear_(new Date());
  assert.throws(() => run('exportData', cur + 5, tSom), /ปีงบประมาณ/);
  const ov = run('adminOverview', tSom);
  assert(ov.years.includes(cur) && ov.years.includes(2569) && ov.years.includes(2570), 'years ' + ov.years);
  assert.deepStrictEqual(ov.years, ov.years.slice().sort((a, b) => b - a));
  const d = run('exportData', 2570, tSom);
  assert.strictEqual(d.fy, 2570);
  assert.strictEqual(d.months.length, 12);
  assert.strictEqual(d.months[0], 'ต.ค. 69');
  assert.strictEqual(d.months[11], 'ก.ย. 70');
  assert.strictEqual(d.range, '1 ต.ค. 69 – 30 ก.ย. 70');
  const rows = ctx.logRows_(), lt = (r, y, m) => ctx.isDate_(r[0]) && r[0].getTime() < new Date(y, m, 1).getTime();
  const t0 = (r) => lt(r, 2026, 9), t1 = (r) => lt(r, 2027, 9), sign = r => (String(r[2]) === 'เบิก' ? -1 : 1) * Number(r[5]);
  const total = (code, f) => rows.filter(r => String(r[3]).toUpperCase() === code && f(r)).reduce((a, r) => a + sign(r), 0);
  assert.strictEqual(d.items.length, run('getBoot').items.length);
  d.sum.forEach(s => {
    assert.strictEqual(s.end, s.open + s.tin - s.tout + s.adj, s.code);
    assert.strictEqual(s.m.reduce((a, x) => a + x[0], 0), s.tin, s.code);
    assert.strictEqual(s.m.reduce((a, x) => a + x[1], 0), s.tout, s.code);
    assert.strictEqual(s.rooms.reduce((a, x) => a + x, 0), s.tout, s.code + ' rooms');
    assert.strictEqual(s.open, total(s.code, t0), s.code + ' open');
    assert.strictEqual(s.end, total(s.code, t1), s.code + ' end');
  });
  assert(d.sum.some(s => s.open) && d.sum.some(s => s.tout), 'demo has openings and withdrawals');
  const inFy = rows.filter(r => !t0(r) && t1(r) && String(r[3]).trim());
  assert.strictEqual(d.log.length, inFy.length);
  const s0 = ctx.excelDate_(new Date(2026, 9, 1)), s1 = ctx.excelDate_(new Date(2027, 9, 1));
  assert(d.log.every(r => r[0] >= s0 && r[0] < s1 && typeof r[1] === 'string'));
  assert.strictEqual(ctx.excelDate_(new Date(2026, 9, 1, 12, 0)), 46296.5);
  const alias = run('getBoot').roomAlias;
  Object.keys(alias).forEach(k => assert(!d.rooms.includes(k), 'old room name ' + k + ' counted under ' + alias[k]));
  const bills = new Set(inFy.filter(r => String(r[2]) === 'เบิก').map(r => String(r[1])));
  assert.strictEqual(d.bills.reduce((a, b) => a + b, 0), bills.size);
  const d69 = run('exportData', 2569, tSom);
  assert(d69.sum.every(s => s.open === 0 && s.tout === 0 && s.end === s.adj));
  assert(d69.log.length > 0 && d69.log.every(r => r[2] === 'ยกมา'));

  // the page's own .xlsx writer (Index.html between XLSX-BEGIN/END), checked with Python's zipfile + XML parser
  const page = fs.readFileSync(path.join(__dirname, '../apps-script/Index.html'), 'utf8');
  const blk = page.slice(page.indexOf('/* XLSX-BEGIN */'), page.indexOf('/* XLSX-END */'));
  const px = vm.createContext({ TextEncoder, D: d });
  vm.runInContext(blk + '\nthis.out = xlsxBook(xlsxSheets(D));', px);
  const file = process.env.XLSX_OUT || path.join(require('os').tmpdir(), 'rt-store-export-test.xlsx');
  fs.writeFileSync(file, Buffer.from(px.out));
  const py = [
    'import sys, zipfile, xml.dom.minidom as m',
    'z = zipfile.ZipFile(sys.argv[1]); assert z.testzip() is None',
    'n = z.namelist()',
    '[m.parseString(z.read(x)) for x in n if x.endswith(".xml") or x.endswith(".rels")]',
    'w = z.read("xl/workbook.xml").decode()',
    'print(len([x for x in n if x.startswith("xl/worksheets/")]), w.count("<sheet "), w.count("_FilterDatabase"))',
    'print("|".join(z.read("xl/worksheets/sheet%d.xml" % i).decode().count("<row ") .__str__() for i in range(1, 5)))'
  ].join('\n');
  const res = require('child_process').spawnSync('python3', ['-I', '-c', py, file], { encoding: 'utf8' });
  if (res.error) { console.log('      (python3 not found: skipped the .xlsx file check)'); return; }
  assert.strictEqual(res.status, 0, res.stderr);
  const [counts, rowsPer] = res.stdout.trim().split('\n');
  assert.strictEqual(counts, '4 4 2');
  const used = d.sum.filter(s => s.tout).length;
  assert.strictEqual(rowsPer, [3 + d.items.length, 4 + d.sum.length, 3 + used + 1, 3 + d.log.length].join('|'));
  assert.match(page, /id="xlsxGo"|'xlsxGo'/);
});

t('one-click sign-in from LPCH (?sso=) and sign out', () => {
  const tk = mock.lpchApi({ action: 'ssoTicket', token: tAdmin }).ticket;
  const html = ctx.doGet({ parameter: { sso: tk } }).getContent();
  const m = /window\.RT_SSO = (.*?);<\/script>/.exec(html);
  assert(m, 'ticket result injected into the page');
  const r = JSON.parse(m[1]);
  assert(r.token && r.user.username === 'admin' && r.user.admin === true);
  const again = JSON.parse(/window\.RT_SSO = (.*?);<\/script>/.exec(ctx.doGet({ parameter: { sso: tk } }).getContent())[1]);
  assert(/หมดอายุหรือถูกใช้ไปแล้ว/.test(again.error), 'ticket works once');
  assert(!/RT_SSO/.test(ctx.doGet({ parameter: {} }).getContent()), 'no ticket, nothing injected');
  run('signOut', r.token);
  assert.strictEqual(run('whoAmI', r.token).expired, true);
});

t('setup adds missing setting rows once', () => {
  const sh = mock.ss.getSheetByName('ตั้งค่า');
  const count = () => sh.getRange(1, 5, sh.getLastRow(), 1).getValues().filter(r => r[0] === 'บังคับเข้าสู่ระบบก่อนเบิก (ใช่/ไม่)').length;
  ctx.setup(); ctx.setup();
  assert.strictEqual(count(), 1);
  const st = ctx.settings_ ? ctx.settings_() : null;
  if (st) assert.strictEqual(st.requireLogin, false);
});

t('page scripts survive Apps Script comment stripping', () => {
  const { naiveStrip } = require('./strip.js');
  for (const f of ['Index.html', 'Labels.html']) {
    const html = fs.readFileSync(path.join(__dirname, '../apps-script', f), 'utf8');
    const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
    assert(scripts.length > 0, f + ' has scripts');
    scripts.forEach((js, i) => {
      const stripped = naiveStrip(js);
      assert.doesNotThrow(() => new Function(stripped), f + ' script ' + i + ' still parses after stripping');
      js.split('\n').forEach((line, n) => {
        const code = line.replace(/\/\*.*?\*\//g, '');
        if (/^\s*\/\//.test(code)) return;
        assert(!/\/\/|\/\*|\*\//.test(code), f + ' script ' + i + ' line ' + (n + 1) + ' has a comment marker inside code: ' + line.trim().slice(0, 80));
      });
    });
  }
});

t('report grid shape and formulas', () => {
  const g = ctx.reportGrid_(2570, 250);
  assert.strictEqual(g.length, 255);
  assert(g.every(r => r.length === 33));
  assert.strictEqual(g[4][5], 'รับเข้า');
  assert.strictEqual(g[4][6], 'เบิก');
  assert.strictEqual(g[3][5], '=DATE($C$2-544,10,1)');
  assert.strictEqual(g[3][7], '=EDATE(F4,1)');
  assert.match(g[5][5], /^=IF\(\$A6="","",SUMIFS\('บันทึก'!\$F:\$F,'บันทึก'!\$D:\$D,\$A6,'บันทึก'!\$C:\$C,F\$5,/);
  assert.strictEqual(g[5][32], '=IF($A6="","",E6+AD6-AE6+AF6)');
  assert.strictEqual(ctx.colA1_(28), 'AC');
  assert.strictEqual(ctx.colA1_(32), 'AG');
});

t('labelData has url and colors', () => {
  const l = run('labelData');
  assert(l.url && l.items.length === run('getBoot').items.length && l.items[0].color.startsWith('#'));
});

t('setup on a fresh spreadsheet creates all sheets', () => {
  const keep = mock.ss.sheets;
  mock.ss.sheets = [];
  try {
    ctx.setup();
    ['วัสดุ', 'บันทึก', 'ยกเลิก', 'ตั้งค่า', 'รายงานปีงบ'].forEach(n => assert(mock.ss.getSheetByName(n), n));
    assert.strictEqual(run('getBoot').items.length, 0);
  } finally { mock.ss.sheets = keep; }
});

console.log(`\n${passed} passed${process.exitCode ? ', some FAILED' : ''}`);
