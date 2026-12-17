// Shared helpers for capturing RT Hub screenshots (demo mode) with the click targets' positions.
import fs from 'fs';
import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright');

// หน้า RT Hub ที่จะถ่าย: ตัวแปร RTHUB_PAGE หรือ medphys/index.html ของ repo นี้ · ภาพดิบ: MANUAL_RAW หรือ tools/capture/raw
const here = p => decodeURIComponent(new URL(p, import.meta.url).pathname);
// แถบเมนูตามที่แอดมินตั้ง (ชื่อ · ลำดับ · กลุ่ม): tools/nav.json (หรือ MANUAL_NAV) — ไม่มีไฟล์ = ใช้เมนูเริ่มต้นของโหมดตัวอย่าง
const NAV = (() => { try { return JSON.parse(fs.readFileSync(process.env.MANUAL_NAV || here('../nav.json'), 'utf8')); } catch (e) { return null; } })();
async function applyNav(page) {
  if (!NAV || !NAV.length) return;
  const KEY = 'medphys-dispatch:v1';
  await page.evaluate(() => (document.querySelector('.nav [data-view="settings"]') || document.querySelector('[data-view="settings"]')).click());
  await page.waitForTimeout(400);
  await page.evaluate(() => document.querySelector('#reset-demo').click());   // หน้าเว็บบันทึกข้อมูลตัวอย่างลง localStorage
  // รอให้หน้าเว็บโหลดข้อมูลตัวอย่างเสร็จ (ข้อความ "โหลดข้อมูลตัวอย่างใหม่แล้ว") ก่อนแก้ชื่อแถบ · ไม่งั้นหน้าเว็บอาจบันทึกทับ / ลบทิ้งหลังจากนั้น
  await page.waitForFunction(() => /โหลดข้อมูลตัวอย่างใหม่แล้ว/.test((document.querySelector('#toast') || {}).textContent || ''), null, { timeout: 10000 }).catch(() => {});
  await page.waitForFunction(k => !!localStorage.getItem(k), KEY, { timeout: 8000 });
  // เครื่องช้า: หน้าเว็บอาจบันทึกข้อมูลตัวอย่างทับชื่อแถบที่เพิ่งใส่ → ตรวจหลังโหลดใหม่ ไม่ติดก็ใส่ซ้ำ (สูงสุด 6 รอบ)
  const want = NAV.filter(x => x.label).map(x => x.view + '=' + x.label).join(',');
  for (let i = 0; i < 6; i++) {
    await page.waitForTimeout(300 + 500 * i);
    const put = await page.evaluate(([k, nav]) => { const db = JSON.parse(localStorage.getItem(k) || 'null'); if (!db) return false; db.config = Object.assign({}, db.config, { nav: nav.map(x => Object.assign({ on: true, guest: true }, x)) });
    // แพทย์ในภาพคู่มือ: SC / TA / PM / TC เท่านั้น (ข้อมูลตัวอย่างของหน้าเว็บมีแพทย์ VS ด้วย): ตัดคิว VS · วันลาของ VS เป็นของ TC
    { const had = (db.config && db.config.doctors) || [];   // ไม่ใส่สี = หน้าเว็บใช้สีประจำตัวแพทย์ของมันเอง
      db.config.doctors = ['SC', 'TA', 'PM', 'TC'].map(code => Object.assign({ code, name: '' }, had.find(d => d.code === code) || {}));
      db.dq = (db.dq || []).filter(r => r.doc !== 'VS'); db.dqLeave = (db.dqLeave || []).map(r => (r.doc === 'VS' ? Object.assign({}, r, { doc: 'TC' }) : r)); }
      localStorage.setItem(k, JSON.stringify(db)); return true; }, [KEY, NAV]);
    if (!put) {   // ข้อมูลตัวอย่างหายไป (หน้าเว็บยังโหลดไม่เสร็จ): โหลดข้อมูลตัวอย่างใหม่อีกครั้ง
      await page.evaluate(() => (document.querySelector('.nav [data-view="settings"]') || document.querySelector('[data-view="settings"]')).click());
      await page.waitForTimeout(400);
      await page.evaluate(() => document.querySelector('#reset-demo').click());
      // รอให้หน้าเว็บโหลดข้อมูลตัวอย่างเสร็จ (ข้อความ "โหลดข้อมูลตัวอย่างใหม่แล้ว") ก่อนแก้ชื่อแถบ · ไม่งั้นหน้าเว็บอาจบันทึกทับ / ลบทิ้งหลังจากนั้น
      await page.waitForFunction(() => /โหลดข้อมูลตัวอย่างใหม่แล้ว/.test((document.querySelector('#toast') || {}).textContent || ''), null, { timeout: 10000 }).catch(() => {});
      await page.waitForFunction(k => !!localStorage.getItem(k), KEY, { timeout: 8000 });
      continue;
    }
    await page.reload();
    await page.waitForFunction(() => window.MEDPHYS_STARTED === true);
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(700 + 600 * i);   // เครื่องช้า: รอหน้าเว็บบันทึกข้อมูลตัวอย่างเสร็จก่อนตรวจ
    const got = await page.evaluate(k => ((JSON.parse(localStorage.getItem(k) || '{}').config || {}).nav || []).filter(x => x.label).map(x => x.view + '=' + x.label).join(','), KEY);
    if (got === want) return;
    console.log('  (ชื่อแถบยังไม่ติด ใส่ซ้ำ)');
  }
  throw new Error('applyNav: ใส่ชื่อแถบตามที่แอดมินตั้งไม่สำเร็จ');
}
/** ข้อความที่มีรหัส VS ที่อยู่ในกรอบภาพ (พิกัดจอ) · '' = ไม่มี */
export const VS_IN = c => { const re = /(^|[^A-Za-z])VS([^A-Za-z]|$)/, w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); let n;
  while ((n = w.nextNode())) { if (!re.test(n.nodeValue)) continue; const r = document.createRange(); r.selectNodeContents(n);
    for (const b of r.getClientRects()) if (b.width && b.right > c.x && b.left < c.x + c.width && b.bottom > c.y && b.top < c.y + c.height) return n.nodeValue.trim().slice(0, 60); }
  return ''; };
