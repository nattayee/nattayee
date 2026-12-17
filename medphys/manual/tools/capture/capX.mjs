// รูปแบบแถบเมนูบนคอมพิวเตอร์ (หน้าเว็บ 2026-12-07.1) · ข้อมูลตัวอย่าง วันศุกร์ 4 ธ.ค. 2569 · แอดมิน · จอ 1440
//  a11 ตั้งค่า → ระบบ → แถบเมนู → รูปแบบแถบเมนู (การ์ด 4 แบบ · เลือกแบบ 2 แล้ว แถบจริงเปลี่ยนให้ดูทันที)
//  a12a–d แถบเมนูแบบ เดิม / 1 เส้นคั่น / 2 ปุ่มแยกชิ้น / 3 ไอคอนบนชื่อ (แถบห้องฉาย) · tools/stack_shots.py เรียงเป็นภาพเดียว (a12)
// ใช้: node capX.mjs
import { open } from './lib.mjs';
const KEY = 'medphys-dispatch:v1', AT = '2026-12-04T10:05:00+07:00';

/** ข้อมูลตัวอย่างของชุดนี้: ปิดหิมะ / หมวก / ไอคอนเทศกาล · รูปแบบแถบเมนู */
async function seed(h, sty, pos) {
  await h.page.evaluate(([k, sty, pos]) => {
    const db = JSON.parse(localStorage.getItem(k));
    db.config = Object.assign({}, db.config, { navStyle: sty, navPos: pos || '' });
    db.config.xmas = Object.assign({ festOff: [], festPad: 3, festLunar: {}, from: '', to: '' }, db.config.xmas, { snow: false, hat: false, fest: false });
    localStorage.setItem(k, JSON.stringify(db));
  }, [KEY, sty, pos]);
  await h.day(AT);
}

const h = await open(AT, { width: 1440, height: 900 }); const { page } = h;
// a12a–d: แถบเมนูทั้ง 4 แบบ บนแถบห้องฉาย
for (const [id, sty] of [['a12a', ''], ['a12b', 'line'], ['a12c', 'tile'], ['a12d', 'icon']]) {
  await seed(h, sty, 'top');
  await h.go('course'); await page.waitForTimeout(300);
  console.log(id, 'navsty =', JSON.stringify(await page.evaluate(() => document.documentElement.dataset.navsty || '')));
  await h.snap(id, { targets: ['header.top .nav'], area: 'header.top .nav', pad: 8, crop: { top: 6 } });   // ขอบบน 6 px: ไม่ติดจุดของปุ่มประกาศแถวบน
}
// a11: ตั้งค่า → ระบบ → แถบเมนู · เลือกแบบ 2 (ยังไม่บันทึก = แถบจริงเปลี่ยนให้ดู)
await seed(h, '');
await h.go('settings');
await page.evaluate(() => { const i = document.querySelector('#view-settings input[data-k="navStyle"]'), sec = i.closest('.sec'); document.querySelector(`#view-settings [data-settab="${sec.dataset.stab}"]`).click(); });
await page.waitForTimeout(400);
await page.locator('#view-settings .navsty-opt:has(input[value="tile"])').click();
await page.waitForTimeout(300);
console.log('preview navsty =', await page.evaluate(() => document.documentElement.dataset.navsty), 'savebar:', await page.evaluate(() => !document.querySelector('#savebar').hidden));
await h.snap('a11-adm-navsty', { targets: ['#view-settings .navsty-opt:has(input[value="tile"])'], area: 'targets', incl: ['#view-settings .navsty-h', '#view-settings .navsty-set', '#view-settings .navsty-note'], pad: 12 });
await h.close();
