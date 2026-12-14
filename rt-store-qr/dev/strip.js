/*
 * ตัดคอมเมนต์แบบหยาบที่สุด (ไม่สนว่าอยู่ในสตริงหรือไม่) เลียนแบบสิ่งที่ Apps Script อาจทำกับสคริปต์ในหน้าเว็บ
 * โค้ดหน้าเว็บต้องรอดการตัดแบบนี้: ห้ามมี สองทับ / ทับดอกจัน ในสตริง เทมเพลต หรือ regex
 */
'use strict';
function naiveStrip(js) {
  return js.replace(/\/\*[\s\S]*?\*\//g, '').split('\n').map(function (l) { var i = l.indexOf('//'); return i >= 0 ? l.slice(0, i) : l; }).join('\n');
}
function stripHtmlScripts(html) {
  return html.replace(/(<script>)([\s\S]*?)(<\/script>)/g, function (_, a, body, c) { return a + naiveStrip(body) + c; });
}
module.exports = { naiveStrip: naiveStrip, stripHtmlScripts: stripHtmlScripts };
