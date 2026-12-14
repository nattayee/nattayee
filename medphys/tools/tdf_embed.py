#!/usr/bin/env python3
"""ฝังหน้าเว็บ TDF Dose Calculator ลงในแถบ TDF Dose Calculator ของ index.html (แถบย่อยของ Planning)

ใช้หน้าเว็บ TDF ต้นฉบับ (tdf-calculator/index.html + tdf.js จาก branch ของเว็บ TDF) แล้วแปลงให้อยู่ในหน้านี้ได้:
  - หน้าตาเดิมทั้งหมดอยู่ใน Shadow DOM (สไตล์ของสองหน้าไม่ปนกัน) · :root → :host · ธีมกลางวัน/กลางคืนตามหน้านี้
  - รายงาน A4 (สร้าง PDF / พิมพ์) อยู่นอก Shadow DOM เพราะ html2canvas อ่านได้เฉพาะ document หลัก
  - สคริปต์เดิมห่อเป็น window.tdfxMount(root, wrap, env) · ที่บันทึก (backend) และผู้ใช้มาจากหน้านี้
  - รายชื่อแพทย์ในโค้ดเดิมถูกแทนด้วยรายชื่อแพทย์ใน ตั้งค่า ของระบบนี้ (ไม่เก็บชื่อจริงในโค้ด)
แล้วแทนที่ส่วนระหว่าง <!-- TDF-EMBED:BEGIN x --> … <!-- TDF-EMBED:END x --> ใน index.html (x = css, tpl, js)

ใช้: python3 medphys/tools/tdf_embed.py [ref ของเว็บ TDF (ค่าเริ่มต้น origin/claude/practical-cerf-k0tdhp)]
"""
import io
import os
import re
import subprocess
import sys

REF = sys.argv[1] if len(sys.argv) > 1 else 'origin/claude/practical-cerf-k0tdhp'
HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.environ.get('TDF_REPO') or os.path.dirname(os.path.dirname(HERE))
PAGE = os.environ.get('TDF_PAGE') or os.path.join(REPO, 'medphys', 'index.html')   # TDF_PAGE = ไฟล์อื่น (ทดสอบก่อนใส่ repo)


def git_show(path):
    return subprocess.check_output(['git', '-C', REPO, 'show', REF + ':' + path]).decode('utf-8')


def one(src, old, new, what):
    if src.count(old) != 1:
        sys.exit('TDF ต้นฉบับเปลี่ยนไป: หา "%s" ไม่พบ (หรือพบหลายที่) · %s' % (old[:70], what))
    return src.replace(old, new)


html = git_show('tdf-calculator/index.html')
lib = git_show('tdf-calculator/tdf.js')
commit = subprocess.check_output(['git', '-C', REPO, 'rev-parse', '--short', REF]).decode().strip()

# ---------- ส่วนของหน้าเดิม ----------
css = html[html.index('<style>') + 7:html.index('</style>')]
body = html[html.index('<body>') + 6:html.index('<script src="tdf.js"></script>')]
js_start = html.index('<script>', html.index('<script src="tdf.js"></script>'))
app = html[js_start + 8:html.rindex('</script>')]

# ---------- CSS ----------
css = re.sub(r'/\*.*?\*/', '', css, flags=re.S)


def blocks(text):
    """บล็อกระดับบนสุดของ CSS (กฎ หรือ @media) ตามลำดับ"""
    out, depth, start = [], 0, 0
    for i, ch in enumerate(text):
        if ch == '{':
            depth += 1
        elif ch == '}':
            depth -= 1
            if depth == 0:
                out.append(text[start:i + 1].strip())
                start = i + 1
    return [b for b in out if b]


shadow, report = [':host { display: block; }'], []
font_vars = ''
for b in blocks(css):
    sel = b[:b.index('{')].strip()
    if sel == ':root':
        font_vars = ' '.join(re.findall(r'--font-(?:body|mono):[^;]+;', b))
        shadow.append(':host' + b[len(sel):])
    elif sel.startswith('@media (prefers-color-scheme: dark)'):
        shadow.append(one(b, ':root:not([data-theme="light"])', ':host(:not([data-theme="light"]))', 'dark mode'))
    elif sel == ':root[data-theme="dark"]':
        shadow.append(':host([data-theme="dark"])' + b[len(sel):])
    elif sel == 'html, body':
        continue
    elif sel == 'body':
        shadow.append('.tdfx-body' + b[len(sel):])
    elif sel.startswith('@media print'):
        continue   # พิมพ์: ใช้กฎของหน้านี้ (ด้านล่าง) แทน
    elif all(s.strip().startswith('.report') for s in sel.split(',')):
        report.append(re.sub(r'\.report\b', '.tdfx-report', b))
    else:
        if '.report' in sel or re.search(r'(^|[\s,])(html|body)\b', sel):
            sys.exit('กฎ CSS ที่ยังไม่รู้วิธีแปลง: ' + sel)
        shadow.append(b)
