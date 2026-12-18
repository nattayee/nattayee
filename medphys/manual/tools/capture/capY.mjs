// ภาพคู่มือชุดใหม่ (หน้าเว็บ 2026-12-17.14) · ข้อมูลตัวอย่าง วันพฤหัสบดี 17 ธ.ค. 2569 10:00 · จอ 1440 × 940
//  y01–y05 คอมพิวเตอร์: แถบไอคอนด้านล่าง · เมนู · หัวเว็บ · แถบไอคอนด้านซ้าย · ตั้งค่า → ตำแหน่งแถบเมนู
//  y09–y11 สถานะเครื่อง: ปุ่มเครื่องบนหัวเว็บ · หน้าต่าง QA (Daily QA) · ไม่ผ่าน = กรอกค่าที่วัดได้
//  y20–y23 แอปที่เชื่อม: Linac Monthly QA · TRS-398 · ตารางเวร (Planning) · เบิกวัสดุ (RTT/RA Jobs)
//  y24 เว็บแอปตารางเวร (duty/index.html ของ repo นี้ · ข้อมูลตัวอย่างของหน้านั้นเอง) · y25 TDF Dose Calculator (Planning)
//  y30–y32 ปฏิทินแผนก ชั้นเวร · รายการรายวัน · ป้ายเวรของฉันหน้าชื่อผู้ใช้
//  y40 popup รายชื่อของวัน (ปฏิทินห้องฉาย) · y42 เทคนิคพิเศษในหน้าต่างบันทึกการฉาย · y43 ออนไลน์ตอนนี้
// หน้าเว็บที่เชื่อมใน iframe: ตารางเวร = duty/index.html · Linac Monthly QA / TRS-398 / เบิกวัสดุ อยู่นอก repo = แผ่นบอกตำแหน่ง (ไม่ใช่หน้าจริง)
// ใช้: node capY.mjs
import fs from 'fs';
import { open, OUT, DSF, loadRecords } from './lib.mjs';
const here = p => decodeURIComponent(new URL(p, import.meta.url).pathname);
const KEY = 'medphys-dispatch:v1', AT = '2026-12-17T10:00:00+07:00', TODAY = AT.slice(0, 10);
const DUTY_FILE = process.env.DUTY_PAGE || here('../../../duty/index.html');
const DUTY = fs.readFileSync(DUTY_FILE, 'utf8').replace('</head>', '<style>#sample{display:none!important}</style></head>');   // หมายเหตุ "รายชื่อเป็นตัวอย่าง" ไม่เกี่ยวกับขั้นตอน
const FONT = '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Thai:wght@400;600&display=swap">';
const PH = name => `<!doctype html><html lang="th"><head><meta charset="utf-8">${FONT}</head><body style="margin:0;font:16px 'IBM Plex Sans Thai',sans-serif;background:#eef1f6;color:#4b5a70;display:grid;place-items:center;height:100vh">` +
  `<div style="border:2px dashed #9aa7b8;border-radius:14px;padding:26px 34px;text-align:center;background:#fff;line-height:1.7"><b style="font-size:20px;color:#152033">${name}</b><br>หน้าเว็บที่เชื่อมแสดงในกรอบนี้<br>เข้าสู่ระบบให้อัตโนมัติด้วยบัญชี RT Hub</div>` +
  '<iframe hidden src="about:blank"></iframe></body></html>';   // iframe ว่าง: หน้าเว็บนับว่าหน้าที่เชื่อมโหลดได้ (ไม่ขึ้นหมายเหตุ "แสดงในแถบนี้ไม่ได้")
