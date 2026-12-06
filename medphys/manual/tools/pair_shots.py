"""วางภาพหน้าจอโทรศัพท์ / iPad (ภาพเต็มจอจาก capW.mjs) คู่กันในภาพเดียว มุมมน มีขอบ และย้ายกรอบเป้าหมายตามตำแหน่งใหม่
ภาพโทรศัพท์ภาพเดียวในหน้าคู่มือ (กว้างเต็มคอลัมน์) สูงเกินไป → วาง 2 จอคู่กัน · ภาพเดียวก็ใช้ได้ (เช่น iPad แนวนอน)
ใช้: python3 -I pair_shots.py <โฟลเดอร์ภาพดิบ (png + shots.json)> <โฟลเดอร์ผลลัพธ์> <ชื่อภาพ>=<id1>+<id2>[+...] ...
ผลลัพธ์: <โฟลเดอร์ผลลัพธ์>/<ชื่อภาพ>.png และ shots.json (img = shots/<ชื่อภาพ>.webp · กรอบเรียงตามภาพซ้ายไปขวา)"""
import json, os, sys
from PIL import Image, ImageDraw

raw, out = sys.argv[1], sys.argv[2]
rec = json.load(open(os.path.join(raw, 'shots.json'), encoding='utf-8'))
try:
    res = json.load(open(os.path.join(out, 'shots.json'), encoding='utf-8'))
except FileNotFoundError:
    res = {}
PAD, GAP, R, BG, EDGE = 36, 48, 34, (233, 237, 242), (190, 199, 210)
for spec in sys.argv[3:]:
    oid, ids = spec.split('=', 1)
    ids = ids.split('+')
    ims = [Image.open(os.path.join(raw, i + '.png')).convert('RGB') for i in ids]
    H = max(im.height for im in ims)
    W = sum(im.width for im in ims) + GAP * (len(ims) - 1) + PAD * 2
    can = Image.new('RGB', (W, H + PAD * 2), BG)
    d = ImageDraw.Draw(can)
    marks, x = [], PAD
    for i, im in zip(ids, ims):
        y = PAD + (H - im.height) // 2
        d.rounded_rectangle((x - 3, y - 3, x + im.width + 2, y + im.height + 2), radius=R + 3, fill=EDGE)   # ขอบเครื่อง
        mask = Image.new('L', im.size, 0)
        ImageDraw.Draw(mask).rounded_rectangle((0, 0, im.width - 1, im.height - 1), radius=R, fill=255)
        can.paste(im, (x, y), mask)
        for m in rec[i]['marks']:
            marks.append(dict(m, x=m['x'] + x, y=m['y'] + y))
        x += im.width + GAP
    can.save(os.path.join(out, oid + '.png'))
    res[oid] = {'img': 'shots/%s.webp' % oid, 'w': can.width, 'h': can.height, 'marks': marks, 'note': ' + '.join(ids)}
    print(oid, can.size, len(marks), 'marks')
json.dump(res, open(os.path.join(out, 'shots.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