shadow.append('.tdfx-body { border-radius: 12px; padding-top: 2px; }')
# 18 พ.ย.: ไม่มีช่องคำนำหน้าชื่อ (ซ่อนไว้ · บันทึกเป็น "-" = อื่น ๆ / ไม่มี ของเว็บ TDF) · แถบผู้ป่วยเหลือ 4 ช่อง
shadow.append('.case-fields { grid-template-columns: minmax(0, 1fr) minmax(0, 1.4fr) minmax(0, 1.4fr) minmax(0, 1.6fr); }')
shadow.append('@media (max-width: 900px) { .case-fields { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); } }')
report.insert(0, '.tdfx-report { %s }' % font_vars)
# 2026-12-14.14: แถว "รวม" ของตารางในรายงาน (tr.total) · กฎ .total{display:flex…} ของหน้านี้ทำให้ช่องหลุดจากคอลัมน์ → คืนเป็นแถวตาราง
# + ตัวหนา / ไม่มีเส้นใต้ เหมือนหน้าเว็บ TDF (tr.total td)
report.append('.tdfx-report tr.total { display: table-row; min-height: 0; font: inherit; white-space: normal; }')
report.append('.tdfx-report tr.total td { font-weight: 600; border-bottom: 0; }')
report.append('@media print { html.tdfx-printing body { background: #FFFFFF !important; margin: 0 !important; padding: 0 !important; }'
              ' html.tdfx-printing body > :not(.tdfx-report) { display: none !important; }'
              ' html.tdfx-printing .tdfx-report { position: static; left: auto; }'
              ' html.tdfx-printing .tdfx-report .rp-block { break-inside: avoid; } }')
squash = lambda t: re.sub(r'\s*\n\s*', ' ', t).strip()
shadow_css = '\n'.join(squash(b) for b in shadow)
report_css = '\n'.join(squash(b) for b in report)

# ---------- HTML ----------
body = one(body, '<div class="report" id="report" aria-hidden="true"></div>', '', 'report div')
body = one(body, '<div class="field"><label for="pt-prefix">', '<div class="field" hidden><label for="pt-prefix">', 'prefix field')
# 2026-12-12.9: dose ในแถบนี้เป็น cGy เหมือนทั้งระบบ (ช่องกรอก + ผลลัพธ์ + รายงาน) · ค่าที่คำนวณและบันทึก (state) ยังเป็น Gy เหมือนเว็บ TDF เดิม
CGY_BODY = [
    ('<input id="fr-d" type="number" min="0.1" step="0.1" value="2"><span>Gy</span>', '<input id="fr-d" type="number" min="1" step="1" value="200"><span>cGy</span>'),
    ('<input id="gap-d" type="number" min="0.1" step="0.1" value="2"><span>Gy</span>', '<input id="gap-d" type="number" min="1" step="1" value="200"><span>cGy</span>'),
    ('<input id="br-D" type="number" min="0.1" step="any" value="145"><span>Gy</span>', '<input id="br-D" type="number" min="1" step="any" value="14500"><span>cGy</span>'),
    ('<b>d</b> dose ต่อ fraction (Gy)</li>', '<b>d</b> dose ต่อ fraction (Gy = cGy ÷ 100 · ช่องกรอกและผลลัพธ์ในแถบนี้เป็น cGy)</li>'),
]
for old, new in CGY_BODY:
    body = one(body, old, new, 'cGy (HTML)')
body = '<div class="tdfx-body">' + body.strip() + '\n</div>'

# ---------- สคริปต์ ----------
app = app.strip()
app = one(app, '(function () {\n  "use strict";', 'window.tdfxMount = function (root, wrap, env) {\n  "use strict";', 'IIFE head')
if not app.endswith('})();'):
    sys.exit('TDF ต้นฉบับเปลี่ยนไป: ท้ายสคริปต์ไม่ใช่ })();')
app = app[:-len('})();')] + '  return api;\n};'
app = one(app, 'const $ = (id) => document.getElementById(id);', 'const $ = (id) => root.getElementById(id) || document.getElementById(id);', '$')
app, n = re.subn(r'  const PHYSICIANS = \[[^\]]*\];', '  const PHYSICIANS = (env.doctors || []).slice();   // รายชื่อแพทย์จาก ตั้งค่า ของระบบนี้', app)
if n != 1:
    sys.exit('TDF ต้นฉบับเปลี่ยนไป: หา PHYSICIANS ไม่พบ')
