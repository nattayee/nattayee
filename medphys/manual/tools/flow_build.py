"""ภาพรวมทางเดินผู้ป่วย (หน้าแรกคู่มือ): สร้าง SVG จากรายการกล่อง + เส้นเชื่อม แล้วเขียนลง guides.json → flow.svg
ใช้: python3 -I flow_build.py <guides.json>
กติกาการวาด: สัดส่วนพอดี A4 แนวตั้ง 1 หน้า · ทุกแถวอยู่บนตาราง 4 คอลัมน์เดียวกัน · เส้นเริ่มห่างกล่องต้นทาง 3px · ปลายหัวลูกศรห่างกล่องปลายทางราว 4px
  มุมเลี้ยวโค้งรัศมีไม่เกิน 8px (ช่วงท้ายของเส้นต้องยาวกว่ารัศมี ไม่งั้นหัวลูกศรกลับด้าน) · ป้ายเงื่อนไขไม่ทับเส้นและไม่แตะกล่อง
  เส้นเขียว = Re-CT กลับไปวางแผนใหม่ / วันฉายถัดไป · เส้นประสีส้ม = Hold แล้วกลับมาพบแพทย์ · ชื่อแถบเมนูเขียนเป็น {nav:view}
22 ธ.ค.: เหลือ 2 ส่วน (วางแผนก่อนฉาย · ระหว่างฉาย) · นัดพบแพทย์ / ใส่แร่ เชื่อมอยู่ในระหว่างฉาย · Re-CT เข้าที่ ยืนยัน CT Order"""
import json, sys
from html import escape as E

G_PATH = sys.argv[1]
W, TOP, PX, PW = 794, 64, 28, 738                    # กว้าง · ขอบบนของภาพ · พื้นหลังส่วน (ซ้าย / กว้าง)
X0, BW, GAP, BH, VG = 50, 146, 32, 53, 34
CX = [X0 + i * (BW + GAP) for i in range(4)]
RE, LL, RL, BAR, P = CX[3] + BW, 37, 757, 38, BH + VG   # ขอบขวากล่อง · เส้นวนซ้าย / ขวา · สูงแถบยาว · ระยะแถว
bg, lines, out, texts = [], [], [], []


def node(x, y, w, h):
    return dict(x=x, y=y, r=x + w, b=y + h, cx=x + w / 2, cy=y + h / 2)


def box(gid, c, y, title, sub):
    x = CX[c]
    out.append(f'<a href="#{gid}"><rect class="st" x="{x}" y="{y}" width="{BW}" height="{BH}" rx="9"/><text x="{x + 10}" y="{y + 22}">{E(title)}</text>'
               f'<text class="sub" x="{x + 10}" y="{y + 40}">{E(sub)}</text></a>')
    return node(x, y, BW, BH)


def bar(gid, x, y, w, title, sub):
    out.append(f'<a href="#{gid}"><rect class="st hl" x="{x}" y="{y}" width="{w}" height="{BAR}" rx="9"/><text x="{x + 12}" y="{y + 24}">{E(title)}'
               f'<tspan class="sub" dx="10">{E(sub)}</tspan></text></a>')
    return node(x, y, w, BAR)


def path(d, cls='', head=True):
    lines.append(f'<path class="ln{" " + cls if cls else ""}" d="{d}"' + (f' marker-end="url(#ah{cls[:1]})"' if head else '') + '/>')


def right(a, b, dy=0): path(f'M{a["r"] + 3} {a["cy"] + dy}H{b["x"] - 11}')
def left(a, b, dy=0): path(f'M{a["x"] - 3} {a["cy"] + dy}H{b["r"] + 11}')
def down(a, b, x=None): path(f'M{x or a["cx"]} {a["b"] + 3}V{b["y"] - 11}')
def up(a, b): path(f'M{a["cx"]} {a["y"] - 3}V{b["b"] + 11}')


