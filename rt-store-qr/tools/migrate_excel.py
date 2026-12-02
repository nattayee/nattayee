#!/usr/bin/env python3
"""
แปลงไฟล์ RT-STORE (Excel ปีงบเดิม) เป็นข้อมูลเริ่มต้นของระบบ QR

ใช้:  python3 -I migrate_excel.py "RT-STORE 70.xlsx" "RT-STORE 69.xlsx" out.json

อ่านจากไฟล์ปีปัจจุบัน (อาร์กิวเมนต์แรก)
  - รายการวัสดุ 4 หมวด (รหัสจากคอลัมน์ Code)
  - ยอด "ปีก่อน" → แถว ยกมา
  - ช่อง "รับมา" รายเดือน → แถว รับเข้า (ลงวันที่ 1 ของเดือน เพราะไฟล์เดิมไม่มีวันที่รับจริง)
  - ชีตรายเดือน → แถว เบิก (แถวที่ไม่มีวันที่/ห้อง/ชื่อ ถือเป็นรายการต่อจากแถวก่อนหน้า)
อ่านจากไฟล์ปีก่อน (อาร์กิวเมนต์ที่สอง) เพื่อตั้ง "จุดสั่งซื้อ" เริ่มต้น = ยอดเบิกเฉลี่ยต่อเดือน ปัดขึ้น

จากนั้นตรวจว่า คงเหลือที่คำนวณได้ ตรงกับคอลัมน์ คงเหลือ ในไฟล์ Excel ทุกรายการ
"""
import datetime as dt
import json
import math
import re
import sys

import openpyxl

CATS = [
    ("สำนักงาน", "วัสดุสำนักงาน"),
    ("งานบ้าน", "วัสดุงานบ้าน-งานครัว"),
    ("รายเดือน", "วัสดุรายเดือน"),
    ("การแพทย์", "วัสดุการแพทย์"),
]
UNIT_FIX = {"ชวด": "ขวด"}
PREFIX = re.compile(r"^\s*[A-Z]?\d{2}\s*:\s*")


def strip_name(label):
    return PREFIX.sub("", str(label)).strip()


def be_yymm(d):
    return f"{(d.year + 543) % 100:02d}{d.month:02d}"


def add_months(d, m):
    y, mo = divmod(d.month - 1 + m, 12)
    return dt.datetime(d.year + y, mo + 1, 1)


