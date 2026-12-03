// งานใหม่ 30 พ.ย. – 3 ธ.ค. (หน้าเว็บ .98 – 2026-12-03.11) · ข้อมูลตัวอย่าง วันพฤหัสบดี 3 ธ.ค. 2569 · ชื่อ / HN ปลอมทั้งหมด (HN 999000901–)
//  u01–u05 ห้องตรวจ → On Treatment / นัด CT Sim / นัด Start RT · เฉพาะของฉัน · เลื่อน / ยกเลิกนัด
//  u06–u07 ห้องตรวจ → ระหว่างฉาย: Start RT วันแรก · OFF RT     u08–u10 Note (MP) + ดอกจันแดงในห้องฉาย
//  u11 เลื่อน fraction   u12–u13 Verify image ล่วงหน้า   u14 แก้ไขเคส: เลื่อนนัดแจ้งพยาบาล   u15 Contouring ตัวกรอง
//  u16 CT-SIM ตัดดูภาพ   u17 ปุ่ม ⇅ เรียง   u18–u19 ทะเบียนหนังสือส่ง   u20–u21 ตั้งค่า (ยืนยัน CT Order · รายบุคคล)
//  n01-book (ถ่ายใหม่: ปุ่ม "นัดถัดไป")   a12-ctsim-pull (ถ่ายใหม่: นัดรอลง CT-SIM ปัจจุบัน)
// ใช้: node capU.mjs [ส่วน: E P F C S A N T]   (ไม่ระบุ = ทุกส่วน)
import { open } from './lib.mjs';
const KEY = 'medphys-dispatch:v1', AT = '2026-12-03T09:05:00+07:00', TD = '2026-12-03';
const which = process.argv[2] || 'E P F C S A N T';
const day = n => { const d = new Date(TD + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const HN = n => '9990009' + n;

/** ข้อมูลตัวอย่างของชุดนี้ (เพิ่มต่อจากข้อมูลตัวอย่างของหน้าเว็บ) · แพทย์ TA = ผู้ใช้ที่เข้าระบบ */
async function seed(h) {
  const { page } = h;
  await page.evaluate(([k, td, days]) => {
    const day = n => days[n + 20];
    const db = JSON.parse(localStorage.getItem(k));
    const J = x => JSON.stringify(x);
    const given = n => J(Array.from({ length: n }, (_, i) => ({ date: day(-n - 1 + i), type: 'given', label: 'Complete Fraction', act: 'given' })));
    const HN = n => '9990009' + n;
    const C = (id, n, o) => ({ id, cat: 'vmetc', how: 'manual', mp: 'NY', hn: HN(n), name: 'ตัวอย่าง ' + id, doc: 'TA', room: 'Infinity', area: 'Pelvis', tech: 'VMAT', dpf: '2', fx: '25', freq: 'Daily', ct: day(-20), in: day(-19), sim: day(-9), pc: day(-11) + ' 10:00', created: day(-19) + 'T03:00:00Z', fxlog: given(6), ...o });
    db.config = Object.assign({}, db.config);
    db.config.doctors = ['SC', 'TA', 'PM', 'TC', 'VS'].map(code => (Object.assign({}, (db.config.doctors || []).find(d => d.code === code) || { code, name: '' }, code === 'TA' ? { user: 'doc.ta' } : {})));
    db.config.xmas = Object.assign({ festOff: [], festPad: 3, festLunar: {}, from: '', to: '' }, db.config.xmas, { snow: false, hat: false, fest: false });
    db.cases = (db.cases || []).filter(c => !/^U/.test(c.id)).concat([
      C('UT1', '01', { name: 'นาย ตัวอย่าง หนึ่ง', mpNote: 'Pacemaker: ห้ามใช้ CBCT' }),
      C('UT2', '02', { name: 'นาง ตัวอย่าง สอง', doc: 'SC' }),
      C('UT3', '03', { name: 'นาง ตัวอย่าง สาม', room: 'Precise', fxlog: given(4) }),
      C('UF1', '04', { name: 'นาย ตัวอย่าง สี่', sim: td, ct: day(-12), in: day(-11), pc: day(-1) + ' 10:00', fxlog: '' }),
      C('UK1', '05', { name: 'นาย ตัวอย่าง ห้า', sim: day(4), ct: day(-6), in: day(-5), pc: '', fxlog: '', created: day(-5) + 'T03:00:00Z', area: 'Chest', tech: 'IMRT' }),
      C('UK2', '06', { name: 'นาง ตัวอย่าง หก', doc: 'SC', sim: day(5), ct: day(-6), in: day(-5), pc: '', fxlog: '', created: day(-5) + 'T03:00:00Z', area: 'H&N' }),
    ]);
    db.see = (db.see || []).filter(r => !/^U/.test(r.by || '')).concat([{ id: td + '|Infinity', date: td, room: 'Infinity', docs: 'TA,SC', by: 'U', at: td + 'T01:00:00Z' }]);
    db.visit = (db.visit || []).filter(v => !/\|UF1\|/.test(v.id)).concat([
      { id: `simsee|UF1|${td}`, date: td, hn: HN('04'), name: 'นาย ตัวอย่าง สี่', doc: 'TA', note: 'Start RT วันแรก · พบแพทย์ก่อน', by: 'พยาบาล ตัวอย่าง', at: td + 'T01:30:00Z', seen: '', seenBy: '' }]);
    db.appt = (db.appt || []).filter(a => !/^U/.test(a.id)).concat([
      { id: 'UA1', date: day(1), hn: HN('07'), name: 'นาง ตัวอย่าง เจ็ด', doc: 'TA', room: 'Infinity', ct: 'CT1', sim: day(12), took: '', created: day(-3) + 'T03:00:00Z' },
      { id: 'UA2', date: day(4), hn: HN('08'), name: 'นาย ตัวอย่าง แปด', doc: 'SC', room: 'Precise', ct: 'CT1', sim: day(14), took: '', created: day(-3) + 'T03:00:00Z' },
      { id: 'UA5', date: day(-6), hn: HN('05'), name: 'นาย ตัวอย่าง ห้า', doc: 'TA', room: 'Infinity', ct: 'CT1', sim: day(4), took: 'UR5', created: day(-9) + 'T03:00:00Z' }]);
    db.ctsim = (db.ctsim || []).filter(r => !/^U/.test(r.id)).concat([
      { id: 'UR5', ct: 'CT1', date: day(-6), hn: HN('05'), name: 'นาย ตัวอย่าง ห้า', doc: 'TA', room: 'Infinity', organ: 'Chest', sim: day(4), took: 'UK1', send: 'yes', created: day(-6) + 'T03:00:00Z' }]);
    localStorage.setItem(k, JSON.stringify(db));
    localStorage.setItem('medphys-pref:demoUser', JSON.stringify('doc.ta'));
  }, [KEY, TD, Array.from({ length: 41 }, (_, i) => day(i - 20))]);
  await h.day(AT);
}
const setVal = (page, sel, v) => page.evaluate(([s, v]) => { const e = document.querySelector(s); e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); }, [sel, v]);
const click = (page, sel) => page.evaluate(s => { const e = document.querySelector(s); if (!e) throw new Error('no ' + s); e.click(); }, sel);

/* ================= E: ห้องตรวจ ================= */
if (which.includes('E')) {
  const h = await open(AT); const { page } = h;
  await seed(h);
  const cs = async k => { await h.go('consult'); await click(page, `#cs-tabs [data-cstab="${k}"]`); await page.waitForTimeout(400); await page.evaluate(() => window.scrollTo(0, 0)); };
  await cs('all');
  console.log('mine:', await page.$eval('#cs-all .ex-head', e => e.textContent.replace(/\s+/g, ' ').trim()).catch(() => '-'));
  await h.snap('u01-ex-all', { area: 'targets', pad: 18, targets: ['#cs-tabs [data-cstab="all"]', '#cs-tabs [data-cstab="exct"]', '#cs-tabs [data-cstab="exsim"]', '#cs-all label:has([data-exmine])'], incl: ['#cs-all [data-exg="tx"]'] });
  await cs('exct');
  await h.snap('u02-ex-ct', { area: 'targets', pad: 18, targets: ['#cs-all [data-exmv="ct|UA1|move"]', '#cs-all [data-exmv="ct|UA1|cancel"]'], incl: ['#cs-all h3', '#cs-all [data-exrow="ct|UA1"]'] });
  await click(page, '#cs-all [data-exmv="ct|UA1|move"]'); await page.waitForTimeout(400);
  await page.evaluate(() => { const d = document.querySelector('#dpk-pop'); if (d) d.hidden = true; });
  await setVal(page, '#x-date', day(4)); await page.waitForTimeout(150);
  await page.evaluate(() => { const d = document.querySelector('#dpk-pop'); if (d) d.hidden = true; });
  await h.snap('u03-ex-move', { area: '#ex-dlg', pad: 4, targets: ['#x-date', '#ex-nc-f', '#ex-save'] });
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  await cs('exsim');
  await click(page, '#cs-all [data-exmv="sim|UK1|move"]'); await page.waitForTimeout(400);
  await page.evaluate(() => { const d = document.querySelector('#dpk-pop'); if (d) d.hidden = true; });
  await setVal(page, '#x-sim', day(6)); await page.waitForTimeout(150);
  await page.evaluate(() => { const d = document.querySelector('#dpk-pop'); if (d) d.hidden = true; });
  await h.snap('u04-ex-sim', { area: '#ex-dlg', pad: 4, targets: ['#x-sim', 'label:has(#x-oncall)', '#ex-nc-f', '#ex-save'] });
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  await click(page, '#cs-all [data-exmv="sim|UK1|cancel"]'); await page.waitForTimeout(400);
  await page.fill('#x-note', 'ผู้ป่วยขอเลื่อนการรักษาไปก่อน');
  await h.snap('u05-ex-cancel', { area: '#ex-dlg', pad: 4, targets: ['#x-note', '#ex-save'] });
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  /* ระหว่างฉาย: Start RT วันแรก · OFF RT */
  await cs('ontx');
  const g = '#cs-ontx details[data-ontxg="first"]';
  await page.evaluate(g => { const d = document.querySelector(g); if (d) d.open = true; }, g);
  await h.snap('u06-ontx-first', { area: g, pad: 8, targets: [`${g} > summary`, `${g} [data-ontxsave="UF1"]`] });
  const card = '#cs-ontx [data-ontx="UT1"]';
  await h.snap('u07-ontx-off', { area: card, pad: 8, targets: [`${card} [data-ontxhdr]`, `${card} [data-ontxoffrt="UT1"]`] });
  /* ปุ่ม ⇅ เรียง */
  await page.evaluate(() => window.scrollTo(0, 0));
  await click(page, '#view-consult .srt-btn'); await page.waitForTimeout(350);
  await page.evaluate(() => { const l = document.querySelector('#srt-list'); let e = l; while (e.parentElement && e.parentElement !== document.body && !/^(DIALOG|BODY)$/.test(e.parentElement.tagName) && e.parentElement.getBoundingClientRect().width < 700) e = e.parentElement; e.setAttribute('data-mansrt', '1'); });
  await h.snap('u17-sort', { area: 'targets', pad: 16, targets: ['#view-consult .srt-btn', '#srt-list [data-srtk]:nth-child(2)'], incl: ['[data-mansrt]'] });
  await page.keyboard.press('Escape'); await page.evaluate(() => { const b = document.querySelector('[data-srtclose]'); if (b) b.click(); });
  await h.close();
}

/* ================= P: Planning (Note MP) · แก้ไขเคส ================= */
if (which.includes('P')) {
  const h = await open(AT); const { page } = h;
  await seed(h);
  const mode = async m => { await page.evaluate(m => { const x = [...document.querySelectorAll('#view-work button')].find(y => y.textContent.trim() === m); if (x) x.click(); }, m); await page.waitForTimeout(400); };
  await h.go('work');
  await mode('การ์ด');
  await page.fill('[data-mpn="UK1"]', 'ใช้ Bolus 0.5 cm');
  await page.evaluate(() => { const i = document.querySelector('[data-mpn="UK1"]'); let e = i; while (e.parentElement && e.parentElement.id !== 'view-work' && e.getBoundingClientRect().height < 90) e = e.parentElement; e.setAttribute('data-mancard', '1'); });
  await h.snap('u08-mpn-card', { area: '[data-mancard]', pad: 8, keepFocus: true, targets: ['[data-mpn="UK1"]'] });
  await page.press('[data-mpn="UK1"]', 'Enter'); await page.waitForTimeout(500);
  console.log('note saved:', await h.toast());
  await mode('บรรทัดเดียว');
  const q = '#view-work input[type="search"], #view-work input[placeholder^="ค้นหา HN"]';
  await page.locator(q).first().fill('ตัวอย่าง ห้า'); await page.waitForTimeout(400);
  await page.evaluate(() => { const th = [...document.querySelectorAll('#view-work table th')].find(x => /Note \(MP\)/.test(x.textContent)); if (th) th.setAttribute('data-manth', '1'); });
  await h.snap('u09-mpn-line', { area: 'targets', pad: 12, targets: ['[data-manth]', '#view-work table [data-mpn="UK1"]'], incl: ['#view-work table tr:has([data-mpn="UK1"])'] });
  await page.locator(q).first().fill(''); await page.waitForTimeout(300);
  await mode('การ์ด');
  /* แก้ไขเคส: เลื่อนนัดแจ้งพยาบาล */
  await h.go('course');
  await click(page, '#course-grid [data-edit="UK1"]'); await page.waitForSelector('#case-dlg[open]'); await page.waitForTimeout(300);
  await setVal(page, '#f-sim', day(6)); await page.check('#f-mvn-sim'); await page.waitForTimeout(150);
  await page.evaluate(() => { const d = document.querySelector('#dpk-pop'); if (d) d.hidden = true; });
  await h.snap('u14-case-mvn', { area: 'targets', pad: 16, targets: ['label:has(#f-mvn-ct)', '#f-sim', 'label:has(#f-mvn-sim)'], incl: ['#f-ct'] });
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  await h.close();
}

/* ================= F: ห้องฉาย (ดอกจัน · เลื่อน fraction · Verify image ล่วงหน้า) ================= */
if (which.includes('F')) {
  const h = await open(AT); const { page } = h;
  await seed(h);
  await h.go('course');
  await page.evaluate(() => { const r = [...document.querySelectorAll('#course-grid .fxg-row')].find(x => x.querySelector('.mpn-star') && /999000901/.test(x.textContent)); r.setAttribute('data-manrow', '1'); });
  await h.snap('u10-mpn-star', { area: '[data-manrow]', pad: 6, targets: ['[data-manrow] .mpn-star'] });
  /* เลื่อน fraction (วันนี้ของ UT3) */
  await click(page, `#course-grid [data-fxc="UT3"][data-day="${TD}"]`); await page.waitForSelector('#pin-dlg[open]'); await page.waitForTimeout(300);
  await page.evaluate(() => { const lb = [...document.querySelectorAll('#pin-fx-type .fx-grp.skip label')].find(x => x.textContent.trim() === 'เลื่อน fraction'); lb.setAttribute('data-manshift', '1'); lb.click(); });
  await page.waitForTimeout(250);
  await click(page, '#pin-fx-toq button:nth-child(2)'); await page.waitForTimeout(250);
  console.log('shift preview:', await page.$eval('#pin-fx-prev', e => e.textContent.replace(/\s+/g, ' ').trim()));
  await h.snap('u11-fx-shift', { area: 'targets', pad: 14, targets: ['[data-manshift]', '#pin-fx-toq button:nth-child(2)', '#pin-fx-prev'], incl: ['#pin-title'] });
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  /* Verify image ล่วงหน้า (วันพรุ่งนี้ของ UT1) */
  await click(page, `#course-grid [data-fxc="UT1"][data-day="${day(1)}"]`); await page.waitForSelector('#pin-dlg[open]'); await page.waitForTimeout(300);
  await h.snap('u12-img-plan', { area: 'targets', pad: 14, targets: ['[data-fximgplan]'], incl: ['#pin-dlg .dlg-head', '#pin-what'] });
  await click(page, '[data-fximgplan]'); await page.waitForTimeout(350);
  await click(page, '#pin-img-box [data-fximg="CB"][data-d="1"]'); await page.waitForTimeout(200);
  await h.snap('u13-img-plan2', { area: 'targets', pad: 14, targets: ['#pin-img-box [data-fximg="CB"][data-d="1"]', '#pin-save'], incl: ['#pin-title', '#pin-img-box'] });
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  await h.close();
}

/* ================= C: Contouring ตัวกรอง · CT-SIM ตัดดูภาพ ================= */
if (which.includes('C')) {
  const h = await open(AT); const { page } = h;
  await seed(h);
  await page.evaluate(([k, td]) => {
    const db = JSON.parse(localStorage.getItem(k));
    const R = (id, n, o) => ({ id, ct: 'ct1', date: '2026-12-01', hn: '9990009' + n, name: 'ตัวอย่าง ' + id, organ: 'Pelvis', doc: 'TA', cats: 'vmetc', room: 'Infinity', dpf: '2', fx: '25', freq: 'Daily', send: 'yes', took: '', created: '2026-12-01T03:00:00Z', ...o });
    db.ctsim = (db.ctsim || []).filter(r => !/^UC/.test(r.id)).concat([
      R('UC1', '11', { name: 'นาง ตัวอย่าง สิบเอ็ด', sim: '2026-12-10' }),
      R('UC2', '12', { name: 'นาย ตัวอย่าง สิบสอง', sim: '2026-12-09', organ: 'Brain', cdone: td + 'T02:00:00Z', cdBy: 'แพทย์ ตัวอย่าง' })]);
    localStorage.setItem(k, JSON.stringify(db));
  }, [KEY, TD]);
  await h.day(AT);
  await h.go('contour');
  await h.snap('u15-cn-filter', { area: 'targets', pad: 14, targets: ['#cn-flt label:has(input[value="wait"])', '#cn-flt label:has(input[value="done"])'], incl: ['#cn-body'] });
  await h.go('ctsim');
  await click(page, '#ct-add'); await page.waitForSelector('#ct-dlg[open]'); await page.waitForTimeout(300);
  await page.check('#t-img'); await page.waitForTimeout(200);
  await page.fill('#t-hn', HN('21')); await page.fill('#t-name', 'นาง ตัวอย่าง ตัดภาพ'); await page.fill('#t-note', 'ตัดดูภาพ Pelvis เพิ่ม');
  await h.snap('u16-ct-img', { area: 'targets', pad: 14, targets: ['label:has(#t-img)', '#t-note', '#ct-save'], incl: ['#t-hn', '#t-name'] });
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  await h.close();
}

/* ================= S: ทะเบียนหนังสือส่ง ================= */
if (which.includes('S')) {
  const h = await open(AT); const { page } = h;
  await h.go('sendbook');
  await page.waitForTimeout(500);
  await h.snap('u18-sbk-list', { area: 'targets', pad: 14, targets: ['#sbk-new'], incl: ['.sbk-sum', '#sbk-rows'] });
  await click(page, '#sbk-new'); await page.waitForSelector('#sbk-dlg[open]'); await page.waitForTimeout(300);
  await page.fill('#sbk-f-to', 'หัวหน้ากลุ่มงานรังสีรักษา');
  await page.fill('#sbk-f-subject', 'ขออนุมัติจัดซื้ออุปกรณ์ (ตัวอย่าง)');
  await h.snap('u19-sbk-new', { area: '#sbk-dlg', pad: 4, targets: ['#sbk-f-to', '#sbk-f-subject', '#sbk-save'] });
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  await h.close();
}

/* ================= A: ตั้งค่า (ยืนยัน CT Order · สิทธิ์รายบุคคล) ================= */
if (which.includes('A')) {
  const h = await open(AT); const { page } = h;
  await h.go('settings');
  await click(page, '#set-tabs [data-settab="tabs"]'); await page.waitForTimeout(400);
  await page.evaluate(() => { const i = document.querySelector('[data-ngrole]'); let e = i; while (e.parentElement && !e.parentElement.matches('.field, fieldset, section') ) e = e.parentElement; (e.parentElement || e).setAttribute('data-manng', '1'); });
  await h.snap('u20-adm-ngrole', { area: '[data-manng]', pad: 8, scrollTo: '[data-manng]', targets: ['[data-manng] label:has([data-ngrole][value="Nurse"])'] });
  await click(page, '#set-tabs [data-settab="sys"]'); await page.waitForTimeout(400);
  await page.locator('[data-navrow="work"] [data-nppl]').first().scrollIntoViewIfNeeded();
  await h.snap('u21-adm-ppl', { area: 'targets', pad: 14, targets: ['[data-navrow="work"] [data-nppl]'], incl: ['[data-navrow="work"]'] });
  await click(page, '[data-navrow="work"] [data-nppl]'); await page.waitForSelector('#nppl-dlg[open]'); await page.waitForTimeout(300);
  await h.snap('u22-adm-ppldlg', { area: '#nppl-dlg', pad: 4, targets: ['#nppl-q'] });
  await page.keyboard.press('Escape');
  await h.close();
}

/* ================= T: นัดรอลง CT-SIM (ถ่ายใหม่ a12: ปุ่มไม่มาทำ CT ย้ายไปที่ Nurse · รอ Nurse ยืนยัน) ================= */
if (which.includes('T')) {
  const h = await open('2026-11-25T10:10:00+07:00'); const { page } = h;
  /* นัดวันนี้ 2 รายการแรก = Nurse ยืนยัน CT Order แล้ว (ปุ่ม ลงข้อมูล CT-SIM กดได้) · ที่เหลือ = รอ Nurse ยืนยัน */
  console.log('confirmed', await page.evaluate(k => { const db = JSON.parse(localStorage.getItem(k)); const l = (db.appt || []).filter(a => !a.took && !a.skip && a.date === '2026-11-25'); l.slice(0, 2).forEach(a => Object.assign(a, { nurse: '2026-11-24T03:00:00Z', nurseBy: 'พยาบาลตัวอย่าง' })); localStorage.setItem(k, JSON.stringify(db)); return l.length; }, KEY));
  await h.day('2026-11-25T10:10:00+07:00');
  await h.go('ctsim');
  await page.click('#ct-apull'); await page.waitForSelector('#appull-dlg[open]'); await page.waitForTimeout(400);
  const use = page.locator('#appull-list [data-apuse]:not([disabled])').first();
  console.log('apuse', await page.locator('#appull-list [data-apuse]').count(), 'enabled', await page.locator('#appull-list [data-apuse]:not([disabled])').count(), 'ngate', await page.locator('#appull-list .ngate').count());
  await h.snap('a12-ctsim-pull', { targets: [use], area: '#appull-dlg', pad: 0 });
  await h.close();
}

/* ================= N: Nurse → นัดพบแพทย์ (ปุ่ม นัดถัดไป) · ถ่าย n01-book ใหม่ ================= */
if (which.includes('N')) {
  const CID = 'demo-c17';
  const h = await open('2026-12-03T14:00:00+07:00'); const { page } = h;
  await page.evaluate(k => { const db = JSON.parse(localStorage.getItem(k)); db.config.xmas = Object.assign({}, db.config.xmas, { snow: false, hat: false, fest: false }); localStorage.setItem(k, JSON.stringify(db)); }, KEY);
  await h.day('2026-12-03T14:00:00+07:00');
  await h.go('nurse');
  await page.click('#nurse-tabs [data-nursetab="see"]'); await page.waitForTimeout(300);
  const nxt = page.locator(`[data-seeappt="${CID}"][data-d]:not([data-pick])`).first();
  await nxt.scrollIntoViewIfNeeded();
  console.log('see buttons', await page.locator(`[data-seeappt="${CID}"]`).evaluateAll(bs => bs.map(b => b.textContent.trim()).join(' | ')));
  await h.snap('n01-book', { targets: ['.nav [data-view="nurse"]', '#nurse-tabs [data-nursetab="see"]', nxt], area: 'viewport' });
  await h.close();
}
