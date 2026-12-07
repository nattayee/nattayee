"""เรียงภาพแถบ (ภาพดิบจาก capture) จากบนลงล่างเป็นภาพเดียว มีขอบ พื้นเทาอ่อน · กรอบตัวเลขของแต่ละภาพย้ายตามตำแหน่งใหม่
ใช้: python3 -I stack_shots.py <โฟลเดอร์ภาพดิบ (png + shots.json)> <โฟลเดอร์ผลลัพธ์> <ชื่อภาพ>=<id1>+<id2>[+...] [ข้ามกรอบ=<id,...>]
ผลลัพธ์: <โฟลเดอร์ผลลัพธ์>/<ชื่อภาพ>.png และ shots.json (img = shots/<ชื่อภาพ>.webp · กรอบเรียงตามลำดับภาพ · ภาพใน "ข้ามกรอบ" ไม่มีกรอบ)"""
import json, os, sys
from PIL import Image

raw, out = sys.argv[1], sys.argv[2]
rec = json.load(open(os.path.join(raw, 'shots.json'), encoding='utf-8'))
try:
    res = json.load(open(os.path.join(out, 'shots.json'), encoding='utf-8'))
except FileNotFoundError:
    res = {}
skip = set()
specs = []
for a in sys.argv[3:]:
    if a.startswith('ข้ามกรอบ='):
        skip |= set(a.split('=', 1)[1].split(','))
    else:
        specs.append(a)
PAD, GAP, BG = 24, 18, (233, 237, 242)
for spec in specs:
    oid, ids = spec.split('=', 1)
    ids = ids.split('+')
    ims = [Image.open(os.path.join(raw, i + '.png')).convert('RGB') for i in ids]
    W = max(im.width for im in ims) + PAD * 2
    H = sum(im.height for im in ims) + GAP * (len(ims) - 1) + PAD * 2
    canvas = Image.new('RGB', (W, H), BG)
    marks, y = [], PAD
    for i, im in zip(ids, ims):
        canvas.paste(im, (PAD, y))
        if i not in skip:
            for m in rec[i]['marks']:
                marks.append(dict(m, x=m['x'] + PAD, y=m['y'] + y))
        y += im.height + GAP
    os.makedirs(out, exist_ok=True)
    canvas.save(os.path.join(out, oid + '.png'))
    res[oid] = {'img': 'shots/%s.webp' % oid, 'w': W, 'h': H, 'marks': marks, 'note': ''}
    print(oid, W, H, len(marks), 'marks')
json.dump(res, open(os.path.join(out, 'shots.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