export const APP = 'file://' + (process.env.RTHUB_PAGE || here('../../../index.html'));
export const OUT = process.env.MANUAL_RAW || here('./raw');
export const DSF = 1.5;
fs.mkdirSync(OUT, { recursive: true });

const RECORDS = OUT + '/shots.json';
export function loadRecords() { try { return JSON.parse(fs.readFileSync(RECORDS, 'utf8')); } catch (e) { return {}; } }

/** A fresh demo: new browser context (empty storage → sample data), clock fixed at `when`, PIN 1234 for the admin. */
export async function open(when, opts = {}) {
  const browser = await chromium.launch({ proxy: { server: process.env.HTTPS_PROXY }, args: ['--lang=th'], env: { ...process.env, LANG: 'th_TH.UTF-8', LANGUAGE: 'th' } });   // date fields as วว/ดด/ปปปป
  // opts.touch: จอสัมผัสไม่มีเมาส์ (iPad / แท็บเล็ต) = หน้าเว็บใช้แบบแอปแม้จอกว้างเกิน 1024 px
  const ctx = await browser.newContext({ viewport: { width: opts.width || 1440, height: opts.height || 940 }, deviceScaleFactor: DSF,
    locale: 'th-TH', timezoneId: 'Asia/Bangkok', ignoreHTTPSErrors: true, colorScheme: 'light', ...(opts.touch ? { hasTouch: true, isMobile: true } : {}) });
  await ctx.route(/^https?:\/\/(?!fonts\.(googleapis|gstatic)\.com)/, r => r.abort());
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push(e.message));
  await page.clock.setFixedTime(new Date(when));
  if (!opts.ntf) await page.addInitScript(() => { document.addEventListener('DOMContentLoaded', () => { const s = document.createElement('style'); s.textContent = '#ntf-dock{display:none!important}'; document.head.appendChild(s); }); });   // MN2: แถบประกาศลอยเหนือแถบไอคอนทับเนื้อหาส่วนล่าง · ภาพที่ไม่เกี่ยวกับประกาศไม่ต้องมี
  await page.addInitScript(() => {
    if (!localStorage.getItem('medphys-dispatch:pin:admin')) localStorage.setItem('medphys-dispatch:pin:admin', '1c6d3vt');
    localStorage.setItem('medphys-pref:theme', '"light"');
    // ตัววิ่งประกาศหยุดนิ่ง (ข้อความเริ่มที่ขอบซ้าย) ให้ภาพทุกภาพเหมือนกัน
    document.addEventListener('DOMContentLoaded', () => { const s = document.createElement('style'); s.textContent = '.ntf-run{animation:none!important;padding-left:0!important}'; document.head.appendChild(s); });
  });
  await page.goto(APP);
  await page.waitForFunction(() => window.MEDPHYS_STARTED === true);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(700);
  await applyNav(page);
  const records = loadRecords();
  const h = {
    page, browser, errs,
    async day(when) {   // move the clock to another day; storage stays
      // เครื่องช้า: ข้อมูลที่สคริปต์เพิ่งเขียนลง localStorage อาจไม่ทันถูกเก็บก่อนโหลดหน้าใหม่ (หน้าเว็บกลับไปใช้ข้อมูลตัวอย่างตั้งต้น · ภาพผิดแบบไม่มี error)
      // → ใส่ตัวบอก (เขียนเป็นอันสุดท้าย) แล้วตรวจหลังโหลด · หายไป = เขียนข้อมูลทั้งหมดคืนแล้วโหลดใหม่ (สูงสุด 4 รอบ)
      const mark = 'medphys-cap:mark', keep = await page.evaluate(m => { localStorage.setItem(m, String(Math.random()));
        return Object.fromEntries(Object.keys(localStorage).map(k => [k, localStorage.getItem(k)])); }, mark);
      await page.clock.setFixedTime(new Date(when));
      for (let i = 0; i < 4; i++) {
        await page.reload();
        await page.waitForFunction(() => window.MEDPHYS_STARTED === true);
        await page.waitForTimeout(700);
        if (await page.evaluate(([m, v]) => localStorage.getItem(m) === v, [mark, keep[mark]])) return;
        console.log('  (ข้อมูลตัวอย่างหายหลังโหลดหน้าใหม่ · เขียนคืนแล้วโหลดอีกครั้ง)');
        await page.evaluate(([keep, m]) => { for (const [k, v] of Object.entries(keep)) if (k !== m) localStorage.setItem(k, v); localStorage.setItem(m, keep[m]); }, [keep, mark]);
        await page.waitForTimeout(300 + 400 * i);
      }
      throw new Error('day: ข้อมูลตัวอย่างหายหลังโหลดหน้าใหม่ 4 รอบ');
    },
    async go(view) {
      await page.evaluate(v => { const b = document.querySelector(`.nav [data-view="${v}"], [data-view="${v}"]`); b.click(); }, view);
      await page.waitForTimeout(450);
      await page.evaluate(() => window.scrollTo(0, 0));
    },
    async pick(box, v) {
      const l = page.locator(`${box} label:has(input[value="${v}"])`).first();
      if (!(await l.locator('input').isChecked())) await l.click();
      await page.waitForTimeout(120);
    },
    async toast() { try { return (await page.textContent('#toast')).replace(/\s+/g, ' ').trim(); } catch (e) { return ''; } },
    async isOpen(id) { return page.evaluate(id => !!document.getElementById(id) && document.getElementById(id).open, id); },
    /**
     * Screenshot + where to click.
     * targets: selectors or locators, in click order (first match each)
     * area: 'viewport' | selector of the region to keep (dialog, card …) | {x,y,w,h} in CSS px
     * pad: margin around the area (CSS px) · top/bottom limits for a viewport crop
     */
    async snap(id, { targets = [], area = 'viewport', pad = 14, scrollTo = null, crop = null, note = '', keepToast = false, keepFocus = false, incl = [], keepScroll = false } = {}) {
      // a picture shows the screen at rest: no caret / text selection, and no leftover message unless it is the point
      if (!keepFocus) await page.evaluate(() => { const a = document.activeElement; if (a && a.blur && a !== document.body) a.blur(); const s = getSelection(); if (s) s.removeAllRanges(); });
      if (!keepToast) await page.evaluate(() => { const t = document.getElementById('toast'); if (t) { try { t.hidePopover(); } catch (e) {} t.classList && t.classList.remove('show'); } });
      if (scrollTo) { await page.locator(scrollTo).first().scrollIntoViewIfNeeded(); await page.waitForTimeout(250); }
      // a target may be { t: selector|locator, side: 'top'|'left'|'right'|'bottom'|… } to choose where its number goes
      const sides = targets.map(t => (t && t.t ? t.side || null : null));
      targets = targets.map(t => (t && t.t ? t.t : t));
      await page.waitForTimeout(150);
      const vp = page.viewportSize();
      let a;
      if (area === 'targets') {   // the region around the targets (scrolled into view), at least minW wide
        const first = typeof targets[0] === 'string' ? page.locator(targets[0]).first() : targets[0];
        // keepScroll: เลื่อนจอไว้เองแล้ว (เช่น แถวท้ายรายการยาว + แถบย่อยที่ค้างบนจอ) · เลื่อนหาเป้าหมายแรกซ้ำ = Playwright เลื่อนแถบที่ค้างไปกลางจอ แถวท้ายตกขอบล่าง
        if (!keepScroll) await first.scrollIntoViewIfNeeded().catch(() => {});
        await page.waitForTimeout(200);
        const bs = [];
        for (const t of targets) { const b = await (typeof t === 'string' ? page.locator(t).first() : t).boundingBox(); if (b) bs.push(b); }
        for (const t of incl) { const b = await (typeof t === 'string' ? page.locator(t).first() : t).boundingBox(); if (b) bs.push(b); }   // shown, not marked
        let x0 = Math.min(...bs.map(b => b.x)) - pad, y0 = Math.min(...bs.map(b => b.y)) - pad;
        let x1 = Math.max(...bs.map(b => b.x + b.width)) + pad, y1 = Math.max(...bs.map(b => b.y + b.height)) + pad;
        const minW = 760, minH = 260;
        if (x1 - x0 < minW) { const c = (x0 + x1) / 2; x0 = c - minW / 2; x1 = c + minW / 2; }
        if (y1 - y0 < minH) { const c = (y0 + y1) / 2; y0 = c - minH / 2; y1 = c + minH / 2; }
        // ขอบบนตัดผ่านแถบที่ค้างบนจอ (sticky / fixed เช่น แถวโลโก้ตอนเลื่อนจอลง) = เลื่อนขอบบนลงมาใต้เนื้อหาของแถบนั้น (เหลือพื้นว่างท้ายแถบ) ภาพไม่มีแถบหัวครึ่งแถว · ไม่เลยเป้าหมาย
        const topT = Math.min(...bs.map(b => b.y));
        const under = await page.evaluate(({ x, y, xl, xr, lim }) => {
          let best = null;
          const seen = new Set();
          for (const el of document.elementsFromPoint(x, y)) {
            for (let e = el; e && e !== document.body && e !== document.documentElement; e = e.parentElement) {
              if (seen.has(e)) continue;
              seen.add(e);
              const p = getComputedStyle(e).position;
              if (p !== 'sticky' && p !== 'fixed') continue;
              const r = e.getBoundingClientRect();
              if (!(r.top < y && r.bottom > y && r.bottom <= lim)) continue;
              let cb = -Infinity;   // ขอบล่างของเนื้อหาในแถบที่จะติดมาในภาพ (ตั้งแต่เส้นตัดลงไป)
              for (const d of e.querySelectorAll('*')) {
                const b = d.getBoundingClientRect();
                if (!b.width || !b.height || b.bottom <= y || b.top >= r.bottom || b.right <= xl || b.left >= xr) continue;
                const cs = getComputedStyle(d);
                if (cs.visibility === 'hidden' || cs.display === 'none' || +cs.opacity === 0) continue;
                cb = Math.max(cb, Math.min(b.bottom, r.bottom));
              }
              if (cb > y) best = Math.max(best == null ? -Infinity : best, cb);
            }
          }
          return best;
        }, { x: Math.max(1, Math.min(vp.width - 1, (x0 + x1) / 2)), y: Math.max(1, y0 + 1), xl: x0, xr: x1, lim: topT + 0.5 });
        if (under != null && under > y0) { y0 = under; if (y1 - y0 < minH) y1 = y0 + minH; }
        if (x0 < 0) { x1 -= x0; x0 = 0; }
        a = { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
      }
      else if (area === 'viewport') a = { x: 0, y: 0, width: vp.width, height: vp.height };
      else if (typeof area === 'object') a = { x: area.x, y: area.y, width: area.w, height: area.h };
      else {
        const loc = page.locator(area).first();
        await loc.scrollIntoViewIfNeeded().catch(() => {});
        a = await loc.boundingBox();
        if (!a) throw new Error(id + ': area not visible ' + area);
        a = { x: a.x - pad, y: a.y - pad, width: a.width + pad * 2, height: a.height + pad * 2 };
      }
      if (crop) a = { x: a.x + (crop.left || 0), y: a.y + (crop.top || 0), width: crop.w || a.width - (crop.left || 0), height: crop.h || a.height - (crop.top || 0) };
      // keep inside the viewport
      const x0 = Math.max(0, a.x), y0 = Math.max(0, a.y);
      const x1 = Math.min(vp.width, a.x + a.width), y1 = Math.min(vp.height, a.y + a.height);
      const clip = { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
      // กรอบที่กำหนดเอง ({x,y,w,h}) แต่เป้าหมายเลยขอบล่าง / ขวา (เช่น แถบเมนูยาวขึ้นจนแถวผู้ใช้ตกบรรทัด เนื้อหาเลื่อนลง) = ขยายกรอบให้เห็นเป้าหมาย ไม่เกินจอ
      if (area && typeof area === 'object' && !crop) {
        for (const t of targets) {
          const b = await (typeof t === 'string' ? page.locator(t).first() : t).boundingBox();
          if (!b) continue;
          const nx1 = Math.min(vp.width, Math.max(clip.x + clip.width, b.x + b.width + pad)), ny1 = Math.min(vp.height, Math.max(clip.y + clip.height, b.y + b.height + pad));
          if (nx1 > clip.x + clip.width + 0.5 || ny1 > clip.y + clip.height + 0.5) {
            console.log(`  (${id}: ขยายภาพให้เห็นเป้าหมาย ${Math.round(clip.width)}x${Math.round(clip.height)} -> ${Math.round(nx1 - clip.x)}x${Math.round(ny1 - clip.y)})`);
            clip.width = nx1 - clip.x; clip.height = ny1 - clip.y;
          }
        }
      }
      const marks = [];
      for (const t of targets) {
        const loc = typeof t === 'string' ? page.locator(t).first() : t;
        const b = await loc.boundingBox();
        if (!b) throw new Error(id + ': target not visible ' + (typeof t === 'string' ? t : '(locator)'));
        if (b.x < clip.x - 2 || b.y < clip.y - 2 || b.x + b.width > clip.x + clip.width + 2 || b.y + b.height > clip.y + clip.height + 2) {
          throw new Error(id + ': target outside the picture ' + (typeof t === 'string' ? t : '(locator)') + ' ' + JSON.stringify(b) + ' clip ' + JSON.stringify(clip));
        }
        const m = { x: Math.round((b.x - clip.x) * DSF), y: Math.round((b.y - clip.y) * DSF), w: Math.round(b.width * DSF), h: Math.round(b.height * DSF) };
        if (sides[marks.length]) m.side = sides[marks.length];
        marks.push(m);
      }
      // ภาพคู่มือใช้แพทย์ SC / TA / PM / TC เท่านั้น: เตือนถ้าในภาพมีรหัส VS
      const vs = await page.evaluate(VS_IN, clip);
      if (vs) console.log(`  !! ${id}: ภาพมีรหัสแพทย์ VS ("${vs}")`);
      await page.screenshot({ path: `${OUT}/${id}.png`, clip });
      records[id] = { img: `shots/${id}.webp`, w: Math.round(clip.width * DSF), h: Math.round(clip.height * DSF), marks, note };
      fs.writeFileSync(RECORDS, JSON.stringify(records, null, 1));
      console.log('  shot', id, records[id].w + 'x' + records[id].h, marks.length + ' marks');
    },
    async close() { if (errs.length) console.log('PAGE ERRORS', errs); await browser.close(); },
  };
  return h;
}

/** A row (li / tr) that shows this HN. */
export const rowOf = (page, scope, hn) => page.locator(`${scope}`, { has: page.locator(`.hn:text-is("${hn}")`) }).first();