def arc(pts, cls=''):          # เส้นหักมุมโค้ง
    d = f'M{pts[0][0]} {pts[0][1]}'
    sg = lambda a, b: (a > b) - (a < b)
    for p, q, n in zip(pts, pts[1:], pts[2:]):
        r = min(8, abs(n[0] - q[0]) + abs(n[1] - q[1]) - 1, abs(p[0] - q[0]) + abs(p[1] - q[1]) - 1)
        d += f'L{q[0] - sg(q[0], p[0]) * r} {q[1] - sg(q[1], p[1]) * r}Q{q[0]} {q[1]} {q[0] + sg(n[0], q[0]) * r} {q[1] + sg(n[1], q[1]) * r}'
    path(d + f'L{pts[-1][0]} {pts[-1][1]}', cls)


def lbl(x, y, t, anchor='start', cls=''):
    texts.append(f'<text class="lbl{" " + cls if cls else ""}" x="{x}" y="{y}" text-anchor="{anchor}">{E(t)}</text>')


def on_right(a, t): lbl(a['r'] + GAP / 2 - 2, a['cy'] - 9, t, 'middle')          # ป้ายเหนือลูกศรแนวนอน
def on_down(a, t, x=None): lbl((x or a['cx']) + 9, a['b'] + VG / 2 + 3, t)        # ป้ายข้างลูกศรแนวตั้ง


def section(y, h, t, s):
    bg.append(f'<rect class="band" x="{PX}" y="{y}" width="{PW}" height="{h}" rx="14"/><text class="sec" x="{X0}" y="{y + 20}">{E(t)}<tspan class="sub" dx="7">{E(s)}</tspan></text>')


mid = lambda i: CX[i] + BW + GAP / 2

# ---------- 1) วางแผนก่อนฉาย: ผู้ป่วยใหม่ · Re-CT เข้าทางเดียวกันที่ ยืนยัน CT Order ----------
y = 72
r = [y + 66 + i * P for i in range(3)]
h = 66 + 3 * BH + 2 * VG + 12
section(y, h, '1 · วางแผนก่อนฉาย', 'ผู้ป่วยใหม่ และ Re-CT ใช้ทางเดียวกัน')
a = [box('g-reg', 0, r[0], 'ลงทะเบียน', 'ห้องบัตร'), box('g-dq', 1, r[0], 'แจกงานแพทย์', 'Call center'),
     box('g-doc-consult', 2, r[0], 'ลงนัด CT+RT', 'แพทย์ · Consult · CT Order'), box('g-nurse-ct', 3, r[0], 'ยืนยัน CT Order', 'พยาบาล · แถบ Nurse')]
b = [box('g-ctsim', 3, r[1], 'ลงข้อมูล CT-SIM', 'RTT ห้อง CT · หลังยืนยัน'), box('g-contour', 2, r[1], 'Contour เสร็จ', 'แพทย์ · ลงนาม Rx'),
     box('g-mp-intake', 1, r[1], 'แจกเคส', 'MP · Re-CT = MP คนเดิม'), box('g-mp-steps', 0, r[1], 'วางแผน → Finish', 'MP · ปุ่มบนการ์ด')]
c = [box('g-mp-steps', 0, r[2], 'Evaluation', 'แพทย์ · Approved แผน'), box('g-mp-steps', 1, r[2], 'Plan complete', 'MP · Recheck แล้ว'),
     box('g-nurse-today', 2, r[2], 'Start RT วันแรก', 'พยาบาล · นัดวันนี้')]
for i in range(3):
    right(a[i], a[i + 1])
    left(b[i], b[i + 1])
down(a[3], b[0])
down(b[3], c[0])
right(c[0], c[1])
right(c[1], c[2])
for i, (t, k) in enumerate([('ขั้นถัดไป', ''), ('Re-CT / วันฉายถัดไป', 'loop'), ('Hold แล้วกลับมาพบแพทย์', 'back')]):      # คำอธิบายเส้น
    bg.append(f'<path class="lg{" " + k if k else ""}" d="M{CX[3] + 2} {r[2] + 7 + 18 * i}h20" marker-end="url(#ah{k[:1]})"/><text class="sub" x="{CX[3] + 35}" y="{r[2] + 11 + 18 * i}">{t}</text>')

