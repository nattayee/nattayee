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

let passed = 0;
function t(name, fn) {
  try { fn(); passed++; console.log('  ok  ' + name); }
  catch (e) { console.log('FAIL  ' + name + '\n      ' + (e.stack || e).toString().split('\n').slice(0, 3).join('\n      ')); process.exitCode = 1; }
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
  assert.strictEqual(ctx.imageUrl_(id), 'https://drive.google.com/thumbnail?id=' + id + '&sz=w600');
  assert.strictEqual(ctx.imageUrl_('https://drive.google.com/file/d/' + id + '/view?usp=sharing'), 'https://drive.google.com/thumbnail?id=' + id + '&sz=w600');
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
  assert(l.url && l.items.length === data.items.length && l.items[0].color.startsWith('#'));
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