app = app.replace('document.querySelectorAll(', 'root.querySelectorAll(').replace('document.querySelector(', 'root.querySelector(')
app = one(app, 'document.activeElement', 'root.activeElement', 'activeElement')
app = one(app, 'document.body.classList.toggle("view-only", ro);', 'wrap.classList.toggle("view-only", ro);', 'view-only')
app = one(app, '["pt-prefix", "คำนำหน้าชื่อ"], ', '', 'prefix required')
app = one(app, '    Object.entries(PT_FIELDS).forEach(([k, id]) => { p[k] = $(id).value.trim(); });\n    return p;',
          '    Object.entries(PT_FIELDS).forEach(([k, id]) => { p[k] = $(id).value.trim(); });\n    if (!p.prefix) p.prefix = "-";   // ไม่มีช่องคำนำหน้า: "-" = อื่น ๆ / ไม่มี (รายการที่เปิดจากเว็บ TDF ใช้คำนำหน้าเดิม)\n    return p;', 'getPatient')
app = one(app, 'const r = $("report");', 'const r = $("tdfx-report");', 'report element')
app = one(app, 'doc.getElementById("report")', 'doc.getElementById("tdfx-report")', 'report clone')
app = one(app, 'setTimeout(() => window.print(), 300);', 'setTimeout(() => env.print(), 300);', 'print')
app = one(app, 'const hash = (location.hash || "").slice(1);', 'const hash = "";', 'hash')
app = one(app, '''  window.addEventListener("hashchange", () => {
    const h = location.hash.slice(1);
    if (tabs.some(([k]) => k === h)) selectTab(h);
  });
''', '', 'hashchange')
app = one(app, '  window.TDFApp = {\n', '''  // ผู้ใช้แก้ HN / ชื่อ / สกุลเอง = ผู้ป่วยคนใหม่ · ล้างคำนำหน้า (ที่ซ่อนอยู่) ของรายการที่เปิดไว้
  ["pt-hn", "pt-first", "pt-last"].forEach((id) => $(id).addEventListener("input", (e) => { if (e.isTrusted) $("pt-prefix").value = ""; }));
  const api = {
    canEdit: () => canEdit(),
    // ผู้ป่วยจากระบบนี้: กรอกแถบผู้ป่วยให้ (ผู้ใช้แก้ต่อได้)
    prefill(p) {
      if (!p || !p.hn || !canEdit()) return false;
      setPatient({ hn: p.hn, prefix: "", first: p.first, last: p.last }, p.doctor || "");
      clearPatientErrors();
      $("pt-hn").dispatchEvent(new Event("input"));
      return true;
    },
    // รายชื่อแพทย์ของ ตั้งค่า (โหลดหลังหน้า TDF ได้) · ค่าที่เลือกไว้ยังอยู่
    setDoctors(list) {
      const sel = $("pt-doctor"), cur = sel.value;
      PHYSICIANS.length = 0;
      (list || []).forEach((n) => PHYSICIANS.push(n));
      sel.innerHTML = `<option value="">— เลือกแพทย์ —</option>` + PHYSICIANS.map((n) => `<option>${esc(n)}</option>`).join("");
      if (cur && ![...sel.options].some((o) => o.value === cur)) sel.add(new Option(cur, cur));
      sel.value = cur;
    },
''', 'TDFApp')
# 2026-12-12.9: dose เป็น cGy · ช่องกรอก dose (fr-d, gap-d, br-D, Gy/fx ของแผน/course) กรอก cGy → เก็บ Gy (ปัดเป็นเลขฐานสิบ 12 หลัก
# ค่าเท่ากับที่เว็บเดิมพิมพ์เป็น Gy · ลายเซ็นของรายการเดิมจึงตรงกัน) · ผลลัพธ์ / ข้อความที่บันทึก (summary, inputs, results, table) = cGy
# · α/β ยังเป็น Gy (หน่วยที่ใช้กันทั่วไป) · สูตร TDF ใช้ d เป็น Gy (ค่าคงที่ 1.19)
def many(src, old, new, n, what):
    if src.count(old) != n:
        sys.exit('TDF ต้นฉบับเปลี่ยนไป: "%s" พบ %d ที่ (ต้อง %d) · %s' % (old[:70], src.count(old), n, what))
    return src.replace(old, new)