async function frames(page) {
  await page.route(/^https:\/\/script\.google\.com\/macros\//, async r => {
    let t = '';
    try { const fe = await r.request().frame().frameElement(); t = (await fe.getAttribute('title')) || ''; } catch (e) { t = ''; }
    if (t === 'ตารางเวร') return r.fulfill({ contentType: 'text/html; charset=utf-8', body: DUTY });
    return r.fulfill({ contentType: 'text/html; charset=utf-8', body: PH(t || 'เว็บแอปที่เชื่อม') });
  });
  await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, r => r.continue());
}
const cfg = (h, o) => h.page.evaluate(([k, o]) => { const db = JSON.parse(localStorage.getItem(k)); db.config = Object.assign({}, db.config, o); localStorage.setItem(k, JSON.stringify(db)); }, [KEY, o]);
const pref = (h, k, v) => h.page.evaluate(([k, v]) => localStorage.setItem('medphys-pref:' + k, JSON.stringify(v)), [k, v]);
const has = (page, s) => page.locator(s).first().isVisible().catch(() => false);
const esc = page => page.keyboard.press('Escape').then(() => page.waitForTimeout(250));

const h = await open(AT); const { page } = h;
await frames(page);
// ข้อมูลตัวอย่างชุดนี้: ปิดหิมะ / หมวก / ไอคอนเทศกาล (ภาพไม่ขึ้นกับช่วงเทศกาล)
await page.evaluate(k => { const db = JSON.parse(localStorage.getItem(k)); db.config = db.config || {}; db.config.xmas = Object.assign({ festOff: [], festPad: 3, festLunar: {}, from: '', to: '' }, db.config.xmas, { snow: false, hat: false, fest: false }); localStorage.setItem(k, JSON.stringify(db)); }, KEY);
await h.day(AT);

// ---------- y01–y03 แถบไอคอนด้านล่าง · เมนู · หัวเว็บ ----------
await h.go('course'); await page.waitForTimeout(400);
await h.snap('y01-desk-bar', { area: 'viewport', targets: ['#app-tabs [data-appv="course"]', '#app-tabs [data-appmenu]'] });
await page.click('#app-tabs [data-appmenu]'); await page.waitForTimeout(500);
await h.snap('y02-desk-menu', { area: '#app-sheet', pad: 0, targets: ['#app-q', '#app-list .app-tile[data-appv="work"]'] });
await esc(page);
await h.snap('y03-desk-head', { area: { x: 0, y: 0, w: 1440, h: 64 }, targets: ['#deptcal-btn', '#flow-btn', '#man-btn', '#look-btn', '#mstat', '#acct'] });

// ---------- y09–y11 สถานะเครื่อง + QA ----------
const chip = '#mstat [data-mst]';
await h.snap('y09-mstat', { area: { x: 0, y: 0, w: 1440, h: 64 }, targets: [chip] });
await page.click(chip); await page.waitForSelector('#ms-dlg[open]'); await page.waitForTimeout(300);
await page.evaluate(() => document.querySelector('#ms-status input[value="qc"]').click()); await page.waitForTimeout(300);
console.log('ms-save:', await page.textContent('#ms-save'));
await h.snap('y10-ms-qa', { area: '#ms-dlg', pad: 0, targets: ['#ms-status label:has(input[value="qc"])', '#ms-qa-all', '#ms-qa [data-qi="0"] [data-qs="2"]', '#ms-save'] });
await page.evaluate(() => document.querySelector('#ms-qa [data-qi="0"] [data-qs="2"]').click()); await page.waitForTimeout(250);
await h.snap('y11-ms-fail', { area: 'targets', pad: 12, targets: ['#ms-qa [data-qi="0"] [data-qs="2"]', '#ms-qa [data-qv="0"]'], keepScroll: false });
await page.evaluate(() => document.querySelector('#ms-dlg').close()); await page.waitForTimeout(250);

