/*
 * สร้างหน้าเดโมที่รันในเบราว์เซอร์ได้เลย (ไม่ต้องมี Google) จาก Index.html / Labels.html จริง
 * ใช้: node dev/build-demo.js <โฟลเดอร์ผลลัพธ์>
 * ได้ไฟล์ app.html, labels.html, code.js, gas-mock.js, demo-data.js
 */
'use strict';
const fs = require('fs');
const path = require('path');

const out = process.argv[2];
if (!out) { console.error('usage: node dev/build-demo.js <out-dir>'); process.exit(1); }
fs.mkdirSync(out, { recursive: true });

const src = path.join(__dirname, '../apps-script');
fs.copyFileSync(path.join(src, 'Code.gs'), path.join(out, 'code.js'));
fs.copyFileSync(path.join(__dirname, 'gas-mock.js'), path.join(out, 'gas-mock.js'));
fs.copyFileSync(path.join(__dirname, 'demo-data.js'), path.join(out, 'demo-data.js'));

const boot = `
<script src="gas-mock.js"></script>
<script src="code.js"></script>
<script src="demo-data.js"></script>
<script>
  GasMock.webUrl.url = 'app.html';
  var DEMO_KEY = 'rtstore-demo-v1';
  if (/[?&]reset=1/.test(location.search)) {
    try { sessionStorage.removeItem(DEMO_KEY); Object.keys(localStorage).forEach(function (k) { if (k.indexOf('rtstore.') === 0) localStorage.removeItem(k); }); } catch (e) {}
  }
  if (!GasMock.restore(DEMO_KEY)) GasMock.seed(Object.assign({ settings: [
    ['ชื่อคลัง', 'RT-STORE (ตัวอย่าง)'], ['PIN ผู้ดูแลคลัง', '1234'], ['อีเมลแจ้งเตือนของใกล้หมด', ''],
    ['ยกเลิกใบเบิกได้ภายใน (นาที)', 15], ['ลิงก์หน้าเว็บ (เว้นว่างได้)', '']
  ] }, DEMO_DATA), window);
  GasMock.installClient(window, { delay: 300, persistKey: DEMO_KEY });
  window.RT_DEMO_HINT = 'บัญชีทดลอง: admin / 1234 (ผู้ดูแลระบบ LPCH) · somchai / 1234 (RTT ยังไม่เป็นแอดมิน)';
</script>`;

for (const [from, to] of [['Index.html', 'app.html'], ['Labels.html', 'labels.html']]) {
  // ใช้หน้าเว็บที่ผ่านการตัดคอมเมนต์แบบหยาบ (เหมือน Apps Script) ทดสอบว่าโค้ดยังทำงาน
  let html = require('./strip.js').stripHtmlScripts(fs.readFileSync(path.join(src, from), 'utf8'));
  html = html.replace('<base target="_top">', '').replace('</head>', boot + '\n</head>');
  fs.writeFileSync(path.join(out, to), html);
}
console.log('demo written to ' + out);