CGY_APP = [
    ('const num = (id) => parseFloat($(id).value);',
     '// RT Hub: ช่องกรอก dose และผลลัพธ์ = cGy · ค่าที่คำนวณและบันทึก (state) = Gy เหมือนเว็บ TDF เดิม (ลายเซ็นรายการเดิมไม่เปลี่ยน)\n'
     '  const fromC = (v) => { const x = parseFloat(v) / 100; return Number.isFinite(x) ? +x.toPrecision(12) : x; };\n'
     '  const cG = (v) => (v == null || v === "" || !Number.isFinite(+v) ? (v == null ? "" : v) : +(+v * 100).toFixed(6));\n'
     '  const CGY_IN = ["fr-d", "gap-d", "br-D"];\n'
     '  const num = (id) => (CGY_IN.includes(id) ? fromC($(id).value) : parseFloat($(id).value));', 1),
    ('maximumFractionDigits: dp }) : "—");\n',
     'maximumFractionDigits: dp }) : "—");\n  const fmtC = (vGy, dp = 0) => fmt(vGy * 100, dp);   // dose (Gy) → ตัวเลข cGy\n', 1),
    # Fractionated
    ('["Total dose", fmt(D, 1), "Gy"],', '["Total dose", fmtC(D), "cGy"],', 1),
    ('["เทียบเท่า 2 Gy × 5/wk", fmt(eq.dose, 1), `Gy (${fmt(eq.fractions, 1)} fx)`]', '["เทียบเท่า 200 cGy × 5/wk", fmtC(eq.dose), `cGy (${fmt(eq.fractions, 1)} fx)`]', 1),
    ('summary: `${fmt(d, 2)} Gy × ${N} fx · ${f}/สัปดาห์ · ${fmt(D, 1)} Gy`,', 'summary: `${fmtC(d)} cGy × ${N} fx · ${f}/สัปดาห์ · ${fmtC(D)} cGy`,', 1),
    ('["Dose / fraction", `${fmt(d, 2)} Gy`]', '["Dose / fraction", `${fmtC(d)} cGy`]', 1),
    ('`${fmt(lq1.bed, 1)} Gy`, `${fmt(lq1.eqd2, 1)} Gy`]', '`${fmtC(lq1.bed)} cGy`, `${fmtC(lq1.eqd2)} cGy`]', 1),
    ('`${fmt(lq2.bed, 1)} Gy`, `${fmt(lq2.eqd2, 1)} Gy`]', '`${fmtC(lq2.bed)} cGy`, `${fmtC(lq2.eqd2)} cGy`]', 1),
    ('<tr><th>α/β</th><th>BED (Gy)</th><th>EQD2 (Gy)</th></tr>', '<tr><th>α/β</th><th>BED (cGy)</th><th>EQD2 (cGy)</th></tr>', 1),
    ('<td>${fmt(lq1.bed, 1)}</td><td>${fmt(lq1.eqd2, 1)}</td>', '<td>${fmtC(lq1.bed)}</td><td>${fmtC(lq1.eqd2)}</td>', 1),
    ('<td>${fmt(lq2.bed, 1)}</td><td>${fmt(lq2.eqd2, 1)}</td>', '<td>${fmtC(lq2.bed)}</td><td>${fmtC(lq2.eqd2)}</td>', 1),
    ('"TDF = 1.19 · N · d^1.538 · X^−0.169"', '"TDF = 1.19 · N · d^1.538 · X^−0.169  (d เป็น Gy = cGy ÷ 100)"', 2),
    ('$("fr-d").value = s.d;', '$("fr-d").value = cG(s.d);', 1),
    # Treatment gap
    ('<label for="pl-d">Gy/fx</label><input id="pl-d" data-pk="d" type="number" min="0.1" step="0.1" value="${esc(p.d)}">',
     '<label for="pl-d">cGy/fx</label><input id="pl-d" data-pk="d" type="number" min="1" step="1" value="${esc(cG(p.d))}">', 1),
    ('<label for="c${i}-d">Gy/fx</label><input id="c${i}-d" data-k="d" type="number" min="0.1" step="0.1" value="${c.d}">',
     '<label for="c${i}-d">cGy/fx</label><input id="c${i}-d" data-k="d" type="number" min="1" step="1" value="${cG(c.d)}">', 1),
    ('plan[t.dataset.pk] = t.dataset.pk === "d" ? parseFloat(t.value) : Math.round(parseFloat(t.value));',
     'plan[t.dataset.pk] = t.dataset.pk === "d" ? fromC(t.value) : Math.round(parseFloat(t.value));', 1),
    ('courses[i][t.dataset.k] = t.dataset.k === "N" ? Math.round(parseFloat(t.value)) : parseFloat(t.value);',
     'courses[i][t.dataset.k] = t.dataset.k === "N" ? Math.round(parseFloat(t.value)) : t.dataset.k === "d" ? fromC(t.value) : parseFloat(t.value);', 1),
    ('const lostDoseText = `${fmt(lostDose, 2)} Gy (≈', 'const lostDoseText = `${fmtC(lostDose)} cGy (≈', 1),
    ('fx × ${fmt(dA > 0 ? dA : lastC.d, 2)} Gy', 'fx × ${fmtC(dA > 0 ? dA : lastC.d)} cGy', 2),
    ('`เพิ่ม ${nAdd} fx × ${fmt(dA, 2)} Gy (${fA}/สัปดาห์) = ${fmt(nAdd * dA, 1)} Gy`', '`เพิ่ม ${nAdd} fx × ${fmtC(dA)} cGy (${fA}/สัปดาห์) = ${fmtC(nAdd * dA)} cGy`', 1),
    ('["Total dose", fmt(finalDose, 1), "Gy"],', '["Total dose", fmtC(finalDose), "cGy"],', 1),
    ('<td>${fmt(r.d, 2)} × ${r.N}</td><td>${cumFx[r.index - 1]}</td><td>${fmt(r.dose, 1)}</td>', '<td>${fmtC(r.d)} × ${r.N}</td><td>${cumFx[r.index - 1]}</td><td>${fmtC(r.dose)}</td>', 1),
    ('return l ? fmt(l.dose, 2) : "—";', 'return l ? fmtC(l.dose) : "—";', 1),
    ('["Total dose", fmt(finalDose, 1), `Gy (${totalFx} fx)`],', '["Total dose", fmtC(finalDose), `cGy (${totalFx} fx)`],', 1),
    ('["เทียบเท่า 2 Gy × 5/wk", fmt(TDF.equivalentSchedule(fin.total, 2, 5).dose, 1), "Gy"],', '["เทียบเท่า 200 cGy × 5/wk", fmtC(TDF.equivalentSchedule(fin.total, 2, 5).dose), "cGy"],', 1),
    ('res.rows.map((r) => `${fmt(r.d, 2)}×${r.N}`)', 'res.rows.map((r) => `${fmtC(r.d)}×${r.N}`)', 1),
    ('`${fmt(plan.d, 2)} Gy × ${plan.N} fx,', '`${fmtC(plan.d)} cGy × ${plan.N} fx,', 1),
    ('`${fmt(r.d, 2)} Gy × ${r.N} fx, ${courses', '`${fmtC(r.d)} cGy × ${r.N} fx, ${courses', 1),
    ('head: [unit, "Gy × fx", "fx สะสม", "Dose (Gy)", "วัน", "TDF", "พัก R", "Decay factor", "Dose หาย (Gy)", "TDF สะสม"]',
     'head: [unit, "cGy × fx", "fx สะสม", "Dose (cGy)", "วัน", "TDF", "พัก R", "Decay factor", "Dose หาย (cGy)", "TDF สะสม"]', 1),
    ('rows: fin.rows.map((r) => [rowLabel(r), `${fmt(r.d, 2)} × ${r.N}`, String(cumFx[r.index - 1]), fmt(r.dose, 1),',
     'rows: fin.rows.map((r) => [rowLabel(r), `${fmtC(r.d)} × ${r.N}`, String(cumFx[r.index - 1]), fmtC(r.dose),', 1),
    ('foot: ["รวม", "", `${totalFx} fx`, fmt(finalDose, 1), "", fmt(fin.rows.reduce((a, r) => a + r.tdf, 0), 1), "", "", fmt(lostDose, 2), fmt(fin.total, 1)] },',
     'foot: ["รวม", "", `${totalFx} fx`, fmtC(finalDose), "", fmt(fin.rows.reduce((a, r) => a + r.tdf, 0), 1), "", "", fmtC(lostDose), fmt(fin.total, 1)] },', 1),
    ('[["Physical dose ที่หายไปจากการพัก", fmt(lostDose, 2), "Gy", "hero",', '[["Physical dose ที่หายไปจากการพัก", fmtC(lostDose), "cGy", "hero",', 1),
    ('<tr><th>${unit}</th><th>Gy × fx</th><th>fx สะสม</th><th>Dose (Gy)</th><th>วัน</th><th>TDF</th><th>พัก R (วัน)</th><th>Decay factor</th><th>Dose หาย (Gy)</th>',
     '<tr><th>${unit}</th><th>cGy × fx</th><th>fx สะสม</th><th>Dose (cGy)</th><th>วัน</th><th>TDF</th><th>พัก R (วัน)</th><th>Decay factor</th><th>Dose หาย (cGy)</th>', 1),
    ('<td>${totalFx} fx</td><td>${fmt(finalDose, 1)}</td>', '<td>${totalFx} fx</td><td>${fmtC(finalDose)}</td>', 1),
    ('<td class="decay">${fmt(lostDose, 2)}</td>', '<td class="decay">${fmtC(lostDose)}</td>', 1),
    ('$("gap-d").value = s.dL;', '$("gap-d").value = cG(s.dL);', 1),
    # Brachytherapy
    ('["Total dose", fmt(res.dose, 1), "Gy"],', '["Total dose", fmtC(res.dose), "cGy"],', 1),
    ('["เทียบเท่า 2 Gy × 5/wk", fmt(eq.dose, 1), "Gy"],', '["เทียบเท่า 200 cGy × 5/wk", fmtC(eq.dose), "cGy"],', 1),
    ('· ${fmt(res.dose, 1)} Gy`,', '· ${fmtC(res.dose)} cGy`,', 1),
    ('["Total dose (กำหนด)", `${fmt(num("br-D"), 1)} Gy`]', '["Total dose (กำหนด)", `${fmtC(num("br-D"))} cGy`]', 1),
    ('$("br-D").value = presets[iso][1];', '$("br-D").value = cG(presets[iso][1]);', 1),
    ('$("br-D").value = +res.dose.toFixed(2);', '$("br-D").value = cG(+res.dose.toFixed(2));', 1),
    ('$("br-D").value = s.D;', '$("br-D").value = cG(s.D);', 1),
    # ตาราง TDF ต่อ fraction (แถบสูตร & ตาราง)
    ('<tr><th>d (Gy)</th>', '<tr><th>d (cGy)</th>', 1),
    ('<tr><td>${d.toFixed(2)}</td>', '<tr><td>${(d * 100).toFixed(0)}</td>', 2),
    # รายงาน PDF: ตัวเลขหัวรายงานอ่านจากผลที่บันทึก · รายการใหม่ = cGy · รายการเดิม = Gy (แสดงหน่วยตามที่บันทึก)
    (r'const m = /^([\d.,]+)\s*Gy\s*(.*)$/.exec(text.trim());', r'const m = /^([\d.,]+)\s*(c?Gy)\s*(.*)$/.exec(text.trim());', 1),
    ('return m ? { n: m[1], rest: m[2].replace(', 'return m ? { n: m[1], u: m[2], rest: m[3].replace(', 1),
    ('<div class="n">${esc(v.n)}<small>Gy</small></div>', '<div class="n">${esc(v.n)}<small>${esc(v.u)}</small></div>', 1),
]
for old, new, n in CGY_APP:
    app = many(app, old, new, n, 'cGy (สคริปต์)')