def main(cur_path, prev_path, out_path):
    wb = openpyxl.load_workbook(cur_path, data_only=True)
    wb_prev = openpyxl.load_workbook(prev_path, data_only=True)

    # ปีงบ: เดือนแรกจากหัวคอลัมน์ G2 ของชีตหมวดแรก
    fy_start = wb[CATS[0][0]]["G2"].value
    assert isinstance(fy_start, dt.datetime) and fy_start.month == 10, fy_start
    fy_be = fy_start.year + 544

    # ยอดเบิกทั้งปีของปีก่อน ต่อรหัส
    prev_used = {}
    for sheet, _ in CATS:
        ws = wb_prev[sheet]
        for r in range(4, ws.max_row + 1):
            code = ws.cell(r, 2).value
            used = ws.cell(r, 31).value
            if code and isinstance(used, (int, float)):
                prev_used[str(code).strip()] = used

    items, by_label, by_name, excel = [], {}, {}, {}
    issues = []
    for sheet, cat in CATS:
        ws = wb[sheet]
        for r in range(4, ws.max_row + 1):
            code, label = ws.cell(r, 2).value, ws.cell(r, 3).value
            if not code or not label:
                continue
            code = str(code).strip().upper()
            name = strip_name(label)
            m = re.match(r"^\s*([A-Z]?\d{2})\s*:", str(label))
            if m and m.group(1) != code:
                issues.append(f"{code}: ชื่อในไฟล์เดิมขึ้นต้นด้วย {m.group(1)} ({name}) ใช้รหัส {code} ตามคอลัมน์ Code")
            unit = str(ws.cell(r, 5).value or "").strip()
            if unit in UNIT_FIX:
                issues.append(f"{code}: แก้หน่วย {unit} เป็น {UNIT_FIX[unit]}")
                unit = UNIT_FIX[unit]
            used = prev_used.get(code, 0) or 0
            reorder = math.ceil(used / 12) if used > 0 else None
            items.append({
                "code": code, "name": name, "cat": cat, "unit": unit,
                "loc": f"ชั้น {code[0]}", "min": reorder, "prevYearUsed": used,
            })
            by_label[str(label).strip()] = code
            by_name.setdefault(name, code)
            excel[code] = {
                "balance": ws.cell(r, 4).value or 0,
                "prev": ws.cell(r, 6).value or 0,
                "recv": [ws.cell(r, 7 + 2 * k).value or 0 for k in range(12)],
                "used": [ws.cell(r, 8 + 2 * k).value or 0 for k in range(12)],
            }
    item_by_code = {it["code"]: it for it in items}

    log = []

    def row(when, bill, typ, code, qty, room="", person="", note=""):
        it = item_by_code[code]
        log.append([when.strftime("%Y-%m-%d %H:%M:%S"), bill, typ, code, it["name"], qty, it["unit"], room, person, note])

    # ยกมา
    open_day = fy_start - dt.timedelta(days=1)
    for it in items:
        v = excel[it["code"]]["prev"]
        if v:
            row(open_day, f"O{be_yymm(open_day)}-001", "ยกมา", it["code"], v,
                note=f"ยอดคงเหลือปีงบ {fy_be - 1} จากไฟล์ Excel")
    # รับเข้า (ไม่มีวันที่จริง ลงวันที่ 1 ของเดือน)
    for k in range(12):
        day = add_months(fy_start, k)
        for it in items:
            v = excel[it["code"]]["recv"][k]
            if v:
                row(day, f"R{be_yymm(day)}-001", "รับเข้า", it["code"], v,
                    note="จากไฟล์ Excel (ไม่มีวันที่รับจริง)")

    # เบิก จากชีตรายเดือน
    unknown = []
    staff, rooms = [], []
    seq = {}
    month_sheets = wb.worksheets[len(CATS) + 1:]
    for ws in month_sheets:
        for dv in ws.data_validations.dataValidation:
            ref = str(dv.sqref)
            f = (dv.formula1 or "").strip('"')
            if ref.startswith("L4") and not staff:
                staff = [x.strip() for x in f.split(",") if x.strip()]
            if ref.startswith("K4") and not rooms:
                rooms = [x.strip() for x in f.split(",") if x.strip()]
        cur = None
        for r in range(4, ws.max_row + 1):
            d, room, person = ws.cell(r, 2).value, ws.cell(r, 11).value, ws.cell(r, 12).value
            pairs = [(ws.cell(r, c).value, ws.cell(r, c + 1).value) for c in (3, 5, 7, 9)]
            pairs = [(str(a).strip(), b) for a, b in pairs if a not in (None, "")]
            if not pairs and d is None and room is None and person is None:
                continue
            if isinstance(d, dt.datetime) or room or person:
                when = d if isinstance(d, dt.datetime) else cur["when"]
                key = be_yymm(when)
                seq[key] = seq.get(key, 0) + 1
                cur = {"when": when, "room": room or (cur or {}).get("room", ""),
                       "person": person or (cur or {}).get("person", ""), "bill": f"W{key}-{seq[key]:03d}"}
            if cur is None:
                continue
            for label, qty in pairs:
                code = by_label.get(label) or by_name.get(strip_name(label))
                if not code:
                    unknown.append(f"{ws.title}!แถว{r}: {label}")
                    continue
                if not isinstance(qty, (int, float)) or qty <= 0:
                    unknown.append(f"{ws.title}!แถว{r}: {label} จำนวน {qty!r}")
                    continue
                row(cur["when"], cur["bill"], "เบิก", code, qty, cur["room"] or "", cur["person"] or "")

    # ตรวจยอดกับ Excel
    bal, used_m = {}, {}
    for w, bill, typ, code, name, qty, unit, *_ in log:
        bal[code] = bal.get(code, 0) + (-qty if typ == "เบิก" else qty)
        if typ == "เบิก":
            k = (dt.datetime.strptime(w, "%Y-%m-%d %H:%M:%S").year - fy_start.year) * 12 + \
                dt.datetime.strptime(w, "%Y-%m-%d %H:%M:%S").month - 10
            used_m[(code, k)] = used_m.get((code, k), 0) + qty
    mismatch = []
    for it in items:
        c = it["code"]
        if bal.get(c, 0) != excel[c]["balance"]:
            mismatch.append(f"{c} {it['name']}: ระบบใหม่ {bal.get(c, 0)} / Excel {excel[c]['balance']}")
        for k in range(12):
            if used_m.get((c, k), 0) != excel[c]["used"][k]:
                mismatch.append(f"{c} เดือนที่ {k + 1}: เบิก {used_m.get((c, k), 0)} / Excel {excel[c]['used'][k]}")
    negatives = [f"{it['code']} {it['name']}: {bal.get(it['code'], 0)} {it['unit']}" for it in items if bal.get(it["code"], 0) < 0]

    out = {
        "source": cur_path.split("/")[-1], "fiscalYear": fy_be,
        "items": items, "log": log, "staff": staff, "rooms": rooms,
        "checks": {"items": len(items), "logRows": len(log), "mismatch": mismatch,
                   "unknown": unknown, "issues": issues, "negative": negatives},
    }
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, indent=1)
    c = out["checks"]
    print(f"items={c['items']} log={c['logRows']} staff={len(staff)} rooms={len(rooms)} fy={fy_be}")
    print("mismatch:", len(mismatch), *mismatch[:20], sep="\n  ")
    print("unknown:", len(unknown), *unknown[:20], sep="\n  ")
    print("issues:", len(issues), *issues, sep="\n  ")
    print("negative:", *negatives, sep="\n  ")


if __name__ == "__main__":
    if len(sys.argv) != 4:
        sys.exit(__doc__)
    main(*sys.argv[1:])