# ---------- 2) ระหว่างฉาย ----------
y += h + 12
top = bar('g-fx', X0, y + 31, RE - X0, 'บันทึกสถานะ fraction', 'RTT · แถบ {nav:course} · ทุกวันที่ผู้ป่วยมาฉาย แล้วเลือกทาง')
r = [top['b'] + VG + i * P for i in range(4)]
ym = r[3] + BH + VG
r += [ym + BAR + VG, ym + BAR + VG + P]
section(y, r[5] + BH + 12 - y, '2 · ระหว่างฉาย', 'พบแพทย์ · นัดพบแพทย์ · Hold · ใส่แร่ เชื่อมกันจนกลับมาฉายต่อ')
down(c[2], top)
lbl(c[2]['cx'] + 9, y + 20, 'Re-CT = เริ่มฉายแผนใหม่')
rect = box('c-rect', 0, r[0], 'CT Order (Re-CT#)', 'แพทย์ · กล่อง รอ CT Order')
see = box('c-see', 1, r[0], 'นัดวันนี้', 'พยาบาล · ส่งพบแพทย์')
book = box('g-nurse-book', 2, r[0], 'นัดพบแพทย์', 'พยาบาล · นัดล่วงหน้า')
norm = box('g-fx', 3, r[0], 'ฉายต่อตามปกติ', 'Complete Fraction')
for t, l in ((rect, 'Re-CT'), (see, 'พบแพทย์'), (norm, 'ไม่พบแพทย์')):
    down(top, t, t['cx'])
    on_down(top, l, t['cx'])
