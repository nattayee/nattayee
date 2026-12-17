// งานใหม่ 3 – 5 ธ.ค. (หน้าเว็บ 2026-12-03.12 – 2026-12-05.3) · ข้อมูลตัวอย่าง วันศุกร์ 4 ธ.ค. 2569 · ชื่อ / HN ปลอมทั้งหมด (HN 999001001–) · แพทย์ใช้รหัส TA / SC / PM
//  v01 ห้องฉาย: Note (MP) ตัวแดงเหนือชื่อผู้ป่วย + ดอกจัน          v02 ค้นหาในแถบที่มีแถบย่อย: ย้ายไปแถบย่อยที่พบ + ป้าย "พบ n"
//  v03–v05 ห้องตรวจ Consult: ปุ่มความเห็นแพทย์ → หน้าต่างความเห็นแพทย์ → Nurse เห็นในใบ Standing order
//  v06–v07 แจกงานแพทย์: ตารางสรุป กดตัวเลข = รายชื่อเคสที่นับ      v12 แจกงานแพทย์ (แอดมิน): ผู้ป่วยต่อแพทย์ต่อห้อง เทียบลิมิต
//  v08–v10 Nurse → เลื่อนนัด: แจ้งผู้ป่วยแล้ว ▾ (นัดวันที่ / ไม่มา) · ใบบันทึกเลื่อนนัด (HIS)      v11 Nurse → นัดวันนี้: คำสั่งแพทย์จากห้องตรวจ
//  v13 Nurse → นัด CT Sim / นัด Start RT: เลื่อน / ยกเลิกนัด (หน้าเว็บ 2026-12-05.4) · v10 ใบ HIS ลงชื่อผู้บันทึก วันที่ เวลา
//  v14–v16 Doctor Note (หน้าเว็บ 2026-12-05.5 · Code.gs API 178): ตัวหนังสือสีเขียวเหนือชื่อ ห้องตรวจ · หน้าต่าง Note · ห้องฉาย
// ใช้: node capV.mjs [ส่วน: M Q O D V R X N]   (ไม่ระบุ = ทุกส่วน)
import { open } from './lib.mjs';
const KEY = 'medphys-dispatch:v1', AT = '2026-12-04T10:05:00+07:00', TD = '2026-12-04';
const which = process.argv[2] || 'M Q O D V R X N';
const day = n => { const d = new Date(TD + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const DAYS = Array.from({ length: 61 }, (_, i) => day(i - 30));
const HN = n => '9990010' + n;

/** ข้อมูลตัวอย่างของชุดนี้ (เพิ่มต่อจากข้อมูลตัวอย่างของหน้าเว็บ) */
async function seed(h) {
  await h.page.evaluate(([k, td, days]) => {
    const day = n => days[n + 30];
    const db = JSON.parse(localStorage.getItem(k));
    const J = x => JSON.stringify(x);
    const HN = n => '9990010' + n;
    const given = n => J(Array.from({ length: n }, (_, i) => ({ date: day(-n - 1 + i), type: 'given', label: 'Complete Fraction', act: 'given' })));
    const C = (id, n, o) => ({ id, cat: 'vmetc', how: 'manual', mp: 'NY', hn: HN(n), name: 'ตัวอย่าง ' + id, doc: 'TA', room: 'Infinity', area: 'Pelvis', tech: 'VMAT', dpf: '2', fx: '25', freq: 'Daily', ct: day(-20), in: day(-19), sim: day(-9), pc: day(-11) + ' 10:00', created: day(-19) + 'T03:00:00Z', fxlog: given(6), ...o });
    const first = o => ({ sim: td, ct: day(-12), in: day(-11), pc: day(-1) + ' 10:00', fxlog: '', ...o });
    db.config = Object.assign({}, db.config);
    db.config.xmas = Object.assign({ festOff: [], festPad: 3, festLunar: {}, from: '', to: '' }, db.config.xmas, { snow: false, hat: false, fest: false });
    db.cases = (db.cases || []).filter(c => !/^V/.test(c.id)).concat([
      C('VT1', '01', { name: 'นาย ตัวอย่าง หนึ่ง', mpNote: 'Pacemaker: ห้ามใช้ CBCT', fxlog: given(4) }),
      C('VF1', '11', first({ name: 'นาง ตัวอย่าง สิบเอ็ด', area: 'Breast' })),
      C('VF2', '12', first({ name: 'นาย ตัวอย่าง สิบสอง', doc: 'SC', room: 'VersaHD', area: 'H&N' })),
      C('VF3', '13', first({ name: 'นาง ตัวอย่าง สิบสาม', doc: 'PM', room: 'Precise' })),
    ]);
    // คำสั่งแพทย์จากห้องตรวจ (วันนี้): VF1 = CCRT · Continue RT + CMT · Nurse ยืนยันแล้ว · VF2 = Hold RT · รอ Nurse ยืนยัน
    const RT = (cs, n, o) => ({ id: `${td}|${cs}`, date: td, case: cs, hn: HN(n), name: '', doc: 'TA', room: 'Infinity', src: 'visit', kind: 'alone', rt: 'continue', cmt: '', note: '', by: 'แพทย์ ตัวอย่าง', at: td + 'T02:40:00.000Z', nurse: '', nurseBy: '', ...o });
    db.rtd = (db.rtd || []).filter(r => !/\|V/.test(r.id)).concat([
      RT('VF1', '11', { name: 'นาง ตัวอย่าง สิบเอ็ด', kind: 'ccrt', cmt: 'continue', nurse: td + 'T03:10:00.000Z', nurseBy: 'พยาบาล ตัวอย่าง' }),
      RT('VF2', '12', { name: 'นาย ตัวอย่าง สิบสอง', doc: 'SC', room: 'VersaHD', rt: 'hold', note: 'รอผล Lab' })]);
    // เลื่อนนัดที่รอพยาบาลแจ้งผู้ป่วย
    const NC = (id, n, o) => ({ id, kind: 'mv', what: 'sim', ref: '', hn: HN(n), name: '', doc: 'TA', from: '', to: '', date: '', status: '', tries: '', note: '', by: 'แพทย์ ตัวอย่าง', at: day(-1) + 'T02:00:00.000Z', nBy: '', nAt: '', ...o });
    db.ncall = (db.ncall || []).filter(r => !/^V/.test(r.id)).concat([
      NC('VN1', '21', { name: 'นาง ตัวอย่าง ยี่สิบเอ็ด', what: 'sim', from: day(4), to: day(11) }),
      NC('VN2', '22', { name: 'นาย ตัวอย่าง ยี่สิบสอง', doc: 'SC', what: 'ct', from: day(5), to: day(7), status: 'told', date: day(7), note: 'ผู้ป่วยรับทราบ มาตามนัดใหม่', nBy: 'พยาบาล ตัวอย่าง', nAt: td + 'T02:30:00.000Z' }),
      NC('VN3', '23', { name: 'นาง ตัวอย่าง ยี่สิบสาม', doc: 'PM', what: 'bq', from: day(4), to: day(5), by: 'ทีมใส่แร่ ตัวอย่าง' })]);
    localStorage.setItem(k, JSON.stringify(db));
  }, [KEY, TD, DAYS]);
  await h.day(AT);
}
const setVal = (page, sel, v) => page.evaluate(([s, v]) => { const e = document.querySelector(s); e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); }, [sel, v]);
const click = (page, sel) => page.evaluate(s => { const e = document.querySelector(s); if (!e) throw new Error('no ' + s); e.click(); }, sel);
const noPop = page => page.evaluate(() => { const d = document.querySelector('#dpk-pop'); if (d) d.hidden = true; });
const pref = (page, k, v) => page.evaluate(([k, v]) => localStorage.setItem('medphys-pref:' + k, JSON.stringify(v)), [k, v]);

/* ================= M: ห้องฉาย · Note (MP) เหนือชื่อผู้ป่วย ================= */
if (which.includes('M')) {
  const h = await open(AT); const { page } = h;
  await seed(h);
  await h.go('course');
  await page.evaluate(hn => { const r = [...document.querySelectorAll('#course-grid .fxg-row')].find(x => x.querySelector('.mpn-ab') && x.textContent.includes(hn)); r.setAttribute('data-manrow', '1'); r.scrollIntoView({ block: 'center' }); }, HN('01'));
  await page.waitForTimeout(300);
  console.log('note:', await page.$eval('[data-manrow] .mpn-ab', e => e.textContent));
  await h.snap('v01-mpn-top', { area: 'targets', pad: 24, targets: ['[data-manrow] .mpn-ab', '[data-manrow] .mpn-star'], incl: ['[data-manrow] .fxg-c0'] });
  await h.close();
}

/* ================= Q: ค้นหาในแถบที่มีแถบย่อย (Nurse) ================= */
if (which.includes('Q')) {
  const h = await open(AT); const { page } = h;
  await seed(h);
  await h.go('nurse');
  await click(page, '#nurse-tabs [data-nursetab="ct"]'); await page.waitForTimeout(300);
  await page.fill('[data-tq="nurse"]', HN('21'));
  await page.press('[data-tq="nurse"]', 'Enter'); await page.waitForTimeout(700);
  console.log('now on:', await page.$eval('#nurse-tabs [aria-selected="true"]', e => e.dataset.nursetab).catch(() => '-'), '· hit:', await page.$$eval('#nurse-tabs [data-q="hit"]', xs => xs.map(x => x.textContent.replace(/\s+/g, ' ').trim())), '· toast:', await h.toast());
  await h.snap('v02-subq', { area: 'targets', pad: 14, targets: ['[data-tq="nurse"]', '#nurse-tabs [data-q="hit"]'], incl: ['#nurse-tabs', '#nurse-body li[data-ncid="VN1"]'] });
  await h.close();
}

/* ================= O: ห้องตรวจ Consult · ความเห็นแพทย์ → Standing order (Nurse เห็น) ================= */
if (which.includes('O')) {
  const h = await open(AT); const { page } = h;
  await seed(h);
  await pref(page, 'csTab', 'cs'); await h.day(AT);
  await h.go('consult');
  await click(page, '#cs-tabs [data-cstab="cs"]'); await page.waitForTimeout(350);
  // 12-12 (หน้าเว็บ 2026-12-11.5): ปุ่ม ขอเอกสาร+ความเห็นแพทย์ (data-dqreq) แทนปุ่ม ความเห็นแพทย์ · หน้าต่างเดียวกับขอเอกสาร (#dqm-dlg)
  const id = await page.$eval('#ap-dq [data-dqreq]', e => e.dataset.dqreq);
  const B = `#ap-dq [data-dqreq="${id}"]`;
  await page.evaluate(b => document.querySelector(b).closest('li').setAttribute('data-manli', '1'), B);
  await h.snap('v03-so-btn', { area: 'targets', pad: 14, targets: ['#cs-tabs [data-cstab="cs"]', B], incl: ['[data-manli]'] });
  await click(page, B); await page.waitForSelector('#dqm-dlg[open]'); await page.waitForTimeout(300);
  await page.fill('#dqm-text', 'ผล CT เดิม (ตัวอย่าง)');
  await page.fill('#dqm-op', 'ตรวจ CBC, BUN, Cr ก่อนวันนัด CT · ถ้า Cr สูงให้แจ้งแพทย์ก่อนฉีดสารทึบรังสี');
  await h.snap('v04-so-dlg', { area: '#dqm-dlg', pad: 4, targets: ['#dqm-op', '#dqm-save'] });
  await click(page, '#dqm-save'); await page.waitForTimeout(600);
  console.log('saved:', await h.toast());
  /* ได้เอกสารแล้ว (รอเอกสาร → กลับมารอลงนัด) แล้วแพทย์ลงนัด CT+RT ของรายการนี้ (นัดตัวอย่าง) → Nurse → Call center: ใบ Standing order ของรายการเดียวกัน */
  await page.evaluate(([k, id, td, ctd]) => {
    const db = JSON.parse(localStorage.getItem(k)), r = db.dq.find(x => x.id === id), _got = r.st === 'doc' && (r.st = 'got'), ct = ((db.appt || []).find(a => a.ct && a.ct !== 'on call') || {}).ct || 'ct1';
    db.appt = (db.appt || []).filter(a => a.id !== 'VA9').concat([{ id: 'VA9', date: ctd, hn: r.hn, name: r.name, doc: r.doc, room: 'Infinity', ct, sim: '', took: '', by: 'แพทย์ ตัวอย่าง', created: td + 'T03:30:00.000Z', nurse: '', nurseBy: '' }]);
    localStorage.setItem(k, JSON.stringify(db));
  }, [KEY, id, TD, day(4)]);
  await h.day(AT);
  await h.go('nurse');
  await click(page, '#nurse-tabs [data-nursetab="cc"]'); await page.waitForTimeout(350);
  const so = `#nurse-body [data-ccso="${id}"]`;
  if (!(await page.$(so))) console.log('cc rows:', await page.$$eval('#nurse-body [data-ccso]', xs => xs.map(x => x.dataset.ccso)));
  await click(page, so); await page.waitForSelector('#cso-dlg[open]'); await page.waitForTimeout(600);
  await page.evaluate(() => { const f = [...document.querySelectorAll('#cso-dlg .so-nf-sec')].find(x => /ความเห็นแพทย์/.test((x.querySelector('legend') || {}).textContent || '')); f.setAttribute('data-manop', '1'); });
  console.log('nurse sees:', await page.$eval('[data-manop] .so-nf-docl', e => e.textContent).catch(() => '(no line)'));
  // แผงซ้าย (Nurse กรอกเพิ่ม) ตั้งแต่หัวแผงถึงช่องความเห็นแพทย์ + ขอบซ้ายของใบ A4 · กว้าง 760 px เท่าภาพอื่น (ภาพแคบถูกขยายเต็มคอลัมน์ในคู่มือ) · เลขกรอบอยู่ช่องว่างด้านขวาของแผง
  await page.locator('[data-manop]').scrollIntoViewIfNeeded();
  const box5 = await page.evaluate(() => { const R = s => document.querySelector(s).getBoundingClientRect(); const p = R('#so-nf'), t = R('#cso-dlg .so-nf-h'), f = R('[data-manop]'); return { x: Math.max(0, p.left - 10), y: t.top - 12, w: 760, h: f.bottom - t.top + 18 }; });
  await h.snap('v05-so-nurse', { area: box5, targets: [{ t: '[data-manop] .so-nf-docl', side: 'right' }, { t: '[data-manop] textarea[data-nf="op"]', side: 'right' }] });
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  await h.close();
}

/* ================= D: แจกงานแพทย์ · ตารางสรุป กดตัวเลข = รายชื่อเคส ================= */
if (which.includes('D')) {
  const h = await open(AT); const { page } = h;
  await seed(h);
  await pref(page, 'dqRepView', 'year');
  // ภาพนี้ใช้แพทย์ 4 คน (TA / SC / PM / TC)
  await page.evaluate(k => { const db = JSON.parse(localStorage.getItem(k)), keep = r => ['TA', 'SC', 'PM', 'TC'].includes(String(r.doc || r.code || '').toUpperCase());
    db.dq = (db.dq || []).filter(keep); db.dqLeave = (db.dqLeave || []).filter(keep);
    db.config.doctors = ['SC', 'TA', 'PM', 'TC'].map(code => Object.assign({ code, name: '' }, (db.config.doctors || []).find(d => d.code === code) || {})); localStorage.setItem(k, JSON.stringify(db)); }, KEY);
  await h.day(AT);
  await h.go('dq');
  await page.waitForSelector('#dq-rep table');
  const n1 = '#dq-rep tbody tr:not(.tot) td:not(.l):not(.all):not(.sub) button.stl-n', n2 = '#dq-rep tbody tr.tot td.all button.stl-n';
  console.log('first:', await page.$eval(n1, e => e.textContent), '· total:', await page.$eval(n2, e => e.textContent));
  await h.snap('v06-dq-sum', { area: '#dq-rep', pad: 6, targets: [n1, n2] });
  await click(page, n1); await page.waitForSelector('#stl-dlg[open]'); await page.waitForTimeout(300);
  console.log('list:', await page.$eval('#stl-title', e => e.textContent), '·', await page.$eval('#stl-body .stl-sub', e => e.textContent));
  await h.snap('v07-dq-list', { area: '#stl-dlg', pad: 4, targets: ['#stl-body .stl-sub'] });
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  await h.close();
}

/* ================= V: Nurse · เลื่อนนัด (แจ้งผู้ป่วยแล้ว ▾ · ใบ HIS) · นัดวันนี้ (คำสั่งแพทย์จากห้องตรวจ) ================= */
if (which.includes('V')) {
  const h = await open(AT); const { page } = h;
  await seed(h);
  await h.go('nurse');
  await click(page, '#nurse-tabs [data-nursetab="mv"]'); await page.waitForTimeout(350);
  const row = id => `#nurse-body li[data-ncid="${id}"]`;
  await h.snap('v08-mv-row', { area: 'targets', pad: 12, targets: ['#app-tabs [data-appv=\"nurse\"]', '#nurse-tabs [data-nursetab="mv"]', '#nurse-body [data-nctell="VN1"]', '#nurse-body [data-ncmark="VN1"][data-st="fail"]', '#nurse-body [data-ncdoc="VN1"]'], incl: [row('VN1'), row('VN3')] });
  await click(page, '#nurse-body [data-nctell="VN1"]'); await page.waitForTimeout(400);
  await noPop(page);
  console.log('panel:', await page.$eval('[data-nctday="VN1"]', e => e.textContent).catch(() => '-'));
  await h.snap('v09-mv-tell', { area: row('VN1'), pad: 10, targets: [`${row('VN1')} label:has([data-nctres="VN1"][value="date"])`, '[data-nctdate="VN1"]', `${row('VN1')} label:has([data-nctres="VN1"][value="nocome"])`, '[data-nctwhy="VN1"]', '[data-nctsave="VN1"]'] });
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  await click(page, '#nurse-body [data-ncdoc="VN2"]'); await page.waitForSelector('#mvdoc-dlg[open]'); await page.waitForTimeout(300);
  await h.snap('v10-mv-his', { area: '#mvdoc-dlg', pad: 4, targets: ['#mvdoc-copy', '#mvdoc-print'] });
  await page.evaluate(() => document.querySelector('#mvdoc-dlg').close()); await page.waitForTimeout(200);
  /* นัดวันนี้: แถว Start RT วันแรก */
  await click(page, '#nurse-tabs [data-nursetab="today"]'); await page.waitForTimeout(400);
  const dec = n => page.locator('#nurse-body [data-ncsec="sim"] li', { has: page.locator(`.hn:text-is("${HN(n)}")`) }).first().locator('.nc-dec');
  console.log('orders:', await dec('11').textContent().catch(() => '-'), '|', await dec('12').textContent().catch(() => '-'));
  await h.snap('v11-today-ord', { area: '#nurse-body [data-ncsec="sim"]', pad: 8, targets: [dec('11'), dec('12')] });
  await h.close();
}

/* ================= X: Nurse → นัด CT Sim / นัด Start RT (หน้าเว็บ 2026-12-05.4) · เลื่อน / ยกเลิกนัดด้วยสิทธิ์บันทึกแถบ Nurse ================= */
if (which.includes('X')) {
  const h = await open(AT); const { page } = h;
  await seed(h);
  await page.evaluate(([k, days]) => {
    const day = n => days[n + 30], HN = n => '9990010' + n;
    const db = JSON.parse(localStorage.getItem(k));
    db.appt = (db.appt || []).filter(a => !/^VA/.test(a.id)).concat([
      { id: 'VA1', date: day(1), hn: HN('31'), name: 'นาง ตัวอย่าง สามสิบเอ็ด', doc: 'TA', room: 'Infinity', ct: 'CT1', sim: day(12), took: '', created: day(-3) + 'T03:00:00Z' },
      { id: 'VA2', date: day(4), hn: HN('32'), name: 'นาย ตัวอย่าง สามสิบสอง', doc: 'SC', room: 'Precise', ct: 'CT1', sim: day(14), took: '', created: day(-3) + 'T03:00:00Z' }]);
    localStorage.setItem(k, JSON.stringify(db));
  }, [KEY, DAYS]);
  await h.day(AT);
  await h.go('nurse');
  await click(page, '#nurse-tabs [data-nursetab="exct"]'); await page.waitForTimeout(400);
  await page.evaluate(() => window.scrollTo(0, 0));
  console.log('rows:', await page.$$eval('#nurse-body [data-exrow^="ct|"]', xs => xs.length), '· head:', await page.$eval('#nurse-body h3', e => e.textContent.replace(/\s+/g, ' ').trim()).catch(() => '-'));
  await h.snap('v13-nurse-ex', { area: 'targets', pad: 18, targets: ['#app-tabs [data-appv=\"nurse\"]', '#nurse-tabs [data-nursetab="exct"]', '#nurse-tabs [data-nursetab="exsim"]', '#nurse-body [data-exmv="ct|VA1|move"]', '#nurse-body [data-exmv="ct|VA1|cancel"]', '#view-nurse .srt-btn'], incl: ['#nurse-body h3', '#nurse-body [data-exrow="ct|VA1"]', '#nurse-body [data-exrow="ct|VA2"]'] });
  await h.close();
}

/* ================= R: แจกงานแพทย์ (แอดมิน) · ผู้ป่วยต่อแพทย์ต่อห้อง เทียบลิมิต ================= */
if (which.includes('R')) {
  const h = await open(AT); const { page } = h;
  // ลิมิต 3 คนต่อแพทย์ต่อห้อง · TA: Infinity 9 + VersaHD 7 · SC: Infinity 4 · PM ไม่มีผู้ป่วย · ตั้งหักคิว TA ธ.ค. ไว้ 5 ครั้ง
  await page.evaluate(k => {
    const db = JSON.parse(localStorage.getItem(k));
    let n = 0;
    const C = (doc, room) => { n++; return { id: 'VR' + n, cat: 'vmchest', how: 'auto', type: 'New', aim: 'Curative', doc, mp: 'NY', dpf: '200', fx: '25', freq: 'Daily', room, area: 'Chest', ct: '2026-11-10', in: '2026-11-11', sim: '2026-11-30', fin: '2026-11-20 10:00', eval: '2026-11-21 10:00', pc: '2026-11-22 10:00', created: '2026-11-11T01:00:00Z', hn: String(999001030 + n), name: 'ตัวอย่าง ' + n }; };
    db.cases = [...Array.from({ length: 9 }, () => C('TA', 'Infinity')), ...Array.from({ length: 7 }, () => C('TA', 'VersaHD')), ...Array.from({ length: 4 }, () => C('SC', 'Infinity'))];
    db.config = Object.assign({}, db.config);
    db.config.xmas = Object.assign({}, db.config.xmas, { snow: false, hat: false, fest: false });
    db.config.doctors = ['TA', 'SC', 'PM'].map(code => Object.assign({}, (db.config.doctors || []).find(d => d.code === code) || { code, name: '' }));
    db.config.appt = Object.assign({}, db.config.appt, { simLim: { room: 5, roomOn: true, doc: 3, docOn: true } });
    db.config.dq = Object.assign({}, db.config.dq, { skips: { '2026-12': { TA: 5 } } });
    localStorage.setItem(k, JSON.stringify(db));
  }, KEY);
  await h.day(AT);
  await h.go('dq');
  await page.waitForSelector('#dq-room');
  await page.evaluate(() => {
    const box = document.querySelector('#dq-room'); if (!box.open) box.querySelector('summary').click();
    const r = [...box.querySelectorAll('tbody tr')].find(tr => /TA/.test(tr.textContent) && /Infinity/.test(tr.textContent));
    r.cells[2].setAttribute('data-manover', '1');
  });
  await page.waitForTimeout(300);
  console.log('sug:', await page.$eval('#dq-room-sug', e => e.textContent.replace(/\s+/g, ' ').trim()));
  await h.snap('v12-dq-room', { area: '#dq-room', pad: 6, targets: ['#dq-room > summary', '[data-manover]', '#dq-room-sug'] });
  await h.close();
}

/* ================= N: Doctor Note (หน้าเว็บ 2026-12-05.5 · Code.gs API 178) · ผูกกับ HN · สีเขียวเหนือชื่อผู้ป่วย ================= */
if (which.includes('N')) {
  const h = await open(AT); const { page } = h;
  await seed(h);
  await page.evaluate(([k, days]) => {
    const day = n => days[n + 30], HN = n => '9990010' + n;
    const db = JSON.parse(localStorage.getItem(k));
    db.dnote = (db.dnote || []).filter(x => !/^9990010/.test(x.hn)).concat([
      { id: HN('01'), hn: HN('01'), text: 'รอผล MRI · นัดพบแพทย์สัปดาห์ที่ 2', by: 'แพทย์ ตัวอย่าง', user: 'demo.ro', at: day(-1) + 'T02:30:00.000Z',
        hist: JSON.stringify([{ t: 'รอผล MRI', by: 'แพทย์ ตัวอย่าง', at: day(-5) + 'T03:00:00.000Z' }]) }]);
    localStorage.setItem(k, JSON.stringify(db));
  }, [KEY, DAYS]);
  await h.day(AT);
  await h.go('consult');
  await click(page, '#cs-tabs [data-cstab="all"]'); await page.waitForTimeout(400);
  await page.evaluate(() => window.scrollTo(0, 0));
  const ab = `#cs-all .dn-ab[data-dn="${HN('01')}"]`;
  const add = await page.evaluate(hn => { const r = [...document.querySelectorAll('#cs-all .ex-row')], i = r.findIndex(x => x.querySelector(`[data-dn="${hn}"]`)); const n = r.slice(i + 1).concat(r.slice(0, i).reverse()).find(x => x.querySelector('.dn-add')); return n ? n.querySelector('.dn-add').dataset.dn : ''; }, HN('01'));
  console.log('note:', await page.$eval(ab, e => e.textContent), '· add on', add);
  await h.snap('v14-dn-cs', { area: 'targets', pad: 18, targets: ['#cs-tabs [data-cstab="all"]', ab, `#cs-all .dn-add[data-dn="${add}"]`] });
  await click(page, ab); await page.waitForSelector('#dn-dlg[open]'); await page.waitForTimeout(300);
  await page.evaluate(() => { const d = document.querySelector('#dn-hist'); d.open = true; document.querySelector('#dn-text').blur(); });
  await page.waitForTimeout(200);
  await h.snap('v15-dn-dlg', { area: '#dn-dlg', pad: 4, targets: ['#dn-text', '#dn-ex', '#dn-save', '#dn-del', '#dn-hist summary'] });
  await page.evaluate(() => document.querySelector('#dn-dlg').close()); await page.waitForTimeout(200);
  await h.go('course');
  await page.evaluate(hn => { const r = [...document.querySelectorAll('#course-grid .fxg-row')].find(x => x.querySelector('.nm-ab') && x.textContent.includes(hn)); r.setAttribute('data-manrow', '1'); r.scrollIntoView({ block: 'center' }); }, HN('01'));
  await page.waitForTimeout(300);
  console.log('grid:', await page.$eval('[data-manrow] .nm-ab', e => e.textContent));
  await h.snap('v16-dn-grid', { area: 'targets', pad: 60, targets: ['[data-manrow] .nm-ab .mpn-ab', '[data-manrow] .nm-ab .dn-ab'] });
  await h.close();
}