# 2026-12-13.2: ฉบับร่าง (ยังไม่มีที่บันทึกกลาง) เก็บที่ env.drafts ที่หน้านี้ส่งมา (ระบบจริง = หน่วยความจำของหน้า ไม่เก็บชื่อ/HN ผู้ป่วยไว้ในเครื่อง)
# · ไม่ส่ง env.drafts = localStorage เหมือนเว็บ TDF เดิม
app = one(app, '  const localKey = () =>', '  const draftStore = () => env.drafts || localStorage;   // RT Hub: ที่เก็บฉบับร่างจากหน้านี้\n  const localKey = () =>', 'ฉบับร่าง')
app = many(app, 'localStorage.getItem(localKey())', 'draftStore().getItem(localKey())', 1, 'ฉบับร่าง')
app = many(app, 'localStorage.setItem(localKey(), ', 'draftStore().setItem(localKey(), ', 2, 'ฉบับร่าง')
# 2026-12-14.2: recheck รายการที่บันทึกไว้โดยผู้ที่เข้าสู่ระบบมาทีหลัง · รายการที่เปิดจาก "รายการคำนวณ" (ยังไม่แก้ค่า) = รายการนั้น
# แม้ลายเซ็นที่เก็บไว้ทำจากเครื่องอื่นหรือหน้าเว็บรุ่นเก่า · ส่งเลขที่ (rec.savedId) ให้ Code.gs หารายการเมื่อหาด้วยลายเซ็นไม่พบ (API 207)
app = one(app, '''  /** The saved record ("รอ recheck") of the calculation on screen, if there is one. */
  function pendingOnScreen() {
    const snap = snapshot();
    if (!snap) return null;
    const sig = sigOf(snap);
    return records.find((r) => r.status === "pending" && sigOf(r) === sig) || null;
  }
  const doneOnScreen = (rec) => records.find((r) => sigOf(r) === rec.sig && r.status === "approved");''',
          '''  // RT Hub: the record last opened from the list, with the screen's identity right after opening it. While the values are
  // unchanged the screen is that record, even when its stored identity was made on another computer or an older page.
  let opened = null;
  const openedAs = (sig, status) => (opened && opened.sig === sig && records.find((r) => r.id === opened.id && r.status === status)) || null;
  /** The saved record ("รอ recheck") of the calculation on screen, if there is one. */
  function pendingOnScreen() {
    const snap = snapshot();
    if (!snap) return null;
    const sig = sigOf(snap);
    return records.find((r) => r.status === "pending" && sigOf(r) === sig) || openedAs(sig, "pending");
  }
  const doneOnScreen = (rec) => records.find((r) => sigOf(r) === rec.sig && r.status === "approved") || openedAs(rec.sig, "approved");''',
          'recheck: รายการที่เปิดจากรายการคำนวณ')