// ---------- y20–y23 แอปที่เชื่อม ----------
await h.go('linacqa'); await page.waitForTimeout(1500);
await h.snap('y20-lqa', { area: 'viewport', targets: ['#app-tabs [data-appv="pend"]', '#app-title .app-kids [data-appv="linacqa"]', '#lqa-reload', '#lqa-open'] });
await h.go('trs398'); await page.waitForTimeout(1500);
await h.snap('y21-trs', { area: 'viewport', targets: ['#app-tabs [data-appv="pend"]', '#app-title .app-kids [data-appv="trs398"]', '#trs-reload', '#trs-open'] });
await h.go('dutysch'); await page.waitForTimeout(3000);
await h.snap('y22-sched', { area: 'viewport', targets: ['#app-tabs [data-appv="pend"]', '#app-title .app-kids [data-appv="dutysch"]', '[data-schreload="plan"]', '[data-schopen="plan"]'] });
await h.go('jobs'); await page.waitForTimeout(300);
await page.click('#jobs-tabs [data-jtab="mat"]'); await page.waitForTimeout(1500);
await h.snap('y23-mat', { area: 'viewport', targets: ['#app-tabs [data-appv="jobs"]', '#jobs-tabs [data-jtab="mat"]', '#mat-reload', '#mat-open'] });
await page.click('#jobs-tabs [data-jtab]'); await page.waitForTimeout(300);
await h.go('tdfcalc'); await page.waitForTimeout(1200);
await h.snap('y25-tdf', { area: 'viewport', targets: ['#app-tabs [data-appv="pend"]', '#app-title .app-kids [data-appv="tdfcalc"]', '#tdf-hn'] });

// ---------- y30–y32 ปฏิทินแผนก ชั้นเวร · เวรของฉัน ----------
await h.go('deptcal'); await page.waitForTimeout(600);
if (await page.getAttribute('#dc-show [data-dcshow="duty"]', 'aria-pressed') !== 'true') { await page.click('#dc-show [data-dcshow="duty"]'); await page.waitForTimeout(800); }   // DV3: ชั้น เวร ปิดไว้เป็นค่าเริ่มต้น
const dcTop = (await page.locator('#dc-show').boundingBox()).y - 14;
await h.snap('y30-dc-duty', { area: { x: 0, y: dcTop, w: 1440, h: 700 }, targets: ['#dc-show [data-dcshow="duty"]', '#dc-duty [data-dcduty="mp"]', '.dc-cal .lv-d.today'] });
const dayLi = '#deptcal-body .dc-days > li.today';
if (await has(page, dayLi)) await h.snap('y31-dc-days', { area: dayLi, pad: 10, scrollTo: dayLi });
else console.log('  !! ไม่พบรายการของวันนี้ใต้ปฏิทิน');
await page.evaluate(() => scrollTo(0, 0)); await page.waitForTimeout(200);
if (await has(page, '#dme-btn')) {
  await page.click('#dme-btn'); await page.waitForTimeout(400);
  await h.snap('y32-dme', { area: 'targets', pad: 12, targets: ['#dme-btn', '#dme-pop [data-view="deptcal"]'], incl: ['#dme-pop'] });
  await esc(page);
} else console.log('  !! ไม่มีป้ายเวรหน้าชื่อผู้ใช้');

// ---------- y40 popup รายชื่อของวัน (สถิติ → ปฏิทินห้องฉาย) ----------
await pref(h, 'dashTab', 'cal'); await pref(h, 'calView', 'month');
await h.day(AT);
await h.go('dash'); await page.waitForTimeout(800);
const dday = `#dash-cal [data-dday="${TODAY}"]`;
if (await has(page, dday)) {
  await page.click(dday); await page.waitForSelector('#cday-dlg[open]'); await page.waitForTimeout(400);
  await h.snap('y40-cday', { area: '#cday-dlg', pad: 0, targets: ['#cday-prev', '#cday-next', '#cday-print'] });
  await esc(page);
} else console.log('  !! ไม่พบวันนี้ในปฏิทินห้องฉาย');

// ---------- y42 เทคนิคพิเศษ (DIBH / EEBH …) ในหน้าต่างบันทึกของห้องฉาย ----------
await h.go('course'); await page.waitForTimeout(500);
const pt = '#course-grid button.ptags';
if (await page.locator(pt).count()) {
  await page.locator(pt).first().click(); await page.waitForTimeout(500);
  if (await has(page, '#pin-tags')) await h.snap('y42-pin-tags', { area: 'targets', pad: 14, targets: ['#pin-tags label:has(input[value="DIBH"])', '#pin-save'], incl: ['#pin-tags', '#pin-what'] });
  await esc(page);
} else console.log('  !! ไม่มีป้ายเทคนิคพิเศษในตารางห้องฉาย');

