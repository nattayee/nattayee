// หน้าจอแบบแอป: โทรศัพท์ / iPad / แท็บเล็ต (หน้าเว็บ 2026-12-06.2) · ข้อมูลตัวอย่าง วันศุกร์ 4 ธ.ค. 2569 · ชื่อ / HN ปลอมทั้งหมด · แพทย์ใช้รหัส SC / TA / PM / TC
//  w01 แถบบน ☰ · ชื่อแถบ · แถบล่าง (แถบที่เปิดอยู่กลางแถบ)  (+ เลื่อนลง: ชื่อแถบขึ้นไปอยู่บนแถบบน)
//  w02 เมนูรวม: บัญชี · ค้นหาเมนู · หมวดแถบ · เครื่องมือ        w03 แถบล่างปัดไปท้ายแถบ (ขอบจาง · เมนู): แอดมิน | RTT (เฉพาะแถบตามสิทธิ์)
//  w04 ปุ่ม + ลอย (CT-SIM) → หน้าต่างเพิ่มผู้ป่วย CT-SIM             w05 Aa: รูปแบบหน้าจอ · ชื่อใต้ไอคอน · ขนาดตัวอักษร → แถบล่างไม่มีชื่อ
//  w06 iPad แนวนอน (จอสัมผัส): แถบล่างมีชื่อ · แถบย่อยของกลุ่ม     w07 ห้องฉายบนโทรศัพท์ → หน้าต่างบันทึกสถานะ fraction
// ภาพดิบ = เต็มจอ (w01a, w01b …) · tools/pair_shots.py วาง 2 จอคู่กันเป็นภาพเดียว (w01 …)
// ใช้: node capW.mjs [ส่วน: A B C D E F G]   (ไม่ระบุ = ทุกส่วน)
import { open } from './lib.mjs';
const KEY = 'medphys-dispatch:v1', AT = '2026-12-04T10:05:00+07:00', TD = '2026-12-04';
const which = process.argv[2] || 'A B C D E F G';
const PHONE = { width: 390, height: 720, touch: true };

/** ข้อมูลตัวอย่างของชุดนี้: ผู้ป่วยที่ไม่มีชื่อในข้อมูลตัวอย่าง = ชื่อปลอม · แพทย์ VS → TC · ปิดของตกแต่งเทศกาล (ภาพเหมือนกันทุกวัน) */
async function seed(h, role) {
  if (role) await h.page.evaluate(r => localStorage.setItem('medphys-pref:demoRole', JSON.stringify(r)), role);   // viewer = ผู้ใช้ตัวอย่างตำแหน่ง RTT
  await h.page.evaluate(k => {
    const db = JSON.parse(localStorage.getItem(k));
    // นาย / นาง / นางสาว ตัวอย่าง หนึ่ง … เก้าสิบเก้า (ไม่ซ้ำกัน)
    const U = ['', 'หนึ่ง', 'สอง', 'สาม', 'สี่', 'ห้า', 'หก', 'เจ็ด', 'แปด', 'เก้า'];
    const word = n => (n < 10 ? U[n] : (n < 20 ? 'สิบ' : n < 30 ? 'ยี่สิบ' : U[Math.floor(n / 10)] + 'สิบ') + (n % 10 === 1 ? 'เอ็ด' : U[n % 10]));
    let i = 0;
    const name = () => { i++; return ['นาง', 'นาย', 'นางสาว'][i % 3] + ' ตัวอย่าง ' + word(((i - 1) % 99) + 1); };
    db.cases = (db.cases || []).map(c => Object.assign({}, c, c.name ? {} : { name: name() }, c.doc === 'VS' ? { doc: 'TC' } : {}));
    db.config = Object.assign({}, db.config);
    db.config.xmas = Object.assign({ festOff: [], festPad: 3, festLunar: {}, from: '', to: '' }, db.config.xmas, { snow: false, hat: false, fest: false });
    localStorage.setItem(k, JSON.stringify(db));
  }, KEY);
  await h.day(AT);
}
const click = (page, sel) => page.evaluate(s => { const e = document.querySelector(s); if (!e) throw new Error('no ' + s); e.click(); }, sel);
const top = page => page.evaluate(() => scrollTo(0, 0));
/** แถบล่าง: ตำแหน่งที่เลื่อนอยู่ · ขอบจาง · แถบที่เปิดอยู่ */
const barPos = page => page.evaluate(() => { const sc = document.querySelector('#app-tabs .app-sc'), a = sc.querySelector('[aria-current="page"]');
  return { x: Math.round(sc.scrollLeft), max: sc.scrollWidth - sc.clientWidth, ml: sc.classList.contains('ml'), mr: sc.classList.contains('mr'), cur: a ? a.dataset.appv || 'menu' : '' }; });