app = one(app, '''    const btn = $("saveBtn");
    btn.disabled = true;
    backend.save(rec)''', '''    const pend = pendingOnScreen();
    if (pend) rec.savedId = pend.id;   // RT Hub: บันทึกซ้ำ = รายการเดิม (หาด้วยเลขที่เมื่อลายเซ็นไม่ตรง)
    const btn = $("saveBtn");
    btn.disabled = true;
    backend.save(rec)''', 'recheck: บันทึกซ้ำส่งเลขที่')
app = one(app, '''    const rec = recordFromScreen();
    if (!rec) return;
    $("rcSubmit").disabled = true;''', '''    const rec = recordFromScreen();
    if (!rec) return;
    if (calc && calc.saved) rec.savedId = calc.saved.id;   // RT Hub: ผู้คำนวณ = ผู้บันทึกรายการนี้ (ผู้ recheck เข้าสู่ระบบเองได้)
    $("rcSubmit").disabled = true;''', 'recheck: ส่งเลขที่')
app = one(app, '''    openHistory(false);
    restore(r);
''', '''    openHistory(false);
    restore(r);
    const openSnap = snapshot();
    opened = openSnap ? { id: r.id, sig: sigOf(openSnap) } : null;
''', 'recheck: จำรายการที่เปิด')
# 2026-12-14.14: รายงาน PDF และรายการคำนวณแสดง dose เป็น cGy ทุกรายการ · รายการที่บันทึกก่อน 2026-12-12.9 เก็บข้อความเป็น Gy
# → รายการที่เปิดอยู่บนหน้าจอ (ค่าที่ใช้คำนวณและ TDF เท่ากัน) ใช้ผลบนหน้าจอ (cGy ตรงทุกหลัก) · ไม่เช่นนั้นแปลงข้อความที่บันทึก Gy → cGy (× 100)
# · α/β ยังเป็น Gy · ใช้ function (hoisted) เพราะรายการคำนวณวาดก่อนถึงบรรทัดนี้ได้
CGY_OLD_JS = '''  // RT Hub (2026-12-14.14): dose ในรายงานและรายการคำนวณเป็น cGy ทุกรายการ · รายการที่บันทึกก่อน 2026-12-12.9 เก็บข้อความเป็น Gy
  /** True when a saved record's report text is in Gy (saved before dose went to cGy). */
  function isGyRec(rec) {
    const has = (t) => /\\d\\s*Gy\\b/.test(String(t));
    return ((rec.snap && rec.snap.results) || []).some(([, v]) => has(v)) || has(rec.summary || "");
  }
  /** "2.24" (Gy) → "224" (cGy) */
  function gyToC(n) { return fmt(parseFloat(String(n).replace(/,/g, "")) * 100, 0); }
  function gyText(t) { return typeof t === "string" ? t.replace(/(\\d[\\d,]*(?:\\.\\d+)?)\\s*Gy\\b/g, (m, n) => `${gyToC(n)} cGy`) : t; }
  /** A record's summary with doses in cGy (a gap's "1.80×23 + 1.80×2" is Gy/fx × fx). */
  function sumC(rec) {
    const t = String(rec.summary || "");
    if (!isGyRec(rec)) return t;
    return gyText(rec.type === "gap" ? t.replace(/(\\d+(?:\\.\\d+)?)×(\\d+)/g, (m, d, n) => `${gyToC(d)}×${n}`) : t);
  }
  /** The saved report text of a Gy record in cGy (× 100 of the saved numbers). */
  function snapC(rec) {
    const s = rec.snap, t = s.table;
    const pairs = (rows) => rows && rows.map(([k, v, ...x]) => [gyText(k), gyText(v), ...x]);
    const gyCol = t ? t.head.map((h) => /\\bGy\\b/.test(h)) : [];
    const cell = (c, i) => (gyCol[i] ? String(c).replace(/^\\d[\\d,]*(?:\\.\\d+)?/, gyToC) : c);
    const eq = "TDF = 1.19 · N · d^1.538 · X^−0.169";
    return { ...s, inputs: pairs(s.inputs), results: pairs(s.results), comp: pairs(s.comp), notes: (s.notes || []).map(gyText),
      lq: s.lq && s.lq.map(([ab, ...v]) => [ab, ...v.map(gyText)]),   // α/β stays in Gy
      table: t && { ...t, head: t.head.map((h) => h.replace(/\\bGy\\b/g, "cGy")), rows: t.rows.map((r) => r.map(cell)), foot: t.foot && t.foot.map(cell) },
      formulas: (s.formulas || []).map((f) => (f === eq ? `${f}  (d เป็น Gy = cGy ÷ 100)` : f)) };
  }
  /**
   * What the report shows for a record: { s: report text, summary }. A Gy record that is open on screen (same inputs, same TDF)
   * is shown from the screen (exact cGy); otherwise its saved text is converted to cGy.
   */
  function repOf(rec) {
    if (!isGyRec(rec)) return { s: rec.snap, summary: rec.summary || "" };
    const live = snapshot();
    if (live && live.type === rec.type && canon(live.state) === canon(rec.state) && Math.abs(live.tdf - rec.tdf) < 0.05)
      return { s: snapPart(live), summary: live.summary };
    return { s: snapC(rec), summary: sumC(rec) };
  }
'''
CGY_OLD = [
    ('  const rows2 = (pairs) =>', CGY_OLD_JS + '  const rows2 = (pairs) =>'),
    ('    const results = (rec.snap && rec.snap.results) || [];', '    const view = repOf(rec), results = (view.s && view.s.results) || [];'),
    ('cells.join("")}<div class="s">${esc(rec.summary || "")}</div></div>`;', 'cells.join("")}<div class="s">${esc(view.summary)}</div></div>`;'),
    ('    const p = rec.patient, s = rec.snap, rv = rec.review;', '    const p = rec.patient, s = repOf(rec).s, rv = rec.review;'),
    ('<div class="hist-sum">${esc(r.summary)}</div>', '<div class="hist-sum">${esc(sumC(r))}</div>'),
    ('r.patient.hn, patientName(r.patient), r.doctor, r.summary,', 'r.patient.hn, patientName(r.patient), r.doctor, r.summary, sumC(r),'),
]
for old, new in CGY_OLD:
    app = one(app, old, new, 'cGy รายการเดิม')