hd = box('g-bq-book', 0, r[1], 'ลงนัดใส่แร่ HDR', 'แพทย์ / ทีมใส่แร่')
doc = box('g-doc-ontx', 1, r[1], 'สั่ง Continue / Hold', 'แพทย์ · ห้องตรวจ')
no = box('c-noshow', 2, r[1], 'ไม่มา แจ้งแพทย์แล้ว', 'พยาบาล · นัดวันนี้')
fu = box('g-nurse-today', 3, r[1], 'ผู้ป่วยไม่มาตามนัด', 'พยาบาล · ติดตามผู้ป่วย')
hd2 = box('g-bq-book', 0, r[2], 'ตารางวันฉายขึ้น HDR', 'วันนั้นเลื่อน EBRT')
back = box('g-nurse-hold', 2, r[2], 'ส่งพบแพทย์ / ยกเลิก', 'Nurse → Hold RT')
ok = box('c-noshow', 3, r[2], 'ห้องฉายบันทึกต่อได้', 'ช่องวันนี้ปลดล็อก')
conf = box('g-nurse-confirm', 1, r[3], 'ยืนยันคำสั่งแพทย์', 'พยาบาล · รับคำสั่งแพทย์')
hold = box('c-hold', 2, r[3], 'Hold RT', 'พักฉาย · พยาบาลติดตาม')
go = bar('c-see', CX[1], ym, RE - CX[1], 'ฉายต่อ', 'ช่องวันนี้ขึ้น ฉายได้ · วันถัดไปกลับไปบันทึกสถานะ fraction')
left(book, see, -9)
down(see, doc)
on_down(see, 'มาแล้ว')
arc([(see['r'] + 3, see['cy'] + 12), (mid(1) - 5, see['cy'] + 12), (mid(1) - 5, no['cy'] - 10), (no['x'] - 11, no['cy'] - 10)])
lbl(mid(1) + 8, see['b'] + VG / 2 + 3, 'ไม่มา')
right(no, fu)
down(fu, ok)
down(ok, go, ok['cx'])
down(doc, conf)
down(conf, go, conf['cx'])
on_down(conf, 'Continue')
right(conf, hold)
on_right(conf, 'Hold')
up(hold, back)
arc([(back['x'] - 3, back['cy']), (mid(1) + 6, back['cy']), (mid(1) + 6, doc['cy'] + 12), (doc['r'] + 11, doc['cy'] + 12)], 'back')
lbl(back['x'] + 2, back['y'] - 11, 'พร้อมกลับมาฉาย → พบแพทย์อีกครั้ง', cls='back')
left(doc, hd)
lbl(hd['r'] + GAP / 2 + 2, doc['cy'] - 9, 'HDR', 'middle')
down(hd, hd2)
# ใส่แร่
day = box('g-bq-day', 0, r[4], 'วันใส่แร่', 'Nurse ตรวจสอบ · มาแล้ว')
mv = box('g-bq-move', 1, r[4], 'เลื่อนนัด / ยกเลิก', 'เลือกวันใหม่ · Nurse แจ้ง')
br = box('g-bq-day', 2, r[4], 'ใส่แร่ · ลงชื่อผู้ทำ', 'RTT · US · RC')
ap = box('g-bq-day', 3, r[4], 'Approved แผน HDR', 'แพทย์ · Evaluation')
od = box('g-bq-day', 0, r[5], 'HDR Order', 'RO · Nurse · RTT · MP')
ct = box('g-bq-day', 1, r[5], 'CT / Re-CT', 'RTT · แจ้ง RO, MP อัตโนมัติ')
co = box('g-contour', 2, r[5], 'Contour HDR เสร็จ', 'แพทย์ · Contouring')
pl = box('g-bq-day', 3, r[5], 'วางแผน HDR', 'MP · กด + MP')
down(hd2, day)
on_down(hd2, 'ถึงวันนัดใส่แร่')
right(day, mv, -8)
left(mv, day, 10)
lbl(day['r'] + GAP / 2 - 1, day['cy'] - 17, 'เลื่อน', 'middle')
down(day, od)
on_down(day, 'มาแล้ว')
right(od, ct)
right(ct, co)
right(co, pl)
up(pl, ap)
left(ap, br)
up(br, go)
# วนกลับ: วันฉายถัดไป (ขวา) · Re-CT ขึ้นไปยืนยัน CT Order (ซ้าย)
arc([(go['r'] + 3, go['cy']), (RL, go['cy']), (RL, top['cy']), (top['r'] + 11, top['cy'])], 'loop')
path(f'M{norm["r"] + 3} {norm["cy"]}H{RL}', 'loop join', head=False)
arc([(rect['x'] - 3, rect['cy']), (LL, rect['cy']), (LL, a[0]['y'] - 32), (a[3]['cx'], a[0]['y'] - 32), (a[3]['cx'], a[3]['y'] - 11)], 'loop')

H = r[5] + BH + 12 - TOP + 8
marker = ('<marker id="ah%s" markerUnits="userSpaceOnUse" markerWidth="9" markerHeight="9" viewBox="0 0 9 9" refX="1" refY="4.5" orient="auto">'
          '<path class="ah%s" d="M1 1.4L7.6 4.5L1 7.6z"/></marker>')
svg = (f'<svg viewBox="{PX - 8} {TOP} {PW + 16} {H}" role="img" aria-label="ภาพรวมทางเดินผู้ป่วยใน RT Hub กดกล่องเพื่อเปิดคู่มือของขั้นนั้น"><defs>'
       + marker % ('', '') + marker % ('b', ' back') + marker % ('l', ' loop') + '</defs>' + ''.join(bg + lines + out + texts) + '</svg>')

d = json.load(open(G_PATH, encoding='utf-8'))
d['flow']['svg'] = svg
d['flow']['desc'] = 'กดกล่องเพื่อเปิดคู่มือของขั้นนั้น · เส้นเขียว = Re-CT กลับไปวางแผนใหม่ และวันฉายถัดไป · เส้นประสีส้ม = Hold แล้วกลับมาพบแพทย์'
json.dump(d, open(G_PATH, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print('flow svg', PW + 16, 'x', H, len(svg), 'chars ·', len(out), 'boxes ·', len(lines), 'arrows ·', len(texts), 'labels')