/** เมนูรวม (☰) เปิดแล้ว · เนื้อในเมนูอยู่บนสุด */
async function sheet(page) {
  await click(page, '#app-burger');
  await page.waitForFunction(() => document.querySelector('#app-sheet').open);
  await page.waitForTimeout(450);
  await page.evaluate(() => { document.querySelector('.app-sh-body').scrollTop = 0; });
}
/** เลื่อนเนื้อในเมนูให้หัวข้อนี้อยู่บนสุด */
const sheetTo = (page, sel) => page.evaluate(s => { const b = document.querySelector('.app-sh-body'), e = document.querySelector(s); b.scrollTop += e.getBoundingClientRect().top - b.getBoundingClientRect().top - 8; }, sel);

/* ================= A: หน้าจอแบบแอป ================= */
if (which.includes('A')) {
  const h = await open(AT, Object.assign({ ntf: true }, PHONE)); const { page } = h;
  await seed(h);
  await h.go('course'); await top(page); await page.waitForTimeout(400);
  console.log('tabs:', await page.$$eval('#app-tabs .app-tab', xs => xs.map(x => x.dataset.appv || 'menu').join(' ')));
  console.log('bar:', JSON.stringify(await barPos(page)));
  await h.snap('w01a', { targets: ['#app-burger', '#app-title .app-h', '#app-tabs [data-appv="course"]'] });
  await page.evaluate(() => scrollTo(0, 360)); await page.waitForTimeout(300); await page.evaluate(() => scrollTo(0, 620)); await page.waitForTimeout(500);
  console.log('ttl:', await page.$eval('#mini-brand', e => e.classList.contains('ttl') + ' ' + e.querySelector('.mb-v').textContent));
  await h.snap('w01b', { targets: ['#mini-brand'], keepScroll: true });
  await h.close();
}

/* ================= B: เมนูรวม ================= */
if (which.includes('B')) {
  const h = await open(AT, Object.assign({ ntf: true }, PHONE)); const { page } = h;
  await seed(h);
  await h.go('course'); await top(page);
  await sheet(page);
  await h.snap('w02a', { targets: ['#app-me #acct', '#app-q', '.app-tile[data-appv="ctsim"]'] });
  await sheetTo(page, '#app-list .app-tools'); await page.waitForTimeout(250);
  console.log('tools:', await page.$$eval('#app-list .app-tools .app-tl', xs => xs.map(x => x.textContent).join(' · ')));
  await h.snap('w02b', { targets: ['#app-list .app-tools'] });
  await h.close();
}

/* ================= C: แถบล่างเลื่อนซ้าย-ขวา · ตามสิทธิ์แถบ ================= */
if (which.includes('C')) {
  // ซ้าย: แอดมิน (MP) ปัดแถบล่างไปท้ายแถบ = ขอบซ้ายจาง · ปุ่มเมนูท้ายแถบ
  let h = await open(AT, Object.assign({ ntf: true }, PHONE)); let { page } = h;
  await seed(h);
  await h.go('course'); await top(page); await page.waitForTimeout(300);
  await page.evaluate(() => { const sc = document.querySelector('#app-tabs .app-sc'); sc.scrollLeft = sc.scrollWidth; }); await page.waitForTimeout(350);
  // แถบแรกที่เห็นเต็มแถบที่ขอบซ้าย (ขอบจาง)
  const edge = await page.evaluate(() => { const sc = document.querySelector('#app-tabs .app-sc'), l = sc.getBoundingClientRect().left;
    const t = [...sc.querySelectorAll('.app-tab')].find(x => x.getBoundingClientRect().left >= l - 1); t.setAttribute('data-manedge', '1'); return t.dataset.appv || 'menu'; });
  console.log('admin tabs:', await page.$$eval('#app-tabs .app-tab', xs => xs.map(x => x.dataset.appv || 'menu').join(' ')), '· edge:', edge, '·', JSON.stringify(await barPos(page)));
  await h.snap('w03a', { targets: ['[data-manedge]', '#app-tabs [data-appmenu]'] });
  await h.close();
  // ขวา: ผู้ใช้ตำแหน่ง RTT ปัดไปท้ายแถบเหมือนกัน = แถบล่างเฉพาะแถบที่ตำแหน่งนี้เปิดได้ (ไม่มี Chart check · Treatment Summary)
  h = await open(AT, Object.assign({ ntf: true }, PHONE)); page = h.page;
  await seed(h, 'viewer');
  await h.go('course'); await top(page); await page.waitForTimeout(400);
  await page.evaluate(() => { const sc = document.querySelector('#app-tabs .app-sc'); sc.scrollLeft = sc.scrollWidth; }); await page.waitForTimeout(350);
  console.log('RTT tabs:', await page.$$eval('#app-tabs .app-tab', xs => xs.map(x => x.dataset.appv || 'menu').join(' ')), '·', JSON.stringify(await barPos(page)),
    '· menu tiles:', await page.evaluate(() => { document.querySelector('#app-burger').click(); const n = new Set([...document.querySelectorAll('#app-list .app-tile[data-appv]')].map(t => t.dataset.appv)).size; document.querySelector('#app-sheet').close(); return n; }));
  await page.waitForTimeout(400);
  await h.snap('w03b', { targets: ['#app-tabs .app-bar'] });
  await h.close();
}