// ---------- y43 ออนไลน์ตอนนี้ ----------
if (await has(page, '#onl-btn')) {
  await page.click('#onl-btn'); await page.waitForTimeout(400);
  await h.snap('y43-online', { area: 'targets', pad: 12, targets: ['#onl-btn'], incl: ['#onl-pop'] });
  await esc(page);
}

// ---------- y05 ตั้งค่า → ตำแหน่งแถบเมนู · y04 แถบไอคอนด้านซ้าย ----------
await h.go('settings'); await page.waitForTimeout(400);
await page.evaluate(() => { const i = document.querySelector('#view-settings input[data-k="navPos"]'), sec = i.closest('.sec'); document.querySelector(`#view-settings [data-settab="${sec.dataset.stab}"]`).click(); });
await page.waitForTimeout(400);
await h.snap('y05-adm-navpos', { area: '#view-settings .navsty-set:has(input[data-k="navPos"])', pad: 10, targets: ['#view-settings .navsty-opt:has(input[data-k="navPos"][value="left"])'] });
await cfg(h, { navPos: 'left' }); await h.day(AT);
await h.go('course'); await page.waitForTimeout(500);
await h.snap('y04-desk-left', { area: 'viewport', targets: ['#app-tabs [data-appv="course"]'] });
await cfg(h, { navPos: '' });
await h.close();

// ---------- y24–y25 เว็บแอปตารางเวร (หน้าเดียว ไม่ผ่าน RT Hub) ----------
{
  const { chromium } = await import('playwright').catch(async () => (await import('module')).createRequire(import.meta.url)('playwright'));
  const b = await chromium.launch({ args: ['--lang=th'] });
  const ctx = await b.newContext({ viewport: { width: 1440, height: 940 }, deviceScaleFactor: DSF, locale: 'th-TH', timezoneId: 'Asia/Bangkok', colorScheme: 'light' });
  await ctx.route(/^https?:\/\/(?!fonts\.(googleapis|gstatic)\.com)/, r => r.abort());
  const p = await ctx.newPage();
  await p.clock.setFixedTime(new Date(AT));
  await p.addInitScript(() => document.addEventListener('DOMContentLoaded', () => { const s = document.createElement('style'); s.textContent = '#sample{display:none!important}'; document.head.appendChild(s); }));
  await p.goto('file://' + DUTY_FILE); await p.waitForTimeout(1500); await p.evaluate(() => document.fonts.ready);
  const records = loadRecords();
  const shot = async (id, targets, area) => {
    const clip = area || { x: 0, y: 0, width: 1440, height: 940 }, marks = [];
    for (const t of targets) { const bx = await p.locator(t).first().boundingBox(); if (!bx) throw new Error(id + ': target not visible ' + t);
      marks.push({ x: Math.round((bx.x - clip.x) * DSF), y: Math.round((bx.y - clip.y) * DSF), w: Math.round(bx.width * DSF), h: Math.round(bx.height * DSF) }); }
    await p.screenshot({ path: `${OUT}/${id}.png`, clip });
    records[id] = { img: `shots/${id}.webp`, w: Math.round(clip.width * DSF), h: Math.round(clip.height * DSF), marks, note: '' };
    fs.writeFileSync(OUT + '/shots.json', JSON.stringify(records, null, 1));
    console.log('  shot', id, records[id].w + 'x' + records[id].h, marks.length + ' marks');
  };
  console.log('duty ids:', await p.evaluate(() => ['#teams', '#prev', '#next', '#brushes', '#gw', '#exp', '#gen', '#stats', '#stabs'].map(s => s + ':' + (document.querySelector(s) && document.querySelector(s).getClientRects().length ? 'v' : '-')).join(' ')));
  await p.click('#gen'); await p.waitForTimeout(3600);   // จัดเวรอัตโนมัติ (ข้อมูลตัวอย่าง) ให้ตารางมีเวร · รอข้อความแจ้งหาย
  await shot('y24-duty', ['#teams', '#next', '#brushes', '#gw']);
  await b.close();
}