for bad in ('document.getElementById(', 'location.', 'window.TDFApp', 'document.body'):
    rest = app.replace('root.getElementById(id) || document.getElementById(id)', '')
    if bad in rest:
        sys.exit('ยังมี %s ในสคริปต์ที่ฝัง' % bad)

js = ('/* TDF Dose Calculator (ฝังจากเว็บ TDF รุ่น %s · สร้างด้วย medphys/tools/tdf_embed.py ห้ามแก้ตรงนี้) */\n' % commit
      + lib.strip() + '\n' + app + '\n')

# ---------- ใส่ใน index.html ----------
page = io.open(PAGE, encoding='utf-8').read()


def put(page, key, text):
    a, b = '<!-- TDF-EMBED:BEGIN %s -->' % key, '<!-- TDF-EMBED:END %s -->' % key
    i, j = page.find(a), page.find(b)
    if i < 0 or j < i:
        sys.exit('index.html ไม่มีตำแหน่ง ' + a)
    return page[:i + len(a)] + '\n' + text + '\n' + page[j:]


page = put(page, 'css', '<style id="tdfx-report-css">\n' + report_css + '\n</style>')
page = put(page, 'tpl', '<template id="tdfx-tpl"><style>\n' + shadow_css + '\n</style>\n' + body + '\n</template>')
page = put(page, 'js', '<script>\n' + js + '</script>')
io.open(PAGE, 'w', encoding='utf-8').write(page)
print('TDF %s → index.html · css %d · template %d · script %d ตัวอักษร' % (commit, len(report_css), len(shadow_css) + len(body), len(js)))