/* ================= D: ปุ่ม + ลอย ================= */
if (which.includes('D')) {
  const h = await open(AT, Object.assign({ ntf: true }, PHONE)); const { page } = h;
  await seed(h);
  await h.go('ctsim'); await top(page); await page.waitForTimeout(300);
  console.log('fab:', await page.$eval('#app-fab', e => e.hidden + ' ' + e.textContent.trim()));
  await h.snap('w04a', { targets: ['#app-fab'] });
  await click(page, '#app-fab');
  await page.waitForFunction(() => document.querySelector('#ct-dlg').open); await page.waitForTimeout(500);
  const save = await page.evaluate(() => { const b = [...document.querySelectorAll('#ct-dlg button')].find(x => /^\s*บันทึก\s*$/.test(x.textContent) && x.offsetParent); if (b) b.setAttribute('data-mansave', '1'); return !!b; });
  console.log('save button:', save);
  await h.snap('w04b', { targets: ['#ct-dlg .dlg-head', '[data-mansave]'] });
  await h.close();
}

/* ================= E: ตัวอักษร สี หน้าจอ (Aa) ================= */
if (which.includes('E')) {
  const h = await open(AT, Object.assign({ ntf: true }, PHONE)); const { page } = h;
  await seed(h);
  await h.go('course'); await top(page);
  await sheet(page);
  await page.evaluate(() => [...document.querySelectorAll('[data-apptool]')].find(x => /ตัวอักษร/.test(x.textContent)).click());
  await page.waitForFunction(() => document.querySelector('#look-pop').matches(':popover-open')); await page.waitForTimeout(400);
  await h.snap('w05a', { targets: ['#look-lay', '#look-lbl', '#look-fs'] });
  await click(page, '#look-lbl [data-looklbl="off"]'); await page.waitForTimeout(300);
  await page.evaluate(() => document.querySelector('#look-pop').hidePopover()); await page.waitForTimeout(400);
  console.log('labels:', await page.evaluate(() => document.documentElement.dataset.applbl));
  console.log('bar:', JSON.stringify(await barPos(page)));
  await h.snap('w05b', { targets: ['#app-tabs .app-bar'] });
  await h.close();
}

/* ================= F: iPad แนวนอน (จอสัมผัส) ================= */
if (which.includes('F')) {
  const h = await open(AT, { width: 1180, height: 820, touch: true, ntf: true }); const { page } = h;
  await seed(h);
  await h.go('pend'); await top(page); await page.waitForTimeout(400);
  console.log('app:', await page.evaluate(() => document.documentElement.classList.contains('app')), 'tabs:', await page.$$eval('#app-tabs .app-tab', xs => xs.map(x => x.dataset.appv || 'menu').join(' ')),
    'kids:', await page.$$eval('#app-title .app-kids button', xs => xs.map(x => x.textContent.trim()).join(' · ')));
  console.log('bar:', JSON.stringify(await barPos(page)));
  await h.snap('w06a', { targets: ['#app-title .app-kids', '#app-tabs .app-bar'] });
  await h.close();
}

/* ================= G: ห้องฉายบนโทรศัพท์ ================= */
if (which.includes('G')) {
  const h = await open(AT, Object.assign({ ntf: true }, PHONE)); const { page } = h;
  await seed(h);
  await h.go('course'); await top(page); await page.waitForTimeout(300);
  // แถวแรกที่มีชื่อผู้ป่วยและมีช่องวันนี้ให้กด
  const row = await page.evaluate(td => { const r = [...document.querySelectorAll('#course-grid .fxg-row')].find(x => x.querySelector('.fxg-c0') && /\S\s+\S/.test(x.querySelector('.fxg-c0').innerText.split('\n').slice(1).join(' ')) && x.querySelector(`[data-fxc][data-day="${td}"]`));
    if (!r) return '';
    r.setAttribute('data-manrow', '1');
    return r.querySelector('.fxg-c0').innerText.replace(/\s+/g, ' ');
  }, TD);
  console.log('row:', row);
  // เลื่อนให้แถบ ‹ › อยู่ใต้แถบบน
  await page.evaluate(() => { const b = document.querySelector('#course-bar'), t = document.querySelector('header.top'); scrollTo(0, b.getBoundingClientRect().top + scrollY - t.getBoundingClientRect().bottom - 6); });
  await page.waitForTimeout(500);
  await h.snap('w07a', { targets: ['[data-manrow] .fxg-c0', '[data-fxnav="1"]', `[data-manrow] [data-fxc][data-day="${TD}"]`], keepScroll: true });
  await click(page, `[data-manrow] [data-fxc][data-day="${TD}"]`);
  await page.waitForFunction(() => document.querySelector('#pin-dlg').open); await page.waitForTimeout(500);
  console.log('dialog:', await page.$eval('#pin-title', e => e.textContent));
  await h.snap('w07b', { targets: ['#pin-fx-type'] });
  await h.close();
}
