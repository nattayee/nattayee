// โหมดตัวอย่างของ RT Hub: ใส่ "แถบเมนูตามที่แอดมินตั้ง" (ชื่อ · ลำดับ · กลุ่ม) ก่อนถ่ายภาพคู่มือ
// ใช้: await applyNav(page, require('./nav.json'))  หลังโหลดหน้าครั้งแรก (จะโหลดหน้าใหม่ให้เอง)
// วิธี: กด "โหลดข้อมูลตัวอย่างใหม่" ในตั้งค่า (หน้าเว็บจึงบันทึกข้อมูลตัวอย่างลง localStorage) → แก้ config.nav ในนั้น → โหลดหน้าใหม่
// ข้อความที่มีรหัสแพทย์ VS ในกรอบภาพ {x,y,w,h} (พิกัดจอ) · '' = ไม่มี (ภาพคู่มือใช้แพทย์ SC / TA / PM / TC เท่านั้น)
module.exports.vsIn = (page, c) => page.evaluate(c => { const re = /(^|[^A-Za-z])VS([^A-Za-z]|$)/, w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); let n;
  while ((n = w.nextNode())) { if (!re.test(n.nodeValue)) continue; const r = document.createRange(); r.selectNodeContents(n);
    for (const b of r.getClientRects()) if (b.width && b.right > c.x && b.left < c.x + c.w && b.bottom > c.y && b.top < c.y + c.h) return n.nodeValue.trim().slice(0, 60); }
  return ''; }, c);
module.exports.applyNav = async function applyNav(page, nav) {
  if (!nav || !nav.length) return;
  const KEY = 'medphys-dispatch:v1';
  await page.evaluate(() => (document.querySelector('.nav [data-view="settings"]') || document.querySelector('[data-view="settings"]')).click());
  await page.waitForTimeout(500);
  const has = await page.evaluate(() => { const b = document.querySelector('#reset-demo'); if (!b) return false; b.click(); return true; });
  if (!has) throw new Error('applyNav: ไม่พบปุ่ม #reset-demo (ไม่ได้อยู่ในโหมดตัวอย่าง?)');
  // รอให้หน้าเว็บโหลดข้อมูลตัวอย่างเสร็จ (ข้อความ "โหลดข้อมูลตัวอย่างใหม่แล้ว") ก่อนแก้ชื่อแถบ
  await page.waitForFunction(() => /โหลดข้อมูลตัวอย่างใหม่แล้ว/.test((document.querySelector('#toast') || {}).textContent || ''), null, { timeout: 10000 }).catch(() => {});
  await page.waitForFunction(k => !!localStorage.getItem(k), KEY, { timeout: 8000 });
  await page.waitForTimeout(300);
  await page.evaluate(([k, nav]) => {
    const db = JSON.parse(localStorage.getItem(k));
    db.config = Object.assign({}, db.config, { nav: nav.map(x => Object.assign({ on: true, guest: true }, x)) });
    // แพทย์ในภาพคู่มือ: SC / TA / PM / TC เท่านั้น (ข้อมูลตัวอย่างของหน้าเว็บมีแพทย์ VS ด้วย): ตัดคิว VS · วันลาของ VS เป็นของ TC
    { const had = (db.config && db.config.doctors) || [];   // ไม่ใส่สี = หน้าเว็บใช้สีประจำตัวแพทย์ของมันเอง
      db.config.doctors = ['SC', 'TA', 'PM', 'TC'].map(code => Object.assign({ code, name: '' }, had.find(d => d.code === code) || {}));
      db.dq = (db.dq || []).filter(r => r.doc !== 'VS'); db.dqLeave = (db.dqLeave || []).map(r => (r.doc === 'VS' ? Object.assign({}, r, { doc: 'TC' }) : r)); }
    localStorage.setItem(k, JSON.stringify(db));
  }, [KEY, nav]);
  // เครื่องช้า: ข้อมูลที่เพิ่งเขียนอาจไม่ทันถูกเก็บก่อนโหลดหน้าใหม่ → ตัวบอก (เขียนเป็นอันสุดท้าย) หายหลังโหลด = เขียนคืนแล้วโหลดใหม่ (สูงสุด 4 รอบ)
  const mark = 'medphys-cap:mark', keep = await page.evaluate(m => { localStorage.setItem(m, String(Math.random()));
    return Object.fromEntries(Object.keys(localStorage).map(k => [k, localStorage.getItem(k)])); }, mark);
  for (let i = 0; ; i++) {
    await page.reload();
    await page.waitForFunction(() => window.MEDPHYS_STARTED === true);
    await page.waitForTimeout(900);
    if (await page.evaluate(([m, v]) => localStorage.getItem(m) === v, [mark, keep[mark]])) break;
    if (i >= 3) throw new Error('applyNav: ข้อมูลตัวอย่างหายหลังโหลดหน้าใหม่ 4 รอบ');
    console.log('  (ข้อมูลตัวอย่างหายหลังโหลดหน้าใหม่ · เขียนคืนแล้วโหลดอีกครั้ง)');
    await page.evaluate(([keep, m]) => { for (const [k, v] of Object.entries(keep)) if (k !== m) localStorage.setItem(k, v); localStorage.setItem(m, keep[m]); }, [keep, mark]);
    await page.waitForTimeout(300 + 400 * i);
  }
  await page.evaluate(() => document.fonts.ready);
  return page.evaluate(() => [...document.querySelectorAll('.nav [data-view]')].filter(e => e.getClientRects().length).map(e => e.textContent.replace(/\s+/g, ' ').trim()).join(' | '));
};
