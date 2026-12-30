/**
 * LPCH RT Hub — ส่วนหลังบ้าน (Google Apps Script) · เดิมชื่อ Treatment Planning Management (ระบบกระจายงานฟิสิกส์การแพทย์)
 * กลุ่มงานรังสีรักษา · โรงพยาบาลมะเร็งลำปาง
 * ชื่อที่ผู้ใช้เห็น (แท็บเบราว์เซอร์ อีเมลสำรองข้อมูล โฟลเดอร์สำรอง) มาจาก ตั้งค่า → ชื่อระบบและโลโก้ · ชื่อในหัวไฟล์นี้เป็นค่าเริ่มต้นเท่านั้น
 *
 * เก็บข้อมูลในแท็บ Cases, Logs และ Config ของ Google Sheet ที่ผูกสคริปต์นี้ไว้ (เปิดจากชีต → ส่วนขยาย → Apps Script)
 * ถ้าเป็นโปรเจกต์ Apps Script แยก (ไม่ได้ผูกชีต) ใช้ชีตใน Script property SHEET_ID (ID หรือลิงก์ของชีต)
 * ถ้ายังไม่ได้ตั้ง จะสร้างชีตเก็บข้อมูลใหม่ให้ครั้งแรกแล้วจำไว้ใน SHEET_ID (รัน checkSetup เพื่อดูลิงก์ชีต)
 * แท็บเดิมของไฟล์ P4P_Physics จะไม่ถูกแก้ไข (อ่านอย่างเดียวตอนนำเข้า)
 * วิธีติดตั้งอยู่ใน README.md
 *
 * บัญชี LPCH RO Workspace: เข้าสู่ระบบด้วยบัญชีเดียวกับ LPCH (กดจากปุ่มในหน้า LPCH จะมีบัตรผ่าน ?sso=… หรือกรอกชื่อผู้ใช้
 * และรหัสผ่าน LPCH ที่หน้าแรก รหัสผ่านตรวจที่ LPCH ไม่เก็บที่นี่) ทุกคำขอตรวจบัญชีกับ LPCH (เก็บผลไว้ LPCH_CHECK_SECONDS)
 * บันทึกข้อมูลได้เฉพาะตำแหน่งใน LPCH_EDIT_ROLES (MP) คนอื่นดูได้อย่างเดียว
 * Deploy แบบ Execute as: Me · Who has access: Anyone แล้วรันฟังก์ชัน setupLpch เพื่อทดสอบการเชื่อมต่อ
 * เปิดจากเมนูในชีตด้วยบัญชี Google ของเจ้าของไฟล์หรือแอดมินได้เหมือนเดิม
 */

const APP_TITLE = 'LPCH RT Hub';   // ชื่อเริ่มต้น (22 พ.ย.: ตรงกับหน้าเว็บ · เดิม Treatment Planning Management) · แอดมินเปลี่ยนได้ที่ ตั้งค่า (Config appName)
// URL /exec ของ LPCH RO Workspace (เปลี่ยนได้ที่ Script property LPCH_URL · ใส่ - เพื่อปิดและใช้บัญชี Google อย่างเดียว)
const LPCH_URL = 'https://script.google.com/macros/s/AKfycbwBVKgsqip8pavg0H-ibZFcR-9petxW12W3A8eNkO5CI8swiRIk347QMh42JryQJ_k/exec';
// เว็บตารางเวร (โปรแกรมจัดตารางเวร · ลิงก์เดียวกับแถบย่อย ตารางเวร ในหน้าเว็บ) · เปลี่ยนได้ที่ Script property DUTY_URL · ใส่ - = ไม่ตรวจผู้จัดเวร
const DUTY_URL = 'https://script.google.com/macros/s/AKfycbzTaxkicUE6xADwCRi3qRXFSJACUP6Lg7mZ2bRsU6B5IWMNTkgKBwRVjWsw2MxgNfM/exec';
const LPCH_EDIT_ROLES = ['MP'];   // ตำแหน่งใน LPCH ที่บันทึกได้ทุกแถบตั้งต้น (แอดมินปรับรายแถบได้ที่ ตั้งค่า → แถบเมนู)
const LPCH_ROLES = ['RO', 'MP', 'RTT', 'Nurse', 'Other', 'Register', 'Refer'];   // ตำแหน่งใน LPCH RO Workspace (ดึงเพิ่มได้จากรายชื่อสมาชิก)
// คอลัมน์ Admin ใน ตั้งค่า → แถบเมนู (API 66): แอดมินใช้สิทธิ์รายแถบของคอลัมน์นี้แทนตำแหน่งของตัวเอง · ยังไม่ตั้ง = เท่า MP
const ADMIN_ROLE = 'Admin';
// คอลัมน์แอดมินรอง (API 67): ผู้ที่อยู่ในรายชื่อแอดมินรอง (config.subAdmins) ใช้คอลัมน์นี้แทนตำแหน่งของตัวเอง · ยังไม่ตั้ง (หรือ "ตามตำแหน่ง") = ตามตำแหน่งของตัวเอง
// การแก้ตั้งค่าของแอดมินรองยังเป็นคำขอที่รอแอดมินหลักอนุมัติ (cfgPropose) เหมือนเดิม
const SUB_ROLE = 'SubAdmin';
const navRole_ = u => (!u || u.via === 'google' ? (u && u.role) || '' : u.isAdmin ? ADMIN_ROLE : u.isSub ? SUB_ROLE : u.role || '');
// สิทธิ์ของผู้ใช้ต่อแถบ: คอลัมน์ Admin / แอดมินรอง / ตำแหน่ง ตามที่ผู้ใช้เป็น · API 167: สิทธิ์รายบุคคล (ถ้าสูงกว่า) ใช้แทน
const userAccess_ = (config, view, u) => { const a = navAccess_(config, view, navRole_(u), u && u.role) || '', b = u && u.via !== 'google' ? navPerson_(config, view, u) : ''; return NAV_RANK_[b] > NAV_RANK_[a] ? b : a; };
// API 167 (2 ธ.ค.): สิทธิ์รายบุคคลต่อแถบ · ตั้งค่า → แถบเมนู → คอลัมน์ "รายบุคคล" · config.nav[i].people = { บัญชี (ชื่อผู้ใช้ RO Workspace หรืออีเมล): 'view' | 'edit' }
// ใช้สิทธิ์ที่สูงกว่าระหว่างตำแหน่งกับรายบุคคล (ให้เพิ่มได้ ไม่ลดสิทธิ์ของตำแหน่ง) · ตั้งค่า / ประกาศ ไม่ใช้ · Treatment Summary / Patient chart ดูได้อย่างมาก
const NAV_RANK_ = { '': 0, view: 1, edit: 2 };
function navPerson_(config, view, u) {
  if (!u || view === 'settings' || view === 'notify') return '';
  const nav = config && Array.isArray(config.nav) ? config.nav : [], x = nav.filter(n => n && n.view === view)[0];
  if (!x && NAV_LIKE[view]) return navPerson_(config, NAV_LIKE[view], u);
  const p = x && x.people && typeof x.people === 'object' && !Array.isArray(x.people) ? x.people : null;
  if (!p) return '';
  let best = '';
  const me = [u.username, u.me, u.email].map(v => String(v || '').trim().toLowerCase()).filter(String);
  Object.keys(p).forEach(k => { const a = p[k]; if (me.indexOf(String(k).trim().toLowerCase()) >= 0 && (a === 'edit' || a === 'view') && NAV_RANK_[a] > NAV_RANK_[best]) best = a; });
  return best && (view === TXS_VIEW || view === 'pchart') ? 'view' : best;
}
const LPCH_CHECK_SECONDS = 300;
// หน้าเว็บ (index.html) โหลดจาก GitHub อัตโนมัติ จึงได้หน้าเว็บรุ่นล่าสุดเสมอ ไม่ต้องวางไฟล์ index ใหม่ทุกครั้ง
// เปลี่ยนได้ที่ Script property PAGE_URL · ใส่ - เพื่อใช้ไฟล์ index ในโปรเจกต์ · เปิด …/exec?refresh=1 เพื่อโหลดรุ่นล่าสุดทันที
// โหลดไม่ได้ (หรือไฟล์ไม่ครบ) จะใช้ไฟล์ index ในโปรเจกต์แทน
const PAGE_URL = 'https://raw.githubusercontent.com/nattayee/nattayee/refs/heads/claude/vigilant-bardeen-py5nxb/medphys/index.html';
const PAGE_CACHE_SECONDS = 600;
// RT Hub Replay (ตัวบันทึกหน้าจอผู้ใช้): ลิงก์ /exec ของโปรเจกต์ Replay · ไฟล์ใน GitHub เว้นว่าง (ลิงก์เติมให้ในหน้าคัดลอกโค้ด)
// หรือตั้ง Script property REPLAY_URL (ใช้ก่อนค่าในไฟล์ · ใส่ - = ปิด) · ว่างทั้งคู่ = ไม่บันทึก · ตรวจ: …/exec?ping=1 ต้องเห็น "replay": true
const REPLAY_URL = '';
// รุ่นของไฟล์นี้ (แสดงที่บรรทัดล่างสุดของหน้าเว็บ) และรุ่นของ API ที่หน้าเว็บใช้ตรวจว่า Code.gs ใหม่พอหรือไม่
const CODE_VERSION = '2026-12-30.1';
const API_LEVEL = 238;   // 238 (RC3): CT ใหม่ผูกกับงาน Re-CT ที่แจกไว้ก่อน (ctSave reCase · ctReLink · replan.ctn / ct0 / noct) + Contour เสร็จ แจ้ง MP ของงานที่ผูก · 237 (SB3): Standing order ของคอร์สใส่แร่ที่ไม่ผ่านแจกงานแพทย์ (bso_<id นัดแรก> · bq.sod + bq.soVer) · 236 (MD4): เครื่องกลับมาใช้ได้ / ใช้ได้บางส่วน หลังเสีย = ประกาศเข้า Telegram ทุกกลุ่ม · 235 (MD3): เครื่องเสีย / กำลังซ่อม = ประกาศเข้า Telegram ทุกกลุ่ม · 234 (CD3): ctSave กันลง CT-SIM ซ้ำ (นัดที่ลงแล้ว = ไม่รับ · HN + วันเดียวกัน = ต้องส่ง dupOk) · 233 (QM1): เลื่อนนัด (exMove / ncallNsTell) รับแพทย์ที่ให้ยืมโควตา qct / qrt เก็บในใบสั่งของนัด · 232 (RF1): ตำแหน่ง Refer ที่บันทึกแถบแจกงานแพทย์ได้ ยืนยัน / กรอก Standing order ของ Call center ได้เหมือน Nurse (soEdit_) · 231 (PR1): แถบทะเบียนประวัติผู้ป่วย · แอดมินขอแก้ข้อมูล แอดมินอีกคนอนุมัติ (ptreqSave / ptreqDecide · ชีต PatientRequests) · reg.alert = ข้อควรระวัง · 230 (SI1): Hold / ไม่ได้ฉาย / เลื่อน fraction เฉพาะบริเวณ (sites) · CP พักรอแผนใหม่ (wait) · 229 (PL1): จำนวนแผนแยกบริเวณ (cases.sites np / jn / br) · replanCase n / ext = เฉพาะแผนที่ทำใหม่ · 228 (PS1): CP / Re-CT ระบุบริเวณ (fxlog sites) · งานวางแผนใหม่เฉพาะบริเวณ (replan only / main) · เพิ่ม / ลบ fraction รายบริเวณ (fxadd site) · 227 (NP1): Standing order ข้อ 2 งดน้ำและอาหาร (so.npo = mn | am6) · soNurse part.npo · 226 (SV2): ใบ Standing order แยกฉบับ (dq.soVer) · ขอเอกสาร (dqMark doc) / Nurse ยืนยัน (nurseMark) = เก็บสำเนาใบตอนนั้นเป็นฉบับที่ n · ยกเลิกการยืนยัน = ฉบับนั้นมีป้ายยกเลิก ไม่ลบ · soNurse part.re = แก้ใบที่ยืนยันแล้วเพื่อออกฉบับใหม่
// 225 (LG2): ทุกประกาศของทุกอาชีพ + ข้อความส่วนตัว + ตารางเวร MP = สำเนาเข้ากลุ่ม Telegram log (tgLogNtf_ · tgLogDm_)
// 224 (RN1): Re-CT ต้องรอ Nurse ยืนยัน CT Order เหมือนเคสใหม่ (rectFree_ ปิด)
// 223: bqUncancel = Undo ยกเลิกนัดใส่แร่ (Fx นี้ / ทั้งชุดที่ยกเลิกพร้อมกันของคอร์ส) · สิทธิ์เดียวกับ bqCancel + ใส่ PIN · สถานะกลับเป็นค่าก่อนยกเลิก · เรียงเลข Fx ตามวันนัด · 222: dqEdit ย้ายแพทย์เจ้าของไข้ของรายการ Emergency (how emer) = ยังเป็น Emergency ไม่นับคิว (เดิมกลายเป็น เลือกเอง · ป้าย Emergency หาย · แพทย์ใหม่ถูกข้าม 1 ครั้ง) · apptBack (ส่งกลับ Consult) ลบ CT Order ที่ระบุ Emergency = เก็บ so.prio = Emergency ในการแจกงานแพทย์ · 221: เวร S1 (dqDutySave) บันทึกได้ทั้งคนที่บันทึกแถบแจกงานแพทย์ได้ และผู้จัดเวรทีมแพทย์ในโปรแกรมตารางเวร (ตรวจกับเว็บตารางเวร ?api=s1right) · อ่านอย่างเดียว (รายการว่าง) = ทุกคนที่เข้าระบบ · 220: ข้อความเวร MP ประจำวัน · MP ที่มีวันลาใน RT Hub วันนั้น (ชีต Leaves · ไม่นับวันไม่รับเคส) = รหัส เวร (ลา) · 219: ตารางเวร MP → กลุ่ม Telegram ของ MP ทุกวันที่มีเวร (ค่าเริ่มต้น 07:30 · config.tg.dmp = { on, at } · ตัวตั้งเวลา dmpTick · อ่านชีต LPCH ตารางเวร ตรง · dmpState / dmpSend / dmpSheet) · 218: 218: ชื่อผู้ใช้ (แสดง · ผู้บันทึก · AuditLog) = ชื่อในตั้งค่า → รายชื่อบุคลากร แถวที่เลือกบัญชี LPCH นี้ไว้ (ไม่มี = ชื่อบัญชีแบบเดิม · lpName = ชื่อบัญชี) · getData ส่ง nmAlias = ชื่อบัญชีเดิม → ชื่อในรายชื่อบุคลากร ให้หน้าเว็บแสดงชื่อผู้บันทึกในรายการเก่า // 217: ลิงก์ประกาศ rtd.hold (Hold RT) ส่งได้จาก Nurse → รับคำสั่งแพทย์ และห้องฉาย (สถานะ fraction Hold) ด้วย · สิทธิ์ = บันทึกได้ในห้องตรวจ / Nurse / ห้องฉาย // 216: undoStep ได้เฉพาะแอดมิน (แอดมินหลัก · แอดมินรอง) ทุกจุด · รอบ 2 = Planning ปุ่มขั้นตอน (st · ย้อนทีละขั้น) · Evaluation Approved (ev) · Nurse → นัดวันนี้ (att) · คำสั่งแพทย์ระหว่างฉาย (rtd) · Nurse ยืนยันคำสั่ง (nurt) · 215: undoStep = Undo ทีละจุดของลำดับงานผู้ป่วย (แจกงานแพทย์ · ห้องตรวจ ลงนัด CT+RT / สถานะ · Nurse ยืนยัน CT Order / Standing order · CT-SIM · Contour เสร็จ · แจกงานฟิสิกส์) ใส่ PIN ทุกครั้ง · จุดถัดไปกดแล้ว = Undo ไม่ได้ (UNDOLOCK|) · 214: แอดมินรองแบบทุกหมวด = เท่าแอดมินหลักทุกฟังก์ชัน (who_ ส่ง isAdmin + subFull · บันทึกการตั้งค่าได้ทันที ไม่ต้องขออนุมัติ) · รายชื่อแอดมินหลักแก้ได้เฉพาะแอดมินหลัก · ประวัติการตั้งค่า (ชีต ConfigHistory) + แอดมินหลักคืนค่าได้ (cfgHist · cfgRestore) · 213: HN / ชื่อ-สกุล / คำนำหน้า ของผู้ป่วยในรายการที่บันทึกแล้ว แก้ได้เฉพาะแอดมิน (แอดมินหลัก · แอดมินรอง) ทุกฟอร์ม (เคส · กิจกรรม · CT-SIM · นัด CT · ลงทะเบียน · Vac-Lok · แจกงานแพทย์ · พบแพทย์ · ผู้ป่วยในห้องฉาย) · คำขอแก้ตั้งค่าของแอดมินรอง = แอดมินคนอื่น (แอดมินหลัก หรือแอดมินรองที่ได้สิทธิ์ทุกหมวดของคำขอ · ไม่ใช่ผู้ขอ) อนุมัติได้ · cfgReqs ส่ง dec (ผู้ใช้นี้ตัดสินได้) · 212: วันลา Nurse (แถบ Nurse → วันลา) = แถวในตาราง Jobs แบบ kind ns (มีแต่วันลา) · บันทึกด้วยสิทธิ์บันทึกแถบ Nurse (ของตัวเอง · แอดมินแทนได้) · jobLeaves ส่ง kind · แถบ Nurse ได้ jobs / jobLeaves / lvack · 211: แถบลงทะเบียนเก็บ จังหวัด (prov) · ประเทศ / หมายเหตุของผู้ป่วยต่างชาติ (provNote) · หน้าเว็บรุ่นเก่าที่ไม่ส่งสองช่องนี้ = ไม่ทับค่าเดิม · 210: 210: QA ไม่ผ่าน = ประกาศถึงอาชีพใน config.machine.qaNtf ทุกรอบ (Daily QA · QA Weekly · QA Monthly · QA Annual · เดิมเฉพาะ Daily QA) · ข้อความขึ้นต้นด้วยชื่อรอบ
// 209: ย้ายห้องฉาย (แก้ไขเคส · บริเวณเพิ่มเติม · ย้ายห้องในตารางวันฉาย · CT Order · CT-SIM) = ประกาศผู้ป่วย rm.mv (ค่าเริ่มต้น RTT, MP, RO) + Telegram + บรรทัด 🔀 ในกลุ่ม log · ผลติ๊ก QA ข้อที่ไม่ผ่านเก็บค่าที่วัดได้ ([รายการ, 2, ค่า] · ไม่เกิน 80 ตัวอักษร) · Daily QA (qc) มีข้อที่ไม่ผ่านใหม่ = ประกาศถึงอาชีพใน config.machine.qaNtf (ยังไม่ตั้ง = MP · ว่าง = ไม่ประกาศ) + Telegram · machineSet คืน ntf
// 208: dqMark เปลี่ยนสถานะ / วันนัดพบแพทย์ประเมินอาการ = ล้างการยืนยัน Standing order ของ Nurse (ใบสั่งเปลี่ยน ต้องยืนยันใหม่) · ncallAtt rec.ev = นัดพบแพทย์ประเมินอาการ (ไม่ประกาศ · ข้อความถึงแพทย์ ไม่มาพบแพทย์ประเมินอาการ)
// 207: TDF recheck รายการที่บันทึกไว้ (tdfxRecheck / tdfxSave: rec.savedId = เลขที่ของรายการที่เปิดบนหน้าจอ เมื่อหาด้วยลายเซ็นไม่พบ · ผู้คำนวณ = ผู้บันทึก ผู้ recheck เข้าสู่ระบบเองทีหลังได้) · เลข Fx ของคอร์สใส่แร่เรียงตามวันนัด · เลื่อนนัด (bqMove) / แก้วันนัดหรือสถานะ (bqEdit) = นัดที่นับ (นัดแล้ว · มาตามนัด) ของคอร์สสลับเลข Fx ชุดเดิมกันตามวันที่ · คืนนัดที่เปลี่ยนเลขด้วย (bqEdit: _renum) · bqRenum(course) = เรียงเลขของคอร์สเดิม · 206: ปุ่ม "เปิด RT Hub" ในเมนูของ bot Telegram (tgMenu set / clear · Telegram Mini App ในแชทส่วนตัวกับ bot = เปิดลิงก์ /exec นี้ · เข้าสู่ระบบด้วยบัญชี LPCH เหมือนเดิม) · tgState ส่ง menu
// 205: ความปลอดภัย (ข้อ 1–8 จากการตรวจทั้งระบบ) · saveRecord แก้เคส/บันทึกเดิมได้เฉพาะช่องลงชื่อขั้นตอน (ที่เหลือใช้ editCase + PIN) · ชื่อผู้ลงชื่อ = บัญชีที่เข้าสู่ระบบ · deleteRecord ลบเคส/บันทึกได้ภายใน 10 นาทีหลังสร้าง (ที่เหลือ removeCase / removeLog + PIN) · msgSend ส่งได้เฉพาะคนในรายชื่อ + ผู้ใช้ทั่วไปส่งอีเมลได้วันละ 30 ฉบับ · machineSet ปล่อยเครื่องหลังซ่อมได้เฉพาะ MP แม้ผ่านสถานะอื่น · leaveCancel ใช้ชื่อ/ทีมจากแถวที่บันทึกไว้ · ผูกชื่อกับบัญชีแรกที่ใช้ (แถวที่ยังไม่ผูก username) · PIN ผิดซ้ำล็อกนานขึ้น + login ผิด 10 ครั้งรอ 15 นาที · getData ซ่อนอีเมล/โทรศัพท์คนอื่น · admins · ลิงก์ชีต จากผู้ใช้ทั่วไป · ชีต TDF / HDR / บันทึกทะเบียน ข้อความขึ้นต้น = ไม่เป็นสูตร
// 204: ข้อมูลทับ / หาย (ข้อ 9–16 จากการตรวจทั้งระบบ) · saveRecord / editCase / ctSave / jobsSave รับ _base (ค่าตอนเปิดฟอร์ม) = เขียนเฉพาะช่องที่แก้ · saveConfig รับ base = เขียนเฉพาะหัวข้อที่แก้ · ล้างความจำ Config เมื่อได้ล็อก · addCases ไม่สร้างงานซ้ำ · ncallAtt ตรวจก่อนเขียน · clearAdvance_ อ่านแถวใหม่ในล็อก · ตรวจ HN ซ้ำแบบ hnLoose_ · ประวัตินอกล็อกขอล็อกก่อน · ย้ายบันทึกเก่าไปไฟล์เก็บถาวร
// 203: cxRemove ไม่ลบ course ที่แจกงานให้ MP แล้ว (เคส Planning ที่ Cancel RT · รายการ CT-SIM ที่แจกเป็นเคส) = เก็บไว้นับ P4P ทุกอาชีพ
// 202: cxRemove ลบ Start RT / Hold RT ที่ยกเลิก Course ทั้ง course (เคส Cancel RT · รายการ CT-SIM · นัด CT-Sim ที่ลงเป็นรายการนั้น) ไปถังขยะ
// 201: machineQaOld = รอบ QA (qaw / qam / qaa) ที่เริ่มก่อนช่วง 400 วันของ getData (หน้าเว็บโหลดเมื่อเปิดสถิติเดือนที่เก่ากว่านั้น · เช่น ประวัติ QA ที่นำเข้าย้อนหลัง)
// 200: Daily QA = สถานะ qc (เดิม QC / Warm-up) เก็บผลติ๊กรายการตรวจได้เหมือน QA ตามรอบ (รายการ Daily ตามชนิดเครื่องอยู่ที่หน้าเว็บ · เครื่องฉาย = TG-142 แยกพลังงาน)
// 199: ผลติ๊ก QA เก็บได้ 200 รายการต่อรอบ (เดิม 60 · หน้าเว็บแยกรายการที่วัดแยกพลังงานเป็นทีละพลังงาน)
// 198: สถานะเครื่อง · QA Weekly / Monthly / Annual (status qaw / qam / qaa · วางแผนไว้ ไม่นับ downtime) + ผลติ๊กรายการตรวจ (คอลัมน์ ผล QA · machineSet rec.qa / rec.qaEnd)
// 197: dqMark st = hdr (ห้องตรวจ → Consult · ใส่แร่อย่างเดียว ไม่ฉายภายนอก: ออกจากรายการรอลงนัด CT+RT)
// 196: ออนไลน์ตอนนี้ (getData ส่ง online · แอดมินได้รายชื่อ) + สถิติการเข้าเว็บ (visitPing · getData ส่ง visits) · ตั้งค่า online.head / online.foot
// 195: apptBack แอดมินส่งนัด CT-Sim ที่ลงจากแถบ Consult กลับไปรอลงนัด (ลบนัด · แจ้งพยาบาลของนัด · ล้าง Nurse ยืนยัน Standing order · ยกเลิกประกาศของนัด)
// 194: cxRemove แอดมินลบรายการยกเลิก Course ที่ลงผิด (นัด CT-Sim ที่ยกเลิก · การแจกงานแพทย์ · รายการแจ้งพยาบาล / ประวัติส่งกลับงานเดิม)
// 193: saveConfig รับรหัส PIN (แอดมินหลักกดบันทึกในหน้าตั้งค่า ต้องใส่ PIN)
// 192: soNurse รับรายการตรวจ Creatinine (cr · ใบ Standing order แยก Creatinine ออกจาก BUN)
// 191: soNurse รับ labx (Nurse เอารายการที่ติ๊กให้อัตโนมัติ / แพทย์สั่งออกจากใบ Standing order) · คำขอเอกสารที่ส่งกลับแล้ว (stOld) มีเลขครั้งที่ n นับต่อเนื่อง (เก็บ 5 รายการล่าสุดเหมือนเดิม · นับเกิน 5 ได้)
// 190: apptSave รับวันนัด CT 'no ct' (CT Order ติ๊ก ไม่ทำ CT-Sim เช่น คำนวณ 2D · ไม่ลงนัด CT · ไม่ส่งไป Nurse) · นัดไม่ทำ CT-Sim ไม่กันลงนัดใหม่ (apptDup_) · ctSave ไม่ผูก / ไม่ตรวจ Nurse ยืนยันกับนัดไม่ทำ CT-Sim · เปลี่ยนวันเป็น / จากไม่ทำ CT-Sim ไม่ประกาศเปลี่ยนวัน
// 189: dqSoDl (แถบลงทะเบียน → Standing order · บันทึกว่าดาวน์โหลดใบ PDF / JPEG แล้ว: soDl soDlBy soDlF) · แถบลงทะเบียนอ่านรายการแจกงานแพทย์ / CT-SIM ได้ (รายชื่อที่พยาบาลยืนยันแล้ว · ตัดยกเลิก Course)
// 188: dqMark st = notx (ห้องตรวจ → Consult · No Treatment: ไม่รักษา ออกจากรายการรอลงนัด · หน้าเว็บนับ P4P รับผู้ป่วยใหม่ให้แพทย์)
// 187: CT Order ของ Re-CT (ใบสั่งติดธง rect · Re-CT ไม่พบแพทย์ ns · Note มีคำว่า Re-CT) ลง CT-SIM ได้โดยไม่ต้องรอ Nurse ยืนยัน (ctSave)
// 186: วันลา MP ช่อง kind (off = วันไม่รับเคส · pickNext_ ข้ามไปก่อน คนถัดไปรับแทน แล้วคืนคิวให้ ไม่เสียคิว)
// 185: ยกเลิก Course (นัด Start RT) มีป้ายแถบที่ยกเลิก (rtBy / tookBy) · courseBack = แถบ Nurse → ยกเลิก Course → ส่งกลับงานเดิม (ต้องใส่เหตุผล) · บันทึก NurseCall ชนิด cx
// 184: รอเอกสาร · ได้เอกสารแล้ว ส่งกลับ (dqMark st 'got') = เก็บคำขอเอกสารลงคอลัมน์ stOld (JSON 5 รายการล่าสุด) · หน้าเว็บแสดงในช่องความเห็นแพทย์ของใบ Standing order · ลบคำขอ = ไม่เก็บ · 183: ผู้ป่วยไม่มาตามนัด · แจ้งผู้ป่วยแล้ว นัดวันที่ = On call ได้ (ncallNsTell date 'on call' · นัด CT-Sim On call = Start RT on call ด้วย เหมือนฟอร์มลงนัด) · 182: ผู้ป่วยไม่มาตามนัด · แจ้งผู้ป่วยแล้ว นัดวันที่ ของนัด CT-Sim / Start RT วันแรก = เลื่อนวันในระบบด้วย (ncallNsTell rec.move + rec.pin · ใช้ exMoveRun_ ร่วมกับ exMove · นัด CT ที่พยาบาลบันทึกไม่มา = คืนคิวที่วันใหม่ · Start RT วันที่ไม่มาไม่นับว่าเริ่มฉาย) · เปลี่ยนวัน = ประกาศ + Telegram ตามเดิม (chgDate_) · 181: ผู้ป่วยไม่มาตามนัด (ไม่มา แจ้งแพทย์แล้ว) · แจ้งผู้ป่วยแล้ว นัดวันที่ / ไม่มา + สาเหตุ · ติดต่อไม่ได้ (ncallNsTell · คอลัมน์ tBy / tAt) · ncallAtt คงผลไว้เมื่อยังเป็นไม่มา · 180: รอเอกสาร · ห้องตรวจ → รอเอกสาร แก้ / ลบคำขอ และโน้ต / คอมเมนต์ถึงแจกงานแพทย์ (dqDocNote · คอลัมน์ stCm) · 179: ปุ่มความเห็นแพทย์ (soDoc) ใช้ได้กับเคสทุกจุดรับ (Call center · ภายใน · Walk in) · เดิมเฉพาะ Call center · 178: Doctor Note ต่อผู้ป่วย (ตาราง DocNotes · ผูกกับ HN · dnoteSave · เขียนใหม่ไม่ต้องใส่ PIN แก้ / ลบต้องใส่ PIN · บันทึกได้ในแถบห้องตรวจ · ดูได้ในห้องตรวจ Nurse ตารางวันฉาย Patient chart) · 177: Nurse → นัด CT Sim / นัด Start RT · exMove ด้วยสิทธิ์บันทึกแถบ Nurse (หรือห้องตรวจ) · 176: Nurse → เลื่อนนัด แจ้งผู้ป่วยแล้ว = นัดวันที่ (date) / ไม่มา + สาเหตุ (why) · ncallTell · 175: ห้องตรวจ → Consult ปุ่มความเห็นแพทย์ (soDoc) เขียนช่องความเห็นแพทย์ของ Standing order (so.op + oBy / oAt) · 174: เข้าสู่ระบบเร็วขึ้น · ตรวจบัญชีกับ LPCH และอ่านข้อมูลพร้อมกันคนละคำขอ (lpchLogin / lpchSso / lpchCheck + getData wait / par · ผูกกันในแคชหลัง LPCH ยืนยันแล้วเท่านั้น) · getData js = ส่งเป็นข้อความ JSON · doGet ส่ง MEDPHYS_LPCH และบัตรผ่าน SSO ให้หน้าเว็บแลกเอง (หน้าเว็บที่รองรับ) · 173: Note (MP) ของเคส (ช่อง mpNote · mpNoteCase · แถบ Planning คอลัมน์ Note (MP) · ดอกจันแดงในแถบห้องฉาย)   // 172: ยืนยัน CT Order (nurseMark appt) ได้เฉพาะตำแหน่งใน config.appt.nurseRoles (ค่าเริ่มต้น Nurse + แอดมินหลัก · Admin = แอดมินหลัก · SubAdmin = แอดมินรอง · เจ้าของสคริปต์ทำได้เสมอ) · ยกเลิกการยืนยันได้ตามสิทธิ์แถบ Nurse เดิม · 171: ห้องตรวจ → ผู้ป่วยทั้งหมด: แพทย์เลื่อน / ยกเลิกนัด CT-Sim และ Start RT (exMove) · OFF RT จากห้องตรวจที่ Nurse ยืนยัน = Off RT ในตารางวันฉาย · 170: กลุ่ม Telegram log ได้ทุกการบันทึก / แก้ไข / ลบ (tg.logAll · ค่าเริ่มต้น เปิด) · 169: เลื่อน fraction (fractionCase act shift · to = วันที่ไปฉายแทน ก่อนหรือหลังวันเดิมไม่เกิน 60 วัน · บันทึกที่วันเดิม) · 168: CT-SIM ตัดดูภาพ (ช่อง img = YES · ctSave ไม่ผูกนัด ไม่ตรวจการยืนยันของ Nurse ไม่ส่งแถบงาน · นัดซ้ำ / apptRelink ไม่นับ) · 167: สิทธิ์รายบุคคลต่อแถบ (ตั้งค่า → แถบเมนู → คอลัมน์ รายบุคคล · config.nav[i].people) · 166: อีเมลของสมาชิกจาก LPCH RO Workspace ตอนเข้าสู่ระบบ / ตรวจบัญชี (Script Properties LMAIL_<ชื่อผู้ใช้>) · ใช้แทนช่องอีเมลที่ว่างในรายชื่อบุคลากรทุกตำแหน่ง (ส่งอีเมล) และเติมอีเมลในรายชื่อสมาชิก (lpchMembers) · jobLeaves ส่ง at (2026-12-01.2) · 165: แจ้งเตือนรายบุคคล · เรื่องวันลา (msgSend kind leave / ack) ส่งอีเมลเสมอ (config.msg.leaveMail · ค่าเริ่มต้นเปิด) · ลิงก์ประกาศ Finish (st.fin) / Evaluation Approved (ev.ok) ที่ยังไม่ได้ตั้ง = ข้อความส่วนตัวถึงแพทย์เจ้าของไข้ + MP ผู้วางแผน (NTF_PPL_DEF_ · คนที่กดไม่ได้รับ) · ntfLink ctx.skip (บุคคลที่ไม่ต้องส่ง) · tgPeople (แอดมินหลัก / แอดมินรอง: บัญชีที่เชื่อม Telegram ส่วนตัวแล้ว · ไม่ส่ง chat id) · 164: Verify image ล่วงหน้า (fxImgPlanCase · ช่อง imgplan ของเคส {วันที่: ภาพ} · เฉพาะวันที่ยังไม่ถึงและยังไม่บันทึกฉายแล้ว · บันทึกใหม่ไม่ต้องใส่ PIN · แก้ / ล้าง = PIN) · ลาป่วย = อีเมลถึงหัวหน้างานเสมอ (msgSend kind leave + mail 'sick' · ปิดได้ที่ config.msg.sickMail) · 163 (รุ่น .4: หาคำสั่งแพทย์จากรหัสเคสด้วยเมื่อ HN ในคำสั่งไม่ตรงกับเคส · เหมือนหน้าเว็บ): Continue RT ที่พยาบาลยืนยันแล้ว = กลับมาฉายวันที่สั่ง ทั้งตอนบันทึกสถานะ fraction (fractionCase · เหมือนหน้าเว็บ .60) · Hold ที่ยังไม่มีวันกลับมาฉาย = ใส่วันกลับมาฉายให้ในข้อมูล (เดิมหน้าเว็บแสดงว่าฉายได้ แต่บันทึกไม่ได้ "อยู่ในช่วง Hold") · 162: ลง CT-SIM ได้เมื่อ Nurse ยืนยัน CT Order แล้ว (ctSave รายการใหม่ · HN ที่มี CT Order รอลง CT-SIM แต่ไม่มีใบที่ Nurse ยืนยัน = ไม่รับ · ใบที่เลือกเองต้องยืนยันแล้ว · ผูกให้เองเลือกใบที่ยืนยันแล้วก่อน · ไม่ใช้กับ CT ของ HDR / งานวิจัย · ปิดได้ที่ ตั้งค่า → ลงนัด appt.nurseGate) · 161: ประกาศที่แจ้ง RTT แจ้ง RA ด้วยทุกประกาศ (ntfRa_ · ตำแหน่ง RTT / RA ตาม config.dutyRoles · ส่งเอง notifyAdd · ลิงก์ประกาศทุกปุ่ม ntfLinkCfg_ · HDR ส่งภาพแล้วแยกรอบ · ไม่มา · เปลี่ยนวัน · Telegram ตามกลุ่มของ RA) · 160: HDR Order (hdrOrder save) ตำแหน่ง RO / Nurse / RTT / MP บันทึกได้เมื่อเห็นแถบใดแถบหนึ่งของ HDR (ไม่ต้องมีสิทธิ์แก้ในแถบ · HDR_FILL) · 159: ตรวจการแก้ในชีตโดยตรงตอนอ่านสำเนาตารางใหม่ (รุ่นเดิมแต่ข้อมูลไม่ตรง = เปลี่ยนรุ่น · หน้าเว็บไม่ต้องโหลดทั้งหมดทุกชั่วโมง) · 158: สมัครสมาชิกต้องยืนยันอีเมล (signupCode ส่งรหัส 6 หลัก · lpchRegister ตรวจรหัสก่อนส่งต่อ RO Workspace) + ทะเบียนหนังสือส่ง (RTT) ของ RTT/RA Jobs (sbk* รับ book 'rtt' · config.sendBookRtt) · 157: Telegram ตัวย่อแพทย์มีสี่เหลี่ยมสีตามสีแพทย์ในระบบ (ตั้งค่า → ทีม · ไม่ได้ตั้ง = สีเริ่มต้นเดียวกับหน้าเว็บ) อยู่หน้าตัวย่อ · ประกาศผู้ป่วย / HDR และกลุ่ม log เปลี่ยนวัน · 156: ประกาศรับทราบรายคน (notifyAck เก็บ acks['@บัญชี|อาชีพ'] · ประกาศหายเฉพาะคนที่กด · acks[อาชีพ] = คนแรกของอาชีพ มี p: 1 · รายการอาชีพแบบเดิมที่ไม่มี p = ทั้งอาชีพรับทราบแล้ว) · ชื่อแผนของเคส (ช่อง pname · planNameCase · แถบ Planning ช่องหน้าปุ่มขั้นตอน ของแผนแรก / Plan 2… / Sequential boost · ตั้งครั้งแรกไม่ต้องใส่ PIN · แก้ / ล้าง = PIN) · Treatment Order: constraint จากตาราง Dose constraint ของ RT Hub เก็บที่มา (ref) และเกณฑ์ตามต้นฉบับ (txt) · 155: เปลี่ยนวัน CT-Sim / Start RT (CT Order · CT-SIM · Planning) = ประกาศผู้ป่วย (ลิงก์ประกาศ dt.ct / dt.sim · ค่าเริ่มต้น RO, MP, RTT, Nurse · {วันเดิม} → {วันที่}) + Telegram กลุ่มอาชีพ · กลุ่ม log: ลบผู้ป่วย · เปลี่ยนวัน CT-Sim / Start RT · 154: กลุ่ม Telegram login (config.tg.login) · แจ้งเมื่อมีคนเข้าสู่ระบบ (รหัสผ่าน / ปุ่มจาก LPCH RO Workspace · ชื่อ · ตำแหน่ง · อุปกรณ์) · 153: ลิงก์ประกาศแยกทุกปุ่ม · ปุ่มขั้นตอน Planning (st.fin / st.eval / st.mu / st.d0 / st.d4 / st.mc) · นัดคิวใส่แร่ (bq.rtt / bq.us / bq.mp / bq.rc) · HDR ส่งภาพแล้วแยกรอบ CT (config.ntfLink['bq.ct|rd=รอบ'] · ไม่ได้ตั้งรอบนั้น = ปุ่มรวม bq.ct) · 152: กลุ่ม Telegram log (config.tg.log) · printLog = แจ้งเมื่อมีคนกดพิมพ์ / ดาวน์โหลด / ดูตัวอย่างฟอร์มในหน้าเว็บ (act print | dl | prev) · getData ส่ง prLog (ตั้งกลุ่ม log ไว้หรือไม่) · 151: ประกาศผู้ป่วย / HDR เก็บตัวย่อแพทย์ (doc) · Telegram = HN แล้วตัวย่อแพทย์ตัวหนา · 150: ตั้งเวลาประกาศ (from = เวลาเริ่มแสดง · tgAt · ตัวตั้งเวลา ntfDue ส่ง Telegram ตอนถึงเวลา) · 149: Telegram ประกาศผู้ป่วยไม่ซ้ำ HN ในเนื้อความ · Emergency = 🚨 ตัวหนา · HDR Order วาดบนรูป (hdrOrder f.draw ยาวได้ 36000 ตัวอักษร · ใบสั่งรวม 46000) · นัดคิวใส่แร่ ปุ่ม มาแล้ว / ไม่มา ค่าเริ่มต้น RTT, MP (ตั้งค่าเดิมที่ยังไม่มี config.bq.btn73 และตั้งว่างไว้ = ค่าเริ่มต้น · ตรวจสอบแล้ว = Nurse) · 148: HDR · Contouring กลุ่ม HDR (bqHdr cn = Contour เสร็จต่อรอบ CT ของนัดใส่แร่) · Evaluation กลุ่ม Brachytherapy (bqHdr ok / edit / undo · ev ของนัด · Edit = ล้าง MP) · HDR Order (ชีต HdrOrders · hdrOrder save / sign / unsign ต่อตำแหน่ง) · Treatment Order: Aim · ความถี่ · Dose constraint Target / OAR · Treatment Remark (rem) · MP Recheck (rck) · ลิงก์ประกาศ fx.st (สถานะ fraction · เงื่อนไข type / see) · cn.hdr · ev.bq · 147: Standing order · Nurse กรอกเพิ่ม (soNurse: รายการสั่งตรวจเพิ่มเติม · อื่นๆระบุ · ความเห็นแพทย์ ลงช่อง so ของรายการแจก Call center · ผู้บันทึก nBy / nAt · สิทธิ์แถบ Nurse · ยืนยัน order แล้วแก้ไม่ได้) · 146: Treatment Order ของรังสีระยะไกล (ชีต TxOrders · txOrder: แพทย์ save / sign Rx · MP ค่าที่ได้จากแผน · note ต่อส่วน + ข้อความถึงแพทย์ / MP · RTT รับทราบ) · Contour เสร็จต้องลงนาม Rx ก่อน (ไม่ใช่ HDR) · 145: แถบ Chart check ตาม AAPM TG-275 / MPPG 11.a (ชีต ChartChecks · chartCheck ลงชื่อ / ยกเลิก · สิทธิ์แถบ chartchk ยังไม่ตั้ง = แอดมินเท่านั้น) · 144: Nurse → รับคำสั่งแพทย์ CMT เลือกวันที่ (nurseCmt 'tmr|วันที่' · คอลัมน์ วันให้เคมี cmtd ใน DocOrders) · ยกเลิก CMT (nurseCmt '') · คำสั่งพยาบาลแทนแพทย์ที่ยกเลิกการยืนยันแล้วแก้ได้ (rtdNurse) · ห้องตรวจ → ระหว่างฉาย ลงนัดใส่แร่ HDR (bqCreate src ontx · ตำแหน่งที่บันทึกได้เฉพาะห้องตรวจลง / ยกเลิกเฉพาะนัดที่ลงจากห้องตรวจ) · คำสั่ง Off RT (rtdSave rt off = แพทย์รับทราบจบการฉาย) · 143: ลิงก์ประกาศส่งข้อความส่วนตัวถึงแพทย์เจ้าของไข้ / นักฟิสิกส์ผู้วางแผน (people) · 142: ประกาศอัตโนมัติของผู้ป่วยต่อท้ายห้องฉาย (ntfTxRoom_) · 141: Treatment Summary · หัวหน้างานตรวจสอบและเผยแพร่เอกสาร (txsPub · ชีต TxsPub · txs.pubTeams) · หน่วยงานภายนอกได้เฉพาะเอกสารที่เผยแพร่แล้ว · ลิงก์ประกาศ cn.rect / cn.cancel · CT-SIM Emergency ประกาศ RTT, MP (ค่าเริ่มต้น) · 140: ความปลอดภัย · คำสั่งตั้งระบบและตัวตั้งเวลาใช้ได้เฉพาะตัวตั้งเวลาหรือเจ้าของในหน้า Apps Script (ownerRun_) · ลืมรหัสผ่านจำกัดต่อบัญชี · Telegram ค่าเริ่มต้น HN อย่างเดียว · อีเมลสำรองข้อมูลเป็นลิงก์ (ไม่แนบไฟล์) · บันทึกการเปิด Patient chart (pcSeen · แอดมินเห็นในประวัติของ chart) · 139: Patient chart (สิทธิ์ pchart ใน ตั้งค่า → แถบเมนู · ยังไม่ตั้ง = เท่าแถบลงทะเบียน · ได้ตารางของผู้ป่วย · ถังขยะไม่นับ chart) · ประวัติการบันทึกของผู้ป่วยตาม HN (auditHn · ไม่ส่งค่า QA) · 138: ลิงก์ประกาศของทุกจุดบันทึก (คีย์ sv.ชื่อคำสั่ง · เงื่อนไข sv.คำสั่ง|ช่อง=ค่า) · 137: ข้อความส่วนตัว → Telegram ส่วนตัว (tgMe / tgLinkStart / tgLinkCheck / tgMeTest / tgUnlink · สำเนาใน inboxPost_ · msg.tg) · 136: แถบ Evaluation (evalAct: Approved / Edit ส่งกลับไปวางแผนเดิม + ข้อความถึง MP · ช่อง evNote ของเคส · ลิงก์ประกาศ ev.ok / ev.edit) · 135: Nurse นัดวันนี้ นัด CT-Sim มาตามนัด → พบแพทย์ (ncallAtt what ct status see = รายการพบแพทย์ ctsee|) · ไม่มาตามนัด = ข้อความส่วนตัวถึงแพทย์เจ้าของไข้ด้วย (noShow.msgDoc · ค่าเริ่มต้นเปิด) · 134: แอดมินรองเห็นเหมือนแอดมินหลัก · แถบแจกงานแพทย์ที่ตั้งคอลัมน์แอดมินรองไว้ = ใช้ได้ทุกแถบย่อย (dqDesks_) · ชื่อแถบย่อยที่ตั้งเอง (config.subName · หมวดระบบ · แอดมินรองขอแก้ได้) · 133: ประกาศตามเงื่อนไขในฟอร์ม (config.ntfLink คีย์ ปุ่มบันทึกฟอร์ม|ช่อง=ค่า เช่น ap.new|prio=Emergency · ntfLink รับคีย์เงื่อนไข · สิทธิ์ตามแถบของปุ่ม) · 132: ลิงก์ประกาศของปุ่ม (config.ntfLink · ntfLink · ปุ่มเดิมใช้อาชีพ / ข้อความจากลิงก์) · 131: ลายเซ็นในฟอร์ม (sigForm · ใบลา / Standing order / ใบสั่ง CT Simulation · เฉพาะคนในฟอร์มนั้น · ผู้ที่เห็นแถบของฟอร์ม) · 130: บัญชีของฉัน → ลายเซ็นอิเล็กทรอนิกส์ของตัวเอง (sigMine / sigSave / sigDelete · ชีต Signatures · เจ้าของบัญชีเท่านั้น) · 129: บัญชีของฉัน → ข้อมูลใบลาของตัวเอง (ตำแหน่ง · เบอร์โทรระหว่างลา) ในรายชื่อบุคลากรที่เชื่อมบัญชีนี้ + อีเมลในรายชื่อ = อีเมลของบัญชี RO Workspace (selfProfile) · 128: Nurse → รับคำสั่งแพทย์ CCRT + Continue RT + Continue CMT = CMT Today (RT→CMT / CMT→RT) / CMT Tomorrow (nurseCmt · rtdNurse cmtw · คอลัมน์ CMT วันนี้ ใน DocOrders) · นัดเคมีบำบัด (ncallAtt what cmt · rc / cr) · ขอยกเลิกวันลา ทุกทีม = หัวหน้างานอนุมัติก่อน (leaveCancel · แถว can| ในชีต LeaveAck) · ประวัติการบันทึกเลือกช่วงวันที่ / แถบย่อย (auditRange) · 127: Nurse → นัดวันนี้ ไม่มา แจ้งแพทย์แล้ว (ncallAtt noshow · CT-Sim / Start RT วันแรก / นัดพบแพทย์ระหว่างฉาย) = ประกาศผู้ป่วย 'ไม่มา … วันนี้ (วว/ดด)' ถึงอาชีพใน config.noShow (ค่าเริ่มต้น RTT) + Telegram · ยกเลิกไม่มา = ยกเลิกประกาศ · 126: บัญชีของฉัน (acctMe / acctSave / acctPassword / acctSessions / acctSignOut) · จัดการสมาชิก (acctMembers / acctMemberSave / acctMemberDelete · RO Workspace ตรวจสิทธิ์เอง) · ผู้สมัครใหม่ = ข้อความถึงผู้รับที่ตั้งไว้ (config.msg.signup / signupTo · ไม่ตั้ง = แอดมินหลัก) · 125: สมัครสมาชิก / ลืมรหัสผ่าน จากหน้าเข้าสู่ระบบ (lpchRoles / lpchRegister / lpchForgot / lpchReset ส่งต่อไป LPCH RO Workspace · บัญชีเก็บที่ RO Workspace ที่เดียว · ไม่ต้องเข้าสู่ระบบ) · 124: ข้อความส่วนตัว (ตาราง Inbox · msgSend / msgRead · ส่งถึงบัญชี · สำเนาอีเมลตาม config.msg.mail · ลงวันลา = ขอรับทราบถึงหัวหน้างาน · รับทราบ = แจ้งผู้ลา) · แก้จำนวนภาพ Verify image ของ fraction ที่บันทึกฉายแล้ว (fxImgCase · สถานะไม่เปลี่ยน · PIN) · จำนวนภาพรับทุกชนิด (รหัส 2–4 ตัวอักษร เช่น MV) · 123: พบแพทย์ (visitSave) ผู้ป่วยหนึ่งคนวันละหนึ่งรายการ (HN + วันที่ซ้ำกับรายการที่มีอยู่ = ไม่รับ · แก้รายการเดิมแทน) · 122: ใบลา รับทราบได้เฉพาะหัวหน้างาน / รักษาการแทนของทีมที่ตั้งไว้ (config.leave.heads · hAct · hFrom / hTo · แอดมินกดแทนไม่ได้) · คำสั่งแพทย์ระหว่างฉายที่ Nurse ยืนยันแล้ว แพทย์แก้ / บันทึกซ้ำไม่ได้ (rtdSave · Nurse ยกเลิกการยืนยันก่อน) · Treatment Summary ส่งคอร์ส Cancel RT (+ สาเหตุ rtNote) ให้หน่วยงานภายนอก · 121: Contouring Re-CT / Cancel Treatment (ctContourAct · CT-SIM cnAct / cnNote) · 120: สถานะ fraction เก็บจำนวนภาพ Verify image (img) · 119: Nurse → นัดวันนี้ กลุ่ม Off RT (ncallAtt what off · adv / see / seeadv · รายการพบแพทย์ offsee) · 118: แถบ Contouring (CT-SIM: Contour เสร็จ cdone / cdBy · ctContour · แถบ contour สิทธิ์เท่าแถบ CT Order) · 117: แจกงานฟิสิกส์ บันทึกไว้ก่อน (ctDraft = เก็บค่าที่แก้ลงรายการ CT-SIM ที่รอแจก · Start RT ของนัดที่ผูกเปลี่ยนตาม) · 116: ใบลา (ตาราง LeaveAck · leaveAck = หัวหน้างานรับทราบ · config.leave · ประเภทใบลา ltype ของวันลา MP / แพทย์ · หน่วยงานภายนอกไม่ได้ config.leave และเบอร์โทรบุคลากร) · 115: เปิด / ปิดไอคอนบนแถบเมนู (config.iconsOff · หมวดระบบ) · ลิงก์กลุ่ม Telegram (config.tg.link · ไอคอนบนแถบเมนู) ส่งเฉพาะผู้ที่เห็นประกาศ · หน่วยงานภายนอกไม่ได้ config.tg · 114: Telegram ใส่ HN + ชื่อย่อ (ชื่อ 3 ตัวอักษรแรก · นามสกุล 3 ตัวอักษรแรก · config.tg.pt = abbr | hn | none · ค่าเริ่มต้น abbr) · 113: ส่งประกาศเข้า Telegram (กลุ่มตามอาชีพ · config.tg · token ใน Script Properties · tgState / tgSetup / tgChats / tgTest · ไม่ส่งชื่อผู้ป่วย) · 112: แอดมินลบประกาศถาวร (notifyDelete · แอดมินหลัก / แอดมินรอง · บันทึกในประวัติการบันทึก) · 111: นัดคิวใส่แร่ บันทึก CT / Re-CT รอบใหม่ = ประกาศ HDR ส่งภาพแล้ว (ประเภท brachy · อาชีพ = config.bq.ntf · ค่าเริ่มต้น RO, MP) · 110: ประกาศ · สิทธิ์ส่งรายตำแหน่ง (แถบเมนู → ประกาศ) · ประเภท ผู้ป่วย (HN ชื่อ ด่วนเสมอ) / ทั่วไป · 109: ประกาศ (ตาราง Notices · notifyAdd / notifyAck / notifyCancel · ตัววิ่งใต้แถบเมนูตามอาชีพ) · 108: Treatment Summary เก็บวันที่เริ่มแสดง (config.txs.from · ค่าเริ่มต้น 1 ธ.ค. 2569) · 107: ทะเบียนหนังสือส่ง (แถบย่อยของ Planning · sbkState / sbkCreate / sbkUpdate / sbkDelete / sbkSetNext / sbkCheck · บันทึกในชีตเดิมของเว็บทะเบียนหนังสือส่ง) · 106: แจกงานแพทย์ ย้ายแพทย์เจ้าของไข้แล้วเปลี่ยนแพทย์ในนัด CT Order ด้วย (dqEdit ch.appt · คืน apptRows) · สถานะเครื่อง: ช่องพลังงานของ Interrupt ยาว 60 ตัวอักษร (เลือกได้หลายค่า) · 105: แอดมินรองแก้ได้ทุกหมวดเท่าแอดมินหลัก (subAdmins all · ทุกการแก้ยังรอแอดมินหลักอนุมัติ) · ลำดับแถบย่อย (config subOrder) · 104: Nurse นัดวันนี้: มาแล้วพบแพทย์ก่อน (ncallAtt status see + นัดพบแพทย์ / พบแพทย์ระหว่างฉาย) · ncallNote · holdCancel · คำสั่ง Hold RT ที่พยาบาลยืนยัน = Hold ในตารางวันฉาย · 103: สถานะเครื่อง: Interrupt (machineSet status intr = เหตุการณ์ สถานะไม่เปลี่ยน · คอลัมน์ พลังงาน) · 102: สถานะเครื่อง: แอดมินแก้ไข / ลบประวัติ (machineLogEdit · ช่วงข้างเคียงขยับตาม) · 101: สถานะเครื่อง: แก้เวลาเริ่มของสถานะปัจจุบันได้ (machineSet สถานะเดิม + from · ช่วงก่อนหน้าสิ้นสุดตาม) · 100: สถานะเครื่อง (machineSet · ชีต MachineLog หนึ่งแถวต่อหนึ่งช่วงสถานะ · RTT / MP ตั้งได้ · ซ่อมเสร็จปล่อยเครื่องได้เฉพาะ MP) · 99: ห้ามลงนัดซ้ำ (apptSave: HN ที่มีนัดรอทำ CT อยู่แล้วลงนัดใหม่ไม่ได้ · ตั้งค่า → ลงนัด) · ctSave เพิ่มเองแต่ HN มีนัดรอลง CT-SIM = ผูกกับนัดนั้นให้ (apLinked) · 98: แถบ Treatment Summary (หน่วยงานภายนอกดูสรุปการรักษา · สิทธิ์ตามหน่วยงาน · ศูนย์ refer พิมพ์ได้เฉพาะผู้ป่วยที่ส่งต่อ · บันทึกการเข้าถึง TxsLog เพิ่มอย่างเดียว · txsLog / txsLogRead / txsRefer / txsSetup / txsPdf) · 97: งานช้าไม่ถือล็อกบันทึก (ดึงจาก Google Drive อ่านไฟล์นอกล็อก · ย้ายเข้าที่เก็บถาวร · ไฟล์ฝึก) = คนอื่นบันทึกไม่ต้องรอ · 96: แอดมินเปิด / ปิดโหมดฝึกใช้ (practiceSet · ค่าเริ่มต้น ปิด) · 95: โหมดฝึกใช้ (practiceCall · practiceReset · ข้อมูลฝึกในไฟล์ Google Sheet แยก ไม่กระทบระบบจริง) · 94: แถบ Nurse → เลื่อนนัด · นัดวันนี้ · ผู้ป่วยไม่มาตามนัด (ตาราง NurseCall · ncallAdd / ncallMark / ncallAtt) · รับคำสั่งแพทย์ (rtdNurse) · Re-CT พบแพทย์ (fractionCase see) · 93: ถังขยะ (ชีต Trash · trashList · trashRestore · trashPurge) · รายการที่ผู้ใช้ลบเก็บทั้งแถว 90 วัน กู้คืนได้ · 92: นัดคิวใส่แร่ เลื่อนนัด (bqMove) · สถานะ เลื่อนนัดไม่มีกำหนด (ไม่นับเคส · ไม่นับคะแนน) · 91: RO Jobs → P4P แพทย์ (roJobsSave · ตาราง RoJobs) · ตำแหน่งหัวหน้า/ลูกน้องของทุกทีม (หัวหน้าเห็น P4P ของทีม) · 90: พบแพทย์นอกตารางนัด (visitSave · visitMark · visitRemove) · 89: สำเนาตารางในแคช (โหลดข้อมูลเร็วขึ้น) · เข้าสู่ระบบส่งข้อมูลมาพร้อมกัน · 88: ตารางพบแพทย์รายสัปดาห์ในแถบ Nurse (seeSaveMany · บันทึกได้จากแถบ Nurse) · 87: พบแพทย์วันนี้ แก้ไขต้องใส่ PIN (seeSave) · 86: พบแพทย์วันนี้ (seeSave) · ห้องตรวจ ระหว่างฉาย (rtdSave) · แถบ Nurse (nurseMark) · 85: ผูก CT Order กับรายการ CT-SIM เฉพาะ HN ตรงกัน · แก้การผูกผิด (apptRelink) · 84: แจกงานแพทย์ ช่องรับคืนจากแพทย์ (dqBack) · 83: TDF Dose Calculator ฝังในแถบย่อยของ Planning บันทึกลงชีตของเว็บ TDF (tdfx*) · 82: HDR Activity ในแถบนัดคิวใส่แร่ (hdrGet, hdrAdd) · 81: RT Workflow (ไอคอน flow) ได้ข้อมูลทุกตำแหน่ง · วันลา RTT/RA ของทุกคนในแถบ RTT/RA Jobs
// หน้าเว็บที่เปิดจากเมนูในชีต (บัญชี Google) ส่งค่านี้แทน token
const SHEET_DIALOG = 'sheet-dialog';
const CONFIG_SHEET = 'Config';
// คอลัมน์เวลาแก้ล่าสุดของแถว (Cases, Logs · ระบบเขียนเองทุกครั้งที่บันทึก) ใช้ส่งเฉพาะแถวที่เปลี่ยนให้หน้าเว็บ (API 61)
const REV_HEAD = 'แก้ไขล่าสุด (ระบบ)';
const TABLES = {
  cases: {
    sheet: 'Cases',
    fields: [
      ['id', 'id'], ['cat', 'หมวด'], ['mp', 'MP'], ['how', 'วิธีแจก'], ['n', 'จำนวนครั้ง'], ['ct', 'CT-Sim'], ['in', 'In'], ['sim', 'Sim'],
      ['fin', 'Finish'], ['eval', 'Evaluate'],
      // ปุ่มบันทึกขั้นตอน: วันเวลา คนกด และค่า (Dose check, F0, Delta4, SRS MapCheck) เขียนผ่าน stampCase เท่านั้น · Plan complete ไม่มีค่า
      ['finBy', 'Finish โดย'], ['evalBy', 'Evaluate โดย'],
      ['mu', 'Dose check'], ['muBy', 'Dose check โดย'], ['muVal', 'Dose check ค่า'],
      ['d0', 'F0'], ['d0By', 'F0 โดย'], ['d0Val', 'F0 ค่า'],
      ['d4', 'Delta4'], ['d4By', 'Delta4 โดย'], ['d4Val', 'Delta4 ค่า'],
      ['mc', 'SRS MapCheck'], ['mcBy', 'SRS MapCheck โดย'], ['mcVal', 'SRS MapCheck ค่า'],
      // หมายเหตุของค่า (ใส่ตอนบันทึกค่า ไม่บังคับ)
      ['muNote', 'Dose check หมายเหตุ'], ['d0Note', 'F0 หมายเหตุ'], ['d4Note', 'Delta4 หมายเหตุ'], ['mcNote', 'SRS MapCheck หมายเหตุ'],
      ['pc', 'Plan complete'], ['pcBy', 'Plan complete โดย'],
      // จบการฉาย (แถบ Complete): complete = Complete course · cancel = Cancel RT (ต้องมีสาเหตุ) · เขียนผ่าน courseCase เท่านั้น
      ['rt', 'สถานะการฉาย'], ['rtDate', 'วันที่จบการฉาย'], ['rtAt', 'สถานะการฉาย เมื่อ'], ['rtBy', 'สถานะการฉาย โดย'], ['rtNote', 'สาเหตุ / หมายเหตุการฉาย'],
      // สถานะรายวันของ fraction (Hold, HV, Re-CT, Off RT ฯลฯ) [{date, type, label, act, back, reason, note, by, at}] (JSON) · เขียนผ่าน fractionCase เท่านั้น
      ['fxlog', 'สถานะ fraction'],
      // รายละเอียดผู้ป่วยหลัง HN ในตารางวันฉาย เช่น "NPO, BD protocol" · เขียนผ่าน tagCase เท่านั้น
      ['ptags', 'รายละเอียดผู้ป่วย'],
      // ย้ายห้องฉาย [{date, room, from, scope, note, by, at}] (JSON) · scope: once = เฉพาะ fraction วันนั้น · on = ตั้งแต่วันนั้นเป็นต้นไป · เขียนผ่าน moveCase เท่านั้น
      ['rmove', 'ย้ายห้อง'],
      // ปุ่มขั้นตอนของแผน Sequential boost แต่ละบริเวณ { sid: { fin, finBy, eval, ..., muVal, muNote } } (JSON) · เขียนผ่าน stampBoost เท่านั้น
      ['bsteps', 'ขั้นตอนของ boost'],
      // API 136: แถบ Evaluation [{ at, by, act: ok | edit | undo, note, sid }] (JSON · sid ว่าง = แผนแรก) · เขียนผ่าน evalAct เท่านั้น
      ['evNote', 'Evaluation หมายเหตุ'],
      // API 156: ชื่อแผน (ชื่อใน TPS) ของแต่ละแผน { sid: ชื่อ } (JSON · sid ว่าง = แผนแรก · p2… / boost = แผนย่อย) · เขียนผ่าน planNameCase เท่านั้น
      ['pname', 'ชื่อแผน'],
      // API 173: Note ของ MP (แถบ Planning คอลัมน์ Note (MP) · ดอกจันแดงหลังชื่อในแถบห้องฉาย) · เขียนผ่าน mpNoteCase เท่านั้น
      ['mpNote', 'Note (MP)'],
      // เวลานัดฉายใน Mosaiq (HH:MM) ช่องหน้า HN ในตารางวันฉาย · เขียนผ่าน timeCase เท่านั้น
      ['mqt', 'Mosaiq Time'],
      // เพิ่ม fraction (บันทึกที่ fraction สุดท้ายของคอร์ส) [{date, n, reason, by, at}] (JSON) · ฉายต่อจากวันสุดท้าย · เขียนผ่าน addFxCase เท่านั้น
      ['fxadd', 'เพิ่ม fraction'],
      // API 164: Verify image ล่วงหน้า {วันที่: "CB2,KV" / "0"} (JSON) · เขียนผ่าน fxImgPlanCase เท่านั้น
      ['imgplan', 'Verify image ล่วงหน้า'],
      // งานวางแผนใหม่ที่ระบบสร้างให้ MP คนเดิม (Re-CT, ย้ายห้อง ฯลฯ) { of: id ของเคสเดิม, date, kind, label, reason } (JSON) · เขียนผ่าน replanCase เท่านั้น
      ['replan', 'งานวางแผนใหม่ (จาก)'],
      // วิธีแจก (how): auto · manual · follow · replan (งานวางแผนใหม่) · direct = ผู้ป่วยที่เพิ่มในแถบห้องฉาย ไม่แจกงานให้ MP (courseAdd)
      ['type', 'Type'], ['hn', 'HN'], ['name', 'Name'],
      ['icd', 'ICD-10'], ['dx', 'Diagnosis'], ['doc', 'Doc'], ['aim', 'Aim'], ['tech', 'Technique'], ['room', 'ห้องฉาย'],
      ['dpf', 'Dose/fx (Gy)'], ['fx', 'Fx'], ['rx', 'Prescription (Gy)'], ['freq', 'ความถี่'], ['area', 'บริเวณที่ฉาย'],
      ['sites', 'บริเวณเพิ่มเติม'],   // ฉายหลายที่: บริเวณที่ 2 เป็นต้นไป [{area, dpf, fx, freq}] (JSON)
      ['batch', 'ชุด'], ['note', 'Note'],
      ['created', 'Created'], ['updated', 'Updated'],
      ['rev', 'แก้ไขล่าสุด (ระบบ)'],   // = REV_HEAD
    ],
  },
  logs: {
    sheet: 'Logs',
    fields: [
      ['id', 'id'], ['kind', 'ประเภท'], ['date', 'Date'], ['mp', 'MP'], ['hn', 'HN'], ['name', 'Name'],
      ['caseId', 'เคส (id)'], ['title', 'กิจกรรม'], ['min', 'เวลา'], ['k', 'k'], ['note', 'Note'],
      ['created', 'Created'], ['updated', 'Updated'],
      ['src', 'ที่มา'],   // brachy:<รหัสนัด>:plan|rc = ดึงจากระบบนัด Brachytherapy (ว่าง = บันทึกเอง)
      ['rev', 'แก้ไขล่าสุด (ระบบ)'],   // = REV_HEAD
    ],
  },
  leaves: {
    sheet: 'Leaves',
    fields: [['id', 'id'], ['mp', 'MP'], ['from', 'ตั้งแต่'], ['to', 'ถึง'], ['note', 'Note'], ['created', 'Created'], ['updated', 'Updated'],
      ['ltype', 'ประเภทใบลา'],   // API 116: ลาพักผ่อน / ลาป่วย / ลากิจ / ลาคลอดบุตร … (ใบลา · ว่าง = ลาพักผ่อน)
      ['kind', 'ประเภทการลา']],   // API 186: off = วันไม่รับเคส (ไม่ใช่วันลา · คิวที่ถึงข้ามไปก่อน คนถัดไปรับแทน แล้วคืนคิวให้) · ว่าง = ลา (คิวที่ถึงเสียไป)
  },
  // ปฏิทินแผนก (API 79): กิจกรรมของแผนก · เพิ่มใหม่ไม่ต้องใช้ PIN · แก้ / ลบต้องยืนยัน PIN
  events: {
    sheet: 'DeptEvents',
    fields: [['id', 'id'], ['title', 'กิจกรรม'], ['from', 'ตั้งแต่'], ['to', 'ถึง'], ['note', 'รายละเอียด'], ['by', 'บันทึกโดย'], ['created', 'Created'], ['updated', 'Updated']],
  },
  // ผู้ปฏิบัติงานประจำวันในตารางวันฉาย: id = วันที่|ห้อง · RTT / RA = ชื่อคั่นด้วยจุลภาค · เขียนผ่าน dutyDay เท่านั้น
  duty: {
    sheet: 'Duty',
    fields: [['id', 'id'], ['date', 'วันที่'], ['room', 'ห้องฉาย'], ['rtt', 'RTT'], ['ra', 'RA'], ['qc', 'QC'], ['by', 'บันทึกโดย'], ['at', 'บันทึกเมื่อ']],
  },
  // แถบ CT-SIM: ผู้ป่วยที่ทำ CT จำลองการฉาย แยกเครื่อง (ct = รหัสเครื่องใน ตั้งค่า) · ข้อมูลแบบฟอร์มแจกเคส + อุปกรณ์ในห้อง CT
  // send = ส่งให้แถบงาน · took = id ของเคสที่ MP แจกจากรายการนี้ (หรือ skip = ไม่ต้องแจก) · เขียนผ่าน ctSave / ctMark / addCases เท่านั้น
  ctsim: {
    sheet: 'CTSim',
    fields: [
      ['id', 'id'], ['ct', 'เครื่อง CT'], ['date', 'วันที่'], ['hn', 'HN'], ['name', 'Name'],
      ['organ', 'Organ'], ['mask', 'Mask'], ['bite', 'bitelock'], ['cm', 'CM'], ['coil', 'Coil'], ['ydev', 'Y'], ['inj', 'Syring Injector'], ['nss', 'Normal Saline'], ['syr', 'Syring 50cc'],
      ['doc', 'แพทย์'], ['pstat', 'สถานะ'], ['hdr', 'HDR'], ['crad', 'C-RAD'], ['note', 'Note'], ['research', 'เคสวิจัย'],
      ['cats', 'เทคนิค'], ['type', 'Type'], ['aim', 'Aim'], ['room', 'ห้องฉาย'], ['tech', 'Technique'], ['area', 'บริเวณที่ฉาย'],
      ['dpf', 'Dose/fx (Gy)'], ['fx', 'Fx'], ['rx', 'Prescription (Gy)'], ['freq', 'ความถี่'], ['sim', 'Start RT'], ['icd', 'ICD-10'], ['dx', 'Diagnosis'], ['extra', 'หัวข้อเพิ่มเติม'],
      ['ctcm', 'CT (CM / Non-CM)'], ['special', 'เทคนิคพิเศษ'],   // API 49 · เหมือนฟอร์มลงนัด (ชีตเดิม: เพิ่มคอลัมน์ท้ายให้เอง)
      ['send', 'ส่งแถบงาน'], ['took', 'แจกเคสแล้ว (id)'], ['tookBy', 'แจกเคสโดย'], ['tookAt', 'แจกเคสเมื่อ'],
      ['by', 'บันทึกโดย'], ['created', 'Created'], ['updated', 'Updated'],
      ['cdone', 'Contour เสร็จ'], ['cdBy', 'Contour เสร็จโดย'],
      ['img', 'ตัดดูภาพ'],   // API 168: YES = ตัดดูภาพ (ไม่ลงนัด ไม่ส่งแพทย์ / ฟิสิกส์ · นับคะแนน P4P ของห้อง CT) · ชีตเดิม: เพิ่มคอลัมน์ท้ายให้เอง
      ['cnAct', 'Contouring: Re-CT / Cancel'], ['cnNote', 'Contouring: หมายเหตุ'],   // API 121: เขียนผ่าน ctContourAct เท่านั้น   // API 118: แถบ Contouring (เขียนผ่าน ctContour เท่านั้น)
    ],
  },
  // แถบลงทะเบียน: ผู้ป่วยที่ลงทะเบียน (HN ไม่ซ้ำ · HN คำนำหน้า ชื่อ-สกุล บังคับตาม ตั้งค่า → ลงทะเบียน) · birth = วันเกิด (YYYY-MM-DD) · sex = เพศ (ตัวเลือก Gender ของใบสั่ง)
  // แถบลงนัดดึงไปใช้ (ชื่อ อายุ เพศ แพทย์ Diag) · เขียนผ่าน regSave / regRemove เท่านั้น · รุ่น 2026-10-30.1 เก็บชื่อและสกุลแยกคอลัมน์ (อ่านใน regRows_)
  reg: {
    sheet: 'Registry',
    fields: [
      ['id', 'id'], ['hn', 'HN'], ['title', 'คำนำหน้า'], ['name', 'ชื่อ-สกุล'], ['sex', 'เพศ'], ['birth', 'วันเกิด'], ['phone', 'เบอร์โทร'], ['right', 'สิทธิการรักษา'],
      ['doc', 'แพทย์'], ['icd', 'ICD-10'], ['dx', 'Diagnosis'], ['note', 'Note'], ['by', 'บันทึกโดย'], ['created', 'Created'], ['updated', 'Updated'],
      // API 63 (ตามรายงาน Consult จาก HIS): วันที่รับ Consult · วันที่นัดมา (YYYY-MM-DD) · ช่องทาง · ส่งตัวจาก (โรงพยาบาลต้นทาง) · ICD-10 อื่น (รหัสที่เหลือ คั่นด้วย , ) · ชีตเดิม: เพิ่มคอลัมน์ท้ายให้เอง
      ['consult', 'วันที่รับ Consult'], ['visit', 'วันที่นัดมา'], ['chan', 'ช่องทาง'], ['refer', 'ส่งตัวจาก'], ['icds', 'ICD-10 อื่น'],
      ['prov', 'จังหวัด'], ['provNote', 'ประเทศ / หมายเหตุ (ต่างชาติ)'],   // API 211 (PV1): จังหวัดที่อยู่ · ต่างชาติ = ประเทศ / หมายเหตุ · ชีตเดิม: เพิ่มคอลัมน์ท้ายให้เอง
      ['alert', 'ข้อควรระวัง'],   // API 231 (PR1): เขียนผ่าน ptreqDecide เท่านั้น (ฟอร์มลงทะเบียนไม่แตะ)
      ['rev', 'แก้ไขล่าสุด (ระบบ)'],   // = REV_HEAD (รุ่น 2026-11-10.3): ลงทะเบียน/แก้แล้วหน้าเว็บอื่นรับเฉพาะแถวนั้น ไม่โหลดผู้ป่วยทั้งหมดใหม่
    ],
  },
  // แถบนัดคิวใส่แร่: นัดใส่แร่หนึ่งแถวต่อหนึ่ง Fraction (course = คอร์สเดียวกัน) · status = นัดแล้ว / มาตามนัด / ยกเลิก · mp / rc = รหัสนักฟิสิกส์ที่ลงชื่อ · rtt = ชื่อ RTT
  // hist = ประวัติการแก้ไข (JSON) · src = bq:<รหัสนัดเดิม> เมื่อนำเข้าจากระบบนัดคิวใส่แร่เดิม · เขียนผ่าน bqCreate / bqEdit / bqCancel / bqImport เท่านั้น
  bq: {
    sheet: 'BrachyQueue',
    fields: [
      ['id', 'id'], ['course', 'คอร์ส'], ['date', 'วันที่นัด'], ['hn', 'HN'], ['name', 'ชื่อ-สกุล'], ['doc', 'แพทย์'], ['tech', 'รูปแบบการใส่'],
      ['fx', 'Fx'], ['total', 'จำนวน Fx'], ['note', 'หมายเหตุ'], ['status', 'สถานะ'], ['mp', 'MP'], ['rc', 'RC'],
      ['hist', 'ประวัติการแก้ไข (JSON)'], ['src', 'ที่มา'], ['by', 'ลงนัดโดย'], ['created', 'Created'], ['editedBy', 'แก้ไขโดย'], ['updated', 'Updated'], ['rtt', 'RTT'],
      ['ct', 'CT'], ['ctRoom', 'ห้อง CT'], ['us', 'Ultrasound'],
      ['chk', 'ตรวจสอบแล้ว'], ['chkBy', 'ตรวจสอบโดย'],   // API 75: ปุ่มตรวจสอบแล้ว (bqCheck)
      ['cn', 'Contour HDR (JSON)'], ['ev', 'ประเมินแผน HDR (JSON)'],   // API 148: bqHdr
      ['sod', 'Standing order (JSON)'], ['soVer', 'ฉบับ Standing order (JSON)'],   // API 237: เฉพาะนัดแรกของคอร์สที่ลงตั้งแต่รุ่นนี้ (soOpen_)
    ],
  },
  // แถบลงนัด: นัดทำ CT-Sim (date) และ Start RT ของผู้ป่วย · CT = CM / Non-CM · special = เทคนิคพิเศษ (SRS, SRT, SBRT, DIBH คั่นด้วยจุลภาค)
  // took = id ของรายการ CT-SIM ที่ลงจากนัดนี้ (หรือ skip = ไม่มาทำ CT) · เขียนผ่าน apptSave / apptMark / ctSave เท่านั้น
  appt: {
    sheet: 'Appts',
    fields: [
      ['id', 'id'], ['date', 'นัด CT-Sim'], ['hn', 'HN'], ['name', 'Name'], ['cm', 'CT'], ['special', 'เทคนิคพิเศษ'],
      ['dpf', 'Dose/fx (Gy)'], ['fx', 'Fx'], ['rx', 'Prescription (Gy)'], ['freq', 'ความถี่'], ['sim', 'Start RT'], ['ct', 'เครื่อง CT'], ['room', 'ห้องฉาย'],
      ['doc', 'แพทย์'], ['icd', 'ICD-10'], ['dx', 'Diagnosis'], ['note', 'Note'],
      ['order', 'ใบสั่ง CT Sim (JSON)'],
      ['took', 'ลง CT-SIM แล้ว (id)'], ['tookBy', 'ลง CT-SIM โดย'], ['tookAt', 'ลง CT-SIM เมื่อ'],
      ['by', 'บันทึกโดย'], ['created', 'Created'], ['updated', 'Updated'],
      ['nurse', 'Nurse ยืนยัน'], ['nurseBy', 'Nurse โดย'],   // API 86: Nurse ยืนยัน CT Order (nurseMark)
    ],
  },
  // แถบ RTT/RA Jobs: ภาระงานรายเดือนของแต่ละคน (id = ชื่อไม่มีคำนำหน้า|YYYY-MM) · งานห้องฉาย/CT ระบบคำนวณจากผู้ปฏิบัติงานประจำวัน
  // เก็บเฉพาะช่องที่กรอกเองหรือแก้ (cells = { แถวในแบบฟอร์ม: { วันที่: ค่า } }) · วันลา · ตำแหน่ง/แต้มประกันของเดือนนั้น · เขียนผ่าน jobsSave เท่านั้น
  jobs: {
    sheet: 'Jobs',
    fields: [
      ['id', 'id'], ['ym', 'เดือน'], ['who', 'ชื่อ'], ['user', 'บัญชี'], ['kind', 'แบบฟอร์ม'], ['prof', 'ตำแหน่ง (JSON)'],
      ['cells', 'ช่องที่กรอก/แก้ (JSON)'], ['leaves', 'วันลา (JSON)'], ['by', 'บันทึกโดย'], ['updated', 'Updated'],
    ],
  },
  // Vac-Lok (API 48): การใช้ Vac-Lok หนึ่งแถวต่อครั้ง (no = เลข Vac-Lok · ผูกกับผู้ป่วยด้วย HN) · off = วัน Off (ว่าง = ตามการฉายของผู้ป่วย) · hold = Hold RT
  // ctId = รายการ CT-SIM ที่เลือก Vac-Lok (ฟอร์ม CT-SIM) · src = ctsim / manual / vac:<เลข>|<HN>|<วันทำ CT> (นำเข้าจากชีตเดิม) · เขียนผ่าน vacSave / vacRemove / vacImport / ctSave เท่านั้น
  // คำขอแก้การตั้งค่าของแอดมินรอง: หนึ่งแถวต่อหนึ่งส่วน (คีย์ของ Config) · req = เลขคำขอ · status pending | approved | rejected | cancelled
  // เขียนผ่าน cfgPropose / cfgDecide เท่านั้น · อนุมัติแล้วค่าในคำขอแทนส่วนนั้นของ Config ทั้งส่วน
  cfgreq: {
    sheet: 'ConfigRequests',
    fields: [
      ['id', 'id'], ['req', 'คำขอ'], ['key', 'ส่วน (คีย์)'], ['value', 'ค่าใหม่ (JSON)'], ['base', 'ค่าตอนส่ง (JSON)'], ['note', 'หมายเหตุ'],
      ['by', 'ผู้ขอ'], ['byUser', 'บัญชีผู้ขอ'], ['at', 'เวลาที่ขอ'], ['status', 'สถานะ'], ['decBy', 'ผู้ตัดสิน'], ['decAt', 'เวลาที่ตัดสิน'], ['why', 'เหตุผล'],
    ],
  },
  // นัดที่นำเข้าจากระบบนัดคิวเทคนิคพิเศษ (API 59 · ตั้งค่า → ลงนัด): เฉพาะนัดที่ HN มีในระบบนี้ · เขียนผ่าน spqSync_ เท่านั้น (เขียนทับทั้งแท็บเมื่อข้อมูลเปลี่ยน)
  // cbct = วันทำ CBCT (ระหว่างฉาย + ก่อนเริ่มฉาย) คั่นด้วยจุลภาค · ปฏิทิน Start RT จับคู่กับนัด / เคสด้วย HN และช่วงวันฉาย แล้วนับวันทำ CBCT เป็นผู้ป่วยใหม่
  spq: {
    sheet: 'SpecialQueue',
    fields: [
      ['id', 'id'], ['hn', 'HN'], ['tech', 'เทคนิค'], ['site', 'ตำแหน่งที่ฉาย'], ['fx', 'จำนวนครั้ง'], ['freq', 'ความถี่'],
      ['start', 'วันเริ่มฉาย'], ['end', 'วันสิ้นสุดการฉาย'], ['cbct', 'วันทำ CBCT'], ['pattern', 'รูปแบบ CBCT'],
    ],
  },
  vac: {
    sheet: 'VacLok',
    fields: [
      ['id', 'id'], ['no', 'Vac-Lok No.'], ['hn', 'HN'], ['name', 'Name'], ['room', 'ห้องฉาย'], ['ct', 'วันทำ CT'], ['off', 'Off'], ['hold', 'Hold RT'],
      ['note', 'Note'], ['ctId', 'CT-SIM (id)'], ['src', 'ที่มา'], ['by', 'บันทึกโดย'], ['created', 'Created'], ['updated', 'Updated'],
    ],
  },
};
// ที่เก็บถาวรของแถบลงทะเบียน (API 61): ผู้ป่วยที่ลงทะเบียน/แก้ล่าสุดเกิน N ปี และไม่มีรายการในแถบอื่นตั้งแต่นั้น · ช่องเดียวกับ Registry + เวลาที่ย้าย
// เขียนผ่าน regArchive_ / regMoveBack_ เท่านั้น · หน้าเว็บไม่โหลด (ค้นผ่าน regFind)
// แถบแจกงานแพทย์ (API 62): ผู้ป่วยหนึ่งคนต่อหนึ่งแถว ใช้แค่ HN และชื่อ · doc = แพทย์ที่ได้ · how = auto (ตามคิว) | manual (เลือกเอง) · date = วันที่แจก
// st = '' รอลงนัด (แถบลงนัด จัดกลุ่มตามแพทย์ · ลงนัด HN นี้ตั้งแต่วันที่แจก = ลงนัดแล้ว) | skip = ไม่ต้องลงนัด · เขียนผ่าน dqAdd / dqEdit / dqRemove เท่านั้น
TABLES.dq = {
  sheet: 'DocQueue',
  fields: [
    ['id', 'id'], ['hn', 'HN'], ['name', 'Name'], ['doc', 'แพทย์'], ['how', 'วิธีแจก'], ['date', 'วันที่แจก'], ['st', 'สถานะ'], ['note', 'Note'],
    ['by', 'แจกโดย'], ['created', 'Created'], ['updated', 'Updated'],
    ['rev', 'แก้ไขล่าสุด (ระบบ)'],   // = REV_HEAD
    // API 64 ดึงจากรายงาน Consult ของ HIS (how = import · src = his · date = วันที่รับ Consult): ไม่นับในคิว ไม่ไปรอลงนัด · ใช้ในสรุปรายเดือนและไฟล์ส่งออก
    ['visit', 'วันที่นัดมา'], ['chan', 'ช่องทาง'], ['refer', 'ส่งตัวจาก'], ['icd', 'ICD10'], ['src', 'ที่มา'],
    // API 73: st = doc (ขอเอกสารเพิ่ม · กลับไปแถบแจกงานแพทย์) | nort (ไม่ RT) · รายละเอียด ใคร เมื่อไร (dqMark) · API 188: notx (No Treatment) · API 197: hdr (ใส่แร่อย่างเดียว)
    ['stNote', 'รายละเอียดสถานะ'], ['stBy', 'สถานะโดย'], ['stAt', 'สถานะเมื่อ'],
    // API 75: แถบย่อยที่แจก · '' = Call center (แถบเดิม · ดึงจากรายงาน HIS) · คิวแพทย์ วันลา เวร S1 และรายงานใช้ร่วมกัน
    // API 76: แถบย่อย ภายใน/Walk in เลือกได้ว่า in = ภายใน | walk = Walk in (รุ่น API 75 เก็บ walk อย่างเดียว)
    ['desk', 'จุดรับเคส'],
    // API 78: Standing order สำหรับผู้ป่วยนัด case call center (JSON ของช่องในแบบฟอร์ม · หน้าเว็บพิมพ์เป็น A4)
    ['so', 'Standing order'],
    // API 84: รับคืนจากแพทย์ (ติ๊กในแถบแจกงานแพทย์ · dqBack) · back = เวลาที่ติ๊ก ('' = ยังไม่รับคืน) · backBy = ผู้ติ๊ก
    ['back', 'รับคืน'], ['backBy', 'รับคืนโดย'],
    // API 86: Nurse ยืนยัน order จาก Call center (หลังแพทย์รับและลงนัด CT+RT) · nurseMark
    ['nurse', 'Nurse ยืนยัน'], ['nurseBy', 'Nurse โดย'],
    // API 180 (8 ธ.ค.): รอเอกสาร · โน้ต / คอมเมนต์ระหว่างห้องตรวจ (side ex) กับแจกงานแพทย์ (side dq) · JSON [{ id, side, by, at, text, ed, edBy }] · dqDocNote · ขอเอกสารใหม่ / ส่งกลับ (dqMark) = ล้าง
    ['stCm', 'โน้ตคำขอเอกสาร'],
    // API 184 (8 ธ.ค.): คำขอเอกสารที่ได้เอกสารแล้ว (dqMark st got) · JSON [{ t, by, at, gBy, gAt }] 5 รายการล่าสุด · หน้าเว็บแสดงในช่องความเห็นแพทย์ของใบ Standing order
    ['stOld', 'คำขอเอกสารที่ได้แล้ว'],
    // API 189 (10 ธ.ค.): แถบลงทะเบียน → Standing order · ดาวน์โหลดใบ (dqSoDl) · soDl = เวลาล่าสุด · soDlF = ชนิดไฟล์ที่เคยดาวน์โหลด (pdf,jpg)
    ['soDl', 'ดาวน์โหลด Standing order'], ['soDlBy', 'ดาวน์โหลดโดย'], ['soDlF', 'ไฟล์ที่ดาวน์โหลด'],
    // API 226 (23 ธ.ค.): สำเนาใบ Standing order แยกฉบับ · JSON [{ n, k: doc | ok, at, by, nurse, nurseBy, doc, so, req, ap, au, dx, sex, age, docN, dz, off, offBy }] (soVerAdd_)
    ['soVer', 'ฉบับ Standing order (JSON)'],
  ],
};
// API 86 (18 พ.ย.): พบแพทย์วันนี้ (แถบห้องฉาย) · id = วันที่|ห้อง · docs = รหัสแพทย์คั่นด้วยจุลภาค · เขียนผ่าน seeSave
TABLES.see = {
  sheet: 'DocSee',
  fields: [['id', 'id'], ['date', 'วันที่'], ['room', 'ห้องฉาย'], ['docs', 'แพทย์'], ['by', 'บันทึกโดย'], ['at', 'บันทึกเมื่อ']],
};
// API 91 (18 พ.ย.): RO Jobs → P4P แพทย์ (แบบเก็บภาระงานรายบุคคล) · id = รหัสแพทย์|YYYY-MM · เก็บเฉพาะช่องที่กรอก/แก้ (cells = { แถวในแบบฟอร์ม: { วันที่: ค่า } })
// prof = ตำแหน่ง แต้มประกัน แต้ม/นาที ของเดือนนั้น (หัวไฟล์ Excel) · เขียนผ่าน roJobsSave เท่านั้น
TABLES.roJobs = {
  sheet: 'RoJobs',
  fields: [['id', 'id'], ['ym', 'เดือน'], ['doc', 'แพทย์'], ['name', 'ชื่อ'], ['prof', 'ตำแหน่ง (JSON)'], ['cells', 'ช่องที่กรอก/แก้ (JSON)'], ['by', 'บันทึกโดย'], ['updated', 'Updated']],
};
// API 90 (18 พ.ย.): พบแพทย์นอกตารางนัด (แถบ Nurse → นัดพบแพทย์) · ไปรอที่ ห้องตรวจ → ระหว่างฉาย ตามแพทย์ที่เลือก · seen = เวลาที่แพทย์กดพบแล้ว
TABLES.visit = {
  sheet: 'DocVisit',
  fields: [['id', 'id'], ['date', 'วันที่'], ['hn', 'HN'], ['name', 'Name'], ['doc', 'แพทย์'], ['note', 'Note'], ['by', 'บันทึกโดย'], ['at', 'บันทึกเมื่อ'], ['seen', 'พบแพทย์แล้ว'], ['seenBy', 'พบแพทย์โดย']],
};
// API 94 (19 พ.ย.): แถบ Nurse · kind = mv (เลื่อนนัด: ติ๊ก "เลื่อนนัดแจ้งพยาบาล" ใต้ช่องวันที่ · what = ct | sim | bq · from → to)
// | att (นัดวันนี้: what = ct | sim · date = วันนัด · status = came | noshow) · mv status = told (แจ้งผู้ป่วยแล้ว) | fail (ติดต่อไม่ได้ · tries = จำนวนครั้ง)
TABLES.ncall = {
  sheet: 'NurseCall',
  fields: [['id', 'id'], ['kind', 'ชนิด'], ['what', 'นัด'], ['ref', 'รายการ (id)'], ['hn', 'HN'], ['name', 'Name'], ['doc', 'แพทย์'], ['from', 'วันเดิม'], ['to', 'วันใหม่'], ['date', 'วันนัด'],
    ['status', 'สถานะ'], ['tries', 'ติดต่อไม่ได้ (ครั้ง)'], ['note', 'Note'], ['by', 'บันทึกโดย'], ['at', 'บันทึกเมื่อ'], ['nBy', 'พยาบาล'], ['nAt', 'พยาบาลบันทึกเมื่อ'],
    ['why', 'สาเหตุไม่มา'],   // API 176: mv แจ้งผู้ป่วยแล้ว = date (นัดวันที่ที่ตกลงกับผู้ป่วย) หรือ why (ไม่มา + สาเหตุ)
    ['tBy', 'แจ้งผู้ป่วยโดย'], ['tAt', 'แจ้งผู้ป่วยเมื่อ']],   // API 181: att ไม่มาตามนัด · ผลการแจ้งผู้ป่วย (ncallNsTell) = to (นัดวันที่ที่ตกลง) หรือ why · tries = ติดต่อไม่ได้ · tBy / tAt = ผู้แจ้ง
};
// API 100 (20 พ.ย.): สถานะเครื่อง · หนึ่งแถว = หนึ่งช่วงสถานะของเครื่อง: from (เริ่ม) → to (สิ้นสุด = เวลาเริ่มของสถานะถัดไป · ว่าง = สถานะปัจจุบัน)
// status = ready (พร้อมใช้) | qc | part (ใช้ได้บางส่วน) | down (เครื่องเสีย) | repair (กำลังซ่อม) | test (ทดสอบหลังซ่อม) | pm | sys (ระบบสนับสนุนล่ม) | qaw / qam / qaa (API 198: QA Weekly / Monthly / Annual) · wait = ผู้ป่วยของห้องที่ยังไม่ได้ฉายตอนตั้งสถานะ
TABLES.mlog = {
  sheet: 'MachineLog',
  fields: [['id', 'id'], ['machine', 'เครื่อง'], ['status', 'สถานะ'], ['from', 'เริ่ม'], ['to', 'สิ้นสุด'], ['cat', 'หมวดอาการ'], ['note', 'Note'], ['eta', 'คาดว่าเสร็จ'], ['wait', 'ผู้ป่วยรอฉาย (คน)'],
    ['by', 'บันทึกโดย'], ['role', 'ตำแหน่ง'], ['at', 'บันทึกเมื่อ'], ['editBy', 'แก้โดย'], ['editAt', 'แก้เมื่อ'], ['energy', 'พลังงาน'], ['qa', 'ผล QA']],   // energy (API 103): พลังงานที่เกิด Interrupt · qa (API 198): JSON [[รายการตรวจ, 0 ยังไม่ตรวจ | 1 ผ่าน | 2 ไม่ผ่าน | 3 N/A], ...] ของช่วง QA
};
// API 109 (21 พ.ย.): ประกาศ · หนึ่งแถว = หนึ่งประกาศ · roles = อาชีพที่แจ้ง (คั่นด้วยจุลภาค) · level = normal | urgent · until = แสดงถึงวันที่
// acks = JSON { อาชีพ: { by, user, at } } (คนแรกของอาชีพที่กดรับทราบ = ประกาศหายจากทุกคนในอาชีพนั้น) · ยกเลิก = cancelBy / cancelAt · เขียนผ่าน notifyAdd / notifyAck / notifyCancel
TABLES.notify = {
  sheet: 'Notices',
  fields: [['id', 'id'], ['text', 'ข้อความ'], ['roles', 'ถึงอาชีพ'], ['level', 'ระดับ'], ['until', 'แสดงถึง'], ['by', 'ส่งโดย'], ['byUser', 'บัญชีผู้ส่ง'], ['at', 'ส่งเมื่อ'],
    ['acks', 'รับทราบ (JSON)'], ['cancelBy', 'ยกเลิกโดย'], ['cancelAt', 'ยกเลิกเมื่อ'],
    ['kind', 'ประเภท'], ['hn', 'HN'], ['pname', 'ชื่อผู้ป่วย'], ['from', 'เริ่มแสดง'], ['tgAt', 'ส่ง Telegram (ตั้งเวลา)'], ['doc', 'แพทย์']],   // API 151: doc = ตัวย่อแพทย์ของผู้ป่วย (ประกาศผู้ป่วย / HDR)   // API 150: from = ตั้งเวลา (ว่าง = แสดงทันที) · tgAt = ส่ง Telegram ของประกาศตั้งเวลาแล้วเมื่อ · API 110: ประเภท patient (ผู้ป่วย) | general (ทั่วไป) · API 111: brachy (HDR ส่งภาพแล้ว · ระบบสร้างเอง) · ชีตเดิมได้คอลัมน์เพิ่มเองตอนบันทึก
};
// API 116 (23 พ.ย.): ใบลา · หัวหน้างานกด "รับทราบ" = ตรา "รับทราบแล้ว" ข้างชื่อผู้ลาในใบลา · หนึ่งแถวต่อหนึ่งวันลา
// id = src|key · src: mp (Leaves · key = id) · ro (DocLeaves · key = id) · rtt (วันลาในแบบฟอร์ม RTT/RA Jobs · key = ชื่อ|ตั้งแต่|ถึง|ประเภท)
// from / to / type = วันลา ณ ตอนกด (แก้วันลาภายหลัง = ตราไม่ขึ้น ต้องกดใหม่) · เอาออก = ล้าง by / at · เขียนผ่าน leaveAck เท่านั้น
// API 124 (24 พ.ย.): ข้อความส่วนตัว · หนึ่งแถวต่อผู้รับ · to / from = บัญชี (ชื่อผู้ใช้หรืออีเมล ตัวเล็ก) · kind: msg | leave (ขอรับทราบใบลา) | ack (รับทราบแล้ว)
// ref = วันลาที่เกี่ยว (src|id) · read = อ่านเมื่อ · mail = sent | ข้อความผิดพลาด · ส่งให้เฉพาะผู้รับ / ผู้ส่ง (ไม่ผ่านสำเนาตารางที่ทุกคนได้)
TABLES.inbox = {
  sheet: 'Inbox',
  fields: [['id', 'id'], ['to', 'ถึงบัญชี'], ['toName', 'ถึง'], ['from', 'จากบัญชี'], ['fromName', 'จาก'], ['kind', 'ประเภท'], ['title', 'เรื่อง'], ['text', 'ข้อความ'],
    ['ref', 'อ้างอิง'], ['at', 'ส่งเมื่อ'], ['read', 'อ่านเมื่อ'], ['mail', 'อีเมล']],
};
TABLES.lvack = {
  sheet: 'LeaveAck',
  fields: [['id', 'id'], ['src', 'ที่มา'], ['key', 'วันลา'], ['who', 'ผู้ลา'], ['team', 'ทีม'], ['from', 'ตั้งแต่'], ['to', 'ถึง'], ['type', 'ประเภท'],
    ['by', 'รับทราบโดย'], ['user', 'บัญชี'], ['at', 'รับทราบเมื่อ'],
    ['reason', 'เหตุผลขอยกเลิก'], ['ref', 'อ้างอิง'], ['dec', 'ผลขอยกเลิก'], ['decBy', 'ผู้พิจารณา'], ['decAt', 'พิจารณาเมื่อ']],   // API 128: แถว can|… = ขอยกเลิกวันลา (by / user / at = ผู้ขอ)
};
// API 146 (26 พ.ย.): Treatment Order (รังสีระยะไกล) · หนึ่งแถวต่อรายการ CT-SIM (id = id ของรายการ CT-SIM) · เขียนผ่าน txOrder เท่านั้น
// clin / tv / rx / con / dlv / plan / notes = JSON · ver = เวอร์ชัน Rx (แก้ Rx หลังลงนาม = เวอร์ชันใหม่ ต้องลงนามใหม่) · rxAt = แพทย์ลงนาม Rx · rttAt = RTT รับทราบ
TABLES.hdro = {   // API 148: HDR Order (hdrOrder)
  sheet: 'HdrOrders',
  fields: [['id', 'id'], ['hn', 'HN'], ['name', 'Name'], ['date', 'วันใส่แร่'], ['doc', 'แพทย์'], ['f', 'ข้อมูลใบสั่ง (JSON)'], ['sig', 'ลงนาม (JSON)'], ['by', 'แก้ล่าสุดโดย'], ['at', 'แก้ล่าสุดเมื่อ']],
};
TABLES.txo = {
  sheet: 'TxOrders',
  fields: [['id', 'id'], ['hn', 'HN'], ['name', 'Name'], ['ctDate', 'วัน CT-Sim'], ['doc', 'แพทย์'], ['form', 'แบบใบสั่ง'], ['ver', 'เวอร์ชัน Rx'],
    ['clin', 'ข้อมูลคลินิก'], ['tv', 'Target / Contour'], ['rx', 'Prescription'], ['con', 'Dose constraint'], ['dlv', 'คำสั่งการฉาย'], ['plan', 'การวางแผน (MP)'], ['notes', 'Note'],
    ['rxBy', 'Rx ลงนามโดย'], ['rxUser', 'บัญชีผู้ลงนาม Rx'], ['rxAt', 'Rx ลงนามเมื่อ'], ['rttBy', 'RTT รับทราบโดย'], ['rttAt', 'RTT รับทราบเมื่อ'], ['by', 'แก้ล่าสุดโดย'], ['at', 'แก้ล่าสุดเมื่อ']],
};
// API 145 (26 พ.ย.): Chart check (TG-275) · หนึ่งแถวต่อการตรวจหนึ่งครั้ง · id = เคส|ช่วง (weekly = เคส|weekly|fx ที่ตรวจ) · เขียนผ่าน chartCheck เท่านั้น
// items = JSON { รหัสข้อ: { a: ok | bad | na, n: หมายเหตุ } } · issues = จำนวนข้อที่พบปัญหา · ยกเลิก = undo / undoBy (แถวยังอยู่ · ลงชื่อใหม่ที่ id เดิมได้)
TABLES.cck = {
  sheet: 'ChartChecks',
  fields: [['id', 'id'], ['case', 'เคส'], ['hn', 'HN'], ['name', 'Name'], ['type', 'ช่วงที่ตรวจ'], ['fx', 'Fx ที่ตรวจ'], ['total', 'Fx ทั้งหมด'], ['items', 'รายการตรวจ'],
    ['issues', 'พบปัญหา (ข้อ)'], ['note', 'หมายเหตุ'], ['by', 'ตรวจโดย'], ['user', 'บัญชี'], ['at', 'ตรวจเมื่อ'], ['undo', 'ยกเลิกเมื่อ'], ['undoBy', 'ยกเลิกโดย']],
};
// API 231 (PR1 · 24 ธ.ค.): คำขอแก้ข้อมูลในแถบทะเบียนประวัติผู้ป่วย · kind base (ประวัติพื้นฐาน · ref = id ในแถบลงทะเบียน) | co (คอร์สฉายรังสี · ref = id เคส)
// | bq (คอร์สใส่แร่ · ref = course) | ext (ประวัติการรักษาจากที่อื่น · อนุมัติแล้ว = แสดงในประวัติการรักษา) · changes = JSON [{ k, from, to, was }]
// status pending | approved | rejected | cancelled · เขียนผ่าน ptreqSave / ptreqDecide เท่านั้น
TABLES.ptreq = {
  sheet: 'PatientRequests',
  fields: [['id', 'id'], ['hn', 'HN'], ['name', 'Name'], ['kind', 'ประเภท'], ['ref', 'รายการที่แก้ (id)'], ['title', 'หัวข้อ'], ['changes', 'การแก้ไข (JSON)'], ['why', 'เหตุผล'],
    ['by', 'ผู้ขอ'], ['byUser', 'บัญชีผู้ขอ'], ['at', 'ขอเมื่อ'], ['status', 'สถานะ'], ['decBy', 'ผู้ตรวจ'], ['decUser', 'บัญชีผู้ตรวจ'], ['decAt', 'ตรวจเมื่อ'], ['decWhy', 'เหตุผลของผู้ตรวจ']],
};
// API 178 (5 ธ.ค.): Doctor Note ต่อผู้ป่วย · id = HN (ไม่สนช่องว่างและตัวพิมพ์) · เขียนผ่าน dnoteSave เท่านั้น
// ลบ = ข้อความว่าง (แถวยังอยู่) · hist = ข้อความก่อนหน้า [{ t, by, at }] (JSON · ล่าสุดก่อน · เก็บ 10 รายการ)
TABLES.dnote = {
  sheet: 'DocNotes',
  fields: [['id', 'id'], ['hn', 'HN'], ['text', 'Doctor Note'], ['by', 'บันทึกโดย'], ['user', 'บัญชี'], ['at', 'บันทึกเมื่อ'], ['hist', 'ประวัติ Doctor Note (JSON)']],
};
// API 86: คำสั่งแพทย์ระหว่างฉาย (ห้องตรวจ → ระหว่างฉาย) ต่อเคสต่อวัน · id = วันที่|id เคส · kind = alone (RT Alone) | ccrt
// rt / cmt = continue | hold · src = see (พบแพทย์วันนี้) / hold (Hold RT อยู่) · nurse = เวลาที่พยาบาลยืนยัน · เขียนผ่าน rtdSave / nurseMark
TABLES.rtd = {
  sheet: 'DocOrders',
  fields: [['id', 'id'], ['date', 'วันที่'], ['case', 'เคส'], ['hn', 'HN'], ['name', 'Name'], ['doc', 'แพทย์'], ['room', 'ห้องฉาย'], ['src', 'ที่มา'],
    ['kind', 'ชนิด'], ['rt', 'RT'], ['cmt', 'CMT'], ['note', 'Note'], ['by', 'สั่งโดย'], ['at', 'สั่งเมื่อ'], ['nurse', 'Nurse ยืนยัน'], ['nurseBy', 'Nurse โดย'],
    ['cmtw', 'CMT วันนี้'], ['cmtd', 'วันให้เคมี']],   // API 128: rc = CMT Today (RT→CMT) · cr = CMT Today (CMT→RT) · tmr = CMT วันอื่น · ว่าง = ยืนยันปกติ · API 144: cmtd = วันให้เคมีที่เลือก (tmr · ว่าง = วันทำการถัดไป)
};
// วันลาของแพทย์ (API 62): ลาไม่เสียคิวแจกงานแพทย์ (คนอื่นรับแทน แล้วคืนคิวเมื่อกลับมา) · เขียนผ่าน dqLeaveSave / dqLeaveRemove เท่านั้น
TABLES.dqLeave = {
  sheet: 'DocLeaves',
  fields: [['id', 'id'], ['doc', 'แพทย์'], ['from', 'ตั้งแต่'], ['to', 'ถึง'], ['note', 'Note'], ['by', 'บันทึกโดย'], ['created', 'Created'], ['updated', 'Updated'],
    ['kind', 'ประเภทการลา'], ['assign', 'แจกงานตั้งแต่'],
    ['take', 'รับเคสระหว่างลา'],
    ['ltype', 'ประเภทใบลา']],   // API 116: ลาพักผ่อน / ลาป่วย / ลากิจ … (ใบลา · คนละช่องกับ ประเภทการลา = ลายาว / วันไม่รับเคส)   // API 78 (แถบ RO Jobs → วันลา): yes = ลงวันลาไว้ แต่ยังแจกเคสตามปกติ · ว่าง = ไม่รับเคส (คนอื่นรับแทน แล้วคืนคิว · วันลาเดิมทั้งหมด)   // API 69: kind = long (ลายาว: ไม่แจก ไม่ชดเชย) · ว่าง = ลาปกติ (ชดเชยเมื่อกลับมา) · assign = ลายาวรับเคสได้ตั้งแต่วันนี้
};
// แพทย์เวร S1 รายวัน (API 65 · แถบแจกงานแพทย์ ปุ่ม เวร S1): id = วันที่ · เคส Emergency แจกให้แพทย์เวร S1 ของวันนั้น (ไม่มี = ตามวันในสัปดาห์ใน ตั้งค่า) · เขียนผ่าน dqDutySave เท่านั้น
TABLES.dqDuty = {
  sheet: 'DocDuty',
  fields: [['id', 'id'], ['date', 'วันที่'], ['doc', 'แพทย์เวร S1'], ['by', 'บันทึกโดย'], ['updated', 'Updated']],
};
TABLES.regArch = { sheet: 'RegistryArchive', fields: TABLES.reg.fields.concat([['archAt', 'ย้ายเข้าที่เก็บเมื่อ']]) };
// ใช้เมื่อยังไม่เคยบันทึกการตั้งค่าจากหน้าเว็บ
const DEFAULT_STAFF = ['JR', 'WM', 'NY', 'WS'];
const DEFAULT_DOCTORS = ['SC', 'TA', 'PM', 'TC', 'VS'];   // ตรงกับค่าเริ่มต้นของหน้าเว็บ
const DAY_ROTATE_CATS = ['brachy', 'brachyn', 'p2h', 'hyper'];

/* ---------- หน้าเว็บและเมนู ---------- */

function doGet(e) {
  const p = (e && e.parameter) || {};
  // …/exec?ping=1 ตรวจว่าลิงก์นี้รัน Code.gs รุ่นไหน (ไม่มีข้อมูลผู้ป่วย) ถ้าเห็นหน้าระบบแทน JSON แปลว่ายังเป็นรุ่นเก่า
  if (p.ping) {
    return ContentService.createTextOutput(JSON.stringify({ app: 'medphys-dispatch', codeVersion: CODE_VERSION, api: API_LEVEL,
      lpch: !!lpchUrl_(), page: pageUrl_() ? 'github' : 'file', sheet: sheetSource_(), clean: oldCode_().length === 0, replay: !!replayUrl_() }, null, 1)).setMimeType(ContentService.MimeType.JSON);
  }
  const page = page_(!!p.refresh);
  const lpch = !!lpchUrl_();
  const vars = { MEDPHYS_PAGE_SOURCE: page.source, MEDPHYS_API: API_LEVEL, MEDPHYS_LPCH: lpch ? 1 : 0 };   // API: หน้าเว็บขอข้อมูลแบบย่อได้ตั้งแต่โหลดครั้งแรก · API 174: LPCH = ไม่มี token แสดงช่องเข้าสู่ระบบทันที
  // กดจากปุ่มใน LPCH RO Workspace: บัตรผ่านใช้ได้ครั้งเดียว แลกเป็นการเข้าสู่ระบบที่นี่
  // API 174: หน้าเว็บที่รองรับ (มีคำว่า MEDPHYS_SSO) แลกบัตรผ่านเองพร้อมโหลดข้อมูล (lpchSso) · หน้าเว็บมาถึงเบราว์เซอร์เร็วขึ้น ไม่ต้องรอ LPCH ก่อน
  if (p.sso && lpch && page.html.indexOf('MEDPHYS_SSO') >= 0) vars.MEDPHYS_SSO = String(p.sso).slice(0, 500);
  else if (p.sso && lpch) {
    try { const r = lpchFinish_(lpchCall_({ action: 'ssoRedeem', ticket: String(p.sso) })); vars.MEDPHYS_LPCH_TOKEN = String(r.token); txsLoginLog_(r, 'ปุ่มจาก LPCH RO Workspace'); loginTg_(r, 'ปุ่มจาก LPCH RO Workspace', ''); } catch (err) {
      vars.MEDPHYS_LPCH_ERROR = String(err.message);
    }
  }
  return HtmlService.createHtmlOutput(inject_(page.html, vars, replayTag_()))
    .setTitle(appTitle_())
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

// ค่าให้หน้าเว็บ (window.X = ...) ใส่ไว้ต้น <head>
function replayUrl_() {
  let v = null;
  try { v = PropertiesService.getScriptProperties().getProperty('REPLAY_URL'); } catch (e) { v = null; }
  v = String(v == null || v === '' ? REPLAY_URL : v).trim().split(/[?#]/)[0];
  return /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(v) ? v : '';
}
// สคริปต์ของ RT Hub Replay (โหลดแบบ async · โหลดไม่ได้ = หน้าเว็บทำงานปกติ)
function replayTag_() {
  const u = replayUrl_();
  return u ? '<script>(function(){try{var s=document.createElement("script");s.src=' + JSON.stringify(u) + '+String.fromCharCode(63)+"recorder=1";s.setAttribute("data-user","#acct .who .nm");(document.head||document.documentElement).appendChild(s);}catch(e){}})();</script>' : '';
}
function inject_(html, vars, extra) {
  const tag = '<script>' + Object.keys(vars).map(k => 'window.' + k + ' = ' + JSON.stringify(vars[k]).replace(/</g, '\\u003c') + ';').join('') + '</script>';
  const m = /<head(\s[^>]*)?>/i.exec(html);
  const at = m ? m.index + m[0].length : 0;
  return html.slice(0, at) + tag + (extra || '') + html.slice(at);
}

/* ---------- หน้าเว็บ: GitHub (เก็บไว้ PAGE_CACHE_SECONDS) หรือไฟล์ index ในโปรเจกต์ ---------- */

function pageUrl_() {
  let v = null;
  try { v = PropertiesService.getScriptProperties().getProperty('PAGE_URL'); } catch (e) { v = null; }
  v = String(v == null || v === '' ? PAGE_URL : v).trim();
  return v === '-' ? '' : v;
}

// {html, source: 'github' | 'file' | 'none'} · หน้าเว็บที่ไม่ครบ (ไม่มี </html> ท้ายไฟล์) ไม่ใช้ กันวางไม่ครบแล้วเว็บพัง
function page_(refresh) {
  const complete = h => !!h && /<\/html>\s*$/i.test(h);
  const url = pageUrl_();
  let why = '';
  if (url) {
    const cache = CacheService.getScriptCache();
    let key = 0;
    for (let i = 0; i < url.length; i++) key = (key * 31 + url.charCodeAt(i)) | 0;
    key = 'page' + (key >>> 0).toString(36);
    let html = refresh ? '' : cacheGet_(cache, key);
    if (!complete(html)) {
      try {
        const res = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
        html = res.getResponseCode() === 200 ? res.getContentText('UTF-8') : '';
        if (!html) why = 'GitHub ตอบ HTTP ' + res.getResponseCode();
        else if (!complete(html)) why = 'ไฟล์จาก GitHub ไม่ครบ';
      } catch (e) { html = ''; why = String(e.message || e); }
      if (complete(html)) cachePut_(cache, key, html, PAGE_CACHE_SECONDS);
    }
    if (complete(html)) return { html: html, source: 'github' };
  }
  let local = '';
  try { local = HtmlService.createHtmlOutputFromFile('index').getContent(); } catch (e) { local = ''; }
  if (complete(local)) {
    // โหลดจาก GitHub ไม่ได้ และไฟล์ index ในโปรเจกต์เก่ากว่า Code.gs: แสดงแถบเตือนบนหน้า (ใช้ได้กับหน้าเว็บทุกรุ่น)
    const v = (/const PAGE_VERSION = '([^']+)'/.exec(local) || [])[1] || '';
    if (url && v < CODE_VERSION.slice(0, 10)) local = warnBanner_(local, 'หน้าเว็บนี้เป็นรุ่นเก่า' + (v ? ' (' + v + ')' : '') +
      ' จากไฟล์ index ในโปรเจกต์ เพราะโหลดจาก GitHub ไม่ได้: ' + why +
      ' · เจ้าของไฟล์: เปิด Apps Script เลือกฟังก์ชัน checkSetup แล้วกดเรียกใช้ (อนุญาตการเชื่อมต่อภายนอก) แล้ว Deploy เวอร์ชันใหม่ หรือลบไฟล์ index ออก');
    return { html: local, source: 'file', why: why };
  }
  return { html: '<!doctype html><html><head><meta charset="utf-8"></head><body><p style="font:16px sans-serif;padding:24px">โหลดหน้าเว็บไม่ได้ ตรวจ PAGE_URL ใน Code.gs หรือวางไฟล์ index ให้ครบ (บรรทัดสุดท้ายต้องเป็น &lt;/html&gt;)</p></body></html>', source: 'none' };
}

function warnBanner_(html, text) {
  const div = '<div role="alert" style="margin:0;padding:12px 16px;background:#fdecc8;color:#4a3000;font:14px/1.5 sans-serif;border-bottom:1px solid #e0b860">' +
    String(text).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]) + '</div>';
  const m = /<body(\s[^>]*)?>/i.exec(html);
  return m ? html.slice(0, m.index + m[0].length) + div + html.slice(m.index + m[0].length) : div + html;
}

// แคชเก็บได้ไม่เกิน 100 KB ต่อค่า หน้าเว็บจึงแบ่งเก็บทีละ 30,000 ตัวอักษร (ภาษาไทยใช้ 3 ไบต์ต่อตัว)
function cachePut_(cache, key, text, seconds) {
  const size = 30000, parts = {};
  let n = 0;
  for (let i = 0; i < text.length; i += size) parts[key + '_' + (n++)] = text.slice(i, i + size);
  parts[key + '_n'] = String(n);
  try { cache.putAll(parts, seconds); } catch (e) { /* แคชเต็ม: โหลดใหม่ครั้งหน้า */ }
}

function cacheGet_(cache, key) {
  const n = Number(cache.get(key + '_n') || 0);
  if (!n) return '';
  const keys = [];
  for (let i = 0; i < n; i++) keys.push(key + '_' + i);
  const got = cache.getAll(keys);
  let text = '';
  for (let i = 0; i < n; i++) { if (got[keys[i]] == null) return ''; text += got[keys[i]]; }
  return text;
}

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('ระบบกระจายงาน')
    .addItem('เปิดระบบ', 'openApp')
    .addSeparator()
    .addItem('นำเข้าข้อมูลจากแท็บเดิม', 'importLegacy')
    .addToUi();
}

function openApp() {
  const page = page_(false);
  const html = HtmlService.createHtmlOutput(inject_(page.html, { MEDPHYS_PAGE_SOURCE: page.source, MEDPHYS_SHEET_DIALOG: true })).setWidth(1200).setHeight(820);
  SpreadsheetApp.getUi().showModalDialog(html, appTitle_());
}

// ชื่อแท็บของเบราว์เซอร์ = ชื่อระบบที่แอดมินตั้ง (Config appName) · เก็บในแคช 6 ชั่วโมง บันทึกการตั้งค่าแล้วล้างแคช
// ยังไม่มีชีตข้อมูล: ใช้ชื่อเริ่มต้น (ไม่สร้างชีตตอนเปิดหน้าเว็บ)
function appTitle_() {
  try {
    const cache = CacheService.getScriptCache(), hit = cache.get('appName');
    if (hit) return hit;
    if (!SpreadsheetApp.getActive() && !sheetIdProp_()) return APP_TITLE;
    const cfg = readConfig_(ss_()) || {};
    const name = String(cfg.appName || '').trim().slice(0, 80) || APP_TITLE;
    cache.put('appName', name, 21600);
    return name;
  } catch (e) { return APP_TITLE; }
}

/* ---------- API ที่หน้าเว็บเรียกผ่าน google.script.run ---------- */

// have (API 61 · หน้าเว็บส่งก่อน token): { pack: 1 = ส่งตารางแบบย่อ, v: { ตาราง: รุ่นที่หน้าเว็บมี }, t: { ตาราง: เวลาเซิร์ฟเวอร์ตอนได้ข้อมูลนั้น } }
// ตารางรุ่นเดิม = ไม่อ่านไม่ส่ง (same) · Cases / Logs รุ่นเปลี่ยน = ส่งเฉพาะแถวที่แก้หลังครั้งก่อน (delta) · ไม่มี have = ส่งทั้งหมดแบบเดิม
function getData(a, b) {
  let token = arguments.length >= 2 ? b : a;
  const have = arguments.length >= 2 && a && typeof a === 'object' ? a : null;
  const ss = ss_();
  const config = readConfig_(ss);
  const wait = !!(have && have.wait);   // API 174: เข้าสู่ระบบพร้อมกับ lpchLogin / lpchSso (token มาจากคำขอนั้นหลัง LPCH ยืนยัน)
  if (wait) token = parWait_(parNonce_(have.wait), ss, config);
  else if (have && have.par && token) parTok_(String(token), ss, config);   // API 174: เปิดหน้าเว็บพร้อมกับ lpchCheck
  const user = who_(token, ss, config);
  user.hasPin = !!pinRecord_(user);
  const need = guestNeeds_(user, config);
  const out = { user: cfgFull_(user) ? user : Object.assign({}, user, { owner: '' }), api: API_LEVEL, codeVersion: CODE_VERSION, homeUrl: lpchUrl_() };   // 205 (ข้อ 7): อีเมลเจ้าของไฟล์ = แอดมินเท่านั้น
  if (need.reg) { try { regArchive_(ss, config || {}, false); } catch (e) { /* ครั้งหน้า */ } }   // ผู้ป่วยเก่า → ที่เก็บถาวร (วันละครั้ง)
  Object.assign(out, tablesFor_(ss, config, user, need, have));
  let tw = null;
  try { tw = txsWho_(config || {}, user); if (tw.ok) txsOut_(ss, config || {}, tw, need, have, out); } catch (e) { console.log('txs ' + e); }   // API 98
  const outer = !!(tw && tw.outer);   // API 98: หน่วยงานภายนอก = ไม่ได้สถานะการดึงข้อมูลจากระบบอื่น และ URL ของชีต
  const res = Object.assign(out, {
    regDrive: need.reg ? regDriveStatus_() : null,
    regArch: need.reg ? regArchStatus_() : null,
    spqSync: !outer && config && config.appt && config.appt.spq && (config.appt.spq.on || user.isAdmin) ? spqStatus_() : null,
    brachy: !outer && config && config.brachySync && (config.brachySync.on || user.isAdmin) ? brachyStatus_() : null,
    tdf: !outer && config && config.tdfSync && (config.tdfSync.on || user.isAdmin) ? extStatus_('tdf') : null,
    config: outer ? txsCfgOut_(config) : cfgPrivFor_(tgCfgFor_(config, user), user),   // 205 (ข้อ 7): ผู้ที่ไม่ใช่แอดมินไม่ได้อีเมล / เบอร์โทรของคนอื่น ลิงก์ชีต   // API 115: ลิงก์กลุ่ม Telegram เฉพาะผู้ที่เห็นประกาศ   // API 98: หน่วยงานภายนอกไม่ได้รายชื่อแอดมิน บัญชีของบุคลากร และรหัสชีต/โฟลเดอร์ของระบบอื่น
    cfgReqs: user.isAdmin || (user.sub && user.sub.length) ? cfgReqs_(ss, config || {}, user) : [],
    sheetUrl: outer || !cfgFull_(user) ? '' : ss.getUrl(),   // 205 (ข้อ 7): ลิงก์ชีตฐานข้อมูล = แอดมิน / แอดมินรอง (หน้าตั้งค่า)
    inbox: outer ? null : inboxOut_(ss, user, have),   // API 124: ข้อความถึงฉัน / ที่ฉันส่ง
    nmAlias: outer ? null : nmAliasRead_(),   // API 218 (NM1): ชื่อบัญชีเดิม → ชื่อในรายชื่อบุคลากร
    practice: PRACTICE_ ? { at: String(propRead_(PRACTICE_AT) || '') } : null,
    practiceOn: practiceOn_(),
    prLog: prLogSet_(config),   // API 152: ตั้งกลุ่ม Telegram log ไว้หรือไม่ (ไม่ส่ง id กลุ่ม · หน่วยงานภายนอกก็ได้ค่านี้)
  }, wait ? { lgTok: String(token) } : {});
  try { Object.assign(res, onlOut_(user, config)); } catch (e) { console.log('online ' + e); }   // API 196: ออนไลน์ตอนนี้ · สถิติการเข้าเว็บ (ผิดพลาด = ไม่ส่ง ไม่กระทบข้อมูล)
  return have && have.js ? JSON.stringify(res) : res;   // API 174: ข้อความ JSON ส่งถึงหน้าเว็บเร็วกว่าวัตถุขนาดใหญ่
}

/* ---------- API 196 (2026-12-11.7): ออนไลน์ตอนนี้ (หัวเว็บ) + สถิติการเข้าเว็บ (ท้ายเว็บ) ----------
 * ออนไลน์: มากับ getData (หน้าเว็บรีเฟรชทุก 1 นาทีเฉพาะตอนเปิดดูอยู่) · แคชรายบัญชี 5 นาที + รายการคีย์ · ไม่ใช้ล็อก ไม่อ่าน/เขียนชีต
 *   ทุกคนได้จำนวน · แอดมินหลักได้รายชื่อ (ชื่อ ตำแหน่ง กี่วินาทีที่แล้ว) · ตั้งค่า online.head = false → ไม่นับ ไม่ส่ง
 * สถิติ: หน้าเว็บเรียก visitPing ครั้งเดียวหลังโหลด (ไม่รอผล) · 1 ครั้ง = เปิดเว็บ (บัญชีเดิมเปิดซ้ำภายใน 30 นาที = ครั้งเดียว)
 *   นับคนจากค่าแฮชของบัญชี (ไม่เก็บชื่อ) · Script property vs1 (ตัวเลข · ย้อนหลัง 62 วัน / 24 เดือน) + vs1u (แฮชของวันนี้ / เดือนนี้)
 *   online.foot = false → ไม่แสดงท้ายเว็บ แต่ยังนับต่อ (แอดมินดูได้ที่ ตั้งค่า) · โหมดฝึกใช้แยกที่เก็บ (pk_)
 */
const ONL_TTL = 300, ONL_MAX = 300, VIS_GAP = 1800, VIS_DAYS = 62, VIS_MONS = 24, VIS_UMAX = 300;
function onlCfg_(config) { const o = config && config.online && typeof config.online === 'object' ? config.online : {}; return { head: o.head !== false, foot: o.foot !== false }; }
function onlKey_(u) { return String((u && (u.username || u.me || u.email)) || '').trim().toLowerCase(); }
function visHash_(k) { return Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_1, 'vis|' + k, Utilities.Charset.UTF_8)).slice(0, 10); }
// getData: { online: { n, win, list (แอดมินหลัก) } | null, visits: สรุปสถิติจากแคช (visitPing เขียน) | null }
function onlOut_(user, config) {
  const cf = onlCfg_(config), c = CacheService.getScriptCache(), now = Date.now(), ik = pk_('onl_i'), sk = pk_('vs_sum');
  const pre = c.getAll([ik, sk]) || {};
  let visits = null, idx = [];
  if (cf.foot || user.isAdmin || user.isSub) { try { visits = JSON.parse(pre[sk] || 'null'); } catch (e) { visits = null; } }
  if (!cf.head) return { online: null, visits: visits };
  try { idx = JSON.parse(pre[ik] || '[]'); } catch (e) { idx = []; }
  if (!Array.isArray(idx)) idx = [];
  const k = onlKey_(user), h = k ? visHash_(k) : '';
  const me = { n: String(user.name || user.username || user.me || '').slice(0, 80), r: String(user.role || (user.isAdmin ? 'Admin' : '')).slice(0, 40), t: now };
  if (h) c.put(pk_('onl_' + h), JSON.stringify(me), ONL_TTL);
  const keys = idx.map(x => pk_('onl_' + x)), got = keys.length ? c.getAll(keys) || {} : {};
  const alive = [], live = [];
  idx.forEach((x, i) => {
    let v = null;
    if (x === h) v = me;
    else { try { v = JSON.parse(got[keys[i]] || 'null'); } catch (e) { v = null; } }
    if (v && now - (+v.t || 0) <= ONL_TTL * 1000 && alive.indexOf(x) < 0) { alive.push(x); live.push(v); }
  });
  if (h && alive.indexOf(h) < 0) { alive.push(h); live.push(me); }
  // รายการคีย์เขียนเฉพาะตอนเปลี่ยน (มีคนใหม่ / หมดเวลา) · เขียนชนกัน = คนที่หายไปใส่ตัวเองกลับในรอบถัดไป
  if (alive.length !== idx.length || alive.some((x, i) => x !== idx[i])) { try { c.put(ik, JSON.stringify(alive.slice(-ONL_MAX)), 21600); } catch (e) { /* รอบหน้า */ } }
  const online = { n: live.length, win: ONL_TTL };
  if (user.isAdmin) online.list = live.map(v => ({ n: String(v.n || ''), r: String(v.r || ''), s: Math.max(0, Math.round((now - (+v.t || now)) / 1000)) }))
    .sort((a, b) => a.s - b.s || a.n.localeCompare(b.n, 'th')).slice(0, 100);
  return { online: online, visits: visits };
}
// API 196: หน้าเว็บเรียกครั้งเดียวหลังโหลดข้อมูล · คืนสรุปสถิติ (+ ย้อนหลังสำหรับแอดมิน / แอดมินรอง)
function visitPing(token) {
  const ss = ss_(), config = readConfig_(ss) || {};
  const user = who_(token, ss, config);
  const day = today_(ss), k = onlKey_(user), h = k ? visHash_(k) : '', c = CacheService.getScriptCache(), lk = h ? pk_('vsl_' + h) : '';
  let s = null, seen = false;
  if (lk) { try { seen = !!c.get(lk); } catch (e) { seen = false; } }
  if (!seen) {
    const lock = LockService.getScriptLock();
    if (lock.tryLock(8000)) {   // ไม่ได้ล็อก = ไม่นับครั้งนี้ (ไม่ให้ผู้ใช้รอ)
      try { s = visRead_(); visAdd_(s, day, h); visSave_(s); } finally { lock.releaseLock(); }
      if (lk) { try { c.put(lk, '1', VIS_GAP); } catch (e) { /* นับซ้ำได้ครั้งเดียว */ } }
    }
  }
  if (!s) { s = visRead_(); visRoll_(s, day); }
  const sum = { d: s.d, dv: s.dv, dn: s.dn, m: s.m, mv: s.mv, mn: s.mn, all: s.all, since: s.since };
  try { c.put(pk_('vs_sum'), JSON.stringify(sum), 21600); } catch (e) { /* getData อ่านรอบหน้า */ }
  return user.isAdmin || user.isSub ? Object.assign({ hist: { h: s.h.slice(-31), mh: s.mh.slice(-12) } }, sum) : sum;
}
function visRead_() {
  const p = PropertiesService.getScriptProperties();
  const j = k => { try { const v = JSON.parse(p.getProperty(pk_(k)) || '{}'); return v && typeof v === 'object' ? v : {}; } catch (e) { return {}; } };
  const a = j('vs1'), u = j('vs1u'), arr = v => (Array.isArray(v) ? v : []), num = v => Math.max(0, Math.floor(+v) || 0);
  return { since: String(a.since || ''), all: num(a.all), d: String(a.d || ''), dv: num(a.dv), dn: num(a.dn), m: String(a.m || ''), mv: num(a.mv), mn: num(a.mn),
    h: arr(a.h), mh: arr(a.mh), du: arr(u.du).map(String), mu: arr(u.mu).map(String) };
}
// วันใหม่ / เดือนใหม่: ยอดเดิมไปต่อท้ายย้อนหลัง (วันที่ไม่มีคนเข้า = ไม่มีแถว)
function visRoll_(s, day) {
  const mon = day.slice(0, 7);
  if (s.d !== day) { if (s.d && (s.dv || s.dn)) s.h.push([s.d, s.dv, s.dn]); s.h = s.h.slice(-VIS_DAYS); s.d = day; s.dv = 0; s.dn = 0; s.du = []; }
  if (s.m !== mon) { if (s.m && (s.mv || s.mn)) s.mh.push([s.m, s.mv, s.mn]); s.mh = s.mh.slice(-VIS_MONS); s.m = mon; s.mv = 0; s.mn = 0; s.mu = []; }
  if (!s.since) s.since = day;
}
function visAdd_(s, day, h) {
  visRoll_(s, day);
  s.all++; s.dv++; s.mv++;
  if (!h) { s.dn++; s.mn++; return; }   // ไม่มีบัญชี = นับเป็นคนใหม่
  if (s.du.indexOf(h) < 0) { s.dn++; if (s.du.length < VIS_UMAX) s.du.push(h); }
  if (s.mu.indexOf(h) < 0) { s.mn++; if (s.mu.length < VIS_UMAX) s.mu.push(h); }
}
function visSave_(s) {
  const o = {};
  o[pk_('vs1')] = JSON.stringify({ since: s.since, all: s.all, d: s.d, dv: s.dv, dn: s.dn, m: s.m, mv: s.mv, mn: s.mn, h: s.h, mh: s.mh });
  o[pk_('vs1u')] = JSON.stringify({ du: s.du, mu: s.mu });
  PropertiesService.getScriptProperties().setProperties(o);
  if (PROPS_) Object.assign(PROPS_, o);
}

/* ---------- API 124 (24 พ.ย.): ข้อความส่วนตัว ----------
 * อ่านเฉพาะแถวของผู้ใช้ (ถึงฉัน / ฉันส่ง · 90 วัน) · รุ่นต่อบัญชีในแคช: ไม่มีข้อความใหม่ = ไม่อ่านชีต (รีเฟรชทุกนาทีไม่ช้าลง)
 * อีเมล: ส่งหลังบันทึก (นอกล็อก) · ผู้รับต้องมีอีเมล (ช่องอีเมลในรายชื่อบุคลากร หรือบัญชีเป็นอีเมล) · ปิดได้ที่ ตั้งค่า → ระบบ (config.msg.mail) */
const MSG_DAYS = 90, MSG_MAX_TO = 20;
const MSG_MAIL_DAY = 30;   // 205 (ข้อ 2): สำเนาอีเมลจากข้อความที่ผู้ใช้ (ไม่ใช่แอดมิน) ส่ง ต่อคนต่อวัน · เกิน = ข้อความยังเข้ากล่องข้อความในเว็บ ไม่ส่งอีเมล
// 205 (ข้อ 2): บัญชีที่รับข้อความได้ = คนในระบบ (รายชื่อบุคลากร แพทย์ ทีม · หัวหน้างาน / รักษาการแทน · แอดมิน · เจ้าของไฟล์) · คืน { บัญชี: 1 }
function msgKnown_(cfg, owner) {
  const k = {}, add = v => { v = String(v == null ? '' : v).trim().toLowerCase(); if (v) k[v] = 1; };
  [].concat(cfg.staff || [], cfg.doctors || [], cfg.crew || []).forEach(x => { if (x && typeof x === 'object') { add(x.user); add(x.email); } });
  const lv = cfg.leave && typeof cfg.leave === 'object' ? cfg.leave : {};
  ['heads', 'hAct'].forEach(n => { const m = lv[n] && typeof lv[n] === 'object' ? lv[n] : {}; Object.keys(m).forEach(t => add(m[t])); });
  adminList_(cfg).forEach(add);
  add(owner);
  return k;
}
function inboxKeys_(u) { return [u.username, u.me, u.email].map(v => String(v == null ? '' : v).trim().toLowerCase()).filter((v, i, a) => v && a.indexOf(v) === i); }
function inboxVer_(keys) { const c = CacheService.getScriptCache(); return keys.map(k => c.get(pk_('ibv_' + k)) || '').join('.'); }
function inboxBump_(accs) { const c = CacheService.getScriptCache(), v = 'm' + Date.now().toString(36); accs.forEach(a => { if (a) { try { c.put(pk_('ibv_' + String(a).toLowerCase()), v, 21600); } catch (e) { /* ครั้งหน้าอ่านชีต */ } } }); }
function inboxOut_(ss, user, have) {
  const keys = inboxKeys_(user);
  if (!keys.length) return null;
  let v = inboxVer_(keys);
  if (v.replace(/\./g, '') && have && have.ib === v) return { same: true, v: v };
  const from = new Date(Date.now() - MSG_DAYS * 864e5).toISOString();
  const rows = readTable_(ss, 'inbox').filter(r => String(r.at) >= from && (keys.indexOf(String(r.to).toLowerCase()) >= 0 || keys.indexOf(String(r.from).toLowerCase()) >= 0));
  if (!v.replace(/\./g, '')) { inboxBump_([keys[0]]); v = inboxVer_(keys); }
  return { v: v, rows: rows.slice(-400) };
}
// API 166: อีเมลจาก LPCH RO Workspace ของสมาชิกที่เข้าสู่ระบบแล้ว (LPCH ส่งมาตอนเข้าสู่ระบบ / ตรวจบัญชี) · Script Properties LMAIL_<ชื่อผู้ใช้>
// รายชื่อสมาชิกของ LPCH (directory) ไม่ส่งอีเมล = ได้อีเมลของแต่ละคนเมื่อเจ้าตัวเข้าสู่ระบบ RT Hub · เขียนเฉพาะเมื่อเปลี่ยน
const LMAIL_ = 'LMAIL_', MAIL_RE_ = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
function lmailNote_(p) {
  try {
    const u = String((p && p.username) || '').trim().toLowerCase(), e = String((p && p.email) || '').trim().toLowerCase();
    if (!u || u.length > 80 || e.length > 120 || !MAIL_RE_.test(e) || propRead_(LMAIL_ + u) === e) return;
    propSave_(LMAIL_ + u, e);
  } catch (x) { /* เก็บไม่ได้: ครั้งหน้า */ }
}
function lmailOf_(acc) { const k = String(acc || '').trim().toLowerCase(); if (!k) return ''; const v = String(propRead_(LMAIL_ + k) || ''); return MAIL_RE_.test(v) ? v : ''; }
// อีเมลของบัญชี: รายชื่อบุคลากรที่เชื่อมบัญชี (ช่องอีเมล) · บัญชีที่เป็นอีเมลอยู่แล้ว · API 166: ว่าง = อีเมลจาก LPCH RO Workspace (lmailOf_)
function msgMailOf_(cfg, acc) {
  const lists = [].concat(cfg.staff || [], cfg.doctors || [], cfg.crew || []);
  const p = lists.filter(x => x && [x.user, x.email].map(v => String(v || '').trim().toLowerCase()).indexOf(acc) >= 0)[0];
  const e = String((p && p.email) || '').trim();
  return MAIL_RE_.test(e) ? e : MAIL_RE_.test(acc) ? acc : lmailOf_(String((p && p.user) || acc));
}
/** ส่งข้อความถึงบุคคล (ทุกคนที่เข้าสู่ระบบ) · rec = { to: [{ acc, name }], kind, title, text, ref, mail } · หนึ่งแถวต่อผู้รับ · คืนแถวที่บันทึก */
function msgSend(rec, token) {
  const ss0 = ss_(), cfg = readConfig_(ss0) || {}, u = who_(token, ss0, cfg);
  const me = inboxKeys_(u)[0];
  if (!me) throw new Error('เข้าสู่ระบบก่อนส่งข้อความ');
  rec = rec && typeof rec === 'object' ? rec : {};
  const cut = (v, n) => String(v == null ? '' : v).replace(/\s+$/g, '').trim().slice(0, n);
  const kind = ['leave', 'ack'].indexOf(rec.kind) >= 0 ? rec.kind : 'msg', title = cut(rec.title, 120), text = cut(rec.text, 1000), ref = cut(rec.ref, 200);
  const seen = {}, to = (Array.isArray(rec.to) ? rec.to : []).map(x => ({ acc: cut(x && x.acc, 120).toLowerCase(), name: cut(x && x.name, 120) }))
    .filter(x => x.acc && /^[a-z0-9._@+-]+$/.test(x.acc) && !seen[x.acc] && (seen[x.acc] = true));
  if (!to.length) throw new Error('เลือกผู้รับ');
  if (to.length > MSG_MAX_TO) throw new Error('ส่งได้ครั้งละไม่เกิน ' + MSG_MAX_TO + ' คน');
  if (!title && !text) throw new Error('พิมพ์ข้อความ');
  // 205 (ข้อ 2): ผู้รับต้องเป็นคนในระบบ หรือบัญชี RO Workspace ที่เคยเข้าสู่ระบบ RT Hub · เดิมใส่อีเมลภายนอกใดก็ได้
  // = ระบบส่งอีเมลในนาม LPCH RT Hub จากบัญชีเจ้าของไฟล์ไปที่ใดก็ได้ (หลอกลวงได้ · โควตาอีเมลรายวันหมด)
  const known = msgKnown_(cfg, u.owner), bad = to.filter(x => !known[x.acc] && !lmailOf_(x.acc));
  if (bad.length) throw new Error('ไม่พบผู้รับในรายชื่อของระบบ: ' + bad.map(x => x.name || x.acc).join(', ') + ' · ส่งได้เฉพาะบุคลากรในรายชื่อ (ตั้งค่า → ทีม)');
  const fromName = String(u.name || u.username || me);
  const sick = kind === 'leave' && rec.mail === 'sick' && (cfg.msg || {}).sickMail !== false;   // API 164: ลาป่วย = อีเมลถึงหัวหน้างานเสมอ
  const leave = (kind === 'leave' || kind === 'ack') && (cfg.msg || {}).leaveMail !== false;   // API 165: เรื่องวันลา (ขอรับทราบ / รับทราบแล้ว) = อีเมลเสมอ
  let mail = ((cfg.msg || {}).mail !== false && rec.mail !== false) || sick || leave;
  if (mail && !u.isAdmin) {   // 205 (ข้อ 2): สำเนาอีเมลต่อผู้ส่งต่อวัน (ไม่ใช่แอดมิน) · เกิน = ข้อความในเว็บอย่างเดียว
    try {
      const c = CacheService.getScriptCache(), key = pk_('mday_' + me + '_' + Utilities.formatDate(new Date(), tz_(ss0), 'yyyyMMdd')), n = +(c.get(key) || 0);
      if (n + to.length > MSG_MAIL_DAY) mail = 'cap';
      else c.put(key, String(n + to.length), 21600);
    } catch (e) { /* นับไม่ได้: ส่งตามเดิม (MailApp ตรวจโควตารวมอีกชั้น) */ }
  }
  return inboxPost_(cfg, { acc: me, name: fromName }, to, kind, title, text, ref, mail, inboxKeys_(u));
}
// เขียนข้อความหนึ่งแถวต่อผู้รับ แล้วส่งสำเนาอีเมล (นอกล็อก) · from = { acc, name } (ระบบส่งเอง: acc ว่าง) · bump = บัญชีของผู้ส่ง
function inboxPost_(cfg, from, to, kind, title, text, ref, mailOn, bump) {
  const at = new Date().toISOString(), me = from.acc, fromName = from.name;
  const rows = withLock_(() => {
    const ss = ss_(), out = [];
    to.forEach(x => {
      const id = Utilities.getUuid(), o = openRow_(ss, 'inbox', null, id);
      const r = { id: id, to: x.acc, toName: x.name || x.acc, from: me, fromName: fromName, kind: kind, title: title, text: text, ref: ref, at: at, read: '', mail: '' };
      writeFields_(o.sh, o.sh.getLastRow() + 1, o.header, TABLES.inbox.fields, r, null);
      out.push(r);
    });
    return out;
  });
  inboxBump_(to.map(x => x.acc).concat(bump || []));
  // สำเนาอีเมล (นอกล็อก · ไม่ใส่ข้อมูลผู้ป่วย: ข้อความที่ผู้ใช้พิมพ์เท่านั้น)
  if (mailOn) {
    const url = tgUrl_(), done = {};
    rows.forEach(r => {
      if (mailOn === 'cap') { done[r.id] = 'ไม่ส่งอีเมล: ผู้ส่งส่งอีเมลครบ ' + MSG_MAIL_DAY + ' ฉบับวันนี้แล้ว'; return; }   // 205 (ข้อ 2)
      const mail = msgMailOf_(cfg, r.to);
      if (!mail) { done[r.id] = 'ไม่มีอีเมล'; return; }
      try {
        if (MailApp.getRemainingDailyQuota() < 1) throw new Error('โควตาอีเมลวันนี้หมด');
        MailApp.sendEmail({ to: mail, subject: '[RT Hub] ' + (r.title || 'ข้อความจาก ' + fromName), name: 'LPCH RT Hub',
          body: (r.title ? r.title + '\n\n' : '') + (r.text ? r.text + '\n\n' : '') + 'จาก ' + fromName + (url ? '\nเปิด RT Hub: ' + url : '') });
        done[r.id] = 'sent';
      } catch (e) { done[r.id] = String(e && e.message || e).slice(0, 120); }
    });
    try {
      withLock_(() => { const ss = ss_(); rows.forEach(r => { if (!done[r.id]) return; const o = openRow_(ss, 'inbox', null, r.id); if (o.row) writeFields_(o.sh, o.row, o.header, TABLES.inbox.fields.filter(f => f[0] === 'mail'), { mail: done[r.id] }, o.vals); r.mail = done[r.id]; }); });
    } catch (e) { /* สถานะอีเมลไม่สำคัญ */ }
  }
  rows.tg = tgDm_(cfg, rows, fromName);   // API 137: สำเนาเข้า Telegram ส่วนตัวของผู้รับที่เชื่อมไว้ (นอกล็อก)
  tgLogDm_(cfg, rows, fromName);   // API 225: สำเนาเข้ากลุ่ม log
  return rows;
}
/** อ่านแล้ว (เฉพาะข้อความถึงฉัน) · ids = [id] · คืนเวลาที่บันทึก */
function msgRead(ids, token) {
  const ss0 = ss_(), cfg = readConfig_(ss0) || {}, u = who_(token, ss0, cfg), keys = inboxKeys_(u);
  const list = (Array.isArray(ids) ? ids : []).map(x => String(x || '').slice(0, 80)).filter(Boolean).slice(0, 200);
  if (!keys.length || !list.length) return '';
  const at = new Date().toISOString();
  withLock_(() => {
    const ss = ss_();
    list.forEach(id => { const o = openRow_(ss, 'inbox', null, id); if (o.row && keys.indexOf(String(o.cur.to || '').toLowerCase()) >= 0 && !o.cur.read) writeFields_(o.sh, o.row, o.header, TABLES.inbox.fields.filter(f => f[0] === 'read'), { read: at }, o.vals); });
  });
  inboxBump_(keys);
  return at;
}

/* ---------- ข้อมูลตารางที่ส่งให้หน้าเว็บ: รุ่นของตาราง · แถวที่เปลี่ยน · แบบย่อ (API 61) ---------- */
// รุ่นของแต่ละตาราง (Script property tableVer) เปลี่ยนทุกครั้งที่บันทึกตารางนั้น (tableSheet_ ระหว่างล็อก · เก็บตอนปล่อยล็อก)
// หน้าเว็บที่มีข้อมูลรุ่นเดียวกันอยู่แล้วไม่ต้องอ่านและส่งซ้ำ (รีเฟรชทุก 1 นาทีเบาลงมาก) · หน้าเว็บขอทั้งหมดใหม่ทุก 1 ชั่วโมง และตอนเปิดหน้าเว็บ (กันแก้ในชีตโดยตรง)
const TABLE_VER_PROP = 'tableVer';
const DELTA_TABLES = ['cases', 'logs', 'dq', 'reg'];   // ตารางใหญ่: ส่งเฉพาะแถวที่แก้ (คอลัมน์ rev)
const DELTA_MAX = 500;                    // แถวที่แก้เกินนี้ = ส่งทั้งตาราง
const DELTA_MARGIN_MS = 5 * 60000;        // ส่งแถวที่แก้ก่อนครั้งก่อนเผื่อไว้ (บันทึกที่ค้างระหว่างอ่าน)
// ข้อมูลที่ส่ง → ตารางที่ใช้ · windowed = ช่วงวันที่ขึ้นกับวันนี้ (วันใหม่ = รุ่นใหม่)
const OUT_TABLES = { cases: ['cases'], logs: ['logs'], leaves: ['leaves'], duty: ['duty'], ctsim: ['ctsim'], appt: ['appt'], reg: ['reg'], bq: ['bq', 'cases'], jobs: ['jobs'], vac: ['vac'], spq: ['spq'], dq: ['dq'], dqLeave: ['dqLeave'], dqDuty: ['dqDuty'], events: ['events'], jobLeaves: ['jobs'], see: ['see'], rtd: ['rtd'], visit: ['visit'], roJobs: ['roJobs'], ncall: ['ncall'], mlog: ['mlog'], notify: ['notify'], lvack: ['lvack'], cck: ['cck'], txo: ['txo'], hdro: ['hdro'], dnote: ['dnote'], ptreq: ['ptreq'] };   // lvack (API 116): รับทราบใบลา   // jobLeaves (API 79) = วันลาในแบบฟอร์ม RTT/RA Jobs ของทุกคน (ปฏิทินแผนก)
const OUT_WINDOWED = ['duty', 'ctsim', 'appt', 'bq', 'jobs', 'roJobs', 'txo', 'hdro'];
let DIRTY_ = null;
// ตารางที่บันทึกในคำขอนี้ · นอกล็อก = เก็บรุ่นใหม่ทันที
function markDirty_(table) { (DIRTY_ = DIRTY_ || {})[table] = 1; if (!LOCKED_) saveDirty_(); }
// Script properties อ่านครั้งเดียวต่อคำขอ (Google จำกัดจำนวนครั้งอ่าน/เขียนต่อวัน · หน้าเว็บรีเฟรชทุก 1 นาที) · ค่าที่บันทึกในคำขอนี้ผ่าน propSave_
let PROPS_ = null;
function propRead_(k) {
  if (!PROPS_) { try { PROPS_ = PropertiesService.getScriptProperties().getProperties() || {}; } catch (e) { PROPS_ = {}; } }
  return PROPS_[k] == null ? null : PROPS_[k];
}
function propSave_(k, v) { PropertiesService.getScriptProperties().setProperty(k, v); if (PROPS_) PROPS_[k] = v; }
/* ---------- ความเร็วของการบันทึก (รุ่น 2026-11-11.10 · API 74): ค่าที่อ่านแล้วจำไว้ตลอดคำขอ ----------
 * แต่ละคำขอของ Apps Script เริ่มตัวแปรใหม่ · การเรียกชีต / แคช / property แต่ละครั้ง = ไปกลับ 1 รอบ (หลายสิบ ms)
 * ชีตตามชื่อ · เขตเวลา · ผู้ใช้ของ token · ค่าในแคช จำตลอดคำขอ · หัวคอลัมน์จำเฉพาะระหว่างถือล็อก (นอกล็อกคนอื่นเพิ่มคอลัมน์ได้)
 */
let REQ_ = {};
function reqMap_(k) { return REQ_[k] || (REQ_[k] = new WeakMap()); }
function sheet_(doc, name) {
  const m = reqMap_('sheets');
  let by = m.get(doc);
  if (!by) m.set(doc, (by = {}));
  if (by[name]) return by[name];
  const sh = doc.getSheetByName(name);
  if (sh) { by[name] = sh; reqMap_('names').set(sh, name); }
  return sh;
}
function sheetName_(sh) { const m = reqMap_('names'); if (!m.has(sh)) m.set(sh, sh.getName()); return m.get(sh); }
function tz_(doc) {
  const m = reqMap_('tz');
  if (m.has(doc)) return m.get(doc);
  // ชีตข้อมูลหลัก: เขตเวลามากับแคชที่อ่านพร้อมผู้ใช้ (เปลี่ยนเขตเวลาของชีต = มีผลภายใน 6 ชั่วโมง)
  const key = doc === SS_ && REQ_.cache ? pk_('ssTz') : '';
  let v = key && typeof REQ_.cache[key] === 'string' && REQ_.cache[key] ? REQ_.cache[key] : '';
  if (!v) { v = doc.getSpreadsheetTimeZone(); if (key && key in REQ_.cache) { try { reqCachePut_(key, v, 21600); } catch (e) { /* อ่านใหม่รอบหน้า */ } } }
  m.set(doc, v);
  return v;
}
// แคชหลายค่าในครั้งเดียว (ผู้ใช้ของ token + เจ้าของไฟล์) · cacheGet_ ใช้ค่าที่อ่านไว้ก่อน
function cachePre_(keys) {
  const c = REQ_.cache || (REQ_.cache = {}), need = keys.filter(k => !(k in c));
  if (!need.length) return;
  try {
    const cache = CacheService.getScriptCache();
    if (typeof cache.getAll !== 'function') return;
    const got = cache.getAll(need) || {};
    need.forEach(k => { c[k] = got[k] === undefined ? null : got[k]; });
  } catch (e) { /* อ่านทีละค่าแทน */ }
}
// ชื่อไม่ซ้ำกับ cacheGet_ / cachePut_ (แคชหน้าเว็บแบบแบ่งส่วนของ doGet) · ประกาศชื่อซ้ำ = ฟังก์ชันหลังทับฟังก์ชันแรก
function reqCacheGet_(k) { const c = REQ_.cache; return c && k in c ? c[k] : CacheService.getScriptCache().get(k); }
function reqCachePut_(k, v, sec) { CacheService.getScriptCache().put(k, v, sec); if (REQ_.cache) REQ_.cache[k] = v; }
// fresh = อ่านค่าล่าสุดจริง (ระหว่างล็อก ก่อนเขียน)
// รุ่น 2026-11-11.10: เก็บรุ่นแยกรายตาราง (property tv_<ตาราง>) = บันทึกแล้วเขียนอย่างเดียว ไม่ต้องอ่านค่ารวมก่อน · ค่ารวมเดิม (tableVer) ยังอ่านได้
const TABLE_VER_ONE = 'tv_';
// API 95: โหมดฝึกใช้ใช้ชื่อแยก (รุ่นตาราง · สำเนาตารางในแคช · สถานะที่เก็บถาวร) ไม่ปนกับระบบจริง
const pk_ = k => (PRACTICE_ ? 'p' + k : k);
function tableVers_() {
  let v = {};
  const one = pk_(TABLE_VER_ONE);
  try { v = JSON.parse(propRead_(pk_(TABLE_VER_PROP)) || '{}') || {}; } catch (e) { v = {}; }
  Object.keys(PROPS_ || {}).forEach(k => { if (k.indexOf(one) === 0 && PROPS_[k]) v[k.slice(one.length)] = PROPS_[k]; });
  return v;
}
function saveDirty_() {
  if (!DIRTY_) return;
  const d = DIRTY_;
  DIRTY_ = null;
  try {
    const stamp = Date.now().toString(36) + Math.random().toString(36).slice(2, 5), set = {}, props = PropertiesService.getScriptProperties();
    Object.keys(d).forEach(t => { set[pk_(TABLE_VER_ONE) + t] = stamp; });
    if (Object.keys(set).length > 1 && typeof props.setProperties === 'function') props.setProperties(set);
    else Object.keys(set).forEach(k => props.setProperty(k, set[k]));
    if (PROPS_) Object.assign(PROPS_, set);
  } catch (e) { /* เก็บรุ่นไม่ได้: หน้าเว็บได้ข้อมูลใหม่ตอนขอทั้งหมดรอบถัดไป */ }
}
// แถวเป็นอาร์เรย์ตามคอลัมน์ (ไม่ซ้ำชื่อคีย์ทุกแถว · ตัดช่องว่างท้ายแถว) { c: คีย์, r: แถว }
function pack_(rows) {
  const keys = {}, c = [];
  rows.forEach(o => { Object.keys(o).forEach(k => { if (!keys[k]) { keys[k] = 1; c.push(k); } }); });
  return { c: c, r: rows.map(o => { const r = c.map(k => (o[k] == null ? '' : o[k])); while (r.length && r[r.length - 1] === '') r.pop(); return r; }) };
}
const idsHash_ = ids => strHash_(ids.slice().sort().join('|'));
/* ---------- API 89 (18 พ.ย.): สำเนาตารางในแคชของสคริปต์ (โหลดข้อมูล / เข้าสู่ระบบเร็วขึ้น) ----------
 * ตารางที่อ่านจากชีตแล้ว (แบบย่อ pack_) เก็บในแคช (แบ่งเป็นชิ้น) พร้อมรุ่นของตาราง · คำขอถัดไปที่รุ่นเดิม = ใช้สำเนา ไม่อ่านชีต
 * ตารางที่แก้บ่อย (Cases Logs DocQueue Registry · มีคอลัมน์เวลาแก้): สำเนา + อ่านเฉพาะแถวที่แก้หลังเวลาสำเนา (แบบเดียวกับหน้าเว็บ)
 * อ่านชีตเต็มใหม่เมื่อสำเนาเก่ากว่า 1 ชั่วโมง / วันใหม่ / มีแถวถูกลบ (แก้ในชีตด้วยมือยังเห็นภายใน 1 ชั่วโมง เหมือนเดิม)
 * แคชเต็มหรือหาย = อ่านชีตตามเดิม (ผลเหมือนกัน แค่ช้ากว่า) */
const SNAP_TTL = 21600, SNAP_FULL_MS = 60 * 60000, SNAP_PIECE = 95000, SNAP_MAX = 3000000;   // ชิ้นละไม่เกิน 100KB (base64 ของข้อมูลที่บีบอัด) · ใหญ่เกิน = ไม่เก็บ (อ่านชีตเหมือนเดิม)
const SNAP_SKIP = ['jobs', 'roJobs', 'ptreq'];   // ภาระงาน: ของแต่ละคน (หัวหน้าทีม · แอดมิน = ทุกคน)
// อ่านสำเนาหลายตารางในครั้งเดียว (คำขอละ 2 ครั้ง: หัวข้อ แล้วชิ้นข้อมูล) · want(key, meta) = จะใช้สำเนานี้ไหม · เก็บไว้ที่ REQ_.snap
function snapPreload_(keys, want) {
  const pre = REQ_.snap = {}, all = REQ_.snapMeta = {};   // snapMeta (API 159) = หัวข้อของทุกสำเนาที่อ่าน (ตารางที่รุ่นเดิมด้วย)
  try {
    const c = CacheService.getScriptCache(), metas = c.getAll(keys.map(k => pk_('snap.') + k)), ks = [];
    keys.forEach(k => {
      let m = null;
      try { m = JSON.parse(metas[pk_('snap.') + k] || 'null'); } catch (e) { m = null; }
      if (m) all[k] = m;
      if (!m || !m.n || !want(k, m)) return;
      pre[k] = { meta: m, ks: [] };
      for (let i = 0; i < m.n; i++) { pre[k].ks.push(pk_('snap.') + k + '.' + m.id + '.' + i); ks.push(pk_('snap.') + k + '.' + m.id + '.' + i); }
    });
    if (ks.length) { const got = c.getAll(ks); Object.keys(pre).forEach(k => { pre[k].got = got; }); }
  } catch (e) { REQ_.snap = {}; }
}
function snapGet_(key) {
  const dec = REQ_.snapDec;
  if (dec && key in dec) { const v = dec[key]; delete dec[key]; return v; }   // API 174: แตกไว้แล้วระหว่างรอ LPCH (ใช้ครั้งเดียว)
  try {
    const c = CacheService.getScriptCache(), pre = REQ_.snap && REQ_.snap[key];
    const meta = pre ? pre.meta : JSON.parse(c.get(pk_('snap.') + key) || 'null');
    if (!meta || !meta.n) return null;
    const ks = [];
    for (let i = 0; i < meta.n; i++) ks.push(pk_('snap.') + key + '.' + meta.id + '.' + i);
    const got = pre && pre.got ? pre.got : c.getAll(ks);
    if (ks.some(k => typeof got[k] !== 'string')) return null;
    const s = ks.map(k => got[k]).join('');
    meta.p = JSON.parse(meta.z ? Utilities.ungzip(Utilities.newBlob(Utilities.base64Decode(s), 'application/x-gzip')).getDataAsString() : s);
    return meta;
  } catch (e) { return null; }
}
// API 159: ค่าแฮชของสำเนา (เทียบตอนอ่านชีตใหม่ว่ามีการแก้ในชีตโดยตรงไหม) · ไม่มี computeDigest = แฮชแบบ JS
function snapHash_(raw) {
  try { return Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, raw, Utilities.Charset.UTF_8)) + '.' + raw.length; } catch (e) { return strHash_(raw); }
}
function snapPut_(key, meta, packed, raw0) {
  try {
    const raw = raw0 || JSON.stringify(packed), z = typeof Utilities.gzip === 'function';
    const s = z ? Utilities.base64Encode(Utilities.gzip(Utilities.newBlob(raw, 'application/json')).getBytes()) : raw;
    if (s.length > SNAP_MAX || (!z && raw.length > SNAP_MAX / 3)) return;
    const c = CacheService.getScriptCache(), id = Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36), o = {};
    let n = 0;
    for (let i = 0; i < s.length; i += SNAP_PIECE) o[pk_('snap.') + key + '.' + id + '.' + (n++)] = s.slice(i, i + SNAP_PIECE);
    c.putAll(o, SNAP_TTL);
    let old = null;
    try { old = JSON.parse(c.get(pk_('snap.') + key) || 'null'); } catch (e) { old = null; }
    c.put(pk_('snap.') + key, JSON.stringify({ v: meta.v, t: meta.t, b: meta.b, td: meta.td, h: meta.h || '', n: n, id: id, z: z ? 1 : 0 }), SNAP_TTL);
    if (old && old.id && old.n && c.removeAll) { const ks = []; for (let i = 0; i < old.n; i++) ks.push(pk_('snap.') + key + '.' + old.id + '.' + i); c.removeAll(ks); }
  } catch (e) { console.log('snapPut_ ' + key + ' ' + e); }
}
// แถวที่แก้ (แบบ readTable_) ใส่ลงในสำเนาแบบย่อ: แทนแถว id เดิม / ต่อท้าย · คืนสำเนาใหม่และ id ทั้งหมด
function snapMerge_(p, rows) {
  const c = p.c.slice(), r = p.r.slice(), idc = c.indexOf('id');
  if (idc < 0) return null;
  const at = {};
  r.forEach((a, i) => { at[String(a[idc])] = i; });
  rows.forEach(o => {
    Object.keys(o).forEach(k => { if (c.indexOf(k) < 0) c.push(k); });
    const a = c.map(k => (o[k] == null ? '' : o[k]));
    while (a.length && a[a.length - 1] === '') a.pop();
    const id = String(o.id);
    if (id in at) r[at[id]] = a; else { at[id] = r.length; r.push(a); }
  });
  return { c: c, r: r, ids: r.map(a => String(a[idc] == null ? '' : a[idc])).filter(Boolean) };
}
// ตาราง k แบบย่อจากสำเนา (ถ้าใช้ได้) หรืออ่านชีต · key = ชื่อในแคช · v = รุ่นของตาราง · read = อ่านชีต (คืนแถวแบบ readTable_)
// after(rows) = งานกับแถวที่อ่านใหม่ (เช่น ล้างวันล่วงหน้าของ Cases) คืนจำนวนที่ล้าง
// bump() (API 159) = เปลี่ยนรุ่นของตารางเมื่อพบการแก้ในชีตโดยตรง คืนรุ่นใหม่ · ผลมี v = รุ่นที่ใช้กับสำเนานี้
function snapRows_(ss, config, k, key, v, read, after, bump) {
  const td = today_(ss), now = Date.now(), t0 = new Date(now).toISOString();
  const s = snapGet_(key);
  let cleared = 0;
  if (s && s.td === td && now - s.b < (REQ_.snapAge || SNAP_FULL_MS)) {
    if (s.v === v) return { p: s.p, cleared: 0, from: 'cache', v: v };
    if (DELTA_TABLES.indexOf(k) >= 0 && s.t) {
      const dl = readDelta_(ss, k, k === 'cases' ? config : null, new Date(Date.parse(s.t) - DELTA_MARGIN_MS).toISOString());
      if (dl) {
        if (k === 'reg') regFixNames_(ss, dl.rows);
        if (after) cleared += after(dl.rows);
        const mg = snapMerge_(s.p, dl.rows);
        if (mg && idsHash_(mg.ids) === dl.hash) {
          const p = { c: mg.c, r: mg.r };
          snapPut_(key, { v: v, t: t0, b: s.b, td: td, h: s.h || '' }, p);
          return { p: p, cleared: cleared, from: 'delta', v: v };
        }
      }
    }
  }
  const rows = read();
  if (after) cleared += after(rows);
  const p = pack_(rows), raw = JSON.stringify(p), h = snapHash_(raw);
  // API 159: สำเนาเดิมของวันนี้รุ่นเดียวกัน (อ่านใหม่เพราะเก่าเกิน 1 ชั่วโมง) แต่ข้อมูลไม่ตรง = มีคนแก้ในชีตโดยตรง (ไม่ผ่านหน้าเว็บ)
  // เปลี่ยนรุ่นของตาราง: หน้าเว็บที่เปิดอยู่ได้ข้อมูลใหม่ในการรีเฟรชรอบถัดไป (ไม่ต้องรอโหลดทั้งหมด)
  let vv = v;
  if (bump && s && s.h && s.v === v && s.td === td && s.h !== h) { try { vv = bump() || v; } catch (e) { console.log('snapRows_ bump ' + k + ' ' + e); } }
  snapPut_(key, { v: vv, t: t0, b: now, td: td, h: h }, p, raw);
  return { p: p, cleared: cleared, from: 'sheet', v: vv, ext: vv !== v };
}
// API 159: ตารางที่พบการแก้ในชีตโดยตรง → รุ่นใหม่ + เวลาที่พบ (หน้าเว็บที่ขอเฉพาะแถวที่แก้ก่อนเวลานี้ = ส่งทั้งตาราง เพราะคอลัมน์เวลาแก้ไม่เปลี่ยน)
const EXT_AT = 'tx_';
function extBump_(table) {
  markDirty_(table);
  saveDirty_();
  try { propSave_(pk_(EXT_AT) + table, new Date().toISOString()); } catch (e) { /* ครั้งหน้า */ }
}
const extAt_ = table => String(propRead_(pk_(EXT_AT) + table) || '');
function tablesFor_(ss, config, user, need, have) {
  const vers = tableVers_();
  let init = false;
  Object.keys(OUT_TABLES).forEach(k => OUT_TABLES[k].forEach(t => { if (!vers[t]) { vers[t] = 'i' + Date.now().toString(36); init = true; } }));
  if (init) { try { propSave_(pk_(TABLE_VER_PROP), JSON.stringify(vers)); } catch (e) { /* ครั้งหน้า */ } }
  // ห้องฉายของนัดใส่แร่ (rtRoom) มาจาก Cases: หน้าเว็บที่ได้ Cases คำนวณเอง (API 61) · ไม่ได้ Cases = เซิร์ฟเวอร์ใส่ให้ (รุ่นของ bq ขึ้นกับ Cases ด้วย)
  const bqRoom = !(have && need.cases), deps = k => (k === 'bq' && !bqRoom ? ['bq'] : OUT_TABLES[k]);
  const td = today_(ss), verOf = k => deps(k).map(t => vers[t]).join('.') + (OUT_WINDOWED.indexOf(k) >= 0 ? '@' + td : '');
  const hv = have && have.v && typeof have.v === 'object' ? have.v : {}, ht = have && have.t && typeof have.t === 'object' ? have.t : {}, pk = !!(have && have.pack);
  const out = { ver: {}, now: new Date().toISOString(), same: [], delta: {}, advanceCleared: 0 };
  let cases = null;
  // API 89: สำเนาในแคชของทุกตารางที่จะส่ง อ่านในครั้งเดียว (ใช้เฉพาะสำเนาวันนี้ที่ยังไม่เก่ากว่า 1 ชั่วโมง และรุ่นตรง หรือเป็นตารางที่อ่านเฉพาะแถวที่แก้ได้)
  const snapKey = k => k + (k === 'bq' && bqRoom ? '.r' : '') + (k === 'cases' ? '.' + strHash_(JSON.stringify(extraFields_(config || {}))) : '');
  const now0 = Date.now();
  if (pk && !REQ_.snapPre) {   // API 174: อ่านไว้แล้วระหว่างรอ LPCH (tablesPre_ · ครบทุกตาราง)
    const byKey = {};
    // API 159: ตารางที่หน้าเว็บมีรุ่นเดิมแล้ว = อ่านเฉพาะหัวข้อของสำเนา (ดูว่าเก่าเกิน 1 ชั่วโมงไหม) ไม่อ่านชิ้นข้อมูล
    Object.keys(OUT_TABLES).forEach(k => { if (SNAP_SKIP.indexOf(k) < 0) byKey[snapKey(k)] = k; });
    snapPreload_(Object.keys(byKey), (key, m) => !(have && hv[byKey[key]] === verOf(byKey[key])) && m.td === td && now0 - m.b < SNAP_FULL_MS && (m.v === verOf(byKey[key]) || DELTA_TABLES.indexOf(byKey[key]) >= 0));
  }
  // API 159: สำเนาของตารางรุ่นเดิมที่เก่าเกิน 1 ชั่วโมง (สร้างโดย Code.gs รุ่นนี้) = อ่านชีตใหม่เทียบ (ชั่วโมงละครั้งต่อตาราง) · พบการแก้ในชีตโดยตรง = ส่งตารางรุ่นใหม่
  const recheck = (k, v) => { const m = pk && SNAP_SKIP.indexOf(k) < 0 && REQ_.snapMeta && REQ_.snapMeta[snapKey(k)]; return !!m && !!m.h && m.v === v && m.td === td && now0 - m.b >= (REQ_.snapAge || SNAP_FULL_MS); };
  const read = {
    cases: () => (cases = readTable_(ss, 'cases', config)), logs: () => readTable_(ss, 'logs'), leaves: () => readTable_(ss, 'leaves'), duty: () => recentDuty_(ss), ctsim: () => recentCt_(ss),
    appt: () => recentAppt_(ss), reg: () => regRows_(ss), bq: () => recentBq_(ss, config, cases, !bqRoom), jobs: () => jobsFor_(ss, user, config), vac: () => readTable_(ss, 'vac'), spq: () => readTable_(ss, 'spq'),
    dq: () => readTable_(ss, 'dq'), dqLeave: () => readTable_(ss, 'dqLeave'), dqDuty: () => readTable_(ss, 'dqDuty'),
    events: () => readTable_(ss, 'events'), jobLeaves: () => jobLeaves_(ss),
    see: () => recentSee_(ss), rtd: () => recentRtd_(ss),   // API 86
    visit: () => recentVisit_(ss),   // API 90
    roJobs: () => roJobsFor_(ss, user, config),   // API 91
    ncall: () => recentNcall_(ss),   // API 94
    mlog: () => recentMlog_(ss),   // API 100
    notify: () => recentNotify_(ss),   // API 109
    lvack: () => readTable_(ss, 'lvack'),   // API 116
    cck: () => readTable_(ss, 'cck'),   // API 145
    txo: () => recentTxo_(ss),   // API 146
    hdro: () => recentHdro_(ss),   // API 148
    dnote: () => readTable_(ss, 'dnote'),   // API 178
    ptreq: () => ptreqFor_(ss, user, config),   // API 231
  };
  const want = { cases: need.cases, logs: need.logs, leaves: need.leaves, duty: need.duty, ctsim: need.ctsim, appt: need.appt, reg: need.reg, bq: need.bq, jobs: need.jobs, vac: need.vac, spq: need.appt || need.ctsim || need.cases, dq: need.dq, dqLeave: need.dqLeave, dqDuty: need.dqLeave, events: need.events, jobLeaves: need.jobLeaves, see: need.see, rtd: need.rtd, visit: need.visit, roJobs: need.roJobs, ncall: need.ncall, mlog: need.mlog, notify: need.notify, lvack: need.lvack, cck: need.cck, txo: need.txo, hdro: need.hdro, dnote: need.dnote, ptreq: need.ptreq };
  Object.keys(want).forEach(k => {
    if (!want[k]) { out[k] = []; return; }
    const v = verOf(k);
    out.ver[k] = v;
    if (have && hv[k] === v) {
      if (recheck(k, v)) {
        const sn = snapRows_(ss, config, k, snapKey(k), v, read[k], k === 'cases' ? rows => clearAdvance_(ss, config, rows) : null,
          () => { extBump_(OUT_TABLES[k][0]); Object.assign(vers, tableVers_()); return verOf(k); });
        out.advanceCleared += sn.cleared;
        if (sn.ext) { out.ver[k] = sn.v; out[k] = sn.p; (out.src = out.src || {})[k] = 'ext'; return; }
      }
      out.same.push(k);
      return;
    }
    if (have && DELTA_TABLES.indexOf(k) >= 0 && hv[k] && ht[k] && !isNaN(Date.parse(ht[k])) && !(extAt_(OUT_TABLES[k][0]) > String(ht[k]))) {
      const dl = readDelta_(ss, k, k === 'cases' ? config : null, new Date(Date.parse(ht[k]) - DELTA_MARGIN_MS).toISOString());
      if (dl && k === 'reg') regFixNames_(ss, dl.rows);
      if (dl) {
        if (k === 'cases') out.advanceCleared += clearAdvance_(ss, config, dl.rows);
        out.delta[k] = { rows: pk ? pack_(dl.rows) : dl.rows, hash: dl.hash, n: dl.n };
        return;
      }
    }
    // API 89: หน้าเว็บที่รับแบบย่อ = ใช้สำเนาในแคช (ไม่อ่านชีตถ้าไม่เปลี่ยน)
    if (pk && SNAP_SKIP.indexOf(k) < 0) {
      const sn = snapRows_(ss, config, k, snapKey(k), v, read[k], k === 'cases' ? rows => clearAdvance_(ss, config, rows) : null,
        () => { extBump_(OUT_TABLES[k][0]); Object.assign(vers, tableVers_()); return verOf(k); });
      if (sn.v && sn.v !== v) out.ver[k] = sn.v;   // API 159: รุ่นใหม่ (พบการแก้ในชีตโดยตรง)
      out.advanceCleared += sn.cleared;
      out[k] = sn.p;
      (out.src = out.src || {})[k] = sn.from;
      return;
    }
    const rows = read[k]();
    if (k === 'cases') out.advanceCleared += clearAdvance_(ss, config, rows);
    out[k] = pk ? pack_(rows) : rows;
  });
  return out;
}
// แถวที่แก้หลังเวลา since: อ่านคอลัมน์ id และ rev ก่อน แล้วอ่านเฉพาะแถวที่เปลี่ยน (เป็นช่วงต่อกัน) · ค่าตรวจรหัสทั้งตาราง (หน้าเว็บเทียบ: ไม่ตรง = มีแถวถูกลบ)
// ยังไม่มีคอลัมน์ rev / แก้เกิน DELTA_MAX แถว = null (ส่งทั้งตาราง)
function readDelta_(ss, table, cfg, since) {
  const def = tableDef_(table, cfg), sh = sheet_(ss, def.sheet);
  if (!sh) return null;
  const n = sh.getLastRow() - 1;
  if (n < 1) return { rows: [], hash: idsHash_([]), n: 0 };
  const header = headerOf_(sh), rc = header.indexOf(REV_HEAD), cv = rowConv_(def, header, tz_(ss));
  if (rc < 0 || cv.cols[0] < 0) return null;
  const ids = sh.getRange(2, cv.cols[0] + 1, n, 1).getValues(), revs = sh.getRange(2, rc + 1, n, 1).getValues(), all = [], hit = [];
  for (let i = 0; i < n; i++) {
    const id = String(ids[i][0]).trim();
    if (!id) continue;
    all.push(id);
    if (timeOf_(revs[i][0]) > since) hit.push(i);
  }
  if (hit.length > DELTA_MAX) return null;
  const width = sh.getLastColumn(), rows = [];
  for (let k = 0; k < hit.length;) {
    let j = k;
    while (j + 1 < hit.length && hit[j + 1] === hit[j] + 1) j++;
    sh.getRange(2 + hit[k], 1, hit[j] - hit[k] + 1, width).getValues().forEach(r => { if (String(r[cv.cols[0]]).trim() !== '') rows.push(cv.conv(r)); });
    k = j + 1;
  }
  return { rows: rows, hash: idsHash_(all), n: all.length };
}

// ตำแหน่งอื่น (ดูอย่างเดียว) เห็นเฉพาะแถบที่แอดมินติ๊ก "ตำแหน่งอื่น" ใน ตั้งค่า → แถบเมนู
// ส่งเฉพาะตารางที่แถบเหล่านั้นใช้ (ไม่ได้เปิดแถบไหนเลย = ไม่ส่งข้อมูลผู้ป่วยและกิจกรรม) · MP ได้ทุกตาราง
const NAV_PREV = { queue: 'pend', course: 'queue', ctsim: 'course' };
const NAV_LIKE = { pchart: 'reg', evaluate: 'contour', contour: 'appt', reg: 'appt', bq: 'appt', appt: 'ctsim', jobs: 'course', dq: 'reg', consult: 'appt', mpleave: 'queue', rojobs: 'dq', flow: 'course', tdfcalc: 'pend', sendbook: 'pend', nurse: 'dq' };   // sendbook (20 พ.ย.): ทะเบียนหนังสือส่ง = เห็นเท่าแถบงานรอ   // flow (16 พ.ย.): RT Workflow มีข้อมูลผู้ป่วย = เห็นเท่าแถบห้องฉายจนกว่าแอดมินจะตั้ง   // แถบใหม่ที่การตั้งค่าเดิมยังไม่มี: ลงทะเบียน นัดคิวใส่แร่ = สิทธิ์เท่าแถบลงนัด · ลงนัด = เท่าแถบ CT-SIM · RTT/RA Jobs = เท่าแถบห้องฉาย
// แถบลงนัดใช้เคสและรายการ CT-SIM นับจำนวนในปฏิทิน (วันนัด CT · Start RT) · ตารางวันฉาย (ห้องฉาย) แสดงนัดที่ยังไม่ลง CT-SIM
// แถบ RTT/RA Jobs ใช้เคส รายการ CT-SIM และผู้ปฏิบัติงานประจำวันคำนวณงานห้องฉาย/CT · ภาระงาน (jobs) ส่งเฉพาะของตัวเอง (แอดมินได้ทุกคน) · นัด (ลงนัด) = Vac-Lok ที่จองไว้
// แถบลงทะเบียนแสดงนัดของผู้ป่วย · แถบลงนัดและนัดคิวใส่แร่ดึงข้อมูลผู้ป่วยที่ลงทะเบียน · ตารางวันฉาย (ห้องฉาย) ใช้วันนัดใส่แร่เป็นสถานะ HDR อัตโนมัติ · แดชบอร์ดสรุป Brachytherapy จากนัดใส่แร่
const GUEST_TABLES = { cases: ['work', 'pend', 'queue', 'course', 'dash', 'p4p', 'appt', 'jobs', 'consult', 'flow', 'evaluate'], logs: ['work', 'pend', 'logs', 'p4p'], leaves: ['work', 'queue', 'mpleave', 'deptcal'], duty: ['course', 'ctsim', 'jobs'],
  ctsim: ['ctsim', 'work', 'appt', 'contour', 'jobs', 'consult', 'flow'], appt: ['appt', 'ctsim', 'course', 'reg', 'jobs', 'dq', 'consult', 'flow'], jobs: ['jobs', 'nurse'], reg: ['reg', 'appt', 'bq', 'dq', 'consult'], bq: ['bq', 'course', 'dash', 'flow', 'consult'], vac: ['jobs', 'ctsim'],
  dq: ['dq', 'appt', 'consult', 'flow'], dqLeave: ['dq', 'consult', 'rojobs', 'deptcal'], events: ['deptcal'], jobLeaves: ['deptcal', 'jobs', 'nurse'],
  see: ['course', 'consult', 'nurse'], rtd: ['consult', 'nurse', 'course'], visit: ['nurse', 'consult'], roJobs: ['rojobs'],
  ncall: ['nurse', 'ctsim', 'consult', 'course', 'appt', 'bq'],
  // API 100: สถานะเครื่อง = ทุกตำแหน่งของแผนกที่เห็นแถบใดก็ได้ (หน่วยงานภายนอกของ Treatment Summary ไม่ได้)
  mlog: ['reg', 'dq', 'consult', 'nurse', 'appt', 'contour', 'evaluate', 'bq', 'work', 'pend', 'queue', 'course', 'ctsim', 'dash', 'logs', 'p4p', 'mpleave', 'tdfcalc', 'sendbook', 'rojobs', 'jobs', 'deptcal', 'flow', 'settings'] };   // API 94: แถบ Nurse (เลื่อนนัด · ไม่มาตามนัด) · แถบอื่นเห็นป้ายไม่มาตามนัด   // API 86: พบแพทย์วันนี้ · คำสั่งแพทย์ระหว่างฉาย
GUEST_TABLES.lvack = ['mpleave', 'rojobs', 'jobs', 'deptcal', 'queue', 'work', 'dq', 'consult', 'nurse'];   // 212: + แถบ Nurse (วันลา)   // API 116: รับทราบใบลา = แถบที่มีปฏิทินวันลา
GUEST_TABLES.cck = ['chartchk'];   // API 145: Chart check (ตั้งค่า → แถบเมนู · ยังไม่ตั้ง = แอดมินเท่านั้น)
['cases', 'bq', 'rtd'].forEach(t => { if (GUEST_TABLES[t].indexOf('chartchk') < 0) GUEST_TABLES[t].push('chartchk'); });   // ตารางวันฉาย (fx ที่ฉายแล้ว · วันใส่แร่ · Continue RT)
GUEST_TABLES.hdro = ['bq', 'contour', 'evaluate', 'nurse', 'pchart'];
GUEST_TABLES.dnote = ['consult', 'nurse', 'course', 'pchart'];   // API 178: Doctor Note (ห้องตรวจเขียน · Nurse / ตารางวันฉาย / Patient chart อ่าน)   // API 148: HDR Order
GUEST_TABLES.txo = ['contour', 'work', 'pend', 'queue', 'evaluate', 'course', 'pchart', 'chartchk'];   // API 146: Treatment Order = ทุกแถบที่ใช้ใบสั่ง (ดูได้ = เห็นทั้งใบ)
GUEST_TABLES.notify = ['notify'];   // API 110: ประกาศ = ตำแหน่งที่เห็นแถว ประกาศ (ตั้งค่า → แถบเมนู · ยังไม่ตั้ง = ทุกตำแหน่งของแผนก · หน่วยงานภายนอกของ Treatment Summary ไม่ได้)
// แถบ Consult: รอลงนัดแยกตามแพทย์ + ปฏิทินของฟอร์มลงนัด CT+RT   // แจกงานแพทย์: แถบลงนัดแสดงผู้ป่วยที่รอลงนัดแยกตามแพทย์
['cases', 'appt', 'dq', 'ctsim'].forEach(t => { if (GUEST_TABLES[t].indexOf('nurse') < 0) GUEST_TABLES[t].push('nurse'); });   // แถบ Nurse (API 86): CT Order · คำสั่งแพทย์ · Call center
// API 91: RO Jobs → P4P แพทย์ นับผู้ป่วยใหม่ (แจกงานแพทย์) ตรวจติดตาม/เคมีบำบัด (คำสั่งแพทย์ระหว่างฉาย · พบแพทย์นอกตาราง) จำลองการฉาย (CT-SIM) ใส่แร่ contour และ plan evaluation (เคส)
['cases', 'ctsim', 'bq', 'dq', 'rtd', 'visit'].forEach(t => { if (GUEST_TABLES[t].indexOf('rojobs') < 0) GUEST_TABLES[t].push('rojobs'); });
// API 139: Patient chart (ไอคอนข้าง HN · RT Workflow) รวมทุกอย่างของผู้ป่วย = ตารางของผู้ป่วยทุกตาราง (ประกาศตามสิทธิ์ประกาศเดิม)
['cases', 'ctsim', 'appt', 'reg', 'bq', 'dq', 'rtd', 'visit', 'ncall'].forEach(t => { if (GUEST_TABLES[t].indexOf('pchart') < 0) GUEST_TABLES[t].push('pchart'); });
['dq', 'ctsim'].forEach(t => { if (GUEST_TABLES[t].indexOf('reg') < 0) GUEST_TABLES[t].push('reg'); });   // API 189: แถบลงทะเบียน → Standing order (Call center ที่พยาบาลยืนยันแล้ว · CT-SIM ใช้ตัดเคสที่ยกเลิก Course)
// API 231 (PR1): แถบทะเบียนประวัติผู้ป่วย รวมประวัติและเอกสารของผู้ป่วย (ยังไม่ตั้ง = แอดมินเท่านั้น)
['cases', 'ctsim', 'appt', 'reg', 'bq', 'dq', 'txo', 'hdro'].forEach(t => { if (GUEST_TABLES[t].indexOf('ptreg') < 0) GUEST_TABLES[t].push('ptreg'); });
['nurse', 'dq', 'reg'].forEach(v => { if (GUEST_TABLES.bq.indexOf(v) < 0) GUEST_TABLES.bq.push(v); });   // API 237: ใบ Standing order ข้อ 4 นัด HDR (รับ Order · Nurse → Call center · ลงทะเบียน → Standing order)
GUEST_TABLES.ptreq = ['ptreg'];
function guestNeeds_(user, config) {
  const out = {};
  const seen = Object.keys(GUEST_TABLES).reduce((a, t) => a.concat(GUEST_TABLES[t]), []).filter(v => user.via === 'google' || userAccess_(config, v, user));
  Object.keys(GUEST_TABLES).forEach(t => { out[t] = GUEST_TABLES[t].some(v => seen.indexOf(v) >= 0); });
  return out;
}

/**
 * สิทธิ์ของตำแหน่ง (role ใน LPCH) ต่อแถบ: 'edit' = บันทึก/แก้ไขได้ · 'view' = ดูอย่างเดียว · '' = มองไม่เห็น
 * ตั้งที่ ตั้งค่า → แถบเมนู (config.nav[i].access[role]) · ตำแหน่งที่ยังไม่ได้ตั้ง: MP บันทึกได้ทุกแถบที่ "แสดง"
 * ตำแหน่งอื่นดูได้ถ้าติ๊ก "ตำแหน่งอื่น" (แบบเดิม) · แถบใหม่ที่การตั้งค่าเดิมยังไม่มี ทำตามแถบก่อนหน้า (NAV_PREV) หรือแถบที่ระบุ (NAV_LIKE) เหมือนหน้าเว็บ
 */
function navAccess_(config, view, role, base) {
  if (view === TXS_VIEW) return txsNav_(config, role, base);   // API 98
  if (txsOuter_(config, role)) return '';   // API 98: หน่วยงานภายนอก (ตารางหน่วยงานของ Treatment Summary · ไม่ใช่ตำแหน่งของแผนก) เห็นเฉพาะแถบ Treatment Summary
  const nav = config && Array.isArray(config.nav) ? config.nav : [];
  const find = v => nav.filter(x => x && x.view === v)[0];
  let x = find(view);
  if (view === CCK_VIEW || view === PREG_VIEW) {   // API 145: Chart check (ทดลองใช้) · ยังไม่ตั้ง = แอดมินเท่านั้น · แอดมินรองที่ยังไม่ตั้ง = ตามตำแหน่ง
    const ca = x && x.access && typeof x.access === 'object' ? x.access : null;
    const set = r => !!ca && Object.prototype.hasOwnProperty.call(ca, r) && ['edit', 'view', ''].indexOf(ca[r]) >= 0;
    if (role === SUB_ROLE && !set(SUB_ROLE)) return base ? navAccess_(config, view, base) : '';
    if (set(role)) return ca[role];
    return role === ADMIN_ROLE ? 'edit' : '';
  }
  if (!x && NAV_LIKE[view]) return navAccess_(config, NAV_LIKE[view], role, base);
  if (!x) { let p = null; for (let v = view; !p && NAV_PREV[v]; v = NAV_PREV[v]) p = find(NAV_PREV[v]); x = { on: true, guest: p ? p.guest !== false : true }; }
  const acc = x.access && typeof x.access === 'object' ? x.access : null;
  if (role === SUB_ROLE && !(acc && ['edit', 'view', ''].indexOf(acc[SUB_ROLE]) >= 0)) return navAccess_(config, view, base || '');   // แอดมินรอง "ตามตำแหน่ง"
  if (acc && Object.prototype.hasOwnProperty.call(acc, role)) return acc[role] === 'edit' || acc[role] === 'view' ? acc[role] : '';
  if (role === ADMIN_ROLE) return navAccess_(config, view, 'MP');   // ยังไม่ได้ตั้งคอลัมน์ Admin = เท่า MP
  if (x.on === false) return '';
  return LPCH_EDIT_ROLES.indexOf(role) >= 0 ? 'edit' : x.guest !== false ? 'view' : '';
}
// แถบที่ใช้แต่ละตาราง (สิทธิ์บันทึก = บันทึกได้อย่างน้อยหนึ่งแถบในนี้)
const EDIT_VIEWS = { see: ['nurse'], rtd: ['consult'], nurse: ['nurse'], visit: ['nurse'], roJobs: ['rojobs'], ncall: ['nurse'],   // API 94   // API 91: P4P แพทย์ = แถบ RO Jobs   // API 90: พบแพทย์นอกตารางนัด = แถบ Nurse
    // API 86: คำสั่งแพทย์ = ห้องตรวจ · ยืนยัน = แถบ Nurse · API 88: ตารางพบแพทย์ย้ายจากแถบห้องฉายมาแถบ Nurse
  cases: ['work', 'pend', 'queue'], logs: ['logs', 'work', 'pend'], leaves: ['work', 'queue', 'mpleave'], course: ['course'], ctsim: ['ctsim'], appt: ['appt', 'consult'], jobs: ['jobs'], reg: ['reg'], bq: ['bq'], vac: ['jobs', 'ctsim'], dq: ['dq'], events: ['deptcal'] };   // consult (API 69): ลงนัด CT+RT

// ตารางที่เขียนผ่านฟังก์ชันของตัวเองเท่านั้น (ตรวจ PIN และสถานะการลง/แจก) ไม่ผ่าน saveRecord / deleteRecord
const OWN_WRITERS = ['inbox', 'ctsim', 'duty', 'appt', 'jobs', 'reg', 'bq', 'vac', 'spq', 'regArch', 'dq', 'dqLeave', 'dqDuty', 'see', 'rtd', 'visit', 'roJobs', 'ncall', 'mlog', 'notify', 'lvack', 'cck', 'txo', 'hdro', 'dnote', 'ptreq'];
function saveRecord(table, rec, token) { return saveRecord_(table, rec, token, null); }
// edit = { pin }: แก้รายการที่มีอยู่ต้องยืนยัน PIN (ตรวจหลังอ่านแถวภายใต้ล็อก · เดิมอ่านคอลัมน์ id ก่อนล็อกอีกรอบ)
function saveRecord_(table, rec, token, edit) {
  if (OWN_WRITERS.indexOf(table) >= 0) throw new Error('ตาราง ' + table + ' บันทึกผ่านแถบของตัวเองเท่านั้น');
  const u = requireEdit_(token, EDIT_VIEWS[table]);
  tableDef_(table);
  if (!rec || !rec.id) { if (edit) pinChange_(u, edit.pin, false); throw new Error('ไม่มีรหัสรายการ'); }
  return withLock_(() => {
    const ss = ss_();
    const cfg = table === 'cases' ? readConfig_(ss) : null;   // หัวข้อเพิ่มเติมที่แอดมินตั้ง เป็นคอลัมน์ของ Cases
    const x = openRow_(ss, table, cfg, rec.id), sh = x.sh, header = x.header, found = x.row;
    if (edit) pinChange_(u, edit.pin, !!found);
    let fields = tableDef_(table, cfg).fields;
    // เคสที่มีอยู่แล้ว: ช่องของปุ่มบันทึกขั้นตอนเติมได้เฉพาะช่องที่ยังว่าง ไม่เขียนทับหรือลบ (คนอื่นอาจเพิ่งกด)
    // แก้หรือล้างได้ทาง stampCase เท่านั้น
    if (found && table === 'cases') {
      const cur = x.vals;
      fields = fields.filter(f => {
        if (STAMP_FIELDS.indexOf(f[0]) < 0) return true;
        const col = header.indexOf(f[1]);
        return (col < 0 || String(cur[col] == null ? '' : cur[col]).trim() === '') && String(rec[f[0]] == null ? '' : rec[f[0]]).trim() !== '';
      });
    }
    // หน้าเว็บรุ่นเก่าไม่ส่งช่อง src: ไม่ล้างที่มาของรายการที่ดึงจากระบบนัด
    if (table === 'logs' && rec.src === undefined) fields = fields.filter(f => f[0] !== 'src');
    if (table === 'leaves') rec.kind = rec.kind === 'off' ? 'off' : '';   // API 186: วันไม่รับเคส MP
    // 204: _base = ค่าของรายการตอนเปิดฟอร์ม / ก่อนกด (หน้าเว็บส่งมา) · ช่องที่ไม่ได้แก้ = ไม่เขียน (คงค่าล่าสุดในชีต)
    // เดิมเขียนทุกช่องจากสำเนาของหน้าเว็บ: เปิดหน้าต่างแก้เคสค้างไว้ คนอื่นเปลี่ยน Start RT / ห้อง / fraction แล้วกดบันทึกแค่ Note = ค่าเก่ากลับมา
    const base = found && rec._base && typeof rec._base === 'object' && !Array.isArray(rec._base) ? rec._base : null;
    delete rec._base;
    if (base) { const t = v => String(v == null ? '' : v); fields = fields.filter(f => t(rec[f[0]]) !== t(base[f[0]])); }
    if (found && (table === 'cases' || table === 'logs')) ptLock_(u, x.cur, rec, ['hn', 'name'].filter(k => fields.some(f => f[0] === k)));   // API 213 (HA1)
    // 205 (ข้อ 1): เคส / กิจกรรมที่มีอยู่แล้ว ส่งมาทาง saveRecord (ไม่มี PIN) = เติมช่องขั้นตอนที่ยังว่างได้อย่างเดียว (ปุ่ม Finish / Evaluate ของหมวดงานสั้น · เลิกทำ)
    // แก้ช่องอื่นต้องผ่าน editCase / editLog (ตรวจ PIN) · เดิมเรียก saveRecord ตรงจากเครื่องมือของเบราว์เซอร์ = แก้เคสได้โดยไม่ใส่ PIN
    if (found && !edit && (table === 'cases' || table === 'logs')) {
      const t = v => String(v == null ? '' : v).trim();
      fields = fields.filter(f => f[0] !== 'created');   // เวลาสร้างของรายการเดิมไม่เปลี่ยน (ใช้ตัดสินการลบที่ไม่ต้องใส่ PIN)
      if (fields.some(f => STAMP_FIELDS.indexOf(f[0]) < 0 && NOPIN_KEYS.indexOf(f[0]) < 0 && header.indexOf(f[1]) >= 0 && t(rec[f[0]]) !== t(x.cur[f[0]])))
        throw new Error('แก้ไขรายการที่บันทึกไว้แล้วต้องยืนยันด้วยรหัส PIN · โหลดหน้าเว็บใหม่แล้วกดแก้ไขอีกครั้ง');
    }
    // 205 (ข้อ 1): ชื่อผู้กดขั้นตอน (Finish โดย, Dose check โดย ฯลฯ) = บัญชีที่เข้าสู่ระบบ ไม่ใช่ชื่อที่หน้าเว็บส่งมา
    if (table === 'cases') {
      const t = v => String(v == null ? '' : v).trim(), name = String(u.name || u.username || u.me || ''), on = k => fields.some(f => f[0] === k);
      BY_STEPS.forEach(s => {
        const by = s + 'By';
        if (!(on(s) && t(rec[s])) && !(on(by) && t(rec[by]))) return;
        rec[by] = name;
        if (!on(by) && !(found && t(x.cur[by]))) fields = fields.concat(TABLES.cases.fields.filter(f => f[0] === by));
      });
    }
    const merged = writeFields_(sh, found || sh.getLastRow() + 1, header, fields, rec, found ? x.vals : null);
    return base ? x.cv.conv(merged) : rec;   // 204: ส่งแถวในชีตหลังบันทึก (รวมช่องที่คนอื่นแก้) ให้หน้าเว็บแสดงค่าล่าสุด · ไม่มี base = แบบเดิม
  });
}

/**
 * แจกเคสใหม่ภายใต้ล็อก ผู้ใช้หลายคนกดพร้อมกันก็ไม่ได้คนซ้ำ
 * รับได้หลายเคส (หลายเทคนิคของผู้ป่วยคนเดียว) เคสแรกเลือก MP ตามคิวของเทคนิคนั้น
 * how = 'follow' ให้ MP คนเดียวกับเคสแรก (คิวไม่ขยับ หักคิวเมื่อวนมาถึง) · how = 'manual' ใช้ MP ที่เลือกมา
 * how = 'replan' (API 68) เคสเดิมของผู้ป่วยที่กำลังฉาย ให้ MP คนเดิมที่ส่งมา ไม่เกี่ยวกับคิว (เหมือนงานวางแผนใหม่)
 */
function addCases(recs, token) {
  const u = requireEdit_(token, ['work']);
  if (!Array.isArray(recs) || !recs.length) throw new Error('ไม่มีเคสที่จะแจก');
  return withLock_(() => {
    const ss = ss_();
    const cfg = readConfig_(ss) || {};
    const staff = Array.isArray(cfg.staff) && cfg.staff.length ? cfg.staff : DEFAULT_STAFF.map(code => ({ code: code, active: true }));
    const leaves = readTable_(ss, 'leaves');
    // คิว (pickNext_) และงานซ้ำ (openJobs_) ใช้แค่ช่องเหล่านี้ · อ่านทั้งชีต Cases (60+ คอลัมน์) ช้าตามจำนวนเคสสะสม
    const cases = readCols_(ss, 'cases', cfg, ['cat', 'mp', 'how', 'n', 'in', 'created', 'hn', 'pc', 'rt', 'replan']);
    const today = Utilities.formatDate(new Date(), tz_(ss), 'yyyy-MM-dd');
    const out = [], made = [], dupAt = [];
    recs.forEach(rec => {
      if (!rec || !rec.cat) throw new Error('เลือกเทคนิคก่อนแจกเคส');
      // 204: ไม่สร้างงานซ้ำ (P4P นับซ้ำ) · id ที่บันทึกไปแล้ว (ส่งซ้ำตอนเน็ตหลุด) · งานบริเวณเพิ่มเติมของเคสเดิม + บริเวณเดิมที่มีอยู่แล้ว (2 เครื่องแจกพร้อมกัน) = คืนงานที่มีอยู่
      const sm = jobMeta_(rec), have = (rec.id && cases.filter(c => String(c.id) === String(rec.id))[0])
        || (sm && sm.kind === 'site' && sm.sid ? cases.filter(c => { const m = jobMeta_(c); return m && m.kind === 'site' && String(m.of) === String(sm.of) && String(m.sid) === String(sm.sid); })[0] : null);
      if (have) { dupAt.push(out.length); out.push(have); return; }
      const cat = (cfg.cats || []).filter(c => c.id === rec.cat)[0];
      // API 71: HN นี้มีงานเทคนิคเดียวกันที่ยังไม่ Plan complete = ถามยืนยันก่อน (dupOk = ผู้ใช้กดยืนยันแจกเพิ่มแล้ว) · งานบริเวณเพิ่มเติมไม่ตรวจ
      const meta = jobMeta_(rec);
      if (meta && meta.kind === 'revise') {   // API 72: ส่งแก้แผน = งานเดิมส่งแก้ได้ครั้งเดียว (กดซ้ำ · สองเครื่องพร้อมกัน)
        const prev = cases.filter(c => { const m = jobMeta_(c); return m && m.kind === 'revise' && m.of === meta.of; })[0];
        if (prev) throw new Error('งานนี้ส่งแก้แผนไปแล้ว (' + jobText_(prev, cfg) + ') · โหลดหน้าใหม่');
      }
      if (!rec.dupOk && !(meta && (meta.kind === 'site' || meta.kind === 'revise'))) {
        const dup = openJobs_(cases, cfg, rec.hn, rec.cat, '', !!rec.planJob);   // planJob = หน้าเว็บบอกว่าเป็นหมวดวางแผน (ชีตที่ยังไม่เคยบันทึกตั้งค่าหมวด)
        if (dup.length) throw new Error('DUPJOB|HN ' + rec.hn + ' มีงาน ' + dup.map(c => jobText_(c, cfg)).join(' | ') + ' ที่ยังไม่ Plan complete อยู่แล้ว · แจกซ้ำจะนับแต้มซ้ำ · ถ้าต้องการแจกเพิ่มจริง กด "แจกเคส" อีกครั้ง');
      }
      const byDay = cat ? cat.rotate === 'day' || cat.rotate === false : DAY_ROTATE_CATS.indexOf(rec.cat) >= 0;
      const date = rec.in || today;
      if (rec.how === 'manual' || rec.how === 'replan') {
        rec.mp = String(rec.mp || '').toUpperCase();
        if (!staff.some(s => String(s.code).toUpperCase() === rec.mp)) throw new Error('ไม่พบรหัสนักฟิสิกส์ ' + rec.mp);
      } else if (rec.how === 'follow' && out.length) {
        rec.mp = out[0].mp;
      } else {
        rec.how = 'auto';
        rec.mp = pickNext_({
          staff: staff, leaves: leaves, date: date, byDay: byDay,
          cases: cases.filter(c => c.cat === rec.cat),
          pointer: (cfg.queue || {})[rec.cat] || null, skips: catSkips_(cfg, rec.cat), manualFrom: manualFrom_(cfg), fairFrom: manualFrom_(cfg),
        });
      }
      if (!rec.mp) throw new Error((cat ? cat.label + ': ' : '') + 'ไม่มีนักฟิสิกส์ที่รับเคสได้ในวันนั้น (ลา ไม่รับเคส หรือปิดการปฏิบัติงานทุกคน)');
      rec.id = rec.id || Utilities.getUuid();
      rec.in = date;
      rec.created = new Date().toISOString();
      cases.push(rec);
      out.push(rec);
      made.push(rec);
    });
    const sh = tableSheet_(ss, 'cases', cfg);
    const header = headerOf_(sh);
    const fields = tableDef_('cases', cfg).fields;
    const base = sh.getLastRow();
    made.forEach((rec, i) => writeFields_(sh, base + 1 + i, header, fields, rec, null));
    dupAt.forEach(i => { const x = openRow_(ss, 'cases', cfg, out[i].id); if (x.cur) out[i] = x.cur; });   // 204: งานที่มีอยู่แล้ว = ทุกช่องจากชีต
    // แจกจากรายการของแถบ CT-SIM (ctFrom = id ของรายการนั้น): บันทึกว่าแจกแล้วเป็นเคสไหน ใครแจก
    const ctFrom = String((recs[0] && recs[0].ctFrom) || '').trim();
    if (ctFrom) {
      const x = openRow_(ss, 'ctsim', null, ctFrom);
      const set = { took: out.map(r => r.id).join(', '), tookBy: String(u.name || u.username || u.me || ''), tookAt: Utilities.formatDate(new Date(), tz_(ss), 'yyyy-MM-dd HH:mm') };
      if (x.row) writeFields_(x.sh, x.row, x.header, TABLES.ctsim.fields.filter(f => f[0] in set), set, x.vals);
    }
    return out;
  });
}

// เคสเลือกเองนับในคิวเฉพาะวัน In ตั้งแต่ config.manualFrom (API 52 · ไม่เคยตั้ง = 2026-11-01 ตามหน้าเว็บ · ว่าง = ทุกเคส)
const MANUAL_FROM_DEFAULT = '2026-11-01';
function manualFrom_(cfg) {
  if (!cfg || !('manualFrom' in cfg)) return MANUAL_FROM_DEFAULT;
  const v = String(cfg.manualFrom || '');
  return /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '';
}
// หักคิวรายเดือนของเทคนิคนี้ { 'YYYY-MM': { code: n } } จาก config.skips { 'YYYY-MM': { cat: { code: n } } }
function catSkips_(cfg, cat) {
  const all = cfg && cfg.skips && typeof cfg.skips === 'object' ? cfg.skips : {}, out = {};
  Object.keys(all).forEach(ym => { if (all[ym] && all[ym][cat]) out[ym] = all[ym][cat]; });
  return out;
}

function addCase(rec, token) {
  return addCases([rec], token)[0];
}

/*
 * คิวหมุนเวียนของแต่ละเทคนิค (โค้ดชุดเดียวกับ pickNext ใน index.html)
 * - แจกอัตโนมัติ: ไปที่คนถัดจากคนที่ได้เคสอัตโนมัติล่าสุด ตามลำดับทีม JR → WM → NY → WS
 * - แจกเอง (how = 'manual') หรือตามเทคนิคแรก (how = 'follow'): คิวไม่ขยับ แต่คนที่ได้ไปจะถูกข้าม 1 ครั้งเมื่อคิววนมาถึง
 * - ข้ามคนที่ลาในวันนั้นหรือปิด "ปฏิบัติงาน" (เคสเลือกเองที่ค้างยังรออยู่)
 * - วันไม่รับเคส (วันลา kind = off · API 186): ข้ามไปก่อน คนถัดไปรับแทน แล้วคืนคิวให้เมื่อคิววนถึงคนที่รับแทน (ไม่เสียคิว)
 * - byDay: เคสวันเดียวกันให้คนเดิม (Brachy/Hyperthermia) วันใหม่จึงวนต่อ
 * - pointer: ตำแหน่งคิวที่ตั้งเองในหน้าตั้งค่า มีผลกับเคสที่แจกหลังจากนั้น
 * - skips: หักคิวรายเดือนที่แอดมินตั้ง ข้ามคนนั้นตามจำนวนครั้งเมื่อคิววนมาถึง (เหมือนเคสเลือกเอง)
 */
function pickNext_(o, trace) {
  const staff = o.staff, n = staff.length;
  if (!n) return '';
  const idx = code => staff.findIndex(s => s.code === code);
  // .38: ใบลาแยกตามคน · 2026-12-09.4 (API 186): วันไม่รับเคส (kind off) แยกจากวันลา
  const lv = new Map(), nc = new Map();
  o.leaves.forEach(l => { const m = l.kind === 'off' ? nc : lv; if (!m.has(l.mp)) m.set(l.mp, []); m.get(l.mp).push(l); });
  const has = (m, code, day) => { const a = m.get(code); return !!a && a.some(l => l.from <= day && day <= (l.to || l.from)); };
  const away = (code, day) => has(lv, code, day);   // ลา: ข้าม คิวนี้เสียไป
  const off = (code, day) => has(nc, code, day);   // วันไม่รับเคส: ข้ามไปก่อน ไม่เสียคิว
  const free = (i, day) => staff[i].active !== false && !away(staff[i].code, day);
  const take = (i, day) => free(i, day) && !off(staff[i].code, day);
  // เดินคิวจาก start: ข้ามคนที่ลา / ปิดปฏิบัติงาน และหักเคสเลือกเองที่ค้างอยู่ทีละ 1
  // ถึงคิวคนที่ไม่รับเคสวันนั้น: คนที่รับเคสได้ที่ติดค้างน้อยที่สุด (รอหักคิว + รับแทนอยู่) ถัดจากคนนั้นตามลำดับรับแทน แล้วคืนคิวให้เมื่อคิววนถึงคนรับแทน (เหมือนวันลาแพทย์)
  // คืน { i: คนที่ได้เคส, at: ช่องคิวของใคร, kind: own | cover | repay } · ไม่มีใครรับได้ = null · s = { cr: รอหักคิว, owe: [{ by, to }] รับแทนไว้ }
  const select = (start, day, s, skipped) => {
    const cr = s.cr;
    let limit = n;
    Object.keys(cr).forEach(k => { limit += n * cr[k]; });
    for (let step = 0; step < limit; step++) {
      const i = (start + step) % n, code = staff[i].code;
      if (!free(i, day)) { if (skipped && step < n) skipped.push({ code: code, why: 'away' }); continue; }
      if (cr[code] > 0) { cr[code]--; if (skipped) skipped.push({ code: code, why: 'manual' }); continue; }
      if (off(code, day)) {
        let y = -1, best = 0;
        for (let j = 1; j < n; j++) {
          const q = (i + j) % n, c = staff[q].code;
          if (!take(q, day)) continue;
          let load = Math.max(0, cr[c] || 0);
          s.owe.forEach(e => { if (e.by === c) load++; });
          if (y < 0 || load < best) { y = q; best = load; }
        }
        if (y < 0) return null;
        if (skipped) skipped.push({ code: code, why: 'off', by: staff[y].code });
        s.owe.push({ by: staff[y].code, to: code });
        return { i: y, at: i, kind: 'cover' };
      }
      let w = -1;
      for (let j = 0; j < s.owe.length && w < 0; j++) { const e = s.owe[j]; if (e.by === code && idx(e.to) >= 0 && take(idx(e.to), day)) w = j; }
      if (w < 0) return { i: i, at: i, kind: 'own' };
      const e = s.owe.splice(w, 1)[0];
      return { i: idx(e.to), at: i, kind: 'repay' };
    }
    return null;
  };
  const pointer = o.pointer && idx(o.pointer.code) >= 0 ? o.pointer : null;
  const copy = s => ({ cr: Object.assign({}, s.cr), owe: s.owe.slice() });
  let st = { cr: {}, owe: [] }, p = 0, lastAuto = null, lastAt = 0, pointerDone = !pointer;
  // หักคิวรายเดือนที่แอดมินตั้ง (o.skips = { 'YYYY-MM': { code: n } }): นับตั้งแต่ต้นเดือนนั้น ใช้ไม่หมดยกไปเดือนถัดไป
  const skipDays = Object.keys(o.skips || {}).filter(ym => ym <= String(o.date || '').slice(0, 7)).map(ym => ({ created: ym + '-01', skip: o.skips[ym] }));
  const list = o.cases.concat(skipDays).sort((a, b) => (a.created < b.created ? -1 : a.created > b.created ? 1 : 0));
  list.forEach(c => {
    if (!pointerDone && c.created >= pointer.at) { p = idx(pointer.code); pointerDone = true; lastAuto = null; }
    const credit = st.cr;
    if (c.skip) { Object.keys(c.skip).forEach(code => { const m = Math.min(50, Math.max(0, Math.floor(+c.skip[code]) || 0)); if (m && idx(code) >= 0) credit[code] = (credit[code] || 0) + m; }); return; }
    const j = idx(c.mp);
    if (j < 0) return;
    // จำนวนครั้ง k: ได้คิวนี้ไปแล้ว k คิว (เคสเลือกเอง/เทคนิคถัดไปหัก k ครั้ง เคสตามคิวหักเพิ่ม k - 1 ครั้ง)
    const k = Math.min(50, Math.max(1, Math.floor(+c.n) || 1));
    if (o.manualFrom && c.how === 'manual' && String(c.in || String(c.created || '').slice(0, 10)) < o.manualFrom) return;   // เลือกเองก่อนเริ่มนับ: ไม่ข้ามคนนั้น
    if (c.how === 'manual' || c.how === 'follow') { credit[c.mp] = (credit[c.mp] || 0) + k; return; }
    if (c.how === 'replan') return;   // งานวางแผนใหม่ให้ MP คนเดิม: ไม่เกี่ยวกับคิว
    const same = !!(o.byDay && lastAuto && lastAuto.in === c.in && lastAuto.mp === c.mp);
    const trial = copy(st), res = select(p, c.in, trial), hit = !!res && res.i === j;
    // ไม่ตรงคิว ตั้งแต่วันเริ่มใช้ระบบเต็ม (o.fairFrom): คิวไม่ขยับ คนที่ถึงคิวยังได้เคสตามลำดับ · คนที่ได้ไปถูกข้ามเมื่อคิววนมาถึง (เหมือนเคสเลือกเอง)
    if (!hit && o.fairFrom && String(c.in || String(c.created || '').slice(0, 10)) >= o.fairFrom && !same) { credit[c.mp] = (credit[c.mp] || 0) + k; lastAuto = c; lastAt = j; return; }
    if (hit) st = trial;
    // ช่องคิวของเคสนี้: ตรงคิว = ช่องที่เดินถึง (รับแทน / คืนคิว = ช่องของคนอื่น) · วันเดียวกันคนเดิม = ต่อจากช่องเดิม · อื่น ๆ = คนที่ได้
    const at = hit ? res.at : same ? lastAt : j;
    p = (at + 1) % n;
    if (k > 1) st.cr[c.mp] = (st.cr[c.mp] || 0) + k - 1;
    lastAuto = c;
    lastAt = at;
  });
  if (!pointerDone) { p = idx(pointer.code); lastAuto = null; }
  if (trace) { trace.start = staff[p].code; trace.credit = Object.assign({}, st.cr); trace.owe = st.owe.slice(); trace.skipped = []; }
  if (o.byDay && lastAuto && lastAuto.in === o.date && take(idx(lastAuto.mp), o.date)) return lastAuto.mp;
  const r = select(p, o.date, st, trace ? trace.skipped : null);
  if (trace) trace.res = r ? { code: staff[r.i].code, owner: staff[r.at].code, kind: r.kind } : null;
  return r ? staff[r.i].code : '';
}

function deleteRecord(table, id, token) { return deleteRecord_(table, id, token, false); }
// 205 (ข้อ 1): ลบเคส / กิจกรรมโดยไม่ผ่าน removeCase / removeLog (ไม่มี PIN) = ได้เฉพาะรายการที่เพิ่งสร้าง (ปุ่ม เลิกทำ หลังแจกเคส)
// เดิมเรียก deleteRecord ตรงจากเครื่องมือของเบราว์เซอร์ = ลบเคสเก่าได้โดยไม่ใส่ PIN
const FRESH_DEL_MS = 10 * 60000;
function deleteRecord_(table, id, token, pinOk) {
  if (OWN_WRITERS.indexOf(table) >= 0) throw new Error('ตาราง ' + table + ' ลบผ่านแถบของตัวเองเท่านั้น');
  requireEdit_(token, EDIT_VIEWS[table]);
  tableDef_(table);
  return withLock_(() => {
    const sh = tableSheet_(ss_(), table), header = headerOf_(sh);
    const row = findRow_(sh, header.indexOf('id') + 1, id);
    if (row && !pinOk && (table === 'cases' || table === 'logs')) {
      const col = header.indexOf('Created'), v = col >= 0 ? sh.getRange(row, col + 1).getValue() : '';
      const at = Object.prototype.toString.call(v) === '[object Date]' ? v.getTime() : Date.parse(String(v == null ? '' : v).trim()), now = Date.now();
      if (!(at > now - FRESH_DEL_MS && at < now + 5 * 60000)) throw new Error('ลบรายการที่บันทึกไว้แล้วต้องยืนยันด้วยรหัส PIN · โหลดหน้าเว็บใหม่แล้วกดลบอีกครั้ง');
    }
    if (row) delRow_(sh, row, header);
    return !!row;
  });
}

// หน้าแก้ไขเคส: บันทึกหรือลบต้องยืนยันด้วยรหัส PIN ของคนที่เข้าสู่ระบบ (เหมือนปุ่มบันทึกขั้นตอน)
function editCase(rec, pin, token) {
  return saveRecord_('cases', rec, token, { pin: pin });
}

function removeCase(id, pin, token) {
  pinChange_(requireEdit_(token, EDIT_VIEWS.cases), pin, true);
  return deleteRecord_('cases', id, token, true);
}

// หน้าแก้ไขกิจกรรม (RC งานวิชาการ ฯลฯ): บันทึกการแก้ไขหรือลบต้องยืนยันด้วยรหัส PIN เหมือนหน้าแก้ไขเคส
function editLog(rec, pin, token) {
  return saveRecord_('logs', rec, token, { pin: pin });
}

function removeLog(id, pin, token) {
  pinChange_(requireEdit_(token, EDIT_VIEWS.logs), pin, true);
  return deleteRecord_('logs', id, token, true);
}

/* ---------- ปฏิทินแผนก (API 79): กิจกรรมของแผนก · วันลา RTT/RA ของทุกคน ---------- */
// เพิ่ม / แก้กิจกรรม (แถบ ปฏิทินแผนก บันทึกได้) · มีอยู่แล้ว = แก้ ต้องยืนยัน PIN
function evSave(rec, pin, token) {
  rec = rec && typeof rec === 'object' ? rec : {};
  const u = requireEdit_(token, EDIT_VIEWS.events);
  const cut = (v, n) => String(v == null ? '' : v).trim().slice(0, n), isDate = v => /^\d{4}-\d{2}-\d{2}$/.test(v);
  const r = { id: cut(rec.id, 80), title: cut(rec.title, 120), from: cut(rec.from, 10), to: cut(rec.to, 10) || cut(rec.from, 10), note: cut(rec.note, 500),
    by: cut(rec.by, 120) || String(u.name || u.username || u.me || ''), created: cut(rec.created, 40), updated: cut(rec.updated, 40) };
  if (!r.id) throw new Error('ไม่มีรหัสรายการ');
  if (!r.title) throw new Error('กรอกชื่อกิจกรรม');
  if (!isDate(r.from) || !isDate(r.to)) throw new Error('วันที่ไม่ถูกต้อง');
  if (r.to < r.from) throw new Error('วันสิ้นสุดต้องไม่ก่อนวันเริ่ม');
  return saveRecord_('events', r, token, { pin: pin });
}
function evRemove(id, pin, token) {
  pinChange_(requireEdit_(token, EDIT_VIEWS.events), pin, true);
  return deleteRecord('events', id, token);
}
// วันลาในแบบฟอร์ม RTT/RA Jobs ของทุกคน (เฉพาะวันลา ไม่ส่งภาระงาน)
function jobLeaves_(ss) {
  const out = [];
  readTable_(ss, 'jobs').forEach(j => {
    let ls = [];
    try { ls = JSON.parse(j.leaves || '[]'); } catch (e) { ls = []; }
    (Array.isArray(ls) ? ls : []).forEach((l, i) => {
      if (l && /^\d{4}-\d{2}-\d{2}$/.test(String(l.date || ''))) out.push({ id: String(j.id || '') + '#' + i, who: String(j.who || ''), date: String(l.date), type: String(l.type || ''), half: !!l.half, at: /^\d{4}-\d{2}-\d{2}$/.test(String(l.at || '')) ? String(l.at) : '', kind: String(j.kind || '') === 'ns' ? 'ns' : '' });   // 212: kind ns = วันลา Nurse
    });
  });
  return out;
}

// ยกเลิกวันลา: ลบของที่บันทึกไว้ ต้องใส่ PIN
function removeLeave(id, pin, token) {
  pinChange_(requireEdit_(token, EDIT_VIEWS.leaves), pin, true);
  return deleteRecord('leaves', id, token);
}

// API 193: แอดมินหลักกดบันทึกในหน้าตั้งค่า = หน้าเว็บส่งรหัส PIN มาด้วย ตรวจแบบเดียวกับงานแก้ไขอื่น (ใส่ผิดเกินกำหนด = ล็อก 5 นาที)
// หน้าเว็บรุ่นเก่า / ปุ่มลัดที่บันทึกการตั้งค่าบางส่วน (เช่น คิวถัดไป) ส่ง 2 ค่า (ไม่มี pin) = บันทึกได้แบบเดิม
// 204: base = { keys: หัวข้อที่หน้านี้แก้, v: ค่าเดิมของหัวข้อนั้น } (หน้าเว็บส่ง 4 ค่า) = เขียนเฉพาะหัวข้อที่แก้ หัวข้ออื่นใช้ค่าล่าสุดในชีต
// (เปิดหน้าตั้งค่าค้างไว้ระหว่างที่คนอื่นแก้เบอร์โทรตัวเอง / ดึง Vac-Lok / อนุมัติคำขอ = ไม่หาย) · ไม่ส่ง base = เขียนทั้งชุดแบบเดิม
function saveConfig(config, pin, base, token) {
  if (arguments.length < 3) { token = pin; pin = null; base = null; }
  else if (arguments.length < 4) { token = base; base = null; }
  const u = who_(token);
  if (!u.isAdmin) throw new Error('แก้การตั้งค่าได้เฉพาะแอดมิน' + (u.name ? ' (' + u.name + ' ไม่ใช่แอดมิน)' : ''));
  if (pin != null) pinChange_(u, pin, true);
  let tgCh = false;
  const out = withLock_(() => {
    const cur = readConfig_(ss_()), old = cur || {}, nw = cur ? cfgApply_(old, config || {}, base) : config || {};
    const keys = Object.keys(Object.assign({}, old, nw)).filter(k => JSON.stringify(old[k]) !== JSON.stringify(nw[k]));
    if (u.subFull && keys.indexOf('admins') >= 0) throw new Error(ADMINS_MAIN_MSG_);   // API 214 (SF1)
    writeConfig_(ss_(), nw);
    if (keys.length) audit_('config', '', '', 'edit', { 'หัวข้อที่แก้': keys.join(', ') });   // API 73: ประวัติการแก้ตั้งค่า (เฉพาะชื่อหัวข้อ)
    try { CacheService.getScriptCache().remove('appName'); } catch (e) { /* แคชใช้ไม่ได้: ชื่อแท็บเปลี่ยนภายใน 6 ชั่วโมง */ }
    tgCh = keys.indexOf('tg') >= 0;
    return true;
  });
  if (tgCh) { try { const ss = ss_(); dmpEnsure_(ss, readConfig_(ss) || {}, 'config'); } catch (e) { console.log('dmpEnsure_ ' + e); } }   // API 219: เปิด / ปิด / เปลี่ยนเวลา เวร MP → ตั้งตัวตั้งเวลาใหม่ทันที
  return out;
}

// 204: รวมแบบ 3 ทาง · ค่าของหน้านี้เท่ากับค่าเดิม (ไม่ได้แก้) = ค่าล่าสุดในชีต · object = รวมรายช่องแบบเดียวกัน · อื่น ๆ (รายการ / ข้อความ) = ค่าของหน้านี้
function cfgMerge_(cur, mine, base) {
  const obj = v => !!v && typeof v === 'object' && !Array.isArray(v);
  if (JSON.stringify(mine) === JSON.stringify(base)) return cur;
  if (!obj(cur) || !obj(mine) || !obj(base)) return mine;
  const out = {};
  Object.keys(Object.assign({}, cur, mine)).forEach(k => { if (k === '__proto__') return; const v = cfgMerge_(cur[k], mine[k], base[k]); if (v !== undefined) out[k] = v; });
  return out;
}
function cfgApply_(old, nw, base) {
  if (!base || typeof base !== 'object' || !Array.isArray(base.keys)) return nw;
  const v = base.v && typeof base.v === 'object' ? base.v : {}, out = {};
  Object.keys(old).forEach(k => { out[k] = old[k]; });
  base.keys.map(String).forEach(k => {
    if (!k || k === '__proto__') return;
    const x = cfgMerge_(old[k], nw[k], v[k]);
    if (x === undefined) delete out[k]; else out[k] = x;
  });
  return out;
}

/* ---------- แอดมินรอง: แก้การตั้งค่าบางหมวด ทุกการแก้เป็นคำขอ มีผลเมื่อแอดมินหลักอนุมัติ ---------- */
// หมวดในหน้าตั้งค่า → คีย์ของ Config (ตรงกับ CFG_TABS ในหน้าเว็บ) · คีย์ที่ไม่อยู่ในหมวดใด (admins, subAdmins ฯลฯ) = แอดมินหลักเท่านั้น
const CFG_TABS = {
  team: ['staff', 'doctors', 'crew', 'teams', 'leave'],   // leave (API 116): ใบลา (เขียนที่ · หัวหน้ากลุ่มงาน · รักษาการแทน · หัวหน้างานของแต่ละทีม)   // teams (API 91): ตำแหน่งหัวหน้า/ลูกน้องของแต่ละทีม
  case: ['queue', 'skips', 'manualFrom', 'rate', 'p4pGroup', 'cats', 'types', 'aims', 'techniques', 'freqs', 'areas', 'rooms', 'fields', 'required', 'defaults', 'icdExtra', 'qa', 'qaSee', 'caseView'],
  p4p: ['positions', 'guarantee', 'acts', 'carry', 'brachySync', 'tdfSync'],
  room: ['ptags', 'mobility', 'igrt', 'qColors', 'queues', 'fxTypes', 'moveReplan', 'cpTreat', 'fxSeen', 'fxAdj', 'fxgHead', 'fxgParts', 'quota', 'dayMax', 'gapWarn', 'dutyRoles', 'ptForm', 'delGuard', 'machine', 'fxSee'],   // machine (API 100): สถานะเครื่อง · fxSee (API 104)
  tabs: ['reg', 'dq', 'appt', 'order', 'bq', 'ct', 'jobs', 'vac', 'flow', 'tdfApp', 'roP4p', 'sendBook', 'sendBookRtt', 'noShow'],   // sendBookRtt (API 158): ทะเบียนหนังสือส่ง (RTT)   // noShow (API 127): ประกาศเมื่อผู้ป่วยไม่มา   // flow (16 พ.ย.): คอลัมน์ RT Workflow · tdfApp (17 พ.ย.): ลิงก์เว็บ TDF
  form: ['formRules'],   // 13 พ.ย.: ตั้งค่า → ฟอร์ม (ค่าเริ่มต้นของฟอร์มตามตัวเลือก)
  cols: ['cols'],        // 13 พ.ย.: ตั้งค่า → Column แสดงผล (ค่าเริ่มต้นของคอลัมน์)
  sys: ['pin', 'holidays', 'appName', 'appSub', 'logo', 'nav', 'roles', 'boxes', 'security', 'subHide', 'subRo', 'subOrder', 'subName', 'icons', 'tg', 'iconsOff', 'msg', 'ntfLink', 'xmas', 'navStyle', 'navPos', 'online'],   // navPos (2026-12-16.1): ตำแหน่งแถบเมนูบนคอมพิวเตอร์ (แอดมินรองหมวดระบบแก้ได้)   // subRo (2026-12-09.3): แถบย่อยที่ตำแหน่งดูได้อย่างเดียว (แอดมินรองหมวดระบบแก้ได้)   // navStyle (2026-12-07.1): รูปแบบแถบเมนู (แอดมินรองหมวดระบบแก้ได้)   // xmas (2026-12-03.1): ธีมคริสต์มาส   // subName (API 134): ชื่อแถบย่อย   // ntfLink (API 132): ลิงก์ประกาศ   // msg (API 124): ข้อความส่วนตัว   // iconsOff (API 115): ไอคอนบนแถบเมนูที่ปิด   // tg (API 113): ประกาศ → Telegram (กลุ่มของแต่ละอาชีพ · token อยู่ใน Script Properties)   // icons (16 พ.ย.): ลำดับไอคอนหน้าแถบเมนู · subOrder (API 105): ลำดับแถบย่อย
};
const CFG_REQ_MAX = 49000;   // ตัวอักษรต่อช่อง (ชีตรับได้ 50,000)
const CFG_REQ_DAYS = 30;     // คำขอที่ตัดสินแล้วแสดงย้อนหลัง

// แถวของผู้ใช้นี้ในรายชื่อแอดมินรอง (config.subAdmins [{ user: ชื่อผู้ใช้หรืออีเมล RO Workspace, tabs }]) · ไม่อยู่ = null
function subEntry_(cfg, p) {
  const list = cfg && Array.isArray(cfg.subAdmins) ? cfg.subAdmins : [];
  const me = [String(p.username || '').toLowerCase(), String(p.email || '').toLowerCase()].filter(Boolean);
  return list.filter(s => s && String(s.user || '').trim() && me.indexOf(String(s.user || '').trim().toLowerCase()) >= 0)[0] || null;
}
// หมวดที่แอดมินรองคนนี้แก้ได้ · API 105: all (ค่าเริ่มต้น · ไม่ได้ตั้ง all: false) = ทุกหมวดเท่าแอดมินหลัก รวมหัวข้อแอดมิน ('*' = ทุกส่วนของการตั้งค่า) · ทุกการแก้ยังเป็นคำขอรอแอดมินหลักอนุมัติ
const SUB_ALL = '*';
function subTabs_(cfg, p) {
  const x = subEntry_(cfg, p);
  if (!x) return [];
  if (x.all !== false) return Object.keys(CFG_TABS).concat(SUB_ALL);
  return Array.isArray(x.tabs) ? x.tabs.map(String).filter((t, i, a) => CFG_TABS[t] && a.indexOf(t) === i) : [];
}
const subAll_ = u => !!(u && u.sub && u.sub.indexOf(SUB_ALL) >= 0);
// API 214 (SF1): แอดมินหลัก = แอดมินที่ไม่ใช่แอดมินรองแบบทุกหมวด (บัญชี Google ที่เป็นแอดมิน = แอดมินหลัก)
const mainAdmin_ = u => !!(u && u.isAdmin && !u.subFull);
const ADMINS_MAIN_MSG_ = 'รายชื่อแอดมินหลักแก้ได้เฉพาะแอดมินหลัก (แอดมินรองแก้ส่วนอื่นได้ทั้งหมด)';
function cfgTabOf_(key) {
  for (const t in CFG_TABS) if (CFG_TABS[t].indexOf(key) >= 0) return t;
  return '';
}
// คีย์ที่แก้นอกหมวดที่ได้รับสิทธิ์ · renames (แก้ชื่อตัวเลือก) ดูทีละรายการตามหมวดของรายการนั้น
function cfgReqBad_(cfg, changes, tabs) {
  if (tabs.indexOf(SUB_ALL) >= 0) return [];   // API 105: แอดมินรองแบบทุกหมวด
  const bad = [];
  Object.keys(changes).forEach(k => {
    if (k === 'renames') {
      const a = cfg.renames && typeof cfg.renames === 'object' ? cfg.renames : {}, b = changes.renames && typeof changes.renames === 'object' ? changes.renames : {};
      Object.keys(Object.assign({}, a, b)).forEach(rk => {
        if (JSON.stringify(a[rk] || null) === JSON.stringify(b[rk] || null)) return;
        if (tabs.indexOf(cfgTabOf_(/^x\./.test(rk) ? 'fields' : rk.split('.')[0])) < 0) bad.push('renames.' + rk);
      });
    } else if (tabs.indexOf(cfgTabOf_(k)) < 0) bad.push(k);
  });
  return bad;
}
// API 213 (AP1): ตัดสินคำขอได้ = แอดมินหลัก · แอดมินรองคนอื่น (ไม่ใช่ผู้ขอ) ที่ได้สิทธิ์ทุกหมวดของคำขอ
// ส่วนที่ไม่อยู่ในหมวดใด (รายชื่อแอดมิน · แอดมินรอง ฯลฯ) = แอดมินหลักเท่านั้น (แอดมินรองแบบทุกหมวดก็ตัดสินส่วนนี้ไม่ได้)
function cfgDecider_(cfg, u, rows) {
  if (u && u.isAdmin) return true;
  const me = String((u && (u.username || u.me)) || '').toLowerCase(), tabs = ((u && u.sub) || []).filter(t => t !== SUB_ALL);
  if (!u || !u.isSub || !me || !tabs.length || !rows || !rows.length || rows.some(r => String(r.byUser || '').toLowerCase() === me)) return false;
  const ch = {};
  rows.forEach(r => { try { ch[r.key] = JSON.parse(r.value); } catch (e) { ch[r.key] = null; } });
  return !cfgReqBad_(cfg, ch, tabs).length;
}
// คำขอที่ผู้ใช้นี้เห็น: แอดมินหลัก = ทุกคำขอ · แอดมินรอง = ของตัวเอง + ของแอดมินรองคนอื่นที่ตัดสินได้ (API 213) · รออนุมัติ + ตัดสินแล้วไม่เกิน CFG_REQ_DAYS วัน
// stale = ค่าปัจจุบันของส่วนนั้นเปลี่ยนหลังส่งคำขอ (อนุมัติแล้วค่าในคำขอแทนทั้งส่วน) · dec = รออนุมัติและผู้ใช้นี้ตัดสินได้
function cfgReqs_(ss, cfg, u) {
  const me = String(u.username || u.me || '').toLowerCase(), since = new Date(Date.now() - CFG_REQ_DAYS * 864e5).toISOString();
  const all = readTable_(ss, 'cfgreq'), by = {}, can = {};
  all.forEach(r => { (by[r.req] = by[r.req] || []).push(r); });
  const may = req => (req in can ? can[req] : (can[req] = cfgDecider_(cfg, u, by[req])));
  return all
    .filter(r => (u.isAdmin || String(r.byUser).toLowerCase() === me || may(r.req)) && (r.status === 'pending' || r.decAt >= since))
    .map(r => ({ id: r.id, req: r.req, key: r.key, value: r.value, note: r.note, by: r.by, byUser: r.byUser, at: r.at, status: r.status, decBy: r.decBy, decAt: r.decAt, why: r.why,
      stale: r.status === 'pending' && JSON.stringify(cfg[r.key] === undefined ? null : cfg[r.key]) !== r.base, dec: r.status === 'pending' && may(r.req) }));
}

/**
 * แอดมินรองส่งคำขอแก้การตั้งค่า: changes = { คีย์ของ Config: ค่าใหม่ทั้งส่วน } เฉพาะส่วนที่แก้
 * ต้องอยู่ในหมวดที่แอดมินหลักให้สิทธิ์ (config.subAdmins) · ยังไม่มีผลจนกว่าแอดมินหลักอนุมัติ (cfgDecide) · คืนคำขอที่ผู้ใช้นี้เห็น
 */
function cfgPropose(changes, note, token) {
  const ss = ss_(), cfg = readConfig_(ss) || {}, u = who_(token, ss, cfg);
  if (u.isAdmin) throw new Error((u.subFull ? 'แอดมินรองแบบทุกหมวด' : 'แอดมินหลัก') + 'บันทึกการตั้งค่าได้เลย ไม่ต้องขออนุมัติ');
  const tabs = u.sub || [];
  if (!tabs.length) throw new Error(u.isSub ? 'แอดมินรอง' + (u.name ? ' ' + u.name : '') + ' ยังไม่ได้รับสิทธิ์แก้หมวดใดในตั้งค่า (แอดมินหลักติ๊กหมวดได้ที่ ตั้งค่า → แอดมิน → แอดมินรอง)'
    : 'แก้การตั้งค่าได้เฉพาะแอดมิน' + (u.name ? ' (' + u.name + ' ไม่ใช่แอดมินหรือแอดมินรอง)' : ''));
  changes = changes && typeof changes === 'object' && !Array.isArray(changes) ? changes : {};
  const keys = Object.keys(changes);
  if (!keys.length) throw new Error('ไม่มีการแก้ไข');
  if (keys.some(k => !/^[A-Za-z]\w{0,40}$/.test(k))) throw new Error('ส่วนของการตั้งค่าไม่ถูกต้อง');
  const bad = cfgReqBad_(cfg, changes, tabs);
  if (bad.length) throw new Error('แก้ส่วนนี้ไม่ได้ (นอกหมวดที่แอดมินหลักให้สิทธิ์): ' + bad.join(', '));
  const rows = keys.map(k => ({ key: k, value: JSON.stringify(changes[k] === undefined ? null : changes[k]), base: JSON.stringify(cfg[k] === undefined ? null : cfg[k]) }));
  if (rows.some(r => r.value.length > CFG_REQ_MAX || r.base.length > CFG_REQ_MAX)) throw new Error('ข้อมูลบางส่วนยาวเกินไป');
  const req = Utilities.getUuid(), now = new Date().toISOString();
  const by = String(u.name || u.username || u.me || ''), byUser = String(u.username || u.me || ''), txt = String(note == null ? '' : note).trim().slice(0, 500);
  return withLock_(() => {
    const sh = tableSheet_(ss, 'cfgreq'), header = headerOf_(sh);
    rows.forEach((r, i) => writeFields_(sh, sh.getLastRow() + 1, header, TABLES.cfgreq.fields,
      { id: req + '-' + (i + 1), req: req, key: r.key, value: r.value, base: r.base, note: txt, by: by, byUser: byUser, at: now, status: 'pending', decBy: '', decAt: '', why: '' }));
    return cfgReqs_(ss, cfg, u);
  });
}

/**
 * ตัดสินคำขอ: แอดมินหลัก หรือแอดมินรองคนอื่นที่ได้สิทธิ์ (API 213) ok = true อนุมัติ (ค่าในคำขอแทนส่วนนั้นของ Config) · false ไม่อนุมัติ
 * แอดมินรองยกเลิกคำขอของตัวเองที่ยังรออนุมัติได้ (ok = false) · คืนคำขอที่ผู้ใช้นี้เห็น
 */
function cfgDecide(req, ok, why, token) {
  const ss = ss_(), cfg0 = readConfig_(ss) || {}, u = who_(token, ss, cfg0);
  req = String(req || '');
  return withLock_(() => {
    const rows = readTable_(ss, 'cfgreq').filter(r => r.req === req);
    if (!req || !rows.length) throw new Error('ไม่พบคำขอนี้');
    if (rows.some(r => r.status !== 'pending')) throw new Error('คำขอนี้ตัดสินไปแล้ว');
    const mine = !!rows[0].byUser && String(rows[0].byUser).toLowerCase() === String(u.username || u.me || '').toLowerCase();
    // API 213 (AP1): แอดมินคนอื่นอนุมัติ / ไม่อนุมัติได้ (แอดมินหลัก หรือแอดมินรองที่ได้สิทธิ์ทุกหมวดของคำขอ) · ผู้ขอยกเลิกคำขอของตัวเองได้ แต่อนุมัติเองไม่ได้
    if (!(mine && !ok) && !cfgDecider_(cfg0, u, rows)) throw new Error(mine ? 'อนุมัติคำขอของตัวเองไม่ได้ · รอแอดมินคนอื่นอนุมัติ' : 'ตัดสินคำขอนี้ได้เฉพาะแอดมินหลัก หรือแอดมินรองคนอื่นที่ได้สิทธิ์ทุกหมวดของคำขอ');
    if (ok && u.subFull && rows.some(r => r.key === 'admins')) throw new Error(ADMINS_MAIN_MSG_);   // API 214 (SF1): คำขอค้างที่แก้รายชื่อแอดมินหลัก
    const status = ok ? 'approved' : mine ? 'cancelled' : 'rejected', now = new Date().toISOString();
    if (ok) {
      const cfg = readConfig_(ss) || {};
      rows.forEach(r => { cfg[r.key] = JSON.parse(r.value); });
      writeConfig_(ss, cfg);
      try { CacheService.getScriptCache().remove('appName'); } catch (e) { /* แคชใช้ไม่ได้: ชื่อแท็บเปลี่ยนภายใน 6 ชั่วโมง */ }
    }
    const sh = tableSheet_(ss, 'cfgreq'), header = headerOf_(sh), col = header.indexOf('id') + 1;
    const dec = { status: status, decBy: String(u.name || u.username || u.me || ''), decAt: now, why: String(why == null ? '' : why).trim().slice(0, 500) };
    const fields = TABLES.cfgreq.fields.filter(f => f[0] in dec);
    rows.forEach(r => { const row = findRow_(sh, col, r.id); if (row) writeFields_(sh, row, header, fields, dec); });
    return cfgReqs_(ss, readConfig_(ss) || {}, u);
  });
}

/* ---------- นำเข้าจากแท็บเดิม (3D, VM bt, SRS CSI, Brachy, Hyper, RC, วิชาการ, P4P) ---------- */

const LEGACY_PLAN_SHEETS = [
  ['3D', '3d'], ['3D Bt', '3dbt'], ['VM Brain', 'vmbrain'], ['VM bt', 'vmbt'],
  ['VM etc', 'vmetc'], ['VM Chest', 'vmchest'], ['VM H&N', 'vmhn'], ['SRS CSI', 'srs'],
];
// แท็บที่มีสองตารางคู่กัน: ตารางซ้าย, ตารางขวา (นำเข้าเป็นกิจกรรมนับครั้งในแถบ Brachytherapy / Hyperthermia)
const LEGACY_PAIR_SHEETS = [['Brachy', 'brachy', 'brachyn'], ['Hyper', 'hyper', 'p2h']];
// เดิมเป็นเทคนิคแจกตามคิว ตอนนี้เป็นกิจกรรมนับครั้ง (ใช้รหัสเดิมเป็นประเภทกิจกรรม)
const MOVED_CATS = ['brachy', 'brachyn', 'p2h', 'hyper'];
const LEGACY_HEADERS = {
  'CT-Sim': 'ct', 'In': 'in', 'Sim': 'sim', 'Finish': 'fin', 'Evaluate': 'eval', 'Type': 'type',
  'HN': 'hn', 'Name': 'name', 'Doc': 'doc', 'Aim': 'aim', 'Technique': 'tech', 'Note': 'note',
};

function importLegacy() {
  const ss = ss_();
  requireAdmin_(ss);
  const tz = tz_(ss);
  const found = parseLegacy_(name => {
    const sh = sheet_(ss, name);
    return sh ? sh.getDataRange().getValues() : null;
  }, tz);
  const added = withLock_(() => {
    const result = { cases: appendNew_(ss, 'cases', found.cases), logs: appendNew_(ss, 'logs', found.logs) };
    const cfg = readConfig_(ss) || {};
    if (!Array.isArray(cfg.staff) || !cfg.staff.length) {
      cfg.staff = (found.staff.length ? found.staff : ['JR', 'WM', 'NY', 'WS']).map(code => ({ code: code, name: '', active: true }));
    }
    // ตั้งคิวให้คนถัดไปตรงกับแถวว่างแถวแรกในแท็บเดิม
    const codes = cfg.staff.map(s => String(s.code).toUpperCase());
    const at = new Date().toISOString();
    cfg.queue = cfg.queue || {};
    Object.keys(found.next).forEach(cat => {
      if (codes.indexOf(found.next[cat]) >= 0) cfg.queue[cat] = { code: found.next[cat], at: at };
    });
    cfg.carry = cfg.carry || {};
    Object.keys(found.carry).forEach(ym => { cfg.carry[ym] = Object.assign({}, cfg.carry[ym], found.carry[ym]); });
    writeConfig_(ss, cfg);
    return result;
  });
  const msg = 'เคสใหม่ ' + added.cases + ' รายการ · RC และกิจกรรม ' + added.logs + ' รายการ\n' +
    'รายการที่เคยนำเข้าแล้วจะไม่ถูกเพิ่มซ้ำ และตั้งคิวถัดไปตามแถวว่างในแท็บเดิมให้แล้ว';
  // รันจากหน้าแก้ไขสคริปต์ (ไม่ได้เปิดจากชีต) ไม่มีหน้าต่างแจ้ง ดูผลใน Execution log แทน
  try { SpreadsheetApp.getUi().alert('นำเข้าข้อมูลแล้ว', msg, SpreadsheetApp.getUi().ButtonSet.OK); } catch (e) { Logger.log('นำเข้าข้อมูลแล้ว: ' + msg); }
  return msg;
}

/**
 * อ่านแท็บของไฟล์เดิมเป็นรายการเคสและกิจกรรม (ไม่แตะสเปรดชีต ทดสอบได้ด้วยข้อมูลอาร์เรย์)
 * read(name) คืนค่า 2 มิติแบบ getValues() หรือ null ถ้าไม่มีแท็บนั้น
 */
function parseLegacy_(read, tz) {
  const out = { cases: [], logs: [], next: {}, carry: {}, staff: [] };
  const text = v => cellText_(v, tz);
  const date = v => { const s = text(v); return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : ''; };
  const stamp = (d, r) => (d || '1970-01-01') + 'T00:00:00.' + ('00' + (r % 1000)).slice(-3) + 'Z';
  const key = function () { return 'L:' + Array.prototype.join.call(arguments, ':'); };
  const isTableLabel = s => /^Column\d+$/.test(s);
  const isCode = s => /^[A-Z]{2,4}$/.test(s);
  const headerRow = (rows, label, within) => rows.findIndex((r, i) => i < within && r.map(text).indexOf(label) >= 0);

  // ลำดับทีม (ใช้กับแต้มต่อ)
  const sum = read('SUM');
  if (sum) for (let r = 1; r < Math.min(sum.length, 12); r++) { const c = text(sum[r][1]); if (isCode(c) && out.staff.indexOf(c) < 0) out.staff.push(c); }
  if (!out.staff.length) out.staff = ['JR', 'WM', 'NY', 'WS'];

  LEGACY_PLAN_SHEETS.forEach(([name, cat]) => {
    const rows = read(name);
    if (!rows) return;
    const h = headerRow(rows, 'HN', 8);
    if (h < 0) return;
    const col = {};
    rows[h].map(text).forEach((v, i) => { const f = LEGACY_HEADERS[v]; if (f && !(f in col)) col[f] = i; });
    const get = (row, f) => (f in col ? row[col[f]] : '');
    let last = -1;
    for (let r = h + 1; r < rows.length; r++) {
      const row = rows[r];
      const hn = text(get(row, 'hn'));
      const inDate = date(get(row, 'in'));
      if ((!hn && !inDate) || isTableLabel(hn)) continue;
      last = r;
      const sim = text(get(row, 'sim'));
      out.cases.push({
        id: key(name, r + 1, hn, inDate), cat: cat, mp: text(row[0]).toUpperCase(),
        hn: hn, name: text(get(row, 'name')), ct: date(get(row, 'ct')), in: inDate,
        sim: /on\s*call/i.test(sim) ? 'on call' : date(get(row, 'sim')),
        fin: date(get(row, 'fin')), eval: date(get(row, 'eval')), type: text(get(row, 'type')),
        doc: text(get(row, 'doc')), aim: text(get(row, 'aim')), tech: text(get(row, 'tech')),
        note: text(get(row, 'note')), created: stamp(inDate, r), updated: '',
      });
    }
    // คิวถัดไป = รหัส MP ที่เติมไว้ในแถวว่างแถวแรกหลังเคสล่าสุด
    for (let r = last >= 0 ? last + 1 : h + 1; r < rows.length; r++) {
      const code = text(rows[r][0]).toUpperCase();
      if (isCode(code)) { out.next[cat] = code; break; }
    }
  });

  LEGACY_PAIR_SHEETS.forEach(([name, leftCat, rightCat]) => {
    const rows = read(name);
    if (!rows) return;
    const h = headerRow(rows, 'HN', 6);
    if (h < 0) return;
    const starts = rows[h].map(text).map((v, i) => (v === 'Date' ? i : -1)).filter(i => i >= 0);
    [leftCat, rightCat].forEach((cat, b) => {
      const c0 = starts[b];
      if (c0 === undefined) return;
      for (let r = h + 1; r < rows.length; r++) {
        const row = rows[r];
        const d = date(row[c0]);
        const hn = text(row[c0 + 1]);
        if ((!d && !hn) || isTableLabel(hn)) continue;
        out.logs.push({
          id: key(name, cat, r + 1, hn, d), kind: cat, date: d, mp: text(row[c0 + 3]).toUpperCase(), hn: hn,
          name: text(row[c0 + 2]), caseId: '', title: '', min: '', k: '', note: text(row[c0 + 4]), created: stamp(d, r), updated: '',
        });
      }
    });
  });

  // RC = Quality Checklist ผูกกับแผนของ HN เดียวกันที่ In ล่าสุดไม่เกินวัน RC
  const linkCase = (hn, d) => {
    let best = null;
    out.cases.forEach(c => {
      if (c.hn !== hn) return;
      if (d && c.in && c.in > d) return;
      if (!best || c.in > best.in) best = c;
    });
    return best ? best.id : '';
  };
  const rc = read('RC');
  if (rc) {
    const h = headerRow(rc, 'HN', 6);
    const c0 = h >= 0 ? rc[h].map(text).indexOf('Date') : -1;
    if (c0 >= 0) {
      for (let r = h + 1; r < rc.length; r++) {
        const row = rc[r];
        const d = date(row[c0]);
        const hn = text(row[c0 + 1]);
        if ((!d && !hn) || isTableLabel(hn)) continue;
        out.logs.push({
          id: key('RC', r + 1, hn, d), kind: 'rc', date: d, mp: text(row[c0 + 3]).toUpperCase(), hn: hn,
          name: text(row[c0 + 2]), caseId: linkCase(hn, d), title: '', min: '', k: '',
          note: text(row[c0 + 4]), created: stamp(d, r), updated: '',
        });
      }
    }
  }

  const ac = read('วิชาการ');
  if (ac) {
    const h = headerRow(ac, 'กิจกรรม', 6);
    const starts = h >= 0 ? ac[h].map(text).map((v, i) => (v === 'Date' ? i : -1)).filter(i => i >= 0) : [];
    ['acad', 'admin'].forEach((kind, b) => {
      const c0 = starts[b];
      if (c0 === undefined) return;
      for (let r = h + 1; r < ac.length; r++) {
        const row = ac[r];
        const title = text(row[c0 + 1]);
        if (!title || isTableLabel(title)) continue;
        const d = date(row[c0]);
        out.logs.push({
          id: key('ACAD', kind, r + 1, d, title), kind: kind, date: d, mp: text(row[0]).toUpperCase(),
          hn: '', name: '', caseId: '', title: title, min: text(row[c0 + 2]), k: text(row[c0 + 3]),
          note: text(row[c0 + 4]), created: stamp(d, r), updated: '',
        });
      }
    });
  }

  // แต้มต่อของเดือนในแท็บ Month (แถว Year / Month)
  const month = read('Month');
  let ym = '';
  if (month) {
    const h = month.findIndex(r => text(r[0]) === 'Year' && text(r[1]) === 'Month');
    const y = h >= 0 && month[h + 1] ? Number(month[h + 1][0]) : 0;
    const m = h >= 0 && month[h + 1] ? Number(month[h + 1][1]) : 0;
    if (y && m) ym = y + '-' + ('0' + m).slice(-2);
  }
  const p4p = read('P4P');
  if (p4p && ym) {
    const vals = [];
    p4p.forEach(row => row.forEach((v, i) => { if (text(v) === 'แต้มต่อ') vals.push(Number(row[i + 5]) || 0); }));
    vals.forEach((v, i) => {
      const code = out.staff[i];
      if (code && v) (out.carry[ym] = out.carry[ym] || {})[code] = v;
    });
  }
  return out;
}

/**
 * ย้ายเคส Brachy / Hyperthermia ที่บันทึกไว้แบบเดิม (แท็บ Cases) ไปเป็นกิจกรรมในแท็บ Logs ครั้งเดียว
 * ใช้ id เดิม จึงรันซ้ำหรือนำเข้าซ้ำได้โดยไม่เกิดรายการซ้ำ คืนจำนวนที่ย้าย
 */
function moveActCases(token) {
  requireEdit_(token);
  return withLock_(() => {
    const ss = ss_();
    const old = readTable_(ss, 'cases').filter(c => MOVED_CATS.indexOf(c.cat) >= 0);
    if (!old.length) return 0;
    appendNew_(ss, 'logs', old.map(c => ({
      id: c.id, kind: c.cat, date: c.in, mp: c.mp, hn: c.hn, name: c.name, caseId: '', title: '', min: '', k: '',
      note: c.note, created: c.created, updated: new Date().toISOString(),
    })));
    const sh = tableSheet_(ss, 'cases');
    const idCol = headerOf_(sh).indexOf('id') + 1;
    old.map(c => findRow_(sh, idCol, c.id)).filter(r => r > 0).sort((a, b) => b - a).forEach(r => delRow_(sh, r));
    return old.length;
  });
}

/* ---------- ปุ่มบันทึกขั้นตอนของเคส (Finish, Evaluate, Dose check, F0, Delta4, SRS MapCheck, Plan complete) ---------- */

const STEP_NAMES = { fin: 'Finish', eval: 'Evaluate', mu: 'Dose check', d0: 'F0', d4: 'Delta4', mc: 'SRS MapCheck', pc: 'Plan complete' };
const STEP_VALUES = ['mu', 'd0', 'd4', 'mc'];   // ต้องกรอกค่า
const BY_STEPS = Object.keys(STEP_NAMES).concat(['rt']);   // 205: ช่อง <ขั้นตอน>By = ชื่อจากบัญชีที่เข้าสู่ระบบ (saveRecord_)
const NOPIN_KEYS = ['id', 'updated', 'rev'];   // 205: ช่องที่หน้าเว็บส่งมาเปลี่ยนได้เองโดยไม่นับเป็นการแก้ไข (saveRecord_ ไม่มี PIN)
const STAMP_FIELDS = ['fin', 'finBy', 'eval', 'evalBy', 'mu', 'muBy', 'muVal', 'd0', 'd0By', 'd0Val', 'd4', 'd4By', 'd4Val', 'mc', 'mcBy', 'mcVal', 'pc', 'pcBy', 'muNote', 'd0Note', 'd4Note', 'mcNote',
  'rt', 'rtDate', 'rtAt', 'rtBy', 'rtNote', 'fxlog', 'ptags', 'rmove', 'bsteps', 'mqt', 'fxadd', 'replan', 'evNote', 'pname', 'imgplan', 'mpNote'];
// ชื่อคอลัมน์เดิมในแท็บ Cases → ชื่อใหม่ (เปลี่ยนชื่อในชีตตอนเขียนครั้งถัดไป ระหว่างนั้นอ่านจากชื่อเดิมได้)
const RENAMED_COLS = { 'MU Check': 'Dose check', 'MU Check โดย': 'Dose check โดย', 'MU Check ค่า': 'Dose check ค่า', 'D0': 'F0', 'D0 โดย': 'F0 โดย', 'D0 ค่า': 'F0 ค่า' };

/**
 * กดปุ่มขั้นตอนของเคส: ตรวจรหัส PIN ของคนกด แล้วบันทึกวันเวลา (เวลาเซิร์ฟเวอร์) ชื่อคนกด และค่า
 * value = null คือล้างขั้นตอนนั้น (เลิกทำหรือบันทึกผิด) · เขียนเฉพาะช่องของขั้นตอนนั้น ไม่ทับข้อมูลอื่นของเคส
 * Evaluate ก่อน Finish: Finish ได้เวลาเดียวกัน · คืนเคสหลังบันทึก
 */
function stampCase(id, step, value, pin, token) {
  const steps = {};
  steps[step] = value;
  return stampSteps_(id, steps, pin, token);
}

// ช่องกรอกค่าใต้ปุ่ม Dose check, F0, Delta4, SRS MapCheck: บันทึกค่า (หลายค่าพร้อมกันได้) ใส่ PIN ครั้งเดียว
// values = { mu: '1.2%', d4: { value: '88%', note: 'หมายเหตุ' } } · ล้างการบันทึกทำทีละขั้นตอนที่ stampCase
function stampSteps(id, values, pin, token) {
  const keys = Object.keys(values || {});
  if (!keys.length) throw new Error('กรอกค่าก่อนบันทึก');
  if (keys.some(k => values[k] === null)) throw new Error('ล้างการบันทึกทีละขั้นตอน');
  return stampSteps_(id, values, pin, token);
}

// เลือกวันเวลาเองได้ (ลืมกดตอนทำจริง): at = 'yyyy-MM-dd HH:mm' ไม่เกินเวลาตอนนี้ · ว่าง = เวลาเซิร์ฟเวอร์ตอนนี้
// ชื่อฟังก์ชันใหม่ ไม่เพิ่มพารามิเตอร์ให้ stampCase / stampSteps เดิม (หน้าเว็บรุ่นเก่าส่ง token เป็นตัวท้ายสุด)
function stampCaseAt(id, step, value, pin, at, token) {
  const steps = {};
  steps[step] = value;
  return stampSteps_(id, steps, pin, token, at);
}

function stampStepsAt(id, values, pin, at, token) {
  const keys = Object.keys(values || {});
  if (!keys.length) throw new Error('กรอกค่าก่อนบันทึก');
  if (keys.some(k => values[k] === null)) throw new Error('ล้างการบันทึกทีละขั้นตอน');
  return stampSteps_(id, values, pin, token, at);
}

function stampTime_(at, tz) {
  const now = new Date();
  if (at == null || String(at).trim() === '') return Utilities.formatDate(now, tz, 'yyyy-MM-dd HH:mm');
  const s = String(at).trim(), m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})$/.exec(s);
  const d = m && new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
  if (!m || d.getFullYear() !== +m[1] || d.getMonth() !== +m[2] - 1 || d.getDate() !== +m[3] || +m[4] > 23 || +m[5] > 59 || +m[1] < 2000) throw new Error('วันเวลาไม่ถูกต้อง');
  if (s > Utilities.formatDate(new Date(now.getTime() + 5 * 60000), tz, 'yyyy-MM-dd HH:mm')) throw new Error('บันทึกวันเวลาที่ยังไม่ถึงไม่ได้');
  return s;
}

// ตรวจค่าของขั้นตอนที่จะบันทึก { keys, vals (null = ล้าง), notes } · ใช้กับเคสและแผน boost
function stampVals_(steps) {
  const keys = Object.keys(steps || {}), vals = {}, notes = {};
  keys.forEach(step => {
    if (!STEP_NAMES[step]) throw new Error('ไม่รู้จักขั้นตอน ' + step);
    let value = steps[step];
    if (value && typeof value === 'object') {
      if (value.note != null) notes[step] = String(value.note).trim().slice(0, 200);
      value = value.value;
    }
    vals[step] = value === null ? null : String(value == null ? '' : value).trim().slice(0, 60);
    if (value !== null && STEP_VALUES.indexOf(step) >= 0 && !vals[step]) throw new Error('กรอกค่า ' + STEP_NAMES[step] + ' ก่อนบันทึก');
  });
  return { keys: keys, vals: vals, notes: notes };
}

function stampSteps_(id, steps, pin, token, at) {
  const u = requireEdit_(token, EDIT_VIEWS.cases);
  const parsed = stampVals_(steps), keys = parsed.keys, vals = parsed.vals, notes = parsed.notes;
  return caseEdit_(u, id, pin, c0 => !c0 || keys.some(k => vals[k] === null || has_(c0[k])), (c0, ss) => {
    const now = stampTime_(at, tz_(ss));
    const name = String(u.name || u.username || u.me || '');
    const set = {};
    keys.forEach(step => {
      const clear = vals[step] === null, when = clear ? '' : now, by = clear ? '' : name;
      set[step] = when;
      set[step + 'By'] = by;
      if (STEP_VALUES.indexOf(step) >= 0) set[step + 'Val'] = clear ? '' : vals[step];
      if (STEP_VALUES.indexOf(step) >= 0 && (clear || step in notes)) set[step + 'Note'] = clear ? '' : notes[step];
      if (step === 'eval' && !clear && !has_(c0.fin)) { set.fin = when; set.finBy = by; }
    });
    return set;
  });
}

/**
 * ปุ่มขั้นตอนของแผน Sequential boost (แถวย่อยใต้ HN): เหมือน stampSteps แต่เก็บแยกของแต่ละ boost (sid ของบริเวณนั้น)
 * steps = { fin: '', mu: '1.2%', d4: { value, note }, eval: null (ล้าง) } · at = วันเวลาที่เลือกเอง (ว่าง = ตอนนี้) · คืนเคสหลังบันทึก
 */
function stampBoost(id, sid, steps, pin, at, token) {
  const u = requireEdit_(token, EDIT_VIEWS.cases);
  sid = String(sid == null ? '' : sid).trim();
  if (!/^[\w-]{1,40}$/.test(sid)) throw new Error('ไม่พบแผน boost นี้');
  const parsed = stampVals_(steps), keys = parsed.keys, vals = parsed.vals, notes = parsed.notes;
  if (!keys.length) throw new Error('เลือกขั้นตอนที่จะบันทึก');
  const boostOf = c0 => { try { const a = JSON.parse(String((c0 && c0.bsteps) || '{}')); return a && typeof a === 'object' && !Array.isArray(a) ? a : {}; } catch (e) { return {}; } };
  return caseEdit_(u, id, pin, c0 => !c0 || keys.some(k => vals[k] === null || has_((boostOf(c0)[sid] || {})[k])), (c0, ss) => {
    let all = boostOf(c0);
    if (!all || typeof all !== 'object' || Array.isArray(all)) all = {};
    const cur = all[sid] && typeof all[sid] === 'object' ? all[sid] : {};
    const now = stampTime_(at, tz_(ss)), name = String(u.name || u.username || u.me || '');
    keys.forEach(step => {
      const clear = vals[step] === null, when = clear ? '' : now, by = clear ? '' : name;
      cur[step] = when;
      cur[step + 'By'] = by;
      if (STEP_VALUES.indexOf(step) >= 0) cur[step + 'Val'] = clear ? '' : vals[step];
      if (STEP_VALUES.indexOf(step) >= 0 && (clear || step in notes)) cur[step + 'Note'] = clear ? '' : notes[step];
      if (step === 'eval' && !clear && !cur.fin) { cur.fin = when; cur.finBy = by; }
    });
    Object.keys(cur).forEach(k => { if (cur[k] === '') delete cur[k]; });
    if (Object.keys(cur).length) all[sid] = cur; else delete all[sid];
    return { bsteps: Object.keys(all).length ? JSON.stringify(all) : '' };
  });
}

// วันนี้ตามเขตเวลาของชีต (yyyy-MM-dd)
function today_(ss) { return Utilities.formatDate(new Date(), tz_(ss || ss_()), 'yyyy-MM-dd'); }
// บันทึกล่วงหน้าไม่ได้ (API 51): ฉายแล้ว · Off RT · Complete course / Cancel RT ของวันหลังวันนี้ (Hold, Port film ฯลฯ ยังบันทึกล่วงหน้าได้)
const FX_NOW_ACTS = ['given', 'off'];
// ล้างที่บันทึกล่วงหน้าไว้ก่อนมีกติกานี้ (ตอนโหลดข้อมูล): รายการสถานะ fraction ข้างบนที่วันที่หลังวันนี้ · สถานะการฉาย (Complete course / Cancel RT) ที่วันที่หลังวันนี้
// แก้ cases ที่ส่งมาให้ตรงกับชีต · คืนจำนวนรายการที่ล้าง
function clearAdvance_(ss, cfg, cases) {
  const td = today_(ss);
  const fxOf = c => { const l = jsonList_(c.fxlog); return { all: l, keep: l.filter(x => !(x && FX_NOW_ACTS.indexOf(String(x.act)) >= 0 && String(x.date).slice(0, 10) > td && !x.ord)) }; };   // API 171: OFF RT ตามคำสั่งแพทย์ (ord) ไม่ใช่การบันทึกล่วงหน้า
  const bad = cases.filter(c => (c.rt && String(c.rtDate) > td) || fxOf(c).keep.length !== fxOf(c).all.length);
  if (!bad.length) return 0;
  let n = 0;
  try {
    withLock_(() => {
      bad.forEach(c0 => {
        // 204: อ่านแถวใหม่ภายใต้ล็อก (สำเนาที่อ่านก่อนได้ล็อกอาจไม่มี fraction ที่เพิ่งบันทึก = เดิมเขียน fxlog เก่ากลับไปทับ)
        const x = openRow_(ss, 'cases', cfg, c0.id), c = x.cur;
        if (!x.row || !c) return;
        const f = fxOf(c), set = {};
        if (f.keep.length !== f.all.length) { set.fxlog = f.keep.length ? JSON.stringify(f.keep) : ''; n += f.all.length - f.keep.length; }
        if (c.rt && String(c.rtDate) > td) { Object.assign(set, { rt: '', rtDate: '', rtAt: '', rtBy: '', rtNote: '' }); n++; }
        if (!Object.keys(set).length) return;
        writeFields_(x.sh, x.row, x.header, TABLES.cases.fields.filter(k => k[0] in set), set, x.vals);
        Object.assign(c0, set);
        console.log('clearAdvance_ ' + c0.id + ' ' + JSON.stringify(Object.keys(set)));
      });
    });
  } catch (e) { return 0; }   // มีคนบันทึกอยู่: ล้างรอบหน้า
  return n;
}

/**
 * แถบ Complete: จบการฉายของเคส ยืนยันด้วยรหัส PIN · status = 'complete' (Complete course) หรือ 'cancel' (Cancel RT ต้องมีสาเหตุ)
 * date = วันที่ฉายครั้งสุดท้าย / วันที่หยุดฉาย (yyyy-MM-dd) · status = '' ล้างกลับเป็นกำลังฉาย · คืนเคสหลังบันทึก
 */
function courseCase(id, status, date, note, pin, token) {
  const u = requireEdit_(token, EDIT_VIEWS.course);
  status = String(status || '');
  if (['', 'complete', 'cancel'].indexOf(status) < 0) throw new Error('สถานะการฉายไม่ถูกต้อง');
  date = String(date == null ? '' : date).trim();
  note = String(note == null ? '' : note).trim().slice(0, 300);
  if (status && !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('ใส่วันที่');
  if (status === 'cancel' && !note) throw new Error('กรอกสาเหตุที่ Cancel RT');
  if (status && date > today_()) throw new Error('ยังไม่ถึงวันที่ ' + date + ' บันทึก ' + (status === 'cancel' ? 'Cancel RT' : 'Complete course') + ' ล่วงหน้าไม่ได้');
  return caseEdit_(u, id, pin, c0 => !status || !c0 || has_(c0.rt), (c0, ss) => {
    const now = Utilities.formatDate(new Date(), tz_(ss), 'yyyy-MM-dd HH:mm');
    return status
      ? { rt: status, rtDate: date, rtAt: now, rtBy: String(u.name || u.username || u.me || ''), rtNote: note }
      : { rt: '', rtDate: '', rtAt: '', rtBy: '', rtNote: '' };
  });
}

/**
 * แถบ Complete: สถานะของ fraction รายวัน ยืนยันด้วยรหัส PIN · หนึ่งรายการต่อวันต่อเคส (บันทึกวันเดิมซ้ำ = แทนที่)
 * ev = { type, label, act, back, reason, note } · act: skip = ไม่ได้ฉายตั้งแต่วันนั้นถึงก่อนวันกลับมาฉาย (back ว่าง = จนกว่าจะกลับมา) fraction เลื่อนออกไป
 * treat = ฉายตามปกติ บันทึกไว้เฉย ๆ · given = ฉายแล้ว (บันทึกล่วงหน้าไม่ได้) · off = Off RT หยุดฉายตั้งแต่วันนั้น (มีได้รายการเดียว)
 * ev = null ล้างรายการของวันนั้น · คืนเคสหลังบันทึก
 */
const FX_ACTS = ['skip', 'treat', 'off', 'given', 'shift'];   // API 169: shift = เลื่อน fraction ไปฉายวันอื่น (to)
const FX_IMG_RE_ = /^(0|[A-Z]{2,4}[1-9]?(,[A-Z]{2,4}[1-9]?){0,7})$/;   // API 124: จำนวนภาพ เช่น CB2,KV · MV · 0 = ไม่ทำ image
// API 163: Continue RT ที่พยาบาลยืนยันแล้ว (คำสั่งแพทย์ระหว่างฉาย · HN เดียวกัน) = กลับมาฉายวันที่สั่ง (เหมือน parseFx ของหน้าเว็บ .60)
// รุ่น 2026-12-04.2: พยาบาลยืนยันหลังวันที่สั่ง (คำสั่งค้างยืนยัน) = กลับมาฉายวันที่ยืนยัน ไม่ย้อนไปวันที่สั่ง (เหมือนหน้าเว็บ 2026-12-04.4)
// Hold / HV ฯลฯ ที่ยังไม่มีวันกลับมาฉาย (หรือกลับหลังวันนั้น) และเริ่มก่อนวันนั้น = ใส่วันกลับมาฉายให้ · ไม่ใช้กับ Re-CT · เฉพาะวันที่ไม่เกินวันที่บันทึก
function fxContBack_(ss, c, list, upto) {
  const hn = String((c || {}).hn || '').trim(), id = String((c || {}).id || '').trim();
  if (!hn && !id) return;
  const tz = tz_(ss), ds = v => (v instanceof Date ? Utilities.formatDate(v, tz, 'yyyy-MM-dd') : String(v == null ? '' : v).slice(0, 10));
  const rect = x => String(x.type) === 'rect' || /^re-?ct\b/i.test(String(x.label || '')) || (/ทำ\s*CT\s*ใหม่/i.test(String(x.reason || '')) && !/ไม่ทำ/.test(String(x.reason || '')));
  // อ่านคำสั่งแพทย์เฉพาะเมื่อวันที่บันทึกอยู่ในช่วง Hold ที่ยังไม่กลับมาฉาย (กรณีเดียวที่ผลเปลี่ยน) · อ่านครั้งเดียวต่อ HN ต่อคำขอ (casesDo หลายเคส)
  const open = () => list.filter(x => x && !x.lane && x.act === 'skip' && (!fxPart_(x) || x.ord) && !rect(x) && ds(x.date) < upto && (!x.back || upto < String(x.back)));
  if (!open().length) return;
  const cont = r => String(r.rt) === 'continue' && String(r.nurse || '').trim();
  const nDay = v => { if (v instanceof Date) return ds(v); const t = Date.parse(String(v || '').trim()); return isFinite(t) ? Utilities.formatDate(new Date(t), tz, 'yyyy-MM-dd') : ''; };
  const contDay = r => { const d = ds(r.date), n = nDay(r.nurse); return n > d ? n : d; };
  const dayList = rows => rows.filter(cont).filter(r => /^\d{4}-\d{2}-\d{2}$/.test(ds(r.date))).map(contDay).sort();
  const apply = days => open().forEach(x => {
    const from = ds(x.date), back = String(x.back || '');
    const d = days.filter(v => v <= upto && v > from && (!back || v < back))[0];
    if (d) x.back = d;
  });
  const memo = REQ_.fxc || (REQ_.fxc = {});
  if (hn) {
    if (!memo[hn]) { try { memo[hn] = dayList(rowsOfHn_(ss, 'rtd', hn)); } catch (e) { memo[hn] = []; } }
    apply(memo[hn]);
  }
  if (!id || !open().length) return;
  // รุ่น .4: ยังอยู่ในช่วง Hold = หาคำสั่งที่ผูกกับเคสนี้ (รหัสเคส) ทั้งตาราง · HN ในคำสั่งแพทย์อาจไม่ตรงกับเคส (หน้าเว็บนับทั้ง HN และรหัสเคส)
  if (!REQ_.fxcAll) { try { REQ_.fxcAll = readTable_(ss, 'rtd').filter(cont); } catch (e) { REQ_.fxcAll = []; } }
  const k = hnKey_(hn);
  apply(dayList(REQ_.fxcAll.filter(r => String(r.case || '').trim() === id || (k && hnKey_(r.hn) === k))));
}
// API 228 (PS1): รายการของวันนั้นที่ต้องเปลี่ยนเมื่อบันทึก / ล้าง · คืน [] = เอาออก · [x] = คงไว้ (object เดิม = ไม่เปลี่ยน)
// w = { date, lane, cover: [บริเวณ] | null (ทั้งผู้ป่วย), set: มีรายการใหม่, all: บริเวณทั้งหมด, type, act, split, was } · ตรงกับ fxKeep ในหน้าเว็บ
// API 230 (SI1): Hold / เลื่อน ทั้งผู้ป่วยของวันนั้น + บันทึกอย่างอื่นเฉพาะบริเวณ = บริเวณที่เหลือคงสถานะเดิม · แก้รายการเดิม (สถานะเดียวกัน) = เหลือเฉพาะบริเวณที่เลือก
function fxKeep_(x, w) {
  if (!x) return [];
  if (String(x.date).slice(0, 10) !== w.date) return [x];
  if (!w.cover) return [];
  const isMark = a => a === 'given' || a === 'treat', mark = isMark(x.act);
  if (x.lane) return (w.lane ? String(x.lane) === w.lane : w.cover.indexOf(String(x.lane).split('.')[0]) >= 0) ? [] : [x];
  const was = x.sites && x.sites !== 'x' ? String(x.sites).split(',') : null;
  if (!was) {
    if (x.act === 'off') return w.lane ? [x] : [];
    if (mark && (w.lane || !w.set)) return [x];
    if (mark && isMark(w.act)) return [];
    if (!w.set) return [x];
    if (w.all.length < 2) return w.lane ? [x] : [];
    if (!w.split && String(x.type) === w.type && x.act === w.act) return [];
  }
  if (was && w.was && String(x.sites) === w.was) return [];
  const left = (was || w.all).filter(k => w.cover.indexOf(k) < 0);
  return was && left.length === was.length ? [x] : left.length ? [Object.assign({}, x, { sites: left.join(',') })] : [];
}
// บริเวณทั้งหมดของเคส ["0", "1"] (ไม่นับ Sequential boost = แถวเดียวกับบริเวณที่ 1) · หยุด / เลื่อนบางบริเวณ
const fxSiteKeys_ = c => ['0'].concat(jsonList_((c || {}).sites).map((x, i) => (x && x.start === 'boost' ? '' : String(i + 1))).filter(k => k));
const fxPart_ = x => !!x && !!x.sites && x.sites !== 'x' && (x.act === 'skip' || x.act === 'shift');
// หยุด / เลื่อน แบบเดียวกันของวันเดียวกัน หลายบริเวณ = รายการเดียว · ครบทุกบริเวณ = ทั้งผู้ป่วย (ตรงกับ fxJoin)
function fxJoin_(list, all) {
  const out = [], key = x => ['date', 'type', 'label', 'act', 'back', 'to', 'reason', 'note', 'ord'].map(k => String(x[k] == null ? '' : x[k])).join('|');
  list.forEach(x => {
    let m = -1;
    if (fxPart_(x)) out.forEach((y, i) => { if (m < 0 && fxPart_(y) && key(y) === key(x)) m = i; });
    if (m < 0) { out.push(x); return; }
    const ks = String(out[m].sites).split(',').concat(String(x.sites).split(','));
    out[m] = Object.assign({}, x, { sites: ks.filter((k, i) => ks.indexOf(k) === i).sort((a, b) => a - b).join(',') });
  });
  return out.map(x => {
    if (!fxPart_(x) || !all.every(k => String(x.sites).split(',').indexOf(k) >= 0)) return x;
    const y = Object.assign({}, x); delete y.sites; return y;
  });
}
const FX_SITES_RE_ = /^(x|\d{1,2}(,\d{1,2}){0,11})$/;   // บริเวณที่เปลี่ยนแผน "1" / "0,2" · x = เคสอื่นของผู้ป่วยที่หยุดฉายด้วยกันแต่ไม่ได้เปลี่ยนแผน
const sitesApart_ = (a, b) => !!a && !!b && !String(a).split(',').some(k => String(b).split(',').indexOf(k) >= 0);
function fractionCase(id, date, ev, pin, token) {
  const u = requireEdit_(token, EDIT_VIEWS.course);
  const isDate = v => /^\d{4}-\d{2}-\d{2}$/.test(v);
  const cut = (v, n) => String(v == null ? '' : v).trim().slice(0, n);
  date = cut(date, 10);
  if (!isDate(date)) throw new Error('วันที่ไม่ถูกต้อง');
  // API 56: แถวย่อยในตารางวันฉาย (บริเวณ / รอบของ BID) · lane = "บริเวณ" หรือ "บริเวณ.รอบ" เช่น "1", "0.2" · บันทึกได้เฉพาะ ฉายแล้ว
  // ev = { lane, clear: true } = ล้างฉายแล้วของแถวนั้น · ไม่มี lane = ทั้งผู้ป่วย (แทนทุกแถวของวันนั้น)
  const lane = ev && ev.lane != null && ev.lane !== '' ? cut(ev.lane, 8) : '';
  if (lane && !/^\d{1,2}(\.\d)?$/.test(lane)) throw new Error('แถวของบริเวณไม่ถูกต้อง');
  const only = !lane && ev && ev.sites != null ? cut(ev.sites, 40) : '';   // API 228: เฉพาะบริเวณ
  if (only && !FX_SITES_RE_.test(only)) throw new Error('บริเวณไม่ถูกต้อง');
  const rest = only && ev && ev.rest && Array.isArray(ev.rest.lanes) ? { lanes: ev.rest.lanes.map(x => cut(x, 8)).filter(x => /^\d{1,2}(\.\d)?$/.test(x)).slice(0, 20), type: cut(ev.rest.type, 40) || 'given', label: cut(ev.rest.label, 40) || 'Complete Fraction' } : null;
  const split = !!(ev && ev.split), was0 = ev && ev.was != null ? cut(ev.was, 40) : '';   // API 230: split = แยกบริเวณนี้ออกจาก Hold ทั้งผู้ป่วย · was = บริเวณของรายการเดิมที่แก้
  if (ev && ev.clear) ev = null;
  let rec = null;
  if (ev) {
    rec = { date: date, type: cut(ev.type, 40), label: cut(ev.label, 40), act: String(ev.act || ''), back: cut(ev.back, 10), reason: cut(ev.reason, 80), note: cut(ev.note, 200) };
    if (ev.see === true || ev.see === 1 || ev.see === '1') rec.see = '1';   // API 94: Re-CT · พบแพทย์ (ไปรอที่ห้องตรวจ → ระหว่างฉาย วันนั้น)
    const img = String(ev.img == null ? '' : ev.img).toUpperCase().replace(/\s/g, '');   // API 120: Verify image ของวันนั้นที่ต่างจากแนวทาง IGRT
    if (FX_IMG_RE_.test(img)) rec.img = img;   // API 124: ทุกชนิดภาพ
    if (lane && rec.act !== 'given') throw new Error('บันทึกแยกบริเวณได้เฉพาะ ฉายแล้ว (สถานะอื่นใช้กับทุกบริเวณ)');
    if (lane) rec.lane = lane;
    if (!rec.type || !rec.label) throw new Error('เลือกสถานะ');
    if (FX_ACTS.indexOf(rec.act) < 0) throw new Error('สถานะนี้ไม่ถูกต้อง');
    if (rec.act !== 'skip') rec.back = '';
    if (only && rec.act !== 'off' && (only !== 'x' || rec.act === 'skip')) rec.sites = only;   // API 230: เลื่อน fraction เฉพาะบริเวณได้ด้วย
    if ((rec.act === 'given' || rec.act === 'treat') && /^[01]$/.test(String(ev.wait))) rec.wait = String(ev.wait);   // API 230: CP · 1 = พักรอแผนใหม่ 0 = ฉายแผนเดิมต่อ
    if (rec.back && (!isDate(rec.back) || rec.back <= date)) throw new Error('วันกลับมาฉายต้องหลังวันที่ ' + date);
    if (rec.act === 'shift') {   // API 169: เลื่อน fraction ของวันนั้นไปฉายวันอื่น (fraction ถัดไปนับต่อตามความถี่จากวันนั้น · หน้าเว็บคำนวณตาราง)
      rec.to = cut(ev.to, 10);
      if (!isDate(rec.to) || rec.to === date) throw new Error('เลือกวันที่จะฉาย fraction นี้ (ต้องไม่ใช่วันเดิม)');
      if (Math.abs(Date.parse(rec.to + 'T00:00:00Z') - Date.parse(date + 'T00:00:00Z')) > 60 * 864e5) throw new Error('เลื่อน fraction ได้ไม่เกิน 60 วัน');
    }
  }
  const mark = !!rec && (rec.act === 'given' || rec.act === 'treat');
  const w = { date: date, lane: lane, set: !!rec, all: ['0'], type: rec ? rec.type : '', act: rec ? rec.act : '', split: !!lane || split, was: was0, cover: lane ? [lane.split('.')[0]] : only && only !== 'x' && (!rec || rec.act !== 'off') ? only.split(',') : null };
  const same = x => { if (!x) return false; const k = fxKeep_(x, w); return !k.length || k[0] !== x; };
  return caseEdit_(u, id, pin, c0 => { w.all = fxSiteKeys_(c0); return !ev || jsonList_((c0 || {}).fxlog).some(same); }, (c0, ss) => {
    w.all = fxSiteKeys_(c0);
    if (rec && FX_NOW_ACTS.indexOf(rec.act) >= 0 && date > today_(ss)) throw new Error('ยังไม่ถึงวันที่ ' + date + ' บันทึก' + (rec.act === 'given' ? 'ฉายแล้ว' : ' ' + rec.label + ' ') + 'ล่วงหน้าไม่ได้');
    let list = jsonList_(c0.fxlog);
    // เดิมบันทึกทั้งผู้ป่วย แล้วแก้เป็นเฉพาะบางบริเวณ: บริเวณที่เหลือ = ฉายแล้ว (ผู้บันทึกและเวลาเดิม)
    const was = rest && mark ? list.filter(x => x && !x.lane && !x.sites && (x.act === 'given' || x.act === 'treat') && String(x.date).slice(0, 10) === date)[0] : null;
    list = [].concat.apply([], list.map(x => fxKeep_(x, w)));   // ทั้งผู้ป่วย = ทุกรายการของวันนั้น (รวมแถวย่อย) · แถวย่อย / เฉพาะบริเวณ = เฉพาะส่วนนั้น
    if (was) rest.lanes.forEach(l => { if (w.cover.indexOf(l.split('.')[0]) < 0 && !list.some(x => String(x.date).slice(0, 10) === date && String(x.lane || '') === l)) list.push({ date: date, type: rest.type, label: rest.label, act: 'given', back: '', reason: '', note: '', lane: l, by: was.by || '', at: was.at || '' }); });
    if (rec) {
      fxContBack_(ss, c0, list, date);   // API 163: Continue RT ที่ยืนยันแล้ว = จบ Hold ที่วันที่สั่ง
      const on = w.cover || [];   // API 230: หยุดเฉพาะบริเวณอื่น = บันทึกบริเวณนี้ได้
      const inside = list.filter(x => !x.lane && x.act === 'skip' && x.date < date && (!x.back || date < x.back) && (!fxPart_(x) || String(x.sites).split(',').some(k => on.indexOf(k) >= 0)))[0];
      if (inside) throw new Error('วันที่ ' + date + ' อยู่ในช่วง ' + inside.label + ' ตั้งแต่ ' + inside.date + ' แก้ที่รายการนั้นแทน');
      if (rec.act === 'off') list = list.filter(x => x.act !== 'off');
      rec.by = String(u.name || u.username || u.me || '');
      rec.at = Utilities.formatDate(new Date(), tz_(ss), 'yyyy-MM-dd HH:mm');
      list.push(rec);
    }
    list = fxJoin_(list.sort((a, b) => String(a.date).localeCompare(String(b.date))), w.all);
    return { fxlog: list.length ? JSON.stringify(list) : '' };
  });
}

/** API 124 (24 พ.ย.): แก้จำนวนภาพ Verify image ของ fraction ที่บันทึกฉายแล้ว (กดป้ายในตารางวันฉาย) · สถานะไม่เปลี่ยน · o = { lane, img } · img ว่าง = ตามแนวทาง · แก้ของที่บันทึกแล้ว = ต้องใส่ PIN */
function fxImgCase(id, date, o, pin, token) {
  const u = requireEdit_(token, EDIT_VIEWS.course);
  date = String(date == null ? '' : date).trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('วันที่ไม่ถูกต้อง');
  o = o && typeof o === 'object' ? o : {};
  const lane = String(o.lane == null ? '' : o.lane).trim().slice(0, 8), img = String(o.img == null ? '' : o.img).toUpperCase().replace(/\s/g, '');
  if (img && !FX_IMG_RE_.test(img)) throw new Error('จำนวนภาพไม่ถูกต้อง');
  return caseEdit_(u, id, pin, () => true, c0 => {
    const list = jsonList_(c0.fxlog), x = list.filter(e => e && String(e.date).slice(0, 10) === date && e.act === 'given' && String(e.lane || '') === lane)[0];
    if (!x) throw new Error('ยังไม่ได้บันทึกฉายแล้ววันที่ ' + date + ' (บันทึกสถานะ fraction ก่อน)');
    if (img) x.img = img; else delete x.img;
    return { fxlog: JSON.stringify(list) };
  });
}

/**
 * API 164 (30 พ.ย.): Verify image ล่วงหน้าของ fraction ที่ยังไม่ถึงวัน (วางแผนภาพไว้ก่อนในบางเคส) · สถานะ fraction ไม่เปลี่ยน
 * img = "CB2,KV" / "0" (ไม่ทำ image) / ว่าง = ล้าง (กลับไปใช้ตามแนวทาง) · เก็บในช่อง imgplan ของเคส {วันที่: ภาพ}
 * ถึงวันนั้นหน้าเว็บใช้เป็นค่าเริ่มต้นของ Verify image ตอนบันทึกฉายแล้ว · บันทึกใหม่ไม่ต้องใส่ PIN · แก้ / ล้างของเดิม = PIN
 */
function fxImgPlanCase(id, date, img, pin, token) {
  const u = requireEdit_(token, EDIT_VIEWS.course);
  date = String(date == null ? '' : date).trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('วันที่ไม่ถูกต้อง');
  img = String(img == null ? '' : img).toUpperCase().replace(/\s/g, '');
  if (img && !FX_IMG_RE_.test(img)) throw new Error('จำนวนภาพไม่ถูกต้อง');
  const plans = c => { let o = {}; try { o = JSON.parse(String((c || {}).imgplan || '') || '{}'); } catch (e) { o = {}; } return o && typeof o === 'object' && !Array.isArray(o) ? o : {}; };
  return caseEdit_(u, id, pin, c0 => Object.prototype.hasOwnProperty.call(plans(c0), date), (c0, ss) => {
    if (date <= today_(ss)) throw new Error('บันทึก Verify image ล่วงหน้าได้เฉพาะวันที่ยังไม่ถึง · วันนี้ / วันที่ผ่านมา บันทึกในหน้าต่างสถานะ fraction');
    if (jsonList_(c0.fxlog).some(x => x && String(x.date).slice(0, 10) === date && x.act === 'given')) throw new Error('วันที่ ' + date + ' บันทึกฉายแล้ว · แก้ Verify image ที่ป้ายภาพของวันนั้นแทน');
    const o = plans(c0), keep = {};
    if (img) o[date] = img; else delete o[date];
    Object.keys(o).sort().filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d) && FX_IMG_RE_.test(String(o[d]))).slice(-200).forEach(d => { keep[d] = String(o[d]); });
    return { imgplan: Object.keys(keep).length ? JSON.stringify(keep) : '' };
  });
}

/**
 * ย้ายห้องฉาย: fraction วันนั้น (scope once) หรือตั้งแต่วันนั้นเป็นต้นไป (scope on) ไปฉายอีกห้อง ยืนยันด้วยรหัส PIN
 * หนึ่งรายการต่อวัน (บันทึกวันเดิมซ้ำ = แก้) · mv = null ล้างรายการของวันนั้น · เก็บแยกจากสถานะ fraction (ห้องใหม่บันทึกฉายแล้ววันเดียวกันได้)
 */
function moveCase(id, date, mv, pin, token) {
  const u = requireEdit_(token, EDIT_VIEWS.course);
  const cut = (v, n) => String(v == null ? '' : v).trim().slice(0, n);
  date = cut(date, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('วันที่ไม่ถูกต้อง');
  let rec = null;
  if (mv) {
    rec = { date: date, room: cut(mv.room, 40), from: cut(mv.from, 40), scope: mv.scope === 'on' ? 'on' : 'once', note: cut(mv.note, 200) };
    if (!rec.room) throw new Error('เลือกห้องที่ย้ายไป');
    if (rec.room === rec.from) throw new Error('ห้องที่ย้ายไปต้องไม่ใช่ห้องเดิม');
  }
  return caseEdit_(u, id, pin, c0 => !mv || jsonList_((c0 || {}).rmove).some(x => x && String(x.date).slice(0, 10) === date), (c0, ss) => {
    let list = jsonList_(c0.rmove);
    list = list.filter(x => x && x.date !== date);
    if (rec) {
      rec.by = String(u.name || u.username || u.me || '');
      rec.at = Utilities.formatDate(new Date(), tz_(ss), 'yyyy-MM-dd HH:mm');
      list.push(rec);
    }
    list.sort((a, b) => String(a.date).localeCompare(String(b.date)));
    return { rmove: list.length ? JSON.stringify(list) : '' };
  });
}

/**
 * ตารางวันฉาย: รายละเอียดผู้ป่วยหลัง HN (เช่น NPO, BD protocol, Empty BD) ยืนยันด้วยรหัส PIN
 * tags = ข้อความคั่นด้วยจุลภาค (ว่าง = ล้าง) · เขียนเฉพาะช่องนี้ · คืนเคสหลังบันทึก
 */
function tagCase(id, tags, pin, token) {
  const u = requireEdit_(token, EDIT_VIEWS.course);
  const seen = {};
  const list = String(tags == null ? '' : tags).split(',').map(x => x.trim().slice(0, 40)).filter(x => x && !seen[x.toLowerCase()] && (seen[x.toLowerCase()] = true));
  const text = list.join(', ');
  if (text.length > 300) throw new Error('รายละเอียดผู้ป่วยยาวเกินไป (ไม่เกิน 300 ตัวอักษร)');
  return caseEdit_(u, id, pin, c0 => has_((c0 || {}).ptags), () => ({ ptags: text }));
}

/**
 * งานวางแผนใหม่ให้ MP คนเดิม (บันทึก Re-CT, ย้ายห้อง ฯลฯ ในตารางวันฉาย) ยืนยันด้วยรหัส PIN
 * เคสใหม่คัดลอกข้อมูลผู้ป่วยและเทคนิคจากเคสเดิม · prescription = fraction ที่เหลือ (หน้าเว็บคำนวณ) · In = วันนี้ · ขั้นตอนเริ่มใหม่ทั้งหมด
 * หนึ่งงานต่อเคสเดิมต่อวัน (บันทึกซ้ำ = แก้สาเหตุ วันเริ่มฉาย ห้อง) · rp = null: ลบงานของวันนั้นถ้ายังไม่เริ่ม (ยังไม่มีขั้นตอนที่บันทึก)
 * API 228: only = บริเวณที่เปลี่ยนแผน ("1") · main = บริเวณหลักของงาน (sid · '0' = บริเวณที่ 1) · rp = { clear: true, only } = ลบเฉพาะงานของบริเวณนั้น
 * API 229: n = จำนวนแผนที่ทำใหม่ (ว่าง = ของเคสเดิม) · ext = { x_…: ค่า } หัวข้อเพิ่มเติมของงาน (การหายใจของแผนที่ทำใหม่)
 * rp = { kind, label, reason, room, sim, ct, dpf, fx, area, sites: [...], mp } · mp ว่าง = MP ของเคสเดิม (บันทึกซ้ำ = คนที่รับงานอยู่) · ระบุ = ส่งให้คนนั้น
 */
function replanCase(id, date, rp, pin, token) {
  const u = requireEdit_(token, EDIT_VIEWS.course.concat(['work']));   // แถบแจกงานฟิสิกส์แจกงานที่รอ (CP ไม่ทำ CT ใหม่) ได้ด้วย (API 68)
  const cut = (v, n) => String(v == null ? '' : v).trim().slice(0, n);
  const isDate = v => /^\d{4}-\d{2}-\d{2}$/.test(v);
  date = cut(date, 10);
  if (!isDate(date)) throw new Error('วันที่ไม่ถูกต้อง');
  const only = rp && rp.only != null ? cut(rp.only, 40) : '';
  if (only && (only === 'x' || !FX_SITES_RE_.test(only))) throw new Error('บริเวณไม่ถูกต้อง');
  if (rp && rp.clear) rp = null;
  let rec = null;
  if (rp) {
    rec = { kind: cut(rp.kind, 40), label: cut(rp.label, 40), reason: cut(rp.reason, 80), room: cut(rp.room, 40), sim: cut(rp.sim, 10), ct: cut(rp.ct, 10),
      dpf: cut(rp.dpf, 20), fx: cut(rp.fx, 4), area: cut(rp.area, 200), mp: cut(rp.mp, 20).toUpperCase(),
      freq: cut(rp.freq, 40), main: /^[A-Za-z0-9_-]{1,24}$/.test(String(rp.main || '')) ? String(rp.main) : '', cat: cut(rp.cat, 40) };
    if (!rec.kind || !rec.label) throw new Error('ไม่ทราบสาเหตุของงานวางแผนใหม่');
    if ((rec.sim && !isDate(rec.sim)) || (rec.ct && !isDate(rec.ct))) throw new Error('วันที่ของงานวางแผนใหม่ไม่ถูกต้อง');
    if (rec.fx && !/^\d{1,3}$/.test(rec.fx)) throw new Error('จำนวน fraction ไม่ถูกต้อง');
    const sites = Array.isArray(rp.sites) ? rp.sites.slice(0, 10).filter(x => x && typeof x === 'object').map(x => {
      const o = {};
      ['area', 'dpf', 'fx', 'rx', 'freq', 'start', 'startFx', 'sid', 'room', 'np', 'br'].forEach(k => { if (x[k] != null && x[k] !== '') o[k] = cut(x[k], 120); });
      return o;
    }) : [];
    rec.sites = sites.length ? JSON.stringify(sites) : '';
    if (rp.n != null && String(rp.n) !== '') {
      const n = +rp.n;
      if (!(n >= 1 && n <= 50 && Math.floor(n) === n)) throw new Error('จำนวนแผนไม่ถูกต้อง');
      rec.n = n > 1 ? String(n) : '';
    }
    rec.ext = {};
    if (rp.ext && typeof rp.ext === 'object') Object.keys(rp.ext).slice(0, 5).forEach(k => { if (/^x_[\w-]{1,40}$/.test(k)) rec.ext[k] = cut(rp.ext[k], 200); });
  }
  pinChange_(u, pin, !rp);
  return withLock_(() => {
    const ss = ss_(), cfg = readConfig_(ss);
    const sh = tableSheet_(ss, 'cases', cfg), header = headerOf_(sh), fields = tableDef_('cases', cfg).fields;
    // เคสเดิม = แถวเดียว · งานของวันนั้น / งานซ้ำ หาจากคอลัมน์ที่ใช้ (เดิมอ่านทั้งชีต Cases)
    const px = openRow_(ss, 'cases', cfg, id), parent = px.cur;
    const rows = parent ? readCols_(ss, 'cases', cfg, ['cat', 'mp', 'how', 'in', 'hn', 'pc', 'rt', 'replan']) : [];
    if (!parent) throw new Error('ไม่พบเคสนี้ (อาจถูกลบไปแล้ว) โหลดหน้าใหม่แล้วลองอีกครั้ง');
    if (rec && rec.mp) {
      const staff = Array.isArray(cfg && cfg.staff) && cfg.staff.length ? cfg.staff : DEFAULT_STAFF.map(code => ({ code: code }));
      if (!staff.some(x => String(x.code).toUpperCase() === rec.mp)) throw new Error('ไม่พบรหัสนักฟิสิกส์ ' + rec.mp);
    }
    const cat = rec && rec.cat && Array.isArray((cfg || {}).cats) && cfg.cats.some(k => k && k.id === rec.cat && k.kind !== 'simple') ? rec.cat : parent.cat;   // เทคนิคของบริเวณนั้น (ไม่ได้ระบุ = ของเคสเดิม)
    const metaOf = c => { try { const m = JSON.parse(c.replan || 'null'); return m && typeof m === 'object' ? m : null; } catch (e) { return null; } };
    const refs = rows.filter(c => { const m = metaOf(c); return m && m.of === id && m.date === date && !sitesApart_(m.only, only); });
    const oldRef = refs.filter(c => String(metaOf(c).only || '') === only)[0] || refs[0];
    const ox = oldRef ? openRow_(ss, 'cases', cfg, oldRef.id) : null, old = ox ? ox.cur : null;
    if (!rec) {
      if (!old) return { id: '', removed: false };
      if (['fin', 'eval', 'mu', 'd0', 'd4', 'mc', 'pc'].some(k => String(old[k] || ''))) return { id: old.id, removed: false, started: true };
      if (ox.row) delRow_(ox.sh, ox.row, ox.header, ox.vals);
      return { id: old.id, removed: true };
    }
    const metaObj = { of: id, date: date, kind: rec.kind, label: rec.label, reason: rec.reason };
    if (only) metaObj.only = only;
    if (rec.main) metaObj.main = rec.main;
    let redo = false;
    if (old) {   // เปลี่ยนบริเวณ: ยังไม่เริ่ม = ปรับ prescription ตามบริเวณใหม่ · เริ่มแล้ว = คงบริเวณเดิมของงาน
      const om = metaOf(old) || {}, moved = String(om.only || '') !== only;
      if (moved && !['fin', 'eval', 'mu', 'd0', 'd4', 'mc', 'pc'].some(k => String(old[k] || ''))) redo = true;
      else ['only', 'main'].forEach(k => { if (om[k]) metaObj[k] = om[k]; else delete metaObj[k]; });
    }
    if (old) { const om = metaOf(old) || {}; ['ctn', 'ct0', 'noct'].forEach(k => { if (om[k]) metaObj[k] = om[k]; }); }   // API 238: CT ใหม่ที่ผูกไว้คงอยู่
    const meta = JSON.stringify(metaObj), pl = {};   // API 229: แผนที่ทำใหม่
    if (rec.n !== undefined) pl.n = rec.n;
    Object.keys(rec.ext).forEach(k => { if (fields.some(f => f[0] === k)) pl[k] = rec.ext[k]; });
    if (old) {   // แก้: สาเหตุ วันเริ่มฉาย ห้อง (prescription และขั้นตอนที่ MP ทำไปแล้วคงไว้)
      const set = { replan: meta, sim: rec.sim, room: rec.room || old.room };
      if (rec.mp) set.mp = rec.mp;
      if (redo) Object.assign(set, pl, { dpf: rec.dpf || parent.dpf, fx: rec.fx, rx: '', area: rec.area || parent.area, sites: rec.sites, freq: rec.freq || parent.freq });
      return saveRow_(ox, fields, set);
    }
    // API 71: ผู้ป่วยนี้มีงานเทคนิคเดียวกันที่ยังไม่ Plan complete อยู่แล้ว (อีกเคสของ HN เดียวกัน · คนอื่นเพิ่งบันทึกจากอีกเครื่อง) = ไม่สร้างซ้ำ
    const dup = openJobs_(rows, cfg, parent.hn, cat, parent.id, true)
      .filter(c => { const m = metaOf(c); return !(m && m.of === id && sitesApart_(m.only, only)); });   // API 228: งานของบริเวณอื่นของเคสนี้ = ไม่ซ้ำ
    if (dup.length) return { id: '', dup: dup.map(c => ({ id: c.id, hn: c.hn, cat: c.cat, mp: c.mp, in: c['in'], replan: c.replan })) };
    const out = {};
    fields.forEach(f => { out[f[0]] = parent[f[0]]; });
    STAMP_FIELDS.forEach(k => { out[k] = ''; });
    Object.assign(out, {
      id: Utilities.getUuid(), cat: cat, how: 'replan', batch: '', note: '', replan: meta, mp: rec.mp || parent.mp,
      in: Utilities.formatDate(new Date(), tz_(ss), 'yyyy-MM-dd'), created: new Date().toISOString(), updated: '',
      sim: rec.sim, ct: rec.ct || parent.ct, room: rec.room || parent.room, dpf: rec.dpf || parent.dpf, fx: rec.fx, rx: '', area: rec.area || parent.area, sites: rec.sites, freq: rec.freq || parent.freq,
    }, pl);
    writeFields_(sh, sh.getLastRow() + 1, header, fields, out, null);
    return out;
  });
}

/**
 * เพิ่ม fraction ต่อท้ายคอร์ส (กดที่ fraction สุดท้ายในตารางวันฉาย) ยืนยันด้วยรหัส PIN · add = { n: 1–30, reason } · null = ล้างรายการของวันนั้น
 * หนึ่งรายการต่อวัน (บันทึกวันเดิมซ้ำ = แก้) · เก็บแยกจากสถานะ fraction (วันเดียวกันบันทึกฉายแล้วได้)
 */
function addFxCase(id, date, add, pin, token) {
  const u = requireEdit_(token, EDIT_VIEWS.course);
  const cut = (v, n) => String(v == null ? '' : v).trim().slice(0, n);
  date = cut(date, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('วันที่ไม่ถูกต้อง');
  // API 228: site = บริเวณ (0 = บริเวณที่ 1 · 1.. = บริเวณเพิ่มเติม / boost) · ไม่มี = แบบเดิม · add = { clear: true, site } = ล้างของบริเวณนั้น
  const site = add && add.site != null ? cut(add.site, 2) : '';
  if (site && !/^\d{1,2}$/.test(site)) throw new Error('บริเวณไม่ถูกต้อง');
  if (add && add.clear) add = null;
  let rec = null;
  if (add) {
    // API 58: ลบ fraction = ค่าติดลบ (−30 ถึง −1) · ตำแหน่งที่ทำได้ตาม config.fxAdj.roles (เริ่มต้น MP · แอดมินทำได้เสมอ)
    rec = { date: date, n: Math.trunc(+add.n), reason: cut(add.reason, 200) };
    if (!(rec.n >= -30 && rec.n <= 30 && rec.n)) throw new Error('จำนวน fraction ที่เพิ่ม / ลบต้องเป็น 1–30');
    if (!rec.reason) throw new Error('ใส่เหตุผลที่เพิ่ม / ลบ fraction');
    if (site) rec.site = site;
  }
  const fa = (readConfig_(ss_()) || {}).fxAdj, roles = fa && Array.isArray(fa.roles) ? fa.roles.map(String) : ['MP'];
  if (u.via === 'lpch' && !u.isAdmin && roles.indexOf(String(u.role || '')) < 0) throw new Error('ตำแหน่ง ' + (u.role || '-') + ' เพิ่ม / ลบ fraction ไม่ได้ (ตั้งค่า → สถานะ fraction)');
  const same = x => x && String(x.date).slice(0, 10) === date && String(x.site == null ? '' : x.site) === site;
  return caseEdit_(u, id, pin, c0 => !add || jsonList_((c0 || {}).fxadd).some(same), (c0, ss) => {
    let list = jsonList_(c0.fxadd);
    list = list.filter(x => x && !same(x));
    if (rec) {
      rec.by = String(u.name || u.username || u.me || '');
      rec.at = Utilities.formatDate(new Date(), tz_(ss), 'yyyy-MM-dd HH:mm');
      list.push(rec);
    }
    list.sort((a, b) => String(a.date).localeCompare(String(b.date)));
    return { fxadd: list.length ? JSON.stringify(list) : '' };
  });
}

/**
 * Mosaiq Time ของเคส (ช่องหน้า HN ในตารางวันฉาย) ยืนยันด้วยรหัส PIN · time = "08:30", "830", "8.30" → 08:30 · ว่าง = ล้าง
 * หน้าเว็บเรียกให้ทุกเคสของ HN เดียวกัน
 */
function timeCase(id, time, pin, token) {
  const u = requireEdit_(token, EDIT_VIEWS.course);
  const s = String(time == null ? '' : time).replace(/\s/g, '');
  let text = '';
  if (s) {
    const m = s.match(/^(\d{1,2})[:.](\d{2})$/) || s.match(/^(\d{1,2})(\d{2})$/) || s.match(/^(\d{1,2})()$/);
    if (!m || +m[1] > 23 || +(m[2] || 0) > 59) throw new Error('Mosaiq Time ต้องเป็นเวลา เช่น 08:30');
    text = ('0' + +m[1]).slice(-2) + ':' + (m[2] || '00');
  }
  return caseEdit_(u, id, pin, c0 => has_((c0 || {}).mqt), () => ({ mqt: text }));
}

/**
 * API 156 (28 พ.ย.): ชื่อแผน (ชื่อใน TPS) ของแผนหนึ่งในเคส · แถบ Planning ช่องหน้าปุ่มขั้นตอน
 * sid ว่าง = แผนแรก · p2… = Plan 2… (×n) · รหัส boost = แผน Sequential boost · ชื่อว่าง = ล้าง
 * ตั้งชื่อครั้งแรกไม่ต้องใส่ PIN · แก้หรือล้างชื่อที่มีอยู่ = ต้องใส่ PIN (กติกาเดียวกับทุกงาน)
 */
function planNameCase(id, sid, name, pin, token) {
  const u = requireEdit_(token, EDIT_VIEWS.cases);
  sid = String(sid == null ? '' : sid).trim();
  if (sid && !/^[A-Za-z0-9_-]{1,24}$/.test(sid)) throw new Error('แผนไม่ถูกต้อง');
  const text = String(name == null ? '' : name).replace(/\s+/g, ' ').trim().slice(0, 80);
  const names = c0 => txoJson_((c0 || {}).pname, {});
  return caseEdit_(u, id, pin, c0 => { const v = String(names(c0)[sid] || ''); return v !== '' && v !== text; }, c0 => {
    const o = names(c0);
    if (text) o[sid] = text; else delete o[sid];
    const keys = Object.keys(o);
    if (keys.length > 30) throw new Error('ชื่อแผนของเคสนี้เต็มแล้ว (30 แผน)');
    return { pname: keys.length ? JSON.stringify(o) : '' };
  });
}

/**
 * API 173 (3 ธ.ค.): Note ของ MP · แถบ Planning คอลัมน์ Note (MP) (แทน Technique) · ข้อความว่าง = ล้าง
 * มีข้อความ = ดอกจันสีแดงหลังชื่อผู้ป่วยในแถบห้องฉาย · บันทึกได้ทุกคนที่บันทึกแถบ Planning ได้ ไม่ต้องใส่ PIN
 */
function mpNoteCase(id, note, token) {
  const u = requireEdit_(token, EDIT_VIEWS.cases);
  const text = String(note == null ? '' : note).replace(/\s+/g, ' ').trim().slice(0, 200);
  return caseEdit_(u, id, '', () => false, () => ({ mpNote: text }));
}

/**
 * แถบห้องฉาย: เพิ่มหรือแก้ผู้ป่วยที่บันทึกเข้าตารางวันฉายโดยตรง · แก้ข้อมูลผู้ป่วยของเคสที่แจกงานแล้วได้ด้วย (API 47:
 * เขียนเฉพาะช่องของผู้ป่วย ไม่แตะส่วนของ MP เช่น MP หมวด จำนวนครั้ง ขั้นตอน In วิธีแจก) · (RTT, RA, MP ที่บันทึกในแถบห้องฉายได้) ยืนยันด้วยรหัส PIN
 * ไม่แจกงานให้ MP: how = 'direct' · mp ว่าง · ไม่อยู่ในงาน งานรอ ตารางแจกเคส และสถิติการวางแผน (ผู้ป่วยที่เพิ่มใหม่)
 * rec = ช่องใน DIRECT_FIELDS และหัวข้อเพิ่มเติม (x_…) · id ที่ยังไม่มี = เพิ่มใหม่ · สถานะ fraction ฯลฯ บันทึกผ่านฟังก์ชันของช่องนั้น · คืนเคสหลังบันทึก
 */
const DIRECT_FIELDS = ['cat', 'type', 'hn', 'name', 'icd', 'dx', 'doc', 'aim', 'tech', 'room', 'dpf', 'fx', 'rx', 'freq', 'area', 'sites', 'ct', 'sim', 'note'];
function courseAdd(rec, pin, token) {
  const u = requireEdit_(token, EDIT_VIEWS.course);
  rec = rec && typeof rec === 'object' ? rec : {};
  const cut = (v, n) => String(v == null ? '' : v).trim().slice(0, n);
  const isDate = v => /^\d{4}-\d{2}-\d{2}$/.test(v);
  if (!cut(rec.hn, 40)) throw new Error('กรอก HN');
  if (!cut(rec.cat, 40)) throw new Error('เลือกเทคนิค');
  if (cut(rec.ct, 10) && !isDate(cut(rec.ct, 10))) throw new Error('วันที่ CT-Sim ไม่ถูกต้อง');
  const sim = cut(rec.sim, 10);
  if (sim && sim !== 'on call' && !isDate(sim)) throw new Error('วันที่ Start RT ไม่ถูกต้อง');
  return withLock_(() => {
    const ss = ss_(), cfg = readConfig_(ss), fields = tableDef_('cases', cfg).fields;
    const id = cut(rec.id, 80), x = openRow_(ss, 'cases', cfg, id), row = x.row;
    pinChange_(u, pin, !!row);
    const planned = !!row && String(x.cur.how).trim() !== 'direct';
    const set = {};
    DIRECT_FIELDS.concat(fields.map(f => f[0]).filter(k => /^x_/.test(k))).forEach(k => { set[k] = cut(rec[k], k === 'sites' ? 5000 : k === 'dx' || k === 'note' ? 2000 : 200); });
    if (planned) {
      delete set.cat;   // เคสที่แจกงาน: หมวดเป็นส่วนของ MP (แต้มและคิว)
      const d = siteNp_(set.sites) - siteNp_(x.cur.sites);   // API 229: เพิ่ม / ลบบริเวณที่นับแผนแยก = จำนวนแผนรวมปรับตาม
      if (d) { const n = Math.max(1, (Math.floor(+x.cur.n) || 1) + d); set.n = n > 1 ? String(n) : ''; }
    }
    set.sim = sim;
    if (row) ptLock_(u, x.cur, set);   // API 213 (HA1)
    const now = new Date().toISOString();
    if (row) set.updated = now;
    else Object.assign(set, { id: id || Utilities.getUuid(), how: 'direct', mp: '', in: Utilities.formatDate(new Date(), tz_(ss), 'yyyy-MM-dd'), created: now, updated: '' });
    return saveRow_(x, fields, set);
  });
}

// API 229: จำนวนแผนของบริเวณเพิ่มเติมที่วางแผนในงานเดียวกัน (np ของแต่ละบริเวณ · ไม่รวม Sequential boost)
function siteNp_(sites) { return jsonList_(sites).reduce((t, x) => t + (x && x.start !== 'boost' ? Math.min(50, Math.max(0, Math.floor(+x.np) || 0)) : 0), 0); }

// ลบผู้ป่วยที่เพิ่มในแถบห้องฉาย (เฉพาะ how = 'direct') ยืนยันด้วยรหัส PIN · คืน true เมื่อลบแล้ว
function courseRemove(id, pin, token) {
  const u = requireEdit_(token, EDIT_VIEWS.course);
  pinChange_(u, pin, true);
  return withLock_(() => {
    const ss = ss_(), x = openRow_(ss, 'cases', readConfig_(ss), id);
    if (!x.row) return false;
    if (String(x.cur.how).trim() !== 'direct') throw new Error('ลบได้เฉพาะผู้ป่วยที่เพิ่มในแถบห้องฉาย');
    delRow_(x.sh, x.row, x.header, x.vals);
    return true;
  });
}

/**
 * ตารางวันฉาย: นักรังสีการแพทย์ (RTT) และผู้ช่วย (RA) ที่ปฏิบัติงานในวันนั้น แยกตามห้องฉาย ยืนยันด้วยรหัส PIN
 * list = [{ room, rtt: [ชื่อ], ra: [ชื่อ], qc: [ชื่อ] }] (room ว่าง = ไม่แยกห้อง · CT:<รหัส> = เครื่อง CT ของแถบ CT-SIM) · ห้องที่ไม่มีชื่อเลย = ลบรายการของห้องนั้น · คืนรายการของวันนั้น
 */
function dutyDay(date, list, pin, token) {
  // ห้อง CT (room ขึ้นต้นด้วย CT:) = แถบ CT-SIM · ห้องฉาย = แถบห้องฉาย (บันทึกครั้งละแถบ)
  const isCt = Array.isArray(list) && list.some(x => x && /^CT:/.test(String(x.room || '')));
  const u = requireEdit_(token, isCt ? EDIT_VIEWS.ctsim : EDIT_VIEWS.course);
  const cut = (v, n) => String(v == null ? '' : v).trim().slice(0, n);
  date = cut(date, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('วันที่ไม่ถูกต้อง');
  if (!Array.isArray(list)) throw new Error('ไม่มีรายชื่อผู้ปฏิบัติงาน');
  const names = v => {
    const seen = {};
    return (Array.isArray(v) ? v : []).map(x => cut(x, 60).replace(/,/g, ' ').replace(/\s+/g, ' ')).filter(x => x && !seen[x] && (seen[x] = true)).slice(0, 30);
  };
  const recs = list.slice(0, 30).filter(x => x && typeof x === 'object' && /^CT:/.test(String(x.room || '')) === isCt).map(x => ({ room: cut(x.room, 40), rtt: names(x.rtt), ra: names(x.ra), qc: names(x.qc) }));
  return withLock_(() => {
    // แถวของวันนั้น (ทุกห้อง · id = วันที่|ห้อง): อ่านคอลัมน์ id ครั้งเดียว แล้วอ่านเฉพาะแถวของวันนี้ (เดิมอ่านทั้งตาราง 2 รอบ)
    const ss = ss_(), R = openRows_(ss, 'duty', null, v => v.indexOf(date + '|') === 0), sh = R.sh, header = R.header, cv = R.cv, day = R.at;
    let last = R.last;
    pinChange_(u, pin, recs.some(r => !!day[date + '|' + r.room]));
    const at = Utilities.formatDate(new Date(), tz_(ss), 'yyyy-MM-dd HH:mm'), by = String(u.name || u.username || u.me || '');
    const gone = [];
    recs.forEach(r => {
      const id = date + '|' + r.room, cur = day[id];
      if (!r.rtt.length && !r.ra.length && !r.qc.length) { if (cur) { gone.push(cur); delete day[id]; } return; }
      const set = { id: id, date: date, room: r.room, rtt: r.rtt.join(', '), ra: r.ra.join(', '), qc: r.qc.join(', '), by: by, at: at };
      if (cur) cur.vals = writeFields_(sh, cur.row, header, TABLES.duty.fields, set, cur.vals);
      else { last += 1; day[id] = { row: last, vals: writeFields_(sh, last, header, TABLES.duty.fields, set, null) }; }
    });
    gone.sort((a, b) => b.row - a.row).forEach(g => delRow_(sh, g.row, header, g.vals));   // ลบจากล่างขึ้นบน (เลขแถวของที่เหลือไม่เลื่อน)
    return Object.keys(day).map(k => cv.conv(day[k].vals)).filter(x => x.date === date);
  });
}

// ผู้ปฏิบัติงานที่ส่งให้หน้าเว็บ: ตั้งแต่ 1 ปีก่อน (ตารางย้อนหลังเกินนั้นไม่ค่อยได้ดู)
function recentDuty_(ss) {
  const from = Utilities.formatDate(new Date(Date.now() - 366 * 864e5), tz_(ss), 'yyyy-MM-dd');
  return readTable_(ss, 'duty').filter(x => String(x.date) >= from);
}

/**
 * แถบ CT-SIM: เพิ่มหรือแก้ผู้ป่วยที่ทำ CT จำลองการฉาย (RTT / RA / MP ที่บันทึกในแถบ CT-SIM ได้) ยืนยันด้วยรหัส PIN
 * rec = ช่องใน CT_FIELDS (ct = รหัสเครื่อง CT, date = วันที่ทำ CT, ข้อมูลแบบฟอร์มแจกเคส, อุปกรณ์ในห้อง CT, send = 'yes' ส่งให้แถบงาน)
 * id ที่ยังไม่มี = เพิ่มใหม่ · สถานะการแจกเคส (took) เปลี่ยนได้ทาง ctMark / addCases เท่านั้น · คืนรายการหลังบันทึก
 */
const CT_FIELDS = ['ct', 'date', 'hn', 'name', 'organ', 'mask', 'bite', 'cm', 'coil', 'ydev', 'inj', 'nss', 'syr', 'doc', 'pstat', 'hdr', 'crad', 'note', 'research',
  'cats', 'type', 'aim', 'room', 'tech', 'area', 'dpf', 'fx', 'rx', 'freq', 'sim', 'icd', 'dx', 'extra', 'ctcm', 'special', 'send', 'img'];
// API 162: ลง CT-SIM ได้เมื่อ Nurse ยืนยัน CT Order แล้ว (ตั้งค่า → ลงนัด · appt.nurseGate · ยังไม่ตั้ง = เปิด)
// API 172: ตำแหน่งที่ยืนยัน CT Order ได้ (ตั้งค่า → ลงนัด · appt.nurseRoles)
function ctNurseRoles_(cfg) {
  const a = cfg && cfg.appt && Array.isArray(cfg.appt.nurseRoles) ? cfg.appt.nurseRoles.filter(r => typeof r === 'string' && r) : [];
  return a.length ? a : ['Nurse', 'Admin'];
}
function ctNurseOk_(cfg, u) {
  if (u.via === 'google') return true;
  return ctNurseRoles_(cfg).some(r => (r === 'Admin' ? !!u.isAdmin : r === 'SubAdmin' ? !!u.isSub && !u.isAdmin : String(u.role || '').toLowerCase() === r.toLowerCase()));
}
function nurseGate_(cfg) {
  const v = cfg && cfg.appt ? cfg.appt.nurseGate : null;
  return v == null || v === true || v === 'on';
}
// API 187: CT Order ของ Re-CT ทุกกรณี ไม่ต้องรอ Nurse ยืนยัน · เหมือน apRectFree ในหน้าเว็บ
function rectFree_(p) {   // API 224 (RN1): Re-CT ต้องให้ Nurse ยืนยันเหมือนเคสใหม่ (เดิมข้ามได้ตาม API 187)
  if (String(p.created || '') >= '2026-12-21T08:54') return false;   // ใช้ตั้งแต่เคสวันที่ 21 ธ.ค. 2569 เป็นต้นไป · ก่อนหน้า = กติกาเดิม
  if (/\bRe-?CT/i.test(String(p.note || ''))) return true;
  try { const o = JSON.parse(String(p.order || '') || '{}'); return !!(o && typeof o === 'object' && (o.rect || o.ns)); } catch (e) { return false; }
}
const NGATE_MSG_ = hn => 'HN ' + hn + ' มี CT Order ที่ Nurse ยังไม่ยืนยัน · ลง CT-SIM ได้หลัง Nurse กดยืนยันที่แถบ Nurse → CT Order';
function ctSave(rec, pin, token) {
  const u = requireEdit_(token, EDIT_VIEWS.ctsim);
  rec = rec && typeof rec === 'object' ? rec : {};
  const cut = (v, n) => String(v == null ? '' : v).trim().slice(0, n);
  const isDate = v => /^\d{4}-\d{2}-\d{2}$/.test(v);
  if (!cut(rec.hn, 40)) throw new Error('กรอก HN');
  if (!cut(rec.ct, 20)) throw new Error('เลือกเครื่อง CT');
  if (!isDate(cut(rec.date, 10))) throw new Error('วันที่ทำ CT ไม่ถูกต้อง');
  const sim = cut(rec.sim, 10);
  if (sim && sim !== 'on call' && !isDate(sim)) throw new Error('วันที่ Start RT ไม่ถูกต้อง');
  return withLock_(() => {
    const ss = ss_(), id = cut(rec.id, 80), x = openRow_(ss, 'ctsim', null, id), row = x.row;
    pinChange_(u, pin, !!row);
    const set = {};
    const L = k => (k === 'extra' ? 4000 : k === 'note' || k === 'dx' ? 2000 : 200);
    CT_FIELDS.forEach(k => { set[k] = cut(rec[k], L(k)); });
    // 204: _base = ค่าตอนเปิดฟอร์ม · ช่องที่ไม่ได้แก้ใช้ค่าล่าสุดในชีต (คนอื่นแก้ระหว่างเปิดฟอร์มค้างไว้ = ไม่ถูกทับ)
    const b = row && rec._base && typeof rec._base === 'object' && !Array.isArray(rec._base) ? rec._base : null;
    if (b) CT_FIELDS.forEach(k => { if (set[k] === cut(b[k], L(k))) set[k] = String(x.cur[k] == null ? '' : x.cur[k]); });
    if (row) ptLock_(u, x.cur, set);   // API 213 (HA1)
    set.img = /^(yes|y|true|1)$/i.test(set.img) ? 'YES' : '';   // API 168: ตัดดูภาพ = ไม่ส่งแถบงาน
    set.send = set.send && !set.img ? 'yes' : '';
    const now = new Date().toISOString();
    if (row) set.updated = now;
    else Object.assign(set, { id: id || Utilities.getUuid(), by: String(u.name || u.username || u.me || ''), created: now, updated: '' });
    // ลงจากนัดในแถบลงนัด (apptFrom = id ของนัด เฉพาะรายการใหม่): บันทึกว่านัดนี้ลง CT-SIM แล้ว ใครลง · อ่านแถวของนัดก่อนเขียน (อ่านหลังเขียน = ชีตต้องบันทึกค้างก่อน)
    let from = row || set.img ? '' : cut(rec.apptFrom, 80);   // API 168: ตัดดูภาพไม่ผูกนัด
    // API 99: เพิ่มเอง (ไม่ได้ลงจากนัด) และไม่ใช่ CT ของ HDR / งานวิจัย: HN นี้มีนัดรอลง CT-SIM = ผูกกับนัดล่าสุดนั้น (นัดไม่ค้างรอทำ CT) · '-' = ผู้ใช้กดไม่ผูก
    let auto = '';
    const gate = !row && !set.hdr && !set.research && !set.img && nurseGate_(readConfig_(ss) || {}), nOk = p => !!String(p.nurse || '').trim() || rectFree_(p);   // API 187: Re-CT ไม่ต้องยืนยัน   // API 162 · 168: ตัดดูภาพไม่ตรวจ
    if (!row && !from && !set.hdr && !set.research && !set.img) {
      const open = rowsOfHn_(ss, 'appt', set.hn).filter(p => !String(p.took || '').trim() && String(p.date || '') !== 'no ct');
      const pool = gate && open.some(nOk) ? open.filter(nOk) : open;   // API 162: ผูกใบที่ Nurse ยืนยันแล้วก่อน
      if (pool.length) auto = from = String(pool.reduce((p, q) => (String(q.created) > String(p.created) ? q : p)).id);
    }
    if (from === '-') from = '';
    const a = from ? openRow_(ss, 'appt', null, from) : null;
    // API 234 (CD3): กันลงซ้ำ ตรวจจากชีตระหว่างถือล็อก (กดบันทึกซ้อน / หน้าจอยังไม่รีเฟรช) · ไม่ตรวจตัดดูภาพ
    if (!row && !set.img) {
      const line = r => { const c = ((readConfig_(ss) || {}).ct || {}).rooms, m = Array.isArray(c) ? c.filter(x => x && x.id === r.ct)[0] : null; return [m && m.label || '', r.date, r.organ, r.by ? 'โดย ' + r.by : ''].filter(Boolean).join(' · '); };
      const old = a && a.row && hnKey_(a.cur.hn) === hnKey_(set.hn) ? String(a.cur.took || '').trim() : '', o = old && old !== 'skip' ? openRow_(ss, 'ctsim', null, old) : null;
      if (o && o.row) throw new Error('นัดนี้ลง CT-SIM แล้ว (HN ' + set.hn + ' · ' + line(o.cur) + ') · ไม่บันทึกซ้ำ · แก้ไขรายการเดิมในแถบ CT-SIM');
      const d = rec.dupOk ? null : rowsOfHn_(ss, 'ctsim', set.hn).filter(r => String(r.date || '') === set.date && !/^yes$/i.test(String(r.img || '')) && !String(r.cnAct || '').trim())[0];
      if (d) throw new Error('HN ' + set.hn + ' มีรายการ CT-SIM ของวันเดียวกันแล้ว (' + line(d) + ') · ถ้าทำ CT อีกครั้งจริง กดยืนยันลงซ้ำ');
    }
    if (gate) {   // API 162: ใบที่ใช้ต้องยืนยันแล้ว · ไม่ผูกนัด = HN นี้ต้องไม่มี CT Order รอลง CT-SIM ที่ไม่มีใบไหนยืนยัน
      const linked = a && a.row && hnKey_(a.cur.hn) === hnKey_(set.hn) && !String(a.cur.took || '').trim();
      if (linked ? !nOk(a.cur) : (() => { const open = rowsOfHn_(ss, 'appt', set.hn).filter(p => !String(p.took || '').trim() && String(p.date || '') !== 'no ct'); return open.length > 0 && !open.some(nOk); })()) throw new Error(NGATE_MSG_(set.hn));
    }
    const out = saveRow_(x, TABLES.ctsim.fields, set);   // รายการหลังบันทึกจากค่าที่เขียน (เดิมอ่านทั้งตาราง CT-SIM กลับมา)
    // API 85: ผูกเฉพาะนัดที่ HN ตรงกับรายการนี้และยังไม่ได้ลง CT-SIM (เดิมผูกทุกกรณี: ใช้ข้อมูลนัดของคนหนึ่งแล้วแก้ HN เป็นอีกคน = นัดถูกผูกผิดคน)
    if (from && a.row && hnKey_(a.cur.hn) === hnKey_(set.hn) && !String(a.cur.took || '').trim()) {
      const mark = { took: set.id, tookBy: set.by, tookAt: Utilities.formatDate(new Date(), tz_(ss), 'yyyy-MM-dd HH:mm') };
      writeFields_(a.sh, a.row, a.header, TABLES.appt.fields.filter(f => f[0] in mark), mark, a.vals);
      if (auto) out.apLinked = auto;
    }
    // API 238 (RC3): ลงใหม่ = ผูกกับงาน Re-CT ที่เลือก ('-' = ไม่ใช่งานเหล่านั้น) · แก้วันที่ทำ CT / HN = งานที่ผูกเปลี่ยนตาม · ผูกไม่ได้ = บันทึก CT ตามปกติ แจ้งใน reErr
    if (!row && !set.img && rec.reCase) {
      try { out.reCases = rec.reCase === '-' ? reRefuse_(ss, out) : reLink_(ss, out, cut(rec.reCase, 80)); } catch (e) { out.reErr = String(e && e.message || e); }
    } else if (row && (String(x.cur.date || '') !== set.date || hnKey_(x.cur.hn) !== hnKey_(set.hn) || set.img)) {
      if (hnKey_(x.cur.hn) !== hnKey_(set.hn) || set.img) out.reCases = reDrop_(ss, x.cur, false);
      else out.reCases = reOfCt_(ss, x.cur).map(c => { const y = openRow_(ss, 'cases', null, c.id); return y.row ? saveRow_(y, TABLES.cases.fields, { ct: set.date }) : null; }).filter(Boolean);
    }
    // Vac-Lok ที่เลือกในฟอร์ม (API 48 · ไม่ส่ง vac = ไม่แตะ): ผูกการใช้ Vac-Lok กับรายการนี้ · ว่าง = ไม่ใช้ (ลบการใช้ที่ผูกไว้) · คืนการใช้ทั้งหมด
    if ('vac' in rec) { vacLink_(ss, out, cut(rec.vac, 20), u); out.vacAll = readTable_(ss, 'vac'); }
    return out;
  });
}

/* ---------- API 238 (RC3 · 30 ธ.ค.): ผูก CT ใหม่กับงาน Re-CT ที่แจกฟิสิกส์ไว้ก่อนทำ CT ----------
 * เก็บใน replan ของเคส: ctn = id รายการ CT-SIM ที่ใช้ · ct0 = วัน CT-Sim เดิม · noct = [id CT-SIM ที่ผู้ใช้บอกว่าไม่ใช่ของงานนี้] · cases.ct = วัน CT ใหม่
 * ช่อง แจกเคสแล้ว (took) ของรายการ CT-SIM ว่างไว้ แพทย์จึงยัง contour / ลงนาม Rx / Undo ได้ตามเดิม · ลบเคส = รายการกลับไปรอแจกเอง */
function reJob_(c) {
  const m = jobMeta_(c);
  return m && m.kind !== 'site' && m.kind !== '__move' && /re-?ct/i.test(String(m.label || '') + ' ' + String(m.reason || '')) && !/cbct\s*only/i.test(String(m.label || '')) && !/ไม่ทำ\s*CT/i.test(String(m.reason || '')) ? m : null;
}
function reOfCt_(ss, ct) { return rowsOfHn_(ss, 'cases', ct.hn).filter(c => { const m = jobMeta_(c); return !!m && m.ctn === ct.id; }); }
// เลิกผูกทุกงานของรายการ CT นี้ (คืนวัน CT-Sim เดิม) · no = จำว่าไม่ใช่ CT ของงานนี้ · คืนเคสหลังบันทึก
function reDrop_(ss, ct, no) {
  return reOfCt_(ss, ct).map(c => {
    const x = openRow_(ss, 'cases', null, c.id), m = jobMeta_(x.cur || {});
    if (!x.row || !m || m.ctn !== ct.id) return null;
    const set = {};
    if (String(x.cur.ct || '') === String(ct.date || '')) set.ct = String(m.ct0 || '');
    delete m.ctn; delete m.ct0;
    if (no) m.noct = (Array.isArray(m.noct) ? m.noct : []).filter(v => v !== ct.id).concat(ct.id).slice(-10);
    set.replan = JSON.stringify(m);
    return saveRow_(x, TABLES.cases.fields, set);
  }).filter(Boolean);
}
function reLink_(ss, ct, caseId) {
  const x = openRow_(ss, 'cases', null, caseId), m = x.row ? reJob_(x.cur) : null;
  if (!x.row || !m || hnKey_(x.cur.hn) !== hnKey_(ct.hn)) throw new Error('ไม่พบงาน Re-CT ที่รอ CT ของผู้ป่วยนี้ (อาจถูกลบไปแล้ว) โหลดหน้าใหม่แล้วลองอีกครั้ง');
  if (m.ctn === ct.id) return [x.cur];
  if (m.ctn) throw new Error('งาน Re-CT นี้ผูกกับ CT รายการอื่นแล้ว');
  if (has_(x.cur.fin) || has_(x.cur.pc) || has_(x.cur.rt)) throw new Error('งาน Re-CT นี้ Finish หรือจบไปแล้ว ผูกกับ CT ใหม่ไม่ได้');
  if (String(ct.took || '').trim()) throw new Error('รายการ CT-SIM นี้แจกงานหรือตั้งไม่ต้องแจกไปแล้ว');
  if (reOfCt_(ss, ct).length) throw new Error('รายการ CT-SIM นี้ผูกกับงานอื่นแล้ว · กด เลิกผูก ก่อน');
  m.ctn = ct.id; m.ct0 = String(x.cur.ct || '');
  if (Array.isArray(m.noct)) { m.noct = m.noct.filter(v => v !== ct.id); if (!m.noct.length) delete m.noct; }
  return [saveRow_(x, TABLES.cases.fields, { ct: String(ct.date || ''), replan: JSON.stringify(m) })];
}
// ผู้ใช้เลือก "ไม่ใช่งานเหล่านี้" ตอนลง CT-SIM: จำไว้ที่งาน (Finish ทีหลังจะไม่นับว่าใช้ CT นี้)
function reRefuse_(ss, ct) {
  return rowsOfHn_(ss, 'cases', ct.hn).map(c => {
    const m = reJob_(c);
    if (!m || m.ctn || has_(c.fin) || has_(c.pc) || has_(c.rt)) return null;
    const x = openRow_(ss, 'cases', null, c.id);
    if (!x.row) return null;
    m.noct = (Array.isArray(m.noct) ? m.noct : []).filter(v => v !== ct.id).concat(ct.id).slice(-10);
    return saveRow_(x, TABLES.cases.fields, { replan: JSON.stringify(m) });
  }).filter(Boolean);
}
// ปุ่ม ผูกงาน Re-CT / เลิกผูก ในตาราง CT-SIM · caseId ว่าง = เลิกผูก · คืนเคสที่เปลี่ยน
function ctReLink(id, caseId, pin, token) {
  const u = requireEdit_(token, EDIT_VIEWS.ctsim);
  id = String(id == null ? '' : id).trim().slice(0, 80); caseId = String(caseId == null ? '' : caseId).trim().slice(0, 80);
  return withLock_(() => {
    pinChange_(u, pin, true);
    const ss = ss_(), x = openRow_(ss, 'ctsim', null, id);
    if (!x.row) throw new Error('ไม่พบรายการนี้ใน CT-SIM (อาจถูกลบไปแล้ว) โหลดหน้าใหม่แล้วลองอีกครั้ง');
    if (caseId) return reLink_(ss, x.cur, caseId);
    const cs = reOfCt_(ss, x.cur);
    if (!cs.length) throw new Error('รายการนี้ไม่ได้ผูกกับงาน Re-CT (อาจเลิกผูกไปแล้ว) โหลดหน้าใหม่แล้วลองอีกครั้ง');
    if (cs.some(c => has_(c.fin) || has_(c.pc))) throw new Error('MP Finish งานที่ผูกแล้ว เลิกผูกไม่ได้');
    return reDrop_(ss, x.cur, true);
  });
}

// ลบผู้ป่วยในแถบ CT-SIM ยืนยันด้วยรหัส PIN (เคสที่ MP แจกไปแล้วไม่ถูกลบ) · นัดที่ลงเป็นรายการนี้กลับไปรอลง CT-SIM · คืน true เมื่อลบแล้ว
function ctRemove(id, pin, token) {
  const u = requireEdit_(token, EDIT_VIEWS.ctsim);
  pinChange_(u, pin, true);
  return withLock_(() => {
    const ss = ss_(), sh = tableSheet_(ss, 'ctsim'), ch = headerOf_(sh), row = findRow_(sh, ch.indexOf('id') + 1, id);
    if (row && id) reDrop_(ss, openRow_(ss, 'ctsim', null, id).cur, false);   // API 238: งาน Re-CT ที่ผูกกลับไปรอ CT ใหม่
    if (row) delRow_(sh, row, ch);
    if (row && id) vacUnlink_(ss, id);
    if (row && id) {
      const as = sheet_(ss, TABLES.appt.sheet);
      if (as) markDirty_('appt');
      if (as) {
        const clear = { took: '', tookBy: '', tookAt: '' };
        readCols_(ss, 'appt', null, ['took']).filter(a => a.took === id).forEach(a => {   // เฉพาะคอลัมน์ id + ลง CT-SIM แล้ว
          const y = openRow_(ss, 'appt', null, a.id);
          if (y.row) writeFields_(y.sh, y.row, y.header, TABLES.appt.fields.filter(f => f[0] in clear), clear, y.vals);
        });
      }
    }
    return !!row;
  });
}

// แถบงาน: รายการจาก CT-SIM ที่ไม่ต้องแจกเคส · mark = 'skip' (เฉพาะที่ยังไม่แจก) หรือ '' (คืนกลับเป็นรอแจก: ที่ตั้งไม่ต้องแจกไว้
// หรือเคสที่แจกจากรายการนี้ถูกลบหมดแล้ว เช่นกดเลิกทำ) · คืนรายการ
function ctMark(id, mark, token) {
  const u = requireEdit_(token, ['work']);
  mark = mark === 'skip' ? 'skip' : '';
  return withLock_(() => {
    const ss = ss_(), x = openRow_(ss, 'ctsim', null, id);
    if (!x.row) throw new Error('ไม่พบรายการนี้ใน CT-SIM (อาจถูกลบไปแล้ว) โหลดหน้าใหม่แล้วลองอีกครั้ง');
    const took = String(x.cur.took || '').trim();
    const gone = !mark && took && took !== 'skip' && (() => { const ids = readCols_(ss, 'cases', null, []).map(c => c.id); return took.split(',').every(v => ids.indexOf(v.trim()) < 0); })();
    if (mark ? took : took !== 'skip' && !gone) throw new Error(took === 'skip' ? 'รายการนี้ตั้งไม่ต้องแจกไว้แล้ว' : took ? 'รายการนี้แจกเคสไปแล้ว' : 'รายการนี้ยังรอแจกเคสอยู่');
    const set = mark ? { took: 'skip', tookBy: String(u.name || u.username || u.me || ''), tookAt: Utilities.formatDate(new Date(), tz_(ss), 'yyyy-MM-dd HH:mm') } : { took: '', tookBy: '', tookAt: '', cnAct: '', cnNote: '' };   // API 121: คืนกลับรอแจก = ล้าง Re-CT / Cancel ของ Contouring
    const s0 = x.cur.sim, sim0 = s0 instanceof Date ? Utilities.formatDate(s0, tz_(ss), 'yyyy-MM-dd') : String(s0 || '').trim(), back = !mark && String(x.cur.cnAct || '') === 'cancel' && sim0;
    const out = saveRow_(x, TABLES.ctsim.fields, set);
    if (mark) { const rc = reDrop_(ss, x.cur, true); if (rc.length) out.reCases = rc; }   // API 238
    if (back) out.apSim = ctApSim_(ss, out.id, sim0);   // คืนกลับรอแจกหลัง Cancel Treatment = คืนนัด Start RT
    return out;
  });
}

// API 117 (23 พ.ย.): แถบแจกงานฟิสิกส์ "บันทึกไว้ก่อน" = เก็บค่าที่แก้ในฟอร์มแจกเคสลงรายการ CT-SIM ที่ยังรอแจก (ยังไม่แจกให้ MP)
// เช่นเลื่อนนัด Start RT ระหว่างแพทย์ทำ contouring · เฉพาะช่องของการแจกเคส (ไม่แตะเครื่อง CT วันทำ CT และข้อมูลห้อง CT)
// Start RT เปลี่ยน = นัด (CT Order) ที่ลง CT-SIM เป็นรายการนี้เปลี่ยน Start RT ตาม · ส่งเฉพาะช่องที่มีในฟอร์ม (ช่องที่ไม่ส่ง = คงเดิม)
const CT_DRAFT_KEYS = ['name', 'doc', 'cats', 'type', 'aim', 'room', 'tech', 'area', 'dpf', 'fx', 'rx', 'freq', 'sim', 'icd', 'dx', 'extra', 'note'];
function ctDraft(id, rec, token) {
  requireEdit_(token, ['work']);
  rec = rec && typeof rec === 'object' ? rec : {};
  const cut = (v, n) => String(v == null ? '' : v).trim().slice(0, n);
  const sim = cut(rec.sim, 10);
  if ('sim' in rec && sim && sim !== 'on call' && !/^\d{4}-\d{2}-\d{2}$/.test(sim)) throw new Error('วันที่ Start RT ไม่ถูกต้อง');
  return withLock_(() => {
    const ss = ss_(), x = openRow_(ss, 'ctsim', null, cut(id, 80));
    if (!x.row) throw new Error('ไม่พบรายการนี้ใน CT-SIM (อาจถูกลบไปแล้ว) โหลดหน้าใหม่แล้วลองอีกครั้ง');
    const took = String(x.cur.took || '').trim();
    if (took) throw new Error(took === 'skip' ? 'รายการนี้ตั้ง ไม่ต้องแจก ไว้ · กด คืนกลับรอแจก ก่อน' : 'รายการนี้แจกเคสไปแล้ว · แก้ที่เคสในแถบ Planning');
    const set = {};
    CT_DRAFT_KEYS.forEach(k => { if (k in rec) set[k] = cut(rec[k], k === 'extra' ? 4000 : k === 'note' || k === 'dx' ? 2000 : 200); });
    if ('doc' in set) set.doc = set.doc.toUpperCase();
    if ('name' in set && !set.name) delete set.name;
    set.updated = new Date().toISOString();
    const out = saveRow_(x, TABLES.ctsim.fields, set);
    if ('sim' in set) {   // นัดที่ลงเป็นรายการนี้: Start RT ตาม
      const links = readCols_(ss, 'appt', null, ['took', 'sim']).filter(a => String(a.took || '') === String(out.id) && String(a.sim || '') !== set.sim);
      if (links.length) markDirty_('appt');
      links.forEach(a => {
        const y = openRow_(ss, 'appt', null, a.id);
        if (y.row) writeFields_(y.sh, y.row, y.header, TABLES.appt.fields.filter(f => f[0] === 'sim'), { sim: set.sim }, y.vals);
      });
      out.apSim = links.map(a => String(a.id));
    }
    return out;
  });
}

// API 118 (23 พ.ย.): แถบ Contouring · ผู้ป่วยที่ทำ CT-Sim แล้ว รอแจกงานฟิสิกส์ = แพทย์กำลัง contour · on = Contour เสร็จ (เวลา · ผู้กด) / ยกเลิก
// เฉพาะรายการที่ยังรอแจก (แจกแล้ว / ไม่ต้องแจก = หายจากแถบนี้) · ตอนนี้ไม่บังคับ: ฟิสิกส์ดึงไปแจกงานได้ตามเดิม
function ctContour(id, on, token) {
  const u = requireEdit_(token, ['contour']);
  let job = null, cfg = null;
  const rec = withLock_(() => {
    const ss = ss_(), x = openRow_(ss, 'ctsim', null, String(id == null ? '' : id).trim().slice(0, 80));
    if (!x.row) throw new Error('ไม่พบรายการนี้ใน CT-SIM (อาจถูกลบไปแล้ว) โหลดหน้าใหม่แล้วลองอีกครั้ง');
    if (String(x.cur.took || '').trim()) throw new Error('รายการนี้แจกงานฟิสิกส์ไปแล้ว');
    if (on && !String(x.cur.hdr || '').trim()) {   // API 146: Treatment Order · แพทย์ลงนาม Rx ก่อน
      const o = openRow_(ss, 'txo', null, String(x.cur.id));
      if (!o.row || !String((o.cur || {}).rxAt || '')) throw new Error('ต้องลงนาม Rx ใน Treatment Order ก่อนกด Contour เสร็จ');
    }
    const set = on ? { cdone: new Date().toISOString(), cdBy: String(u.name || u.username || u.me || '') } : { cdone: '', cdBy: '' };
    const out = saveRow_(x, TABLES.ctsim.fields, set);
    if (on) { job = reOfCt_(ss, x.cur).filter(c => !has_(c.fin) && !has_(c.rt))[0] || null; if (job) cfg = readConfig_(ss) || {}; }
    return out;
  });
  if (job) { try { rec.reMsg = reMsg_(cfg, String(u.name || u.username || u.me || ''), job); } catch (e) { console.log('reMsg ' + e); } }   // หลังปล่อยล็อก
  return rec;
}
// API 238: แพทย์กด Contour เสร็จบน CT ใหม่ → ข้อความส่วนตัวถึง MP ของงาน Re-CT ที่ผูกไว้ (ไม่ใส่ชื่อผู้ป่วย เหมือน evalMsg_)
function reMsg_(cfg, who, c) {
  const s = (Array.isArray(cfg.staff) ? cfg.staff : []).filter(x => x && String(x.code || '').trim().toUpperCase() === String(c.mp || '').trim().toUpperCase())[0];
  const acc = s ? String(s.user || '').trim().toLowerCase() : '';
  if (!acc || !/^[a-z0-9._@+-]+$/.test(acc)) return '';
  inboxPost_(cfg, { acc: '', name: 'Contouring · ' + who }, [{ acc: acc, name: String(s.name || s.code || acc) }], 'msg', 'Contour เสร็จแล้ว · เริ่มแพลน Re-CT ได้', 'HN ' + c.hn + ' · แพทย์ ' + (c.doc || '-') + ' contour บน CT ใหม่เสร็จแล้ว · CT ' + (c.ct || '-') + ' · ' + who, 're|' + c.id, (cfg.msg || {}).mail !== false, []);
  return acc;
}

// API 121 (23 พ.ย.): แถบ Contouring · Re-CT / Cancel Treatment = รายการที่ยังรอแจกงานฟิสิกส์ → ไม่ต้องแจก (ออกจาก Contouring / ดึงจาก CT-SIM)
// cancel ต้องมีสาเหตุ · คืนกลับรอแจกได้ที่แจกงานฟิสิกส์ → ดึงจาก CT-SIM (ctMark ว่าง)
// นัด (CT Order) ที่ลง CT-SIM เป็นรายการนี้: ตั้ง Start RT (ว่าง = ยกเลิกนัด · ค่า = คืนนัดเฉพาะที่ว่างอยู่) · คืน id ของนัดที่เปลี่ยน
function ctApSim_(ss, ctId, sim) {
  const links = readCols_(ss, 'appt', null, ['took', 'sim']).filter(a => String(a.took || '') === String(ctId) && (sim ? !String(a.sim || '') : !!String(a.sim || '')));
  if (links.length) markDirty_('appt');
  links.forEach(a => { const y = openRow_(ss, 'appt', null, a.id); if (y.row) writeFields_(y.sh, y.row, y.header, TABLES.appt.fields.filter(f => f[0] === 'sim'), { sim: sim }, y.vals); });
  return links.map(a => String(a.id));
}
/**
 * API 136: แถบ Evaluation · แผนที่ Planning กด Finish แล้ว รอแพทย์ประเมิน · sid = Plan 2…n / Sequential boost (ว่าง = แผนแรก)
 * act ok = Approved (บันทึก Evaluate ชื่อคนกด · เวลานี้ · มีหมายเหตุ = ส่งข้อความถึง MP ด้วย) · edit = ส่งกลับไปวางแผนเดิม: ล้าง Finish ของแผนนั้น (งานเดิม ไม่สร้างงานใหม่ ไม่เพิ่มคะแนน)
 * พร้อมหมายเหตุ (บังคับ) และข้อความส่วนตัวถึง MP ของงาน (บัญชีที่เชื่อมในตั้งค่า → ทีม) · undo = ยกเลิก Approved ที่ตัวเองกด
 * บันทึกใหม่ไม่ต้องใส่ PIN (กติกาเดียวกับทุกแถบ) · คืน { rec: เคสหลังบันทึก, msg: บัญชี MP ที่ส่งข้อความ ('' = ไม่ได้ส่ง) }
 */
function evalAct(id, sid, act, note, token) {
  const u = requireEdit_(token, ['evaluate']);
  sid = String(sid == null ? '' : sid).trim();
  if (sid && !/^[\w-]{1,40}$/.test(sid)) throw new Error('ไม่พบแผนนี้');
  act = String(act || '');
  if (['ok', 'edit', 'undo'].indexOf(act) < 0) throw new Error('ไม่รู้จักคำสั่ง');
  note = String(note == null ? '' : note).replace(/\s+/g, ' ').trim().slice(0, 300);
  if (act === 'edit' && !note) throw new Error('กรอกหมายเหตุสิ่งที่ให้แก้ก่อนส่งกลับ');
  const name = String(u.name || u.username || u.me || '');
  const boostOf = c0 => { try { const a = JSON.parse(String((c0 && c0.bsteps) || '{}')); return a && typeof a === 'object' && !Array.isArray(a) ? a : {}; } catch (e) { return {}; } };
  const rec = caseEdit_(u, id, '', () => false, (c0, ss) => {
    const all = boostOf(c0), cur = sid ? (all[sid] && typeof all[sid] === 'object' ? all[sid] : {}) : c0;
    if (sid && !all[sid] && act !== 'ok') throw new Error('แผนนี้ยังไม่ได้ Finish');
    const now = stampTime_('', tz_(ss)), set = {}, put = {};
    if (act === 'ok') {
      if (!has_(cur.fin)) throw new Error('แผนนี้ยังไม่ได้ Finish (Planning อาจกำลังแก้แผน) โหลดหน้าใหม่แล้วลองอีกครั้ง');
      if (has_(cur.eval)) throw new Error('แผนนี้ Evaluate แล้ว (' + String(cur.evalBy || '-') + ' ' + String(cur.eval) + ')');
      put.eval = now; put.evalBy = name;
    } else if (act === 'edit') {
      if (!has_(cur.fin)) throw new Error('แผนนี้ส่งกลับไปแก้แล้ว หรือยังไม่ได้ Finish');
      if (has_(cur.eval)) throw new Error('แผนนี้ Evaluate แล้ว ส่งกลับจากแถบนี้ไม่ได้ (ใช้ ส่งแก้แผน ในหน้าแก้ไขเคส)');
      put.fin = ''; put.finBy = ''; put.eval = ''; put.evalBy = '';
    } else {
      if (!has_(cur.eval)) throw new Error('แผนนี้ยังไม่ได้ Approved');
      if (String(cur.evalBy || '') !== name) throw new Error('ยกเลิกได้เฉพาะ Approved ที่คุณกดเอง');
      put.eval = ''; put.evalBy = '';
    }
    if (sid) {
      const x = Object.assign({}, cur, put);
      Object.keys(x).forEach(k => { if (x[k] === '') delete x[k]; });
      if (Object.keys(x).length) all[sid] = x; else delete all[sid];
      set.bsteps = Object.keys(all).length ? JSON.stringify(all) : '';
    } else Object.assign(set, put);
    const hist = jsonList_(c0.evNote).filter(x => x && typeof x === 'object');
    hist.push({ at: now, by: name, act: act, note: note, sid: sid });
    set.evNote = JSON.stringify(hist.slice(-30));
    return set;
  });
  let msg = '';
  if ((act === 'edit' || (act === 'ok' && note)) && rec) { try { msg = evalMsg_(readConfig_(ss_()) || {}, name, rec, sid, note, act); } catch (e) { console.log('evalMsg ' + e); } }   // หลังปล่อยล็อก · Approved พร้อมหมายเหตุ = ข้อความถึง MP ด้วย
  return { rec: rec, msg: msg };
}
// API 136: ข้อความส่วนตัวถึง MP ของงานเมื่อแพทย์ส่งกลับให้แก้แผน (ไม่ใส่ชื่อผู้ป่วย: มีสำเนาอีเมล) · คืนบัญชีที่ส่ง ('' = MP ยังไม่ได้เชื่อมบัญชี)
function evalMsg_(cfg, who, c, sid, note, act) {
  const s = (Array.isArray(cfg.staff) ? cfg.staff : []).filter(x => x && String(x.code || '').trim().toUpperCase() === String(c.mp || '').trim().toUpperCase())[0];
  const acc = s ? String(s.user || '').trim().toLowerCase() : '';
  if (!acc || !/^[a-z0-9._@+-]+$/.test(acc)) return '';
  const at = jsonList_(c.sites).map(x => x && x.start !== 'boost' ? String(x.sid || '') : '').indexOf(String(sid || '').replace(/-p\d+$/, ''));   // API 229: แผนของบริเวณเพิ่มเติม
  const plan = sid ? (/^p\d+$/.test(sid) ? 'Plan ' + sid.slice(1) : at >= 0 ? 'บริเวณที่ ' + (at + 2) : 'Boost') : '';
  const ok = act === 'ok', text = 'HN ' + c.hn + (plan ? ' · ' + plan : '') + ' · แพทย์ ' + (c.doc || '-') + (ok ? ' Approved แผน · หมายเหตุ: ' : ' ให้แก้แผน: ') + note + ' · ' + who;
  inboxPost_(cfg, { acc: '', name: 'Evaluation · ' + who }, [{ acc: acc, name: String(s.name || s.code || acc) }], 'msg', ok ? 'แพทย์ Approved แผน (มีหมายเหตุ)' : 'แพทย์ให้แก้แผน (Evaluation)', text, 'ev|' + c.id + '|' + sid, (cfg.msg || {}).mail !== false, []);
  return acc;
}

function ctContourAct(id, act, note, token) {
  const u = requireEdit_(token, ['contour']);
  act = act === 'rect' || act === 'cancel' ? act : '';
  if (!act) throw new Error('ไม่รู้จักคำสั่ง');
  note = String(note == null ? '' : note).trim().slice(0, 300);
  if (act === 'cancel' && !note) throw new Error('ใส่สาเหตุที่ Cancel Treatment');
  return withLock_(() => {
    const ss = ss_(), x = openRow_(ss, 'ctsim', null, String(id == null ? '' : id).trim().slice(0, 80));
    if (!x.row) throw new Error('ไม่พบรายการนี้ใน CT-SIM (อาจถูกลบไปแล้ว) โหลดหน้าใหม่แล้วลองอีกครั้ง');
    if (String(x.cur.took || '').trim()) throw new Error('รายการนี้แจกงานฟิสิกส์ไปแล้ว หรือตั้งไม่ต้องแจกไว้แล้ว');
    const who = String(u.name || u.username || u.me || ''), re = reOfCt_(ss, x.cur);
    if (re.length && act === 'cancel') throw new Error('MP รับงาน Re-CT ของ CT นี้แล้ว · ใช้ ยกเลิก Course ที่แถบ Nurse / ห้องตรวจ');   // API 238
    const set = { took: 'skip', tookBy: who + ' · ' + (act === 'rect' ? 'Re-CT' : 'Cancel Treatment'), tookAt: Utilities.formatDate(new Date(), tz_(ss), 'yyyy-MM-dd HH:mm'), cnAct: act, cnNote: note };
    const out = saveRow_(x, TABLES.ctsim.fields, set);
    if (re.length) out.reCases = reDrop_(ss, x.cur, true);   // API 238: Re-CT อีกครั้ง = งานเดิมกลับไปรอ CT ใหม่
    if (act === 'cancel') out.apSim = ctApSim_(ss, out.id, '');   // ยกเลิกนัด: Start RT ของนัดที่ลง CT-SIM เป็นรายการนี้ = ว่าง
    return out;
  });
}

// รายการ CT-SIM ที่ส่งให้หน้าเว็บ: ตั้งแต่ 13 เดือนก่อน (ส่งออก Excel รายเดือนย้อนหลังได้ 1 ปี)
// API 146: Treatment Order ของรายการ CT-SIM ภายใน 400 วัน (เท่ารายการ CT-SIM ที่ส่ง)
function recentTxo_(ss) {
  const from = Utilities.formatDate(new Date(Date.now() - 400 * 864e5), tz_(ss), 'yyyy-MM-dd');
  return readTable_(ss, 'txo').filter(x => !String(x.ctDate || '') || String(x.ctDate) >= from);
}
function recentCt_(ss) {
  const from = Utilities.formatDate(new Date(Date.now() - 400 * 864e5), tz_(ss), 'yyyy-MM-dd');
  return readTable_(ss, 'ctsim').filter(x => String(x.date) >= from);
}

/**
 * แถบนัดคิวใส่แร่: ลงนัดหนึ่งคอร์ส (หลาย Fraction · หนึ่งแถวต่อหนึ่ง Fx) ยืนยันด้วยรหัส PIN (ตั้งค่า → รหัส PIN: นัดคิวใส่แร่)
 * p = { hn, name, doc, tech, note, rtt, dates: [วันที่ของ Fx 1, 2, …] } · ต้องมี HN ชื่อ-สกุล รูปแบบการใส่ · 1–30 Fx · คืนนัดทั้งคอร์ส
 * จำนวนเคสต่อวันและ HN ซ้ำวันเดียวกัน หน้าเว็บเตือนก่อนลงนัด (ลงต่อได้เหมือนระบบนัดคิวใส่แร่เดิม)
 */
const BQ_BOOKED = 'นัดแล้ว';
const BQ_PP = 'เลื่อนนัดไม่มีกำหนด';   // API 92 · เลื่อนไปก่อนยังไม่ลงวัน = ไม่นับเคส ไม่นับคะแนน (เหมือนยกเลิก) จนกว่าจะลงวันนัดใหม่ (bqMove)
const BQ_NOSHOW = 'ไม่มา';   // API 50 · ผู้ป่วยไม่มาตามนัด = ไม่นับเคส ไม่นับคะแนน (MP, RC และอื่น ๆ) เหมือนยกเลิก
const BQ_EDIT = ['date', 'doc', 'tech', 'note', 'status', 'rtt', 'mp', 'rc', 'ct', 'ctRoom', 'us'];
// CT ของนัดใส่แร่ (API 46): ct = CT / Re-CT · ctRoom = รหัสเครื่อง CT ที่ทำ (นับคะแนนห้อง CT ในแถบ RTT/RA Jobs) · us = US (Ultrasound)
const BQ_CT = ['', 'CT', 'Re-CT1', 'Re-CT2', 'Re-CT'];   // API 53: CT / Re-CT1 / Re-CT2 (Re-CT = นัดที่บันทึกก่อนหน้า)
// API 55: CT หลายรอบในนัดเดียว (แต่ละรอบ +1 คะแนนห้อง CT) · ct = "CT, Re-CT1" · ctRoom = ห้องตามลำดับเดียวกัน "ct1, ct2" (นัดเดิม = ค่าเดียว)
function bqCtPairs_(ct, room) {
  const r = String(room == null ? '' : room).split(',').map(x => x.trim());
  return String(ct == null ? '' : ct).split(',').map(x => x.trim()).filter(Boolean).map((t, i) => ({ t: t, room: r[i] || '' }));
}
const bqWho_ = u => String(u.name || u.username || u.me || '');
const bqCut_ = (v, n) => String(v == null ? '' : v).trim().slice(0, n);
// API 75: ตำแหน่งที่กดแต่ละปุ่มของแถบนัดคิวใส่แร่ได้ (ตั้งค่า → นัดคิวใส่แร่ → สิทธิ์ของปุ่ม · config.bq.btn) · ว่าง = ทุกตำแหน่งที่บันทึกในแถบได้
// ไม่เคยตั้ง = ค่าเริ่มต้น (ตรวจสอบแล้ว = Nurse · MP / RC = MP, RTT เหมือนเดิม) · แอดมินและบัญชี Google กดได้ทุกปุ่ม
const BQ_BTN_DEF = { chk: ['Nurse'], come: ['RTT', 'MP'], rtt: [], ct: [], us: [], mp: ['MP', 'RTT'], rc: ['MP', 'RTT'] };
const BQ_BTN_NAME = { chk: 'ตรวจสอบแล้ว', come: 'มาแล้ว / ไม่มา', rtt: 'RTT', ct: 'CT', us: 'US', mp: 'MP', rc: 'RC' };
function bqBtnRoles_(cfg, k) {
  const b = cfg && cfg.bq && cfg.bq.btn && typeof cfg.bq.btn === 'object' ? cfg.bq.btn : null;
  const r = b && Array.isArray(b[k]) ? b[k].map(String) : BQ_BTN_DEF[k] || [];
  // API 149: ตั้งค่าเดิมที่ยังไม่เคยแยกสิทธิ์ ตรวจสอบแล้ว / มาแล้ว-ไม่มา (ว่าง และไม่มี btn73) = ค่าเริ่มต้น · เหมือนหน้าเว็บ .73
  return !r.length && (k === 'chk' || k === 'come') && !(cfg && cfg.bq && cfg.bq.btn73) ? BQ_BTN_DEF[k].slice() : r;
}
function bqBtnOk_(u, cfg, k) {
  if (!u || u.via === 'google' || u.isAdmin) return true;
  const roles = bqBtnRoles_(cfg, k);
  return !roles.length || roles.map(r => r.toUpperCase()).indexOf(String(u.role || '').toUpperCase()) >= 0;
}
const bqBtnMsg_ = (u, k) => 'ตำแหน่ง ' + ((u && u.role) || '-') + ' กดปุ่ม ' + BQ_BTN_NAME[k] + ' ไม่ได้ (ตั้งค่า → นัดคิวใส่แร่ → สิทธิ์ของปุ่ม)';
// ช่องที่แก้ → ปุ่มที่ต้องมีสิทธิ์ (สถานะ มาตามนัด / ไม่มา = ปุ่ม มาแล้ว / ไม่มา · ยกเลิก / กลับเป็นนัดแล้ว = สิทธิ์แก้นัดทั่วไป)
const bqBtnOf_ = (k, set) => (k === 'status' ? (set.status === BRACHY_ST_DONE || set.status === BQ_NOSHOW ? 'come' : '') : k === 'ctRoom' ? 'ct' : ['rtt', 'ct', 'us', 'mp', 'rc'].indexOf(k) >= 0 ? k : '');
/**
 * API 75: ปุ่ม "ตรวจสอบแล้ว" (หลังคอลัมน์สถานะ) · on = true บันทึก (ไม่ต้องใส่ PIN) · false = เอาออก (แก้ = ใส่ PIN)
 * ผู้ที่เห็นแถบนัดคิวใส่แร่ได้ (ดูอย่างเดียวก็ได้) และตำแหน่งอยู่ในสิทธิ์ของปุ่ม (ค่าเริ่มต้น Nurse) · คืนนัดหลังบันทึก
 */
function bqCheck(id, on, pin, token) {
  const ss = ss_(), cfg = readConfig_(ss) || {}, u = who_(token, ss, cfg);
  if (u.via !== 'google' && !userAccess_(cfg, 'bq', u)) throw new Error('ตำแหน่ง ' + (u.role || '-') + ' ไม่มีสิทธิ์ในแถบนัดคิวใส่แร่');
  if (!bqBtnOk_(u, cfg, 'chk')) throw new Error(bqBtnMsg_(u, 'chk'));
  on = on === true || on === 'true' || on === 1;
  return withLock_(() => {
    const x = openRow_(ss, 'bq', null, String(id || '')), cur = x.cur;
    if (!x.row) throw new Error('ไม่พบนัดนี้ (อาจถูกเปลี่ยนไปแล้ว) โหลดหน้าใหม่แล้วลองอีกครั้ง');
    if (on ? has_(cur.chk) : !has_(cur.chk)) return cur;   // เป็นอยู่แล้ว (กดซ้ำ / สองเครื่อง)
    if (on && cur.status === BRACHY_ST_CANCEL) throw new Error('นัดนี้ยกเลิกแล้ว');
    pinChange_(u, pin, !on);   // เอาออก = แก้ของที่บันทึกไว้
    const by = bqWho_(u), now = Utilities.formatDate(new Date(), tz_(ss), 'yyyy-MM-dd HH:mm');
    return saveRow_(x, TABLES.bq.fields, { chk: on ? now : '', chkBy: on ? by : '', updated: new Date().toISOString(), editedBy: by,
      hist: bqHist_(cur.hist, u, [{ f: 'chk', from: has_(cur.chk) ? 'ตรวจสอบแล้ว' : '', to: on ? 'ตรวจสอบแล้ว' : '' }]) });
  });
}
// เขียนหลายแถวต่อท้ายชีตในครั้งเดียว (ข้อความล้วน)
function bqAppend_(sh, header, recs) {
  if (!recs.length) return;
  const cols = header.map(h => TABLES.bq.fields.filter(f => f[1] === h)[0]);
  sh.getRange(sh.getLastRow() + 1, 1, recs.length, header.length).setNumberFormat('@')
    .setValues(recs.map(rec => cols.map(f => (f ? safeText_(rec[f[0]]) : ''))));
}
// API 144: ห้องตรวจ → ระหว่างฉาย ปุ่ม HDR = ลงนัดใส่แร่ (src ontx) · ตำแหน่งที่บันทึกได้ในแถบห้องตรวจลงได้ · ยกเลิกได้เฉพาะนัดที่ลงจากห้องตรวจ (ไม่มีสิทธิ์แถบนัดคิวใส่แร่)
const BQ_ONTX = 'ontx';
function bqCreate(p, pin, token) {
  const ontx = !!(p && typeof p === 'object' && p.src === BQ_ONTX);
  const u = requireEdit_(token, ontx ? EDIT_VIEWS.bq.concat(['consult']) : EDIT_VIEWS.bq);
  p = p && typeof p === 'object' ? p : {};
  const hn = bqCut_(p.hn, 40), name = bqCut_(p.name, 200), tech = bqCut_(p.tech, 100);
  const dates = (Array.isArray(p.dates) ? p.dates : []).map(d => bqCut_(d, 10));
  if (!hn) throw new Error('กรอก HN');
  if (!name) throw new Error('กรอกชื่อ-สกุลผู้ป่วย');
  if (!tech) throw new Error('เลือกรูปแบบการใส่');
  if (!dates.length || dates.length > 30) throw new Error('จำนวน Fraction ต้องอยู่ระหว่าง 1–30');
  if (dates.some(d => !/^\d{4}-\d{2}-\d{2}$/.test(d))) throw new Error('วันนัดไม่ถูกต้อง');

  const course = 'BT' + Utilities.getUuid().replace(/-/g, '').slice(0, 10);
  const made = withLock_(() => {
    const ss = ss_(), sh = tableSheet_(ss, 'bq'), header = headerOf_(sh), now = new Date().toISOString(), sorted = dates.slice().sort();
    const recs = sorted.map((d, i) => ({ id: Utilities.getUuid(), course: course, date: d, hn: hn, name: name, doc: bqCut_(p.doc, 200), tech: tech,
      fx: String(i + 1), total: String(sorted.length), note: bqCut_(p.note, 2000), status: BQ_BOOKED, rtt: bqCut_(p.rtt, 100), mp: '', rc: '', hist: '', src: ontx ? BQ_ONTX : '', by: bqWho_(u), created: now, editedBy: '', updated: '', sod: i ? '' : '{"v":1}' }));   // API 237: sod = คอร์สนี้มีใบ Standing order ได้
    bqAppend_(sh, header, recs);
    recs.forEach(rec => auditAdd_('bq', rec, TABLES.bq.fields));
    // นัดที่เพิ่งลง ในรูปเดียวกับที่อ่านจากชีต (เดิมอ่านทั้งตารางนัดกลับมา)
    const cv = rowConv_(TABLES.bq, header, tz_(ss)), cols = header.map(h => TABLES.bq.fields.filter(f => f[1] === h)[0]);
    return recs.map(rec => cv.conv(cols.map(f => (f ? safeText_(rec[f[0]]) : ''))));
  });
  bqStats_();
  return made;
}

// แก้นัดหนึ่ง Fx: วันที่ แพทย์ รูปแบบการใส่ หมายเหตุ สถานะ (นัดแล้ว / มาตามนัด / ยกเลิก) RTT MP RC (RTT ลงได้ทุกคนที่บันทึกแถบนี้ได้) · เก็บประวัติ (ใคร เมื่อไร อะไรเปลี่ยน) · คืนนัดหลังแก้
function bqEdit(id, ch, pin, token) {
  const u = requireEdit_(token, EDIT_VIEWS.bq);
  ch = ch && typeof ch === 'object' ? ch : {};
  const set = {};
  BQ_EDIT.forEach(k => { if (k in ch) set[k] = bqCut_(ch[k], k === 'note' ? 2000 : 200); });
  if ('date' in set && !/^\d{4}-\d{2}-\d{2}$/.test(set.date)) throw new Error('วันที่นัดไม่ถูกต้อง');
  if ('status' in set && [BQ_BOOKED, BRACHY_ST_DONE, BQ_NOSHOW, BRACHY_ST_CANCEL, BQ_PP].indexOf(set.status) < 0) throw new Error('สถานะไม่ถูกต้อง');
  if ('tech' in set && !set.tech) throw new Error('เลือกรูปแบบการใส่');
  if ('us' in set && ['', 'US'].indexOf(set.us) < 0) throw new Error('Ultrasound ไม่ถูกต้อง');
  const cfg = readConfig_(ss_()) || {};
  const rec = withLock_(() => {
  // แถวของนัดนี้อ่านครั้งเดียวภายใต้ล็อก (เดิมอ่านทั้งตารางนัด 3 รอบ: ก่อนล็อก ในล็อก และตอนคืนค่า)
  const ss = ss_(), x = openRow_(ss, 'bq', null, id), cur0 = x.cur || {};
  if ('ct' in set || 'ctRoom' in set) {   // CT แต่ละรอบต้องมีห้อง · ไม่ซ้ำชนิด · ไม่ได้ทำ CT (ว่าง) = ไม่มีห้อง
    const pairs = bqCtPairs_('ct' in set ? set.ct : cur0.ct, 'ctRoom' in set ? set.ctRoom : cur0.ctRoom);
    if (pairs.some(p => BQ_CT.indexOf(p.t) < 1)) throw new Error('CT ต้องเป็น CT, Re-CT1 หรือ Re-CT2');
    if (pairs.some((p, i) => pairs.findIndex(q => q.t === p.t) !== i)) throw new Error('CT ชนิดเดียวกันซ้ำในนัดเดียวกัน');
    if (pairs.some(p => !p.room)) throw new Error('เลือกห้อง CT ที่ทำ');
    if (pairs.some(p => !/^[\w-]{1,20}$/.test(p.room))) throw new Error('ห้อง CT ไม่ถูกต้อง');
    set.ct = pairs.map(p => p.t).join(', ');
    set.ctRoom = pairs.map(p => p.room).join(', ');
  }
  // CT: เพิ่มรอบใหม่ = บันทึกใหม่ (ไม่ต้องใส่ PIN) · เอารอบที่บันทึกไว้ออกหรือเปลี่ยนห้อง = แก้
  const ctKept = () => { const now = bqCtPairs_(set.ct, set.ctRoom); return bqCtPairs_(cur0.ct, cur0.ctRoom).every(p => now.some(q => q.t === p.t && q.room === p.room)); };
  pinChange_(u, pin, Object.keys(set).some(k => String(cur0[k] || '') !== set[k] && (k === 'status' ? !(cur0.status === BQ_BOOKED && (set.status === BRACHY_ST_DONE || set.status === BQ_NOSHOW)) : k === 'ct' || k === 'ctRoom' ? !ctKept() : has_(cur0[k]))));
    if (!x.row) throw new Error('ไม่พบนัดนี้ (อาจถูกเปลี่ยนไปแล้ว) โหลดหน้าใหม่แล้วลองอีกครั้ง');
    const cur = x.cur;
    const diff = Object.keys(set).filter(k => String(cur[k] || '') !== set[k]);
    if (!diff.length) return cur;
    diff.forEach(k => { const b = bqBtnOf_(k, set); if (b && !bqBtnOk_(u, cfg, b)) throw new Error(bqBtnMsg_(u, b)); });   // API 75: สิทธิ์ของปุ่ม (MP / RC เดิม = MP, RTT)
    const mp = 'mp' in set ? set.mp : cur.mp, rc = 'rc' in set ? set.rc : cur.rc;
    if (rc && rc === mp) throw new Error('RC ต้องไม่ใช่คนเดียวกับ MP');
    const out = { updated: new Date().toISOString(), editedBy: bqWho_(u), hist: bqHist_(cur.hist, u, diff.map(k => ({ f: k, from: String(cur[k] || ''), to: set[k] }))) };
    diff.forEach(k => { out[k] = set[k]; });
    const row = saveRow_(x, TABLES.bq.fields, out);
    if (cur.course && (diff.indexOf('date') >= 0 || diff.indexOf('status') >= 0)) {   // API 207: เลข Fx เรียงตามวันนัด
      const rn = bqRenum_(ss, cur.course, u, out.updated), me = rn.filter(r => r.id === cur.id)[0];
      if (me) ['fx', 'hist', 'updated', 'editedBy'].forEach(k => { row[k] = me[k]; });
      row._renum = rn.filter(r => r.id !== cur.id);
    }
    // API 111: รอบ CT ที่เพิ่งบันทึก (CT / Re-CT1 / Re-CT2 ที่ยังไม่มีในนัดนี้) = ประกาศ HDR ส่งภาพแล้ว · ประกาศไม่สำเร็จไม่กระทบการบันทึก CT
    if ('ct' in set) {
      const before = bqCtPairs_(cur.ct, cur.ctRoom).map(p => p.t), added = bqCtPairs_(set.ct, set.ctRoom).map(p => p.t).filter(t => before.indexOf(t) < 0);
      if (added.length) { try { row._ntf = bqCtNotify_(ss, cfg, u, row, added); } catch (e) { row._ntf = []; } }
    }
    return row;
  });
  bqStats_();
  if (rec && rec._ntf && rec._ntf.length) tgNotify_(cfg, rec._ntf);   // API 113: HDR ส่งภาพแล้ว → Telegram
  return rec;
}
// API 111: ประกาศ HDR ส่งภาพแล้ว (ประเภท brachy · สีม่วงในหน้าเว็บ) ต่อรอบ CT ที่เพิ่ม · อาชีพ = config.bq.ntf (ค่าเริ่มต้น RO, MP · ว่าง = ไม่ประกาศ) · แสดงถึงสิ้นวัน
// API 153: ลิงก์ของรอบ CT (config.ntfLink['bq.ct|rd=CT' / 'bq.ct|rd=Re-CT1' …] · ไม่ได้ตั้งรอบนั้น = ปุ่มรวม bq.ct)
function bqCtLink_(cfg, t) {
  const m = cfg && cfg.ntfLink && typeof cfg.ntfLink === 'object' && !Array.isArray(cfg.ntfLink) ? cfg.ntfLink : {}, x = m['bq.ct|rd=' + t], B = ntfLinkCfg_(cfg, 'bq.ct');
  if (!x || typeof x !== 'object') return B;
  return { on: x.on !== false, roles: ntfRa_(cfg, lkRoles_(x.roles)), text: String(x.text || '').replace(/\s+/g, ' ').trim().slice(0, 200) || (B ? B.text : NTF_LINK_['bq.ct'].text), people: [] };   // API 161: + RA
}
function bqCtNotify_(ss, cfg, u, row, types) {
  const Ls = {};   // API 132: ลิงก์ประกาศ (ไม่มีลิงก์ = ค่าเดิมใน bq.ntf) · API 153: แยกรอบ
  types = types.filter(t => { const L = bqCtLink_(cfg, t); Ls[t] = L; return !!L && L.on && L.roles.length > 0; });
  if (!types.length) return [];
  const x = openRow_(ss, 'notify', null, ''), td = today_(ss), out = [], rooms = ntfTxRoom_(ss, cfg, row.hn);   // API 142: + ห้องฉาย (ผู้ป่วยที่ฉายรังสีภายนอกอยู่)
  types.forEach(t => {
    const L = Ls[t], roles = L.roles;
    const r = { id: Utilities.getUuid(), text: ntfRoomText_(ntfText_(L.text, { 'รอบ': t }), rooms), roles: roles.join(', '), level: 'urgent', until: td, by: String(u.name || u.username || u.me || ''),
      byUser: String(u.username || u.me || ''), at: new Date().toISOString(), acks: '{}', cancelBy: '', cancelAt: '', kind: 'brachy', hn: String(row.hn || ''), pname: String(row.name || ''), doc: ntfDoc_(row.doc) };
    writeFields_(x.sh, x.sh.getLastRow() + 1, x.header, TABLES.notify.fields, r, null);
    out.push(r);
  });
  return out;
}
// ลงชื่อ RTT / MP / RC ครั้งเดียวให้หลายนัด (ทุกเคสของวันหนึ่งจากแถวหัววัน) · ch = { rtt | mp | rc: ชื่อ } หนึ่งช่อง · ไม่ยกเลิกเท่านั้น
// RC ต้องไม่ใช่ MP ของนัดนั้น (นัดที่ชนข้ามไป) · เก็บประวัติรายนัด · คืนนัดที่แก้ (และนัดที่ค่าเดิมอยู่แล้ว)
function bqEditDay(ids, ch, pin, token) {
  const u = requireEdit_(token, EDIT_VIEWS.bq);
  ch = ch && typeof ch === 'object' ? ch : {};
  const keys = Object.keys(ch).filter(k => ['rtt', 'mp', 'rc'].indexOf(k) >= 0);
  if (keys.length !== 1) throw new Error('เลือก RTT, MP หรือ RC อย่างใดอย่างหนึ่ง');
  const k = keys[0], v = bqCut_(ch[k], 200);
  ids = (Array.isArray(ids) ? ids : []).map(String).slice(0, 60);
  if (!ids.length) throw new Error('ไม่มีนัดที่จะบันทึก');
  const cfg = readConfig_(ss_()) || {};
  if (!bqBtnOk_(u, cfg, k)) throw new Error(bqBtnMsg_(u, k));   // API 75: สิทธิ์ของปุ่ม (MP / RC เดิม = MP, RTT)
  const out = withLock_(() => {
    // เฉพาะแถวของนัดที่เลือก (เดิมอ่านทั้งตารางนัด 2 รอบ และอ่านคอลัมน์ id ซ้ำทุกนัด)
    const ss = ss_(), R = openRows_(ss, 'bq', null, x => ids.indexOf(x) >= 0), recs = [];
    const curOf = id => (R.at[id] ? R.cv.conv(R.at[id].vals) : null);
    pinChange_(u, pin, ids.some(id => { const x = curOf(id); return x && has_(x[k]) && String(x[k]) !== v; }));
    ids.forEach(id => {
      const cur = curOf(id);
      if (!cur || cur.status === BRACHY_ST_CANCEL || cur.status === BQ_NOSHOW || cur.status === BQ_PP) return;
      if (v && ((k === 'rc' && cur.mp === v) || (k === 'mp' && cur.rc === v))) return;
      if (String(cur[k] || '') === v) { recs.push(cur); return; }
      const set = { updated: new Date().toISOString(), editedBy: bqWho_(u), hist: bqHist_(cur.hist, u, [{ f: k, from: String(cur[k] || ''), to: v }]) };
      set[k] = v;
      writeFields_(R.sh, R.at[id].row, R.header, TABLES.bq.fields.filter(f => f[0] in set), set, R.at[id].vals);
      recs.push(Object.assign({}, cur, set));
    });
    return recs;
  });
  bqStats_();
  return out;
}
/**
 * API 92: เลื่อนนัดใส่แร่ (แถบนัดคิวใส่แร่: ผลการค้นหา · คอลัมน์ท้ายตาราง · แถบเลื่อนนัดไม่มีกำหนด)
 * date '' = เลื่อนนัดไม่มีกำหนด (สถานะ เลื่อนนัดไม่มีกำหนด · วันนัดเดิมเก็บไว้ · ไม่นับเคส) · scope 'rest' = Fx นี้และ Fx ที่ยังนัดอยู่หลังจากนี้ของคอร์ส
 * date = วันนัดใหม่ (นัดที่ยังนัดอยู่ หรือเลื่อนนัดไม่มีกำหนด → นัดแล้ว วันนั้น) · ไม่ต้องใส่ PIN (ยกเลิกใช้ bqCancel = ใส่ PIN) · เก็บประวัติ · คืนนัดที่เปลี่ยน
 */
function bqMove(id, date, scope, token) {
  const u = requireEdit_(token, EDIT_VIEWS.bq);
  date = bqCut_(date, 10);
  if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('วันที่นัดไม่ถูกต้อง');
  const out = withLock_(() => {
    const ss = ss_(), t0 = openRow_(ss, 'bq', null, String(id || '')), tg = t0.cur;
    if (!t0.row || !tg) throw new Error('ไม่พบนัดนี้ (อาจถูกเปลี่ยนไปแล้ว) โหลดหน้าใหม่แล้วลองอีกครั้ง');
    if ([BQ_BOOKED, BQ_PP].indexOf(tg.status) < 0) throw new Error('เลื่อนได้เฉพาะนัดที่ยังนัดอยู่ หรือเลื่อนนัดไม่มีกำหนด (นัดนี้: ' + tg.status + ')');
    const pick = [{ row: t0.row, vals: t0.vals, cur: tg }];
    if (!date && scope === 'rest' && tg.course) {   // Fx ที่ยังนัดอยู่หลังจากนี้ของคอร์สเดียวกัน
      const want = readCols_(ss, 'bq', null, ['course', 'status', 'fx']).filter(r => r.course === tg.course && r.status === BQ_BOOKED && r.id !== tg.id && Number(r.fx) > Number(tg.fx)).map(r => r.id);
      if (want.length) {
        const R = openRows_(ss, 'bq', null, v => want.indexOf(v) >= 0);
        want.filter(k => R.at[k]).forEach(k => pick.push({ row: R.at[k].row, vals: R.at[k].vals, cur: R.cv.conv(R.at[k].vals) }));
      }
    }
    const now = new Date().toISOString(), by = bqWho_(u), recs = [];
    pick.forEach(t => {
      const x = t.cur, set = date ? { date: date, status: BQ_BOOKED } : { status: BQ_PP };
      const diff = Object.keys(set).filter(k => String(x[k] || '') !== set[k]);
      if (!diff.length) { recs.push(x); return; }
      const o = { updated: now, editedBy: by, hist: bqHist_(x.hist, u, diff.map(k => ({ f: k, from: String(x[k] || ''), to: set[k] }))) };
      diff.forEach(k => { o[k] = set[k]; });
      writeFields_(t0.sh, t.row, t0.header, TABLES.bq.fields.filter(f => f[0] in o), o, t.vals);
      recs.push(Object.assign({}, x, o));
    });
    if (date && tg.course) bqRenum_(ss, tg.course, u, now).forEach(r => { const i = recs.map(x => x.id).indexOf(r.id); if (i >= 0) recs[i] = r; else recs.push(r); });   // API 207
    return recs;
  });
  bqStats_();
  return out;
}
/**
 * API 207 (14 ธ.ค.): เลข Fx ของคอร์สเรียงตามวันนัด · นัดที่นับ (นัดแล้ว · มาตามนัด) สลับเลข Fx ชุดเดิมของนัดเหล่านั้นตามวันที่ (วันเดียวกัน = ตามลำดับที่ลงนัด)
 * ยกเลิก / ไม่มา / เลื่อนนัดไม่มีกำหนด คงเลขเดิม · เลข Fx หรือวันที่ไม่เป็นตัวเลข = ไม่แตะ · เก็บประวัติ · คืนนัดที่เปลี่ยนเลข (เรียกภายใต้ล็อก)
 * เช่น เลื่อน Fx 1 ไปหลัง Fx 3: เดิม 2/3 (15) · 3/3 (17) · 1/3 (22) → 1/3 (15) · 2/3 (17) · 3/3 (22)
 */
function bqRenum_(ss, course, u, now) {
  if (!course) return [];
  const want = readCols_(ss, 'bq', null, ['course']).filter(r => r.course === course).map(r => r.id);
  if (want.length < 2) return [];
  const R = openRows_(ss, 'bq', null, v => want.indexOf(v) >= 0);
  const rows = want.filter(k => R.at[k]).map(k => ({ k: k, cur: R.cv.conv(R.at[k].vals) })).filter(t => [BQ_BOOKED, BRACHY_ST_DONE].indexOf(t.cur.status) >= 0);
  if (rows.length < 2 || rows.some(t => !/^\d{1,2}$/.test(String(t.cur.fx || '')) || !/^\d{4}-\d{2}-\d{2}$/.test(String(t.cur.date || '')))) return [];
  const nums = rows.map(t => Number(t.cur.fx)).sort((a, b) => a - b);
  rows.sort((a, b) => String(a.cur.date).localeCompare(String(b.cur.date)) || String(a.cur.created || '').localeCompare(String(b.cur.created || '')) || Number(a.cur.fx) - Number(b.cur.fx));
  const out = [];
  rows.forEach((t, i) => {
    const x = t.cur, to = String(nums[i]);
    if (String(x.fx) === to) return;
    const o = { fx: to, updated: now, editedBy: bqWho_(u), hist: bqHist_(x.hist, u, [{ f: 'fx', from: String(x.fx), to: to }]) };
    writeFields_(R.sh, R.at[t.k].row, R.header, TABLES.bq.fields.filter(f => f[0] in o), o, R.at[t.k].vals);
    out.push(Object.assign({}, x, o));
  });
  return out;
}
// API 207: เรียงเลข Fx ของคอร์สที่เลื่อนนัดไว้ก่อนรุ่นนี้ (หน้าของผู้ป่วยในแถบนัดคิวใส่แร่) · เลขชุดเดิมสลับตามวันที่ = ไม่ต้องใส่ PIN · คืนนัดที่เปลี่ยน
function bqRenum(course, token) {
  const u = requireEdit_(token, EDIT_VIEWS.bq);
  course = bqCut_(course, 40);
  if (!course) throw new Error('ไม่พบคอร์สนี้');
  const out = withLock_(() => bqRenum_(ss_(), course, u, new Date().toISOString()));
  bqStats_();
  return out;
}
// ประวัติการแก้ไข (JSON) [{ at, by, ch: [{ f, from, to }] }] · เก็บ 40 ครั้งล่าสุด
function bqHist_(old, u, ch) {
  let list = [];
  try { list = JSON.parse(old || '[]'); } catch (e) { list = []; }
  if (!Array.isArray(list)) list = [];
  list.push({ at: Utilities.formatDate(new Date(), tz_(ss_()), 'yyyy-MM-dd HH:mm'), by: bqWho_(u), ch: ch });
  return JSON.stringify(list.slice(-40));
}
// ยกเลิกนัด: scope 'course' = ทุก Fx ที่ยังนัดอยู่ (และเลื่อนนัดไม่มีกำหนด) ของคอร์สนี้ · อื่น ๆ = เฉพาะ Fx นี้ · คืน { changed, ids }
function bqCancel(id, scope, pin, token) {
  const u = requireEdit_(token, EDIT_VIEWS.bq.concat(['consult'])), full = u.via === 'google' || userAccess_(readConfig_(ss_()) || {}, 'bq', u) === 'edit';   // API 144
  pinChange_(u, pin, true);
  const res = withLock_(() => {
    const ss = ss_(), t0 = openRow_(ss, 'bq', null, id), tg = t0.cur;
    if (!tg) throw new Error('ไม่พบนัดนี้ (อาจถูกเปลี่ยนไปแล้ว) โหลดหน้าใหม่แล้วลองอีกครั้ง');
    if (!full && String(tg.src || '') !== BQ_ONTX) throw new Error('ยกเลิกได้เฉพาะนัดใส่แร่ที่ลงจากแถบห้องตรวจ · นัดอื่นยกเลิกที่แถบนัดคิวใส่แร่');
    let pick;   // [{ row, vals, cur }] · ทั้งคอร์ส: หา id จากคอลัมน์ คอร์ส + สถานะ แล้วอ่านเฉพาะแถวนั้น (เดิมอ่านทั้งตารางนัด)
    if (scope === 'course') {
      const want = !tg.course ? [] : readCols_(ss, 'bq', null, ['course', 'status']).filter(r => r.course === tg.course && (r.status === BQ_BOOKED || r.status === BQ_PP)).map(r => r.id);
      const R = want.length ? openRows_(ss, 'bq', null, v => want.indexOf(v) >= 0) : { at: {} };
      pick = want.filter(k => R.at[k]).map(k => ({ row: R.at[k].row, vals: R.at[k].vals, cur: R.cv.conv(R.at[k].vals) }));
    } else pick = tg.status !== BRACHY_ST_CANCEL ? [{ row: t0.row, vals: t0.vals, cur: tg }] : [];
    const now = new Date().toISOString(), ids = [];
    pick.forEach(t => {
      const x = t.cur;
      const out = { status: BRACHY_ST_CANCEL, updated: now, editedBy: bqWho_(u), hist: bqHist_(x.hist, u, [{ f: 'status', from: x.status, to: BRACHY_ST_CANCEL }]) };
      writeFields_(t0.sh, t.row, t0.header, TABLES.bq.fields.filter(f => f[0] in out), out, t.vals);
      ids.push(x.id);
    });
    return { changed: ids.length, ids: ids };
  });
  bqStats_();
  return res;
}
// API 223 (UX1): Undo ยกเลิกนัดใส่แร่ · สิทธิ์เดียวกับ bqCancel + ใส่ PIN · scope 'course' = Fx ของคอร์สที่ยกเลิกพร้อมกับนัดนี้ (ประวัติการแก้ไขรายการ ยกเลิก ล่าสุด เวลา + ผู้ยกเลิก ตรงกัน) · อื่น ๆ = เฉพาะ Fx นี้
// สถานะกลับเป็นค่าก่อนยกเลิก (นัดแล้ว / เลื่อนนัดไม่มีกำหนด · ไม่รู้ = นัดแล้ว) · เก็บประวัติ · เรียงเลข Fx ของคอร์สตามวันนัด · คืน { changed, ids, recs }
function bqUncancel(id, scope, pin, token) {
  const u = requireEdit_(token, EDIT_VIEWS.bq.concat(['consult'])), full = u.via === 'google' || userAccess_(readConfig_(ss_()) || {}, 'bq', u) === 'edit';
  pinChange_(u, pin, true);
  const lastCx = x => {   // { key, from } ของการยกเลิกครั้งล่าสุดของนัดนี้
    let h = [];
    try { h = JSON.parse(String(x.hist || '') || '[]'); } catch (e) { h = []; }
    if (!Array.isArray(h)) h = [];
    for (let i = h.length - 1; i >= 0; i--) {
      const c = (Array.isArray(h[i].ch) ? h[i].ch : []).filter(c => c && c.f === 'status' && c.to === BRACHY_ST_CANCEL)[0];
      if (c) return { key: String(h[i].at || '') + '|' + String(h[i].by || ''), from: String(c.from || '') };
    }
    return { key: '', from: '' };
  };
  const res = withLock_(() => {
    const ss = ss_(), t0 = openRow_(ss, 'bq', null, id), tg = t0.cur;
    if (!tg) throw new Error('ไม่พบนัดนี้ (อาจถูกเปลี่ยนไปแล้ว) โหลดหน้าใหม่แล้วลองอีกครั้ง');
    if (!full && String(tg.src || '') !== BQ_ONTX) throw new Error('Undo ได้เฉพาะนัดใส่แร่ที่ลงจากแถบห้องตรวจ · นัดอื่น Undo ที่แถบนัดคิวใส่แร่');
    if (tg.status !== BRACHY_ST_CANCEL) throw new Error('นัดนี้ไม่ได้ยกเลิกอยู่ (อาจมีคน Undo ไปแล้ว) โหลดหน้าใหม่แล้วลองอีกครั้ง');
    let pick;
    if (scope === 'course' && tg.course) {
      const key = lastCx(tg).key;
      const want = readCols_(ss, 'bq', null, ['course', 'status']).filter(r => r.course === tg.course && r.status === BRACHY_ST_CANCEL).map(r => r.id);
      const R = openRows_(ss, 'bq', null, v => want.indexOf(v) >= 0);
      pick = want.filter(k => R.at[k]).map(k => ({ row: R.at[k].row, vals: R.at[k].vals, cur: R.cv.conv(R.at[k].vals) })).filter(t => t.cur.id === tg.id || lastCx(t.cur).key === key);
    } else pick = [{ row: t0.row, vals: t0.vals, cur: tg }];
    const now = new Date().toISOString(), ids = [], recs = [];
    pick.forEach(t => {
      const x = t.cur, f = lastCx(x).from, to = f === BQ_PP ? BQ_PP : BQ_BOOKED;
      const out = { status: to, updated: now, editedBy: bqWho_(u), hist: bqHist_(x.hist, u, [{ f: 'status', from: BRACHY_ST_CANCEL, to: to }]) };
      writeFields_(t0.sh, t.row, t0.header, TABLES.bq.fields.filter(f => f[0] in out), out, t.vals);
      ids.push(x.id);
      recs.push(Object.assign({}, x, out));
    });
    const more = bqRenum_(ss, tg.course, u, now), at = {};
    recs.concat(more).forEach(r => { at[r.id] = r; });
    return { changed: ids.length, ids: ids, recs: Object.keys(at).map(k => at[k]) };
  });
  bqStats_();
  return res;
}
// นัดที่ส่งให้หน้าเว็บ: ตั้งแต่ 13 เดือนก่อน (รวมนัดล่วงหน้าทั้งหมด)
function recentBq_(ss, cfg, cases, noRoom) {
  const from = Utilities.formatDate(new Date(Date.now() - 400 * 864e5), tz_(ss), 'yyyy-MM-dd');
  const rows = readTable_(ss, 'bq').filter(x => String(x.date) >= from);
  if (noRoom) return rows;   // หน้าเว็บคำนวณห้องฉายจาก Cases เอง
  // API 53: ห้องฉายรังสีภายนอกของผู้ป่วย (rtRoom) = เคส HN เดียวกันที่ Start RT ล่าสุดไม่เกินวันนัด (ไม่มี = เคสแรก) · ตำแหน่งที่ไม่ได้รับข้อมูลเคสก็เห็นห้อง
  const byHn = {};
  (cases || readTable_(ss, 'cases', cfg)).forEach(c => { const k = hnKey_(c.hn); if (k && c.room) (byHn[k] = byHn[k] || []).push(c); });
  rows.forEach(r => {
    const cs = (byHn[hnKey_(r.hn)] || []).slice().sort((a, b) => String(a.sim).localeCompare(String(b.sim)));
    const before = cs.filter(c => /^\d{4}-\d{2}-\d{2}$/.test(String(c.sim)) && String(c.sim) <= String(r.date));
    const c = before.length ? before[before.length - 1] : cs[0];
    r.rtRoom = c ? String(c.room) : '';
  });
  return rows;
}
// สถิติ Brachytherapy จากแถบนี้ (ตั้งค่า → Brachytherapy: ที่มา = แถบนัดคิวใส่แร่): อัปเดตกิจกรรม MP / RC ทันทีหลังแก้นัด
function bqStats_() {
  try {
    const ss = ss_(), cfg = readConfig_(ss) || {}, s = cfg.brachySync || {};
    if (s.on && s.src === 'internal') extSync_(ss, cfg, 'brachy', 'แถบนัดคิวใส่แร่');
  } catch (e) { /* ดึงรอบถัดไปแทน */ }
}
// นัดในแถบนี้ในรูปเดียวกับที่อ่านจากชีตของระบบนัดเดิม (brachyRead_) · รหัสนัดเดิมที่นำเข้าคงไว้ = กิจกรรมเดิมไม่ซ้ำ
function bqRows_(ss) {
  const rows = readTable_(ss, 'bq').map(x => ({ key: x.id, id: x.id, date: x.date, hn: x.hn, name: x.name, technique: x.tech, mp: x.mp, rc: x.rc, status: x.status, fx: x.fx, totalFx: x.total }));
  return { tab: { name: TABLES.bq.sheet, headers: [], rows: rows.length }, map: {}, tabs: [], rows: rows, missing: [] };
}

/**
 * แอดมิน: นำเข้านัดจากระบบนัดคิวใส่แร่เดิม (ชีตเดียวกับ ตั้งค่า → Brachytherapy จากระบบนัด) · นำเข้าซ้ำ = เพิ่มเฉพาะนัดที่ยังไม่มี
 * bqImportCheck = ตรวจอย่างเดียว (ไม่เขียน) · bqImport = นำเข้า · ทั้งสองคืนสรุปเดียวกัน:
 * { tab, title, rows, add (ยังไม่มี), have (มีแล้ว), first, last, statuses, techs, courses, map (คอลัมน์ที่ใช้), doctors / staff: { ชื่อที่ไม่รู้จัก: จำนวน } } · bqImport เพิ่ม added, skipped
 * รหัสนัดเดิม (เลขนัด) ใช้เป็น id (ไม่มีคอลัมน์รหัส = HN|วันที่|Fx) · แพทย์ / MP / RC จับคู่กับรายชื่อในตั้งค่า (ไม่ตรง = เก็บข้อความเดิม)
 */
// คอลัมน์ของระบบเดิม: แบบเดียวกับที่ดึงสถิติ (BRACHY_KEYS ประกาศทีหลังในไฟล์ → สร้างตอนเรียก) + แพทย์ หมายเหตุ คอร์ส ผู้ลงนัด ผู้แก้ล่าสุด ประวัติ
const bqImportKeys_ = () => Object.assign({}, BRACHY_KEYS, {
  doctor: ['doctor', 'แพทย์', 'doc', 'physician', 'แพทย์ผู้สั่ง', 'แพทย์เจ้าของไข้'], note: ['note', 'หมายเหตุ', 'remark', 'notes'],
  course: ['courseid', 'course', 'คอร์ส', 'รหัสคอร์ส'], created: ['createdat', 'created', 'ลงนัดเมื่อ', 'วันที่ลงนัด', 'วันที่บันทึก', 'timestamp'],
  createdBy: ['createdby', 'ลงนัดโดย', 'ผู้ลงนัด', 'ผู้บันทึก'], editedBy: ['editedby', 'updatedby', 'แก้ไขล่าสุดโดย', 'แก้ไขโดย'],
  updated: ['updatedat', 'updated', 'แก้ไขล่าสุดเมื่อ', 'แก้ไขเมื่อ'], history: ['history', 'ประวัติ', 'ประวัติการแก้ไข'],
});
const BQ_HIST_F = { doctor: 'doc', technique: 'tech' };
// อ่านนัดทั้งหมดจากชีตของระบบเดิมเป็นแถวของแถบนี้
function bqImportRead_(cfg) {
  const s = cfg.brachySync || {};
  if (!String(s.url || '').trim()) throw new Error('ใส่ลิงก์ชีตของระบบนัดคิวใส่แร่เดิมที่ ตั้งค่า → Brachytherapy จากระบบนัด ก่อน');
  const book = brachyBook_(s), tabs = brachyTabs_(book), tab = brachyPick_(tabs, s);
  if (!tab) throw new Error('ไม่พบแท็บในชีตของระบบนัด');
  const map = Object.assign(brachyGuess_(tab.headers, bqImportKeys_()), s.map && typeof s.map === 'object' ? s.map : {});
  if (!map.date || !map.hn) throw new Error('ไม่พบคอลัมน์วันที่หรือ HN ในแท็บ ' + tab.name + ' · ตั้งค่า → Brachytherapy จากระบบนัด → ตรวจชีต แล้วเลือกคอลัมน์');
  const sh = sheet_(book, tab.name), tz = tz_(book), last = sh.getLastRow();
  const values = last > 1 ? sh.getRange(1, 1, last, sh.getLastColumn()).getValues() : [];
  const header = (values.shift() || []).map(v => String(v).trim()), at = k => (map[k] ? header.indexOf(map[k]) : -1);
  const docKey = v => String(v || '').replace(/^(นพ\.|พญ\.|นาย|นางสาว|นาง|ดร\.)/, '').replace(/\s+/g, '').toLowerCase();
  const docs = (Array.isArray(cfg.doctors) ? cfg.doctors : []).filter(x => x && x.code);
  const docOf = v => { const t = String(v || '').trim(), hit = t && docs.filter(x => String(x.code).toUpperCase() === t.toUpperCase() || (x.name && docKey(x.name) === docKey(t)))[0]; return hit ? String(hit.code).toUpperCase() : t; };
  const staffOf = brachyStaff_(cfg), unknownDoc = {}, unknownStaff = {};
  const stOf = v => (/เลื่อนนัดไม่มีกำหนด/.test(v) ? BQ_PP : /ยกเลิก|cancel/i.test(v) ? BRACHY_ST_CANCEL : /ไม่มา|no.?show/i.test(v) ? BQ_NOSHOW : /มาตามนัด|มาแล้ว|done|complete/i.test(v) ? BRACHY_ST_DONE : BQ_BOOKED);
  const now = new Date().toISOString();
  const rows = values.map(r => {
    const g = k => { const i = at(k); return i < 0 ? '' : cellText_(r[i], tz); };
    // วันเวลาที่บันทึก / แก้ล่าสุด: เซลล์วันที่เก็บเวลาไว้ด้วย
    const gt = k => { const i = at(k), v = i < 0 ? '' : r[i]; return Object.prototype.toString.call(v) === '[object Date]' && !isNaN(v) ? Utilities.formatDate(v, tz, 'yyyy-MM-dd HH:mm:ss') : g(k); };
    const o = { date: brachyDate_(g('date')), hn: String(g('hn')).replace(/\.0$/, '').trim(), fx: g('fx'), total: g('totalFx') };
    if (!/^\d{4}-\d{2}-\d{2}$/.test(o.date) || !o.hn) return null;
    const doc = docOf(g('doctor')), mp = g('mp'), rc = g('rc');
    if (g('doctor') && doc === String(g('doctor')).trim() && !docs.some(x => String(x.code).toUpperCase() === doc.toUpperCase())) unknownDoc[doc] = (unknownDoc[doc] || 0) + 1;
    [mp, rc].forEach(v => { if (v && !staffOf(v)) unknownStaff[v] = (unknownStaff[v] || 0) + 1; });
    let hist = [];
    try { hist = JSON.parse(g('history') || '[]'); } catch (e) { hist = []; }
    hist = (Array.isArray(hist) ? hist : []).map(h => ({ at: String(h.at || ''), by: String(h.name || h.by || ''),
      ch: (Array.isArray(h.changes) ? h.changes : Array.isArray(h.ch) ? h.ch : []).map(c => ({ f: BQ_HIST_F[c.f] || c.f, from: String(c.from == null ? '' : c.from), to: String(c.to == null ? '' : c.to) })) }));
    return Object.assign(o, { id: g('id') || o.hn + '|' + o.date + '|' + o.fx, course: g('course'), name: g('name'), doc: doc, tech: g('technique'), note: g('note'),
      status: stOf(g('status')), mp: staffOf(mp) || mp, rc: staffOf(rc) || rc, hist: hist.length ? JSON.stringify(hist.slice(-40)) : '', by: g('createdBy'), created: gt('created') || now,
      editedBy: g('editedBy'), updated: gt('updated') });
  }).filter(Boolean);
  // ไม่มีคอลัมน์คอร์ส: Fx 1 (หรือ Fx ไม่เพิ่มจากครั้งก่อน) ของ HN เดียวกัน = เริ่มคอร์สใหม่
  const lastOf = {};
  rows.slice().sort((a, b) => a.hn.localeCompare(b.hn) || a.date.localeCompare(b.date) || (+a.fx || 0) - (+b.fx || 0)).forEach(o => {
    if (o.course) return;
    const p = lastOf[o.hn];
    if (!p || +o.fx <= 1 || (+o.fx || 0) <= (+p.fx || 0)) lastOf[o.hn] = { fx: o.fx, course: 'IMP-' + o.hn + '-' + o.date };
    else lastOf[o.hn].fx = o.fx;
    o.course = lastOf[o.hn].course;
  });
  rows.forEach(o => { o.src = 'bq:' + o.id; });
  return { book: book, tab: tab, rows: rows, map: map, doctors: unknownDoc, staff: unknownStaff };
}
// สรุปสำหรับหน้าตั้งค่า · have = รหัสนัดที่อยู่ในแถบนี้แล้ว
function bqImportSum_(im, have) {
  const dates = im.rows.map(o => o.date).sort(), count = f => { const m = {}; im.rows.forEach(o => { const k = f(o) || '—'; m[k] = (m[k] || 0) + 1; }); return m; };
  const add = im.rows.filter(o => !have[o.id]).length;
  return { tab: im.tab.name, title: im.book.getName(), rows: im.rows.length, add: add, have: im.rows.length - add, first: dates[0] || '', last: dates[dates.length - 1] || '',
    statuses: count(o => o.status), techs: count(o => o.tech), courses: Object.keys(count(o => o.course)).length, map: im.map, doctors: im.doctors, staff: im.staff };
}
const bqHave_ = ss => { const have = {}; readTable_(ss, 'bq').forEach(x => { have[x.id] = true; }); return have; };
function bqImportCheck(token) {
  const u = who_(token);
  if (!u.isAdmin) throw new Error('นำเข้านัดได้เฉพาะแอดมิน');
  const ss = ss_();
  return bqImportSum_(bqImportRead_(readConfig_(ss) || {}), bqHave_(ss));
}
function bqImport(token) {
  const u = who_(token);
  if (!u.isAdmin) throw new Error('นำเข้านัดได้เฉพาะแอดมิน');
  const ss = ss_(), im = bqImportRead_(readConfig_(ss) || {});
  const res = withLock_(() => {
    const sh = tableSheet_(ss, 'bq'), have = bqHave_(ss), sum = bqImportSum_(im, have);
    const add = im.rows.filter(o => !have[o.id] && (have[o.id] = true));   // รหัสซ้ำในชีตเดิม: เพิ่มแถวแรก
    bqAppend_(sh, headerOf_(sh), add);
    return Object.assign(sum, { added: add.length, skipped: im.rows.length - add.length });
  });
  bqStats_();
  return res;
}

/**
 * Vac-Lok (แถบ RTT/RA Jobs → Vac-Lok · ฟอร์ม CT-SIM) API 48: การใช้ Vac-Lok หนึ่งแถวต่อครั้ง
 * vacSave = เพิ่ม/แก้ (บันทึกใหม่ไม่ต้องใส่ PIN · แก้ต้องใส่) · vacRemove = ลบ (ใส่ PIN) · บันทึกได้เมื่อบันทึกในแถบ RTT/RA Jobs หรือ CT-SIM ได้
 * vacImportCheck / vacImport (แอดมิน) = อ่านชีต Vac-Lok เดิมจากลิงก์ที่ ตั้งค่า → RTT/RA Jobs → Vac-Lok
 */
const VAC_FIELDS = ['no', 'hn', 'name', 'room', 'ct', 'off', 'hold', 'note', 'ctId'];
const vacNow_ = () => new Date().toISOString();
function vacSave(rec, pin, token) {
  const u = requireEdit_(token, EDIT_VIEWS.vac);
  rec = rec && typeof rec === 'object' ? rec : {};
  const cut = (v, n) => String(v == null ? '' : v).trim().slice(0, n);
  if (!cut(rec.no, 20)) throw new Error('เลือกเลข Vac-Lok');
  if (!cut(rec.hn, 40)) throw new Error('กรอก HN');
  ['ct', 'off', 'hold'].forEach(k => { const v = cut(rec[k], 10); if (v && !/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new Error('วันที่ไม่ถูกต้อง'); });
  return withLock_(() => {
    const ss = ss_(), id = cut(rec.id, 80), x = openRow_(ss, 'vac', null, id), row = x.row;
    pinChange_(u, pin, !!row);
    const set = {};
    VAC_FIELDS.forEach(k => { set[k] = cut(rec[k], k === 'note' ? 1000 : k === 'name' ? 200 : 80); });
    if (row) ptLock_(u, x.cur, set);   // API 213 (HA1)
    if (row) set.updated = vacNow_();
    else Object.assign(set, { id: id || Utilities.getUuid(), src: 'manual', by: String(u.name || u.username || u.me || ''), created: vacNow_(), updated: '' });
    return saveRow_(x, TABLES.vac.fields, set);
  });
}
function vacRemove(id, pin, token) {
  const u = requireEdit_(token, EDIT_VIEWS.vac);
  pinChange_(u, pin, true);
  return withLock_(() => {
    const sh = tableSheet_(ss_(), 'vac'), row = findRow_(sh, headerOf_(sh).indexOf('id') + 1, id);
    if (row) delRow_(sh, row);
    return !!row;
  });
}
// ฟอร์ม CT-SIM เลือก Vac-Lok (เรียกใน lock ของ ctSave): แถวที่ผูกกับรายการนี้ หรือแถวที่นำเข้า (เลขและ HN เดียวกัน ยังไม่ผูก) · ไม่มี = เพิ่มใหม่
function vacLink_(ss, ct, no, u) {
  const sh = tableSheet_(ss, 'vac'), header = headerOf_(sh), rows = readTable_(ss, 'vac'), idCol = header.indexOf('id') + 1;
  const cur = rows.filter(x => x.ctId === ct.id)[0];
  if (!no) { if (cur) { const r = findRow_(sh, idCol, cur.id); if (r) delRow_(sh, r); } return; }
  const imp = cur ? null : rows.filter(x => !x.ctId && String(x.no) === no && hnKey_(x.hn) === hnKey_(ct.hn) && (!x.ct || x.ct === ct.date))[0];
  const target = cur || imp;
  const set = { no: no, hn: ct.hn, name: ct.name || (target ? target.name : ''), ct: ct.date, ctId: ct.id };
  if (ct.room) set.room = ct.room;
  if (target) { set.updated = vacNow_(); writeFields_(sh, findRow_(sh, idCol, target.id), header, TABLES.vac.fields.filter(f => f[0] in set), set); return; }
  Object.assign(set, { id: Utilities.getUuid(), room: ct.room || '', src: 'ctsim', by: String(u.name || u.username || u.me || ''), created: vacNow_(), updated: '' });
  writeFields_(sh, sh.getLastRow() + 1, header, TABLES.vac.fields.filter(f => f[0] in set), set);
}
// ลบรายการ CT-SIM: การใช้ Vac-Lok ที่เพิ่มจากฟอร์มนั้นลบด้วย · ที่นำเข้าหรือบันทึกเองเหลือไว้ (เอาการผูกออก)
function vacUnlink_(ss, ctId) {
  const sh = sheet_(ss, TABLES.vac.sheet);
  if (!sh) return;
  markDirty_('vac');
  const header = headerOf_(sh), idCol = header.indexOf('id') + 1;
  readTable_(ss, 'vac').filter(x => x.ctId === ctId).forEach(x => {
    const r = findRow_(sh, idCol, x.id);
    if (!r) return;
    if (x.src === 'ctsim') delRow_(sh, r);
    else writeFields_(sh, r, header, TABLES.vac.fields.filter(f => f[0] === 'ctId'), { ctId: '' });
  });
}
// วันที่ในชีตเดิม: เซลล์วันที่ · 2026-07-24 · 24/7/2026 (พ.ศ. ได้) · 24 Jul 2026
function vacDate_(v, tz) {
  if (Object.prototype.toString.call(v) === '[object Date]') return isNaN(v) ? '' : Utilities.formatDate(v, tz, 'yyyy-MM-dd');
  const t = String(v == null ? '' : v).trim();
  if (!t) return '';
  const b = brachyDate_(t);
  if (/^\d{4}-\d{2}-\d{2}$/.test(b)) return b;
  const m = /^(\d{1,2})[\s-]+([A-Za-z]{3})[A-Za-z]*\.?[\s-]+(\d{2,4})$/.exec(t);
  const mi = m ? 'janfebmaraprmayjunjulaugsepoctnovdec'.indexOf(m[2].toLowerCase()) : -1;
  if (mi < 0 || mi % 3) return '';
  let y = +m[3];
  if (y < 100) y += 2000;
  if (y > 2400) y -= 543;
  return y + '-' + ('0' + (mi / 3 + 1)).slice(-2) + '-' + ('0' + m[1]).slice(-2);
}
// อ่านแท็บหนึ่งของชีต Vac-Lok เดิม: หัวตาราง "Vac-Lok No." + "HN" แถวถัดไปเป็นหัวย่อย (วันทำ CT / Off / Hold RT)
// แบบมีคอลัมน์ห้องฉาย (Linac 1/2/3 · ห้องตามลำดับใน ตั้งค่า) หรือแบบแยกคอลัมน์ตาม Linac · คืน null ถ้าไม่ใช่ตาราง Vac-Lok
function vacParse_(sh, tz, rooms) {
  const last = sh.getLastRow(), cols = sh.getLastColumn();
  if (last < 3 || cols < 3) return null;
  const v = sh.getRange(1, 1, last, cols).getValues(), txt = r => (r || []).map(x => String(x == null ? '' : x).trim());
  let h = -1;
  for (let i = 0; i < Math.min(v.length, 10) && h < 0; i++) { const r = txt(v[i]); if (r.some(x => /vac/i.test(x)) && r.some(x => /^HN$/i.test(x))) h = i; }
  if (h < 0) return null;
  const top = txt(v[h]), sub = txt(v[h + 1]), find = re => top.findIndex(x => re.test(x));
  const noC = find(/vac/i), hnC = find(/^HN$/i), stC = find(/สถานะ/), roomC = find(/ห้องฉาย/);
  const subAt = (re, a, b) => { for (let i = a; i < b; i++) if (re.test(sub[i] || '')) return i; return -1; };
  const sets = [];
  if (roomC >= 0) sets.push({ room: '', ct: subAt(/CT/i, 0, cols), off: subAt(/^off$/i, 0, cols), hold: subAt(/hold/i, 0, cols) });
  else {
    for (let i = 0; i < cols; i++) {
      const m = /linac\s*(\d+)/i.exec(top[i]);
      if (!m) continue;
      let j = i + 1;
      while (j < cols && !top[j]) j++;
      sets.push({ room: 'Linac ' + m[1], ct: subAt(/CT/i, i, j), off: subAt(/^off$/i, i, j), hold: subAt(/hold/i, i, j) });
      i = j - 1;
    }
  }
  const roomName = r => { const m = /linac\s*(\d+)/i.exec(r); return m && rooms[+m[1] - 1] ? rooms[+m[1] - 1] : r; };
  const rows = [], bags = [];
  for (let i = h + 2; i < v.length; i++) {
    const r = v[i], nm = /^(\d+)\s*(?:\((.*)\))?$/.exec(String(r[noC] == null ? '' : r[noC]).trim());
    if (!nm) continue;   // แถวว่างหรือหมายเหตุท้ายตาราง
    const no = nm[1], type = String(nm[2] || '').trim();
    bags.push({ no: no, type: type });
    const hn = String(r[hnC] == null ? '' : r[hnC]).replace(/\.0$/, '').trim();
    if (!hn) continue;
    const at = (x, k) => (x && x[k] >= 0 ? vacDate_(r[x[k]], tz) : '');
    const set = roomC >= 0 ? sets[0] : sets.filter(x => at(x, 'ct') || at(x, 'off'))[0] || null;
    const room = roomC >= 0 ? String(r[roomC] == null ? '' : r[roomC]).trim() : set ? set.room : '';
    rows.push({ no: no, type: type, hn: hn, room: roomName(room), ct: at(set, 'ct'), off: at(set, 'off'), hold: at(set, 'hold'), status: stC >= 0 ? String(r[stC] == null ? '' : r[stC]).trim() : '' });
  }
  return { rows: rows, bags: bags, layout: roomC >= 0 ? 'room' : 'linac' };
}
// ชีตเดิม: แท็บตาม gid ในลิงก์ · ไม่มี gid = แท็บแรกที่มีคอลัมน์ห้องฉาย (ไม่มี = แท็บแรกที่เป็นตาราง Vac-Lok)
function vacImportRead_(cfg) {
  const s = cfg.vac || {}, url = String(s.url || '').trim();
  if (!url) throw new Error('ใส่ลิงก์ชีต Vac-Lok ที่ ตั้งค่า → RTT/RA Jobs → Vac-Lok แล้วบันทึกก่อน');
  const book = extBook_(s, 'Vac-Lok'), tz = tz_(book), rooms = Array.isArray(cfg.rooms) ? cfg.rooms : [];
  const gid = /[#&?]gid=(\d+)/.exec(url), idOf = sh => (typeof sh.getSheetId === 'function' ? String(sh.getSheetId()) : '');
  const parsed = book.getSheets().map(sh => ({ sh: sh, p: vacParse_(sh, tz, rooms) })).filter(x => x.p);
  const pick = (gid && parsed.filter(x => idOf(x.sh) === gid[1])[0]) || parsed.filter(x => x.p.layout === 'room')[0] || parsed[0];
  if (!pick) throw new Error('ไม่พบตาราง Vac-Lok (หัวตาราง Vac-Lok No. และ HN) ในชีต ' + book.getName());
  return Object.assign(pick.p, { book: book, tab: pick.sh.getName() });
}
// จับคู่กับข้อมูลเดิม: แถวที่นำเข้าแล้ว (ที่มาเดียวกัน หรือเลขและ HN เดียวกัน) · รายการ CT-SIM ของ HN นี้วันเดียวกัน (±7 วัน) · ชื่อจาก CT-SIM / ลงทะเบียน / เคส
function vacPlan_(ss, cfg, im) {
  const have = readTable_(ss, 'vac'), cts = readTable_(ss, 'ctsim'), reg = regRows_(ss), cases = readTable_(ss, 'cases', cfg);
  const nameOf = k => { const c = cts.filter(x => hnKey_(x.hn) === k && x.name)[0], g = reg.filter(x => hnKey_(x.hn) === k)[0], cs = cases.filter(x => hnKey_(x.hn) === k && x.name)[0];
    return c ? c.name : g ? regName_(g) : cs ? cs.name : ''; };
  const day = d => Date.parse(d + 'T00:00:00Z');
  return im.rows.map(o => {
    const k = hnKey_(o.hn), src = 'vac:' + o.no + '|' + k + '|' + o.ct;
    const old = have.filter(x => x.src === src)[0] || have.filter(x => String(x.no) === o.no && hnKey_(x.hn) === k && (!x.ct || !o.ct || x.ct === o.ct))[0] || null;
    const mine = cts.filter(x => hnKey_(x.hn) === k);
    const ct = mine.filter(x => o.ct && x.date === o.ct)[0] || (o.ct ? mine.filter(x => Math.abs(day(x.date) - day(o.ct)) <= 7 * 864e5).sort((a, b) => Math.abs(day(a.date) - day(o.ct)) - Math.abs(day(b.date) - day(o.ct)))[0] : null) || null;
    const name = nameOf(k);
    return { o: o, src: src, old: old, ctId: ct ? ct.id : '', name: name, known: !!ct || !!name || cases.some(x => hnKey_(x.hn) === k) };
  });
}
function vacImportSum_(im, plan) {
  const dates = plan.map(x => x.o.ct).filter(Boolean).sort();
  return { tab: im.tab, title: im.book.getName(), layout: im.layout, bags: im.bags.length, rows: plan.length, add: plan.filter(x => !x.old).length, update: plan.filter(x => x.old).length,
    linked: plan.filter(x => x.ctId).length, known: plan.filter(x => x.known).length, busy: plan.filter(x => /ไม่ว่าง/.test(x.o.status)).length, first: dates[0] || '', last: dates[dates.length - 1] || '' };
}
function vacImportCheck(token) {
  const u = who_(token);
  if (!u.isAdmin) throw new Error('นำเข้า Vac-Lok ได้เฉพาะแอดมิน');
  const ss = ss_(), cfg = readConfig_(ss) || {}, im = vacImportRead_(cfg);
  return vacImportSum_(im, vacPlan_(ss, cfg, im));
}
function vacImport(token) {
  const u = who_(token);
  if (!u.isAdmin) throw new Error('นำเข้า Vac-Lok ได้เฉพาะแอดมิน');
  const ss = ss_(), im = vacImportRead_(readConfig_(ss) || {});
  return withLock_(() => {
    const cfg = readConfig_(ss) || {}, plan = vacPlan_(ss, cfg, im), sum = vacImportSum_(im, plan);
    const sh = tableSheet_(ss, 'vac'), header = headerOf_(sh), idCol = header.indexOf('id') + 1, now = vacNow_();
    let added = 0, updated = 0;
    plan.forEach(x => {
      const o = x.o;
      if (x.old) {
        // ชีตเดิมเป็นข้อมูลล่าสุดของวัน Off / Hold RT / ห้อง · ช่องที่ว่างอยู่เติมให้
        const set = { updated: now };
        ['room', 'ct', 'off', 'hold'].forEach(k => { if (o[k] && o[k] !== x.old[k]) set[k] = o[k]; });
        if (!x.old.name && x.name) set.name = x.name;
        if (!x.old.ctId && x.ctId) set.ctId = x.ctId;
        if (!x.old.src || x.old.src === 'manual') set.src = x.src;
        if (Object.keys(set).length > 1) { writeFields_(sh, findRow_(sh, idCol, x.old.id), header, TABLES.vac.fields.filter(f => f[0] in set), set); updated++; }
        return;
      }
      const set = { id: Utilities.getUuid(), no: o.no, hn: o.hn, name: x.name, room: o.room, ct: o.ct, off: o.off, hold: o.hold, note: '', ctId: x.ctId, src: x.src, by: 'นำเข้า', created: now, updated: '' };
      writeFields_(sh, sh.getLastRow() + 1, header, TABLES.vac.fields, set);
      added++;
    });
    // รายการ Vac-Lok (เลขและชนิด) ใน ตั้งค่า: เพิ่มเลขที่ยังไม่มี · ชนิดที่ยังว่างใส่ให้
    const vc = cfg.vac && typeof cfg.vac === 'object' ? cfg.vac : {}, bags = Array.isArray(vc.bags) ? vc.bags.slice() : [];
    let bagsAdded = 0;
    im.bags.forEach(b => {
      const cur = bags.filter(x => x && String(x.no) === b.no)[0];
      if (!cur) { bags.push({ no: b.no, type: b.type }); bagsAdded++; } else if (!cur.type && b.type) cur.type = b.type;
    });
    bags.sort((a, b) => (+a.no || 0) - (+b.no || 0));
    cfg.vac = Object.assign({}, vc, { bags: bags });
    writeConfig_(ss, cfg);
    return Object.assign(sum, { added: added, updated: updated, bagsAdded: bagsAdded });
  });
}

/**
 * แถบลงทะเบียน: เพิ่มหรือแก้ผู้ป่วย ยืนยันด้วยรหัส PIN (ตั้งค่า → รหัส PIN: ลงทะเบียน)
 * rec = ช่องใน REG_FIELDS · HN คำนำหน้า ชื่อ-สกุล บังคับตาม ตั้งค่า → ลงทะเบียน (config.reg.form · ยังไม่ตั้ง = บังคับ) · ต้องมี HN หรือชื่อ-สกุล
 * HN ซ้ำกับผู้ป่วยคนอื่นไม่ได้ (ไม่สนช่องว่างและตัวพิมพ์) · id ที่ยังไม่มี = เพิ่มใหม่ · คืนรายการหลังบันทึก
 */
const REG_FIELDS = ['hn', 'title', 'name', 'sex', 'birth', 'phone', 'right', 'doc', 'icd', 'dx', 'note', 'consult', 'visit', 'chan', 'refer', 'icds', 'prov', 'provNote'];
// API 211: ช่องที่เขียนเฉพาะเมื่อหน้าเว็บส่งมา (หน้าเว็บรุ่นเก่าแก้ผู้ป่วย = ไม่ล้างจังหวัดที่บันทึกไว้)
const REG_OPT_ = ['prov', 'provNote'];
const regSetOf_ = (rec, cut) => { const set = {}; REG_FIELDS.forEach(k => { if (REG_OPT_.indexOf(k) < 0 || Object.prototype.hasOwnProperty.call(rec, k)) set[k] = cut(rec[k], REG_CUT_(k)); }); return set; };
const REG_CUT_ = k => (k === 'hn' ? 40 : k === 'note' || k === 'dx' ? 2000 : k === 'consult' || k === 'visit' ? 10 : 200);
const hnKey_ = v => String(v == null ? '' : v).replace(/\s+/g, '').toUpperCase();
// กันงานวางแผนซ้ำ (API 71 · ตรงกับ openJob ในหน้าเว็บ · ตรวจภายใต้ล็อก จึงกันการบันทึกพร้อมกันจากหลายเครื่องได้):
// งานของ HN เดียวกัน เทคนิคเดียวกัน ที่ยังไม่ Plan complete · ไม่นับ: Plan complete / สถานะจบการฉาย / เพิ่มในตารางวันฉาย (direct)
// งานบริเวณเพิ่มเติม (ตั้งใจแยกงาน) · เคสที่ In เกิน 90 วัน (ยกเว้นงานวางแผนใหม่) · หมวดงานง่ายไม่ตรวจ · หมวดที่ไม่รู้จัก: plan = ถือเป็นงานวางแผน
function openJobs_(rows, cfg, hn, cat, skip, plan) {
  const key = hnKey_(hn), k = (cfg && Array.isArray(cfg.cats) ? cfg.cats : []).filter(x => x && x.id === cat)[0];
  if (!key || !cat || (k ? k.kind === 'simple' : !plan)) return [];
  const from = Utilities.formatDate(new Date(Date.now() - 90 * 864e5), tz_(ss_()), 'yyyy-MM-dd');
  const revised = {};   // API 72: งานที่ส่งแก้แผนแล้ว (มีงานแก้แผนผูกอยู่) = ปิดแล้ว ไม่นับ
  rows.forEach(c => { const m = jobMeta_(c); if (m && m.kind === 'revise') revised[m.of] = true; });
  return rows.filter(c => {
    if (!c || c.id === skip || revised[c.id] || c.cat !== cat || hnKey_(c.hn) !== key || has_(c.pc) || has_(c.rt) || c.how === 'direct') return false;
    const m = jobMeta_(c);
    return m ? m.kind !== 'site' : String(c['in'] || '').slice(0, 10) >= from;
  });
}
const jobMeta_ = c => { try { const m = JSON.parse((c && c.replan) || 'null'); return m && typeof m === 'object' && m.of ? m : null; } catch (e) { return null; } };
const jobText_ = (c, cfg) => { const k = (cfg && Array.isArray(cfg.cats) ? cfg.cats : []).filter(x => x && x.id === c.cat)[0], m = jobMeta_(c);
  return (m ? '↻ ' + m.label + ' ' : '') + (k ? k.label : c.cat) + ' · MP ' + (c.mp || '-') + ' · In ' + String(c['in'] || '').slice(0, 10); };
const regName_ = r => (r.title + (/[A-Za-z]/.test(r.title) ? ' ' : '') + r.name).trim();
// ผู้ป่วยที่ลงทะเบียน · แถวที่บันทึกด้วยรุ่น 2026-10-30.1 (คอลัมน์ ชื่อ และ สกุล) ใช้สองคอลัมน์นั้นเป็นชื่อ-สกุล
function regRows_(ss) { return regFixNames_(ss, readTable_(ss, 'reg')); }
// ชื่อว่าง (ชีตรุ่นเก่าที่แยกชื่อ/สกุล) = ต่อจากคอลัมน์ชื่อ สกุล
function regFixNames_(ss, rows) {
  const sh = sheet_(ss, TABLES.reg.sheet);
  if (!sh || !rows.some(r => !r.name)) return rows;
  const head = headerOf_(sh), id = head.indexOf('id'), first = head.indexOf('ชื่อ'), last = head.indexOf('สกุล'), n = sh.getLastRow() - 1;
  if (id < 0 || (first < 0 && last < 0) || n < 1) return rows;
  const col = c => (c < 0 ? null : sh.getRange(2, c + 1, n, 1).getValues()), ids = col(id), fs = col(first), ls = col(last);   // อ่านเฉพาะ 3 คอลัมน์
  const old = {};
  ids.forEach((v, i) => { old[String(v[0]).trim()] = [fs ? fs[i][0] : '', ls ? ls[i][0] : ''].map(x => String(x).trim()).filter(Boolean).join(' '); });
  rows.forEach(r => { if (!r.name) r.name = old[r.id] || ''; });
  return rows;
}
/* ---------- แถบลงทะเบียน: ดึงผู้ป่วยจากไฟล์ในโฟลเดอร์ Google Drive (API 57) ---------- */
// config.reg.drive = { on, url (ลิงก์โฟลเดอร์), every (นาที), map: { hn, name, doc, icd, dx, right, note } (ชื่อหัวคอลัมน์ · ไม่มีคีย์ = เดาจากหัวคอลัมน์ · '' = ไม่ใช้), filter: { col, vals } (เฉพาะแถวที่คอลัมน์ col เป็นค่าใน vals)
// ไฟล์ .xlsx · .xls (Excel 97–2003 หรือไฟล์ HTML / XML / ข้อความที่ตั้งชื่อเป็น .xls) · Google Sheets · .csv ในโฟลเดอร์ (ไม่รวมโฟลเดอร์ย่อย) แผ่นแรก · หัวตาราง = แถวแรก (ใน 15 แถว) ที่มีหัวคอลัมน์ของ HN
// ไม่ดึงซ้ำ: ไฟล์ที่ไม่เปลี่ยนตั้งแต่ดึงครั้งก่อนข้ามทั้งไฟล์ · HN ที่มีในระบบแล้ว (ทุกแถบที่เก็บ HN) ข้าม (ไม่ทับข้อมูลเดิม) · สถานะเก็บใน Script property regDrive
const REG_DRIVE_PROP = 'regDrive';
function regDriveFolder_(url) {
  const v = String(url == null ? '' : url).trim();
  const m = /folders\/([\w-]{10,})/.exec(v) || /[?&]id=([\w-]{10,})/.exec(v) || /^([\w-]{20,})$/.exec(v);
  if (!m) throw new Error('ใส่ลิงก์โฟลเดอร์ Google Drive (https://drive.google.com/drive/folders/…)');
  try { return DriveApp.getFolderById(m[1]); } catch (e) { throw new Error('เปิดโฟลเดอร์ไม่ได้: บัญชีที่ Deploy Code.gs ต้องมีสิทธิ์ดูโฟลเดอร์นี้ (' + e.message + ')'); }
}
const xmlText_ = v => String(v).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
  .replace(/&#x([0-9a-f]+);/gi, (m, h) => String.fromCharCode(parseInt(h, 16))).replace(/&#(\d+);/g, (m, d) => String.fromCharCode(+d)).replace(/&amp;/g, '&');
const xmlTs_ = x => (String(x).replace(/<rPh\b[\s\S]*?<\/rPh>/g, '').match(/<t(?:\s[^>]*)?>[\s\S]*?<\/t>/g) || []).map(t => xmlText_(t.replace(/^<t[^>]*>|<\/t>$/g, ''))).join('');
// .xlsx = zip ของ XML: ข้อความใช้ร่วม (sharedStrings) + แผ่นแรก · คืนแถวเป็นข้อความ
function xlsxRows_(blob) {
  const files = Utilities.unzip(blob.setContentType('application/zip')), get = n => files.filter(f => f.getName() === n)[0];
  const shared = [], ssx = get('xl/sharedStrings.xml');
  if (ssx) (ssx.getDataAsString('UTF-8').match(/<si>[\s\S]*?<\/si>|<si\/>/g) || []).forEach(si => shared.push(xmlTs_(si)));
  const sheet = get('xl/worksheets/sheet1.xml') || files.filter(f => /^xl\/worksheets\/sheet\d+\.xml$/.test(f.getName()))[0];
  if (!sheet) return [];
  return (sheet.getDataAsString('UTF-8').match(/<row\b[^>]*\/>|<row\b[\s\S]*?<\/row>/g) || []).map(rw => {
    const r = [];
    (rw.match(/<c\b[^>]*?(?:\/>|>[\s\S]*?<\/c>)/g) || []).forEach(c => {
      const open = /^<c\b[^>]*/.exec(c)[0], ref = (/\br="([A-Z]+)\d+"/.exec(open) || [])[1], t = (/\bt="(\w+)"/.exec(open) || [])[1] || '', v = (/<v>([\s\S]*?)<\/v>/.exec(c) || [])[1];
      const val = t === 's' ? shared[+v] || '' : t === 'inlineStr' ? xmlTs_(c) : v == null ? '' : xmlText_(v);
      const col = ref ? ref.split('').reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1 : r.length;
      r[col] = String(val).trim();
    });
    return Array.from(r, v => v || '');
  });
}
const REG_DRIVE_TYPES = ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/vnd.google-apps.spreadsheet', 'text/csv', 'application/vnd.ms-excel'];
const REG_DRIVE_EXT = /\.(xlsx|xls|csv)$/i;
// ไฟล์ที่อ่านได้ (ใหม่สุดก่อน) · others = ชื่อไฟล์อื่นในโฟลเดอร์ที่อ่านไม่ได้ (ชนิดไม่รองรับ เช่น .ods, .pdf) ให้แจ้งในผลดึง
function regDriveFiles_(folder) {
  const out = [], others = [], it = folder.getFiles();
  while (it.hasNext()) { const f = it.next(); if (REG_DRIVE_TYPES.indexOf(f.getMimeType()) >= 0 || REG_DRIVE_EXT.test(f.getName())) out.push(f); else others.push(String(f.getName())); }
  // ไฟล์ .xlsx / .xls / .csv ที่บันทึกเป็น Google ชีต (ชื่อเดียวกันไม่มีนามสกุล) ไว้ในโฟลเดอร์แล้ว = อ่าน Google ชีตแทน
  const gs = {};
  out.forEach(f => { if (f.getMimeType() === REG_DRIVE_TYPES[1]) gs[String(f.getName()).trim()] = true; });
  const res = out.filter(f => f.getMimeType() === REG_DRIVE_TYPES[1] || !gs[String(f.getName()).replace(REG_DRIVE_EXT, '').trim()])
    .sort((a, b) => b.getLastUpdated() - a.getLastUpdated());
  res.others = others;
  return res;
}
// เนื้อไฟล์: DriveApp getBlob · ไม่ได้ (เช่น Access denied: DriveApp ทั้งที่เป็นเจ้าของไฟล์) = ดาวน์โหลดผ่าน Drive API ด้วยสิทธิ์เดียวกันของสคริปต์
function regDriveBlob_(f) {
  let first;
  try { return f.getBlob(); } catch (e) { first = e; }
  const res = UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(f.getId()) + '?alt=media&supportsAllDrives=true',
    { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true });
  if (res.getResponseCode() === 200) return res.getBlob();
  let why = '';
  try { const j = JSON.parse(res.getContentText()); why = (j.error && j.error.message) || ''; } catch (x) { why = String(res.getContentText()).slice(0, 120); }
  throw new Error(String(first && first.message || first) + ' · Drive API ' + res.getResponseCode() + (why ? ': ' + why : '') + ' · แก้ได้: เปิดไฟล์ใน Google Drive → ไฟล์ → บันทึกเป็น Google ชีต (ไว้ในโฟลเดอร์เดียวกัน)');
}
function regDriveRows_(f) {
  const t = f.getMimeType();
  if (t === 'application/vnd.google-apps.spreadsheet') return SpreadsheetApp.openById(f.getId()).getSheets()[0].getDataRange().getDisplayValues().map(r => r.map(v => String(v).trim()));
  if (t === 'text/csv' || /\.csv$/i.test(f.getName())) return Utilities.parseCsv(regDriveBlob_(f).getDataAsString('UTF-8')).map(r => r.map(v => String(v).trim()));
  if (t === 'application/vnd.ms-excel' || /\.xls$/i.test(f.getName())) return xlsAnyRows_(regDriveBlob_(f));
  return xlsxRows_(regDriveBlob_(f));
}

/* ---------- ไฟล์ .xls: Excel 97–2003 (BIFF8 / BIFF5 ใน Compound File) หรือไฟล์ HTML / XML Spreadsheet 2003 / ข้อความ ที่ตั้งชื่อเป็น .xls ---------- */
// ระบบโรงพยาบาลหลายระบบส่งออก .xls ที่ข้างในเป็นตาราง HTML หรือข้อความคั่นด้วย Tab · ดูจากไบต์แรกของไฟล์ (ไม่เชื่อนามสกุล)
function xlsAnyRows_(blob) {
  const raw = blob.getBytes(), u = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) u[i] = raw[i] & 255;
  if (u[0] === 0xD0 && u[1] === 0xCF && u[2] === 0x11 && u[3] === 0xE0) return biffRows_(u);
  if (u[0] === 0x50 && u[1] === 0x4B) return xlsxRows_(blob);   // .xlsx ที่ตั้งชื่อเป็น .xls
  const t = textOf_(blob, u);
  if (/urn:schemas-microsoft-com:office:spreadsheet/.test(t) && /<(?:ss:)?Row\b/.test(t)) return ssmlRows_(t);   // ก่อน HTML: มีแท็ก <Table> เหมือนกัน
  if (/<table\b/i.test(t)) return htmlRows_(t);
  const lines = t.replace(/^\uFEFF/, '').split(/\r\n|\r|\n/);
  if (lines.some(l => l.indexOf('\t') >= 0)) return lines.map(l => l.split('\t').map(v => v.replace(/^"|"$/g, '').trim()));
  return Utilities.parseCsv(lines.join('\n')).map(r => r.map(v => String(v).trim()));
}
// ข้อความของไฟล์: BOM · charset ใน HTML / XML · ภาษาไทย 8 บิต (TIS-620 / Windows-874) ถอดเอง · อื่นๆ UTF-8
function textOf_(blob, u) {
  if (u[0] === 0xFF && u[1] === 0xFE) return blob.getDataAsString('UTF-16LE');
  if (u[0] === 0xFE && u[1] === 0xFF) return blob.getDataAsString('UTF-16BE');
  let head = '';
  for (let i = 0; i < Math.min(u.length, 4096); i++) head += String.fromCharCode(u[i]);
  const m = /charset\s*=\s*["']?([\w-]+)/i.exec(head) || /encoding\s*=\s*["']([\w-]+)/i.exec(head), cs = m ? m[1].toLowerCase() : '';
  if (/^(tis-?620|(x-)?windows-874|cp874|ms874|iso-8859-11)$/.test(cs)) return cp874_(u);
  if (cs && !/^utf-?8$/.test(cs)) { try { return blob.getDataAsString(cs); } catch (e) { /* ชื่อ charset ที่ไม่รู้จัก: ลอง UTF-8 */ } }
  const t = blob.getDataAsString('UTF-8');
  return t.indexOf('\uFFFD') >= 0 && u.some(b => b >= 0xA1 && b <= 0xFB) ? cp874_(u) : t;
}
// TIS-620 / Windows-874: 0xA1–0xFB = ก–๛ (U+0E01–U+0E5B)
function cp874_(u, from, to) {
  const W = { 0x80: 0x20AC, 0x85: 0x2026, 0x91: 0x2018, 0x92: 0x2019, 0x93: 0x201C, 0x94: 0x201D, 0x95: 0x2022, 0x96: 0x2013, 0x97: 0x2014, 0xA0: 0xA0 };
  let s = '';
  for (let i = from || 0, n = to == null ? u.length : to; i < n; i++) { const b = u[i]; s += String.fromCharCode(b < 0x80 ? b : b >= 0xA1 && b <= 0xFB ? b + 0x0D60 : W[b] || 0xFFFD); }
  return s;
}
// ตาราง HTML: แถว = <tr> · ช่อง = <td> / <th> (ปิดหรือไม่ปิดแท็กก็ได้ · colspan = เว้นช่อง)
function htmlRows_(t) {
  const clean = v => xmlText_(v.replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]*>/g, '').replace(/&nbsp;/gi, ' ')).replace(/[\s\u00A0]+/g, ' ').trim();
  t = t.replace(/<!--[\s\S]*?-->/g, '').replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, '');
  return (t.match(/<tr\b[\s\S]*?(?=<tr\b|<\/table>|$)/gi) || []).map(tr => {
    const r = [], re = /<t[dh]\b([^>]*)>([\s\S]*?)(?=<t[dh]\b|<\/tr>|$)/gi;
    let m;
    while ((m = re.exec(tr))) {
      r.push(clean(m[2]));
      const span = +((/\bcolspan\s*=\s*["']?(\d+)/i.exec(m[1]) || [])[1] || 1);
      for (let k = 1; k < Math.min(span, 50); k++) r.push('');
    }
    return r;
  });
}
// XML Spreadsheet 2003: <Row> <Cell ss:Index> <Data>
function ssmlRows_(t) {
  return (t.match(/<(?:ss:)?Row\b[^>]*>[\s\S]*?<\/(?:ss:)?Row>/g) || []).map(rw => {
    const r = [];
    (rw.match(/<(?:ss:)?Cell\b[^>]*?(?:\/>|>[\s\S]*?<\/(?:ss:)?Cell>)/g) || []).forEach(c => {
      const idx = /\bss:Index="(\d+)"/.exec(c);
      if (idx) while (r.length < +idx[1] - 1) r.push('');
      const d = /<(?:ss:)?Data\b[^>]*>([\s\S]*?)<\/(?:ss:)?Data>/.exec(c);
      r.push(d ? xmlText_(d[1].replace(/<[^>]*>/g, '')).trim() : '');
    });
    return r;
  });
}
// Compound File (OLE2): stream ที่ชื่อตรง (ไม่สนตัวพิมพ์) ตามลำดับใน want → Uint8Array · ไม่มี = null
function cfbStream_(u, want) {
  const dv = new DataView(u.buffer, u.byteOffset, u.byteLength), u32 = o => dv.getUint32(o, true);
  const ss = 1 << dv.getUint16(30, true), mss = 1 << dv.getUint16(32, true), sec = n => (n + 1) * ss, END = 0xFFFFFFFA;
  const nFat = u32(44), dir0 = u32(48), cutoff = u32(56), mf0 = u32(60), difat0 = u32(68);
  const fatSecs = [];
  for (let i = 0; i < 109 && fatSecs.length < nFat; i++) fatSecs.push(u32(76 + i * 4));
  for (let d = difat0, g = 0; fatSecs.length < nFat && d < END && g < 4096; g++) {
    const o = sec(d), per = ss / 4 - 1;
    for (let i = 0; i < per && fatSecs.length < nFat; i++) fatSecs.push(u32(o + i * 4));
    d = u32(o + per * 4);
  }
  const table = secs => { const t = []; secs.forEach(s => { const o = sec(s); for (let i = 0; i < ss / 4 && o + i * 4 + 4 <= u.length; i++) t.push(u32(o + i * 4)); }); return t; };
  const fat = table(fatSecs);
  const chain = (start, t) => { const out = []; for (let s = start, g = 0; s < END && s < t.length && g <= t.length; g++) { out.push(s); s = t[s]; } return out; };
  const read = (start, size) => {
    const parts = chain(start, fat), buf = new Uint8Array(parts.length * ss);
    parts.forEach((s, i) => buf.set(u.subarray(sec(s), Math.min(u.length, sec(s) + ss)), i * ss));
    return size == null ? buf : buf.subarray(0, Math.min(size, buf.length));
  };
  const dir = read(dir0), ents = [];
  for (let o = 0; o + 128 <= dir.length; o += 128) {
    const nl = dir[o + 64] | (dir[o + 65] << 8), type = dir[o + 66];
    if (!type) continue;
    let name = '';
    for (let i = 0; i + 1 < Math.min(nl - 2, 64); i += 2) name += String.fromCharCode(dir[o + i] | (dir[o + i + 1] << 8));
    ents.push({ name: name, type: type, start: (dir[o + 116] | (dir[o + 117] << 8) | (dir[o + 118] << 16) | (dir[o + 119] << 24)) >>> 0, size: (dir[o + 120] | (dir[o + 121] << 8) | (dir[o + 122] << 16) | (dir[o + 123] << 24)) >>> 0 });
  }
  let e = null;
  want.some(w => (e = ents.filter(x => x.type === 2 && x.name.toLowerCase() === w)[0]));
  if (!e) return null;
  const root = ents.filter(x => x.type === 5)[0];
  if (e.size >= cutoff || !root) return read(e.start, e.size);
  // stream เล็ก (ต่ำกว่า 4096 ไบต์) อยู่ใน mini stream ของ Root Entry
  const mini = read(root.start, root.size), mfat = table(chain(mf0, fat)), parts = chain(e.start, mfat), buf = new Uint8Array(parts.length * mss);
  parts.forEach((s, i) => buf.set(mini.subarray(s * mss, Math.min(mini.length, s * mss + mss)), i * mss));
  return buf.subarray(0, Math.min(e.size, buf.length));
}
// BIFF8 (Excel 97–2003) / BIFF5: แผ่นงานแรก → แถวเป็นข้อความ (ตัวเลขจำนวนเต็มไม่มีทศนิยม · สูตรใช้ค่าที่คำนวณไว้)
function biffRows_(u) {
  const b = cfbStream_(u, ['workbook', 'book']);
  if (!b) throw new Error('ไฟล์ .xls นี้ไม่มีข้อมูลแผ่นงาน (ไม่พบ Workbook)');
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength), u16 = o => dv.getUint16(o, true), n = b.length, recs = [];
  for (let p = 0; p + 4 <= n;) { const len = u16(p + 2); recs.push({ t: u16(p), p: p + 4, len: len, at: p }); p += 4 + len; }
  if (!recs.length || recs[0].t !== 0x0809) throw new Error('ไฟล์ .xls รุ่นนี้อ่านไม่ได้ (รองรับ Excel 97–2003) · เปิดไฟล์แล้วบันทึกเป็น .xlsx หรือ Google ชีต');
  const biff8 = u16(recs[0].p) === 0x0600;
  let cp = 1252, sst = [], sheetAt = -1;
  // ข้อความ 8 บิตของ BIFF5: ตาม CODEPAGE (874 = ไทย) · BIFF8 ไม่บีบอัด = UTF-16
  const str8 = (from, cnt) => { if (cp === 874) return cp874_(b, from, from + cnt); let s = ''; for (let i = 0; i < cnt; i++) s += String.fromCharCode(b[from + i]); return s; };
  const ustr = o => {   // XLUnicodeString (BIFF8) / ShortString (BIFF5) ในเรคคอร์ดเดียว
    const cch = u16(o);
    if (!biff8) return str8(o + 2, cch);
    const hi = b[o + 2] & 1;
    let s = '';
    for (let i = 0; i < cch; i++) s += String.fromCharCode(hi ? u16(o + 3 + i * 2) : b[o + 3 + i]);
    return s;
  };
  for (let i = 1; i < recs.length && recs[i].t !== 0x000A; i++) {
    const r = recs[i];
    if (r.t === 0x0042) cp = u16(r.p);
    else if (r.t === 0x0085 && b[r.p + 5] === 0 && sheetAt < 0) sheetAt = dv.getUint32(r.p, true);   // แผ่นงานแรก (worksheet)
    else if (r.t === 0x00FC) sst = sstOf_(b, recs, i);
  }
  const rows = [], put = (row, col, v) => { if (col < 1024) (rows[row] = rows[row] || [])[col] = v; };
  const num = v => (Number.isInteger(v) ? String(v) : String(Math.round(v * 1e10) / 1e10));
  const rk = o => { const x = dv.getUint32(o, true); let v; if (x & 2) v = (x | 0) >> 2; else { const t = new DataView(new ArrayBuffer(8)); t.setUint32(4, x & 0xFFFFFFFC, true); v = t.getFloat64(0, true); } return num(x & 1 ? v / 100 : v); };
  let start = recs.findIndex(r => r.at === sheetAt && r.t === 0x0809), fcell = null;
  if (start < 0) start = recs.findIndex((r, i) => i > 0 && r.t === 0x0809);
  if (start < 0) return [];
  for (let i = start + 1; i < recs.length && recs[i].t !== 0x000A; i++) {
    const r = recs[i], p = r.p, row = u16(p), col = u16(p + 2);
    switch (r.t) {
      case 0x00FD: put(row, col, sst[dv.getUint32(p + 6, true)] || ''); break;   // LABELSST
      case 0x0204: case 0x00D6: put(row, col, ustr(p + 6)); break;   // LABEL / RSTRING
      case 0x0203: put(row, col, num(dv.getFloat64(p + 6, true))); break;   // NUMBER
      case 0x027E: put(row, col, rk(p + 6)); break;   // RK
      case 0x00BD: for (let k = 0, c = col; p + 4 + k * 6 + 6 <= p + r.len - 2; k++, c++) put(row, c, rk(p + 4 + k * 6 + 2)); break;   // MULRK
      case 0x0205: if (!b[p + 7]) put(row, col, b[p + 6] ? 'TRUE' : 'FALSE'); break;   // BOOLERR
      case 0x0006:   // FORMULA: ค่าที่คำนวณไว้ (ข้อความอยู่ในเรคคอร์ด STRING ถัดไป)
        if (u16(p + 12) !== 0xFFFF) put(row, col, num(dv.getFloat64(p + 6, true)));
        else if (b[p + 6] === 0) fcell = [row, col];
        else if (b[p + 6] === 1) put(row, col, b[p + 8] ? 'TRUE' : 'FALSE');
        break;
      case 0x0207: if (fcell) { put(fcell[0], fcell[1], ustr(p)); fcell = null; } break;   // STRING
    }
  }
  const out = [];
  for (let i = 0; i < rows.length; i++) out.push(Array.from(rows[i] || [], v => (v == null ? '' : String(v).trim())));
  return out;
}
// ข้อความใช้ร่วม (SST) ของ BIFF8: ข้อความยาวต่อในเรคคอร์ด CONTINUE ได้ (ต้นเรคคอร์ดใหม่มีไบต์บอกแบบตัวอักษรอีกครั้ง)
function sstOf_(b, recs, i) {
  const segs = [recs[i]];
  for (let j = i + 1; j < recs.length && recs[j].t === 0x003C; j++) segs.push(recs[j]);
  let si = 0, p = segs[0].p + 8, end = segs[0].p + segs[0].len;
  const total = (b[segs[0].p + 4] | (b[segs[0].p + 5] << 8) | (b[segs[0].p + 6] << 16) | (b[segs[0].p + 7] << 24)) >>> 0, out = [];
  const next = () => { if (++si >= segs.length) return false; p = segs[si].p; end = p + segs[si].len; return true; };
  const byte = () => { if (p >= end && !next()) throw new Error('eof'); return b[p++]; };
  const skip = k => { while (k > 0) { if (p >= end && !next()) return; const t = Math.min(k, end - p); p += t; k -= t; } };
  try {
    for (let k = 0; k < total; k++) {
      if (p >= end && !next()) break;
      const cch = byte() | (byte() << 8);
      let fl = byte();
      const rich = fl & 8 ? byte() | (byte() << 8) : 0, ext = fl & 4 ? (byte() | (byte() << 8) | (byte() << 16) | (byte() << 24)) >>> 0 : 0;
      const ch = [];
      for (let left = cch; left > 0;) {
        if (p >= end) { if (!next()) break; fl = b[p++]; }
        const hi = fl & 1, take = Math.min(left, hi ? (end - p) >> 1 : end - p);
        for (let x = 0; x < take; x++) { ch.push(hi ? b[p] | (b[p + 1] << 8) : b[p]); p += hi ? 2 : 1; }
        left -= take;
        if (!take) p = end;
      }
      skip(rich * 4 + ext);
      let s = '';
      for (let x = 0; x < ch.length; x += 4096) s += String.fromCharCode.apply(null, ch.slice(x, x + 4096));
      out.push(s);
    }
  } catch (e) { /* ไฟล์ขาด: ใช้เท่าที่อ่านได้ */ }
  return out;
}
// หัวตาราง: แถวแรกที่มีหัวคอลัมน์ของ HN (ไม่ได้ตั้ง = คำว่า HN) ใน 15 แถวแรก
function regDriveHead_(rows, hnCol) {
  const want = String(hnCol || '').trim();
  for (let i = 0; i < Math.min(15, rows.length); i++) if (rows[i].some(v => (want ? v === want : /^hn$/i.test(v)))) return i;
  return -1;
}
// เดาหัวคอลัมน์ของแต่ละช่องจากชื่อหัวคอลัมน์
function regDriveGuess_(head) {
  const find = re => head.filter(h => re.test(h))[0] || '';
  return { hn: find(/^hn$/i), name: find(/ชื่อ.*(สกุล|คนไข้|ผู้ป่วย)|^ชื่อ$/), doc: find(/แพทย์|doctor/i), icd: find(/icd\s*-?10/i), dx: find(/^dx\b|diag/i), right: find(/^mc$|สิทธิ/i), note: '',
    consult: find(/consult|รับปรึกษา/i), visit: find(/วันที่นัด|นัดมา|^นัด$/), chan: find(/ช่องทาง|channel/i), refer: find(/ส่งตัว|ส่งต่อจาก|ต้นทาง|refer\s*from/i),
    filterCol: find(/คลินิกที่มารับบริการ/) || find(/คลินิก|clinic/i) };
}
// วันที่ในไฟล์ → YYYY-MM-DD: วันที่ของชีต · YYYY-MM-DD · d/m/yy(yy) · d-Mon-yy · 1 ต.ค. 69 · เลขวันที่ของ Excel · ปี พ.ศ. (เกิน 2400 / 2 หลักตั้งแต่ 40) = ลบ 543 · อ่านไม่ได้ = ''
const REG_MON_ = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12, 'ม.ค.': 1, 'ก.พ.': 2, 'มี.ค.': 3, 'เม.ย.': 4, 'พ.ค.': 5, 'มิ.ย.': 6, 'ก.ค.': 7, 'ส.ค.': 8, 'ก.ย.': 9, 'ต.ค.': 10, 'พ.ย.': 11, 'ธ.ค.': 12 };
function regDate_(v, tz) {
  if (Object.prototype.toString.call(v) === '[object Date]') return isNaN(v) ? '' : Utilities.formatDate(v, tz || 'Asia/Bangkok', 'yyyy-MM-dd');
  const s = String(v == null ? '' : v).trim(), two = n => (n < 10 ? '0' : '') + n;
  if (!s) return '';
  const out = (y, m, d) => {
    y = +y; m = +m; d = +d;
    if (y < 100) y = y >= 40 ? 2500 + y : 2000 + y;
    if (y > 2400) y -= 543;
    return y > 1900 && y < 2200 && m >= 1 && m <= 12 && d >= 1 && d <= new Date(Date.UTC(y, m, 0)).getUTCDate() ? y + '-' + two(m) + '-' + two(d) : '';   // วันที่ไม่มีจริง (31/02) = ''
  };
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s);
  if (m) return out(m[1], m[2], m[3]);
  m = /^(\d{1,2})[\/.](\d{1,2})[\/.](\d{2,4})$/.exec(s);
  if (m) return out(m[3], m[2], m[1]);
  m = /^(\d{1,2})[\s-]+([A-Za-z]{3})[A-Za-z]*\.?[\s-]+(\d{2,4})$/.exec(s) || /^(\d{1,2})\s*([ก-๙]\.[ก-๙]{1,2}\.)\s*(\d{2,4})$/.exec(s);
  if (m && REG_MON_[m[2].toLowerCase()]) return out(m[3], REG_MON_[m[2].toLowerCase()], m[1]);
  m = /^(\d{5})(?:\.\d+)?$/.exec(s);
  if (m && +m[1] > 20000 && +m[1] < 80000) { const d = new Date(Date.UTC(1899, 11, 30) + +m[1] * 864e5); return out(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()); }
  return '';
}
// ชื่อพร้อมคำนำหน้า → { title, name } · น.ส. = นางสาว · เด็กชาย = ด.ช. · ยศ / คำย่ออื่น (ร.ต.อ., พญ.) เป็นคำนำหน้าตามเดิม
const REG_TITLES_ = [['นางสาว', 'นางสาว'], ['น.ส.', 'นางสาว'], ['นาง', 'นาง'], ['นาย', 'นาย'], ['เด็กชาย', 'ด.ช.'], ['ด.ช.', 'ด.ช.'], ['เด็กหญิง', 'ด.ญ.'], ['ด.ญ.', 'ด.ญ.']];
function regSplitName_(raw) {
  const s = String(raw == null ? '' : raw).replace(/\s+/g, ' ').trim();
  for (let i = 0; i < REG_TITLES_.length; i++) if (s.indexOf(REG_TITLES_[i][0]) === 0 && s.length > REG_TITLES_[i][0].length) return { title: REG_TITLES_[i][1], name: s.slice(REG_TITLES_[i][0].length).trim() };
  const m = /^((?:[ก-๙]{1,4}\.){1,4})\s*(\S[\s\S]*)$/.exec(s);
  return m ? { title: m[1], name: m[2] } : { title: '', name: s };
}
// แพทย์ → รหัสใน ตั้งค่า → แพทย์ (ชื่อตรงกัน ไม่สนคำนำหน้า นพ. / พญ. และช่องว่าง)
const docKey_ = v => String(v == null ? '' : v).trim().replace(/^(?:[ก-๙]{1,3}\.){1,3}\s*/, '').replace(/\s+/g, '').toLowerCase();
function regDocCode_(raw, cfg) {
  const k = docKey_(raw);
  if (!k) return '';
  const list = (Array.isArray(cfg.doctors) ? cfg.doctors : []).filter(x => x && x.code);
  const d = list.filter(x => docKey_(x.name) === k || String(x.code).toUpperCase() === String(raw).trim().toUpperCase())[0];
  if (d) return String(d.code).toUpperCase();
  // ชื่อต้นตรงกันคนเดียว (ตั้งค่าใส่แค่ชื่อ หรือสกุลสะกดต่างกัน)
  const first = v => String(v == null ? '' : v).trim().replace(/^(?:[ก-๙]{1,3}\.){1,3}\s*/, '').split(/\s+/)[0].toLowerCase();
  const f = first(raw), hit = f ? list.filter(x => first(x.name) === f) : [];
  return hit.length === 1 ? String(hit[0].code).toUpperCase() : '';
}
// สิทธิการรักษา → ตัวเลือกใน ตั้งค่า → ลงทะเบียน (ตรงกัน หรือกลุ่มเดียวกัน) · ไม่ตรง = ข้อความเดิม
function regRightOf_(raw, cfg) {
  const v = String(raw == null ? '' : raw).trim(), opts = (cfg.reg && Array.isArray(cfg.reg.rights) ? cfg.reg.rights : []).map(String);
  if (!v || opts.indexOf(v) >= 0) return v;
  const groups = [[/ถ้วนหน้า|บัตรทอง|\bUC\b/, /บัตรทอง|UC|ถ้วนหน้า/], [/ประกันสังคม/, /ประกันสังคม/], [/รัฐวิสาหกิจ/, /รัฐวิสาหกิจ/], [/ข้าราชการ|บำนาญ|อปท/, /ข้าราชการ/], [/ชำระเงินเอง|เงินสด/, /ชำระเงิน|เงินสด/]];
  for (let i = 0; i < groups.length; i++) if (groups[i][0].test(v)) { const o = opts.filter(x => groups[i][1].test(x))[0]; if (o) return o; }
  return v;
}
function regSexOf_(title, cfg) {
  const g = cfg.order && Array.isArray(cfg.order.genders) ? cfg.order.genders : ['Male', 'Female'];
  const f = /^(นาง|นางสาว|ด\.ญ\.)$/.test(title), m = /^(นาย|ด\.ช\.)$/.test(title);
  return (f || m) ? g.filter(x => (f ? /^(female|หญิง)/i : /^(male|ชาย)/i).test(x))[0] || '' : '';
}
// แถวในไฟล์ → รายการลงทะเบียน (ไม่ตรงตัวกรองคลินิก / ไม่มี HN = ข้าม)
function regDriveRecs_(rows, cfg, d) {
  const set = d.map || {}, hi = regDriveHead_(rows, set.hn);
  if (hi < 0) return { recs: [], filtered: 0, err: 'ไม่พบหัวคอลัมน์ ' + (set.hn || 'HN') };
  const head = rows[hi], g = regDriveGuess_(head), map = {};
  ['hn', 'name', 'doc', 'icd', 'dx', 'right', 'note', 'consult', 'visit', 'chan', 'refer'].forEach(k => { map[k] = String((k in set ? set[k] : g[k]) || '').trim(); });
  if (!map.hn || !map.name) return { recs: [], filtered: 0, err: 'ยังไม่ได้เลือกคอลัมน์ ' + (map.hn ? 'ชื่อ-สกุล' : 'HN') };
  const col = k => (map[k] ? head.indexOf(map[k]) : -1), cell = (r, k) => { const i = col(k); return i < 0 ? '' : String(r[i] || '').trim(); };
  const flt = d.filter || {}, fc = flt.col && flt.col !== '-' ? head.indexOf(String(flt.col).trim()) : -1, fv = Array.isArray(flt.vals) ? flt.vals.map(String) : [];
  const out = [];
  let filtered = 0;
  rows.slice(hi + 1).forEach(r => {
    const hn = cell(r, 'hn').replace(/\s+/g, '');
    if (!hn || hn === String(map.hn).trim()) return;   // แถวว่าง / หัวตารางซ้ำ
    if (fc >= 0 && fv.length && fv.indexOf(String(r[fc] || '').trim()) < 0) { filtered++; return; }
    const nm = regSplitName_(cell(r, 'name')), docRaw = cell(r, 'doc'), doc = regDocCode_(docRaw, cfg), icds = cell(r, 'icd').toUpperCase().match(/[A-Z]\d{2}(?:\.\d{1,2})?/g) || [], icd = icds.filter(x => /^[CD]/.test(x))[0] || icds[0] || '';
    const note = [cell(r, 'note'), docRaw && !doc ? 'แพทย์: ' + docRaw : ''].filter(Boolean).join(' · ');
    out.push({ hn: hn.slice(0, 40), title: nm.title.slice(0, 40), name: nm.name.slice(0, 200), sex: regSexOf_(nm.title, cfg), birth: '', phone: '', right: regRightOf_(cell(r, 'right'), cfg).slice(0, 200), doc: doc, icd: icd, dx: cell(r, 'dx').slice(0, 2000), note: note.slice(0, 2000),
      consult: regDate_(cell(r, 'consult')), visit: regDate_(cell(r, 'visit')), chan: cell(r, 'chan').slice(0, 200), refer: cell(r, 'refer').replace(/\s+/g, ' ').slice(0, 200), icds: icds.filter((x, i) => x !== icd && icds.indexOf(x) === i).join(', ').slice(0, 200) });
  });
  return { recs: out, filtered: filtered, err: '' };
}
// HN สำหรับเทียบว่ามีในระบบแล้ว: ไม่สนช่องว่าง ขีด จุด ตัวพิมพ์ และเลข 0 นำหน้า (HN ตัวเลขล้วน)
const hnLoose_ = v => { const t = String(v == null ? '' : v).replace(/[\s\-\/.]/g, '').toUpperCase(); return /^\d+$/.test(t) ? t.replace(/^0+(?=\d)/, '') : t; };
// API 213 (HA1): HN / ชื่อ-สกุล / คำนำหน้า ของผู้ป่วยในรายการที่บันทึกแล้ว = แก้ได้เฉพาะแอดมิน (แอดมินหลัก · แอดมินรอง)
// ค่าเดิมว่าง = เติมได้ · ต่างแค่ช่องว่าง (และขีด / เลข 0 นำหน้าของ HN) = ไม่นับว่าแก้
// ข้อมูลที่ระบบคัดลอกเอง (vacLink_ · extSync_ · rtd / ncall / cck) ไม่ผ่านตัวนี้ · รายการใหม่กรอกได้ตามเดิม
const ptAdmin_ = u => !!(u && (u.isAdmin || u.isSub));
const PT_KEY_ = { hn: 'HN', name: 'ชื่อ-สกุล', title: 'คำนำหน้า' };
function ptLock_(u, cur, rec, keys, why) {
  if (!cur || !rec || ptAdmin_(u)) return;
  const t = v => String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
  const bad = (keys || ['hn', 'name']).filter(k => rec[k] !== undefined && t(cur[k]) !== '' && (k === 'hn' ? hnLoose_(rec[k]) !== hnLoose_(cur[k]) : t(rec[k]) !== t(cur[k])));
  if (bad.length) throw new Error((why ? why + ' · ' : '') + 'แก้ ' + bad.map(k => PT_KEY_[k] || k).join(' / ') + ' ของผู้ป่วยที่บันทึกแล้วได้เฉพาะแอดมิน (แอดมินหลัก · แอดมินรอง) · แจ้งแอดมินให้แก้ให้');
}
const timeOf_ = v => (Object.prototype.toString.call(v) === '[object Date]' ? (isNaN(v) ? '' : v.toISOString()) : String(v == null ? '' : v).trim());
// HN ที่มีในระบบแล้ว → { t: ตารางแรกที่พบ (ลงทะเบียนก่อน แล้วเคส กิจกรรม CT-SIM นัด นัดใส่แร่ Vac-Lok),
//   at: เวลาแรกสุดที่พบในแถบอื่นที่ไม่ใช่ลงทะเบียน (Created หรือวันที่ของรายการ · ไม่มีทั้งคู่ = '' = เก่าสุด · ไม่พบในแถบอื่น = null) }
// อ่านเฉพาะคอลัมน์ HN, Created และวันที่ของแต่ละชีต
function hnSeen_(ss) {
  const out = {}, order = ['reg'].concat(Object.keys(TABLES).filter(t => t !== 'reg' && t !== 'spq' && t !== 'dq' && t !== 'ptreq'));   // นัดเทคนิคพิเศษที่นำเข้าไม่นับ (นำเข้าเพราะ HN มีในแถบอื่นอยู่แล้ว) · แจกงานแพทย์ไม่นับ (ยังดึงลงทะเบียนจาก Google Drive ได้)
  order.forEach(t => {
    const def = TABLES[t], head = k => (def.fields.filter(x => x[0] === k)[0] || [])[1];
    const sh = head('hn') ? sheet_(ss, def.sheet) : null;
    if (!sh || sh.getLastRow() < 2) return;
    const hdr = headerOf_(sh), n = sh.getLastRow() - 1, colOf = k => (head(k) ? hdr.indexOf(head(k)) : -1), read = c => (c < 0 ? null : sh.getRange(2, c + 1, n, 1).getValues());
    const hn = read(colOf('hn'));
    if (!hn) return;
    const cr = t === 'reg' ? null : read(colOf('created')), dt = t === 'reg' ? null : read(colOf('date') >= 0 ? colOf('date') : colOf('in'));
    hn.forEach((r, i) => {
      const k = hnLoose_(r[0]);
      if (!k) return;
      const x = out[k] || (out[k] = { t: t, at: null });
      if (t === 'reg') return;
      const at = timeOf_(cr && cr[i][0]) || timeOf_(dt && dt[i][0]);
      if (x.at === null || at < x.at) x.at = at;
    });
  });
  return out;
}
function knownHns_(ss) { const seen = hnSeen_(ss), o = {}; Object.keys(seen).forEach(k => { o[k] = seen[k].t; }); return o; }
// รายการที่ดึงจาก Google Drive และยังไม่มีใครแก้ (Updated ว่าง) · ทำทุกครั้งที่ดึง:
// · HN มีในแถบอื่นตั้งแต่ก่อนดึง = ลบ (ดึงด้วย Code.gs รุ่นก่อน 2026-11-08.4 ที่ตรวจเฉพาะแถบลงทะเบียน) · HN ที่เพิ่งมีในแถบอื่นหลังดึง (เช่นลงนัดต่อ) ไม่ลบ
// · แพทย์ที่เคยจับคู่ไม่ได้ (Note "แพทย์: …") ตรงกับ ทีม → แพทย์ แล้ว = ใส่รหัสแพทย์ และเอาออกจาก Note
function regDriveTidy_(ss, cfg, seen, dry) {
  const sh = sheet_(ss, TABLES.reg.sheet), out = { removed: 0, docs: 0, gone: [] };
  if (!sh || sh.getLastRow() < 2) return out;
  const values = sh.getRange(1, 1, sh.getLastRow(), sh.getLastColumn()).getValues(), hdr = values[0].map(v => String(v).trim()), c = {};
  ['hn', 'by', 'created', 'updated', 'doc', 'note'].forEach(k => { c[k] = hdr.indexOf(TABLES.reg.fields.filter(f => f[0] === k)[0][1]); });
  if (Object.keys(c).some(k => c[k] < 0)) return out;
  const del = [], docs = [], notes = [];
  for (let i = 1; i < values.length; i++) {
    const r = values[i];
    docs.push([r[c.doc]]);
    notes.push([r[c.note]]);
    if (String(r[c.by]).indexOf('Google Drive') !== 0 || timeOf_(r[c.updated])) continue;
    const x = seen[hnLoose_(r[c.hn])], made = timeOf_(r[c.created]);
    if (x && x.at !== null && made && x.at < made) { del.push(i + 1); out.gone.push(hnLoose_(r[c.hn])); continue; }
    const note = String(r[c.note] == null ? '' : r[c.note]), m = /(?:^| · )แพทย์: ([^·]+?)\s*$/.exec(note);
    if (m && !String(r[c.doc] == null ? '' : r[c.doc]).trim()) {
      const code = regDocCode_(m[1], cfg);
      if (code) { docs[i - 1] = [code]; notes[i - 1] = [note.slice(0, m.index)]; out.docs++; }
    }
  }
  out.removed = del.length;
  if (dry) return out;   // API 97: ดูก่อนว่ามีอะไรต้องทำ (นอกล็อก)
  if (out.docs || del.length) markDirty_('reg');
  if (out.docs) {
    sh.getRange(2, c.doc + 1, docs.length, 1).setNumberFormat('@').setValues(docs);
    sh.getRange(2, c.note + 1, notes.length, 1).setNumberFormat('@').setValues(notes);
  }
  for (let j = del.length - 1; j >= 0;) {   // ลบจากล่างขึ้นบน ทีละช่วงที่ติดกัน
    let k = j;
    while (k > 0 && del[k - 1] === del[k] - 1) k--;
    sh.deleteRows(del[k], j - k + 1);
    j = k - 1;
  }
  out.removed = del.length;
  return out;
}
function regDriveStatus_() {
  try { const v = JSON.parse(propRead_(REG_DRIVE_PROP) || 'null'); if (v) { delete v.files; delete v.sig; } return v; } catch (e) { return null; }
}
// แอดมิน: ตรวจโฟลเดอร์ก่อนบันทึกการตั้งค่า · คืนรายชื่อไฟล์ หัวคอลัมน์ของไฟล์ล่าสุด ช่องที่เดาให้ และค่าของคอลัมน์ตัวกรอง (ไม่ส่งข้อมูลผู้ป่วย)
function regDriveCheck(set, token) {
  const u = who_(token);
  if (!u.isAdmin && !(u.sub && u.sub.indexOf('tabs') >= 0)) throw new Error('ตั้งค่าการดึงจาก Google Drive ได้เฉพาะแอดมิน');
  set = set && typeof set === 'object' ? set : {};
  const files = regDriveFiles_(regDriveFolder_(set.url));
  if (!files.length) return { files: [], headers: [], guess: {}, filterVals: [], msg: 'ไม่พบไฟล์ .xlsx / .xls / Google Sheets / .csv ในโฟลเดอร์นี้' + (files.others.length ? ' (มีแต่ไฟล์ที่อ่านไม่ได้: ' + files.others.slice(0, 5).join(', ') + ')' : '') };
  let rows;
  try { rows = regDriveRows_(files[0]); } catch (e) { throw new Error('อ่านไฟล์ ' + files[0].getName() + ' ไม่ได้: ' + e.message); }
  const map = set.map && typeof set.map === 'object' ? set.map : {}, hi = regDriveHead_(rows, map.hn);
  const head = hi < 0 ? (rows[0] || []) : rows[hi], guess = regDriveGuess_(head);
  const fcPick = String((set.filter && set.filter.col) || ''), fcName = fcPick === '-' ? '' : fcPick || guess.filterCol || '', fc = head.indexOf(fcName), mapped = k => String((k in map ? map[k] : guess[k]) || '');
  const privacy = ['hn', 'name'].some(k => mapped(k) === fcName);   // ไม่ส่งค่าของคอลัมน์ HN / ชื่อ
  const vals = {};
  if (fc >= 0 && !privacy) rows.slice(hi + 1).forEach(r => { const v = String(r[fc] || '').trim(); if (v) vals[v] = (vals[v] || 0) + 1; });
  const filterVals = Object.keys(vals).length <= 40 ? Object.keys(vals).sort((a, b) => vals[b] - vals[a]).map(v => ({ v: v, n: vals[v] })) : [];
  // แพทย์ในไฟล์ (ไม่ใช่ข้อมูลผู้ป่วย) กับรหัสที่จับคู่ได้ใน ตั้งค่า → แพทย์ · ไม่ตรง = ลงทะเบียนโดยไม่มีแพทย์ (ชื่อแพทย์ไปอยู่ใน Note)
  const dc = head.indexOf(mapped('doc')), docs = {}, cfg = readConfig_(ss_()) || {};
  if (dc >= 0 && [mapped('hn'), mapped('name')].indexOf(head[dc]) < 0) rows.slice(hi + 1).forEach(r => { const v = String(r[dc] || '').trim(); if (v) docs[v] = (docs[v] || 0) + 1; });
  const docList = Object.keys(docs).length <= 60 ? Object.keys(docs).sort((a, b) => docs[b] - docs[a]).map(v => ({ v: v, n: docs[v], code: regDocCode_(v, cfg) })) : [];
  return { files: files.slice(0, 30).map(f => ({ name: f.getName(), at: f.getLastUpdated().toISOString() })), nFiles: files.length, headers: head.filter(Boolean), headRow: hi + 1, rows: Math.max(0, rows.length - hi - 1), guess: guess,
    filterCol: fcName, filterVals: filterVals, filterMany: Object.keys(vals).length > 40, filterPrivate: privacy, docs: docList };
}
/**
 * ดึงผู้ป่วยจากโฟลเดอร์ (ผู้ที่บันทึกในแถบลงทะเบียนได้) · force = กดปุ่ม "ดึงตอนนี้" (ไม่ต้องเปิดดึงอัตโนมัติ · อ่านไฟล์ที่ดึงแล้วอีกรอบด้วย)
 * ไม่ force: ดึงเมื่อเปิดดึงอัตโนมัติ และดึงครั้งก่อนเกินรอบที่ตั้ง (every นาที) · คืน { at, added, skipped, filtered, read, nFiles, err }
 */
function regDrivePull(force, token) {
  const u = requireEdit_(token, EDIT_VIEWS.reg), ss = ss_();
  return regDriveSync_(ss, readConfig_(ss) || {}, !!force, String(u.name || u.username || u.me || ''));
}
function regDriveSync_(ss, cfg, force, by) {
  const d = (cfg.reg && cfg.reg.drive) || {}, props = PropertiesService.getScriptProperties();
  const load = () => { try { return JSON.parse(props.getProperty(REG_DRIVE_PROP) || 'null') || { files: {} }; } catch (e) { return { files: {} }; } };
  const out = x => { const y = JSON.parse(JSON.stringify(x)); delete y.files; delete y.sig; return y; };
  if (!d.url) { if (force) throw new Error('ยังไม่ได้ตั้งลิงก์โฟลเดอร์ (ตั้งค่า → ลงทะเบียน → ดึงจาก Google Drive)'); return out(load()); }
  const due = st => force || (d.on && !(st.at && Date.now() - Date.parse(st.at) < Math.max(5, +d.every || 60) * 60000 - 30000));
  if (!due(load())) return out(load());
  // API 97: อ่านโฟลเดอร์ ไฟล์ และ HN ทั้งระบบ (ช้า: หลายวินาที) ทำนอกล็อกบันทึก · เดิมถือล็อกตลอด = ทุกคนที่กดบันทึกช่วงนั้นต้องรอ
  // กันดึงซ้อนกันด้วยธงในแคช (5 นาที) · ล็อกเฉพาะตอนเขียนลงแถบลงทะเบียน (และเฉพาะเมื่อมีอะไรต้องเขียน)
  const BUSY = 'regDrive_busy';
  let cache = null, busy = null;
  try { cache = CacheService.getScriptCache(); busy = cache.get(BUSY); } catch (e) { cache = null; busy = null; }   // แคชใช้ไม่ได้: ดึงต่อโดยไม่มีธง
  if (busy) { if (force) throw new Error('กำลังดึงจาก Google Drive อยู่ (เริ่มเมื่อไม่ถึง 5 นาทีที่แล้ว) · รอสักครู่แล้วลองใหม่'); return out(load()); }
  try { if (cache) cache.put(BUSY, '1', 300); } catch (e) { /* แคชใช้ไม่ได้: ดึงต่อ */ }
  try {
    let st = load();
    if (!due(st)) return out(st);   // อีกคนเพิ่งดึงเสร็จ
    // เปลี่ยนโฟลเดอร์ คอลัมน์ หรือตัวกรอง = อ่านทุกไฟล์ใหม่ (แถวที่เคยไม่ตรงตัวกรองอาจตรงแล้ว)
    const now = new Date().toISOString(), sig = JSON.stringify([d.url, d.map || {}, d.filter || {}]), all = force || st.sig !== sig, seen = all ? {} : Object.assign({}, st.files || {});
    try {
      // ---- นอกล็อก: รายชื่อไฟล์ · อ่านไฟล์ที่เปลี่ยน · HN ที่มีในระบบ ----
      const files = regDriveFiles_(regDriveFolder_(d.url)), errs = [], gots = [];
      if (!files.length) errs.push('ไม่พบไฟล์ .xlsx / .xls / .csv / Google ชีต ในโฟลเดอร์' + (files.others.length ? ' (มีแต่ไฟล์ที่อ่านไม่ได้: ' + files.others.slice(0, 5).join(', ') + ')' : ''));
      else if (files.others.length) errs.push('ไฟล์ชนิดที่อ่านไม่ได้ (ข้าม): ' + files.others.slice(0, 5).join(', ') + (files.others.length > 5 ? ' …' : '') + ' · บันทึกเป็น .xlsx หรือ Google ชีต');
      let skipped = 0, inSys = 0, filtered = 0, read = 0, rows = 0;
      files.forEach(f => {
        const id = f.getId(), mod = f.getLastUpdated().toISOString();
        if (!all && seen[id] === mod) return;   // ไฟล์ไม่เปลี่ยนตั้งแต่ดึงครั้งก่อน
        read++;
        let got;
        try { got = regDriveRecs_(regDriveRows_(f), cfg, d); } catch (e) { errs.push(f.getName() + ': อ่านไฟล์ไม่ได้ (' + e.message + ')'); return; }
        if (got.err) { errs.push(f.getName() + ': ' + got.err); return; }
        filtered += got.filtered;
        rows += got.recs.length + got.filtered;
        if (!got.recs.length && !got.filtered) errs.push(f.getName() + ': ไม่มีแถวที่มี HN ใต้หัวตาราง');
        gots.push({ name: f.getName(), recs: got.recs });
        seen[id] = mod;
      });
      const seenHn = hnSeen_(ss), arch = regArchHns_(ss), need = regDriveTidy_(ss, cfg, seenHn, true);   // need = มีแถวต้องเก็บกวาดไหม (ยังไม่เขียน)
      const have = {}, add = [], back = {};
      Object.keys(seenHn).forEach(k => { have[k] = seenHn[k].t; });
      need.gone.forEach(k => { have[k] = 'other'; });   // จะลบออกจากแถบลงทะเบียน: ยังมีในแถบอื่น
      gots.forEach(g => g.recs.forEach(r => {
        const k = hnLoose_(r.hn);
        if (have[k] && have[k] !== 'reg' && have[k] !== 'drive' && arch[k]) { back[k] = 1; have[k] = 'reg'; return; }
        if (have[k]) { skipped++; if (have[k] !== 'reg' && have[k] !== 'drive') inSys++; return; }   // HN มีในระบบแล้ว (inSys = ในแถบอื่น ยังไม่ได้ลงทะเบียน)
        have[k] = 'drive';
        add.push(Object.assign(r, { id: Utilities.getUuid(), by: ('Google Drive · ' + g.name).slice(0, 120), created: now, updated: '' }));
      }));
      // ---- ในล็อก (สั้น): เฉพาะเมื่อมีแถวใหม่ / ย้ายกลับ / เก็บกวาด · HN ที่มีคนลงทะเบียนระหว่างอ่านไฟล์ = ไม่เพิ่มซ้ำ ----
      let tidy = { removed: 0, docs: 0, gone: [] }, restored = 0, added = 0;
      if (add.length || Object.keys(back).length || need.removed || need.docs) {
        withLock_(() => {
          if (need.removed || need.docs) tidy = regDriveTidy_(ss, cfg, seenHn);
          const nowHn = add.length ? sheetHns_(ss, 'reg') : {}, fresh = add.filter(r => !nowHn[hnLoose_(r.hn)]);
          skipped += add.length - fresh.length;
          added = fresh.length;
          if (fresh.length) appendNew_(ss, 'reg', fresh);
          restored = Object.keys(back).length ? regMoveBack_(ss, r => back[hnLoose_(r.hn)]).length : 0;
        });
      }
      const keep = {};   // จำเฉพาะไฟล์ที่ยังอยู่ในโฟลเดอร์ (ล่าสุด 100 ไฟล์ · Script property เก็บได้ราว 9 KB)
      files.slice(0, 100).forEach(f => { if (seen[f.getId()]) keep[f.getId()] = seen[f.getId()]; });
      st = { at: now, by: by, added: added, skipped: skipped, inSys: inSys, removed: tidy.removed, docFix: tidy.docs, filtered: filtered, read: read, rows: rows, restored: restored, nFiles: files.length, files: keep, sig: sig, err: errs.join(' · ').slice(0, 400) };
    } catch (e) {
      st = { at: now, by: by, added: 0, skipped: 0, filtered: 0, read: 0, nFiles: 0, files: st.files || {}, sig: st.sig, err: String(e.message || e).slice(0, 400) };
    }
    propSave_(REG_DRIVE_PROP, JSON.stringify(st));
    return out(st);
  } finally { try { if (cache) cache.remove(BUSY); } catch (e) { /* หมดอายุเองใน 5 นาที */ } }
}
// HN ทั้งหมดของตาราง (อ่านคอลัมน์ HN คอลัมน์เดียว) → { hn แบบหลวม: true }
function sheetHns_(ss, table) {
  const sh = sheet_(ss, TABLES[table].sheet), o = {};
  if (!sh || sh.getLastRow() < 2) return o;
  const c = headerOf_(sh).indexOf((TABLES[table].fields.filter(f => f[0] === 'hn')[0] || [])[1]);
  if (c < 0) return o;
  sh.getRange(2, c + 1, sh.getLastRow() - 1, 1).getValues().forEach(r => { const k = hnLoose_(r[0]); if (k) o[k] = true; });
  return o;
}

function regSave(rec, pin, token) {
  const u = requireEdit_(token, EDIT_VIEWS.reg);
  rec = rec && typeof rec === 'object' ? rec : {};
  const cut = (v, n) => String(v == null ? '' : v).trim().slice(0, n);
  const cfg = readConfig_(ss_()) || {}, form = (cfg.reg && cfg.reg.form) || {};
  const miss = [['hn', 'HN'], ['title', 'คำนำหน้า'], ['name', 'ชื่อ-สกุล']].filter(f => (form[f[0]] || 'req') === 'req' && !cut(rec[f[0]], 200)).map(f => f[1]);
  if (miss.length) throw new Error('กรอก ' + miss.join(' '));
  if (!cut(rec.hn, 40) && !cut(rec.name, 200)) throw new Error('กรอก HN หรือชื่อ-สกุล');
  const birth = cut(rec.birth, 10);
  if (birth && !/^\d{4}-\d{2}-\d{2}$/.test(birth)) throw new Error('วันเกิดไม่ถูกต้อง');
  [['consult', 'วันที่รับ Consult'], ['visit', 'วันที่นัดมา']].forEach(f => { const v = cut(rec[f[0]], 10); if (v && !/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new Error(f[1] + ' ไม่ถูกต้อง'); });
  // รุ่น 2026-11-10.3 (เร็วขึ้น): ไม่อ่านทั้งตาราง · id และ HN อ่านพร้อมกันครั้งเดียว · PIN ตรวจในล็อก (รู้แถวแล้ว) · ที่เก็บถาวรดูคอลัมน์ HN ก่อน (ย้ายเฉพาะเมื่อพบ)
  return withLock_(() => {
    const ss = ss_(), sh = tableSheet_(ss, 'reg'), header = headerOf_(sh);
    const id = cut(rec.id, 80), key = hnLoose_(cut(rec.hn, 40)), look = regLookup_(sh, header, id, key), row = look.row;   // 204: hnLoose_ (999-300004 = 0999300004 = 999300004) แบบเดียวกับ Drive / ที่เก็บถาวร
    pinChange_(u, pin, !!row);   // แก้รายการเดิม = ต้องใส่ PIN · ลงทะเบียนใหม่ไม่ต้อง
    const dup = look.dupRow ? regRowAt_(ss, sh, header, look.dupRow) : null;
    if (dup) throw new Error('HN ' + cut(rec.hn, 40) + ' ลงทะเบียนแล้ว (' + regName_(dup) + ')');
    if (!row && key && regArchHas_(ss, key)) {   // HN อยู่ในที่เก็บถาวร: ย้ายกลับ แล้วบันทึกทับรายการนั้น (ไม่สร้างซ้ำ)
      const back = regMoveBack_(ss, x => hnLoose_(x.hn) === key);
      if (back.length) return regSaveInto_(ss, back[0], rec, cut, u);
    }
    const set = regSetOf_(rec, cut);
    if (row && !ptAdmin_(u)) ptLock_(u, regRowAt_(ss, sh, header, row), set, ['hn', 'title', 'name']);   // API 213 (HA1)
    const now = new Date().toISOString();
    if (row) set.updated = now;
    else Object.assign(set, { id: id || Utilities.getUuid(), by: String(u.name || u.username || u.me || ''), created: now, updated: '' });
    const at = row || sh.getLastRow() + 1;
    writeFields_(sh, at, header, TABLES.reg.fields.filter(f => f[0] in set), set);
    if (row) return regRowAt_(ss, sh, header, at);
    const out = {};   // รายการใหม่: รู้ทุกช่องแล้ว ไม่ต้องอ่านกลับ
    TABLES.reg.fields.forEach(f => { out[f[0]] = ''; });
    return Object.assign(out, set);
  });
}
// แถวของ id และแถวอื่นที่มี HN เดียวกัน: อ่านสองคอลัมน์ครั้งเดียว · ไม่พบ = 0
function regLookup_(sh, header, id, key) {
  const n = sh.getLastRow() - 1, ic = header.indexOf('id'), hc = header.indexOf('HN'), out = { row: 0, dupRow: 0 };
  const cols = [ic, hc].filter(c => c >= 0);
  if (n < 1 || !cols.length || (!id && !key)) return out;
  const c0 = Math.min.apply(null, cols), v = sh.getRange(2, c0 + 1, n, Math.max.apply(null, cols) - c0 + 1).getValues();
  if (id && ic >= 0) for (let i = 0; i < n; i++) if (String(v[i][ic - c0]) === id) { out.row = i + 2; break; }
  if (key && hc >= 0) for (let i = 0; i < n; i++) if (i + 2 !== out.row && hnLoose_(v[i][hc - c0]) === key) { out.dupRow = i + 2; break; }
  return out;
}
// HN นี้อยู่ในที่เก็บถาวรไหม: อ่านเฉพาะคอลัมน์ HN
function regArchHas_(ss, key) {
  const sh = sheet_(ss, TABLES.regArch.sheet);
  if (!sh || sh.getLastRow() < 2) return false;
  const c = headerOf_(sh).indexOf('HN');
  return c >= 0 && sh.getRange(2, c + 1, sh.getLastRow() - 1, 1).getValues().some(r => hnLoose_(r[0]) === key);
}
// แถวที่มี HN นี้ (ไม่นับแถว skipRow) · อ่านเฉพาะคอลัมน์ HN · ไม่พบ = 0
function regFindHn_(sh, header, key, skipRow) {
  const c = header.indexOf('HN'), n = sh.getLastRow() - 1;
  if (c < 0 || n < 1) return 0;
  const v = sh.getRange(2, c + 1, n, 1).getValues();
  for (let i = 0; i < n; i++) if (i + 2 !== skipRow && hnLoose_(v[i][0]) === key) return i + 2;
  return 0;
}
// หนึ่งแถวของแถบลงทะเบียน (เลขแถวในชีต) → รายการ · ชื่อว่าง (ชีตรุ่นเก่าที่แยกชื่อ/สกุล) = ต่อจากคอลัมน์ชื่อ สกุล
function regRowAt_(ss, sh, header, row) {
  const v = sh.getRange(row, 1, 1, header.length).getValues()[0], r = rowConv_(TABLES.reg, header, tz_(ss)).conv(v);
  if (!r.name) r.name = [header.indexOf('ชื่อ'), header.indexOf('สกุล')].filter(i => i >= 0).map(i => String(v[i]).trim()).filter(Boolean).join(' ');
  return r;
}

function regSaveInto_(ss, id, rec, cut, u) {
  const sh = tableSheet_(ss, 'reg'), header = headerOf_(sh), row = findRow_(sh, header.indexOf('id') + 1, id), set = regSetOf_(rec, cut);
  // API 213 (HA1): HN ที่เคยลงทะเบียน (ย้ายกลับจากที่เก็บถาวรแล้ว) · ชื่อ / คำนำหน้าที่กรอกไม่ตรงทะเบียนเดิม = แอดมินเท่านั้น
  if (row && u && !ptAdmin_(u)) ptLock_(u, regRowAt_(ss, sh, header, row), set, ['title', 'name'], 'HN ' + String(set.hn || '') + ' เคยลงทะเบียนไว้แล้ว (ย้ายกลับมาที่แถบลงทะเบียนแล้ว · เปิดรายการนั้นเพื่อแก้ช่องอื่น)');
  set.updated = new Date().toISOString();
  if (row) writeFields_(sh, row, header, TABLES.reg.fields.filter(f => f[0] in set), set);
  return row ? regRowAt_(ss, sh, header, row) : null;
}

/* ---------- ที่เก็บถาวรของแถบลงทะเบียน (ตั้งค่า → ลงทะเบียน: reg.archiveYears · 0 = ไม่ย้าย · ไม่ตั้ง = 3 ปี) ---------- */
// วันละครั้ง (เปิดหน้าเว็บ / ตัวตั้งเวลา): ลงทะเบียนหรือแก้ล่าสุดเกิน N ปี และ HN ไม่มีรายการในแถบอื่น (เคส CT-SIM นัด นัดใส่แร่ Vac-Lok กิจกรรม) ตั้งแต่นั้น
// = ย้ายไปแท็บ RegistryArchive · หน้าเว็บโหลดเฉพาะแท็บ Registry (เร็วขึ้นเมื่อผู้ป่วยหลายพันคน) · ค้นที่เก็บถาวรได้ (regFind) · ใช้อีก = ย้ายกลับ
const REG_ARCH_PROP = 'regArch';
const regArchYears_ = cfg => { const y = cfg && cfg.reg && cfg.reg.archiveYears; return y === 0 || y === '0' ? 0 : [1, 2, 3, 5].indexOf(+y) >= 0 ? +y : 3; };
// ผู้ป่วยที่ดึงจาก Google Drive แล้วไม่เคยมีรายการในแถบอื่นเลย (ไม่มีนัด เคส CT-SIM ฯลฯ): ย้ายเมื่อดึงมา/แก้ล่าสุดเกิน N เดือน (0 = ใช้กติกาปกติ · ไม่ตั้ง = 6 เดือน)
const regArchDriveMonths_ = cfg => { const m = cfg && cfg.reg && cfg.reg.archiveDriveMonths; return m === 0 || m === '0' ? 0 : [1, 3, 6, 12].indexOf(+m) >= 0 ? +m : 6; };
function regArchStatus_() { try { return JSON.parse(propRead_(pk_(REG_ARCH_PROP)) || 'null'); } catch (e) { return null; } }
// HN → วันล่าสุดที่มีรายการในแถบอื่น (yyyy-MM-dd · วันที่ของรายการ / Start RT / วันทำ CT / Created)
function hnLatest_(ss) {
  const out = {}, skip = ['reg', 'regArch', 'spq', 'ptreq'];
  Object.keys(TABLES).filter(t => skip.indexOf(t) < 0).forEach(t => {
    const def = TABLES[t], head = k => (def.fields.filter(x => x[0] === k)[0] || [])[1];
    if (!head('hn')) return;
    const sh = sheet_(ss, def.sheet);
    if (!sh || sh.getLastRow() < 2) return;
    const hdr = headerOf_(sh), n = sh.getLastRow() - 1, tz = tz_(ss);
    const cols = ['hn', 'date', 'sim', 'ct', 'in', 'created', 'updated'].map(k => (head(k) ? hdr.indexOf(head(k)) : -1));
    if (cols[0] < 0) return;
    const data = cols.map(c => (c < 0 ? null : sh.getRange(2, c + 1, n, 1).getValues()));
    for (let i = 0; i < n; i++) {
      const k = hnLoose_(data[0][i][0]);
      if (!k) continue;
      for (let j = 1; j < data.length; j++) {
        if (!data[j]) continue;
        const v = cellText_(data[j][i][0], tz).slice(0, 10);
        if (/^\d{4}-\d{2}-\d{2}$/.test(v) && (!out[k] || v > out[k])) out[k] = v;
      }
    }
  });
  return out;
}
function regArchHns_(ss) { const sh = sheet_(ss, TABLES.regArch.sheet), o = {}; if (!sh || sh.getLastRow() < 2) return o; const c = headerOf_(sh).indexOf('HN'); if (c < 0) return o; sh.getRange(2, c + 1, sh.getLastRow() - 1, 1).getValues().forEach(r => { const k = hnLoose_(r[0]); if (k) o[k] = true; }); return o; }
// ลบแถว (เลขแถวในชีต) จากล่างขึ้นบน ทีละช่วงที่ติดกัน
function deleteRowsAt_(sh, rows) {
  const del = rows.slice().sort((a, b) => a - b);
  for (let j = del.length - 1; j >= 0;) {
    let k = j;
    while (k > 0 && del[k - 1] === del[k] - 1) k--;
    sh.deleteRows(del[k], j - k + 1);
    j = k - 1;
  }
}
// ย้ายแถวระหว่าง Registry กับ RegistryArchive ตามหัวคอลัมน์ของชีตปลายทาง (extra = ค่าที่ใส่เพิ่มตามหัวคอลัมน์)
function regMoveRows_(ss, from, to, pick, extra) {
  const src = sheet_(ss, TABLES[from].sheet), tz = tz_(ss);
  if (!src || src.getLastRow() < 2) return [];
  const sh = headerOf_(src), values = src.getRange(2, 1, src.getLastRow() - 1, sh.length).getValues(), idc = sh.indexOf('id'), cv = rowConv_(TABLES[from], sh, tz), take = [], ids = [];
  values.forEach((r, i) => { if (String(r[idc]).trim() && pick(cv.conv(r))) { take.push(i); ids.push(String(r[idc]).trim()); } });
  if (!take.length) return [];   // ไม่มีแถวที่ย้าย: ไม่เปลี่ยนรุ่นของตาราง
  markDirty_(from);
  const dst = tableSheet_(ss, to), dh = headerOf_(dst);
  const rows = take.map(i => dh.map(h => (extra && h in extra ? extra[h] : sh.indexOf(h) >= 0 ? safeText_(cellText_(values[i][sh.indexOf(h)], tz)) : '')));
  dst.getRange(dst.getLastRow() + 1, 1, rows.length, dh.length).setNumberFormat('@').setValues(rows);
  deleteRowsAt_(src, take.map(i => i + 2));
  return ids;
}
// ที่เก็บถาวร → แถบลงทะเบียน (Updated = ตอนนี้ ไม่ย้ายกลับไปอีกจนครบ N ปี) · คืนรหัสที่ย้าย · HN ที่ลงทะเบียนอยู่แล้วไม่ย้าย (ลบออกจากที่เก็บ)
function regMoveBack_(ss, pick) {
  const active = {};
  regRows_(ss).forEach(r => { const k = hnLoose_(r.hn); if (k) active[k] = true; });
  const dupIds = [];
  const ids = regMoveRows_(ss, 'regArch', 'reg', r => { if (!pick(r)) return false; if (hnLoose_(r.hn) && active[hnLoose_(r.hn)]) { dupIds.push(r.id); return false; } active[hnLoose_(r.hn)] = true; return true; }, { Updated: new Date().toISOString() });
  if (dupIds.length) { const sh = tableSheet_(ss, 'regArch'), c = headerOf_(sh).indexOf('id') + 1; deleteRowsAt_(sh, dupIds.map(id => findRow_(sh, c, id)).filter(Boolean)); }
  return ids;
}
// วันละครั้ง (force = ปุ่ม "ย้ายตอนนี้"): ย้ายผู้ป่วยเก่าเข้าที่เก็บถาวร · ล็อกไม่ว่าง = ข้าม (ครั้งหน้า) · สถานะใน Script property regArch
function regArchive_(ss, cfg, force) {
  const years = regArchYears_(cfg), months = regArchDriveMonths_(cfg), last = regArchStatus_() || {}, td = today_(ss);
  if ((!years && !months) || (!force && last.day === td)) return last;
  const res = { day: td, at: new Date().toISOString(), years: years, months: months, moved: 0, drive: 0, total: last.total || 0, error: '' };
  try {
    // API 97: หาแถวที่ต้องย้าย (อ่านหลายแถบ: ช้า) นอกล็อกบันทึก · ล็อกเฉพาะวันที่มีแถวต้องย้ายจริง (เดิมถือล็อกทุกเช้า)
    const sh = sheet_(ss, TABLES.reg.sheet);
    if (sh && sh.getLastRow() > 1) {
      const tz = tz_(ss), latest = hnLatest_(ss);
      const cutY = years ? Utilities.formatDate(new Date(Date.now() - years * 365.25 * 864e5), tz, 'yyyy-MM-dd') : '';
      const cutM = months ? Utilities.formatDate(new Date(Date.now() - months * 30.44 * 864e5), tz, 'yyyy-MM-dd') : '';
      const kind = r => {   // 'y' = เก่าเกินจำนวนปี · 'm' = ดึงจาก Drive แล้วไม่เคยใช้ · '' = ไม่ย้าย
        const at = [String(r.created).slice(0, 10), String(r.updated).slice(0, 10)].filter(v => /^\d{4}-\d{2}-\d{2}$/.test(v)).sort().pop();   // ลงทะเบียน / แก้ / ย้ายกลับ ล่าสุด
        const k = hnLoose_(r.hn), used = !!(k && latest[k]);
        if (!at || !String(r.name).trim()) return '';   // ชื่อว่าง (ชีตรุ่นเก่าที่แยกชื่อ/สกุล) ไม่ย้าย
        if (cutY && at < cutY && !(used && latest[k] >= cutY)) return 'y';
        if (cutM && at < cutM && !used && String(r.by).indexOf('Google Drive') === 0) return 'm';
        return '';
      };
      if (readTable_(ss, 'reg').some(r => kind(r))) {
        if (!force) {   // เปิดหน้าเว็บ: ไม่รอคนที่กำลังบันทึก (ลองใหม่ครั้งหน้า)
          const lock = LockService.getScriptLock();
          if (!lock.tryLock(500)) return last;
          lock.releaseLock();
        }
        withLock_(() => {
          res.moved = regMoveRows_(ss, 'reg', 'regArch', r => { const k = kind(r); if (k === 'm') res.drive++; return !!k; }, { 'ย้ายเข้าที่เก็บเมื่อ': res.at }).length;
        });
      }
    }
    const ah = sheet_(ss, TABLES.regArch.sheet);
    res.total = ah ? Math.max(0, ah.getLastRow() - 1) : 0;
  } catch (e) { res.error = String(e.message || e).slice(0, 200); }
  try { propSave_(pk_(REG_ARCH_PROP), JSON.stringify(res)); } catch (e) { /* ครั้งหน้า */ }
  return res;
}
// แอดมิน: ย้ายตอนนี้ (หลังเปลี่ยนจำนวนปี)
function regArchiveNow(token) {
  const u = who_(token);
  if (!u.isAdmin && !(u.sub && u.sub.indexOf('tabs') >= 0)) throw new Error('ย้ายเข้าที่เก็บถาวรได้เฉพาะแอดมิน');
  const ss = ss_();
  return regArchive_(ss, readConfig_(ss) || {}, true);
}
// ค้นในที่เก็บถาวร: HN ขึ้นต้นด้วยที่พิมพ์ หรือมีทุกคำ (ชื่อ แพทย์ Diag Note) · ล่าสุดก่อน ไม่เกิน 30 คน
function regFind(q, token) {
  const ss = ss_(), cfg = readConfig_(ss), u = who_(token, ss, cfg);
  if (!guestNeeds_(u, cfg).reg) throw new Error('ไม่มีสิทธิ์ดูผู้ป่วยที่ลงทะเบียน');
  q = String(q == null ? '' : q).trim().slice(0, 100);
  const words = q.toLowerCase().split(/\s+/).filter(Boolean), k = hnLoose_(q);
  if (!words.length) return { rows: [], total: 0 };
  const hit = readTable_(ss, 'regArch').filter(r => (k && /\d/.test(k) && hnLoose_(r.hn).indexOf(k) === 0) || words.every(w => [r.hn, r.title, r.name, r.doc, r.icd, r.dx, r.note].join(' ').toLowerCase().indexOf(w) >= 0));
  hit.sort((a, b) => String(b.created).localeCompare(String(a.created)));
  return { rows: hit.slice(0, 30), total: hit.length };
}
// ใช้ผู้ป่วยในที่เก็บถาวรอีกครั้ง (แก้ไข ลงนัด นัดใส่แร่): ย้ายกลับแถบลงทะเบียน · คืนรายการ
function regRestore(id, token) {
  requireEdit_(token, EDIT_VIEWS.reg.concat(EDIT_VIEWS.appt, EDIT_VIEWS.bq));
  id = String(id == null ? '' : id).trim();
  return withLock_(() => {
    const ss = ss_(), ah = sheet_(ss, TABLES.regArch.sheet);
    const row = ah ? readTable_(ss, 'regArch').filter(x => x.id === id)[0] : null;
    if (!row) { const cur = regRows_(ss).filter(x => x.id === id)[0]; if (cur) return cur; throw new Error('ไม่พบผู้ป่วยนี้ในที่เก็บถาวร (อาจถูกย้ายกลับไปแล้ว) โหลดหน้าใหม่แล้วลองอีกครั้ง'); }
    regMoveBack_(ss, x => x.id === id);
    const k = hnLoose_(row.hn), all = regRows_(ss);
    return all.filter(x => x.id === id)[0] || all.filter(x => k && hnLoose_(x.hn) === k)[0];
  });
}

// ลบผู้ป่วยในแถบลงทะเบียน ยืนยันด้วยรหัส PIN (นัดของผู้ป่วยไม่ถูกลบ) · คืน true เมื่อลบแล้ว
function regRemove(id, pin, token) {
  const u = requireEdit_(token, EDIT_VIEWS.reg);
  pinChange_(u, pin, true);
  return withLock_(() => {
    const sh = tableSheet_(ss_(), 'reg'), row = findRow_(sh, headerOf_(sh).indexOf('id') + 1, id);
    if (row) delRow_(sh, row);
    return !!row;
  });
}

/**
 * แถบลงนัด: เพิ่มหรือแก้นัดทำ CT-Sim ยืนยันด้วยรหัส PIN (ตั้งค่า → รหัส PIN: ลงนัด)
 * rec = ช่องใน APPT_FIELDS (date = วันนัด CT-Sim หรือ 'on call', cm = CM / Non-CM, special = เทคนิคพิเศษ, dpf/fx/rx/freq = Prescription, sim = Start RT,
 *   order = ใบสั่ง CT Sim ส่วนที่เหลือ เป็น JSON: อายุ เพศ Examination Part ท่า Contrast Lab Immobilization ขอบเขตการสแกน)
 * id ที่ยังไม่มี = เพิ่มใหม่ · การลง CT-SIM (took) เปลี่ยนได้ทาง ctSave / apptMark / ctRemove เท่านั้น · คืนรายการหลังบันทึก
 */
const APPT_FIELDS = ['date', 'hn', 'name', 'cm', 'special', 'dpf', 'fx', 'rx', 'freq', 'sim', 'ct', 'room', 'doc', 'icd', 'dx', 'note', 'order'];
function apptSave(rec, pin, token) {
  // API 69: แถบ CT-SIM แก้ CT Order ที่มีอยู่แล้วได้ · ลงนัดใหม่ = ตำแหน่งที่บันทึกในแถบ CT Order / Consult ได้
  const u = requireEdit_(token, EDIT_VIEWS.appt.concat(EDIT_VIEWS.ctsim));
  rec = rec && typeof rec === 'object' ? rec : {};
  const cfg0 = readConfig_(ss_()) || {}, ctOnly = u.via !== 'google' && !EDIT_VIEWS.appt.some(v => userAccess_(cfg0, v, u) === 'edit');
  const cut = (v, n) => String(v == null ? '' : v).trim().slice(0, n);
  const isDate = v => /^\d{4}-\d{2}-\d{2}$/.test(v);
  if (!cut(rec.hn, 40)) throw new Error('กรอก HN');
  const date = cut(rec.date, 10);
  if (!isDate(date) && date !== 'on call' && date !== 'no ct') throw new Error('วันนัด CT-Sim ไม่ถูกต้อง');   // API 190: no ct = ไม่ทำ CT-Sim
  const sim = cut(rec.sim, 10);
  if (sim && sim !== 'on call' && !isDate(sim)) throw new Error('วันที่ Start RT ไม่ถูกต้อง');
  const order = String(rec.order == null ? '' : rec.order);
  if (order) {
    if (order.length > 20000) throw new Error('ข้อมูลใบสั่ง CT Sim ยาวเกินไป');
    let o;
    try { o = JSON.parse(order); } catch (e) { throw new Error('ข้อมูลใบสั่ง CT Sim ไม่ถูกต้อง'); }
    if (!o || typeof o !== 'object' || Array.isArray(o)) throw new Error('ข้อมูลใบสั่ง CT Sim ไม่ถูกต้อง');
  }
  return withLock_(() => {
    const ss = ss_(), id = cut(rec.id, 80), x = openRow_(ss, 'appt', null, id), row = x.row;
    if (ctOnly && !row) throw new Error('แถบ CT-SIM แก้ได้เฉพาะ CT Order ที่มีอยู่แล้ว · ลงนัดใหม่ที่แถบ CT Order');
    // API 99: ห้ามลงนัดซ้ำ (นัดใหม่ หรือเปลี่ยน HN ของนัดเดิม) · ปิดได้ที่ ตั้งค่า → ลงนัด
    if (!row || hnKey_(x.cur.hn) !== hnKey_(rec.hn)) {
      const d = apptDup_(ss, cfg0, cut(rec.hn, 40), row ? id : '');
      if (d) throw new Error('ลงนัดซ้ำไม่ได้: HN ' + cut(rec.hn, 40) + ' มีนัดที่ยังไม่ได้ทำ CT อยู่แล้ว (นัด CT ' + (isDate(String(d.date)) ? d.date : 'On Call') + (d.room ? ' · ห้อง ' + d.room : '') + ') · เปิดนัดเดิมแล้วแก้วัน CT / ห้องฉายในนัดนั้น (หรือลบนัดเดิมก่อน)');
    }
    pinChange_(u, pin, !!row);
    const set = {};
    APPT_FIELDS.forEach(k => { set[k] = cut(rec[k], k === 'order' ? 20000 : k === 'note' || k === 'dx' ? 2000 : 200); });
    if (row) ptLock_(u, x.cur, set);   // API 213 (HA1)
    const now = new Date().toISOString();
    if (row) set.updated = now;
    else Object.assign(set, { id: id || Utilities.getUuid(), by: String(u.name || u.username || u.me || ''), created: now, updated: '' });
    return saveRow_(x, TABLES.appt.fields, set);   // เดิมอ่านทั้งตารางนัดกลับมาเพื่อคืนแถวเดียว
  });
}

// API 99: นัดของ HN นี้ที่ยังรอทำ CT (ไม่นับนัด except) · นัดล่าสุดของ HN (ไม่นับไม่มาทำ CT) ที่ยังไม่ได้ลง CT-SIM
// และยังไม่มีรายการ CT-SIM ของ HN นั้น (ไม่ใช่ CT ของ HDR / งานวิจัย) ที่ลงหลังนัด · เหมือน apDupOf / apDupBlock ในหน้าเว็บ · ปิดใน ตั้งค่า = null
// แถวของ HN ในตาราง แบบ readTable_ เฉพาะแถวนั้น · หาในคอลัมน์ HN ด้วย TextFinder (ไม่อ่านทั้งตาราง · ตารางหลายพันแถว) แล้วอ่านเฉพาะแถวที่ตรง
function rowsOfHn_(ss, table, hn) {
  const def = tableDef_(table), sh = sheet_(ss, def.sheet), k = hnKey_(hn);
  if (!sh || !k) return [];
  const last = sh.getLastRow(), header = headerOf_(sh), cv = rowConv_(def, header, tz_(ss));
  let hc = -1;
  def.fields.forEach((f, i) => { if (f[0] === 'hn') hc = cv.cols[i]; });
  if (last < 2 || hc < 0) return [];
  const col = sh.getRange(2, hc + 1, last - 1, 1);
  let rows = [];
  if (typeof col.createTextFinder === 'function') rows = col.createTextFinder(String(hn).trim()).matchEntireCell(true).findAll().map(c => c.getRow());
  else col.getValues().forEach((v, i) => { if (hnKey_(v[0]) === k) rows.push(i + 2); });
  const w = Math.max(1, header.length);
  return rows.map(r => cv.conv(sh.getRange(r, 1, 1, w).getValues()[0])).filter(x => hnKey_(x.hn) === k);
}
function apptDup_(ss, cfg, hn, except) {
  const v = cfg && cfg.appt ? cfg.appt.noDup : null;
  if (!(v == null || v === true || v === 'on')) return null;
  const k = hnKey_(hn);
  if (!k) return null;
  const mine = rowsOfHn_(ss, 'appt', hn).filter(a => String(a.id) !== String(except || '') && String(a.took || '') !== 'skip' && String(a.date || '') !== 'no ct');   // API 190: ไม่ทำ CT-Sim ไม่กันนัดใหม่
  if (!mine.length) return null;
  const last = mine.reduce((a, b) => (String(b.created) > String(a.created) || (String(b.created) === String(a.created) && String(b.id) > String(a.id)) ? b : a));
  if (String(last.took || '').trim()) return null;   // นัดล่าสุดลง CT-SIM แล้ว = นัดเก่าที่ค้างเป็นนัดซ้ำ ไม่กันนัดใหม่
  const cr = String(last.created || '');
  const done = cr && rowsOfHn_(ss, 'ctsim', hn).some(c => !String(c.hdr || '').trim() && !String(c.research || '').trim() && !String(c.img || '').trim() && String(c.created || '') >= cr);   // API 168: ตัดดูภาพไม่นับ
  return done ? null : last;
}

// ลบนัดในแถบลงนัด ยืนยันด้วยรหัส PIN (รายการ CT-SIM ที่ลงจากนัดนี้แล้วไม่ถูกลบ) · คืน true เมื่อลบแล้ว
// API 194: แอดมินลบรายการยกเลิก Course ที่ลงผิด (แถบ Nurse → ยกเลิก Course · ห้องตรวจ → Consult กลุ่มยกเลิก Course)
// rec = { appt: [นัด CT-Sim ที่ยกเลิกแล้ว], dq: [การแจกงานแพทย์ของนัดนั้น], ncall: [รายการแจ้งพยาบาลแบบยกเลิกนัด / ประวัติส่งกลับงานเดิม] }
// แอดมินหลักเท่านั้น · ใส่รหัส PIN ทุกครั้ง · ตรวจทุกแถวก่อน (ผิดแถวเดียว = ไม่ลบเลย) · ลบแล้วไปอยู่ถังขยะ (กู้คืนได้ 90 วัน)
// API 202: + cases (เคสที่ Cancel RT) · ctsim (รายการ CT-SIM ที่ Cancel Treatment หรือแจกเป็นเคสที่ลบพร้อมกันเท่านั้น) = Start RT / Hold RT ที่ยกเลิก Course ทั้ง course
//   นัดที่ลงเป็นรายการ CT-SIM ที่ลบพร้อมกันลบได้ · ทุกแถว (นัด / CT-SIM / เคส) ต้องเป็น HN เดียวกัน · Vac-Lok ของรายการ CT-SIM เหมือน ctRemove
// API 203: course ที่แจกงานให้ MP แล้ว = เก็บไว้ (นับ P4P ทุกอาชีพ) · ลบเคสได้เฉพาะผู้ป่วยที่เพิ่มในแถบห้องฉาย (how = direct)
//   รายการ CT-SIM ที่แจกเป็นเคสแล้ว (took = id เคส) ลบไม่ได้ · ลบได้เฉพาะที่ Cancel Treatment ก่อนแจกงาน (took = skip) หรือยังรอ MP แจก
// ไม่ใช้ฟังก์ชันย่อยที่มีชื่อระหว่างนี้กับ delRow_ (ถังขยะจำชื่อฟังก์ชันจาก stack = cxRemove)
function cxRemove(rec, pin, token) {
  const u = who_(token);
  if (!u.isAdmin) throw new Error('ลบรายการยกเลิก Course ได้เฉพาะแอดมิน');
  pinChange_(u, pin, true);
  rec = rec && typeof rec === 'object' ? rec : {};
  const plan = [];
  ['appt', 'dq', 'ncall', 'ctsim', 'cases'].forEach(t => {
    const seen = {};
    (Array.isArray(rec[t]) ? rec[t] : []).slice(0, 20).forEach(v => { const id = String(v == null ? '' : v).trim().slice(0, 120); if (id && !seen[id]) { seen[id] = 1; plan.push([t, id]); } });
  });
  if (!plan.length) throw new Error('ไม่มีรายการที่จะลบ');
  return withLock_(() => {
    const ss = ss_(), cfg = readConfig_(ss), out = { appt: [], dq: [], ncall: [] }, want = t => plan.filter(p => p[0] === t).map(p => p[1]);
    const pc = want('cases'), pt = want('ctsim'), deep = pc.length + pt.length > 0, hns = {};
    if (pt.length) out.ctsim = [];
    if (pc.length) out.cases = [];
    for (const p of plan) {
      const x = openRow_(ss, p[0], cfg, p[1]), cur = x.cur || {};
      if (!x.row) continue;
      if (p[0] === 'appt' && String(cur.took || '') !== 'skip' && pt.indexOf(String(cur.took || '')) < 0) throw new Error('ลบได้เฉพาะนัด CT-Sim ที่ยกเลิก Course แล้ว (นัดนี้ยังไม่ได้ยกเลิก)');
      if (p[0] === 'ncall' && !(String(cur.kind) === 'cx' || (String(cur.kind) === 'mv' && !String(cur.to || '') && String(cur.note || '').indexOf('Cancel Treatment') === 0))) throw new Error('ลบได้เฉพาะรายการแจ้งพยาบาลแบบยกเลิกนัด หรือประวัติส่งกลับงานเดิม');
      if (p[0] === 'cases' && String(cur.rt || '') !== 'cancel') throw new Error('ลบได้เฉพาะเคสที่ยกเลิก Course แล้ว (Cancel RT)');
      if (p[0] === 'cases' && String(cur.how || '').trim() !== 'direct') throw new Error('เคสนี้แจกงานให้ MP แล้ว · เก็บไว้นับ P4P ทุกอาชีพ (ลบไม่ได้) · เคสยังอยู่ใน Planning พร้อมป้าย Cancel RT');   // API 203
      if (p[0] === 'ctsim') {
        const took = String(cur.took || '').trim(), ids = took.split(',').map(v => v.trim()).filter(Boolean);
        if (took && took !== 'skip') throw new Error('รายการ CT-SIM นี้แจกงานให้ MP แล้ว · เก็บไว้นับ P4P ทุกอาชีพ (ลบไม่ได้)');   // API 203
        if (!(took === 'skip' && String(cur.cnAct || '') === 'cancel') && !(pc.length && took !== 'skip' && ids.every(id => pc.indexOf(id) >= 0 || !openRow_(ss, 'cases', cfg, id).row))) throw new Error('ลบได้เฉพาะรายการ CT-SIM ของ course ที่ยกเลิกแล้ว (รายการนี้แจกเป็นเคสอื่นที่ยังใช้อยู่)');
      }
      if (deep && p[0] !== 'dq' && p[0] !== 'ncall') { const k = hnKey_(cur.hn); if (k) hns[k] = 1; }
    }
    if (Object.keys(hns).length > 1) throw new Error('รายการไม่ใช่ผู้ป่วยคนเดียวกัน · โหลดหน้าใหม่แล้วลองอีกครั้ง');
    let vac = false;
    for (const p of plan) {
      const x = openRow_(ss, p[0], cfg, p[1]);
      if (!x.row) continue;   // ลบไปแล้ว (กดซ้ำ / อีกเครื่อง)
      delRow_(x.sh, x.row, x.header, x.vals);
      out[p[0]].push(p[1]);
      if (p[0] === 'ctsim') { vacUnlink_(ss, p[1]); vac = true; }   // API 202: เหมือน ctRemove (Vac-Lok ที่เลือกในฟอร์มลบด้วย · ที่นำเข้า / บันทึกเองถอดการผูก)
    }
    if (vac && sheet_(ss, TABLES.vac.sheet)) out.vacAll = readTable_(ss, 'vac');
    return out;
  });
}

// API 195: แอดมิน · นัด CT Sim → ส่งกลับแถบ Consult (นัดที่ลงจากแถบ Consult และยังไม่ลง CT-SIM · ลงนัดผิด / ต้องเริ่มลงนัดใหม่)
// ลบนัด (CT Order · Nurse ยืนยัน CT Order) และรายการแจ้งพยาบาลของนัด (NurseCall ref = id) ไปถังขยะ (กู้คืนได้ 90 วัน)
// dqs = การแจกงานแพทย์ของนัด (HN เดียวกัน): ล้าง Nurse ยืนยัน Standing order · รายการตรวจที่พยาบาลเพิ่ม (so.lab / labx / labo) · การดาวน์โหลดใบ
// = ผู้ป่วยกลับไปรอลงนัดที่ห้องตรวจ → Consult (ความเห็นแพทย์ so.op ยังอยู่) · ประกาศที่ผูกกับนัด (lk|คีย์|id) ที่ยังไม่ยกเลิก = ยกเลิก
// แอดมินหลักเท่านั้น · ใส่รหัส PIN ทุกครั้ง · ตรวจทุกแถวก่อนแก้ (ผิดแถวเดียว = ไม่แก้เลย)
// ไม่ใช้ฟังก์ชันย่อยที่มีชื่อระหว่างนี้กับ delRow_ (ถังขยะจำชื่อฟังก์ชันจาก stack = apptBack)
function apptBack(id, dqs, pin, token) {
  const u = who_(token);
  if (!u.isAdmin) throw new Error('ส่งกลับแถบ Consult ได้เฉพาะแอดมิน');
  pinChange_(u, pin, true);
  id = String(id == null ? '' : id).trim().slice(0, 120);
  if (!id) throw new Error('ไม่มีนัดที่จะส่งกลับ');
  const want = [];
  (Array.isArray(dqs) ? dqs : []).slice(0, 10).forEach(v => { const k = String(v == null ? '' : v).trim().slice(0, 120); if (k && want.indexOf(k) < 0) want.push(k); });
  if (!want.length) throw new Error('ไม่พบการแจกงานแพทย์ของนัดนี้ (ส่งกลับได้เฉพาะนัดที่ลงจากแถบ Consult)');
  return withLock_(() => {
    const ss = ss_(), cfg = readConfig_(ss), a = openRow_(ss, 'appt', cfg, id), ap = a.cur || {};
    if (!a.row) throw new Error('ไม่พบนัดนี้ (อาจถูกลบหรือส่งกลับไปแล้ว) โหลดหน้าใหม่แล้วลองอีกครั้ง');
    if (String(ap.took || '')) throw new Error('ส่งกลับได้เฉพาะนัดที่ยังไม่ได้ลง CT-SIM (นัดนี้ลง CT-SIM หรือยกเลิกแล้ว)');
    const hn = hnKey_(ap.hn), out = { appt: id, dq: [], ncall: [], notify: [] };
    for (const k of want) {
      const x = openRow_(ss, 'dq', cfg, k), r = x.cur || {};
      if (!x.row) throw new Error('ไม่พบการแจกงานแพทย์ของนัดนี้ (อาจถูกลบไปแล้ว) โหลดหน้าใหม่แล้วลองอีกครั้ง');
      if (!hn || hnKey_(r.hn) !== hn || String(r.st || '') || String(r.how || '') === 'import') throw new Error('การแจกงานแพทย์ที่เลือกไม่ใช่ของนัดนี้ · โหลดหน้าใหม่แล้วลองอีกครั้ง');
    }
    for (const k of want) {
      const x = openRow_(ss, 'dq', cfg, k);
      let o = {};
      try { const v = JSON.parse(String(x.cur.so || '') || '{}'); if (v && typeof v === 'object' && !Array.isArray(v)) o = v; } catch (e) { o = {}; }
      delete o.lab; delete o.labx; delete o.labo; delete o.npo;
      let emer = false;
      try { const ao = JSON.parse(String(ap.order || '') || '{}'); emer = !!ao && ao.prio === 'Emergency'; } catch (e) { emer = false; }
      if (emer) o.prio = 'Emergency';   // API 222 (EM3): CT Order ที่ลบระบุ Emergency = จำไว้ในการแจกงานแพทย์ (ป้าย Emergency ยังอยู่ · ลงนัดใหม่เลือก Emergency ให้)
      const set = { nurse: '', nurseBy: '', so: Object.keys(o).length ? JSON.stringify(o) : '', soDl: '', soDlBy: '', soDlF: '', updated: dqNow_() };
      if (String(x.cur.nurse || '')) set.soVer = soVerOff_(x.cur, 'ok', R8_WHO_(u));   // API 226
      writeFields_(x.sh, x.row, x.header, TABLES.dq.fields.filter(f => f[0] in set), set, x.vals);
      out.dq.push(Object.assign(x.cur, set));
    }
    const by = String(u.name || u.username || u.me || ''), now = new Date().toISOString(), tail = '|' + id;
    for (const n of readTable_(ss, 'notify')) {
      const nid = String(n.id || '');
      if (nid.indexOf('lk|') !== 0 || nid.slice(-tail.length) !== tail || String(n.cancelAt || '')) continue;
      const x = openRow_(ss, 'notify', null, nid);
      if (!x.row) continue;
      writeFields_(x.sh, x.row, x.header, TABLES.notify.fields.filter(f => f[0] === 'cancelBy' || f[0] === 'cancelAt'), { cancelBy: by, cancelAt: now }, x.vals);
      out.notify.push(nid);
    }
    for (const r of readTable_(ss, 'ncall')) {
      if (String(r.ref || '') !== id) continue;
      const x = openRow_(ss, 'ncall', cfg, String(r.id));
      if (!x.row) continue;
      delRow_(x.sh, x.row, x.header, x.vals);
      out.ncall.push(String(r.id));
    }
    const x = openRow_(ss, 'appt', cfg, id);
    if (x.row) delRow_(x.sh, x.row, x.header, x.vals);
    return out;
  });
}
/* ---------- API 215 (UN1): Undo ทีละจุดของลำดับงานผู้ป่วย ----------
 * ผู้ส่งกด Undo ได้จนกว่าจุดถัดไปจะกด (กดแล้ว = ล็อก บอกว่าใครกดอะไร · ให้จุดถัดไป Undo ก่อน) · ย้อนได้ทีละจุดจากจุดล่าสุด
 * kind: dq = แจกงานแพทย์ แจก · ap = ห้องตรวจ → Consult ลงนัด CT+RT · dqst = ห้องตรวจ → Consult นัดพบแพทย์ประเมินอาการ / ใส่แร่อย่างเดียว / No Treatment
 *       nuap = Nurse → CT Order ยืนยัน · nudq = Nurse → Call center ยืนยัน Standing order · ct = CT-SIM บันทึก (ส่งแถบงาน)
 *       cn = Contouring ✓ Contour เสร็จ · as = แจกงานฟิสิกส์ แจกเคส (extra.ids = เคสทั้งหมดของการแจกครั้งนั้น)
 * API 216 (รอบ 2): st = Planning ปุ่มขั้นตอน (extra.k = fin | eval | mu | d0 | d4 | mc | pc · extra.sid = แผน 2…n / boost) ย้อนทีละขั้นจากขั้นล่าสุด
 *       ev = Evaluation ✓ Approved (extra.sid)
 *       att = Nurse → นัดวันนี้ ล้างสถานะ (id = att|นัด|ref|วันที่) · rtd = ห้องตรวจ → ระหว่างฉาย คำสั่งแพทย์ (ลบคำสั่ง · extra.visit = พบแพทย์นอกตารางที่กดพบแล้วตอนสั่ง)
 *       nurt = Nurse → รับคำสั่งแพทย์ ยืนยัน (ถอด Hold / Off RT ที่ลงจากคำสั่งนี้ในตารางวันฉาย)
 * ใส่รหัส PIN ทุกครั้ง (ไม่ดูตั้งค่าปิด PIN) · สิทธิ์ = แอดมิน (หลัก · รอง) ที่บันทึกในแถบของจุดนั้นได้ (API 216: แอดมินเท่านั้น) · ตรวจล็อกซ้ำภายใต้ล็อก (กดพร้อมกัน = คนหลังได้ข้อความล็อก)
 * รายการที่ลบไปถังขยะ (กู้คืนได้ 90 วัน) · ประกาศของจุดนั้น (lk|คีย์|id) ที่ยังไม่ยกเลิก = ยกเลิก
 * คืน { kind, id, up: { ตาราง: [รายการหลังแก้] }, del: { ตาราง: [id ที่ลบ] }, notify: [id ประกาศที่ยกเลิก] }
 * ฟังก์ชันย่อยทุกตัวลงท้าย _ (ถังขยะ / ประวัติการบันทึกจำชื่อฟังก์ชันจาก stack = undoStep)
 */
const UNDO_KINDS_ = { dq: EDIT_VIEWS.dq, ap: EDIT_VIEWS.appt, dqst: EDIT_VIEWS.dq.concat(['consult']), nuap: EDIT_VIEWS.nurse, nudq: EDIT_VIEWS.nurse, ct: EDIT_VIEWS.ctsim, cn: ['contour'], as: ['work'],
  st: EDIT_VIEWS.cases, ev: ['evaluate'], att: EDIT_VIEWS.ncall, rtd: EDIT_VIEWS.rtd, nurt: EDIT_VIEWS.nurse };   // API 216 (รอบ 2)
const UNDO_GONE_ = 'ไม่พบรายการนี้ (อาจถูก Undo หรือลบไปแล้ว) โหลดหน้าใหม่แล้วลองอีกครั้ง';
// วันที่ (yyyy-MM-dd) ของค่าวันเวลาในชีต (เซลล์วันที่ · ISO · 'yyyy-MM-dd HH:mm')
function undoDay_(v, tz) {
  if (Object.prototype.toString.call(v) === '[object Date]') return isNaN(v) ? '' : Utilities.formatDate(v, tz, 'yyyy-MM-dd');
  const s = String(v == null ? '' : v).trim();
  if (/^\d{4}-\d{2}-\d{2}T/.test(s)) { const d = new Date(s); if (!isNaN(d)) return Utilities.formatDate(d, tz, 'yyyy-MM-dd'); }
  return s.slice(0, 10);
}
// ข้อความล็อก: จุดถัดไปกดแล้ว (ใคร · เมื่อไหร่) → ให้จุดนั้น Undo ก่อน · {view} = หน้าเว็บแทนด้วยชื่อแถบที่ตั้งไว้
function undoLock_(what, by, at, where) {
  const w = [String(by || '').trim(), String(at || '').trim().replace('T', ' ').slice(0, 16)].filter(Boolean).join(' · ');
  return new Error('UNDOLOCK|' + what + (w ? ' (' + w + ')' : '') + (where ? ' · ให้ ' + where + ' กด Undo ก่อน' : ''));
}
// ยกเลิกประกาศ lk|คีย์|ref ที่ยังไม่ยกเลิก (keys ว่าง = ทุกคีย์ของ ref)
function undoNtfOff_(ss, refs, keys, by, out) {
  const now = new Date().toISOString(), want = refs.map(String).filter(Boolean);
  if (!want.length) return;
  for (const n of readTable_(ss, 'notify')) {
    const nid = String(n.id || ''), m = /^lk\|([^|]+)\|(.+)$/.exec(nid);
    if (!m || String(n.cancelAt || '') || want.indexOf(m[2]) < 0 || (keys && keys.length && keys.indexOf(m[1]) < 0)) continue;
    const x = openRow_(ss, 'notify', null, nid);
    if (!x.row) continue;
    writeFields_(x.sh, x.row, x.header, TABLES.notify.fields.filter(f => f[0] === 'cancelBy' || f[0] === 'cancelAt'), { cancelBy: by, cancelAt: now }, x.vals);
    out.notify.push(nid);
  }
}
function undoStep(kind, id, extra, pin, token) {
  kind = String(kind || '');
  if (!UNDO_KINDS_[kind]) throw new Error('ไม่รู้จักจุดที่จะ Undo');
  const u = requireEdit_(token, UNDO_KINDS_[kind]);
  if (!undoAdm_(u)) throw new Error('Undo ได้เฉพาะแอดมิน (แอดมินหลัก · แอดมินรอง)');   // 216: ผู้ใช้อื่นใช้ปุ่มเดิมของแต่ละจุด
  pinChange_(u, pin, true);   // ทุกครั้ง (ไม่ดูตั้งค่าปิด PIN ของแต่ละปุ่ม)
  id = String(id == null ? '' : id).trim().slice(0, 120);
  if (!id) throw new Error('ไม่มีรายการที่จะ Undo');
  extra = extra && typeof extra === 'object' && !Array.isArray(extra) ? extra : {};
  const list = v => { const o = []; (Array.isArray(v) ? v : []).slice(0, 10).forEach(k => { k = String(k == null ? '' : k).trim().slice(0, 120); if (k && o.indexOf(k) < 0) o.push(k); }); return o; };
  return withLock_(() => {
    const ss = ss_(), cfg = readConfig_(ss), tz = tz_(ss), by = R8_WHO_(u), out = { kind: kind, id: id, up: {}, del: {}, notify: [] };
    const put = (t, r) => { (out.up[t] = out.up[t] || []).push(r); }, gone = (t, k) => { (out.del[t] = out.del[t] || []).push(String(k)); };
    if (kind === 'dq' || kind === 'dqst' || kind === 'nudq') {
      const x = kind === 'nudq' ? soOpen_(ss, id) : openRow_(ss, 'dq', cfg, id), r = x.cur || {};   // API 237
      if (!x.row) throw new Error(UNDO_GONE_);
      if (kind === 'dq') {
        if (String(r.how || '') === 'import') throw new Error('รายการจากรายงาน HIS ไม่ได้แจกจากแถบนี้ · Undo ไม่ได้');
        if (has_(r.st)) throw undoLock_('ห้องตรวจตั้งสถานะแล้ว', r.stBy, r.stAt, '{consult} → Consult');
        if (has_(r.nurse)) throw undoLock_('Nurse ยืนยัน Standing order แล้ว', r.nurseBy, r.nurse, '{nurse} → Call center');
        const day = undoDay_(r.date, tz) || undoDay_(r.created, tz), ap = rowsOfHn_(ss, 'appt', r.hn).filter(a => undoDay_(a.created, tz) >= day)[0];
        if (ap) throw undoLock_('แพทย์ลงนัด CT+RT แล้ว', ap.by, ap.created, '{consult} → Consult');
        delRow_(x.sh, x.row, x.header, x.vals);
        gone('dq', id);
        undoNtfOff_(ss, [id], [], by, out);
        return out;
      }
      if (kind === 'dqst') {
        if (['nort', 'hdr', 'notx'].indexOf(String(r.st || '')) < 0) throw new Error('รายการนี้ไม่มีสถานะที่ Undo ได้ (อาจถูก Undo ไปแล้ว) โหลดหน้าใหม่แล้วลองอีกครั้ง');
        if (has_(r.nurse)) throw undoLock_('Nurse ยืนยัน Standing order แล้ว', r.nurseBy, r.nurse, '{nurse} → Call center');
        const set = { st: '', stNote: '', stBy: by, stAt: dqNow_(), stCm: '', updated: dqNow_() };
        writeFields_(x.sh, x.row, x.header, TABLES.dq.fields.filter(f => f[0] in set), set, x.vals);
        put('dq', Object.assign(r, set));
        return out;
      }
      if (!has_(r.nurse)) throw new Error('รายการนี้ยังไม่ได้ยืนยัน Standing order (อาจถูก Undo ไปแล้ว) โหลดหน้าใหม่แล้วลองอีกครั้ง');
      if (has_(r.soDl)) throw undoLock_('ลงทะเบียนดาวน์โหลดใบ Standing order แล้ว', r.soDlBy, r.soDl, '{reg} → Standing order');
      const set = { nurse: '', nurseBy: '', soVer: soVerOff_(r, 'ok', R8_WHO_(u)), updated: dqNow_() };   // API 226
      put(bsoId_(id) ? 'bq' : 'dq', x.save(set));
      undoNtfOff_(ss, [id], ['nu.dq'], by, out);
      return out;
    }
    if (kind === 'ap' || kind === 'nuap') {
      const a = openRow_(ss, 'appt', cfg, id), ap = a.cur || {};
      if (!a.row) throw new Error(UNDO_GONE_);
      const took = String(ap.took || '').trim();
      if (took) throw took === 'skip' ? new Error('นัดนี้ยกเลิกแล้ว · Undo ไม่ได้') : undoLock_('CT-SIM ลงข้อมูลแล้ว', ap.tookBy, ap.tookAt, '{ctsim}');
      if (kind === 'nuap') {
        if (!has_(ap.nurse)) throw new Error('นัดนี้ยังไม่ได้ยืนยัน CT Order (อาจถูก Undo ไปแล้ว) โหลดหน้าใหม่แล้วลองอีกครั้ง');
        const set = { nurse: '', nurseBy: '' };
        writeFields_(a.sh, a.row, a.header, TABLES.appt.fields.filter(f => f[0] in set), set, a.vals);
        put('appt', Object.assign(ap, set));
        undoNtfOff_(ss, [id], ['nu.ap'], by, out);
        return out;
      }
      if (has_(ap.nurse)) throw undoLock_('Nurse ยืนยัน CT Order แล้ว', ap.nurseBy, ap.nurse, '{nurse} → CT Order');
      const hn = hnKey_(ap.hn), dqs = list(extra.dqs);
      for (const k of dqs) {
        const x = openRow_(ss, 'dq', cfg, k), r = x.cur || {};
        if (!x.row || !hn || hnKey_(r.hn) !== hn) throw new Error('การแจกงานแพทย์ของนัดนี้ไม่ตรงกัน · โหลดหน้าใหม่แล้วลองอีกครั้ง');
        if (has_(r.nurse)) throw undoLock_('Nurse ยืนยัน Standing order แล้ว', r.nurseBy, r.nurse, '{nurse} → Call center');
      }
      for (const k of dqs) {   // เหมือน apptBack: รายการตรวจที่พยาบาลเพิ่มใน Standing order + การดาวน์โหลดใบ = ล้าง (ความเห็นแพทย์ยังอยู่)
        const x = openRow_(ss, 'dq', cfg, k);
        let o = {};
        try { const v = JSON.parse(String(x.cur.so || '') || '{}'); if (v && typeof v === 'object' && !Array.isArray(v)) o = v; } catch (e) { o = {}; }
        delete o.lab; delete o.labx; delete o.labo; delete o.npo;
        const set = { so: Object.keys(o).length ? JSON.stringify(o) : '', soDl: '', soDlBy: '', soDlF: '', updated: dqNow_() };
        writeFields_(x.sh, x.row, x.header, TABLES.dq.fields.filter(f => f[0] in set), set, x.vals);
        put('dq', Object.assign(x.cur, set));
      }
      undoNtfOff_(ss, [id], [], by, out);
      for (const r of readTable_(ss, 'ncall')) {
        if (String(r.ref || '') !== id) continue;
        const x = openRow_(ss, 'ncall', cfg, String(r.id));
        if (x.row) { delRow_(x.sh, x.row, x.header, x.vals); gone('ncall', r.id); }
      }
      const y = openRow_(ss, 'appt', cfg, id);
      if (y.row) { delRow_(y.sh, y.row, y.header, y.vals); gone('appt', id); }
      return out;
    }
    if (kind === 'ct' || kind === 'cn') {
      const x = openRow_(ss, 'ctsim', cfg, id), r = x.cur || {};
      if (!x.row) throw new Error(UNDO_GONE_);
      const took = String(r.took || '').trim();
      if (took === 'skip') throw undoLock_(String(r.cnAct || '') === 'cancel' ? 'Cancel Treatment แล้ว' : String(r.cnAct || '') === 'rect' ? 'ส่ง Re-CT แล้ว' : 'ตั้งไม่ต้องแจกแล้ว', r.tookBy, r.tookAt, '{work}');
      if (took) throw undoLock_('แจกงานแล้ว', r.tookBy, r.tookAt, '{work}');
      if (kind === 'cn') {
        if (!has_(r.cdone)) throw new Error('รายการนี้ยังไม่ได้กด Contour เสร็จ (อาจถูก Undo ไปแล้ว) โหลดหน้าใหม่แล้วลองอีกครั้ง');
        put('ctsim', saveRow_(x, TABLES.ctsim.fields, { cdone: '', cdBy: '' }));
        undoNtfOff_(ss, [id], ['cn.done'], by, out);
        return out;
      }
      if (has_(r.cdone)) throw undoLock_('แพทย์กด Contour เสร็จแล้ว', r.cdBy, r.cdone, '{contour}');
      const o = String(r.hdr || '').trim() ? null : openRow_(ss, 'txo', cfg, id);
      if (o && o.row && has_((o.cur || {}).rxAt)) throw undoLock_('แพทย์ลงนาม Rx ใน Treatment Order แล้ว', (o.cur || {}).rxBy, (o.cur || {}).rxAt, '{contour}');
      reDrop_(ss, r, false).forEach(c => put('cases', c));   // API 238
      delRow_(x.sh, x.row, x.header, x.vals);
      gone('ctsim', id);
      vacUnlink_(ss, id);
      const clear = { took: '', tookBy: '', tookAt: '' };   // เหมือน ctRemove: นัดที่ลงเป็นรายการนี้กลับไปรอลง CT-SIM
      readCols_(ss, 'appt', null, ['took']).filter(a => String(a.took || '') === id).forEach(a => {
        const y = openRow_(ss, 'appt', null, a.id);
        if (y.row) { writeFields_(y.sh, y.row, y.header, TABLES.appt.fields.filter(f => f[0] in clear), clear, y.vals); put('appt', Object.assign(y.cur, clear)); }
      });
      undoNtfOff_(ss, [id], [], by, out);
      out.vacAll = readTable_(ss, 'vac');
      return out;
    }
    if (kind === 'st' || kind === 'ev') return undoCaseStep_(ss, cfg, u, by, id, kind === 'ev' ? 'eval' : String(extra.k || ''), String(extra.sid == null ? '' : extra.sid).trim(), out);
    if (kind === 'att') return undoAtt_(ss, cfg, u, by, id, out);
    if (kind === 'rtd' || kind === 'nurt') return undoRtd_(ss, cfg, u, by, kind, id, String(extra.visit == null ? '' : extra.visit).trim().slice(0, 120), out);
    // as: แจกงานฟิสิกส์ · ทุกเคสของการแจกครั้งนั้นต้องยังไม่มีขั้นตอนใดบันทึก
    const ids = list([id].concat(list(extra.ids))), keys = Object.keys(STEP_NAMES);
    for (const k of ids) {
      const c = openRow_(ss, 'cases', cfg, k), cur = c.cur || {};
      if (!c.row) throw new Error(UNDO_GONE_);
      const st = keys.filter(s => has_(cur[s]))[0];
      if (st) throw undoLock_('MP บันทึก ' + STEP_NAMES[st] + ' แล้ว', cur[st + 'By'], cur[st], '{pend}');
      if (has_(cur.bsteps) || has_(cur.rt)) throw undoLock_('เคสนี้เริ่มงานแล้ว', '', '', '{pend}');
    }
    const cts = readCols_(ss, 'ctsim', null, ['took']).filter(r => String(r.took || '').split(',').some(v => ids.indexOf(v.trim()) >= 0));
    for (const k of ids) {
      const c = openRow_(ss, 'cases', cfg, k);
      if (c.row) { delRow_(c.sh, c.row, c.header, c.vals); gone('cases', k); }
    }
    cts.forEach(r => {   // รายการ CT-SIM ของการแจก: เคสที่เหลือ = คงไว้ · ไม่เหลือ = กลับไปรอแจก (เหมือน ctMark ว่าง)
      const x = openRow_(ss, 'ctsim', null, String(r.id));
      if (!x.row) return;
      const left = String(x.cur.took || '').split(',').map(v => v.trim()).filter(v => v && ids.indexOf(v) < 0);
      put('ctsim', saveRow_(x, TABLES.ctsim.fields, left.length ? { took: left.join(',') } : { took: '', tookBy: '', tookAt: '', cnAct: '', cnNote: '' }));
    });
    undoNtfOff_(ss, ids, [], by, out);
    return out;
  });
}
/* ---------- API 216 (UN1 รอบ 2): ตัวงานของ undoStep (ลงท้าย _ = ประวัติการบันทึก / ถังขยะจำชื่อ undoStep) ---------- */
const undoAdm_ = u => !!u && (u.via === 'google' || !!u.isAdmin || !!u.isSub);
// Planning ปุ่มขั้นตอน / Evaluation Approved · ขั้นที่ล้างได้ = ไม่มีขั้นถัดไปบันทึกแล้ว (Finish ← Evaluate / QA / Plan complete · Evaluate และ QA ← Plan complete
// · Plan complete ← Nurse มาแล้ว (Start RT) / ห้องฉายบันทึก fraction / Complete course · Cancel RT)
function undoCaseStep_(ss, cfg, u, by, id, k, sid, out) {
  if (!STEP_NAMES[k]) throw new Error('ไม่รู้จักขั้นตอนที่จะ Undo');
  if (sid && !/^[\w-]{1,40}$/.test(sid)) throw new Error('ไม่พบแผนนี้');
  const x = openRow_(ss, 'cases', cfg, id), c = x.cur || {};
  if (!x.row) throw new Error(UNDO_GONE_);
  let all = {};
  try { const a = JSON.parse(String(c.bsteps || '') || '{}'); if (a && typeof a === 'object' && !Array.isArray(a)) all = a; } catch (e) { all = {}; }
  const r = sid ? (all[sid] && typeof all[sid] === 'object' ? all[sid] : {}) : c, P = '{pend}';
  if (!has_(r[k])) throw new Error(STEP_NAMES[k] + ' ยังไม่ได้บันทึก (อาจถูก Undo ไปแล้ว) โหลดหน้าใหม่แล้วลองอีกครั้ง');
  const name = String(u.name || u.username || u.me || '');
  const after = k === 'fin' ? ['eval', 'mu', 'd0', 'd4', 'mc', 'pc'] : k === 'pc' ? [] : ['pc'];
  const nx = after.filter(s => has_(r[s]))[0];
  if (nx) throw undoLock_(nx === 'eval' ? 'Evaluate (Approved) แล้ว' : 'MP บันทึก ' + STEP_NAMES[nx] + ' แล้ว', r[nx + 'By'], r[nx], nx === 'eval' ? '{evaluate}' : P);
  if (k === 'pc' && !sid) {
    if (has_(c.rt)) throw undoLock_((String(c.rt) === 'cancel' ? 'Cancel RT' : 'Complete course') + ' แล้ว', '', '', '{course}');
    const fx = jsonList_(c.fxlog).filter(e => e && !e.ord)[0];
    if (fx) throw undoLock_('ห้องฉายบันทึก ' + String(fx.label || 'fraction') + ' ' + String(fx.date || '').slice(0, 10) + ' แล้ว', fx.by, fx.at, '{course}');
    const att = readTable_(ss, 'ncall').filter(n => String(n.kind || '') === 'att' && String(n.what || '') === 'sim' && String(n.ref || '') === id && ['came', 'see'].indexOf(String(n.status || '')) >= 0)[0];
    if (att) throw undoLock_('Nurse บันทึกมาแล้ว (Start RT ' + String(att.date || '') + ')', att.nBy, att.nAt, '{nurse} → นัดวันนี้');
  }
  const set = {}, put = {};
  put[k] = ''; put[k + 'By'] = '';
  if (STEP_VALUES.indexOf(k) >= 0) { put[k + 'Val'] = ''; put[k + 'Note'] = ''; }
  if (sid) {
    const y = Object.assign({}, r, put);
    Object.keys(y).forEach(q => { if (y[q] === '') delete y[q]; });
    if (Object.keys(y).length) all[sid] = y; else delete all[sid];
    set.bsteps = Object.keys(all).length ? JSON.stringify(all) : '';
  } else Object.assign(set, put);
  if (k === 'eval') {
    const hist = jsonList_(c.evNote).filter(v => v && typeof v === 'object');
    hist.push({ at: stampTime_('', tz_(ss)), by: name, act: 'undo', note: '', sid: sid });
    set.evNote = JSON.stringify(hist.slice(-30));
  }
  (out.up.cases = out.up.cases || []).push(saveRow_(x, TABLES.cases.fields, set));
  undoNtfOff_(ss, [sid ? id + '|' + sid : id], [k === 'pc' ? 'pc.done' : 'st.' + k], by, out);
  if (k === 'eval') undoNtfOff_(ss, [id + '|' + sid], ['ev.ok'], by, out);
  return out;
}
// Nurse → นัดวันนี้: ล้างสถานะ (ncallAtt สถานะว่าง) · มาแล้ว ← ห้องฉายบันทึกวันนั้น / CT-SIM ลงข้อมูล · ส่งพบแพทย์ ← แพทย์พบแล้ว / สั่งแล้ว
function undoAtt_(ss, cfg, u, by, id, out) {
  const x = openRow_(ss, 'ncall', cfg, id), a = x.cur || {};
  if (!x.row || String(a.kind || '') !== 'att') throw new Error(UNDO_GONE_);
  const what = String(a.what || ''), st = String(a.status || ''), ref = String(a.ref || ''), d = String(a.date || '').slice(0, 10), hn = hnKey_(a.hn);
  if (!st) throw new Error('นัดนี้ยังไม่ได้บันทึกสถานะ (อาจถูก Undo ไปแล้ว) โหลดหน้าใหม่แล้วลองอีกครั้ง');
  if (what === 'cmt') throw new Error('นัดเคมีบำบัด Undo ไม่ได้จากจุดนี้');
  if (st === 'seeadv') throw new Error('UNDOLOCK|ยืนยัน + แนะนำผู้ป่วยแล้ว · ให้ {nurse} → รับคำสั่งแพทย์ กด Undo ก่อน');
  const ordered = () => (hn ? rowsOfHn_(ss, 'rtd', a.hn) : []).filter(r => String(r.date || '').slice(0, 10) === d)[0];
  if (st === 'see' || ((what === 'see' || what === 'fx') && st === 'came')) {
    const vid = what === 'sim' ? 'simsee|' + ref + '|' + d : what === 'off' ? 'offsee|' + ref + '|' + d : what === 'ct' ? 'ctsee|' + ref + '|' + d : '', v = vid ? openRow_(ss, 'visit', cfg, vid) : null;
    if (v && v.row && has_(v.cur.seen)) throw undoLock_('แพทย์พบแล้ว', v.cur.seenBy, v.cur.seen, '{consult} → ระหว่างฉาย');
    const o = ordered();
    if (o) throw undoLock_('แพทย์บันทึกคำสั่งแล้ว', o.by, o.at, '{consult} → ระหว่างฉาย');
  }
  if (st === 'came' && what === 'sim') {
    const c = openRow_(ss, 'cases', cfg, ref), e = c.row ? jsonList_(c.cur.fxlog).filter(v => v && String(v.date || '').slice(0, 10) === d)[0] : null;
    if (e) throw undoLock_('ห้องฉายบันทึก ' + String(e.label || 'fraction') + ' วันนั้นแล้ว', e.by, e.at, '{course}');
  }
  if (st === 'came' && what === 'ct') {
    const ap = openRow_(ss, 'appt', cfg, ref), took = ap.row ? String(ap.cur.took || '').trim() : '';
    if (took && took !== 'skip') throw undoLock_('CT-SIM ลงข้อมูลแล้ว', ap.cur.tookBy, ap.cur.tookAt, '{ctsim}');
  }
  const r = ncallAttRun_(u, { what: what, ref: ref, date: d, hn: a.hn, name: a.name, doc: a.doc, status: '', note: a.note });
  (out.up.ncall = out.up.ncall || []).push(r.rec);
  if (r.appt) (out.up.appt = out.up.appt || []).push(r.appt);
  if (r.visitDel) (out.del.visit = out.del.visit || []).push(r.visitDel);
  if (st === 'noshow') out.notify.push('ns|' + id);
  return out;
}
// ห้องตรวจ → ระหว่างฉาย คำสั่งแพทย์ (rtd: ลบ ← Nurse ยืนยัน) · Nurse → รับคำสั่งแพทย์ ยืนยัน (nurt: ยกเลิก ← ห้องฉายบันทึกวันหลังวันที่สั่ง)
function undoRtd_(ss, cfg, u, by, kind, id, visit, out) {
  const x = openRow_(ss, 'rtd', cfg, id), r = x.cur || {};
  if (!x.row) throw new Error(UNDO_GONE_);
  const d = String(r.date || '').slice(0, 10);
  if (kind === 'rtd') {
    if (has_(r.nurse)) throw undoLock_('Nurse ยืนยันคำสั่งแล้ว', r.nurseBy, r.nurse, '{nurse} → รับคำสั่งแพทย์');
    delRow_(x.sh, x.row, x.header, x.vals);
    (out.del.rtd = out.del.rtd || []).push(id);
    undoNtfOff_(ss, [id], ['rtd.hold'], by, out);
    const v = visit ? openRow_(ss, 'visit', cfg, visit) : null;   // พบแพทย์นอกตารางที่กดพบแล้วตอนสั่ง = กลับไปรอพบแพทย์
    if (v && v.row && has_(v.cur.seen) && String(v.cur.date || '').slice(0, 10) === d && hnKey_(v.cur.hn) === hnKey_(r.hn)) {
      const set = { seen: '', seenBy: '' };
      writeFields_(v.sh, v.row, v.header, TABLES.visit.fields.filter(f => f[0] in set), set, v.vals);
      (out.up.visit = out.up.visit || []).push(Object.assign(v.cur, set));
    }
    return out;
  }
  if (!has_(r.nurse)) throw new Error('คำสั่งนี้ยังไม่ได้ยืนยัน (อาจถูก Undo ไปแล้ว) โหลดหน้าใหม่แล้วลองอีกครั้ง');
  const c = openRow_(ss, 'cases', cfg, String(r.case || '')), e = c.row ? jsonList_(c.cur.fxlog).filter(v => v && String(v.ord || '') !== id && String(v.date || '').slice(0, 10) > d)[0] : null;
  if (e) throw undoLock_('ห้องฉายบันทึก ' + String(e.label || 'fraction') + ' ' + String(e.date || '').slice(0, 10) + ' แล้ว', e.by, e.at, '{course}');
  const set = { nurse: '', nurseBy: '', cmtw: '', cmtd: '' };
  writeFields_(x.sh, x.row, x.header, TABLES.rtd.fields.filter(f => f[0] in set), set, x.vals);
  const row = Object.assign(x.cur, set), cr = rtdHold_(ss, row, false);
  (out.up.rtd = out.up.rtd || []).push(row);
  if (cr) (out.up.cases = out.up.cases || []).push(cr);
  return out;
}
function apptRemove(id, pin, token) {
  const u = requireEdit_(token, EDIT_VIEWS.appt);
  pinChange_(u, pin, true);
  return withLock_(() => {
    const sh = tableSheet_(ss_(), 'appt'), row = findRow_(sh, headerOf_(sh).indexOf('id') + 1, id);
    if (row) delRow_(sh, row);
    return !!row;
  });
}

/* ---------- API 86 (18 พ.ย.): พบแพทย์วันนี้ · คำสั่งแพทย์ระหว่างฉาย · Nurse ยืนยัน (บันทึกไว้ ยังไม่บังคับขั้นตอนอื่น) ---------- */
const R8_DAY_ = v => /^\d{4}-\d{2}-\d{2}$/.test(String(v || ''));
const R8_WHO_ = u => String(u.name || u.username || u.me || '');
function recentSee_(ss) {
  const from = Utilities.formatDate(new Date(Date.now() - 60 * 864e5), tz_(ss), 'yyyy-MM-dd');
  return readTable_(ss, 'see').filter(x => String(x.date) >= from);
}
function recentRtd_(ss) {
  const from = Utilities.formatDate(new Date(Date.now() - 120 * 864e5), tz_(ss), 'yyyy-MM-dd');
  return readTable_(ss, 'rtd').filter(x => String(x.date) >= from);
}
/** แถบห้องฉาย: แพทย์ที่ผู้ป่วยต้องพบก่อนฉาย ของห้องนั้นในวันนั้น (ติ๊ก / เอาติ๊กออก = ส่งรายการทั้งหมดของห้อง) */
// API 87: แก้ไข (ห้องนั้นวันนั้นมีแพทย์ที่บันทึกไว้แล้ว แล้วรายการเปลี่ยน) ต้องใส่ PIN · บันทึกครั้งแรกของวันไม่ต้อง
// หน้าเว็บรุ่น 2026-11-17.6 ส่ง 3 ค่า (ไม่มี pin) = pin ว่าง (แก้ไขจะถูกขอ PIN)
function seeSave(date, room, docs, pin, token) {
  if (arguments.length < 5) { token = pin; pin = ''; }
  const u = requireEdit_(token, EDIT_VIEWS.see);
  date = String(date || '');
  room = String(room || '').trim().slice(0, 60);
  if (!R8_DAY_(date)) throw new Error('วันที่ไม่ถูกต้อง');
  if (!room) throw new Error('เลือกห้องฉายก่อน');
  const list = seeDocs_(docs, dqDocs_(readConfig_(ss_()) || {}));
  return withLock_(() => {
    const ss = ss_(), id = date + '|' + room, x = openRow_(ss, 'see', null, id);
    const rec = { id: id, date: date, room: room, docs: list.join(','), by: R8_WHO_(u), at: new Date().toISOString() };
    const was = x.cur ? String(x.cur.docs || '') : '';
    pinChange_(u, pin, !!was && was !== rec.docs);
    writeFields_(x.sh, x.row || x.sh.getLastRow() + 1, x.header, TABLES.see.fields, rec, x.row ? x.vals : null);
    return rec;
  });
}
const seeDocs_ = (docs, known) => (Array.isArray(docs) ? docs : String(docs || '').split(',')).map(x => String(x).trim().toUpperCase()).filter((x, i, a) => x && known.indexOf(x) >= 0 && a.indexOf(x) === i);
/** API 88 (18 พ.ย.): แถบ Nurse → นัดพบแพทย์ (ตารางพบแพทย์รายสัปดาห์) บันทึกหลายช่อง (วัน·ห้อง) ในครั้งเดียว · items = [{ date, room, docs }]
 *  ช่องที่มีแพทย์บันทึกไว้แล้วและรายการเปลี่ยน = แก้ไข ต้องใส่ PIN (ครั้งเดียวทั้งชุด) · คืนรายการที่บันทึก */
function seeSaveMany(items, pin, token) {
  const u = requireEdit_(token, EDIT_VIEWS.see);
  if (!Array.isArray(items) || !items.length) throw new Error('ไม่มีช่องที่จะบันทึก');
  if (items.length > 300) throw new Error('บันทึกได้ครั้งละไม่เกิน 300 ช่อง');
  const known = dqDocs_(readConfig_(ss_()) || {}), by = {};
  items.forEach(it => {
    it = it && typeof it === 'object' ? it : {};
    const date = String(it.date || ''), room = String(it.room || '').trim().slice(0, 60);
    if (!R8_DAY_(date)) throw new Error('วันที่ไม่ถูกต้อง');
    if (!room) throw new Error('ไม่มีห้องฉาย');
    by[date + '|' + room] = { id: date + '|' + room, date: date, room: room, docs: seeDocs_(it.docs, known).join(',') };
  });
  return withLock_(() => {
    const ss = ss_(), x = openRows_(ss, 'see', null, id => !!by[id]);
    const was = id => { const a = x.at[id]; return a && a.vals ? String(x.cv.conv(a.vals).docs || '') : ''; };
    pinChange_(u, pin, Object.keys(by).some(id => was(id) && was(id) !== by[id].docs));
    const now = new Date().toISOString(), who = R8_WHO_(u), out = [];
    let next = Math.max(x.last, 1) + 1;
    Object.keys(by).forEach(id => {
      const a = x.at[id], rec = Object.assign({}, by[id], { by: who, at: now });
      writeFields_(x.sh, a ? a.row : next++, x.header, TABLES.see.fields, rec, a ? a.vals : null);
      out.push(rec);
    });
    return out;
  });
}
/** ห้องตรวจ → ระหว่างฉาย: คำสั่งแพทย์ของเคสในวันนั้น · RT Alone = RT · CCRT = RT และ CMT (หมวดละ 1) · แก้คำสั่ง = รอพยาบาลยืนยันใหม่ */
function rtdSave(rec, token) {
  const u = requireEdit_(token, EDIT_VIEWS.rtd);
  rec = rec && typeof rec === 'object' ? rec : {};
  const cut = (v, n) => String(v == null ? '' : v).trim().slice(0, n);
  const r = { date: cut(rec.date, 10), case: cut(rec.case, 80), hn: cut(rec.hn, 40), name: cut(rec.name, 200), doc: cut(rec.doc, 10).toUpperCase(), room: cut(rec.room, 60), src: cut(rec.src, 40),
    kind: rec.kind === 'ccrt' ? 'ccrt' : 'alone', rt: cut(rec.rt, 10), cmt: cut(rec.cmt, 10), note: cut(rec.note, 500) };
  if (!R8_DAY_(r.date)) throw new Error('วันที่ไม่ถูกต้อง');
  if (!r.case || !r.hn) throw new Error('ไม่มีข้อมูลผู้ป่วย');
  if (r.rt === 'off') { r.kind = 'alone'; r.cmt = ''; }   // API 144: Off RT = แพทย์รับทราบจบการฉาย (ผู้ป่วย Off RT / Complete course / Cancel RT วันนี้) · ไม่มี CMT
  if (r.rt !== 'continue' && r.rt !== 'hold' && r.rt !== 'off') throw new Error('เลือก Continue RT หรือ Hold RT');
  if (r.kind === 'ccrt') { if (r.cmt !== 'continue' && r.cmt !== 'hold') throw new Error('CCRT: เลือก Continue CMT หรือ Hold CMT ด้วย (ต้องเลือกหมวดละ 1 ตัวเลือก)'); } else r.cmt = '';
  Object.assign(r, { id: r.date + '|' + r.case, by: R8_WHO_(u), at: new Date().toISOString(), nurse: '', nurseBy: '' });
  return withLock_(() => {
    const ss = ss_(), x = openRow_(ss, 'rtd', null, r.id);
    // API 122: Nurse ยืนยันแล้ว = แพทย์แก้ไม่ได้ (เดิมแก้แล้วรอยืนยันใหม่) · Nurse ยกเลิกการยืนยันก่อน (Hold ที่ยืนยันถูกถอดออกตอนยกเลิก)
    if (x.row && String(x.cur.nurse || '')) throw new Error('Nurse ยืนยันคำสั่งนี้แล้ว' + (x.cur.nurseBy ? ' (' + x.cur.nurseBy + ')' : '') + ' · แก้คำสั่งได้เมื่อ Nurse ยกเลิกการยืนยัน (แถบ Nurse → รับคำสั่งแพทย์)');
    writeFields_(x.sh, x.row || x.sh.getLastRow() + 1, x.header, TABLES.rtd.fields, r, x.row ? x.vals : null);
    return r;
  });
}
/** API 232 (RF1): สิทธิ์ยืนยัน / กรอก Standing order (Call center) = บันทึกแถบ Nurse ได้ หรือ ตำแหน่ง Refer ที่บันทึกแถบแจกงานแพทย์ได้
 * (แถบย่อย ยืนยัน Standing order / ยืนยันแล้ว ของแถบแจกงานแพทย์) · CT Order และคำสั่งแพทย์ระหว่างฉาย = Nurse เท่านั้นเหมือนเดิม */
function soEdit_(token) {
  const cfg = readConfig_(ss_()) || {}, u = who_(token, ss_(), cfg);
  if (u && u.via !== 'google' && String(u.role || '').toUpperCase() === 'REFER' && userAccess_(cfg, 'dq', u) === 'edit') {
    const ro = (cfg.subRo && typeof cfg.subRo === 'object' ? cfg.subRo['dq.cc'] : null) || [];
    if (u.isAdmin || !Array.isArray(ro) || ro.indexOf(u.role) < 0) return u;
  }
  return requireEdit_(token, EDIT_VIEWS.nurse);
}
/* ---------- API 237 (29 ธ.ค.): Standing order ของคอร์สใส่แร่ที่ไม่ผ่านแจกงานแพทย์ ----------
 * id = bso_<id ของนัดแรกในคอร์ส> → แถวในแท็บนัดใส่แร่ · sod (JSON) = { nurse, nurseBy, so, soDl, soDlBy, soDlF } · soVer = ฉบับของใบ
 * id อื่น = แถวแจกงานแพทย์เหมือนเดิม · cur = ช่องแบบรายการแจก · save(set) เขียนแล้วคืนแถวจริง (นัดใส่แร่ / รายการแจก) ให้หน้าเว็บ */
const BSO_ = 'bso_', BSO_KEYS_ = ['nurse', 'nurseBy', 'so', 'soDl', 'soDlBy', 'soDlF'];
const bsoId_ = id => String(id || '').indexOf(BSO_) === 0;
function soOpen_(ss, id, snap) {
  if (!bsoId_(id)) {
    const x = openRow_(ss, 'dq', null, id);
    x.save = set => { writeFields_(x.sh, x.row, x.header, TABLES.dq.fields.filter(f => f[0] in set), set, x.vals); return Object.assign(x.cur, set); };
    return x;
  }
  const x = openRow_(ss, 'bq', null, String(id).slice(BSO_.length)), b = x.cur || {}, p = soVerSo_(b.sod);
  if (!String(b.sod || '')) x.row = 0;   // ลงนัดก่อนรุ่นนี้ / ไม่ใช่นัดแรก = ไม่มีใบ
  // แพทย์ของนัดใส่แร่อาจเก็บเป็นชื่อ · หน้าเว็บส่งรหัสแพทย์มากับ snap (ใช้เทียบฉบับ)
  x.cur = { id: String(id), hn: b.hn, name: b.name, doc: String((snap && typeof snap === 'object' && snap.doc) || b.doc || '').trim().slice(0, 200), by: b.by, created: b.created, desk: '', st: '', soVer: String(b.soVer || '') };
  BSO_KEYS_.forEach(k => { x.cur[k] = String(p[k] || ''); });
  x.save = set => {
    Object.assign(x.cur, set);
    const o = { v: 1 };
    BSO_KEYS_.forEach(k => { if (x.cur[k]) o[k] = x.cur[k]; });
    const s = { sod: JSON.stringify(o), soVer: x.cur.soVer };
    writeFields_(x.sh, x.row, x.header, TABLES.bq.fields.filter(f => f[0] in s), s, x.vals);
    return Object.assign(b, s);
  };
  return x;
}
/** แถบ Nurse: ยืนยัน (on) / ยกเลิก · table = appt (CT Order) | dq (order จาก Call center) | rtd (คำสั่งแพทย์ระหว่างฉาย) */
function nurseMark(table, id, on, token) {
  if (['appt', 'dq', 'rtd'].indexOf(table) < 0) throw new Error('ไม่รู้จักรายการที่จะยืนยัน');
  const u = table === 'dq' ? soEdit_(token) : requireEdit_(token, EDIT_VIEWS.nurse);   // API 232
  const snap = on && typeof on === 'object' ? on.snap : null;   // API 226: on = { on: true, snap } (หน้าเว็บรุ่นเดิม = true / false)
  if (on && typeof on === 'object') on = !!on.on;
  if (table === 'appt' && on) {   // API 172
    const cfg = readConfig_(ss_()) || {};
    if (!ctNurseOk_(cfg, u)) throw new Error('ยืนยัน CT Order ได้เฉพาะ ' + ctNurseRoles_(cfg).map(r => (r === 'Admin' ? 'แอดมินหลัก' : r === 'SubAdmin' ? 'แอดมินรอง' : r)).join(' / ') + ' (ตั้งค่า → ลงนัด)');
  }
  return withLock_(() => {
    const ss = ss_(), x = table === 'dq' ? soOpen_(ss, id, snap) : openRow_(ss, table, null, id);   // API 237
    if (!x.row) throw new Error('ไม่พบรายการนี้ (อาจถูกลบไปแล้ว) โหลดหน้าใหม่แล้วลองอีกครั้ง');
    const set = on ? { nurse: new Date().toISOString(), nurseBy: R8_WHO_(u) } : { nurse: '', nurseBy: '' };
    if (table === 'rtd') { set.cmtw = ''; set.cmtd = ''; }   // API 128: ยืนยันปกติ / ยกเลิก = ไม่มี CMT Today / วันอื่น (API 144: วันให้เคมี)
    if (table === 'dq' && !on && String(x.cur.nurse || '')) set.soVer = soVerOff_(x.cur, 'ok', R8_WHO_(u));   // API 226
    if (table === 'dq' && on && snap && !String(x.cur.desk || '')) set.soVer = soVerAdd_(Object.assign({}, x.cur, set), 'ok', snap, set.nurseBy, set.nurse);
    if (table === 'dq') return x.save(set);
    writeFields_(x.sh, x.row, x.header, TABLES[table].fields.filter(f => f[0] in set), set, x.vals);
    const out = Object.assign(x.cur, set);
    if (table === 'rtd') { const c = rtdHold_(ss, out, !!on); if (c) out.caseRow = c; }   // API 104: Hold RT ที่ยืนยัน = Hold ในตารางวันฉาย
    return out;
  });
}
/* ---------- API 147 (27 พ.ย.): Standing order · Nurse กรอกเพิ่ม (แถบ Nurse → Call center) ----------
 * part = { lab: [คีย์รายการตรวจ], labo: อื่นๆระบุ, op: ความเห็นแพทย์ } · เขียนลงช่อง so (JSON) ของรายการแจก โดยเก็บช่องอื่นไว้ (dx, rn …) · nBy / nAt = ผู้บันทึก
 * lab = เฉพาะที่พยาบาลติ๊กเพิ่ม (ที่แพทย์สั่งใน CT Order อยู่ในนัดอยู่แล้ว) · สิทธิ์ = บันทึกแถบ Nurse ได้ · รายการ Call center เท่านั้น
 * Nurse ยืนยัน order แล้ว = แก้ไม่ได้ (ยกเลิกการยืนยันก่อน) · ประวัติการบันทึกผ่าน writeFields_ */
/* ---------- API 226 (23 ธ.ค.): ใบ Standing order แยกฉบับ ----------
 * ใบ Standing order คำนวณจากนัดล่าสุดทุกครั้งที่เปิด · จึงเก็บสำเนาตอน แพทย์ขอเอกสาร (k = doc) และ Nurse ยืนยัน (k = ok) ลงช่อง soVer ของรายการแจก
 * snap (หน้าเว็บส่งมา) = ส่วนที่คำนวณจากนัด: { ap, au, dx, sex, age, docN, dz } · ส่วนที่อยู่ในรายการแจก (so แพทย์ คำขอเอกสาร) Code.gs เก็บเองจากแถวจริง
 * เนื้อหาเหมือนฉบับล่าสุดชนิดเดียวกัน = ใช้เลขฉบับเดิม (เปลี่ยนผู้ยืนยัน / เวลา) · เกิน 12 ฉบับหรือยาวเกินช่องของ Sheet = ตัดฉบับเก่าสุด (ฉบับที่ยกเลิกก่อน) */
const SO_VER_MAX_ = 12, SO_VER_LEN_ = 45000;
function soVerList_(v) {
  try { const a = JSON.parse(String(v || '') || '[]'); return Array.isArray(a) ? a.filter(d => d && typeof d === 'object' && +d.n > 0) : []; } catch (e) { return []; }
}
function soVerSnap_(s) {
  s = s && typeof s === 'object' && !Array.isArray(s) ? s : {};
  const cut = (v, n) => String(v == null ? '' : v).trim().slice(0, n), au = {}, src = s.au && typeof s.au === 'object' && !Array.isArray(s.au) ? s.au : {};
  Object.keys(src).filter(k => /^[a-z][a-z0-9]{0,7}$/i.test(k)).slice(0, 40).forEach(k => {
    const v = src[k];
    if (Array.isArray(v)) au[k] = v.slice(0, 60).map(d => cut(d, 20)); else if (typeof v === 'number' || typeof v === 'boolean') au[k] = +v || 0; else if (v != null) au[k] = cut(v, 1000);
  });
  return { ap: cut(s.ap, 80), au: au, dx: cut(s.dx, 400), sex: cut(s.sex, 20), age: cut(s.age, 10), docN: cut(s.docN, 120), dz: cut(s.dz, 40) };
}
function soVerSo_(v) {
  try { const o = JSON.parse(String(v || '') || '{}'); return o && typeof o === 'object' && !Array.isArray(o) ? o : {}; } catch (e) { return {}; }
}
const soVerKey_ = d => {
  const f = o => Object.keys(o || {}).filter(k => ['nBy', 'nAt', 'oBy', 'oAt', 'prio'].indexOf(k) < 0 && o[k] !== '' && o[k] != null && !(Array.isArray(o[k]) && !o[k].length)).sort().map(k => [k, o[k]]);
  return JSON.stringify([d.k, d.doc, f(d.au), f(d.so), (d.req || []).map(q => [q.t, q.at])]);
};
function soVerAdd_(cur, k, snap, by, at) {
  let a = soVerList_(cur.soVer);
  const req = soVerReqs_(cur), d = Object.assign({ n: 0, k: k, at: at, by: by, doc: String(cur.doc || ''), so: soVerSo_(cur.so) }, soVerSnap_(snap));
  if (req.length) d.req = req;
  if (k === 'ok') { d.nurse = String(cur.nurse || ''); d.nurseBy = String(cur.nurseBy || ''); }
  const last = a[a.length - 1];
  if (last && soVerKey_(last) === soVerKey_(d)) { d.n = last.n; a[a.length - 1] = d; }
  else { d.n = a.reduce((m, v) => Math.max(m, +v.n || 0), 0) + 1; a.push(d); }
  return soVerStr_(a);
}
// คำขอเอกสารของรายการ ณ ตอนเก็บฉบับ (เหมือน soDocReqs ของหน้าเว็บ)
function soVerReqs_(cur) {
  let old = [];
  try { const v = JSON.parse(String(cur.stOld || '') || '[]'); if (Array.isArray(v)) old = v.filter(d => d && typeof d === 'object' && d.t); } catch (e) { old = []; }
  const out = old.map(d => ({ t: String(d.t), by: String(d.by || ''), at: String(d.at || ''), gAt: String(d.gAt || '') }));
  if (String(cur.st || '') === 'doc' && String(cur.stNote || '').trim()) out.push({ t: String(cur.stNote).trim(), by: String(cur.stBy || ''), at: String(cur.stAt || ''), wait: 1 });
  return out;
}
function soVerStr_(a) {
  let s = JSON.stringify(a);
  while (a.length > 1 && (a.length > SO_VER_MAX_ || s.length > SO_VER_LEN_)) {
    const i = a.findIndex((d, j) => d.off && j < a.length - 1);
    a.splice(i >= 0 ? i : 0, 1);
    s = JSON.stringify(a);
  }
  if (s.length > SO_VER_LEN_) throw new Error('ข้อมูลใบ Standing order ยาวเกินไป');
  return s;
}
// ยกเลิกการยืนยัน (k = ok) / ลบคำขอเอกสาร (k = doc) = ฉบับล่าสุดของชนิดนั้นมีป้ายยกเลิก (ยังเปิดดูได้)
function soVerOff_(cur, k, by) {
  const a = soVerList_(cur.soVer);
  for (let i = a.length - 1; i >= 0; i--) if (a[i].k === k) { if (!a[i].off && (k !== 'ok' || a[i].nurse === String(cur.nurse || ''))) { a[i].off = dqNow_(); a[i].offBy = by; } break; }
  return a.length ? soVerStr_(a) : '';
}
const soVerNow_ = cur => soVerList_(cur.soVer).some(d => d.k === 'ok' && !d.off && d.nurse === String(cur.nurse || ''));
const SO_LAB_KEYS_ = ['cbc', 'bun', 'cr', 'elyte', 'lft', 'hiv', 'upt', 'ekg'];   // API 192: + cr (Creatinine)
const SO_LABX_KEYS_ = SO_LAB_KEYS_.concat(['t1p', 't2c', 't2t']);   // API 191: รายการที่ Nurse เอาออก (รายการตรวจ + ช่องติ๊กของประเภทการนัดที่ไม่มีในรายการตรวจ)
function soNurse(id, part, token) {
  const u = soEdit_(token);   // API 232
  part = part && typeof part === 'object' && !Array.isArray(part) ? part : {};
  const cut = (v, n) => String(v == null ? '' : v).trim().slice(0, n);
  const lab = (Array.isArray(part.lab) ? part.lab : []).map(String).filter((k, i, a) => SO_LAB_KEYS_.indexOf(k) >= 0 && a.indexOf(k) === i);
  const labo = cut(part.labo, 120), op = cut(part.op, 1000);
  const labx = (Array.isArray(part.labx) ? part.labx : []).map(String).filter((k, i, a) => SO_LABX_KEYS_.indexOf(k) >= 0 && a.indexOf(k) === i);   // API 191
  return withLock_(() => {
    const ss = ss_(), x = soOpen_(ss, cut(id, 80), part.snap);   // API 237
    if (!x.row) throw new Error('ไม่พบรายการนี้ (อาจถูกลบไปแล้ว) โหลดหน้าใหม่แล้วลองอีกครั้ง');
    if (String(x.cur.desk || '')) throw new Error('Standing order ใช้กับรายการ Call center เท่านั้น');
    // API 226: part.re = แก้ใบที่ยืนยันแล้วเพื่อออกฉบับใหม่ · ฉบับที่ยืนยันอยู่ต้องมีสำเนาก่อน (ยืนยันก่อนรุ่นนี้ = เก็บสำเนาจาก part.snap ตอนนี้) · แก้แล้วต้องกดยืนยันฉบับใหม่
    let ver = '';
    if (String(x.cur.nurse || '')) {
      if (!part.re) throw new Error('ยืนยัน order แล้ว · กดยกเลิกการยืนยันในรายการก่อนแก้');
      if (!soVerNow_(x.cur)) {
        if (!part.snap) throw new Error('ยังไม่มีสำเนาฉบับที่ยืนยันแล้ว · โหลดหน้าใหม่แล้วลองอีกครั้ง');
        ver = soVerAdd_(x.cur, 'ok', part.snap, String(x.cur.nurseBy || ''), String(x.cur.nurse));
      }
    }
    let o = {};
    try { const v = JSON.parse(String(x.cur.so || '') || '{}'); if (v && typeof v === 'object' && !Array.isArray(v)) o = v; } catch (e) { o = {}; }
    if (lab.length) o.lab = lab; else delete o.lab;
    if (labx.length) o.labx = labx; else delete o.labx;
    if (labo) o.labo = labo; else delete o.labo;
    if ('npo' in part) { if (['mn', 'am6'].indexOf(String(part.npo)) >= 0) o.npo = String(part.npo); else delete o.npo; }   // API 227: ไม่ส่งมา (หน้าเว็บรุ่นเดิม) = คงค่าเดิม
    if (op !== String(o.op || '')) { delete o.oBy; delete o.oAt; }   // API 175: พยาบาลแก้ข้อความที่แพทย์เขียน = ผู้บันทึกเป็นพยาบาล (nBy)
    if (op) o.op = op; else delete o.op;
    o.nBy = R8_WHO_(u);
    o.nAt = new Date().toISOString();
    const so = JSON.stringify(o);
    if (so.length > 4000) throw new Error('ข้อความยาวเกินไป');
    const set = { so: so, updated: dqNow_() };
    if (ver) set.soVer = ver;
    return x.save(set);
  });
}
/* ---------- API 175 (4 ธ.ค.): ห้องตรวจ → Consult · ปุ่มความเห็นแพทย์ ----------
 * แพทย์พิมพ์ความเห็น → ช่องความเห็นแพทย์ของ Standing order (so.op ของรายการแจก) + ผู้เขียน oBy / เวลา oAt · ช่องอื่นใน so เก็บไว้ (dx, rn, lab, nBy …)
 * ข้อความว่าง = ลบความเห็น · สิทธิ์เหมือนปุ่มอื่นในแถว Consult (dqMark) · Nurse ยืนยัน order แล้ว = แก้ไม่ได้ (เหมือน soNurse)
 * API 179 (8 ธ.ค.): ใช้ได้กับทุกจุดรับเคส (Call center · ภายใน · Walk in) เหมือนกัน · ภายใน / Walk in ไม่มีใบ Standing order = พยาบาลเห็นข้อความในแถบ Nurse → CT Order */
function soDoc(id, op, token) {
  const u = requireEdit_(token, EDIT_VIEWS.dq.concat(['consult']));
  const cut = (v, n) => String(v == null ? '' : v).trim().slice(0, n);
  op = cut(op, 1000);
  return withLock_(() => {
    const ss = ss_(), x = openRow_(ss, 'dq', null, cut(id, 80));
    if (!x.row) throw new Error('ไม่พบรายการนี้ (อาจถูกลบไปแล้ว) โหลดหน้าใหม่แล้วลองอีกครั้ง');
    if (String(x.cur.nurse || '')) throw new Error('Nurse ยืนยัน order แล้ว · ให้พยาบาลกดยกเลิกการยืนยันก่อนแก้ความเห็นแพทย์');
    let o = {};
    try { const v = JSON.parse(String(x.cur.so || '') || '{}'); if (v && typeof v === 'object' && !Array.isArray(v)) o = v; } catch (e) { o = {}; }
    if (op) { o.op = op; o.oBy = R8_WHO_(u); o.oAt = new Date().toISOString(); }
    else { delete o.op; delete o.oBy; delete o.oAt; }
    const so = JSON.stringify(o);
    if (so.length > 4000) throw new Error('ข้อความยาวเกินไป');
    const set = { so: so, updated: dqNow_() };
    writeFields_(x.sh, x.row, x.header, TABLES.dq.fields.filter(f => f[0] in set), set, x.vals);
    return Object.assign(x.cur, set);
  });
}
/* ---------- API 189 (10 ธ.ค.): แถบลงทะเบียน → แถบย่อย Standing order ----------
 * ดาวน์โหลดใบ Standing order (PDF / JPEG) ของ Call center ที่พยาบาลยืนยันแล้ว = บันทึกว่าดาวน์โหลดแล้ว (ผู้ที่บันทึกแถบลงทะเบียนได้)
 * soDl = เวลาดาวน์โหลดล่าสุด · soDlBy = ผู้ดาวน์โหลด · soDlF = ชนิดไฟล์ที่เคยดาวน์โหลด (pdf,jpg) · ไม่แก้ Updated (ไม่ใช่การแก้รายการ) */
function dqSoDl(id, fmt, token) {
  const u = requireEdit_(token, EDIT_VIEWS.reg);
  fmt = fmt === 'jpg' || fmt === 'pdf' ? fmt : '';
  if (!fmt) throw new Error('ชนิดไฟล์ไม่ถูกต้อง (PDF / JPEG)');
  return withLock_(() => {
    const ss = ss_(), x = soOpen_(ss, dqCut_(id, 80));   // API 237
    if (!x.row) throw new Error('ไม่พบรายการนี้ (อาจถูกลบไปแล้ว) โหลดหน้าใหม่แล้วลองอีกครั้ง');
    if (!String(x.cur.nurse || '')) throw new Error('Nurse ยังไม่ยืนยัน Standing order ของรายการนี้');
    const f = String(x.cur.soDlF || '').split(',').filter(v => v === 'pdf' || v === 'jpg');
    if (f.indexOf(fmt) < 0) f.push(fmt);
    const set = { soDl: dqNow_(), soDlBy: R8_WHO_(u), soDlF: f.join(',') };
    return x.save(set);
  });
}
/* ---------- API 94 (19 พ.ย.): แถบ Nurse → รับคำสั่งแพทย์ ----------
 * แพทย์ยังไม่สั่งวันนี้ = พยาบาลเลือกตัวเลือกแล้วยืนยัน (บันทึกคำสั่งแทนแพทย์ + ยืนยันในครั้งเดียว · src มี nurse) · แพทย์สั่งแล้ว = ยืนยันอย่างเดียว (ไม่เปลี่ยนคำสั่ง) */
function rtdNurse(rec, token) {
  const u = requireEdit_(token, EDIT_VIEWS.nurse);
  rec = rec && typeof rec === 'object' ? rec : {};
  const cw = CMTW_.indexOf(rec.cmtw) >= 0 ? rec.cmtw : '';   // API 128
  const cdOk = d => cw === 'tmr' && cmtdOk_(rec.cmtd, d) ? String(rec.cmtd) : '';   // API 144: CMT วันอื่น = วันที่เลือก
  const cut = (v, n) => String(v == null ? '' : v).trim().slice(0, n);
  const r = { date: cut(rec.date, 10), case: cut(rec.case, 80), hn: cut(rec.hn, 40), name: cut(rec.name, 200), doc: cut(rec.doc, 10).toUpperCase(), room: cut(rec.room, 60), src: cut(rec.src, 30),
    kind: rec.kind === 'ccrt' ? 'ccrt' : 'alone', rt: cut(rec.rt, 10), cmt: cut(rec.cmt, 10), note: cut(rec.note, 500) };
  if (!R8_DAY_(r.date)) throw new Error('วันที่ไม่ถูกต้อง');
  if (!r.case || !r.hn) throw new Error('ไม่มีข้อมูลผู้ป่วย');
  if (r.rt !== 'continue' && r.rt !== 'hold') throw new Error('เลือก Continue RT หรือ Hold RT');
  if (r.kind === 'ccrt') { if (r.cmt !== 'continue' && r.cmt !== 'hold') throw new Error('CCRT: เลือก Continue CMT หรือ Hold CMT ด้วย'); } else r.cmt = '';
  const who = R8_WHO_(u), now = new Date().toISOString();
  return withLock_(() => {
    const ss = ss_(), id = r.date + '|' + r.case, x = openRow_(ss, 'rtd', null, id);
    const mine = x.row && x.cur && /(^|,)nurse(,|$)/.test(String(x.cur.src || '')) && !String(x.cur.nurse || '');   // API 144: พยาบาลบันทึกแทนแล้วยกเลิกการยืนยัน = เลือกใหม่ได้
    if (x.row && x.cur && x.cur.rt && !mine) {   // แพทย์สั่งแล้ว: ยืนยันอย่างเดียว
      const set = { nurse: now, nurseBy: who, cmtw: cmtwOk_(x.cur) ? cw : '', cmtd: cmtwOk_(x.cur) ? cdOk(x.cur.date) : '' };
      writeFields_(x.sh, x.row, x.header, TABLES.rtd.fields.filter(f => f[0] in set), set, x.vals);
      const out = Object.assign(x.cur, set), c = rtdHold_(ss, out, true);
      if (c) out.caseRow = c;
      return out;
    }
    Object.assign(r, { id: id, src: (r.src ? r.src + ',' : '') + 'nurse', by: who + ' (พยาบาลแทนแพทย์)', at: now, nurse: now, nurseBy: who });
    r.cmtw = cmtwOk_(r) ? cw : '';
    r.cmtd = r.cmtw ? cdOk(r.date) : '';
    writeFields_(x.sh, x.row || x.sh.getLastRow() + 1, x.header, TABLES.rtd.fields, r, x.row ? x.vals : null);
    const c = rtdHold_(ss, r, true);
    if (c) r.caseRow = c;
    return r;
  });
}
/* ---------- API 128 (24 พ.ย.): CMT Today / CMT Tomorrow ----------
 * คำสั่ง CCRT + Continue RT + Continue CMT: พยาบาลยืนยันแบบ CMT Today (rc = ฉายก่อนแล้วให้เคมี RT→CMT · cr = ให้เคมีก่อนแล้วฉาย CMT→RT · ตารางวันฉายแสดงตามนั้น)
 * หรือ CMT Tomorrow (tmr = ยืนยัน ฉายได้วันนี้ · วันทำการถัดไปผู้ป่วยไปอยู่ Nurse → นัดเคมีบำบัด แล้วเลือก RT→CMT / CMT→RT ที่นั่น = ncallAtt what cmt) */
const CMTW_ = ['rc', 'cr', 'tmr'];
const cmtwOk_ = r => !!r && r.kind === 'ccrt' && String(r.rt) === 'continue' && String(r.cmt) === 'continue';
// API 144: วันให้เคมีที่เลือก (CMT วันอื่น) = หลังวันที่สั่ง ไม่เกิน 90 วัน
const cmtdOk_ = (v, from) => { if (!R8_DAY_(v) || !R8_DAY_(from) || String(v) <= String(from)) return false; const t = new Date(String(from) + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + 90); return String(v) <= t.toISOString().slice(0, 10); };
function nurseCmt(id, w, token) {
  const u = requireEdit_(token, EDIT_VIEWS.nurse);
  const p = String(w == null ? '' : w).split('|'), k = p[0], cd = p[1] || '';   // API 144: 'tmr|วันที่' = CMT วันอื่น · '' = ยกเลิก CMT (คงการยืนยัน RT)
  if (k && CMTW_.indexOf(k) < 0) throw new Error('เลือก CMT Today (RT→CMT / CMT→RT) หรือ CMT วันอื่น');
  if (cd && k !== 'tmr') throw new Error('วันให้เคมีใช้กับ CMT วันอื่นเท่านั้น');
  return withLock_(() => {
    const ss = ss_(), x = openRow_(ss, 'rtd', null, String(id || ''));
    if (!x.row) throw new Error('ไม่พบรายการนี้ (อาจถูกลบไปแล้ว) โหลดหน้าใหม่แล้วลองอีกครั้ง');
    if (!k) {
      const clr = { cmtw: '', cmtd: '' };
      writeFields_(x.sh, x.row, x.header, TABLES.rtd.fields.filter(f => f[0] in clr), clr, x.vals);
      return Object.assign(x.cur, clr);
    }
    if (!cmtwOk_(x.cur)) throw new Error('CMT Today / วันอื่น ใช้กับคำสั่ง CCRT + Continue RT + Continue CMT เท่านั้น');
    if (cd && !cmtdOk_(cd, x.cur.date)) throw new Error('วันให้เคมีต้องหลังวันที่สั่ง และไม่เกิน 90 วัน');
    const set = { nurse: new Date().toISOString(), nurseBy: R8_WHO_(u), cmtw: k, cmtd: cd };
    writeFields_(x.sh, x.row, x.header, TABLES.rtd.fields.filter(f => f[0] in set), set, x.vals);
    const out = Object.assign(x.cur, set), c = rtdHold_(ss, out, true);
    if (c) out.caseRow = c;
    return out;
  });
}
/* ---------- API 100 (20 พ.ย.): สถานะเครื่อง (Machine status) · แสดงทุกแถบ · ประวัติในชีต MachineLog ใช้วิเคราะห์ uptime / downtime ---------- */
const MST_STATUS = ['ready', 'qc', 'part', 'down', 'repair', 'test', 'pm', 'sys', 'qaw', 'qam', 'qaa', 'intr'];
const MST_QA = ['qaw', 'qam', 'qaa'];   // API 198: QA Weekly / Monthly / Annual · รายการตรวจตามชนิดเครื่องอยู่ที่หน้าเว็บ (ตั้งค่า → สถานะเครื่อง) · เซิร์ฟเวอร์เก็บผลติ๊กของช่วงนั้น
const MST_QA_RES = ['qc'].concat(MST_QA);   // API 200: สถานะที่เก็บผลติ๊กรายการตรวจ (qc = Daily QA · ยังนับเป็นเวลาใช้งานได้ ไม่ใช่ QA ตามรอบ)
const MST_RELEASE = ['ready', 'qc', 'part', 'qaw', 'qam', 'qaa'];   // 205: สถานะที่ใช้งานเครื่องได้ = ปล่อยเครื่อง (หลังซ่อมต้องเป็น MP / แอดมิน)
// 205 (ข้อ 3): ช่วงซ่อม / ทดสอบหลังซ่อมล่าสุดที่ยังไม่มีการปล่อยเครื่องตามมา (รอ MP ปล่อยเครื่อง) · rows = ช่วงสถานะของเครื่องเดียว เรียงตามเวลาเริ่ม · ไม่มี = null
function mstFixPending_(rows) {
  let fix = null;
  (rows || []).forEach(y => { if (y.status === 'repair' || y.status === 'test') fix = y; else if (MST_RELEASE.indexOf(y.status) >= 0) fix = null; });
  return fix;
}
const MST_EVENT = 'intr';   // API 103: Interrupt (Reset แล้วหาย ใช้งานต่อได้) = เหตุการณ์ ณ เวลาหนึ่ง (เริ่ม = สิ้นสุด) · สถานะของเครื่องไม่เปลี่ยน · ไม่อยู่ในลำดับช่วงสถานะ
const MST_ROLES = ['RTT', 'MP'];   // ตำแหน่งที่ตั้งสถานะได้ (ตั้งค่า → สถานะเครื่อง · config.machine.roles) · แอดมินตั้งได้เสมอ
const MST_NAME = { ready: 'พร้อมใช้', qc: 'Daily QA / QC', part: 'ใช้ได้บางส่วน', down: 'เครื่องเสีย', repair: 'กำลังซ่อม', test: 'ทดสอบหลังซ่อม', pm: 'PM ตามกำหนด', sys: 'ระบบสนับสนุนล่ม', qaw: 'QA Weekly', qam: 'QA Monthly', qaa: 'QA Annual', intr: 'Interrupt' };
// API 198: ผลติ๊กรายการตรวจของ QA ตามรอบ · รับ JSON (ข้อความ) หรืออาร์เรย์ [[รายการ, สถานะ], ...] · สถานะ 0 ยังไม่ตรวจ | 1 ผ่าน | 2 ไม่ผ่าน | 3 N/A
// สูงสุด 200 รายการ (API 199 · เดิม 60) รายการละ 150 ตัวอักษร (ซ้ำ = ตัดออก) · ไม่มีรายการ = ว่าง
function mstQa_(v) {
  let a = v;
  if (typeof a === 'string') { try { a = JSON.parse(a || '[]'); } catch (e) { a = []; } }
  if (!Array.isArray(a)) return '';
  const out = [], seen = {};
  a.forEach(x => {
    if (!Array.isArray(x) || out.length >= 200) return;
    const t = String(x[0] == null ? '' : x[0]).replace(/\s+/g, ' ').trim().slice(0, 150), s = Math.floor(+x[1]);
    if (!t || seen[t]) return;
    seen[t] = 1;
    const st = s >= 0 && s <= 3 ? s : 0, val = st === 2 ? String(x[2] == null ? '' : x[2]).replace(/\s+/g, ' ').trim().slice(0, 80) : '';   // API 209: ค่าที่วัดได้ของข้อที่ไม่ผ่าน
    out.push(val ? [t, st, val] : [t, st]);
  });
  return out.length ? JSON.stringify(out) : '';
}
// API 209: Daily QA (qc) ข้อที่ไม่ผ่านใหม่ (ผลก่อนหน้าของช่วงเดียวกันยังไม่ไม่ผ่าน) = ประกาศ (ด่วน · ถึงสิ้นวัน) ถึงอาชีพใน config.machine.qaNtf
// API 210: ทุกรอบ QA (qc · qaw · qam · qaa) · ข้อความขึ้นต้นด้วยชื่อรอบ (Daily QA / QA Weekly / QA Monthly / QA Annual)
const MST_QA_NTF = { qc: 'Daily QA', qaw: 'QA Weekly', qam: 'QA Monthly', qaa: 'QA Annual' };
// ยังไม่ตั้ง = MP · ว่าง = ไม่ประกาศ · ข้อความ "Daily QA <เครื่อง> ไม่ผ่าน n รายการ: รายการ = ค่า ; ..." · เรียกภายใต้ล็อก · ผิดพลาด = ไม่ประกาศ (สถานะเครื่องบันทึกตามปกติ)
function mstQaNtf_(ss, cfg, u, machine, prev, cur, status) {
  try {
    if (!MST_QA_NTF[status || 'qc']) return [];
    const mc = cfg && cfg.machine && typeof cfg.machine === 'object' ? cfg.machine : {};
    const roles = ntfRa_(cfg, Array.isArray(mc.qaNtf) ? lkRoles_(mc.qaNtf) : ['MP']);
    if (!roles.length) return [];
    const parse = v => { try { const a = JSON.parse(String(v || '[]')); return Array.isArray(a) ? a.filter(x => Array.isArray(x)) : []; } catch (e) { return []; } };
    const was = {};
    parse(prev).forEach(x => { if (+x[1] === 2) was[String(x[0])] = 1; });
    const ng = parse(cur).filter(x => +x[1] === 2 && !was[String(x[0])]);
    if (!ng.length) return [];
    const m = (Array.isArray(mc.list) ? mc.list : []).filter(y => y && String(y.id) === machine)[0], label = String((m && m.label) || machine).replace(/^CT:/, 'CT ');
    const item = x => { const t = String(x[0]), j = t.lastIndexOf(' · '), v = String(x[2] == null ? '' : x[2]).trim(); return (j > 0 ? t.slice(0, j) : t) + (v ? ' = ' + v : ''); };
    const text = (MST_QA_NTF[status || 'qc'] + ' ' + label + ' ไม่ผ่าน ' + ng.length + ' รายการ: ' + ng.map(item).join(' ; ')).replace(/\s+/g, ' ').trim().slice(0, 300);
    const x = openRow_(ss, 'notify', null, '');
    const r = { id: Utilities.getUuid(), text: text, roles: roles.join(', '), level: 'urgent', until: today_(ss), by: String(u.name || u.username || u.me || ''), byUser: String(u.username || u.me || ''),
      at: new Date().toISOString(), acks: '{}', cancelBy: '', cancelAt: '', kind: 'general', hn: '', pname: '', from: '', tgAt: '', doc: '' };
    writeFields_(x.sh, x.sh.getLastRow() + 1, x.header, TABLES.notify.fields, r, null);
    return [r];
  } catch (e) { console.log('mstQaNtf ' + e); return []; }
}
// API 235 (MD3 · 29 ธ.ค.): เครื่องเสีย → Telegram ทุกกลุ่ม (ทุกอาชีพที่เลือกกลุ่มไว้ + กลุ่มรวม + กลุ่ม log · กลุ่มเดียวกันส่งครั้งเดียว)
// ส่งเมื่อเริ่มเสีย: เปลี่ยนจากสถานะอื่นเป็น เครื่องเสีย หรือ กำลังซ่อม · เสีย ↔ ซ่อม / ทดสอบหลังซ่อม → ซ่อม / แก้รายละเอียด = ไม่ส่งซ้ำ · ทดสอบหลังซ่อม → เครื่องเสีย = ส่ง
// เฉพาะ Telegram (หน้าเว็บมีแถบเตือนสถานะเครื่องอยู่แล้ว) · ตัด HN ในหมายเหตุ · คืน { sent, ok } หรือ null = ไม่ได้ส่ง
const mstDownNew_ = (from, to) => (to === 'down' ? from !== 'down' && from !== 'repair' : to === 'repair' ? ['down', 'repair', 'test'].indexOf(from) < 0 : false);
// API 236 (MD4): หลังเสีย ตั้งเป็น พร้อมใช้ หรือ ใช้ได้บางส่วน = ประกาศกลับมาใช้ได้ (ผ่านทดสอบ / QA คั่นกลางก็นับ) · คืนเวลาที่เริ่มเสียครั้งแรกตั้งแต่พร้อมใช้ครั้งก่อน · '' = ไม่ต้องประกาศ
// rows = ช่วงสถานะของเครื่อง เรียงตามเวลา (ก่อนตั้งสถานะใหม่)
function mstUpNew_(rows, to) {
  if ((to !== 'ready' && to !== 'part') || !rows.length || rows[rows.length - 1].status === to) return '';
  let t = '';
  for (let i = rows.length - 1; i >= 0 && rows[i].status !== 'ready' && !(to === 'part' && rows[i].status === 'part'); i--) if (rows[i].status === 'down' || rows[i].status === 'repair') t = String(rows[i].from);
  return t;
}
function mstDownTg_(cfg, tz, r, since) {
  try {
    const list = cfg && cfg.machine && Array.isArray(cfg.machine.list) ? cfg.machine.list : [], m = list.filter(y => y && String(y.id) === r.machine)[0];
    const label = String((m && m.label) || r.machine).replace(/^CT:/, 'CT '), t = v => Utilities.formatDate(new Date(v), tz, 'dd/MM HH:mm') + ' น.';
    const cut = v => String(v || '').replace(/HN\s*[:.]?\s*[0-9][0-9A-Za-z-]*/gi, 'HN (ไม่แสดง)');
    const mins = since ? Math.max(0, Math.round((new Date(r.from) - new Date(since)) / 60000)) : 0, dd = Math.floor(mins / 1440), hh = Math.floor(mins % 1440 / 60), mm = mins % 60;
    const text = since ? ['เครื่องใช้ได้แล้ว: ' + label + (r.status === 'part' ? ' (ใช้ได้บางส่วน)' : ' พร้อมใช้งาน') + ' ตั้งแต่ ' + t(r.from), 'เสียตั้งแต่ ' + t(since) + ' รวม ' + ([dd ? dd + ' วัน' : '', hh ? hh + ' ชม.' : '', mm ? mm + ' นาที' : ''].filter(Boolean).join(' ') || 'ไม่ถึง 1 นาที'), r.status === 'part' && r.cat ? 'อาการ: ' + cut(r.cat) : '', r.note ? 'หมายเหตุ: ' + cut(r.note) : ''].filter(Boolean).join('\n')
      : ['เครื่องเสีย: ' + label + (r.status === 'repair' ? ' (กำลังซ่อม)' : ' ใช้งานไม่ได้') + ' ตั้งแต่ ' + t(r.from), r.cat ? 'อาการ: ' + cut(r.cat) : '', r.note ? 'หมายเหตุ: ' + cut(r.note) : '', r.eta ? 'คาดว่าเสร็จ: ' + t(r.eta) : ''].filter(Boolean).join('\n');
    return tgNotify_(cfg, [{ kind: 'general', level: since ? 'normal' : 'urgent', text: text, roles: Object.keys(tgCfg_(cfg).chats).join(', '), by: r.by, force: true }]) || null;
  } catch (e) { console.log('mstDownTg ' + e); return null; }
}
function mstRoles_(cfg) {
  const r = cfg && cfg.machine && Array.isArray(cfg.machine.roles) ? cfg.machine.roles.map(x => String(x || '').trim()).filter(x => /^[\w -]{1,20}$/.test(x)) : null;
  return r && r.length ? r : MST_ROLES.slice();
}
// ช่วงสถานะที่ยังเปิดอยู่ทั้งหมด + ที่เริ่มในรอบ 400 วัน
function recentMlog_(ss) {
  const from = new Date(Date.now() - 400 * 864e5).toISOString();
  return readTable_(ss, 'mlog').filter(x => !String(x.to || '').trim() || String(x.from) >= from);
}
// API 201 (12 ธ.ค.): รอบ QA ที่สิ้นสุดแล้วและเริ่มก่อนช่วง 400 วันของ recentMlog_ (เช่น ประวัติที่นำเข้าย้อนหลัง) · อ่านอย่างเดียว · ผู้ที่เข้าสู่ระบบแล้วเห็นได้เหมือนสถานะเครื่อง
function machineQaOld(rec, token) {
  const ss = ss_(), cfg = readConfig_(ss) || {};
  who_(token, ss, cfg);
  const from = new Date(Date.now() - 400 * 864e5).toISOString();
  return { rows: readTable_(ss, 'mlog').filter(x => MST_QA.indexOf(String(x.status)) >= 0 && String(x.to || '').trim() && String(x.from) < from) };
}
/**
 * ตั้งสถานะเครื่อง: ปิดช่วงสถานะปัจจุบันของเครื่องนั้น (to = เวลาเริ่มของสถานะใหม่) แล้วเพิ่มแถวใหม่ · สถานะเดิม = แก้รายละเอียดของช่วงปัจจุบัน
 * rec = { machine, status, from (เวลาเริ่ม ISO · ว่าง = ตอนนี้ · ย้อนหลังได้ไม่ก่อนเวลาเริ่มของสถานะปัจจุบัน), cat, note, eta, wait, qa, qaEnd }
 * API 198: qa = ผลติ๊กรายการตรวจของสถานะ QA (qaw / qam / qaa) · qaEnd = ผลของช่วง QA ปัจจุบันที่กำลังปิด (ตั้งสถานะใหม่พร้อมติ๊กผลครั้งเดียว)
 * API 101: สถานะเดิม + from = แก้เวลาเริ่มของช่วงปัจจุบัน (เช่น เสียจริงก่อนเวลาที่กด) · ช่วงก่อนหน้า (สิ้นสุด = เวลาเริ่มเดิม) สิ้นสุดตามเวลาใหม่ · ต้องหลังเวลาเริ่มของช่วงก่อนหน้า
 * ตั้งได้: ตำแหน่งใน config.machine.roles (เริ่มต้น RTT, MP) และแอดมิน · กำลังซ่อม / ทดสอบหลังซ่อม → พร้อมใช้ / QC / ใช้ได้บางส่วน / QA (API 198) = MP หรือแอดมินเท่านั้น (ตรวจ QA ก่อนปล่อยเครื่อง)
 * ไม่ใช้รหัส PIN (กดได้เร็วตอนเครื่องเสีย) · บันทึกผู้ตั้งทุกครั้ง · คืน { rows: [ช่วงที่ปิด, ช่วงใหม่] }
 */
function machineSet(rec, token) {
  const ss0 = ss_(), cfg = readConfig_(ss0) || {}, u = who_(token, ss0, cfg);
  rec = rec && typeof rec === 'object' ? rec : {};
  const cut = (v, n) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n);
  const admin = u.via === 'google' || !!u.isAdmin, role = String(u.role || ''), roles = mstRoles_(cfg);
  if (!admin && !roles.some(r => r.toLowerCase() === role.toLowerCase())) throw new Error('ตำแหน่ง ' + (role || '-') + ' ตั้งสถานะเครื่องไม่ได้ (ตั้งได้: ' + roles.join(', ') + ' และแอดมิน · ตั้งค่า → สถานะเครื่อง)');
  const machine = cut(rec.machine, 60), status = cut(rec.status, 10);
  if (!machine) throw new Error('ไม่ได้ระบุเครื่อง');
  if (MST_STATUS.indexOf(status) < 0) throw new Error('สถานะไม่ถูกต้อง');
  const now = new Date(), fd = cut(rec.from, 40) ? new Date(cut(rec.from, 40)) : now;
  if (isNaN(fd.getTime())) throw new Error('เวลาเริ่มไม่ถูกต้อง');
  if (fd.getTime() > now.getTime() + 5 * 60000) throw new Error('เวลาเริ่มอยู่ในอนาคต');
  let from = fd.toISOString();
  const fromSet = !!cut(rec.from, 40);
  let eta = cut(rec.eta, 40);
  if (eta) { const e = new Date(eta); if (isNaN(e.getTime())) throw new Error('เวลาที่คาดว่าเสร็จไม่ถูกต้อง'); eta = e.toISOString(); }
  const wait = rec.wait === '' || rec.wait == null || !isFinite(+rec.wait) ? '' : String(Math.max(0, Math.min(999, Math.floor(+rec.wait))));
  const who = String(u.name || u.username || u.me || '');
  if (status === MST_EVENT) {   // API 103: Interrupt = เพิ่มหนึ่งแถว (เริ่ม = สิ้นสุด = เวลาที่เกิด) · ช่วงสถานะปัจจุบันไม่ถูกปิด
    return withLock_(() => {
      const ss = ss_(), x = openRow_(ss, 'mlog', null, '');
      const r = { id: Utilities.getUuid(), machine: machine, status: status, from: from, to: from, cat: cut(rec.cat, 60), note: cut(rec.note, 500), eta: '', wait: '', by: who, role: admin && !role ? 'Admin' : role, at: now.toISOString(), editBy: '', editAt: '', energy: cut(rec.energy, 60) };   // API 106: เลือกได้หลายพลังงาน
      writeFields_(x.sh, x.sh.getLastRow() + 1, x.header, TABLES.mlog.fields, r, null);
      return { rows: [r] };
    });
  }
  let down = null;
  const res = withLock_(() => {
    const ss = ss_();
    let ntf = [];   // API 209: Daily QA ไม่ผ่าน · API 210: ทุกรอบ QA
    const mine = readCols_(ss, 'mlog', null, ['machine', 'status', 'from', 'to']).filter(x => x.machine === machine && x.status !== MST_EVENT).sort((a, b) => String(a.from).localeCompare(String(b.from)));
    const open = mine.filter(x => !String(x.to || '').trim()).pop() || null;
    const when = v => Utilities.formatDate(new Date(v), tz_(ss), 'yyyy-MM-dd HH:mm');
    const info = { cat: status === 'ready' ? '' : cut(rec.cat, 60), note: cut(rec.note, 500), eta: status === 'ready' ? '' : eta, qa: MST_QA_RES.indexOf(status) >= 0 ? mstQa_(rec.qa) : '' };   // API 198: qa · API 200: + qc (Daily QA)
    if (open && open.status === status) {   // สถานะเดิม: แก้รายละเอียดของช่วงปัจจุบัน (ไม่เพิ่มแถว)
      const x = openRow_(ss, 'mlog', null, open.id), set = Object.assign({}, info, { editBy: who, editAt: now.toISOString() }), out = [];
      if (rec.qa == null) delete set.qa;   // API 198: ไม่ได้ส่งผล QA มา (หน้าเว็บรุ่นก่อน) = ผลเดิมคงอยู่
      if (fromSet && from !== String(open.from)) {   // API 101: แก้เวลาเริ่มของช่วงปัจจุบัน · ช่วงก่อนหน้าสิ้นสุดตาม (ช่วงต่อกันไม่มีช่องว่าง)
        const prev = mine.filter(y => y.id !== open.id && String(y.to) === String(open.from)).pop() || null;
        if (prev && from <= String(prev.from)) throw new Error('เวลาเริ่มต้องหลังเวลาเริ่มของสถานะก่อนหน้า (' + MST_NAME[prev.status] + ' เริ่ม ' + when(prev.from) + ')');
        if (prev) { const p = openRow_(ss, 'mlog', null, prev.id); if (p.row) out.push(saveRow_(p, TABLES.mlog.fields.filter(f => f[0] === 'to'), { to: from })); }
        set.from = from;
      }
      out.push(saveRow_(x, TABLES.mlog.fields.filter(f => f[0] in set), set));
      if (MST_QA_NTF[status] && 'qa' in set && x.row) ntf = mstQaNtf_(ss, cfg, u, machine, x.cur && x.cur.qa, set.qa, status);   // API 209 · 210: ทุกรอบ QA
      return { rows: out, ntf: ntf };
    }
    // ซ่อมเสร็จ: ปล่อยเครื่องให้ใช้ได้เฉพาะ MP / แอดมิน
    // 205 (ข้อ 3): นับจากการซ่อมครั้งล่าสุด ไม่ใช่แค่สถานะปัจจุบัน · เดิม กำลังซ่อม → เครื่องเสีย → พร้อมใช้ = RTT ปล่อยเครื่องเองได้โดยไม่ผ่าน MP
    const fixAt = mstFixPending_(mine);
    if (fixAt && MST_RELEASE.indexOf(status) >= 0 && !admin && role.toUpperCase() !== 'MP') {
      throw new Error('ปล่อยเครื่องหลังซ่อม (' + MST_NAME[fixAt.status] + (open && open.status !== fixAt.status ? ' → ' + MST_NAME[open.status] : '') + ' → ' + MST_NAME[status] + ') ได้เฉพาะ MP (ตรวจ QA ก่อนใช้งาน) · ตั้งเป็น "ทดสอบหลังซ่อม" แล้วแจ้ง MP');
    }
    if (open && from < String(open.from) && new Date(open.from).getTime() - fd.getTime() < 60000) from = String(open.from);   // ช่องเวลาละเอียดถึงนาที: นาทีเดียวกับเวลาเริ่มของสถานะปัจจุบัน = เริ่มต่อกันพอดี
    if (open && from < String(open.from)) throw new Error('เวลาเริ่มต้องไม่ก่อนเวลาเริ่มของสถานะปัจจุบัน (' + MST_NAME[open.status] + ' เริ่ม ' + when(open.from) + ')');
    const out = [], x = openRow_(ss, 'mlog', null, open ? open.id : '');   // ไม่มีช่วงเปิด = ได้ชีตและหัวคอลัมน์ (ไม่อ่านแถว)
    const end = { to: from };
    if (open && MST_QA_RES.indexOf(open.status) >= 0 && rec.qaEnd != null && rec.qaEnd !== '') end.qa = mstQa_(rec.qaEnd);   // API 198: ผลติ๊กของช่วง QA ที่กำลังปิด
    if (open && x.row) out.push(saveRow_(x, TABLES.mlog.fields.filter(f => f[0] in end), end));
    if (open && x.row && MST_QA_NTF[open.status] && 'qa' in end) ntf = ntf.concat(mstQaNtf_(ss, cfg, u, machine, x.cur && x.cur.qa, end.qa, open.status));   // API 209: ปิดช่วง Daily QA พร้อมผล · 210: ทุกรอบ QA
    const r = Object.assign({ id: Utilities.getUuid(), machine: machine, status: status, from: from, to: '', wait: wait, by: who, role: admin && !role ? 'Admin' : role, at: now.toISOString(), editBy: '', editAt: '', energy: '' }, info);
    writeFields_(x.sh, x.sh.getLastRow() + 1, x.header, TABLES.mlog.fields, r, null);
    out.push(r);
    if (MST_QA_NTF[status] && r.qa) ntf = ntf.concat(mstQaNtf_(ss, cfg, u, machine, '', r.qa, status));   // API 209: ตั้ง Daily QA พร้อมผล · 210: ทุกรอบ QA
    if (mstDownNew_(open ? open.status : 'ready', status)) down = { r: r, tz: tz_(ss) };   // API 235
    else { const since = mstUpNew_(mine, status); if (since) down = { r: r, tz: tz_(ss), since: since }; }   // API 236
    return { rows: out, ntf: ntf };
  });
  if (res.ntf && res.ntf.length) tgNotify_(cfg, res.ntf);   // API 209: Telegram หลังปล่อยล็อก (210: ทุกรอบ QA)
  if (down) { const t = mstDownTg_(cfg, down.tz, down.r, down.since); if (t) res.tg = t; }   // API 235: ผลการส่ง (หน้าเว็บบอกผู้ตั้ง)
  return res;
}
/**
 * API 102: แอดมินแก้ไข / ลบช่วงสถานะในประวัติ (ชีต MachineLog) · ช่วงข้างเคียงขยับตามให้ประวัติต่อกันไม่มีช่องว่าง · ทุกครั้งลงประวัติการแก้ไข (AuditLog)
 * rec = { id, del: true } | { id, status, from, to, cat, note, eta }
 *   ลบ: ช่วงก่อนหน้ายาวต่อถึงจุดสิ้นสุดของช่วงที่ลบ · ลบช่วงปัจจุบัน = เครื่องกลับเป็นสถานะก่อนหน้า (ไม่มี = พร้อมใช้)
 *   แก้: เวลาเริ่มเปลี่ยน = ช่วงก่อนหน้าสิ้นสุดตาม · เวลาสิ้นสุดเปลี่ยน = ช่วงถัดไปเริ่มตาม · ช่วงปัจจุบัน (ยังไม่สิ้นสุด) แก้เวลาสิ้นสุดไม่ได้ · ห้ามทับช่วงอื่นของเครื่องเดียวกัน
 * คืน { rows: [แถวที่เปลี่ยน], del: [id ที่ลบ] }
 */
function machineLogEdit(rec, token) {
  const ss0 = ss_(), cfg = readConfig_(ss0) || {}, u = who_(token, ss0, cfg);
  if (!(u.via === 'google' || u.isAdmin)) throw new Error('แก้ไข / ลบประวัติสถานะเครื่องได้เฉพาะแอดมิน');
  rec = rec && typeof rec === 'object' ? rec : {};
  const cut = (v, n) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n);
  const id = cut(rec.id, 80), now = new Date(), who = String(u.name || u.username || u.me || '');
  if (!id) throw new Error('ไม่ได้ระบุรายการ');
  const time = (v, what, future) => {
    const d = new Date(cut(v, 40));
    if (!cut(v, 40) || isNaN(d.getTime())) throw new Error(what + 'ไม่ถูกต้อง');
    if (!future && d.getTime() > now.getTime() + 5 * 60000) throw new Error(what + 'อยู่ในอนาคต');
    return d.toISOString();
  };
  return withLock_(() => {
    const ss = ss_(), S = v => String(v == null ? '' : v).trim(), when = v => Utilities.formatDate(new Date(v), tz_(ss), 'yyyy-MM-dd HH:mm');
    const all = readCols_(ss, 'mlog', null, ['machine', 'status', 'from', 'to']), cur = all.filter(x => x.id === id)[0];
    if (!cur) throw new Error('ไม่พบรายการนี้ในประวัติ (อาจถูกลบไปแล้ว) · โหลดหน้าใหม่แล้วลองอีกครั้ง');
    // เรียงตามเวลาเริ่ม · เริ่มพร้อมกัน = ช่วงที่สิ้นสุดก่อนอยู่ก่อน ช่วงที่ยังไม่สิ้นสุดอยู่ท้าย (เทียบข้อความตรง ๆ: localeCompare จัดสัญลักษณ์ไว้ก่อนตัวเลข)
    const cmp = (x, y) => (x < y ? -1 : x > y ? 1 : 0), END = '\uffff';
    const order = (a, b) => cmp(S(a.from), S(b.from)) || cmp(S(a.to) || END, S(b.to) || END);
    const out = [];
    const put = (rid, set) => { const x = openRow_(ss, 'mlog', null, rid); if (x.row) out.push(saveRow_(x, TABLES.mlog.fields.filter(f => f[0] in set), set)); };
    if (cur.status === MST_EVENT) {   // API 103: Interrupt (เหตุการณ์) ไม่มีช่วงข้างเคียง
      if (rec.del === true) { const x = openRow_(ss, 'mlog', null, id); if (x.row) delRow_(x.sh, x.row, x.header, x.vals); return { rows: [], del: [id] }; }
      const at = time(rec.from, 'เวลาที่เกิด');
      put(id, { from: at, to: at, cat: cut(rec.cat, 60), note: cut(rec.note, 500), energy: cut(rec.energy, 60), editBy: who, editAt: now.toISOString() });
      return { rows: out, del: [] };
    }
    if (cut(rec.status, 10) === MST_EVENT) throw new Error('เปลี่ยนช่วงสถานะเป็น Interrupt ไม่ได้ (บันทึก Interrupt ใหม่จากหน้าต่างสถานะเครื่อง)');
    const mine = all.filter(x => x.machine === cur.machine && x.id !== id && x.status !== MST_EVENT).sort(order);
    const prev = mine.filter(y => S(y.to) && S(y.to) === S(cur.from)).pop() || null;
    const next = S(cur.to) ? mine.filter(y => S(y.from) === S(cur.to))[0] || null : null;
    if (rec.del === true) {
      if (prev) put(prev.id, { to: S(cur.to) });
      const x = openRow_(ss, 'mlog', null, id);
      if (x.row) delRow_(x.sh, x.row, x.header, x.vals);
      return { rows: out, del: [id] };
    }
    const status = cut(rec.status, 10);
    if (MST_STATUS.indexOf(status) < 0) throw new Error('สถานะไม่ถูกต้อง');
    const open = !S(cur.to), from = time(rec.from, 'เวลาเริ่ม'), to = open ? '' : time(rec.to, 'เวลาสิ้นสุด');
    if (to && to < from) throw new Error('เวลาสิ้นสุดต้องไม่ก่อนเวลาเริ่ม');
    const eta = status !== 'ready' && cut(rec.eta, 40) ? time(rec.eta, 'เวลาที่คาดว่าเสร็จ', true) : '';
    // ช่วงข้างเคียงขยับตาม แล้วตรวจทุกช่วงของเครื่องนี้: ไม่ทับกัน · มีช่วงที่ยังไม่สิ้นสุดได้เฉพาะช่วงสุดท้าย
    const plan = mine.map(y => ({ id: y.id, status: y.status, from: S(y.from), to: S(y.to) }));
    const pv = prev ? plan.filter(y => y.id === prev.id)[0] : null, nx = next ? plan.filter(y => y.id === next.id)[0] : null;
    if (pv && from !== S(cur.from)) pv.to = from;
    if (nx && to !== S(cur.to)) nx.from = to;
    plan.push({ id: id, status: status, from: from, to: to });
    plan.sort(order);
    // ช่วงข้างเคียงที่ขยับตามแล้วติดลบ = เวลาใหม่เลยช่วงนั้นไป (ตรวจก่อน: ข้อความตรงประเด็นกว่า "ทับ")
    [[pv, prev], [nx, next]].forEach(q => {
      if (q[0] && q[0].to && q[0].to < q[0].from) throw new Error('เวลาใหม่เลยช่วง ' + MST_NAME[q[1].status] + ' ที่อยู่ติดกัน (' + when(q[1].from) + (S(q[1].to) ? ' → ' + when(q[1].to) : '') + ') · แก้ / ลบช่วงนั้นก่อน หรือเลือกเวลาที่ไม่เลยช่วงนั้น');
    });
    plan.forEach((a, i) => {
      const b = plan[i + 1];
      if (b && (!a.to || a.to > b.from)) { const o = a.id === id ? b : a; throw new Error('ช่วงเวลาทับกับช่วง ' + MST_NAME[o.status] + ' ของเครื่องนี้ (เริ่ม ' + when(o.from) + ')'); }
    });
    if (pv && pv.to !== S(prev.to)) put(prev.id, { to: pv.to });
    if (nx && nx.from !== S(next.from)) put(next.id, { from: nx.from });
    const set = { status: status, from: from, cat: status === 'ready' ? '' : cut(rec.cat, 60), note: cut(rec.note, 500), eta: eta, editBy: who, editAt: now.toISOString() };
    if (!open) set.to = to;
    put(id, set);
    return { rows: out, del: [] };
  });
}

/* ---------- API 109 (21 พ.ย.): ประกาศ · ตัววิ่งใต้แถบเมนูของอาชีพที่แจ้ง · กดรับทราบ (คนแรกของอาชีพ) = หายจากทุกคนในอาชีพนั้น · หมดอายุ = หายเอง ---------- */
const NTF_DAYS = 120;   // ส่งประกาศย้อนหลังกี่วัน (ประวัติ) · ชีต Notices เก็บทั้งหมด
const NTF_MAX_DAYS = 30;   // แสดงได้นานสุดกี่วันนับจากวันส่ง
const ntfRoles_ = v => String(v || '').split(',').map(x => x.trim()).filter(Boolean);
// API 161: ทุกประกาศที่แจ้ง RTT แจ้ง RA ด้วย · ตำแหน่ง RTT / RA = ตั้งค่า → ตารางวันฉาย (config.dutyRoles · ค่าเริ่มต้น RTT / RA) · ไม่สนตัวพิมพ์เล็ก-ใหญ่
function ntfRa_(cfg, roles) {
  const list = (Array.isArray(roles) ? roles : ntfRoles_(roles)).map(x => String(x || '').trim()).filter(Boolean), dr = dutyRoles_(cfg);
  const have = list.map(x => x.toLowerCase());
  if (!dr.rtt.some(r => have.indexOf(r.toLowerCase()) >= 0)) return list;
  dr.ra.forEach(r => { if (/^[\w -]{1,20}$/.test(r) && have.indexOf(r.toLowerCase()) < 0) { list.push(r); have.push(r.toLowerCase()); } });
  return list;
}
function ntfAcks_(v) {
  let a = null;
  try { a = JSON.parse(String(v || '{}')); } catch (e) { a = null; }
  return a && typeof a === 'object' && !Array.isArray(a) ? a : {};
}
// API 110: สิทธิ์ประกาศ = แถว "ประกาศ" ใน ตั้งค่า → แถบเมนู · '' = ไม่เห็น · view = รับ (และกดรับทราบ) · edit = ส่งได้
// ยังไม่ตั้ง (ไม่มีแถว หรือไม่มีคอลัมน์ของตำแหน่งนั้น) = ส่งได้ทุกตำแหน่งของแผนก · หน่วยงานภายนอกของ Treatment Summary = ไม่เห็น
function ntfAccess_(cfg, u) {
  if (!u) return '';
  if (u.via === 'google') return 'edit';
  const nav = cfg && Array.isArray(cfg.nav) ? cfg.nav : [], x = nav.filter(n => n && n.view === 'notify')[0];
  const acc = x && x.access && typeof x.access === 'object' ? x.access : {};
  const pick = r => (Object.prototype.hasOwnProperty.call(acc, r) ? (acc[r] === 'edit' || acc[r] === 'view' ? acc[r] : '') : null);
  const own = () => { const r = String(u.role || '').trim(); if (!r || txsOuter_(cfg, r)) return ''; const a = pick(r); return a === null ? 'edit' : a; };
  if (u.isAdmin) { const a = pick(ADMIN_ROLE); return a === null ? 'edit' : a; }
  if (u.isSub && ['edit', 'view', ''].indexOf(acc[SUB_ROLE]) >= 0) return acc[SUB_ROLE];   // แอดมินรอง "ตามตำแหน่ง" = คอลัมน์ตำแหน่งของตัวเอง
  return own();
}
const ntfCanSend_ = (u, cfg) => ntfAccess_(cfg, u) === 'edit';
const NTF_HN_RE = /^[A-Za-z0-9-]{3,20}$/;
// API 150 (27 พ.ย.): ตั้งเวลาประกาศ · from = เวลาเริ่มแสดง (ISO) · ว่าง หรือไม่เกิน 1 นาทีจากนี้ = แสดงทันที · ล่วงหน้าได้ไม่เกิน NTF_MAX_DAYS วัน (+1 วันให้เลือกเวลาของวันสุดท้ายได้)
function ntfFrom_(v) {
  const s = String(v == null ? '' : v).trim();
  if (!s) return '';
  const t = Date.parse(s);
  if (isNaN(t)) throw new Error('เวลาเริ่มแสดงไม่ถูกต้อง');
  if (t <= Date.now() + 60000) return '';
  if (t > Date.now() + (NTF_MAX_DAYS + 1) * 864e5) throw new Error('ตั้งเวลาล่วงหน้าได้ไม่เกิน ' + NTF_MAX_DAYS + ' วัน');
  return new Date(t).toISOString();
}
// API 151: ตัวย่อแพทย์ (รหัสแพทย์ในตั้งค่า เช่น SC) · ตัวอักษร / ตัวเลข / ไทย ไม่เกิน 10 ตัว
const ntfDoc_ = v => String(v == null ? '' : v).replace(/[^0-9A-Za-z\u0E00-\u0E7F._-]/g, '').toUpperCase().slice(0, 10);
const ntfWait_ = n => !String(n.cancelAt || '') && !!String(n.from || '') && Date.parse(String(n.from)) > Date.now();   // ตั้งเวลาไว้ ยังไม่ถึงเวลา
function recentNotify_(ss) {
  const from = new Date(Date.now() - NTF_DAYS * 864e5).toISOString();
  return readTable_(ss, 'notify').filter(x => String(x.at || '') >= from);
}
/**
 * ส่งประกาศ · rec = { text (ไม่เกิน 300 ตัวอักษร), roles: [อาชีพ], level: normal | urgent, until: yyyy-mm-dd (วันนี้ ถึง 30 วัน) }
 * ผู้ส่ง: แอดมินหลัก / แอดมินรอง · คืน { rows: [ประกาศใหม่] }
 */
function notifyAdd(rec, token) {
  const ss0 = ss_(), cfg = readConfig_(ss0) || {}, u = who_(token, ss0, cfg);
  if (!ntfCanSend_(u, cfg)) throw new Error('ตำแหน่ง ' + (u.role || '-') + ' ส่งประกาศไม่ได้ (แอดมินตั้งที่ ตั้งค่า → แถบเมนู → ประกาศ)');
  rec = rec && typeof rec === 'object' ? rec : {};
  const kind = rec.kind === 'patient' ? 'patient' : 'general';
  const hn = kind === 'patient' ? String(rec.hn == null ? '' : rec.hn).replace(/\s+/g, '').toUpperCase() : '';
  const pname = kind === 'patient' ? String(rec.pname == null ? '' : rec.pname).replace(/\s+/g, ' ').trim().slice(0, 120) : '';
  if (kind === 'patient' && !NTF_HN_RE.test(hn)) throw new Error('ประกาศผู้ป่วย: กรอก HN ให้ถูกต้อง');
  if (kind === 'patient' && !pname) throw new Error('ประกาศผู้ป่วย: กรอกชื่อผู้ป่วย');
  const text = String(rec.text == null ? '' : rec.text).replace(/\s+/g, ' ').trim().slice(0, 300);
  if (!text) throw new Error('พิมพ์ข้อความประกาศก่อนส่ง');
  const roles = ntfRa_(cfg, (Array.isArray(rec.roles) ? rec.roles : ntfRoles_(rec.roles)).map(x => String(x || '').trim()).filter((x, i, a) => /^[\w -]{1,20}$/.test(x) && a.indexOf(x) === i).slice(0, 20));   // API 161: + RA
  if (!roles.length) throw new Error('เลือกอย่างน้อย 1 อาชีพที่จะแจ้ง');
  const level = kind === 'patient' || rec.level === 'urgent' ? 'urgent' : 'normal';   // ผู้ป่วย = ด่วนเสมอ
  const td = today_(ss0), until = String(rec.until || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(until)) throw new Error('วันที่แสดงถึงไม่ถูกต้อง');
  const from = ntfFrom_(rec.from), d0 = from ? Utilities.formatDate(new Date(from), tz_(ss0), 'yyyy-MM-dd') : td;   // API 150: ตั้งเวลา = นับวันแสดงจากวันเริ่ม
  const max = Utilities.formatDate(new Date(Date.parse(d0 + 'T12:00:00Z') + NTF_MAX_DAYS * 864e5), 'UTC', 'yyyy-MM-dd');
  if (until < d0) throw new Error(from ? 'วันที่แสดงถึงต้องไม่ก่อนวันเริ่มแสดง' : 'วันที่แสดงถึงต้องไม่ก่อนวันนี้');
  if (until > max) throw new Error('แสดงได้นานสุด ' + NTF_MAX_DAYS + ' วัน');
  const out = withLock_(() => {
    const ss = ss_(), x = openRow_(ss, 'notify', null, '');
    const r = { id: Utilities.getUuid(), text: text, roles: roles.join(', '), level: level, until: until, by: String(u.name || u.username || u.me || ''), byUser: String(u.username || u.me || ''),
      at: new Date().toISOString(), acks: '{}', cancelBy: '', cancelAt: '', kind: kind, hn: hn, pname: pname, from: from, tgAt: '', doc: kind === 'patient' ? ntfDoc_(rec.doc) : '' };
    writeFields_(x.sh, x.sh.getLastRow() + 1, x.header, TABLES.notify.fields, r, null);
    const o = { rows: [r] };
    if (from) o.due = ntfDueArm_(true);   // API 150: ตั้งตัวตั้งเวลาภายใต้ล็อกเดียวกับ ntfDueRun_ (ไม่ถูกลบทิ้งระหว่างเพิ่มประกาศ) · false = ตั้งไม่ได้
    return o;
  });
  if (!from) tgNotify_(cfg, out.rows);   // API 113: ส่งเข้า Telegram หลังปล่อยล็อก (ไม่สำเร็จ = ประกาศยังอยู่ตามปกติ) · API 150: ตั้งเวลา = ส่งตอนถึงเวลา (ntfDue)
  return out;
}
// API 150: ตัวตั้งเวลา ntfDue ทุก 5 นาที · ระบบตั้งเองเมื่อมีประกาศตั้งเวลา และลบเองเมื่อไม่มีประกาศที่รอส่ง (เรียกภายใต้ล็อกบันทึก)
function ntfDueArm_(on) {
  if (PRACTICE_) return true;   // โหมดฝึกใช้ไม่ส่ง Telegram
  try {
    const ts = ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'ntfDue');
    if (!on) { ts.forEach(t => ScriptApp.deleteTrigger(t)); return false; }
    if (!ts.length) ScriptApp.newTrigger('ntfDue').timeBased().everyMinutes(5).create();
    return true;
  } catch (e) { console.log('ntfDueArm_ ' + e); return false; }
}
// ประกาศตั้งเวลาที่ถึงเวลาแล้ว (ยังไม่ยกเลิก · ยังไม่ส่ง) = ส่ง Telegram ครั้งเดียว (บันทึก tgAt ก่อนส่ง กันส่งซ้ำ) · หน้าเว็บแสดงเองตามเวลาของแต่ละเครื่อง
// คืน { sent, wait } · ไม่เหลือประกาศรอ = ลบตัวตั้งเวลา
function ntfDueRun_() {
  const ss0 = ss_();
  const r = withLock_(() => {
    const ss = ss_(), now = Date.now(), out = [];
    const pend = readTable_(ss, 'notify').filter(n => String(n.from || '') && !String(n.tgAt || '') && !String(n.cancelAt || ''));
    const due = pend.filter(n => !(Date.parse(String(n.from)) > now));
    due.forEach(n => {
      const x = openRow_(ss, 'notify', null, String(n.id));
      if (!x.row || !x.cur || String(x.cur.tgAt || '') || String(x.cur.cancelAt || '')) return;
      out.push(saveRow_(x, TABLES.notify.fields, { tgAt: new Date().toISOString() }));
    });
    const wait = pend.length - due.length;
    if (!wait) ntfDueArm_(false);
    return { rows: out, wait: wait };
  });
  if (r.rows.length) tgNotify_(readConfig_(ss0) || {}, r.rows);
  return { sent: r.rows.length, wait: r.wait };
}
function ntfDue(e) {
  ownerRun_(e);   // ตัวตั้งเวลาของโปรเจกต์นี้ หรือเจ้าของกด Run เท่านั้น
  return JSON.stringify(ntfDueRun_());
}
/** รับทราบประกาศในนามอาชีพของผู้ใช้ (คนแรกของอาชีพ) · กดซ้ำหรือคนอื่นในอาชีพกดไปแล้ว = คืนประกาศเดิม · คืน { rows: [ประกาศ] } */
function notifyAck(id, token) {
  const ss0 = ss_(), cfg = readConfig_(ss0) || {}, u = who_(token, ss0, cfg), role = String(u.role || '').trim();
  if (!role) throw new Error('บัญชีนี้ไม่มีตำแหน่ง จึงรับทราบในนามอาชีพไม่ได้');
  id = String(id || '').trim();
  if (!id) throw new Error('ไม่ได้ระบุประกาศ');
  return withLock_(() => {
    const ss = ss_(), x = openRow_(ss, 'notify', null, id), cur = x.cur;
    if (!x.row || !cur) throw new Error('ไม่พบประกาศนี้ (อาจถูกลบไปแล้ว)');
    const roles = ntfRoles_(cur.roles), mine = roles.filter(r => r.toLowerCase() === role.toLowerCase())[0];
    if (!mine) throw new Error('ประกาศนี้ไม่ได้แจ้ง ' + role);
    if (ntfWait_(cur)) throw new Error('ประกาศนี้ยังไม่ถึงเวลาแสดง');   // API 150
    // API 156: รับทราบรายคน · acks['@บัญชี|อาชีพ'] = คนที่กด (ประกาศหายจากแถบของคนนั้นคนเดียว) · acks[อาชีพ] = คนแรกของอาชีพ (สถานะของผู้ส่ง · p: 1)
    // acks[อาชีพ] แบบเดิม (ไม่มี p) = รับทราบทั้งอาชีพก่อนรุ่นนี้ · ไม่ต้องรับทราบซ้ำ
    const acks = ntfAcks_(cur.acks), acct = String(u.username || u.me || '').trim().toLowerCase(), uk = acct ? '@' + acct + '|' + mine : '';
    if (uk ? acks[uk] || (acks[mine] && !acks[mine].p) : acks[mine]) return { rows: [cur] };
    if (String(cur.cancelAt || '')) throw new Error('ประกาศนี้ถูกยกเลิกแล้ว');
    const rec = { by: String(u.name || u.username || u.me || ''), user: String(u.username || u.me || ''), at: new Date().toISOString() };
    if (!acks[mine]) acks[mine] = Object.assign({ p: 1 }, rec);
    if (uk) acks[uk] = { by: rec.by, at: rec.at, role: mine };
    return { rows: [saveRow_(x, TABLES.notify.fields, { acks: JSON.stringify(acks) })] };
  });
}
/** ยกเลิกประกาศ (หายจากแถบของทุกอาชีพ · ยังอยู่ในประวัติ) · แอดมินหลัก / แอดมินรอง: ทุกประกาศ · ผู้ส่ง: ประกาศของตัวเอง · คืน { rows: [ประกาศ] } */
function notifyCancel(id, token) {
  const ss0 = ss_(), cfg = readConfig_(ss0) || {}, u = who_(token, ss0, cfg);
  const boss = !!(u && (u.isAdmin || u.isSub || u.via === 'google')), me = String((u && (u.username || u.me)) || '');
  id = String(id || '').trim();
  return withLock_(() => {
    const ss = ss_(), x = openRow_(ss, 'notify', null, id);
    if (!x.row || !x.cur) throw new Error('ไม่พบประกาศนี้ (อาจถูกลบไปแล้ว)');
    if (!boss && !(me && String(x.cur.byUser || '') === me)) throw new Error('ยกเลิกได้เฉพาะประกาศที่คุณส่ง (แอดมินยกเลิกได้ทุกประกาศ)');
    if (String(x.cur.cancelAt || '')) return { rows: [x.cur] };
    return { rows: [saveRow_(x, TABLES.notify.fields, { cancelBy: String(u.name || u.username || u.me || ''), cancelAt: new Date().toISOString() })] };
  });
}
/** API 112: ลบประกาศถาวร (หายจากแถบและประวัติของทุกคน) · เฉพาะแอดมินหลัก / แอดมินรอง / บัญชี Google · บันทึกในประวัติการบันทึก (AuditLog) · คืน { id, deleted } */
function notifyDelete(id, token) {
  const ss0 = ss_(), cfg = readConfig_(ss0) || {}, u = who_(token, ss0, cfg);
  if (!(u && (u.isAdmin || u.isSub || u.via === 'google'))) throw new Error('ลบประกาศได้เฉพาะแอดมินหลักและแอดมินรอง');
  id = String(id || '').trim();
  if (!id) throw new Error('ไม่พบประกาศนี้');
  return withLock_(() => {
    const ss = ss_(), x = openRow_(ss, 'notify', null, id);
    if (!x.row) return { id: id, deleted: false };   // ถูกลบไปแล้ว = ถือว่าสำเร็จ
    delRow_(x.sh, x.row, x.header, x.vals);
    return { id: id, deleted: true };
  });
}

/* ---------- API 113: ส่งประกาศเข้า Telegram ----------
 * token ของ bot (จาก @BotFather) เก็บใน Script Properties (TG_TOKEN) · ไม่อยู่ในชีต ไม่อยู่ในโค้ด ไม่ส่งกลับหน้าเว็บ · ตั้ง / ลบ = แอดมินหลัก (tgSetup)
 * config.tg = { on, chats: { อาชีพ: chat id }, all: chat id (กลุ่มรวม: ทุกประกาศ), log: chat id (API 152 · กลุ่ม log: แจ้งเมื่อมีคนกดพิมพ์ / ดาวน์โหลด / ดูตัวอย่างฟอร์ม · API 155: ลบผู้ป่วย · เปลี่ยนวัน CT-Sim / Start RT · API 225: ทุกประกาศ + ข้อความส่วนตัว), login: chat id (API 154 · กลุ่ม login: แจ้งเมื่อมีคนเข้าสู่ระบบ), kinds: [patient | brachy | general], hn: ใส่ HN ในข้อความ }
 * ข้อความ = ประเภท · ถึงอาชีพ · HN + ชื่อย่อ (API 114 · ตั้งได้: HN อย่างเดียว / ไม่ใส่) · ข้อความ · ผู้ส่ง · ลิงก์ RT Hub · ไม่ส่งชื่อเต็มของผู้ป่วยเสมอ
 * ส่งหลังบันทึกประกาศ (นอกล็อก · ส่งพร้อมกันทุกกลุ่ม) · ส่งไม่สำเร็จไม่กระทบประกาศ (ผลล่าสุดดูที่ ตั้งค่า) · โหมดฝึกใช้ไม่ส่ง */
const TG_PROP = 'TG_TOKEN', TG_BOT = 'TG_BOT', TG_LAST = 'TG_LAST', TG_CHATS = 'TG_CHATS', TG_MIG = 'TG_MIG';   // API 141: TG_MIG = { id เก่า: id ใหม่ } (กลุ่มที่อัปเกรดเป็น supergroup)
const TG_KINDS = ['patient', 'brachy', 'general'];
const TG_ID_RE = /^-?\d{3,20}(#\d{1,10})?$/;   // API 137: กลุ่ม#Topic (message_thread_id) = ส่งเข้า Topic ย่อยของกลุ่ม
// ปลายทางของ sendMessage: chat_id (+ message_thread_id ของ Topic)
const tgDest_ = v => { const m = /^(-?\d{3,20})(?:#(\d{1,10}))?$/.exec(String(v == null ? '' : v).trim()); if (!m) return { chat_id: String(v) }; const id = tgMig_()[m[1]] || m[1]; return m[2] ? { chat_id: id, message_thread_id: +m[2] } : { chat_id: id }; };   // API 141: id เก่าของกลุ่มที่อัปเกรด = id ใหม่
// API 141: กลุ่มที่อัปเกรดเป็น supergroup · id ใหม่จากคำตอบของ Telegram · เก็บคู่ id (สูงสุด 50 คู่ · id ที่อัปเกรดต่อกันชี้ไปตัวสุดท้าย)
function tgMig_() { try { const m = JSON.parse(propRead_(TG_MIG) || '{}'); return m && typeof m === 'object' && !Array.isArray(m) ? m : {}; } catch (e) { return {}; } }
const tgMigTo_ = j => { const v = String((j && !j.ok && j.parameters && j.parameters.migrate_to_chat_id) || ''); return /^-?\d{3,20}$/.test(v) ? v : ''; };
function tgMigSave_(from, to) {
  from = String(from == null ? '' : from); to = String(to == null ? '' : to);
  if (!/^-?\d{3,20}$/.test(from) || !/^-?\d{3,20}$/.test(to) || from === to) return;
  const m = tgMig_();
  m[from] = to;
  Object.keys(m).forEach(k => { if (m[k] === from) m[k] = to; });
  const ks = Object.keys(m);
  ks.slice(0, Math.max(0, ks.length - 50)).forEach(k => delete m[k]);
  try { propSave_(TG_MIG, JSON.stringify(m)); } catch (e) { /* จำไม่ได้: ครั้งหน้าส่งซ้ำใหม่ */ }
}
// id ที่ตั้งไว้ (กลุ่ม หรือ กลุ่ม#Topic) → id ปัจจุบันของกลุ่ม
const tgMigId_ = (v, mig) => { const m = /^(-?\d{3,20})((?:#\d{1,10})?)$/.exec(String(v == null ? '' : v)); return m && mig[m[1]] ? mig[m[1]] + m[2] : String(v == null ? '' : v); };
const TG_TOKEN_RE = /^\d{5,15}:[A-Za-z0-9_-]{30,60}$/;
function tgCfg_(cfg) {
  const t = cfg && cfg.tg && typeof cfg.tg === 'object' ? cfg.tg : {};
  const id = v => { v = String(v == null ? '' : v).trim(); return TG_ID_RE.test(v) ? v : ''; };
  const chats = {};
  if (t.chats && typeof t.chats === 'object') Object.keys(t.chats).forEach(r => { const v = id(t.chats[r]); if (v && /^[\w -]{1,20}$/.test(r)) chats[r] = v; });
  // API 114: pt = ข้อมูลผู้ป่วยในข้อความ · abbr = HN + ชื่อย่อ (ค่าเริ่มต้น) · hn = HN อย่างเดียว · none = ไม่ใส่ · รุ่น 113 (hn: true) = hn
  const pt = TG_PT.indexOf(t.pt) >= 0 ? t.pt : 'hn';   // API 140: ยังไม่เลือก = HN อย่างเดียว (ข้อมูลผู้ป่วยออกนอกโรงพยาบาลน้อยที่สุด)
  return { on: t.on === true, chats: chats, all: id(t.all), log: id(t.log), login: id(t.login), kinds: Array.isArray(t.kinds) ? t.kinds.filter(k => TG_KINDS.indexOf(k) >= 0) : TG_KINDS.slice(), pt: pt,
    logAll: t.logAll !== false };   // API 170: กลุ่ม log ได้ทุกการบันทึก / แก้ไข / ลบ (ยังไม่ตั้ง = เปิด)
}
const TG_PT = ['abbr', 'hn', 'none'];
// API 114: ชื่อย่อ = คำนำหน้า (ตามที่บันทึก) + ชื่อ 3 ตัวอักษรแรก + นามสกุล 3 ตัวอักษรแรก (สระบน / ล่าง / วรรณยุกต์นับรวมกับตัวหน้า · ยาวกว่านั้นต่อด้วย .) เช่น นาย สมชาย ใจดี → นาย สมช. ใจดี
function tgAbbr_(name) {
  const all = String(name == null ? '' : name).replace(/\s+/g, ' ').trim(), m = all.match(TXS_TITLE_RE), title = m ? m[0].trim() : '', t = all.slice(m ? m[0].length : 0).trim();   // คำนำหน้าแสดงตามที่บันทึก
  if (!t) return title;
  const cut = w => { const ch = w.match(/[^\u0E31\u0E34-\u0E3A\u0E47-\u0E4E][\u0E31\u0E34-\u0E3A\u0E47-\u0E4E]*/g) || []; return ch.length > 3 ? ch.slice(0, 3).join('') + '.' : w; };
  const p = t.split(' ');
  return [title, cut(p[0]), p.length > 1 ? cut(p.slice(1).join('')) : ''].filter(Boolean).join(' ');
}
const tgEsc_ = v => String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const tgKind_ = n => (n && (n.kind === 'patient' || n.kind === 'brachy') ? n.kind : 'general');
function tgUrl_() { try { return String(ScriptApp.getService().getUrl() || ''); } catch (e) { return ''; } }
// ข้อความ (HTML ของ Telegram) · ไม่มีชื่อผู้ป่วยเต็ม
// 2026-11-23.3: สั้นลง = "🟢 ข้อความ" + บรรทัด "(ผู้ประกาศ)" · ไม่มีหัว "ประกาศ · ถึง …" / "จาก …" / ลิงก์เปิด RT Hub
// ผู้ป่วย 🔴 · HDR 🟣 · ด่วน 🔴 · ทั่วไป 🟢 · ผู้ป่วย / HDR: HN + ชื่อย่อ / HN / ไม่ใส่ (ตั้งค่า · API 114) นำหน้าข้อความ
// 2026-11-27.2: ประกาศผู้ป่วย / HDR = ตัด HN ที่ซ้ำในเนื้อความ (แม่แบบ {HN}) · ตั้งไม่ใส่ HN ก็ไม่มี HN · คำว่า Emergency = 🚨 ตัวหนา (Telegram ใส่สีตัวอักษรไม่ได้)
function tgNoHn_(t, hn) {
  const s = String(t == null ? '' : t), h = String(hn == null ? '' : hn).replace(/[^0-9A-Za-z]/g, '');
  if (!h) return s;
  const x = s.replace(new RegExp('(^|[^0-9A-Za-z])' + h + '(?![0-9A-Za-z])', 'g'), '$1').replace(/[ \t]{2,}/g, ' ').replace(/^[ \t·,:-]+/, '').trim();
  return x || s;
}
const tgEm_ = s => String(s).replace(/\b(emergency)\b/gi, '🚨<b>$1</b>');
// API 151: ตัวย่อแพทย์ตัวหนาต่อจาก HN (ตั้งไม่ใส่ HN ก็ยังมีตัวย่อแพทย์) · ตัดตัวย่อแพทย์ที่ซ้ำในเนื้อความ (คำย่อทั่วไป เช่น CT RT MP ไม่ตัด)
const TG_DOC_KEEP = ['RT', 'CT', 'MP', 'RO', 'HN', 'HDR', 'CMT', 'SIM', 'OK', 'FX', 'US', 'PV', 'IV', 'CM', 'OR', 'MV', 'KV', 'CB'];
function tgNoDoc_(t, doc) {
  const s = String(t == null ? '' : t), d = ntfDoc_(doc).replace(/[._-]/g, '');
  if (d.length < 2 || TG_DOC_KEEP.indexOf(d) >= 0) return s;
  const x = s.replace(new RegExp('(^|[^0-9A-Za-z\\u0E00-\\u0E7F])' + d + '(?![0-9A-Za-z\\u0E00-\\u0E7F])', 'g'), '$1').replace(/[ \t]{2,}/g, ' ').replace(/^[ \t·,:-]+/, '').trim();
  return x || s;
}
// API 157: Telegram ใส่สีตัวอักษรไม่ได้ · ใช้สี่เหลี่ยมสี (emoji) ที่ใกล้สีแพทย์ในระบบที่สุด วางหน้าตัวย่อแพทย์ตัวหนา
// สีแพทย์: ตั้งค่า → ทีม (config.doctors[].color) · ไม่มีช่อง color เลย = สีเริ่มต้น (เหมือน DOC_COLORS ในหน้าเว็บ) · ตั้งว่าง = ไม่มีสี
const DOC_COLORS_ = { SC: '#1d4ed8', TA: '#15803d', PM: '#111111', TC: '#ea580c' };
function docHex_(cfg, code) {
  const c = String(code == null ? '' : code).trim().toUpperCase();
  if (!c) return '';
  const d = (cfg && Array.isArray(cfg.doctors) ? cfg.doctors : []).filter(x => x && typeof x === 'object' && String(x.code || '').trim().toUpperCase() === c)[0];
  const v = String(d && d.color !== undefined ? (d.color == null ? '' : d.color) : (DOC_COLORS_[c] || '')).trim();
  return /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : '';
}
// สี (hex) → สี่เหลี่ยมสีของ Telegram · สีจาง / เทา = ดำหรือขาวตามความสว่าง · ส้มเข้ม = น้ำตาล · อื่น ๆ ตามโทนสี
function tgSquare_(hex) {
  if (!/^#[0-9a-f]{6}$/i.test(String(hex || ''))) return '';
  const n = parseInt(hex.slice(1), 16), r = (n >> 16) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
  if (d < 0.12) return l < 0.6 ? '⬛\uFE0F' : '⬜\uFE0F';
  let h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h = (h * 60 + 360) % 360;
  if (h >= 15 && h < 45 && l < 0.3) return '🟫';
  return h < 15 || h >= 335 ? '🟥' : h < 45 ? '🟧' : h < 70 ? '🟨' : h < 170 ? '🟩' : h < 260 ? '🟦' : '🟪';
}
const tgDoc_ = (cfg, code) => tgSquare_(docHex_(cfg, code)) + '<b>' + tgEsc_(code) + '</b>';
function tgText_(n, c, cfg) {
  const k = tgKind_(n), icon = k === 'patient' || (k === 'general' && n.level === 'urgent') ? '🔴' : k === 'brachy' ? '🟣' : '🟢', doc = k === 'general' ? '' : ntfDoc_(n.doc);
  const who = k === 'general' ? [] : [c.pt !== 'none' && n.hn ? 'HN <b>' + tgEsc_(n.hn) + '</b>' : '', doc ? tgDoc_(cfg, doc) : '', c.pt === 'abbr' ? tgEsc_(tgAbbr_(n.pname)) : ''].filter(Boolean);
  return icon + ' ' + (who.length ? who.join(' ') + ' · ' : '') + tgEm_(tgEsc_(k === 'general' ? n.text : tgNoDoc_(tgNoHn_(n.text, n.hn), doc))) + '\n(' + tgEsc_(n.by) + ')';
}
const tgReq_ = (token, method, body) => ({ url: 'https://api.telegram.org/bot' + token + '/' + method, method: 'post', contentType: 'application/json', payload: JSON.stringify(body || {}), muteHttpExceptions: true });
// ข้อความผิดพลาดที่เก็บ / ส่งกลับ: ตัด token ออกเสมอ
const tgClean_ = (msg, token) => { let m = String(msg == null ? '' : msg); if (token) m = m.split(token).join('***'); return m.replace(/https?:\/\/api\.telegram\.org\/\S*/gi, 'api.telegram.org').replace(/bot\d{5,15}:[A-Za-z0-9_-]{30,60}/g, 'bot***').slice(0, 300); };   // 2026-11-26.1: ตัด URL ของ Telegram ด้วย
// 2026-11-26.1: เรียก Telegram 1 คำสั่ง · เชื่อมต่อไม่ได้ (exception) = ลองใหม่ 1 ครั้ง แล้วคืน { ok: false, description } ที่ไม่มี URL / token (ไม่โยนข้อความดิบกลับหน้าเว็บ)
function tgFetch_(tok, url, opt) {
  for (let i = 0; ; i++) {
    try { return tgParse_(UrlFetchApp.fetch(url, Object.assign({ muteHttpExceptions: true }, opt || {}))); }
    catch (e) {
      if (i >= 1) return { ok: false, description: 'เชื่อมต่อ Telegram ไม่ได้ชั่วคราว ลองใหม่อีกครั้ง (' + tgClean_(String((e && e.message) || e).replace(/https?:\/\/\S+/g, '').replace(/[\s:]+$/, ''), tok) + ')' };
      try { Utilities.sleep(800); } catch (x) { /* ไม่มี sleep (ทดสอบ) */ }
    }
  }
}
function tgParse_(res) { try { return JSON.parse(res.getContentText()) || {}; } catch (e) { return { ok: false, description: 'HTTP ' + (res && res.getResponseCode ? res.getResponseCode() : '?') }; } }
function tgLast_(o) { try { propSave_(TG_LAST, JSON.stringify(Object.assign({ at: new Date().toISOString() }, o))); } catch (e) { /* เก็บผลล่าสุดไม่ได้: ไม่เป็นไร */ } }
// ประกาศ (แถวของตาราง notify) → กลุ่มของอาชีพที่แจ้ง (+ กลุ่มรวม) · กลุ่มเดียวกันส่งครั้งเดียว
function tgNotify_(cfg, rows) {
  let token = '';
  try {
    if (PRACTICE_ || !rows || !rows.length) return;
    const c = tgCfg_(cfg);
    if (!c.on) return;
    token = String(propRead_(TG_PROP) || '');
    if (!token) return;
    const reqs = [], to = [], logs = [];
    const chatOf = r => { const k = Object.keys(c.chats).filter(x => x.toLowerCase() === String(r).toLowerCase())[0]; return k ? c.chats[k] : ''; };
    rows.forEach(n => {
      if (!n.force && c.kinds.indexOf(tgKind_(n)) < 0) { if (c.log) logs.push(tgLogNtf_(n, c, cfg)); return; }   // API 225: ประเภทที่ไม่ส่งเข้ากลุ่มอาชีพ = กลุ่ม log ยังได้
      const ids = [];
      ntfRoles_(n.roles).forEach(r => { const id = chatOf(r); if (id && ids.indexOf(id) < 0) ids.push(id); });
      if (c.all && ids.indexOf(c.all) < 0) ids.push(c.all);
      const text = tgText_(n, c, cfg);
      if (c.log && ids.indexOf(c.log) < 0) logs.push(tgLogNtf_(n, c, cfg));   // API 225: กลุ่ม log เป็นกลุ่มเดียวกับอาชีพ = ไม่ส่งซ้ำ
      ids.forEach(id => { reqs.push(tgReq_(token, 'sendMessage', Object.assign(tgDest_(id), { text: text, parse_mode: 'HTML', disable_web_page_preview: true }))); to.push(id); });
    });
    tgLogPack_(logs).forEach(t => { reqs.push(tgReq_(token, 'sendMessage', Object.assign(tgDest_(c.log), { text: t, parse_mode: 'HTML', disable_web_page_preview: true }))); to.push(c.log); tgLogTick_(); });
    if (!reqs.length) return;
    const res = UrlFetchApp.fetchAll(reqs), bad = [], again = [], againTo = [];
    res.forEach((x, i) => {
      const j = tgParse_(x), nid = tgMigTo_(j);
      if (nid) {   // API 141: กลุ่มอัปเกรดเป็น supergroup = ส่งซ้ำไป id ใหม่ + จำไว้
        const b = JSON.parse(reqs[i].payload);
        tgMigSave_(b.chat_id, nid);
        b.chat_id = nid;
        again.push(tgReq_(token, 'sendMessage', b)); againTo.push(to[i]);
      } else if (!j.ok) bad.push(to[i] + ': ' + tgClean_(j.description || ('HTTP ' + x.getResponseCode()), token));
    });
    if (again.length) UrlFetchApp.fetchAll(again).forEach((x, i) => { const j = tgParse_(x); if (!j.ok) bad.push(againTo[i] + ': ' + tgClean_(j.description || ('HTTP ' + x.getResponseCode()), token)); });
    tgLast_({ sent: reqs.length, ok: reqs.length - bad.length, err: bad.slice(0, 3).join(' · ') });
    return { sent: reqs.length, ok: reqs.length - bad.length };
  } catch (e) { tgLast_({ sent: 0, ok: 0, err: tgClean_(e && e.message, token) }); return { sent: 0, ok: 0 }; }
}
// แอดมิน: หลัก / รอง / บัญชี Google (ดูสถานะ ค้นหากลุ่ม ทดสอบ) · ตั้ง token = แอดมินหลัก / บัญชี Google
function tgAdmin_(token, main) {
  if (PRACTICE_ && main !== null) throw new Error('โหมดฝึกใช้: ตั้งค่า Telegram ในระบบจริง');
  const ss0 = ss_(), cfg = readConfig_(ss0) || {}, u = who_(token, ss0, cfg);
  const ok = u && (u.isAdmin || u.via === 'google' || (!main && u.isSub));
  if (!ok) throw new Error(main ? 'ตั้ง bot ของ Telegram ได้เฉพาะแอดมินหลัก' : 'ตั้งค่า Telegram ได้เฉพาะแอดมิน');
  return { u: u, cfg: cfg };
}
// API 115: ลิงก์เชิญเข้ากลุ่ม Telegram (ใครได้ไปก็เข้ากลุ่มได้) = ส่งเฉพาะผู้ที่เห็นประกาศ (ตั้งค่า → แถบเมนู → ประกาศ)
// 205 (ข้อ 7): การตั้งค่าที่ส่งให้ผู้ที่ไม่ใช่แอดมิน / แอดมินรอง · เดิมทุกบัญชีได้ครบชุด (อีเมล เบอร์โทรของทุกคน อีเมลแอดมิน ลิงก์ชีต)
// - อีเมลในรายชื่อบุคลากร: ไม่ส่งในแถวที่เลือกบัญชีแล้ว (ระบุตัว / ส่งข้อความด้วยบัญชี) · แถวที่ยังไม่เลือกบัญชีใช้อีเมลเป็นบัญชี จึงยังส่ง
// - เบอร์โทร (ใบลา): แถวของตัวเอง · หัวหน้างาน / รักษาการแทน · ผู้แก้วันลาของทีมนั้นได้ (MP = แถบวันลา MP · RTT/RA = แถบ Jobs)
// - อีเมลแอดมิน = ไม่ส่ง · ลิงก์ชีต / โฟลเดอร์ของระบบอื่น = "(ตั้งไว้แล้ว)" (หน้าเว็บใช้แค่ว่าตั้งไว้หรือยัง)
// แอดมินรองได้ครบชุด (คำขอแก้หมวดทีมส่งรายชื่อทั้งแถวกลับมา)
const CFG_URL_MASK = '(ตั้งไว้แล้ว)', CFG_URL_KEYS = [['vac', 'url'], ['brachySync', 'url'], ['tdfSync', 'url'], ['sendBook', 'url'], ['sendBookRtt', 'url'], ['appt', 'spq', 'url'], ['reg', 'drive', 'url']];
const cfgFull_ = u => !u || u.via === 'google' || !!u.isAdmin || !!u.isSub;
function cfgPrivFor_(cfg, u) {
  if (!cfg || typeof cfg !== 'object' || cfgFull_(u)) return cfg;
  const low = v => String(v == null ? '' : v).trim().toLowerCase(), me = [u.username, u.me, u.email].map(low).filter(String);
  const lv = cfg.leave && typeof cfg.leave === 'object' ? cfg.leave : {}, heads = [];
  ['heads', 'hAct'].forEach(n => { const m = lv[n] && typeof lv[n] === 'object' ? lv[n] : {}; Object.keys(m).forEach(t => heads.push(low(m[t]))); });
  const head = me.some(a => heads.indexOf(a) >= 0), can = views => (views || []).some(v => userAccess_(cfg, v, u) === 'edit');
  const phoneOk = { staff: head || can(EDIT_VIEWS.leaves), crew: head || can(EDIT_VIEWS.jobs), doctors: head };
  let self = [];
  try { self = selfRows_(cfg, u).map(r => r.l + '.' + r.i); } catch (e) { self = []; }
  const out = Object.assign({}, cfg);
  ['staff', 'doctors', 'crew'].forEach(l => {
    if (!Array.isArray(cfg[l])) return;
    out[l] = cfg[l].map((x, i) => {
      if (!x || typeof x !== 'object' || self.indexOf(l + '.' + i) >= 0) return x;
      const y = Object.assign({}, x);
      if (String(y.user || '').trim() && 'email' in y) delete y.email;
      if (!phoneOk[l] && 'phone' in y) delete y.phone;
      return y;
    });
  });
  if (Array.isArray(cfg.admins)) out.admins = [];
  CFG_URL_KEYS.forEach(p => {
    let src = cfg;
    for (let i = 0; i < p.length - 1; i++) src = src && typeof src[p[i]] === 'object' ? src[p[i]] : null;
    if (!src || !String(src[p[p.length - 1]] || '').trim()) return;
    let dst = out;
    for (let i = 0; i < p.length - 1; i++) { dst[p[i]] = Object.assign({}, dst[p[i]]); dst = dst[p[i]]; }
    dst[p[p.length - 1]] = CFG_URL_MASK;
  });
  return out;
}
function tgCfgFor_(cfg, u) {
  if (!cfg || !cfg.tg || typeof cfg.tg !== 'object' || !cfg.tg.link) return cfg;
  if (ntfAccess_(cfg, u)) return cfg;
  const out = Object.assign({}, cfg);
  out.tg = Object.assign({}, cfg.tg);
  delete out.tg.link;
  return out;
}
function tgChatsSaved_() { try { const a = JSON.parse(propRead_(TG_CHATS) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
/** สถานะ: ตั้ง bot แล้วหรือยัง (ไม่ส่ง token) · ชื่อ bot · กลุ่มที่เคยพบ · ผลการส่งล่าสุด */
function tgState(token) {
  if (PRACTICE_) return { set: false, bot: '', chats: [], last: null, url: '', practice: true, menu: null };
  const a = tgAdmin_(token, false);
  try { dmpEnsure_(ss_(), a.cfg, 'state'); } catch (e) { console.log('dmpEnsure_ ' + e); }   // API 219: ตัวตั้งเวลาเวร MP หาย = ตั้งใหม่
  let last = null;
  try { last = JSON.parse(propRead_(TG_LAST) || 'null'); } catch (e) { last = null; }
  return { set: !!propRead_(TG_PROP), bot: String(propRead_(TG_BOT) || ''), chats: tgChatsSaved_(), last: last, url: tgUrl_(), mig: tgMig_(), menu: tgMenuSaved_() };   // API 206: menu = ปุ่มเปิด RT Hub ที่ตั้งไว้   // API 141: mig = กลุ่มที่อัปเกรด (id เก่า → ใหม่)
}
/** ตั้ง token ของ bot (ตรวจกับ Telegram ก่อนเก็บ) · ว่าง = ลบ bot · แอดมินหลักเท่านั้น · ไม่บันทึก token ในประวัติ */
function tgSetup(tok, token) {
  tgAdmin_(token, true);
  tok = String(tok == null ? '' : tok).trim();
  const props = PropertiesService.getScriptProperties();
  if (!tok) {
    const old = String(propRead_(TG_PROP) || '');
    if (old && tgMenuSaved_()) { try { const r = tgReq_(old, 'setChatMenuButton', { menu_button: { type: 'default' } }); tgFetch_(old, r.url, { method: r.method, contentType: r.contentType, payload: r.payload }); } catch (e) { /* ลบ bot ต่อได้ */ } }   // API 206
    [TG_PROP, TG_BOT, TG_CHATS, TG_LAST, TG_MIG, TG_MENU].forEach(k => { props.deleteProperty(k); if (PROPS_) delete PROPS_[k]; });
    audit_('config', '', '', 'edit', { 'Telegram': 'ลบ bot' });
    return tgState(token);
  }
  if (!TG_TOKEN_RE.test(tok)) throw new Error('token ไม่ถูกต้อง (รูปแบบ 123456789:ABC… จาก @BotFather)');
  const j = tgFetch_(tok, 'https://api.telegram.org/bot' + tok + '/getMe');
  if (!j.ok || !j.result) throw new Error(/^เชื่อมต่อ Telegram/.test(String(j.description || '')) ? j.description : 'Telegram ไม่รับ token นี้: ' + tgClean_(j.description || 'ตรวจไม่ผ่าน', tok));   // 2026-11-26.1: เชื่อมต่อไม่ได้ ≠ token ผิด
  if (String(propRead_(TG_BOT) || '') !== String(j.result.username || '')) { props.deleteProperty(TG_MENU); if (PROPS_) delete PROPS_[TG_MENU]; }   // API 206: bot ใหม่ = ยังไม่มีปุ่ม
  propSave_(TG_PROP, tok);
  propSave_(TG_BOT, String(j.result.username || ''));
  audit_('config', '', '', 'edit', { 'Telegram': 'ตั้ง bot @' + String(j.result.username || '') });
  return tgState(token);
}
/** ค้นหากลุ่มที่เพิ่ม bot แล้ว (getUpdates · Telegram เก็บไว้ 24 ชั่วโมง) · รวมกับกลุ่มที่เคยพบ · คืน [{ id, title, type }] */
function tgChats(token) {
  tgAdmin_(token, false);
  const tok = String(propRead_(TG_PROP) || '');
  if (!tok) throw new Error('ยังไม่ได้ตั้ง bot (วาง token ก่อน)');
  const j = tgFetch_(tok, 'https://api.telegram.org/bot' + tok + '/getUpdates');
  if (!j.ok) throw new Error('ค้นหากลุ่มไม่สำเร็จ: ' + tgClean_(j.description, tok));
  const found = tgChatsSaved_(), put = ch => {
    if (!ch || ch.type === 'private' || !TG_ID_RE.test(String(ch.id))) return;
    const id = String(ch.id), title = String(ch.title || ch.username || id).slice(0, 80) + (ch.is_forum ? ' › General' : ''), at = found.map(x => x.id).indexOf(id);   // API 137: กลุ่มที่เปิด Topics = ส่งเข้า General
    if (at >= 0) found[at] = { id: id, title: title, type: String(ch.type || '') }; else found.push({ id: id, title: title, type: String(ch.type || '') });
  };
  (Array.isArray(j.result) ? j.result : []).forEach(up => {
    ['message', 'edited_message', 'channel_post', 'my_chat_member', 'chat_member'].forEach(k => { if (up[k] && up[k].chat) put(up[k].chat); });
    const m = up.message || {};
    if (m.migrate_to_chat_id) { put({ id: m.migrate_to_chat_id, title: (m.chat && m.chat.title) || '', type: 'supergroup' }); if (m.chat) tgMigSave_(m.chat.id, m.migrate_to_chat_id); }   // กลุ่มเปลี่ยนเป็น supergroup = id ใหม่ (API 141: จำคู่ id)
    // API 137: Topic ของกลุ่มที่เปิด Topics = พิมพ์ /start ใน Topic นั้น (หรือสร้าง / แก้ชื่อ Topic หลังเพิ่ม bot) · id = กลุ่ม#Topic
    const tm = up.message || up.edited_message || {}, tc = tm.chat || {}, th = +tm.message_thread_id || 0;
    if (tc.is_forum && th > 0 && (tm.is_topic_message || tm.forum_topic_created || tm.forum_topic_edited) && /^-?\d{3,20}$/.test(String(tc.id))) {
      const tid = String(tc.id) + '#' + th, at = found.map(x => x.id).indexOf(tid), old = at >= 0 ? found[at] : null;
      const nm = String((tm.forum_topic_created || tm.forum_topic_edited || (tm.reply_to_message && tm.reply_to_message.forum_topic_created) || {}).name || (old && old.topic) || '').slice(0, 60);
      const x = { id: tid, title: String(tc.title || tc.id).slice(0, 60) + ' › ' + (nm || 'Topic ' + th), type: 'topic', topic: nm };
      if (old) found[at] = x; else found.push(x);
    }
  });
  const mig = tgMig_(), seen = {}, cur = [];   // API 141: กลุ่มที่อัปเกรดแล้ว = แสดงด้วย id ใหม่ครั้งเดียว
  found.slice().reverse().forEach(x => { const id = tgMigId_(x.id, mig); if (seen[id]) return; seen[id] = 1; cur.unshift(id === x.id ? x : Object.assign({}, x, { id: id, type: x.type === 'topic' ? 'topic' : 'supergroup' })); });
  const keep = cur.slice(-50);
  propSave_(TG_CHATS, JSON.stringify(keep));
  return keep;
}
/* ---------- API 137: Telegram ส่วนตัว (ข้อความส่วนตัว) ----------
 * ผู้ใช้เชื่อมเองที่ บัญชีของฉัน · bot เดียวกับประกาศ (token ใน Script Properties) · chat id เก็บใน Script Properties ต่อบัญชี (TGU_ + ชื่อผู้ใช้ / อีเมล)
 * ไม่ลงชีต ไม่ส่ง chat id กลับหน้าเว็บ · โหมดฝึกใช้ไม่เชื่อม / ไม่ส่ง · ข้อความ = หัวข้อ + ข้อความ + ผู้ส่ง (เหมือนสำเนาอีเมล) */
const TGU_ = 'TGU_', TGLK_ = 'tglk_', TGLK_MIN_ = 30;
const tgUserOf_ = acc => { try { const x = JSON.parse(propRead_(TGU_ + String(acc || '').toLowerCase()) || 'null'); return x && TG_ID_RE.test(String(x.id)) ? x : null; } catch (e) { return null; } };
function tgMeKeys_(token) {
  if (PRACTICE_) throw new Error('โหมดฝึกใช้: เชื่อม Telegram ในระบบจริง');
  const u = who_(token), keys = inboxKeys_(u);
  if (!keys.length) throw new Error('เข้าสู่ระบบด้วยบัญชีของคุณก่อนเชื่อม Telegram');
  return { u: u, keys: keys };
}
/** สถานะ Telegram ส่วนตัวของฉัน { set: ตั้ง bot แล้ว, bot, linked, name (ชื่อใน Telegram), at, off: แอดมินปิดสำเนา } */
function tgMe(token) {
  if (PRACTICE_) return { set: false, bot: '', linked: false, practice: true };
  const m = tgMeKeys_(token), x = m.keys.map(tgUserOf_).filter(Boolean)[0] || null, cfg = readConfig_(ss_()) || {};
  return { set: !!propRead_(TG_PROP), bot: String(propRead_(TG_BOT) || ''), linked: !!x, name: x ? String(x.name || '') : '', at: x ? String(x.at || '') : '', off: (cfg.msg || {}).tg === false };
}
/** เริ่มเชื่อม: รหัส 8 ตัว (ใช้ได้ 30 นาที) + ลิงก์เปิด bot (กด Start = ส่งรหัสให้ bot เอง) */
function tgLinkStart(token) {
  const m = tgMeKeys_(token);
  if (!propRead_(TG_PROP)) throw new Error('แอดมินยังไม่ได้ตั้ง bot ของ Telegram (ตั้งค่า → ประกาศ → Telegram)');
  const bot = String(propRead_(TG_BOT) || ''), code = (Utilities.getUuid() + Math.random().toString(16) + Date.now().toString(16)).replace(/[^0-9a-f]/gi, '').slice(0, 8).toUpperCase();
  CacheService.getScriptCache().put(TGLK_ + code, JSON.stringify({ keys: m.keys, name: String(m.u.name || m.u.username || '') }), TGLK_MIN_ * 60);
  return { code: code, bot: bot, url: bot ? 'https://t.me/' + bot + '?start=' + code : '', min: TGLK_MIN_ };
}
/** ตรวจว่ากด Start ใน bot แล้วหรือยัง (getUpdates · แชทส่วนตัวที่ส่ง /start รหัส หรือรหัส) · พบ = เก็บ chat id แล้วส่งข้อความยืนยันเข้า Telegram */
function tgLinkCheck(code, token) {
  const m = tgMeKeys_(token), tok = String(propRead_(TG_PROP) || '');
  if (!tok) throw new Error('แอดมินยังไม่ได้ตั้ง bot ของ Telegram');
  code = String(code == null ? '' : code).trim().toUpperCase();
  if (!/^[0-9A-F]{8}$/.test(code)) throw new Error('รหัสเชื่อมไม่ถูกต้อง · กด เชื่อม Telegram ใหม่');
  let lk = null;
  try { lk = JSON.parse(CacheService.getScriptCache().get(TGLK_ + code) || 'null'); } catch (e) { lk = null; }
  if (!lk || !Array.isArray(lk.keys) || lk.keys.indexOf(m.keys[0]) < 0) throw new Error('รหัสเชื่อมหมดอายุ (' + TGLK_MIN_ + ' นาที) · กด เชื่อม Telegram ใหม่');
  const q = tgReq_(tok, 'getUpdates', { offset: -100 });   // 100 รายการล่าสุด (ค่าเริ่มต้นของ Telegram = เก่าสุดก่อน: กลุ่มที่คุยกันมากอาจไม่เห็น /start ที่เพิ่งกด)
  const j = tgFetch_(tok, q.url, { method: q.method, contentType: q.contentType, payload: q.payload });
  if (!j.ok) throw new Error('ตรวจสอบกับ Telegram ไม่สำเร็จ: ' + tgClean_(j.description, tok));
  let chat = null;
  (Array.isArray(j.result) ? j.result : []).forEach(up => {
    const msg = up.message || {}, ch = msg.chat || {}, t = String(msg.text || '').trim().toUpperCase();
    if (ch.type === 'private' && TG_ID_RE.test(String(ch.id)) && (t === code || t === '/START ' + code)) chat = ch;   // ล่าสุดชนะ
  });
  if (!chat) return { linked: false };
  const rec = JSON.stringify({ id: String(chat.id), name: String([chat.first_name, chat.last_name].filter(Boolean).join(' ') || chat.username || '').slice(0, 60), at: new Date().toISOString() });
  m.keys.forEach(k => propSave_(TGU_ + k, rec));
  try { CacheService.getScriptCache().remove(TGLK_ + code); } catch (e) { /* หมดอายุเอง */ }
  const r = tgReq_(tok, 'sendMessage', { chat_id: String(chat.id), text: '✅ <b>เชื่อม RT Hub แล้ว</b>\nข้อความส่วนตัวถึง ' + tgEsc_(m.u.name || m.u.username || '') + ' จะส่งสำเนามาที่นี่ด้วย\nยกเลิกได้ที่ RT Hub → บัญชีของฉัน', parse_mode: 'HTML', disable_web_page_preview: true });
  try { UrlFetchApp.fetch(r.url, { method: r.method, contentType: r.contentType, payload: r.payload, muteHttpExceptions: true }); } catch (e) { /* ยืนยันไม่ได้ไม่เป็นไร */ }
  audit_('config', '', '', 'edit', { 'Telegram ส่วนตัว': 'เชื่อม · ' + m.keys[0] });
  return Object.assign(tgMe(token), { linked: true });
}
/** API 165: บัญชีที่เชื่อม Telegram ส่วนตัวแล้ว (แอดมินหลัก / แอดมินรอง · ตั้งค่า → ทีม) · { บัญชี: { name: ชื่อใน Telegram, at } } · ไม่ส่ง chat id */
function tgPeople(token) {
  const ss0 = ss_(), cfg = readConfig_(ss0) || {}, u = who_(token, ss0, cfg);
  if (!(u && (u.isAdmin || u.isSub || u.via === 'google'))) throw new Error('ดูสถานะ Telegram ของทีมได้เฉพาะแอดมินหลักและแอดมินรอง');
  if (PRACTICE_) return {};
  propRead_(TGU_);   // โหลด Script Properties ทั้งหมดครั้งเดียว (PROPS_)
  const out = {};
  Object.keys(PROPS_ || {}).forEach(k => {
    if (k.indexOf(TGU_) !== 0) return;
    const acc = k.slice(TGU_.length), x = tgUserOf_(acc);
    if (acc && x) out[acc] = { name: String(x.name || '').slice(0, 60), at: String(x.at || '') };
  });
  return out;
}
/** ส่งข้อความทดสอบเข้า Telegram ของฉัน */
function tgMeTest(token) {
  const m = tgMeKeys_(token), tok = String(propRead_(TG_PROP) || ''), x = m.keys.map(tgUserOf_).filter(Boolean)[0];
  if (!tok) throw new Error('แอดมินยังไม่ได้ตั้ง bot ของ Telegram');
  if (!x) throw new Error('ยังไม่ได้เชื่อม Telegram');
  const r = tgReq_(tok, 'sendMessage', { chat_id: String(x.id), text: '✉️ <b>ทดสอบจาก RT Hub</b>\nข้อความส่วนตัวถึงคุณจะมาที่นี่', parse_mode: 'HTML', disable_web_page_preview: true });
  const j = tgFetch_(tok, r.url, { method: r.method, contentType: r.contentType, payload: r.payload });
  return { ok: !!j.ok, err: j.ok ? '' : tgClean_(j.description || 'ส่งไม่สำเร็จ', tok) };
}
/** ยกเลิกการเชื่อม (ทุกชื่อบัญชีของฉัน) */
function tgUnlink(token) {
  const m = tgMeKeys_(token), props = PropertiesService.getScriptProperties();
  m.keys.forEach(k => { props.deleteProperty(TGU_ + k); if (PROPS_) delete PROPS_[TGU_ + k]; });
  audit_('config', '', '', 'edit', { 'Telegram ส่วนตัว': 'ยกเลิก · ' + m.keys[0] });
  return tgMe(token);
}
// สำเนาข้อความส่วนตัว (แถวของตาราง inbox) เข้า Telegram ของผู้รับที่เชื่อมไว้ · ส่งไม่สำเร็จไม่กระทบข้อความ
function tgDm_(cfg, rows, fromName) {
  let token = '';
  try {
    if (PRACTICE_ || !rows || !rows.length || ((cfg && cfg.msg) || {}).tg === false) return 0;
    token = String(propRead_(TG_PROP) || '');
    if (!token) return 0;
    const reqs = [];
    rows.forEach(r => {
      const x = tgUserOf_(r.to);
      if (!x) return;
      const text = '✉️ <b>' + tgEsc_(r.title || 'ข้อความ') + '</b>' + (r.text ? '\n' + tgEsc_(String(r.text).slice(0, 3000)) : '') + '\n(จาก ' + tgEsc_(fromName) + ')';
      reqs.push(tgReq_(token, 'sendMessage', { chat_id: String(x.id), text: text, parse_mode: 'HTML', disable_web_page_preview: true }));
    });
    if (reqs.length) UrlFetchApp.fetchAll(reqs);
    return reqs.length;
  } catch (e) { console.log('tgDm ' + tgClean_(e && e.message, token)); return 0; }
}
/* ---------- API 225 (LG2 · 22 ธ.ค.): สำเนาทุกประกาศ + ข้อความส่วนตัว เข้ากลุ่ม log ----------
 * ประกาศ: ทุกอาชีพ ทุกประเภท (รวมอาชีพที่ยังไม่ได้เลือกกลุ่ม) · บรรทัดแรก = ถึงอาชีพใด · หลายประกาศพร้อมกัน = รวมข้อความเดียว
 * ข้อความส่วนตัว: ทุกข้อความในกล่องข้อความ (คนส่งเอง + ระบบส่ง) แม้ผู้รับยังไม่เชื่อม Telegram หรือปิดสำเนาส่วนตัวไว้ · ส่งหลายคน = ข้อความเดียวบอกชื่อผู้รับ
 * ข้อมูลผู้ป่วยตามตั้งค่า (ไม่ใส่ = ตัด HN) · ผู้สมัครสมาชิก: ไม่ส่งอีเมล / เบอร์โทร · ต้องเปิด Telegram + เลือกกลุ่ม log · ส่งไม่สำเร็จไม่กระทบประกาศ / ข้อความ */
const tgLogNtf_ = (n, c, cfg) => '📢 <b>ประกาศถึง ' + tgEsc_(ntfRoles_(n.roles).join(', ') || '-') + '</b>\n' + tgText_(n, c, cfg);
function tgLogPack_(list) {
  const out = [];
  list.forEach(t => { const i = out.length - 1; if (i >= 0 && out[i].length + t.length < 3500) out[i] += '\n\n' + t; else out.push(t); });
  return out;
}
// นับรวมกับข้อความ "ทุกการบันทึก" (Telegram จำกัดราว 20 ข้อความ / นาที / กลุ่ม) · ประกาศ / ข้อความส่วนตัวไม่ถูกข้าม
function tgLogTick_() { try { const h = CacheService.getScriptCache(), k = pk_('alllog_' + Math.floor(Date.now() / 60000)).slice(0, 240); h.put(k, String(+(h.get(k) || 0) + 1), 120); } catch (e) { /* นับไม่ได้: ไม่เป็นไร */ } }
function tgLogDm_(cfg, rows, fromName) {
  let token = '';
  try {
    if (PRACTICE_ || !rows || !rows.length) return 0;
    const c = tgCfg_(cfg);
    token = c.on && c.log ? String(propRead_(TG_PROP) || '') : '';
    if (!token) return 0;
    const r = rows[0], cut = v => {
      let t = String(v == null ? '' : v);
      if (r.kind === 'signup') t = t.split('\n')[0].split(' · ').filter(x => !/^(อีเมล|โทร) /.test(x)).join(' · ');
      return tgEsc_(c.pt === 'none' ? t.replace(/HN\s*[0-9][0-9A-Za-z-]*/g, 'HN (ไม่แสดง)') : t);
    };
    const names = rows.map(x => String(x.toName || x.to || '')).filter(Boolean), to = names.slice(0, 10).join(', ') + (names.length > 10 ? ' และอีก ' + (names.length - 10) + ' คน' : '');
    tgLogTick_();
    return tgSendTo_(token, c.log, '✉️ <b>ข้อความส่วนตัว' + (r.title ? ' · ' + cut(r.title) : '') + '</b>' + (r.text ? '\n' + cut(String(r.text).slice(0, 3000)) : '') + '\n(จาก ' + tgEsc_(fromName) + ' ถึง ' + tgEsc_(to) + ')');
  } catch (e) { console.log('tgLogDm ' + tgClean_(e && e.message, token)); return 0; }
}
/** ส่งข้อความทดสอบเข้ากลุ่ม · คืน { ok, err } */
function tgTest(chatId, token) {
  const a = tgAdmin_(token, false);
  const tok = String(propRead_(TG_PROP) || '');
  if (!tok) throw new Error('ยังไม่ได้ตั้ง bot (วาง token ก่อน)');
  chatId = String(chatId == null ? '' : chatId).trim();
  if (!TG_ID_RE.test(chatId)) throw new Error('รหัสกลุ่มไม่ถูกต้อง');
  const url = tgUrl_(), text = '<b>✅ ทดสอบจาก RT Hub</b>\nกลุ่มนี้จะได้รับประกาศตามที่ตั้งไว้ใน ตั้งค่า → ประกาศ → Telegram\n<i>โดย ' + tgEsc_(a.u.name || a.u.username || '') + '</i>' + (url ? '\n<a href="' + tgEsc_(url) + '">เปิด RT Hub</a>' : '');
  const r = tgReq_(tok, 'sendMessage', Object.assign(tgDest_(chatId), { text: text, parse_mode: 'HTML', disable_web_page_preview: true }));   // API 137: Topic
  let j = tgFetch_(tok, r.url, { method: r.method, contentType: r.contentType, payload: r.payload });
  const nid = tgMigTo_(j);
  if (nid) {   // API 141: กลุ่มอัปเกรดเป็น supergroup = จำ id ใหม่ แล้วส่งซ้ำ
    const b = JSON.parse(r.payload);
    tgMigSave_(b.chat_id, nid);
    b.chat_id = nid;
    j = tgFetch_(tok, r.url, { method: r.method, contentType: r.contentType, payload: JSON.stringify(b) });
  }
  return { ok: !!j.ok, err: j.ok ? '' : tgClean_(j.description || 'ส่งไม่สำเร็จ', tok), mig: nid ? tgMigId_(chatId, tgMig_()) : '' };
}

/* ---------- API 219 (TD1 · 18 ธ.ค.): ตารางเวร MP → กลุ่ม Telegram ของ MP ทุกวันที่มีเวร (ค่าเริ่มต้น 07:30) ----------
 * อ่านเวรตรงจากชีต "LPCH ตารางเวร" ของแอปตารางเวร (แท็บ Data: path · json) ด้วยบัญชี Google ที่ Deploy ระบบนี้ · ไม่ต้องแก้ / Deploy ตารางเวรใหม่
 *   หาชีตเอง: ไฟล์ชื่อ LPCH ตารางเวร ที่มีแท็บ Data (บัญชีนี้เป็นเจ้าของก่อน · แก้ล่าสุดก่อน) · จำ id ใน Script property DUTY_SS
 *   ชื่อไฟล์อื่น / หาไม่เจอ = แอดมินวางลิงก์ชีตใน ตั้งค่า → ประกาศ → Telegram (dmpSheet)
 * MP = ทีมที่ชื่อมีคำว่า ฟิสิกส์ หรือทีมนักรังสีการแพทย์ (kind rt) กลุ่มงานฟิสิกส์ (เหมือนชั้น เวร ในปฏิทินแผนก) · ไม่นับ X / Vac (ลา)
 * ข้อความ (HTML): วันที่ตัวหนา แล้วบรรทัดละคน "รหัส MP รหัสเวร" เรียงตาม ตั้งค่า → ทีม → นักฟิสิกส์
 *   รหัส MP = แถวในรายชื่อที่บัญชี / ชื่อ ตรงกับบุคลากรในตารางเวร (หรือชื่อในตารางเวร = รหัส) · ไม่ตรง = ชื่อต้น
 * ปลายทาง = กลุ่มของอาชีพ MP (ตั้งค่า → ประกาศ → Telegram) · วันที่ไม่มีเวร MP ไม่ส่ง · ส่งวันละครั้ง (Script property DMP_LAST)
 * config.tg.dmp = { on, at: 'HH:mm' } · ยังไม่ตั้ง = เปิด 07:30 · ต้องมี bot และกลุ่มของ MP จึงส่ง · โหมดฝึกใช้ไม่ส่ง
 * ตัวตั้งเวลา dmpTick แบบครั้งเดียว (.at) ที่เวลาส่งครั้งถัดไป (Script property DMP_ARM) · ทำงานแล้วตั้งของวันถัดไปเอง
 *   ตรวจซ้ำ (ไม่มีตัวตั้งเวลา = ตั้งใหม่): snapWarm ทุกชั่วโมง · บันทึกการตั้งค่า · เปิดหน้าตั้งค่า Telegram
 *   รอบของวันนี้ที่ตั้งไว้แล้วพลาด (ภายใน 4 ชั่วโมงหลังเวลาส่ง) = ส่งตามหลัง · ส่งไม่สำเร็จลองใหม่ได้อีก 2 ครั้ง
 *   ยังไม่เคยตั้งเวลา (เพิ่ง Deploy / เพิ่งเปิด) = เริ่มรอบถัดไป ไม่ส่งย้อนหลังของวันนี้
 */
const DMP_SS = 'DUTY_SS', DMP_LAST = 'DMP_LAST', DMP_ARM = 'DMP_ARM', DMP_FN = 'dmpTick', DMP_NAME = 'LPCH ตารางเวร';
const DMP_AT = '07:30', DMP_AT_RE = /^([01]\d|2[0-3]):[0-5]\d$/, DMP_LATE = 4 * 3600e3, DMP_EARLY = 5 * 60e3, DMP_OFF = ['X', 'Vac'], DMP_TRIES = 3;
const DMP_DAYS = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์'];
const DMP_MONTHS = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
// ตั้งค่า: เปิด · เวลา · กลุ่มของ MP · มี bot
function dmpCfg_(cfg) {
  const t = cfg && cfg.tg && typeof cfg.tg === 'object' ? cfg.tg : {}, d = t.dmp && typeof t.dmp === 'object' ? t.dmp : {};
  const c = tgCfg_(cfg), k = Object.keys(c.chats).filter(r => r.toLowerCase() === 'mp')[0], at = String(d.at == null ? '' : d.at).trim();
  return { on: d.on !== false, at: DMP_AT_RE.test(at) ? at : DMP_AT, chat: k ? c.chats[k] : '', bot: !!propRead_(TG_PROP) };
}
const dmpReady_ = d => !PRACTICE_ && d.on && !!d.chat && d.bot;
// วัน (yyyy-MM-dd) + เวลา HH:mm ในเขตเวลาของระบบ → Date
function dmpDue_(tz, day, at) {
  let off = '';
  try { off = String(Utilities.formatDate(new Date(day + 'T12:00:00Z'), tz, 'XXX')); } catch (e) { off = ''; }
  if (off === 'Z') off = '+00:00';
  if (!/^[+-]\d\d:\d\d$/.test(off)) off = '+07:00';
  return new Date(day + 'T' + at + ':00' + off);
}
const dmpAddDay_ = (day, n) => Utilities.formatDate(new Date(Date.parse(day + 'T12:00:00Z') + n * 864e5), 'UTC', 'yyyy-MM-dd');
function dmpDate_(day) {
  const d = new Date(day + 'T12:00:00Z');
  return 'วัน' + DMP_DAYS[d.getUTCDay()] + 'ที่ ' + d.getUTCDate() + ' ' + DMP_MONTHS[d.getUTCMonth()] + ' ' + (d.getUTCFullYear() + 543);
}
function dmpShort_(n) {
  let x = String(n == null ? '' : n).replace(/\s+/g, ' ').trim();
  for (let i = 0; i < 4; i++) { const y = x.replace(NM_TITLE_, '').trim(); if (y === x) break; x = y; }
  return (x.split(' ')[0] || '').slice(0, 30) || '?';
}
function dmpLastRead_() { try { const o = JSON.parse(propRead_(DMP_LAST) || 'null'); return o && typeof o === 'object' ? o : {}; } catch (e) { return {}; } }
// ชีตตารางเวร: แท็บ Data หัวคอลัมน์ path · json
function dmpData_(b) {
  const sh = b && b.getSheetByName ? b.getSheetByName('Data') : null;
  if (!sh || sh.getLastRow() < 1) return null;
  const h = sh.getRange(1, 1, 1, 2).getValues()[0].map(v => String(v).trim().toLowerCase());
  return h[0] === 'path' && h[1] === 'json' ? sh : null;
}
function dmpOpen_(id) { try { const b = SpreadsheetApp.openById(id); return dmpData_(b) ? b : null; } catch (e) { return null; } }
// id ที่จำไว้ → หาจากชื่อไฟล์ (บัญชีนี้เป็นเจ้าของก่อน · แก้ล่าสุดก่อน · ไม่เกิน 10 ไฟล์)
function dmpBook_() {
  const id = String(propRead_(DMP_SS) || '');
  if (id) { const b = dmpOpen_(id); if (b) return b; }
  let me = '';
  try { me = String(Session.getEffectiveUser().getEmail() || '').toLowerCase(); } catch (e) { me = ''; }
  const files = [];
  try {
    const it = DriveApp.searchFiles('title = "' + DMP_NAME + '" and mimeType = "application/vnd.google-apps.spreadsheet" and trashed = false');
    while (it.hasNext() && files.length < 10) {
      const f = it.next();
      let own = 0;
      try { own = me && String(f.getOwner().getEmail() || '').toLowerCase() === me ? 1 : 0; } catch (e) { own = 0; }
      files.push({ id: String(f.getId()), own: own, at: +f.getLastUpdated() || 0 });
    }
  } catch (e) { console.log('dmpBook_ ' + e); }
  files.sort((a, b) => (b.own - a.own) || (b.at - a.at));
  for (let i = 0; i < files.length; i++) {
    const b = dmpOpen_(files[i].id);
    if (b) { if (files[i].id !== id) { try { propSave_(DMP_SS, files[i].id); } catch (e) { /* ครั้งหน้าหาใหม่ */ } } return b; }
  }
  return null;
}
// เอกสารที่ใช้: config/app · teams/* · months/*_<เดือนที่ขอ>
function dmpDocs_(b, yms) {
  const sh = dmpData_(b), docs = {}, n = sh ? sh.getLastRow() : 0;
  if (n < 2) return docs;
  sh.getRange(2, 1, n - 1, 2).getValues().forEach(r => {
    const p = String(r[0] || '');
    if (p !== 'config/app' && p.indexOf('teams/') !== 0 && !(p.indexOf('months/') === 0 && yms.indexOf(p.slice(-7)) >= 0)) return;
    try { const v = JSON.parse(String(r[1] || 'null')); if (v && typeof v === 'object') docs[p] = v; } catch (e) { /* แถวเสีย */ }
  });
  return docs;
}
// API 220: วันลา MP ใน RT Hub (ชีต Leaves · ไม่นับวันไม่รับเคส kind off) → { รหัส MP ตัวใหญ่: [[ตั้งแต่, ถึง], …] }
function dmpLeaves_(ss) {
  const out = {}, ok = v => /^\d{4}-\d{2}-\d{2}$/.test(v);
  try {
    readTable_(ss, 'leaves').forEach(l => {
      const k = String(l.mp || '').trim().toUpperCase(), a = String(l.from || '').slice(0, 10), b = String(l.to || '').slice(0, 10);
      if (!k || String(l.kind || '').trim() === 'off' || !ok(a)) return;
      (out[k] || (out[k] = [])).push([a, ok(b) && b >= a ? b : a]);
    });
  } catch (e) { console.log('dmpLeaves_ ' + e); }
  return out;
}
// เวร MP ของวัน: [{ who, shift, lv }] เรียงตามรายชื่อนักฟิสิกส์ในตั้งค่า (ไม่อยู่ในรายชื่อ = ต่อท้ายตามลำดับในตารางเวร)
// lv (API 220) = MP คนนี้มีวันลาใน RT Hub วันนั้น (ลาแต่ถือรหัสเวรไว้) · lvs = ผลของ dmpLeaves_ (ไม่ส่ง = ไม่ดูวันลา)
function dmpRows_(docs, cfg, day, lvs) {
  const ym = day.slice(0, 7), dd = String(+day.slice(8, 10)), low = v => String(v == null ? '' : v).trim().toLowerCase();
  const app = docs['config/app'] || {}, ids = Object.keys(docs).filter(k => k.indexOf('teams/') === 0).map(k => k.slice(6));
  const order = (Array.isArray(app.order) ? app.order.map(String) : []).filter((id, i, a) => ids.indexOf(id) >= 0 && a.indexOf(id) === i);
  ids.forEach(id => { if (order.indexOf(id) < 0) order.push(id); });
  const mps = (cfg && Array.isArray(cfg.staff) ? cfg.staff : []).filter(x => x && typeof x === 'object' && String(x.code || '').trim());
  const out = [];
  order.forEach((id, ti) => {
    const t = docs['teams/' + id], m = docs['months/' + id + '_' + ym], c = m && m.c && typeof m.c === 'object' ? m.c : null;
    if (!c || t.kind === 'doctor' || t.kind === 'nurse') return;
    const phys = /ฟิสิกส์/.test(String(t.name || ''));
    if (!phys && t.kind !== 'rt') return;
    (Array.isArray(t.staff) ? t.staff : []).forEach((s, si) => {
      if (!s || typeof s !== 'object' || !s.id || (!phys && !/ฟิสิกส์/.test(String(s.group || '')))) return;
      const row = c[s.id], k = String(row && typeof row === 'object' && row[dd] != null ? row[dd] : '').trim();
      if (!k || DMP_OFF.indexOf(k) >= 0) return;
      const nk = nameKey_(s.name), su = low(s.user), nm = String(s.name == null ? '' : s.name).trim();
      let mi = -1;
      mps.forEach((x, i) => { if (mi < 0 && ((su && low(x.user) === su) || (nk && nameKey_(x.name) === nk) || (nm && String(x.code).trim() === nm))) mi = i; });
      const code = mi >= 0 ? String(mps[mi].code).trim() : '', lv = !!code && ((lvs && lvs[code.toUpperCase()]) || []).some(r => r[0] <= day && day <= r[1]);
      out.push({ who: code || dmpShort_(s.name), shift: k.slice(0, 12), lv: lv, o: mi >= 0 ? mi : 1000 + ti * 500 + si });
    });
  });
  out.sort((a, b) => a.o - b.o);
  return out.map(r => (r.lv ? { who: r.who, shift: r.shift, lv: true } : { who: r.who, shift: r.shift }));
}
const dmpText_ = (day, rows) => '<b>' + tgEsc_(dmpDate_(day)) + '</b>\n' + rows.map(r => tgEsc_(r.who) + ' ' + tgEsc_(r.shift) + (r.lv ? ' (ลา)' : '')).join('\n');
// เวร MP ของวัน + ข้อความ (ไม่พบชีต = แจ้งข้อผิดพลาด)
function dmpDay_(cfg, day) {
  const b = dmpBook_();
  if (!b) throw new Error('ไม่พบชีต ' + DMP_NAME + ' (วางลิงก์ชีตใน ตั้งค่า → ประกาศ → Telegram)');
  const rows = dmpRows_(dmpDocs_(b, [day.slice(0, 7)]), cfg, day, dmpLeaves_(ss_()));
  return { rows: rows, text: rows.length ? dmpText_(day, rows) : '' };
}
// ส่งเข้ากลุ่ม (กลุ่มที่อัปเกรดเป็น supergroup = จำ id ใหม่แล้วส่งซ้ำ) · คืนข้อความผิดพลาด ('' = สำเร็จ)
function dmpPost_(tok, chat, text) {
  if (!tok) return 'ยังไม่ได้ตั้ง bot';
  const r = tgReq_(tok, 'sendMessage', Object.assign(tgDest_(chat), { text: text, parse_mode: 'HTML', disable_web_page_preview: true }));
  let j = tgFetch_(tok, r.url, { method: r.method, contentType: r.contentType, payload: r.payload });
  const nid = tgMigTo_(j);
  if (nid) {
    const b = JSON.parse(r.payload);
    tgMigSave_(b.chat_id, nid);
    b.chat_id = nid;
    j = tgFetch_(tok, r.url, { method: r.method, contentType: r.contentType, payload: JSON.stringify(b) });
  }
  return j.ok ? '' : tgClean_(j.description || 'ส่งไม่สำเร็จ', tok);
}
// ส่งของวันนั้นครั้งเดียว (จองวันในล็อกก่อนส่ง กันส่งซ้ำเมื่อทำงานพร้อมกัน) · คืนผล หรือ null = ส่งไปแล้ว / กำลังส่ง
function dmpFire_(cfg, d, day, why) {
  const now = Date.now();
  const l0 = withLock_(() => {
    const l = dmpLastRead_();
    if (l.day === day && (l.st === 'ok' || l.st === 'none' || (l.st === 'busy' && now - (Date.parse(l.at) || 0) < 10 * 60e3))) return null;
    const tries = l.day === day ? (+l.tries || 1) + 1 : 1;
    propSave_(DMP_LAST, JSON.stringify({ day: day, at: new Date(now).toISOString(), st: 'busy', why: why, tries: tries }));
    return { tries: tries };
  });
  if (!l0) return null;
  const tok = String(propRead_(TG_PROP) || '');
  let res;
  try {
    const x = dmpDay_(cfg, day);
    if (!x.rows.length) res = { st: 'none', n: 0 };
    else { const err = dmpPost_(tok, d.chat, x.text); res = err ? { st: 'err', n: x.rows.length, err: err } : { st: 'ok', n: x.rows.length };
      if (!err) try { const c = tgCfg_(cfg); if (c.log && c.log !== d.chat) { tgLogTick_(); tgSendTo_(tok, c.log, '📢 <b>ตารางเวรถึง MP</b>\n' + x.text); } } catch (e) { /* API 225: สำเนากลุ่ม log ส่งไม่ได้ = ไม่กระทบ */ } }
  } catch (e) { res = { st: 'err', n: 0, err: tgClean_(String((e && e.message) || e), tok) }; }
  const o = Object.assign({ day: day, at: new Date().toISOString(), why: why, tries: l0.tries }, res);
  try { propSave_(DMP_LAST, JSON.stringify(o)); } catch (e) { /* จำผลไม่ได้ */ }
  return o;
}
// ตัวตั้งเวลาครั้งถัดไป (ไม่พร้อมส่ง = ลบตัวตั้งเวลา) · ตั้งไว้ตรงแล้ว = ไม่สร้างใหม่ · เรียกภายใต้ล็อก
function dmpArm_(ss, cfg) {
  const d = dmpCfg_(cfg), ts = ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === DMP_FN);
  if (!dmpReady_(d)) {
    ts.forEach(t => ScriptApp.deleteTrigger(t));
    if (propRead_(DMP_ARM)) { PropertiesService.getScriptProperties().deleteProperty(DMP_ARM); if (PROPS_) delete PROPS_[DMP_ARM]; }
    return '';
  }
  const tz = tz_(ss), now = Date.now(), today = Utilities.formatDate(new Date(now), tz, 'yyyy-MM-dd'), l = dmpLastRead_();
  let next = dmpDue_(tz, today, d.at);
  if ((l.day === today && l.st !== 'err') || next.getTime() <= now + 60e3) next = dmpDue_(tz, dmpAddDay_(today, 1), d.at);
  const iso = next.toISOString();
  if (ts.length === 1 && String(propRead_(DMP_ARM) || '') === iso) return iso;
  ts.forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger(DMP_FN).timeBased().at(next).create();
  propSave_(DMP_ARM, iso);
  return iso;
}
// ส่งของวันนี้เมื่อถึงเวลาและมีรอบที่ตั้งไว้ (หรือส่งไม่สำเร็จ ลองใหม่) แล้วตั้งรอบถัดไป · คืน { fired, next }
function dmpEnsure_(ss, cfg, why) {
  if (PRACTICE_) return null;
  const d = dmpCfg_(cfg);
  let fired = null;
  if (dmpReady_(d)) {
    const tz = tz_(ss), t = Date.now(), today = Utilities.formatDate(new Date(t), tz, 'yyyy-MM-dd'), due = dmpDue_(tz, today, d.at).getTime();
    const l = dmpLastRead_(), armed = Date.parse(String(propRead_(DMP_ARM) || '')) || 0;
    const inWin = t >= due - DMP_EARLY && t < due + DMP_LATE;
    const retry = l.day === today && ((l.st === 'err' && (+l.tries || 1) < DMP_TRIES) || (l.st === 'busy' && t - (Date.parse(l.at) || 0) >= 10 * 60e3));
    if (inWin && (l.day !== today ? armed > 0 && armed < due + DMP_LATE : retry)) fired = dmpFire_(cfg, d, today, why);
  }
  let next = '';
  try { next = withLock_(() => dmpArm_(ss, cfg)); } catch (e) { console.log('dmpArm_ ' + e); }
  return { fired: fired, next: next };
}
/** ตัวตั้งเวลา (ระบบตั้งเอง) */
function dmpTick(e) {
  ownerRun_(e);
  const ss = ss_();
  return JSON.stringify(dmpEnsure_(ss, readConfig_(ss) || {}, 'tick'));
}
/** สถานะ + ตัวอย่างข้อความ (วันนี้ หรือวันถัดไปที่มีเวร MP ภายใน 14 วัน) · แอดมิน */
function dmpState(token) {
  if (PRACTICE_) return { practice: true };
  const a = tgAdmin_(token, false), ss = ss_(), d = dmpCfg_(a.cfg), today = today_(ss);
  try { dmpEnsure_(ss, a.cfg, 'state'); } catch (e) { console.log('dmpEnsure_ ' + e); }
  const out = { on: d.on, at: d.at, chat: !!d.chat, bot: d.bot, today: today, next: String(propRead_(DMP_ARM) || ''), last: dmpLastRead_(), sheet: { ok: false, name: '', err: '' }, preview: null };
  try {
    const b = dmpBook_();
    if (!b) out.sheet.err = 'ไม่พบชีต ' + DMP_NAME + ' ในบัญชี Google ที่ Deploy ระบบนี้';
    else {
      out.sheet = { ok: true, name: String(b.getName() || ''), err: '' };
      const yms = [today.slice(0, 7), dmpAddDay_(today, 14).slice(0, 7)].filter((v, i, x) => x.indexOf(v) === i), docs = dmpDocs_(b, yms), lvs = dmpLeaves_(ss);
      for (let i = 0; i <= 14 && !out.preview; i++) { const day = dmpAddDay_(today, i), rows = dmpRows_(docs, a.cfg, day, lvs); if (rows.length) out.preview = { day: day, rows: rows, text: dmpText_(day, rows) }; }
    }
  } catch (e) { out.sheet = { ok: false, name: '', err: String((e && e.message) || e).slice(0, 200) }; }
  return out;
}
/** ส่งเวร MP ของวันนี้เข้ากลุ่ม MP ตอนนี้ · แอดมิน · ส่งสำเร็จ = นับเป็นการส่งของวันนี้ (ตัวตั้งเวลาไม่ส่งซ้ำ) */
function dmpSend(token) {
  if (PRACTICE_) throw new Error('โหมดฝึกใช้: ส่งเวร MP เข้า Telegram ได้ในระบบจริง');
  const a = tgAdmin_(token, false), ss = ss_(), d = dmpCfg_(a.cfg), day = today_(ss);
  if (!d.bot) throw new Error('ยังไม่ได้ตั้ง bot (วาง token ก่อน)');
  if (!d.chat) throw new Error('ยังไม่ได้เลือกกลุ่ม Telegram ของ MP (เลือกแล้วกดบันทึกการตั้งค่าก่อน)');
  const x = dmpDay_(a.cfg, day);
  if (!x.rows.length) return { ok: false, n: 0, err: 'วันนี้ไม่มีเวร MP ในตารางเวร' };
  const err = dmpPost_(String(propRead_(TG_PROP) || ''), d.chat, x.text);
  if (!err) { try { propSave_(DMP_LAST, JSON.stringify({ day: day, at: new Date().toISOString(), st: 'ok', n: x.rows.length, why: 'manual' })); } catch (e) { /* จำผลไม่ได้ */ } }
  return { ok: !err, n: x.rows.length, err: err };
}
/** ลิงก์ชีตตารางเวร (ชื่อไฟล์อื่น / หาเองไม่เจอ) · ว่าง = หาเองจากชื่อไฟล์ · แอดมิน · ไม่ส่ง id ของชีตกลับหน้าเว็บ */
function dmpSheet(url, token) {
  if (PRACTICE_) throw new Error('โหมดฝึกใช้: ตั้งค่า Telegram ในระบบจริง');
  const a = tgAdmin_(token, false);
  if (!a.u.isAdmin && a.u.via !== 'google') throw new Error('ตั้งลิงก์ชีตตารางเวรได้เฉพาะแอดมิน');
  const v = String(url == null ? '' : url).trim(), m = /\/spreadsheets\/d\/([A-Za-z0-9_-]{20,100})/.exec(v), id = m ? m[1] : /^[A-Za-z0-9_-]{20,100}$/.test(v) ? v : '';
  if (v && !id) throw new Error('ลิงก์ชีตไม่ถูกต้อง (คัดลอกจากแถบที่อยู่ของ Google Sheets)');
  if (id) {
    if (!dmpOpen_(id)) throw new Error('เปิดชีตนี้ไม่ได้ หรือไม่ใช่ชีตตารางเวร (ต้องมีแท็บ Data · บัญชี Google ที่ Deploy ระบบนี้ต้องเปิดชีตนี้ได้)');
    propSave_(DMP_SS, id);
  } else { PropertiesService.getScriptProperties().deleteProperty(DMP_SS); if (PROPS_) delete PROPS_[DMP_SS]; }
  return dmpState(token);
}

/* ---------- API 206 (13 ธ.ค.): ปุ่ม "เปิด RT Hub" ในเมนูของ bot (Telegram Mini App) ----------
 * แชทส่วนตัวกับ bot มีปุ่มข้างช่องพิมพ์ กดแล้วเปิดหน้าเว็บนี้ (…/exec) ใน Telegram · เข้าสู่ระบบด้วยบัญชี LPCH เหมือนเปิดในเบราว์เซอร์
 * ข้อมูลผู้ป่วยไม่ผ่านแชท Telegram (หน้าเว็บโหลดตรงจาก Google) · Telegram มีปุ่มนี้เฉพาะแชทส่วนตัว (กลุ่มไม่มี)
 * tgMenu({ act: 'set', text, url } | { act: 'clear' }) · แอดมินหลัก / บัญชี Google · url = ลิงก์ /exec ของ Apps Script เท่านั้น (กันชี้ไปเว็บอื่น)
 * ปุ่มที่ตั้งไว้จำใน Script property TG_MENU { text, url, at, by } · tgState ส่งกลับ (ไม่ถาม Telegram ทุกครั้ง) · ลบ bot / เปลี่ยน bot = ลืมปุ่ม
 */
const TG_MENU = 'TG_MENU', TG_MENU_TEXT = 'เปิด RT Hub', TG_MENU_MAX = 30;
const TG_EXEC_RE = /^https:\/\/script\.google\.com\/(?:a\/macros\/[A-Za-z0-9.-]{1,100}|macros)\/s\/[A-Za-z0-9_-]{20,200}\/exec$/;
function tgMenuSaved_() { try { const o = JSON.parse(propRead_(TG_MENU) || 'null'); return o && typeof o === 'object' && o.url ? o : null; } catch (e) { return null; } }
function tgMenu(req, token) {
  const a = tgAdmin_(token, true);
  const tok = String(propRead_(TG_PROP) || '');
  if (!tok) throw new Error('ยังไม่ได้ตั้ง bot (วาง token ก่อน)');
  req = req && typeof req === 'object' ? req : {};
  let btn, log;
  if (req.act === 'clear') { btn = { type: 'default' }; log = 'เอาปุ่มเปิด RT Hub ออกจากเมนู bot'; }
  else if (req.act === 'set') {
    const text = String(req.text == null ? '' : req.text).replace(/\s+/g, ' ').trim().slice(0, TG_MENU_MAX) || TG_MENU_TEXT;
    const url = String(req.url == null ? '' : req.url).trim() || tgUrl_();
    if (!TG_EXEC_RE.test(url)) throw new Error('ลิงก์ต้องเป็นลิงก์ /exec ของระบบ (https://script.google.com/…/exec) · ลิงก์ที่ลงท้าย /dev เปิดได้เฉพาะผู้แก้สคริปต์');
    btn = { type: 'web_app', text: text, web_app: { url: url } };
    log = 'ตั้งปุ่ม "' + text + '" ในเมนู bot';
  } else throw new Error('คำสั่งไม่ถูกต้อง');
  const r = tgReq_(tok, 'setChatMenuButton', { menu_button: btn });
  const j = tgFetch_(tok, r.url, { method: r.method, contentType: r.contentType, payload: r.payload });
  if (!j.ok) throw new Error(/^เชื่อมต่อ Telegram/.test(String(j.description || '')) ? j.description : 'Telegram ไม่รับ: ' + tgClean_(j.description || 'ตั้งไม่สำเร็จ', tok));
  if (btn.type === 'web_app') propSave_(TG_MENU, JSON.stringify({ text: btn.text, url: btn.web_app.url, at: new Date().toISOString(), by: String(a.u.name || a.u.username || a.u.me || '') }));
  else { PropertiesService.getScriptProperties().deleteProperty(TG_MENU); if (PROPS_) delete PROPS_[TG_MENU]; }
  audit_('config', '', '', 'edit', { 'Telegram': log });
  return tgState(token);
}

/* ---------- API 152 (27 พ.ย.): กดพิมพ์ / ดาวน์โหลด / ดูตัวอย่างฟอร์มในหน้าเว็บ → กลุ่ม Telegram log (ตั้งค่า → ประกาศ → Telegram → กลุ่ม log) ----------
 * ผู้ใช้ที่เข้าระบบแล้วทุกคน · rec = { act: print | dl | prev, form, hn } · ข้อความ = 🖨️ พิมพ์ / ⬇️ ดาวน์โหลด / 👁️ ดูตัวอย่าง + ชื่อฟอร์ม · HN (ตามตั้งค่าข้อมูลผู้ป่วย · ไม่มีชื่อผู้ป่วย) · (ผู้พิมพ์ · ตำแหน่ง)
 * ปิด Telegram / ไม่ได้เลือกกลุ่ม log / โหมดฝึกใช้ = ไม่ส่ง · กันส่งซ้ำ: คนเดียวกัน การกระทำ + ฟอร์ม + HN เดียวกัน ภายใน 20 วินาที = ครั้งเดียว · ไม่เกิน 40 ครั้ง / 10 นาที / คน
 * คืน { sent: 0 | 1 } (ส่งไม่สำเร็จไม่กระทบการพิมพ์)
 */
const prLogSet_ = cfg => { try { const c = tgCfg_(cfg || {}); return c.on && !!c.log; } catch (e) { return false; } };
const PRLOG_ACT_ = { print: '🖨️ พิมพ์', dl: '⬇️ ดาวน์โหลด', prev: '👁️ ดูตัวอย่าง' };
function printLog(rec, token) {
  if (PRACTICE_) return { sent: 0 };   // โหมดฝึกใช้ = ไม่ส่ง
  const ss = ss_(), cfg = readConfig_(ss) || {}, u = who_(token, ss, cfg);
  const c = tgCfg_(cfg), tok = c.on && c.log ? String(propRead_(TG_PROP) || '') : '';
  if (!tok) return { sent: 0 };
  rec = rec && typeof rec === 'object' ? rec : {};
  const act = Object.prototype.hasOwnProperty.call(PRLOG_ACT_, rec.act) ? rec.act : 'print';
  const form = String(rec.form == null ? '' : rec.form).replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'ฟอร์ม';
  const hn = String(rec.hn == null ? '' : rec.hn).replace(/[^0-9A-Za-z-]/g, '').slice(0, 20);
  const me = String((u && (u.username || u.me || u.name)) || '');
  const cache = CacheService.getScriptCache(), dk = pk_('prlog_' + me + '|' + act + '|' + form + '|' + hn).slice(0, 240), nk = pk_('prlogn_' + me).slice(0, 240);
  if (cache.get(dk)) return { sent: 0, dup: true };
  const n = +(cache.get(nk) || 0);
  if (n >= 40) return { sent: 0, limit: true };
  cache.put(dk, '1', 20);
  cache.put(nk, String(n + 1), 600);
  const who = String((u && (u.name || u.username || u.me)) || '') + (u && u.role ? ' · ' + String(u.role) : '');
  const text = PRLOG_ACT_[act] + ' <b>' + tgEsc_(form) + '</b>' + (hn && c.pt !== 'none' ? ' · HN <b>' + tgEsc_(hn) + '</b>' : '') + '\n(' + tgEsc_(who) + ')';
  return { sent: tgSendTo_(tok, c.log, text) };
}
// API 154: ส่งข้อความ HTML เข้ากลุ่มเดียว (กลุ่ม log / login) · กลุ่มอัปเกรดเป็น supergroup = จำ id ใหม่ แล้วส่งซ้ำ (เหมือน tgTest) · คืน 1 | 0
function tgSendTo_(tok, chat, text) {
  const r = tgReq_(tok, 'sendMessage', Object.assign(tgDest_(chat), { text: text, parse_mode: 'HTML', disable_web_page_preview: true }));
  let j = tgFetch_(tok, r.url, { method: r.method, contentType: r.contentType, payload: r.payload });
  const nid = tgMigTo_(j);
  if (nid) {
    const b = JSON.parse(r.payload);
    tgMigSave_(b.chat_id, nid);
    b.chat_id = nid;
    j = tgFetch_(tok, r.url, { method: r.method, contentType: r.contentType, payload: JSON.stringify(b) });
  }
  return j.ok ? 1 : 0;
}
/* ---------- API 154 (27 พ.ย.): เข้าสู่ระบบ → กลุ่ม Telegram login (ตั้งค่า → ประกาศ → Telegram → กลุ่ม login) ----------
 * ทุกบัญชี (รวมหน่วยงานภายนอก) · ข้อความ = 🔑 เข้าสู่ระบบ ชื่อ · ตำแหน่ง (วิธีเข้า · อุปกรณ์จากเบราว์เซอร์) · ไม่ส่งรหัสผ่าน / token / อีเมล
 * บัญชีเดียวกันเข้าซ้ำภายใน 60 วินาที = ครั้งเดียว · ไม่เกิน 60 ข้อความ / 10 นาที · ส่งไม่สำเร็จไม่กระทบการเข้าสู่ระบบ
 */
const loginDev_ = ua => {
  const s = String(ua || '');
  if (/iPhone/i.test(s)) return '📱 iPhone';
  if (/iPad/i.test(s)) return '📱 iPad';
  if (/Android/i.test(s)) return '📱 Android';
  if (/Windows/i.test(s)) return '💻 Windows';
  if (/Macintosh|Mac OS X/i.test(s)) return '💻 Mac';
  if (/CrOS/i.test(s)) return '💻 Chromebook';
  if (/Linux/i.test(s)) return '💻 Linux';
  return '';
};
function loginTg_(p, how, ua) {
  try {
    if (!p || !p.username) return 0;
    const c = tgCfg_(readConfig_(ss_()) || {}), tok = c.on && c.login ? String(propRead_(TG_PROP) || '') : '';
    if (!tok) return 0;
    const cache = CacheService.getScriptCache(), dk = pk_('lgtg_' + String(p.username).toLowerCase()).slice(0, 240), nk = pk_('lgtgn_' + Math.floor(Date.now() / 600000));
    if (cache.get(dk)) return 0;
    const n = +(cache.get(nk) || 0);
    if (n >= 60) return 0;
    cache.put(dk, '1', 60);
    cache.put(nk, String(n + 1), 660);
    const dev = loginDev_(ua);
    const text = '🔑 เข้าสู่ระบบ <b>' + tgEsc_(p.name || p.username) + '</b>' + (p.role ? ' · ' + tgEsc_(p.role) : '') + '\n(' + tgEsc_(how) + (dev ? ' · ' + tgEsc_(dev) : '') + ')';
    return tgSendTo_(tok, c.login, text);
  } catch (e) { console.log('loginTg_ ' + e); return 0; }
}

/* ---------- API 155 (27 พ.ย.): ลบผู้ป่วย · เปลี่ยนวัน CT-Sim / Start RT ----------
 * ระหว่างถือล็อก จดไว้ (ผู้ใช้ที่เข้าระบบเท่านั้น · ตัวตั้งเวลาไม่จด):
 *   ลบ = แถวผู้ป่วยที่ผู้ใช้กดลบ (ฟังก์ชันใน CHG_DEL_ · deleteRecord เฉพาะงาน Planning) · ไม่นับการลบอัตโนมัติของระบบ
 *   เปลี่ยนวัน = แถวเดิมที่มีวันอยู่แล้วเปลี่ยนเป็นวันอื่น (CT Order: นัด CT-Sim / Start RT · CT-SIM: วันที่ / Start RT · Planning: CT-Sim / Sim) · ลงวันครั้งแรก / ล้างวัน = ไม่นับ
 * หลังปล่อยล็อก (บันทึกสำเร็จ): เปลี่ยนวัน = ประกาศผู้ป่วย (ลิงก์ประกาศ dt.ct / dt.sim · ค่าเริ่มต้น RO, MP, RTT, Nurse · ด่วน · หมดอายุสิ้นวัน · HN ตัวย่อแพทย์ ห้องฉาย)
 *   + Telegram กลุ่มอาชีพ (ตามประเภท ผู้ป่วย) · HN + วันใหม่เดียวกันในคำขอเดียว (CT-SIM + CT Order ที่ผูกกัน) = ครั้งเดียว · ไม่เกิน 5 ประกาศต่อครั้ง
 *   กลุ่ม log: 🗑️ ลบผู้ป่วย · HN · แถบ / 📅 เปลี่ยนวัน CT-Sim | Start RT · HN ตัวย่อแพทย์ · วันเดิม → วันใหม่ (HN ตามตั้งค่า · ไม่มีชื่อผู้ป่วย) · ไม่เกิน 40 ข้อความ / 10 นาทีต่อบัญชี
 *   โหมดฝึกใช้ = ประกาศในไฟล์ฝึก ไม่ส่ง Telegram · ส่งไม่สำเร็จไม่กระทบการบันทึก
 */
const DT_ROLES_ = ['RO', 'MP', 'RTT', 'Nurse'];
const DT_COLS_ = { appt: { 'นัด CT-Sim': 'ct', 'Start RT': 'sim' }, ctsim: { 'วันที่': 'ct', 'Start RT': 'sim' }, cases: { 'CT-Sim': 'ct', 'Sim': 'sim' } };
const DT_NAME_ = { ct: 'CT-Sim', sim: 'Start RT' };
const CHG_DEL_ = { regRemove: 'ลงทะเบียน', dqRemove: 'แจกงานแพทย์', apptRemove: 'CT Order', ctRemove: 'CT-SIM', deleteRecord: 'Planning', courseRemove: 'ห้องฉาย', vacRemove: 'Vac-Lok' };
let CHG_ = { dt: [], del: [], all: [], rm: [] };
const chgUser_ = () => { const u = AUDIT_U_ || {}; return u.name || u.username || u.me ? u : null; };
const chgDay_ = v => { const s = String(v == null ? '' : v).trim(); return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : s.toLowerCase(); };
const chgTxt_ = v => /^\d{4}-\d{2}-\d{2}$/.test(v) ? v.slice(8, 10) + '/' + v.slice(5, 7) : v;
function chgDel_(table, hn, fn) {
  if (!LOCKED_ || !Object.prototype.hasOwnProperty.call(CHG_DEL_, fn) || (fn === 'deleteRecord' && table !== 'cases')) return;
  const h = String(hn == null ? '' : hn).trim();
  if (h && chgUser_()) CHG_.del.push({ hn: h, tab: CHG_DEL_[fn] });
}
function chgDate_(table, header, cells, old) {
  const m = DT_COLS_[table];
  if (!m || !LOCKED_ || !chgUser_()) return;
  const at = h => header.indexOf(h), cv = i => { const c = cells.filter(x => x.col === i + 1)[0]; return c ? c.value : i >= 0 ? old[i] : ''; }, str = v => String(v == null ? '' : v).trim();
  cells.forEach(c => {
    const k = m[header[c.col - 1]];
    if (!k) return;
    let was = old[c.col - 1];
    if (Object.prototype.toString.call(was) === '[object Date]') { if (isNaN(was)) return; was = Utilities.formatDate(was, tz_(ss_()), 'yyyy-MM-dd'); }
    const from = chgDay_(was), to = chgDay_(c.value), hn = str(cv(at('HN')));
    if (!from || !to || from === to || !hn || from === 'no ct' || to === 'no ct') return;   // API 190: ไม่ทำ CT-Sim = ไม่ประกาศเปลี่ยนวัน
    const dc = at('แพทย์') >= 0 ? at('แพทย์') : at('Doc');
    CHG_.dt.push({ k: k, hn: hn, name: str(cv(at('Name'))).slice(0, 200), doc: ntfDoc_(dc >= 0 ? cv(dc) : ''), room: str(cv(at('ห้องฉาย'))).replace(/\s+/g, ' ').slice(0, 30), from: from, to: to });
  });
}
/* ---------- API 209 (14 ธ.ค.): ย้ายห้องฉาย → ประกาศผู้ป่วย (rm.mv) ----------
 * ระหว่างถือล็อก จดไว้ (ผู้ใช้ที่เข้าระบบเท่านั้น): ห้องฉายของแถวเดิมเปลี่ยนเป็นห้องอื่น
 *   Planning (แก้ไขเคส): ห้องฉาย · ห้องของบริเวณเพิ่มเติม · ห้องฉาย (ตารางวันฉาย): ย้ายห้อง เฉพาะวันนั้น / ตั้งแต่วันนั้น (รวม Machine Down ฉายห้องอื่น)
 *   CT Order / CT-SIM: ห้องฉาย · ลงห้องครั้งแรก / ล้างห้อง / ล้างการย้ายห้อง = ไม่ประกาศ
 * หลังบันทึกสำเร็จ (chgFlush_): ประกาศผู้ป่วยถึงอาชีพของลิงก์ประกาศ rm.mv (ยังไม่ตั้ง = RTT, MP, RO · RTT = + RA) · ด่วน
 *   แสดงถึงสิ้นวัน · ย้ายห้องล่วงหน้า = ถึงวันที่ย้าย (ไม่เกิน 30 วัน) · + Telegram กลุ่มอาชีพ · บรรทัด 🔀 ในกลุ่ม log
 *   HN + ห้องใหม่เดียวกันในคำขอเดียว (CT-SIM + CT Order ที่ผูกกัน · บริเวณที่ตามห้องหลัก) = ครั้งเดียว · ไม่เกิน 5 ประกาศต่อครั้ง
 */
const RM_ROLES_ = ['RTT', 'MP', 'RO'];
const RM_TABS_ = { cases: 1, appt: 1, ctsim: 1 };
function chgRoom_(table, header, cells, old) {
  if (!RM_TABS_[table] || !LOCKED_ || !chgUser_()) return;
  const at = h => header.indexOf(h), str = v => String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
  const has = i => i >= 0 && cells.some(c => c.col === i + 1);
  const cv = i => { const c = cells.filter(x => x.col === i + 1)[0]; return c ? c.value : i >= 0 ? old[i] : ''; };
  const day = v => { if (Object.prototype.toString.call(v) === '[object Date]') return isNaN(v) ? '' : Utilities.formatDate(v, tz_(ss_()), 'yyyy-MM-dd'); const x = str(v); return /^\d{4}-\d{2}-\d{2}/.test(x) ? x.slice(0, 10) : ''; };
  const hn = str(cv(at('HN')));
  if (!hn) return;
  const dc = at('แพทย์') >= 0 ? at('แพทย์') : at('Doc'), td = today_(ss_());
  const base = { hn: hn.slice(0, 40), name: str(cv(at('Name'))).slice(0, 200), doc: ntfDoc_(dc >= 0 ? cv(dc) : '') };
  const push = (from, to, when, until) => {
    from = str(from).slice(0, 40); to = str(to).slice(0, 40);
    if (from && to && from !== to && CHG_.rm.length < 20) CHG_.rm.push(Object.assign({ from: from, to: to, when: when || '', until: until && until > td ? until : '' }, base));
  };
  const ri = at('ห้องฉาย'), r0 = ri >= 0 ? str(old[ri]) : '', r1 = ri >= 0 ? str(cv(ri)) : '';
  if (has(ri) && r0 !== r1) {
    const sd = table === 'cases' ? '' : day(cv(at('Start RT')));
    push(r0, r1, sd ? 'Start RT ' + chgTxt_(sd) : '');
  }
  const list = v => { try { const a = JSON.parse(String(v || '[]')); return Array.isArray(a) ? a.filter(x => x && typeof x === 'object') : []; } catch (e) { return []; } };
  const si = table === 'cases' ? at('บริเวณเพิ่มเติม') : -1;
  if (has(si) && str(old[si]) !== str(cv(si))) {   // ห้องของบริเวณเพิ่มเติม (ไม่ระบุ = ห้องหลัก) · จับคู่ด้วย sid หรือลำดับ
    const a = list(old[si]), b = list(cv(si));
    b.forEach((x, i) => {
      const y = (x.sid ? a.filter(o => o.sid === x.sid)[0] : null) || (x.sid ? null : a[i]);
      if (!y) return;
      push(str(y.room) || r0, str(x.room) || r1, 'บริเวณที่ ' + (i + 2) + (str(x.area) ? ' ' + str(x.area).slice(0, 40) : ''));
    });
  }
  const mi = table === 'cases' ? at('ย้ายห้อง') : -1;
  if (has(mi) && str(old[mi]) !== str(cv(mi))) {   // ย้ายห้องในตารางวันฉาย: รายการใหม่ / แก้ห้องหรือช่วงของวันเดิม
    const a = list(old[mi]), b = list(cv(mi));
    b.forEach(x => {
      const d = day(x.date), y = a.filter(o => day(o.date) === d)[0];
      if (!d || (y && str(y.room) === str(x.room) && String(y.scope) === String(x.scope))) return;
      push(str(x.from) || r1, x.room, (x.scope === 'on' ? 'ตั้งแต่ ' : 'เฉพาะ ') + chgTxt_(d), d);
    });
  }
}
/* ---------- API 170 (3 ธ.ค.): ทุกการบันทึก / แก้ไข / ลบ → กลุ่ม Telegram log ----------
 * ตั้งค่า → ประกาศ → Telegram → กลุ่ม log + ติ๊ก "ส่งทุกการบันทึก / แก้ไข / ลบ" (tg.logAll · ยังไม่ตั้ง = เปิด)
 * ระหว่างถือล็อก จดแถวประวัติ (AuditLog) ของผู้ใช้ที่เข้าระบบ (ตัวตั้งเวลา / ระบบไม่จด) · หลังบันทึกสำเร็จ = 1 ข้อความต่อการกดบันทึก รวมกับบรรทัดลบผู้ป่วย / เปลี่ยนวัน
 *   ➕ เพิ่ม / ✏️ แก้ไข / 🗑️ ลบ + แถบ + HN (ตามตั้งค่าข้อมูลผู้ป่วย) + ชื่อช่องที่แก้ (ไม่ส่งค่า · ไม่มีชื่อผู้ป่วย) · ⚙️ แก้ตั้งค่า = ชื่อหัวข้อ
 *   ทั้งกลุ่มไม่เกิน 18 ข้อความ / นาที (Telegram จำกัด 20) · เกิน = ข้าม แล้วบอกจำนวนที่ข้ามในข้อความถัดไป (ดูครบที่ประวัติการแก้ไขในหน้าเว็บ)
 *   โหมดฝึกใช้ = ไม่ส่ง · ส่งไม่สำเร็จไม่กระทบการบันทึก
 */
const LOG_TAB_ = { cases: 'Planning / ห้องฉาย', logs: 'บันทึกกิจกรรม', leaves: 'วันลา', events: 'กิจกรรมหน่วยงาน', duty: 'เวร', ctsim: 'CT-SIM', reg: 'ลงทะเบียน', bq: 'Brachytherapy',
  appt: 'CT Order', jobs: 'RTT/RA Jobs', cfgreq: 'คำขอแก้ตั้งค่า', spq: 'คิวเทคนิคพิเศษ', vac: 'Vac-Lok', dq: 'แจกงานแพทย์', see: 'พบแพทย์วันนี้', roJobs: 'RO Jobs', visit: 'ห้องตรวจ',
  ncall: 'Nurse', mlog: 'สถานะเครื่อง', notify: 'ประกาศ', inbox: 'ข้อความส่วนตัว', lvack: 'รับทราบใบลา', hdro: 'HDR Order', txo: 'Treatment Order', cck: 'Chart check', rtd: 'คำสั่งแพทย์', dnote: 'Doctor Note',
  dqLeave: 'วันลาแพทย์', dqDuty: 'เวร S1', regArch: 'ลงทะเบียน (ที่เก็บ)', sig: 'ลายเซ็น', txspub: 'Treatment Summary', ptreq: 'ทะเบียนประวัติผู้ป่วย (คำขอ)', config: 'ตั้งค่า' };
const LOG_ACT_ = { add: '➕ เพิ่ม', edit: '✏️ แก้ไข', del: '🗑️ ลบ' };
// กดรับทราบประกาศ / อ่านข้อความส่วนตัว / สถานะส่งของระบบ = ไม่ใช่การแก้ข้อมูล (ไม่ส่ง)
const LOG_QUIET_ = { notify: ['รับทราบ (JSON)', 'ส่ง Telegram (ตั้งเวลา)'], inbox: ['อ่านเมื่อ', 'อีเมล'] };
let CHG_MUTE_ = false;   // ประกาศที่ระบบลงเองหลังบันทึก (เปลี่ยนวัน) = ไม่ส่งซ้ำ
function chgAll_(table, hn, act, what) {
  if (!LOCKED_ || CHG_MUTE_ || !Object.prototype.hasOwnProperty.call(LOG_ACT_, act) || CHG_.all.length >= 300 || !chgUser_()) return;
  const w = what && typeof what === 'object' ? what : {}, q = LOG_QUIET_[table];
  if (q && act === 'edit' && Object.keys(w).every(k => q.indexOf(k) >= 0)) return;
  CHG_.all.push({ t: String(table), hn: String(hn == null ? '' : hn).trim(), act: act, keys: act === 'edit' ? Object.keys(w).slice(0, 40) : [],
    cfg: table === 'config' ? String(w['หัวข้อที่แก้'] != null ? w['หัวข้อที่แก้'] : Object.keys(w).join(', ')).slice(0, 200) : '' });
}
// บรรทัดของกลุ่ม log: รวมแถบ + การทำ + HN เดียวกันเป็นบรรทัดเดียว · ลบผู้ป่วยที่มีบรรทัด 🗑️ ลบผู้ป่วย แล้ว / แก้แค่วันที่มีบรรทัด 📅 แล้ว = ไม่ซ้ำ
function chgAllLines_(all, c, delHn, dtHn) {
  const by = {}, order = [], cut = v => String(v).replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim();
  all.forEach(e => {
    const hk = hnKey_(e.hn);
    if (e.act === 'del' && hk && delHn[hk]) return;
    const dc = DT_COLS_[e.t];
    if (e.act === 'edit' && hk && dtHn[hk] && dc && e.keys.length && e.keys.every(k => Object.prototype.hasOwnProperty.call(dc, k))) return;
    const key = e.t === 'config' ? 'config' : e.act + '|' + e.t + '|' + hk;
    let x = by[key];
    if (!x) { x = by[key] = { t: e.t, act: e.act, hn: e.hn, keys: [], cfg: [] }; order.push(key); }
    e.keys.forEach(k => { if (x.keys.indexOf(k) < 0) x.keys.push(k); });
    if (e.cfg && x.cfg.indexOf(e.cfg) < 0) x.cfg.push(e.cfg);
  });
  return order.map(k => {
    const x = by[k];
    if (x.t === 'config') return '⚙️ แก้ตั้งค่า' + (x.cfg.length ? ' · ' + tgEsc_(cut(x.cfg.join(', ')).slice(0, 160)) : '');
    const tab = LOG_TAB_[x.t] || x.t, hn = x.hn && c.pt !== 'none' ? ' · HN <b>' + tgEsc_(x.hn) + '</b>' : '';
    const ks = x.keys.map(cut).filter(Boolean), more = ks.length > 6 ? ' +' + (ks.length - 6) : '';
    return LOG_ACT_[x.act] + ' <b>' + tgEsc_(tab) + '</b>' + hn + (x.act === 'edit' && ks.length ? ' · ' + tgEsc_(ks.slice(0, 6).join(', ')) + more : '');
  });
}
function chgFlush_(chg) {
  try {
    const u = chgUser_();
    if (!u) return;
    const ss = ss_(), cfg = readConfig_(ss) || {}, by = String(u.name || u.username || u.me || ''), byUser = String(u.username || u.me || '');
    const seen = {}, dts = chg.dt.filter(e => { const key = e.k + '|' + hnKey_(e.hn) + '|' + e.to; if (seen[key]) return false; seen[key] = 1; return true; });
    const rows = [], now = new Date().toISOString(), stamp = Date.now().toString(36);
    dts.slice(0, 5).forEach(e => {
      const L = ntfLinkCfg_(cfg, 'dt.' + e.k);
      if (!L || !L.on || !L.roles.length) return;
      let rooms = [];
      try { rooms = ntfTxRoom_(ss, cfg, e.hn); } catch (x) { rooms = []; }
      if (!rooms.length && e.room) rooms = [e.room];
      rows.push({ id: 'dt|' + e.k + '|' + e.hn + '|' + stamp + rows.length,
        text: ntfRoomText_(ntfText_(L.text, { 'HN': e.hn, 'วันเดิม': chgTxt_(e.from), 'วันที่': chgTxt_(e.to), 'แพทย์': e.doc, 'ห้อง': rooms.join(', '), 'ห้องฉาย': rooms.join(', ') }), rooms),
        roles: L.roles.join(', '), level: 'urgent', until: today_(ss), by: by, byUser: byUser, at: now, acks: '{}', cancelBy: '', cancelAt: '',
        kind: 'patient', hn: e.hn, pname: e.name, doc: e.doc });
    });
    const rseen = {}, rms = (chg.rm || []).filter(e => { const key = hnKey_(e.hn) + '|' + e.to; if (rseen[key]) return false; rseen[key] = 1; return true; });   // API 209: ย้ายห้องฉาย
    const RL = rms.length ? ntfLinkCfg_(cfg, 'rm.mv') : null, td = today_(ss);
    if (RL && RL.on && RL.roles.length) rms.slice(0, 5).forEach(e => {
      const max = Utilities.formatDate(new Date(Date.parse(td + 'T12:00:00Z') + NTF_MAX_DAYS * 864e5), 'UTC', 'yyyy-MM-dd');
      rows.push({ id: 'rm|' + e.hn + '|' + stamp + rows.length,
        text: ntfText_(RL.text, { 'HN': e.hn, 'ห้องเดิม': e.from, 'ห้อง': e.to, 'ห้องฉาย': e.to, 'วันที่': e.when, 'แพทย์': e.doc }) || ('ย้ายห้องฉาย ' + e.from + ' → ' + e.to),
        roles: RL.roles.join(', '), level: 'urgent', until: e.until && e.until > td ? (e.until < max ? e.until : max) : td, by: by, byUser: byUser, at: now, acks: '{}', cancelBy: '', cancelAt: '',
        kind: 'patient', hn: e.hn, pname: e.name, doc: e.doc });
    });
    if (rows.length) {
      CHG_MUTE_ = true;   // API 170: ประกาศที่ระบบลงเอง ไม่ใช่การบันทึกของผู้ใช้ (บรรทัด 📅 บอกแล้ว)
      try {
        withLock_(() => {
          const x = openRow_(ss_(), 'notify', null, '');
          let at = x.sh.getLastRow() + 1;
          rows.forEach(r => { writeFields_(x.sh, at++, x.header, TABLES.notify.fields, r, null); });
        });
      } finally { CHG_MUTE_ = false; }
    }
    if (PRACTICE_) return;
    if (rows.length) tgNotify_(cfg, rows);
    const c = tgCfg_(cfg), tok = c.on && c.log ? String(propRead_(TG_PROP) || '') : '';
    if (!tok) return;
    const hnT = h => c.pt !== 'none' ? ' · HN <b>' + tgEsc_(h) + '</b>' : '', lines = [], dels = {}, dtHn = {};
    chg.del.forEach(d => { const k = hnKey_(d.hn), x = dels[k] = dels[k] || { hn: d.hn, tabs: [] }; if (x.tabs.indexOf(d.tab) < 0) x.tabs.push(d.tab); });
    Object.keys(dels).forEach(k => lines.push('🗑️ ลบผู้ป่วย' + hnT(dels[k].hn) + ' · ' + tgEsc_(dels[k].tabs.join(', '))));
    dts.forEach(e => { dtHn[hnKey_(e.hn)] = 1; lines.push('📅 เปลี่ยนวัน ' + DT_NAME_[e.k] + hnT(e.hn) + (e.doc ? ' ' + tgDoc_(cfg, e.doc) : '') + ' · ' + tgEsc_(chgTxt_(e.from)) + ' → <b>' + tgEsc_(chgTxt_(e.to)) + '</b>'); });
    rms.forEach(e => lines.push('🔀 ย้ายห้องฉาย' + hnT(e.hn) + (e.doc ? ' ' + tgDoc_(cfg, e.doc) : '') + ' · ' + tgEsc_(e.from) + ' → <b>' + tgEsc_(e.to) + '</b>' + (e.when ? ' (' + tgEsc_(e.when) + ')' : '')));   // API 209
    if (c.logAll && chg.all && chg.all.length) chgAllLines_(chg.all, c, dels, dtHn).forEach(l => lines.push(l));   // API 170
    if (!lines.length) return;
    const cache = CacheService.getScriptCache();
    let skip = 0;
    if (c.logAll) {   // API 170: ทั้งกลุ่มไม่เกิน 18 ข้อความ / นาที · เกิน = ข้าม แล้วบอกในข้อความถัดไป
      const mk = pk_('alllog_' + Math.floor(Date.now() / 60000)).slice(0, 240), sk = pk_('alllog_skip').slice(0, 240), m = +(cache.get(mk) || 0);
      skip = +(cache.get(sk) || 0);
      if (m >= 18) { cache.put(sk, String(skip + lines.length), 21600); return; }
      cache.put(mk, String(m + 1), 120);
      if (skip) cache.remove(sk);
    } else {
      const nk = pk_('chglog_' + (byUser || by)).slice(0, 240), n = +(cache.get(nk) || 0);
      if (n >= 40) return;
      cache.put(nk, String(n + 1), 600);
    }
    const text = (skip ? '⚠️ ข้ามไป ' + skip + ' รายการก่อนหน้า (บันทึกถี่เกินนาทีละ 18 ข้อความ · ดูครบที่ประวัติการแก้ไขในหน้าเว็บ)\n' : '')
      + lines.slice(0, 20).join('\n') + (lines.length > 20 ? '\n… และอีก ' + (lines.length - 20) + ' รายการ' : '') + '\n(' + tgEsc_(by + (u.role ? ' · ' + u.role : '')) + ')';
    tgSendTo_(tok, c.log, text);
  } catch (e) { console.log('chgFlush_ ' + e); }
}

/* ---------- API 94 (19 พ.ย.): แถบ Nurse → เลื่อนนัด · นัดวันนี้ · ผู้ป่วยไม่มาตามนัด (ตาราง NurseCall) ---------- */
const NC_FROM_VIEWS = ['appt', 'consult', 'ctsim', 'bq', 'course', 'work', 'pend', 'nurse', 'contour'];   // API 121: Contouring (Cancel Treatment = ยกเลิกนัด)
const NC_DAY_ = v => /^\d{4}-\d{2}-\d{2}$/.test(String(v || ''));
function recentNcall_(ss) {
  const from = Utilities.formatDate(new Date(Date.now() - 90 * 864e5), tz_(ss), 'yyyy-MM-dd');
  return readTable_(ss, 'ncall').filter(x => String(x.at).slice(0, 10) >= from || (x.kind === 'mv' && x.status !== 'told'));
}
// เลื่อนนัดแจ้งพยาบาล (ติ๊กใต้ช่องวันที่ในฟอร์ม CT Order / นัดใส่แร่): หนึ่งแถวต่อการเลื่อนหนึ่งครั้ง · to ว่าง = เลื่อนไม่มีกำหนด
function ncallAdd(rec, token) {
  const u = requireEdit_(token, NC_FROM_VIEWS);
  rec = rec && typeof rec === 'object' ? rec : {};
  const cut = (v, n) => String(v == null ? '' : v).trim().slice(0, n);
  const r = { kind: 'mv', what: cut(rec.what, 8), ref: cut(rec.ref, 80), hn: cut(rec.hn, 40), name: cut(rec.name, 200), doc: cut(rec.doc, 10).toUpperCase(), from: cut(rec.from, 10), to: cut(rec.to, 10), date: '', note: cut(rec.note, 300) };
  if (['ct', 'sim', 'bq'].indexOf(r.what) < 0) throw new Error('ไม่รู้จักนัดที่เลื่อน');
  if (!r.hn) throw new Error('ไม่มี HN');
  const okDay = v => !v || v === 'on call' || NC_DAY_(v);
  if (!okDay(r.from) || !okDay(r.to)) throw new Error('วันที่ไม่ถูกต้อง');
  if (r.from === r.to) throw new Error('วันนัดไม่ได้เปลี่ยน');
  Object.assign(r, { id: Utilities.getUuid(), status: '', tries: '', by: R8_WHO_(u), at: new Date().toISOString(), nBy: '', nAt: '' });
  return withLock_(() => {
    const ss = ss_(), x = openRow_(ss, 'ncall', null, r.id);
    writeFields_(x.sh, x.sh.getLastRow() + 1, x.header, TABLES.ncall.fields, r, null);
    return r;
  });
}
// แจ้งผู้ป่วยแล้ว (told) / ติดต่อไม่ได้ (fail · นับครั้ง) / ล้าง ('') · หมายเหตุทั้งสองแบบ
function ncallMark(id, status, note, token) {
  const u = requireEdit_(token, EDIT_VIEWS.ncall);
  status = status === 'told' || status === 'fail' ? status : '';
  return withLock_(() => {
    const ss = ss_(), x = openRow_(ss, 'ncall', null, String(id || ''));
    if (!x.row) throw new Error('ไม่พบรายการนี้ (อาจถูกลบไปแล้ว) โหลดหน้าใหม่แล้วลองอีกครั้ง');
    if (x.cur.kind !== 'mv') throw new Error('รายการนี้ไม่ใช่การเลื่อนนัด');
    const n = Math.max(0, Math.floor(+x.cur.tries || 0));
    const set = { status: status, tries: String(status === 'fail' ? n + 1 : status ? n : 0), note: String(note == null ? x.cur.note : note).trim().slice(0, 300), nBy: status ? R8_WHO_(u) : '', nAt: status ? new Date().toISOString() : '', date: '', why: '' };   // API 176: ล้างผลการแจ้ง (นัดวันที่ / ไม่มา)
    if (set.tries === '0') set.tries = '';
    writeFields_(x.sh, x.row, x.header, TABLES.ncall.fields.filter(f => f[0] in set), set, x.vals);
    return Object.assign(x.cur, set);
  });
}
/** API 176 (2026-12-04.3): เลื่อนนัด → แจ้งผู้ป่วยแล้ว พร้อมผล · rec.date = นัดวันที่ที่ตกลงกับผู้ป่วย (YYYY-MM-DD) หรือ rec.why = ไม่มา + สาเหตุ (เลือกอย่างใดอย่างหนึ่ง)
 *  สถานะเป็น told (ออกจากรายการรอ) · จำนวนครั้งที่ติดต่อไม่ได้คงไว้ · บันทึกอย่างเดียว ไม่แก้วันนัดในระบบ */
function ncallTell(id, rec, token) {
  const u = requireEdit_(token, EDIT_VIEWS.ncall);
  rec = rec && typeof rec === 'object' ? rec : {};
  const date = String(rec.date == null ? '' : rec.date).trim(), why = String(rec.why == null ? '' : rec.why).trim().slice(0, 200);
  if (date && why) throw new Error('เลือกอย่างใดอย่างหนึ่ง: นัดวันที่ หรือ ไม่มา');
  if (!date && !why) throw new Error('เลือกนัดวันที่ (ใส่วันที่) หรือ ไม่มา (ใส่สาเหตุ)');
  if (date && (!NC_DAY_(date) || date < '2000-01-01' || date > '2100-12-31' || isNaN(new Date(date + 'T00:00:00Z')) || new Date(date + 'T00:00:00Z').toISOString().slice(0, 10) !== date)) throw new Error('วันที่นัดไม่ถูกต้อง');
  return withLock_(() => {
    const ss = ss_(), x = openRow_(ss, 'ncall', null, String(id || ''));
    if (!x.row) throw new Error('ไม่พบรายการนี้ (อาจถูกลบไปแล้ว) โหลดหน้าใหม่แล้วลองอีกครั้ง');
    if (x.cur.kind !== 'mv') throw new Error('รายการนี้ไม่ใช่การเลื่อนนัด');
    const n = Math.max(0, Math.floor(+x.cur.tries || 0));
    const set = { status: 'told', tries: n ? String(n) : '', date: date, why: why, note: String(rec.note == null ? x.cur.note : rec.note).trim().slice(0, 300), nBy: R8_WHO_(u), nAt: new Date().toISOString() };
    writeFields_(x.sh, x.row, x.header, TABLES.ncall.fields.filter(f => f[0] in set), set, x.vals);
    return Object.assign(x.cur, set);
  });
}
/** API 181 (8 ธ.ค.): ผู้ป่วยไม่มาตามนัด (นัดวันนี้ → ไม่มา แจ้งแพทย์แล้ว) · ผลการแจ้งผู้ป่วยเหมือนเลื่อนนัด
 *  rec.act = tell (rec.date = นัดวันที่ที่ตกลงกับผู้ป่วย หรือ rec.why = ไม่มา + สาเหตุ · เลือกอย่างใดอย่างหนึ่ง) · fail (ติดต่อไม่ได้ · นับครั้ง) · clear (ยกเลิกผล กลับไปรอแจ้ง) · rec.note = หมายเหตุ
 *  เก็บในแถว att ของนัดนั้น: to = นัดวันที่ · why · tries · tBy / tAt = ผู้แจ้งผู้ป่วย · สถานะยังเป็น noshow · บันทึกอย่างเดียว ไม่แก้วันนัดในระบบ */
function ncallNsTell(id, rec, token) {
  const u = requireEdit_(token, EDIT_VIEWS.ncall);
  rec = rec && typeof rec === 'object' ? rec : {};
  const act = ['tell', 'fail', 'clear'].indexOf(rec.act) >= 0 ? rec.act : '';
  if (!act) throw new Error('คำสั่งไม่ถูกต้อง');
  let date = act === 'tell' ? String(rec.date == null ? '' : rec.date).trim() : '';
  const oc = /^on\s*call$/i.test(date), why = act === 'tell' ? String(rec.why == null ? '' : rec.why).trim().slice(0, 200) : '';
  if (act === 'tell') {
    if (date && why) throw new Error('เลือกอย่างใดอย่างหนึ่ง: นัดวันที่ หรือ ไม่มา');
    if (!date && !why) throw new Error('เลือกนัดวันที่ (ใส่วันที่) หรือ ไม่มา (ใส่สาเหตุ)');
    if (oc) date = 'on call';   // API 183: On call = ยังไม่กำหนดวันนัด
    else if (date && (!NC_DAY_(date) || date < '2000-01-01' || date > '2100-12-31' || isNaN(new Date(date + 'T00:00:00Z')) || new Date(date + 'T00:00:00Z').toISOString().slice(0, 10) !== date)) throw new Error('วันที่นัดไม่ถูกต้อง');
  }
  // API 182: นัดวันที่ = เลื่อนนัด CT-Sim / Start RT วันแรกในระบบด้วย (move = นัดที่จะเลื่อน { ap, ct, cs } · PIN แบบเลื่อนนัด)
  const mv = act === 'tell' && date && rec.move && typeof rec.move === 'object' ? rec.move : null;
  return withLock_(() => {
    const ss = ss_(), x = openRow_(ss, 'ncall', null, String(id || '').slice(0, 200));
    if (!x.row) throw new Error('ไม่พบรายการนี้ (อาจถูกลบไปแล้ว) โหลดหน้าใหม่แล้วลองอีกครั้ง');
    if (x.cur.kind !== 'att' || String(x.cur.status || '') !== 'noshow') throw new Error('รายการนี้ไม่ได้บันทึกไม่มาตามนัดแล้ว (อาจยกเลิกไปแล้ว) โหลดหน้าใหม่แล้วลองอีกครั้ง');
    let moved = null;
    if (mv) {
      const w = String(x.cur.what || ''), ref = String(x.cur.ref || ''), cut = (v, n) => String(v == null ? '' : v).trim().slice(0, n);
      if (w !== 'ct' && w !== 'sim') throw new Error('นัดนี้เลื่อนวันในระบบไม่ได้ (เฉพาะนัด CT-Sim / Start RT วันแรก)');
      const m = { kind: w, act: 'move', to: date, sim: w === 'ct' && oc ? 'on call' : '', ap: cut(mv.ap, 80), ct: w === 'sim' ? cut(mv.ct, 80) : '', cs: w === 'sim' && Array.isArray(mv.cs) ? mv.cs : [], note: '', via: 'nurse', qct: mv.qct, qrt: mv.qrt };   // API 183: นัด CT-Sim On call = Start RT on call ด้วย
      moved = exMoveRun_(u, m, rec.pin, { ns: String(x.cur.date || '').slice(0, 10), unskip: w === 'ct' && m.ap === ref ? ref : '', hn: hnKey_(x.cur.hn) });
    }
    const n = Math.max(0, Math.floor(+x.cur.tries || 0)), who = R8_WHO_(u), now = new Date().toISOString();
    const note = String(rec.note == null ? x.cur.note : rec.note).trim().slice(0, 300);
    const set = act === 'tell' ? { to: date, why: why, tries: n ? String(n) : '', tBy: who, tAt: now, note: note }
      : act === 'fail' ? { to: '', why: '', tries: String(n + 1), tBy: who, tAt: now, note: note }
      : { to: '', why: '', tries: '', tBy: '', tAt: '', note: note };
    writeFields_(x.sh, x.row, x.header, TABLES.ncall.fields.filter(f => f[0] in set), set, x.vals);
    const out = Object.assign(x.cur, set);
    if (moved) out.mv = moved;   // API 182: แถวนัด / CT-SIM / เคสที่เลื่อนวันแล้ว
    return out;
  });
}
// นัดวันนี้: มาแล้ว (came) / ไม่มา ติดต่อแล้ว (noshow) / ล้าง ('') · id = att|what|ref|วันนัด
// ไม่มาทำ CT-Sim = เอาออกจากคิว CT (นัดเป็น ไม่มาทำ CT · หน้าแจกงานแพทย์กลับไปรอลงนัด ให้แพทย์แก้วันนัดหรือยกเลิก) · เปลี่ยนเป็นมาแล้ว / ล้าง = คืนคิว
const NC_SKIP_BY = ' · Nurse: ไม่มาตามนัด';
const NC_SIM_SEE = 'Start RT วันแรก · พบแพทย์ก่อน';
const NC_CT_SEE = 'CT-Sim · พบแพทย์ก่อน';   // API 135: Note ของรายการพบแพทย์จากนัด CT-Sim วันนี้ (มาตามนัด → พบแพทย์)
const NC_OFF_SEE = 'Off RT · พบแพทย์';   // API 119: Note ของรายการพบแพทย์ที่มาจากกลุ่ม Off RT   // Note ของรายการพบแพทย์ที่มาจาก "มาแล้วพบแพทย์ก่อน"
/** API 104: แถบ Nurse → Hold RT: Note ของผู้ป่วยที่ Hold อยู่ (เพิ่มได้หลายครั้ง · หนึ่งแถวต่อหนึ่ง Note · kind note) */
function ncallNote(rec, token) {
  const u = requireEdit_(token, EDIT_VIEWS.ncall);
  rec = rec && typeof rec === 'object' ? rec : {};
  const cut = (v, n) => String(v == null ? '' : v).trim().slice(0, n);
  const note = cut(rec.note, 300), ref = cut(rec.ref, 80);
  if (!ref || !cut(rec.hn, 40)) throw new Error('ไม่มีข้อมูลผู้ป่วย');
  if (!note) throw new Error('กรอก Note');
  return withLock_(() => {
    const ss = ss_(), x = openRow_(ss, 'ncall', null, ''), now = new Date().toISOString();
    const r = { id: Utilities.getUuid(), kind: 'note', what: 'hold', ref: ref, hn: cut(rec.hn, 40), name: cut(rec.name, 200), doc: cut(rec.doc, 10).toUpperCase(), from: '', to: '', date: today_(ss), status: '', tries: '', note: note, by: R8_WHO_(u), at: now, nBy: '', nAt: '' };
    writeFields_(x.sh, x.sh.getLastRow() + 1, x.header, TABLES.ncall.fields, r, null);
    return r;
  });
}
/** API 104: แถบ Nurse → Hold RT: ยกเลิก course ของผู้ป่วยที่ Hold อยู่ (ต้องใส่สาเหตุ) = Cancel RT วันนี้ (เหมือน Off RT → Cancel RT ในแถบห้องฉาย · บันทึกผู้ยกเลิก) */
function holdCancel(id, reason, token) {
  const u = requireEdit_(token, EDIT_VIEWS.nurse);
  reason = String(reason == null ? '' : reason).trim().slice(0, 300);
  if (!reason) throw new Error('กรอกสาเหตุที่ยกเลิก course');
  return caseEdit_(u, String(id || ''), '', () => false, (c0, ss) => {
    if (has_(c0.rt)) throw new Error('เคสนี้บันทึก ' + (c0.rt === 'cancel' ? 'Cancel RT' : 'Complete course') + ' ไว้แล้ว');
    const open = jsonList_(c0.fxlog).filter(x => x && !x.lane && ((x.act === 'skip' && !String(x.back || '')) || (x.act === 'treat' && (x.wait === '1' || (x.sites && x.wait !== '0')))))[0];   // API 230: รวมพักรอแผน CP
    if (!open) throw new Error('ผู้ป่วยนี้ไม่ได้ Hold อยู่แล้ว โหลดหน้าใหม่แล้วลองอีกครั้ง');
    return { rt: 'cancel', rtDate: today_(ss), rtAt: Utilities.formatDate(new Date(), tz_(ss), 'yyyy-MM-dd HH:mm'), rtBy: R8_WHO_(u) + ' (Nurse · Hold RT)', rtNote: reason };
  });
}
/**
 * API 104: คำสั่ง Hold RT ของแพทย์ที่พยาบาลยืนยันแล้ว = สถานะ Hold ในตารางวันฉาย (เหมือนสั่ง Hold จากสถานะ fraction · จนกว่าจะกลับมา)
 * วันที่ = วันที่ของคำสั่ง · วันนั้นบันทึกฉายแล้ว / สถานะอื่นไว้แล้ว = เริ่ม Hold วันถัดไป · Hold อยู่แล้ว = ไม่เพิ่ม · รายการมี ord = id ของคำสั่ง
 * on = false (ยกเลิกการยืนยัน / แพทย์แก้คำสั่ง): เอารายการ Hold ที่มาจากคำสั่งนี้ออก · คืนเคสที่เปลี่ยน (ไม่เปลี่ยน = null)
 */
function rtdHold_(ss, row, on) {
  const cid = String((row && row.case) || ''), oid = String((row && row.id) || ''), d = String((row && row.date) || '').slice(0, 10);
  if (!cid || !oid || !R8_DAY_(d)) return null;
  const x = openRow_(ss, 'cases', readConfig_(ss), cid);
  if (!x.row || has_(x.cur.rt)) return null;
  let list = jsonList_(x.cur.fxlog).filter(e => e), changed = false;
  const mine = e => String(e.ord || '') === oid;
  if (list.some(mine)) { list = list.filter(e => !mine(e)); changed = true; }
  if (on && String(row.rt) === 'hold') {
    const main = list.filter(e => !e.lane), held = main.some(e => e.act === 'skip' && !fxPart_(e) && String(e.date) <= d && (!String(e.back || '') || d < String(e.back)));
    if (!held) {
      let from = d;
      if (list.some(e => !fxPart_(e) && String(e.date).slice(0, 10) === d)) { const t = new Date(d + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + 1); from = t.toISOString().slice(0, 10); }   // วันนั้นบันทึกไว้แล้ว (เช่น ฉายแล้ว + พบแพทย์) = Hold ตั้งแต่วันถัดไป
      if (!list.some(e => !fxPart_(e) && String(e.date).slice(0, 10) === from)) {
        list.push({ date: from, type: 'hold', label: 'Hold', act: 'skip', back: '', reason: '', note: ('คำสั่งแพทย์ ' + d + (row.note ? ' · ' + row.note : '')).slice(0, 200), ord: oid,
          by: String(row.nurseBy || row.by || ''), at: Utilities.formatDate(new Date(), tz_(ss), 'yyyy-MM-dd HH:mm') });
        changed = true;
      }
    }
  }
  // API 171: OFF RT จากห้องตรวจ (src มี offrt = แพทย์สั่งหยุดฉาย) ที่ Nurse ยืนยัน = Off RT ในตารางวันฉายตั้งแต่วันนั้น (วันนั้นบันทึกไว้แล้ว เช่น ฉายแล้ว = วันถัดไป)
  // ยกเลิกการยืนยัน = เอาออก (ord) · Complete course / Cancel RT เลือกต่อที่แถบตารางวันฉาย · รายการที่มี ord ไม่ถูกล้างเป็นการบันทึกล่วงหน้า (clearAdvance_)
  if (on && String(row.rt) === 'off' && /(^|,)offrt(,|$)/.test(String(row.src || '')) && !list.some(e => !e.lane && e.act === 'off')) {
    let from = d;
    if (list.some(e => String(e.date).slice(0, 10) === d)) { const t = new Date(d + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + 1); from = t.toISOString().slice(0, 10); }
    if (!list.some(e => String(e.date).slice(0, 10) === from)) {
      list.push({ date: from, type: 'off', label: 'Off RT', act: 'off', back: '', reason: '', note: ('คำสั่งแพทย์ OFF RT ' + d + (row.note ? ' · ' + row.note : '')).slice(0, 200), ord: oid,
        by: String(row.nurseBy || row.by || ''), at: Utilities.formatDate(new Date(), tz_(ss), 'yyyy-MM-dd HH:mm') });
      changed = true;
    }
  }
  if (!changed) return null;
  list.sort((a, b) => String(a.date).localeCompare(String(b.date)));
  return saveRow_(x, TABLES.cases.fields, { fxlog: list.length ? JSON.stringify(list) : '' });
}
/* ---------- API 171 (3 ธ.ค.): ห้องตรวจ → ผู้ป่วยทั้งหมด · แพทย์เลื่อน / ยกเลิกนัด ----------
 * rec = { kind: ct | sim, act: move | cancel, ap: id นัด (CT Order), ct: id รายการ CT-SIM, cs: [id เคส ≤ 20], to: วันใหม่ ('on call' ได้), sim: Start RT ใหม่ (นัด CT · ไม่บังคับ), note }
 * ct + move = วันนัด CT-Sim (และ Start RT) ของนัดที่ยังไม่ลง CT-SIM · ct + cancel = ยกเลิกนัด (took skip · ไม่นับรอทำ CT)
 * sim + move = Start RT ของเคสที่ยังไม่เริ่มฉาย / รายการ CT-SIM ที่ยังไม่แจก / นัดที่ผูกอยู่ · sim + cancel = Cancel RT (เคส) / Cancel Treatment (CT-SIM ที่ยังไม่แจก · Start RT ของนัด = ว่าง)
 * สิทธิ์ = บันทึกแถบห้องตรวจได้ · ใส่รหัส PIN (ถ้าตั้งไว้) · ทุกแถวต้องเป็น HN เดียวกัน · แจ้งพยาบาล (เลื่อนนัด) หน้าเว็บส่งต่อด้วย ncallAdd · คืน { appt, ctsim, cases } */
// API 177 (5 ธ.ค.): แถบ Nurse → นัด CT Sim / นัด Start RT ใช้คำสั่งเดียวกัน = บันทึกแถบห้องตรวจ หรือแถบ Nurse ได้
const EX_EDIT_VIEWS_ = ['consult', 'nurse'];
function exMove(rec, pin, token) {
  return exMoveRun_(requireEdit_(token, EX_EDIT_VIEWS_), rec, pin, null);
}
// API 182: ตัวงานของ exMove · opt ใช้ภายในเท่านั้น (ncallNsTell · หน้าเว็บส่งเข้ามาไม่ได้):
//   ns = วันนัดที่ผู้ป่วยไม่มา (Start RT วันนั้นไม่นับว่าเริ่มฉาย) · unskip = id นัด CT ที่พยาบาลบันทึกไม่มา (คืนคิวพร้อมเลื่อนวัน) · hn = ต้องเป็นผู้ป่วยคนนี้
function exMoveRun_(u, rec, pin, opt) {
  opt = opt && typeof opt === 'object' ? opt : {};
  rec = rec && typeof rec === 'object' ? rec : {};
  const cut = (v, n) => String(v == null ? '' : v).trim().slice(0, n), isDay = v => /^\d{4}-\d{2}-\d{2}$/.test(v), dayOk = v => isDay(v) || v === 'on call';
  const kind = rec.kind === 'ct' || rec.kind === 'sim' ? rec.kind : '', act = rec.act === 'move' || rec.act === 'cancel' ? rec.act : '';
  if (!kind || !act) throw new Error('ไม่รู้จักคำสั่ง');
  const to = cut(rec.to, 10), sim = cut(rec.sim, 10), note = cut(rec.note, 300), apId = cut(rec.ap, 80), ctId = cut(rec.ct, 80);
  const cs = (Array.isArray(rec.cs) ? rec.cs : []).map(v => cut(v, 80)).filter((v, i, a) => v && a.indexOf(v) === i).slice(0, 20);
  if (act === 'move' && !dayOk(to)) throw new Error('เลือกวันที่ใหม่');
  if (sim && !dayOk(sim)) throw new Error('วันที่ Start RT ไม่ถูกต้อง');
  if (act === 'cancel' && !note) throw new Error('ใส่สาเหตุที่ยกเลิก');
  if (kind === 'ct' && !apId) throw new Error('ไม่มีนัด CT-Sim');
  if (kind === 'sim' && !apId && !ctId && !cs.length) throw new Error('ไม่มีนัด Start RT');
  // API 233 (QM1): ใช้โควตาของแพทย์อื่น · rec.qct (CT-Sim) / rec.qrt (Start RT) = รหัสแพทย์ที่ให้ยืม · ว่าง = ไม่ยืม · ไม่ส่ง = คงเดิม · เก็บในใบสั่งของนัด (order) เหมือนฟอร์มลงนัด
  const ql = {};
  if (act === 'move') ['qct', 'qrt'].forEach(k => { if (rec[k] == null) return; const v = cut(rec[k], 20).toUpperCase(); if (v && !/^[A-Z0-9_.-]{1,10}$/.test(v)) throw new Error('รหัสแพทย์ที่ให้ยืมโควตาไม่ถูกต้อง'); ql[k] = v; });
  const ordQ = (set, cur) => {
    if (!Object.keys(ql).length) return set;
    const raw = String(cur.order || '') || '{}';
    let o = {};
    try { o = JSON.parse(raw); } catch (e) { return set; }
    if (!o || typeof o !== 'object' || Array.isArray(o)) return set;
    Object.keys(ql).forEach(k => { if (ql[k]) o[k] = ql[k]; else delete o[k]; });
    set.order = Object.keys(o).length ? JSON.stringify(o) : '';
    return set;
  };
  return withLock_(() => {
    const ss = ss_(), cfg = readConfig_(ss), td = today_(ss), who = R8_WHO_(u), iso = new Date().toISOString(), now = Utilities.formatDate(new Date(), tz_(ss), 'yyyy-MM-dd HH:mm');
    const gone = 'ไม่พบรายการนี้ (อาจถูกลบไปแล้ว) โหลดหน้าใหม่แล้วลองอีกครั้ง';
    const ax = apId ? openRow_(ss, 'appt', null, apId) : null, cx = ctId ? openRow_(ss, 'ctsim', null, ctId) : null;
    if ((ax && !ax.row) || (cx && !cx.row)) throw new Error(gone);
    const kx = cs.map(id => { const x = openRow_(ss, 'cases', cfg, id); if (!x.row) throw new Error(gone); return x; });
    let hn = '';
    [ax, cx].concat(kx).forEach(x => { if (!x) return; const k = hnKey_(x.cur.hn); if (!k) return; if (!hn) hn = k; else if (hn !== k) throw new Error('รายการไม่ใช่ผู้ป่วยคนเดียวกัน · โหลดหน้าใหม่แล้วลองอีกครั้ง'); });
    if (opt.hn && hn && hn !== opt.hn) throw new Error('นัดที่จะเลื่อนไม่ใช่ผู้ป่วยคนนี้ · โหลดหน้าใหม่แล้วลองอีกครั้ง');
    const ctTook = cx ? String(cx.cur.took || '').trim() : '', ctOpen = !!cx && !ctTook;
    const unskip = kind === 'ct' && !!opt.unskip && opt.unskip === apId && String(ax.cur.took || '') === 'skip' && String(ax.cur.tookBy || '').indexOf(NC_SKIP_BY) >= 0;
    if (kind === 'ct' && String(ax.cur.took || '').trim() && !unskip) throw new Error('นัดนี้ลง CT-SIM แล้ว หรือยกเลิกไปแล้ว · โหลดหน้าใหม่แล้วลองอีกครั้ง');
    if (kind === 'sim') {
      if (cx && !ctOpen && !(ctTook !== 'skip' && ctTook.split(',').map(s => s.trim()).some(id => cs.indexOf(id) >= 0))) throw new Error('รายการ CT-SIM นี้แจกงานแล้ว หรือยกเลิกไปแล้ว · โหลดหน้าใหม่แล้วลองอีกครั้ง');
      kx.forEach(x => {
        const c = x.cur, s0 = String(c.sim || '').slice(0, 10);
        if (has_(c.rt)) throw new Error('เคสนี้ Complete course / Cancel RT แล้ว · โหลดหน้าใหม่แล้วลองอีกครั้ง');
        if (jsonList_(c.fxlog).some(e => e && (e.act === 'given' || e.act === 'off'))) throw new Error('ผู้ป่วยเริ่มฉายแล้ว · เลื่อน / หยุดฉายที่แถบตารางวันฉาย');
        if (isDay(s0) && s0 < td && has_(c.pc) && s0 !== opt.ns) throw new Error('ผู้ป่วยเริ่มฉายแล้ว (Start RT ' + s0 + ') · เลื่อน / หยุดฉายที่แถบตารางวันฉาย');
      });
    }
    pinChange_(u, pin, true);
    const out = { appt: [], ctsim: [], cases: [] };
    const apSet = set => { set.updated = iso; writeFields_(ax.sh, ax.row, ax.header, TABLES.appt.fields.filter(f => f[0] in set), set, ax.vals); out.appt.push(Object.assign(ax.cur, set)); };
    if (kind === 'ct') {
      if (act === 'move') { const set = { date: to }; if (sim) set.sim = sim; if (unskip) { set.took = ''; set.tookBy = ''; set.tookAt = ''; } apSet(ordQ(set, ax.cur)); }
      else apSet({ took: 'skip', tookBy: who + ' · ยกเลิกนัด (' + (rec.via === 'nurse' ? 'Nurse' : 'ห้องตรวจ') + '): ' + note, tookAt: iso });
      return out;
    }
    if (act === 'move') {
      kx.forEach(x => out.cases.push(saveRow_(x, TABLES.cases.fields, { sim: to })));
      if (cx) out.ctsim.push(saveRow_(cx, TABLES.ctsim.fields, { sim: to }));
      if (ax) apSet(ordQ({ sim: to }, ax.cur));
      return out;
    }
    // API 185: ป้าย (Nurse · ยกเลิก Course) / (ห้องตรวจ · ยกเลิก Course) = แถบ Nurse → ยกเลิก Course รู้ว่ายกเลิกจากแถบไหน และส่งกลับงานเดิมได้
    const via = ' (' + (rec.via === 'nurse' ? 'Nurse' : 'ห้องตรวจ') + ' · ยกเลิก Course)';
    kx.forEach(x => out.cases.push(saveRow_(x, TABLES.cases.fields, { rt: 'cancel', rtDate: td, rtAt: now, rtBy: who + via, rtNote: note })));
    if (ctOpen) out.ctsim.push(saveRow_(cx, TABLES.ctsim.fields, { took: 'skip', tookBy: who + ' · Cancel Treatment' + via, tookAt: now, cnAct: 'cancel', cnNote: note }));
    if (ax && ctOpen) apSet({ sim: '' });
    return out;
  });
}
/**
 * API 185 (2026-12-09.1): แถบ Nurse → ยกเลิก Course → แก้ไข · ส่งกลับงานเดิม (ต้องใส่เหตุผล) = คืนสถานะก่อนยกเลิก
 * what ct = นัด CT-Sim ที่ยกเลิก (took skip · tookBy มี ' · ยกเลิกนัด (') → กลับไปรอทำ CT (นัด CT Sim)
 * what sim = Start RT ที่ยกเลิก (เคส Cancel RT · รายการ CT-SIM ที่ Cancel Treatment) → คืนเคส / รายการ CT-SIM · นัดที่ถูกล้างวัน Start RT = ใส่ rec.sim กลับ
 * what hold = Hold RT ที่ยกเลิก course (เคส Cancel RT · rtBy มี '(Nurse · Hold RT)') → กลับเป็น Hold อยู่
 * บันทึกประวัติเป็นแถว NurseCall ชนิด cx (status back · note = เหตุผลที่ส่งกลับ · why / tBy / tAt = สาเหตุ / ผู้ยกเลิก / เวลาที่ยกเลิกเดิม)
 * id = 'cx|' + id รายการแจ้งพยาบาล (rec.nc) ถ้ามี = หน้าเว็บย้ายรายการนั้นไปประวัติ
 */
function courseBack(rec, token) {
  const u = requireEdit_(token, EDIT_VIEWS.nurse);
  rec = rec && typeof rec === 'object' ? rec : {};
  const cut = (v, n) => String(v == null ? '' : v).trim().slice(0, n);
  const what = ['ct', 'sim', 'hold'].indexOf(rec.what) >= 0 ? rec.what : '', note = cut(rec.note, 300), apId = cut(rec.ap, 80), ctId = cut(rec.ct, 80), ncId = cut(rec.nc, 120), sim = cut(rec.sim, 10);
  const cs = (Array.isArray(rec.cs) ? rec.cs : []).map(v => cut(v, 80)).filter((v, i, a) => v && a.indexOf(v) === i).slice(0, 20);
  if (!what) throw new Error('ไม่รู้จักรายการที่ยกเลิก');
  if (!note) throw new Error('ใส่เหตุผลที่ส่งกลับงานเดิม');
  if (what === 'ct' && !apId) throw new Error('ไม่มีนัด CT-Sim');
  if (what === 'hold' && !cs.length) throw new Error('ไม่มีเคส');
  if (what === 'sim' && !ctId && !cs.length) throw new Error('ไม่มีรายการ Start RT');
  if (sim && !(NC_DAY_(sim) || sim === 'on call')) throw new Error('วันที่ Start RT ไม่ถูกต้อง');
  return withLock_(() => {
    const ss = ss_(), cfg = readConfig_(ss), who = R8_WHO_(u), iso = new Date().toISOString();
    const gone = 'ไม่พบรายการนี้ (อาจถูกลบไปแล้ว) โหลดหน้าใหม่แล้วลองอีกครั้ง', busy = 'รายการนี้ไม่ได้ถูกยกเลิกอยู่แล้ว (อาจส่งกลับไปแล้ว) · โหลดหน้าใหม่แล้วลองอีกครั้ง';
    const ax = apId && (what === 'ct' || ctId) ? openRow_(ss, 'appt', null, apId) : null, cx = what === 'sim' && ctId ? openRow_(ss, 'ctsim', null, ctId) : null;
    if ((what === 'ct' && !ax.row) || (cx && !cx.row)) throw new Error(gone);
    const kx = (what === 'ct' ? [] : cs).map(id => { const x = openRow_(ss, 'cases', cfg, id); if (!x.row) throw new Error(gone); return x; });
    let hn = '';
    [what === 'ct' || (ax && ax.row) ? ax : null, cx].concat(kx).forEach(x => { if (!x || !x.row) return; const k = hnKey_(x.cur.hn); if (!k) return; if (!hn) hn = k; else if (hn !== k) throw new Error('รายการไม่ใช่ผู้ป่วยคนเดียวกัน · โหลดหน้าใหม่แล้วลองอีกครั้ง'); });
    if (what === 'ct' && !(String(ax.cur.took || '') === 'skip' && String(ax.cur.tookBy || '').indexOf(' · ยกเลิกนัด (') >= 0)) throw new Error(busy);
    kx.forEach(x => {
      if (String(x.cur.rt || '') !== 'cancel') throw new Error(busy);
      if (what === 'hold' && String(x.cur.rtBy || '').indexOf('(Nurse · Hold RT)') < 0) throw new Error('เคสนี้ไม่ได้ยกเลิก course จากแถบ Hold RT');
    });
    if (cx && !(String(cx.cur.took || '') === 'skip' && String(cx.cur.cnAct || '') === 'cancel')) throw new Error(busy);
    const cxId = 'cx|' + (ncId || Utilities.getUuid()), nx = openRow_(ss, 'ncall', null, cxId);
    if (nx.row) throw new Error('รายการนี้ส่งกลับงานเดิมไปแล้ว · โหลดหน้าใหม่แล้วลองอีกครั้ง');
    const out = { appt: [], ctsim: [], cases: [], ncall: [] };
    const apSet = set => { set.updated = iso; writeFields_(ax.sh, ax.row, ax.header, TABLES.appt.fields.filter(f => f[0] in set), set, ax.vals); out.appt.push(Object.assign(ax.cur, set)); };
    if (what === 'ct') apSet({ took: '', tookBy: '', tookAt: '' });
    kx.forEach(x => out.cases.push(saveRow_(x, TABLES.cases.fields, { rt: '', rtDate: '', rtAt: '', rtBy: '', rtNote: '' })));
    if (cx) out.ctsim.push(saveRow_(cx, TABLES.ctsim.fields, { took: '', tookBy: '', tookAt: '', cnAct: '', cnNote: '' }));
    // นัดที่ผูกกับรายการ CT-SIM นี้ถูกล้างวัน Start RT ตอนยกเลิก = ใส่วันเดิมกลับ
    if (cx && ax && ax.row && String(ax.cur.took || '') === ctId && !String(ax.cur.sim || '').trim() && sim) apSet({ sim: sim });
    const r = { id: cxId, kind: 'cx', what: what, ref: apId || ctId || cs[0] || '', hn: cut(rec.hn, 40) || hn, name: cut(rec.name, 200), doc: cut(rec.doc, 10).toUpperCase(),
      from: cut(rec.from, 10), to: '', date: today_(ss), status: 'back', tries: '', note: note, by: who, at: iso, nBy: '', nAt: '', why: cut(rec.why, 300), tBy: cut(rec.cBy, 120), tAt: cut(rec.cAt, 40) };
    writeFields_(nx.sh, nx.sh.getLastRow() + 1, nx.header, TABLES.ncall.fields, r, null);
    out.ncall.push(r);
    return out;
  });
}
function ncallAtt(rec, token) {
  const u = requireEdit_(token, EDIT_VIEWS.ncall), who = R8_WHO_(u);
  const out = ncallAttRun_(u, rec);
  if (out.ntf && out.ntf.length) { try { tgNotify_(readConfig_(ss_()) || {}, out.ntf); } catch (e) { console.log('noShow tg ' + e); } }   // Telegram หลังปล่อยล็อก
  if (out.dm) { try { out.docMsg = noShowDocMsg_(readConfig_(ss_()) || {}, who, out.rec); } catch (e) { console.log('noShow msg ' + e); out.docMsg = ''; } }   // API 135: หลังปล่อยล็อก
  delete out.dm;
  return out;
}
// API 216 (UN1 รอบ 2): ตัวงานของ ncallAtt · undoStep (att) เรียกภายใต้ล็อกเดียวกันด้วยสถานะว่าง (ล้าง = ไม่มี Telegram / ข้อความถึงแพทย์)
function ncallAttRun_(u, rec) {
  rec = rec && typeof rec === 'object' ? rec : {};
  const cut = (v, n) => String(v == null ? '' : v).trim().slice(0, n);
  // API 104: what see = นัดพบแพทย์ระหว่างฉาย (ref = รายการพบแพทย์) · fx = พบแพทย์ระหว่างฉายจากสถานะ fraction (ref = เคส)
  // status see = มาแล้วพบแพทย์ก่อน (เฉพาะ Start RT วันแรก): เพิ่มรายการพบแพทย์ของวันนั้น (ห้องตรวจ → ระหว่างฉาย) · เปลี่ยนเป็นอย่างอื่น = เอารายการนั้นออก (ถ้ายังไม่ได้พบ)
  const what = cut(rec.what, 8), ref = cut(rec.ref, 80), date = cut(rec.date, 10);
  // API 119: what off = Off RT วันนี้ · adv = ไม่พบแพทย์ + แนะนำผู้ป่วยแล้ว · see = พบแพทย์ · seeadv = แพทย์พบแล้ว ยืนยัน + แนะนำผู้ป่วยแล้ว
  const status = what === 'off' ? (['adv', 'see', 'seeadv'].indexOf(rec.status) >= 0 ? rec.status : '')
    : what === 'cmt' ? (rec.status === 'rc' || rec.status === 'cr' ? rec.status : '')   // API 128: นัดเคมีบำบัด RT→CMT / CMT→RT
    : rec.status === 'came' || rec.status === 'noshow' || (rec.status === 'see' && (what === 'sim' || what === 'ct')) ? rec.status : '';   // API 135: CT-Sim พบแพทย์
  if (['ct', 'sim', 'see', 'fx', 'off', 'cmt'].indexOf(what) < 0) throw new Error('ไม่รู้จักนัด');
  if (!ref || !NC_DAY_(date)) throw new Error('ไม่มีข้อมูลนัด');
  const who = R8_WHO_(u), now = new Date().toISOString();
  return withLock_(() => {
    const ss = ss_(), id = 'att|' + what + '|' + ref + '|' + date, x = openRow_(ss, 'ncall', null, id);
    const prev = x.cur ? String(x.cur.status || '') : '';
    const vid = what === 'sim' ? 'simsee|' + ref + '|' + date : what === 'off' ? 'offsee|' + ref + '|' + date : what === 'ct' ? 'ctsee|' + ref + '|' + date : '', v = vid ? openRow_(ss, 'visit', null, vid) : null;
    if (status === 'seeadv' && !(v && v.row && String(v.cur.seen || ''))) throw new Error('แพทย์ยังไม่ได้กด พบแพทย์แล้ว (ห้องตรวจ → ระหว่างฉาย)');
    const keep = status === 'noshow' && prev === 'noshow' && x.cur, kv = k => (keep ? String(x.cur[k] || '') : '');   // API 181: ยังเป็นไม่มา (เช่น แก้หมายเหตุ) = คงผลการแจ้งผู้ป่วย · เปลี่ยนสถานะ = ล้าง
    const r = { id: id, kind: 'att', what: what, ref: ref, hn: cut(rec.hn, 40), name: cut(rec.name, 200), doc: cut(rec.doc, 10).toUpperCase(), from: '', to: kv('to'), date: date,
      status: status, tries: kv('tries'), note: cut(rec.note, 300), by: x.cur ? x.cur.by : who, at: x.cur ? x.cur.at : now, nBy: keep ? String(x.cur.nBy || who) : status ? who : '', nAt: keep ? String(x.cur.nAt || now) : status ? now : '',
      why: kv('why'), tBy: kv('tBy'), tAt: kv('tAt') };
    if (what === 'see' && rec.ev) r.ev = 1;   // API 208: นัดพบแพทย์ประเมินอาการ (ref = การแจก) · ไม่เขียนลงชีต
    if (v && !v.row && (status === 'see' || status === 'seeadv')) {   // 204: ตรวจก่อนเขียน (เดิมตรวจหลังบันทึกสถานะแล้ว = ขึ้น error แต่สถานะ ส่งพบแพทย์ ค้างอยู่โดยไม่มีรายการพบแพทย์)
      if (!r.hn || !r.name) throw new Error('ไม่มี HN / ชื่อของผู้ป่วย');
      if (dqDocs_(readConfig_(ss) || {}).indexOf(r.doc) < 0) throw new Error('ผู้ป่วยนี้ยังไม่ได้ระบุแพทย์ (ส่งพบแพทย์ไม่ได้) · ใส่แพทย์ในเคส / นัดก่อน');
    }
    writeFields_(x.sh, x.row || x.sh.getLastRow() + 1, x.header, TABLES.ncall.fields, r, x.row ? x.vals : null);
    let appt = null;
    if (what === 'ct') {   // คิว CT: ไม่มา = ไม่มาทำ CT · มาแล้ว / ล้าง = คืนคิว (เฉพาะที่พยาบาลตั้งไว้)
      const a = openRow_(ss, 'appt', null, ref);
      if (a.row) {
        const took = String(a.cur.took || ''), mine = took === 'skip' && String(a.cur.tookBy || '').indexOf(NC_SKIP_BY) >= 0;
        let set = null;
        if (status === 'noshow' && !took) set = { took: 'skip', tookBy: who + NC_SKIP_BY, tookAt: now, updated: now };
        else if (status !== 'noshow' && mine) set = { took: '', tookBy: '', tookAt: '', updated: now };
        if (set) { writeFields_(a.sh, a.row, a.header, TABLES.appt.fields.filter(f => f[0] in set), set, a.vals); markDirty_('appt'); appt = Object.assign(a.cur, set); }
      }
    }
    let visit = null, visitDel = '';
    if (v) {   // API 104: มาแล้วพบแพทย์ก่อน · API 119: Off RT พบแพทย์ ↔ รายการพบแพทย์ของวันนั้น (id ตายตัวต่อการนัด)
      const keep = status === 'see' || status === 'seeadv';
      if (keep && !v.row) {
        if (!r.hn || !r.name) throw new Error('ไม่มี HN / ชื่อของผู้ป่วย');
        if (dqDocs_(readConfig_(ss) || {}).indexOf(r.doc) < 0) throw new Error('ผู้ป่วยนี้ยังไม่ได้ระบุแพทย์ (ส่งพบแพทย์ไม่ได้) · ใส่แพทย์ในเคส / นัดก่อน');
        visit = { id: vid, date: date, hn: r.hn, name: r.name, doc: r.doc, note: what === 'off' ? NC_OFF_SEE : what === 'ct' ? NC_CT_SEE : NC_SIM_SEE, by: who, at: now, seen: '', seenBy: '' };
        writeFields_(v.sh, v.sh.getLastRow() + 1, v.header, TABLES.visit.fields, visit, null);
      } else if (keep) visit = v.cur;
      else if (v.row && !String(v.cur.seen || '')) { delRow_(v.sh, v.row, v.header, v.vals); visitDel = vid; }
    }
    let ntf = [];
    try { ntf = noShowNtf_(ss, readConfig_(ss) || {}, u, r, prev); } catch (e) { console.log('noShowNtf ' + e); }   // API 127
    return { rec: r, appt: appt, visit: visit, visitDel: visitDel, ntf: ntf, dm: r.status === 'noshow' && prev !== 'noshow' && NS_TEXT_[r.what] ? 1 : 0 };
  });
}
// API 135: ไม่มาตามนัด = ข้อความส่วนตัวถึงแพทย์เจ้าของไข้ (บัญชีที่เชื่อมไว้ในตั้งค่า → ทีม → แพทย์) · ไม่ใส่ชื่อผู้ป่วยและหมายเหตุ (มีสำเนาอีเมล)
// คืนบัญชีที่ส่ง · '' = ไม่ได้ส่ง (ปิดไว้ / แพทย์ยังไม่ได้เชื่อมบัญชี)
function noShowDocMsg_(cfg, who, r) {
  const ns = cfg.noShow && typeof cfg.noShow === 'object' ? cfg.noShow : {};
  if (ns.msgDoc === false || !NS_TEXT_[r.what] || !r.doc) return '';
  const d = (Array.isArray(cfg.doctors) ? cfg.doctors : []).filter(x => x && String(x.code || '').trim().toUpperCase() === String(r.doc).toUpperCase())[0];
  const acc = d ? String(d.user || '').trim().toLowerCase() : '';
  if (!acc || !/^[a-z0-9._@+-]+$/.test(acc)) return '';
  const day = String(r.date || ''), text = 'HN ' + r.hn + ' ' + (r.ev ? 'ไม่มาพบแพทย์ประเมินอาการวันนี้' : NS_TEXT_[r.what]) + ' (' + day.slice(8, 10) + '/' + day.slice(5, 7) + ') · พยาบาลบันทึกไม่มาตามนัด · ' + who;
  inboxPost_(cfg, { acc: '', name: 'Nurse · ' + who }, [{ acc: acc, name: String(d.name || d.code || acc) }], 'msg', 'ผู้ป่วยไม่มาตามนัด', text, 'ns|' + r.id, (cfg.msg || {}).mail !== false, []);
  return acc;
}
// API 127: ไม่มา แจ้งแพทย์แล้ว = ประกาศผู้ป่วย (ประเภท patient · ด่วน · หมดอายุสิ้นวัน) ถึงอาชีพที่ตั้งไว้ · id ตายตัวต่อการนัด (กดซ้ำไม่ซ้ำ)
// ยกเลิกไม่มา / เปลี่ยนเป็นมาแล้ว = ยกเลิกประกาศ · ข้อความไม่ใส่หมายเหตุของพยาบาล (ส่งเข้า Telegram ด้วย)
const NS_TEXT_ = { ct: 'ไม่มา CT วันนี้', sim: 'ไม่มา RT วันนี้', see: 'ไม่มาพบแพทย์ระหว่างฉายวันนี้' };
/* ---------- API 132 (24 พ.ย.): ลิงก์ประกาศของปุ่ม (ตั้งค่า → ลิงก์ประกาศ) ----------
 * views = แถบที่ต้องบันทึกได้ (ผู้กดปุ่มนั้น) · srv = Code.gs ส่งเอง (ปุ่มเดิม) · ข้อความเริ่มต้นตรงกับ NTF_LINKS ในหน้าเว็บ */
const NTF_LINK_ = {
  'ns.ct': { srv: 1, text: 'ไม่มา CT วันนี้ ({วันที่})' }, 'ns.sim': { srv: 1, text: 'ไม่มา RT วันนี้ ({วันที่})' }, 'ns.see': { srv: 1, text: 'ไม่มาพบแพทย์ระหว่างฉายวันนี้ ({วันที่})' },
  'bq.ct': { srv: 1, text: 'HDR {รอบ} ส่งภาพแล้ว' },
  'dt.ct': { srv: 1, text: 'เปลี่ยนวัน CT-Sim {วันเดิม} → {วันที่}' }, 'dt.sim': { srv: 1, text: 'เปลี่ยนวัน Start RT {วันเดิม} → {วันที่}' },   // API 155: เปลี่ยนวันในแถวเดิม (chgFlush_)
  'rm.mv': { srv: 1, text: 'ย้ายห้องฉาย {ห้องเดิม} → {ห้อง} ({วันที่})' },   // API 209: ย้ายห้องฉาย (chgFlush_ · {วันที่} = ตั้งแต่ / เฉพาะวันที่ย้าย · Start RT · บริเวณที่)
  'ct.new': { views: EDIT_VIEWS.ctsim, text: 'ทำ CT-SIM แล้ว ({วันที่})' }, 'cn.done': { views: ['contour'], text: 'Contour เสร็จแล้ว รอวางแผน' },
  'cn.rect': { views: ['contour'], text: 'Re-CT จาก Contouring ({วันที่})' }, 'cn.cancel': { views: ['contour'], text: 'Cancel Treatment ({วันที่})' },   // API 141: ปุ่ม Contouring ตั้งแยกกัน
  'pc.done': { views: EDIT_VIEWS.cases, text: 'Plan complete แล้ว' }, 'ap.new': { views: EDIT_VIEWS.appt, text: 'CT Order ใหม่ · นัด CT {วันที่}' },
  'nu.ap': { views: EDIT_VIEWS.nurse, text: 'Nurse ยืนยัน CT Order แล้ว · นัด CT {วันที่}' }, 'nu.dq': { views: EDIT_VIEWS.nurse, text: 'Nurse ยืนยัน Standing order แล้ว' },
  'rtd.hold': { views: EDIT_VIEWS.rtd.concat(EDIT_VIEWS.nurse, EDIT_VIEWS.course), text: 'แพทย์สั่ง Hold RT ({วันที่})' },   // API 217: Hold ทุกจุด (ห้องตรวจ · Nurse · ห้องฉาย) 'dq.new': { views: EDIT_VIEWS.dq, text: 'เคสใหม่ · แพทย์ {แพทย์}' },
  'cc.done': { views: EDIT_VIEWS.course, text: 'Complete course ({วันที่})' }, 'bq.new': { views: EDIT_VIEWS.bq, text: 'นัดใส่แร่ใหม่ {วันที่}' },
  'ev.ok': { views: ['evaluate'], text: 'แพทย์ Approved แผนแล้ว' }, 'ev.edit': { views: ['evaluate'], text: 'แพทย์ให้แก้แผน' },   // API 136: แถบ Evaluation
  'fx.st': { views: EDIT_VIEWS.course, text: 'บันทึกสถานะ fraction ({วันที่})' },   // API 148: หน้าต่างสถานะ fraction (เงื่อนไข type / see)
  // API 153: ปุ่มขั้นตอนของงาน Planning แต่ละปุ่ม · ปุ่มของนัดคิวใส่แร่
  'st.fin': { views: EDIT_VIEWS.cases, text: 'Finish แล้ว' }, 'st.eval': { views: EDIT_VIEWS.cases, text: 'Evaluate แล้ว' }, 'st.mu': { views: EDIT_VIEWS.cases, text: 'Dose check แล้ว' },
  'st.d0': { views: EDIT_VIEWS.cases, text: 'F0 แล้ว' }, 'st.d4': { views: EDIT_VIEWS.cases, text: 'Delta4 แล้ว' }, 'st.mc': { views: EDIT_VIEWS.cases, text: 'SRS MapCheck แล้ว' },
  'bq.rtt': { views: EDIT_VIEWS.bq, text: 'HDR ลง RTT แล้ว' }, 'bq.us': { views: EDIT_VIEWS.bq, text: 'HDR ทำ Ultrasound แล้ว' }, 'bq.mp': { views: EDIT_VIEWS.bq, text: 'HDR ลงชื่อ MP แล้ว' }, 'bq.rc': { views: EDIT_VIEWS.bq, text: 'HDR ลงชื่อ RC แล้ว' },
  'cn.hdr': { views: ['contour'], text: 'Contour HDR {รอบ} เสร็จแล้ว รอวางแผน' }, 'ev.bq': { views: ['evaluate'], text: 'แพทย์ Approved แผน HDR แล้ว' }   // API 148
};
// API 133: ประกาศตามเงื่อนไขในฟอร์ม · ช่องที่ตั้งเงื่อนไขได้ของปุ่มบันทึกฟอร์ม (ตรงกับ NTF_COND ในหน้าเว็บ · หน้าเว็บเทียบค่ากับรายการที่บันทึกแล้วเรียก ntfLink)
const NTF_COND_ = { 'ap.new': ['prio', 'cm', 'special', 'room'], 'ct.new': ['prio', 'type', 'ctcm', 'special', 'aim', 'pstat', 'hdr', 'ct'], 'dq.new': ['how', 'desk'], 'bq.new': ['tech'], 'fx.st': ['type', 'see'] };
// API 138: จุดบันทึกทั่วไป (ตั้งจากโหมดตั้งลิงก์ประกาศบนหน้าเว็บ) · sv.ชื่อคำสั่ง · สิทธิ์ = บันทึกได้อย่างน้อยหนึ่งแถบ (ไม่ระบุแถบ)
const SV_KEY_ = /^sv\.[a-zA-Z]{2,60}$/;
// API 141: เงื่อนไขที่มีค่าเริ่มต้น (ไม่ได้ตั้งในลิงก์ประกาศ = ใช้ค่านี้ · อาชีพ = ของปุ่มที่เปิดอยู่ + roles · แอดมินลบ = { cut, on: false }) · ตรงกับ NTF_DEF ในหน้าเว็บ
const NTF_DEF_ = { 'ct.new|prio=Emergency': { roles: ['RTT', 'MP'], text: 'Emergency {HN} {แพทย์} {วันที่ start RT} {ห้องฉาย}' } };
// API 165: ปุ่มที่ยังไม่ได้ตั้งลิงก์ประกาศ = ข้อความส่วนตัวถึงบุคคลของผู้ป่วย (ไม่ขึ้นแถบประกาศ · ตรงกับ NTF_PPL_DEF ในหน้าเว็บ · แอดมินแก้ / ปิดได้ที่ลิงก์ประกาศ)
const NTF_PPL_DEF_ = { 'st.fin': ['doc', 'mp'], 'ev.ok': ['doc', 'mp'] };
const ntfDef_ = k => NTF_LINK_[k] || (SV_KEY_.test(String(k || '')) ? { views: undefined, text: 'บันทึก ' + String(k).slice(3) } : null);
function lkCond_(k) {
  const m = /^([a-z]+\.[a-zA-Z]+)\|([a-zA-Z]{1,30})=([^|"\\<>]{1,60})$/.exec(String(k || ''));
  if (m && SV_KEY_.test(m[1])) return { base: m[1], f: m[2], v: m[3] };   // API 138: ช่องใดก็ได้ของรายการที่บันทึก (หน้าเว็บตรวจเงื่อนไข)
  return m && NTF_LINK_[m[1]] && !NTF_LINK_[m[1]].srv && (NTF_COND_[m[1]] || []).indexOf(m[2]) >= 0 ? { base: m[1], f: m[2], v: m[3] } : null;
}
const lkRoles_ = v => (Array.isArray(v) ? v : []).map(r => String(r || '').trim()).filter((r, i, a) => /^[\w -]{1,20}$/.test(r) && a.indexOf(r) === i).slice(0, 20);
// API 143: ส่งข้อความส่วนตัวถึงบุคคลของผู้ป่วย (ตรงกับ NTF_PPL ในหน้าเว็บ)
const NTF_PPL_ = { doc: 'แพทย์เจ้าของไข้', mp: 'นักฟิสิกส์ผู้วางแผน' };
const lkPeople_ = v => (Array.isArray(v) ? v : []).map(x => String(x || '')).filter((x, i, a) => Object.prototype.hasOwnProperty.call(NTF_PPL_, x) && a.indexOf(x) === i);
// ลิงก์ของปุ่ม { on, roles, text } · ไม่ได้ตั้งในลิงก์ประกาศ: ปุ่มเดิม = ค่าเดิม (noShow / bq.ntf) · ปุ่มอื่น = null (ไม่ลิงก์)
// API 161: ลิงก์ประกาศทุกปุ่ม · อาชีพที่มี RTT = + RA
function ntfLinkCfg_(cfg, k) {
  const L = ntfLinkCfg0_(cfg, k);
  if (L && Array.isArray(L.roles)) L.roles = ntfRa_(cfg, L.roles);
  return L;
}
function ntfLinkCfg0_(cfg, k) {
  const c = NTF_LINK_[k] ? null : lkCond_(k), def = ntfDef_(c ? c.base : k);   // API 133: คีย์เงื่อนไข = ข้อความเริ่มต้นของปุ่ม · API 138: จุดบันทึก sv.
  if (!def) return null;
  const m = cfg && cfg.ntfLink && typeof cfg.ntfLink === 'object' && !Array.isArray(cfg.ntfLink) ? cfg.ntfLink : {}, x = m[k];
  if (x && typeof x === 'object') return { on: x.on !== false, roles: lkRoles_(x.roles), text: String(x.text || '').replace(/\s+/g, ' ').trim().slice(0, 200) || def.text, people: def.srv ? [] : lkPeople_(x.people) };
  if (c && NTF_DEF_[k]) { const B = ntfLinkCfg_(cfg, c.base), D = NTF_DEF_[k]; return { on: true, roles: lkRoles_((B && B.on ? B.roles : []).concat(D.roles)), text: D.text, people: [] }; }   // API 141
  if (c) return null;   // เงื่อนไขที่ไม่ได้ตั้ง = ไม่ลิงก์
  if (NTF_PPL_DEF_[k]) return { on: true, roles: [], text: def.text, people: NTF_PPL_DEF_[k].slice() };   // API 165
  if (/^ns\./.test(k)) { const ns = cfg && cfg.noShow && typeof cfg.noShow === 'object' ? cfg.noShow : {}; return { on: ns[k.slice(3)] !== false, roles: lkRoles_(Array.isArray(ns.roles) ? ns.roles : ['RTT']), text: def.text, people: [] }; }
  if (k === 'bq.ct') { const bq = cfg && cfg.bq && typeof cfg.bq === 'object' ? cfg.bq : {}; return { on: true, roles: lkRoles_(Array.isArray(bq.ntf) ? bq.ntf : ['RO', 'MP']), text: def.text, people: [] }; }
  if (/^dt\./.test(k)) return { on: true, roles: DT_ROLES_.slice(), text: def.text, people: [] };   // API 155: ยังไม่ตั้ง = RO, MP, RTT, Nurse
  if (k === 'rm.mv') return { on: true, roles: RM_ROLES_.slice(), text: def.text, people: [] };   // API 209: ยังไม่ตั้ง = RTT, MP, RO
  return null;
}
// API 142: ห้องฉายของผู้ป่วย (ประกาศอัตโนมัติ) · เคสที่ยังอยู่ในคอร์ส = ไม่ Complete course ก่อนวันนี้ / ไม่ Cancel RT / ไม่ Off RT · งานแก้แผนแทนงานเดิม
// · ย้ายห้องตลอดไปแล้ว = ห้องใหม่ · ไม่นับเคสที่เริ่ม (หรือแจกงาน) เกิน 180 วันโดยไม่มีสถานะจบ · หลาย part คนละห้อง = ทุกห้อง · อ่านไม่ได้ = ไม่ใส่ห้อง
function ntfTxRoom_(ss, cfg, hn) { return ntfRoomsOf_(ntfCases_(ss, cfg, hn)); }
// API 143: เคสที่ยังอยู่ในคอร์สของผู้ป่วย (เงื่อนไขเดียวกับห้องฉาย ไม่บังคับมีห้อง) · อ่านไม่ได้ = []
function ntfCases_(ss, cfg, hn) {
  try {
    if (!hnKey_(hn)) return [];
    const td = today_(ss), old = Utilities.formatDate(new Date(Date.parse(td + 'T12:00:00Z') - 180 * 864e5), 'UTC', 'yyyy-MM-dd');
    const simple = (cfg && Array.isArray(cfg.cats) ? cfg.cats : []).filter(k => k && k.kind === 'simple').map(k => String(k.id));
    const rows = rowsOfHn_(ss, 'cases', hn), day = v => String(v == null ? '' : v).slice(0, 10);
    const rp = c => { try { const m = JSON.parse(String(c.replan || '')); return m && typeof m === 'object' ? m : null; } catch (e) { return null; } };
    const revised = rows.map(rp).filter(m => m && m.kind === 'revise' && m.of).map(m => String(m.of));
    return rows.filter(c => {
      const m = rp(c), rt = String(c.rt || ''), rd = day(c.rtDate), ref = day(c.sim || c.in || c.created);
      if (simple.indexOf(String(c.cat)) >= 0 || (String(c.replan || '') && !(m && m.kind === 'revise')) || revised.indexOf(String(c.id)) >= 0) return false;
      if ((rt === 'complete' && (!rd || rd < td)) || (rt === 'cancel' && (!rd || rd <= td))) return false;
      if (/^\d{4}-\d{2}-\d{2}$/.test(ref) && ref < old) return false;
      return !jsonList_(c.fxlog).some(e => e && e.act === 'off' && !e.lane && day(e.date) <= td);
    });
  } catch (e) { console.log('ntfCases ' + e); return []; }
}
// ห้องฉายของเคส (ย้ายห้องตลอดไปแล้ว = ห้องใหม่ · ไม่มีห้อง = ไม่นับ)
function ntfRoomsOf_(cs) {
  const out = [], day = v => String(v == null ? '' : v).slice(0, 10);
  try {
    const td = cs.length ? today_(ss_()) : '';
    cs.forEach(c => {
      if (!String(c.room || '').trim()) return;
      const mv = jsonList_(c.rmove).filter(x => x && x.scope === 'on' && day(x.date) <= td && String(x.room || '').trim()).sort((a, b) => day(a.date).localeCompare(day(b.date))).pop();
      const room = String(mv ? mv.room : c.room).replace(/\s+/g, ' ').trim().slice(0, 30);
      if (room && out.indexOf(room) < 0) out.push(room);
    });
  } catch (e) { console.log('ntfRooms ' + e); }
  return out;
}
// API 143: บุคคลที่ได้รับข้อความ [{ type, acc, name }] · เคส = รายการที่กด (ref มี id ของเคส) ไม่งั้นทุกเคสในคอร์สของ HN
// แพทย์ = ctx.doc หรือแพทย์ของเคส → บัญชีใน ตั้งค่า → ทีม (แพทย์) · MP = ctx.mp หรือ MP ของเคส → บัญชีของนักฟิสิกส์ · ไม่มีบัญชี / ตัวผู้กด = ไม่ส่ง
function ntfPeople_(cfg, people, ctx, cs, me) {
  const out = [], seen = {}, up = v => String(v == null ? '' : v).trim().toUpperCase();
  try {
    if (!people || !people.length) return out;
    const ids = String(ctx.ref || '').split('|'), one = cs.filter(c => String(c.id || '') && ids.indexOf(String(c.id)) >= 0), use = one.length ? one : cs;
    const add = (type, list, code) => {
      const p = (Array.isArray(list) ? list : []).filter(x => x && up(x.code) && up(x.code) === up(code))[0], acc = p ? String(p.user || '').trim().toLowerCase() : '';
      if (!acc || !/^[a-z0-9._@+-]+$/.test(acc) || acc === me || seen[acc]) return;
      seen[acc] = 1;
      out.push({ type: type, acc: acc, name: String(p.name || p.code || acc) });
    };
    if (people.indexOf('doc') >= 0) (ctx.doc ? [ctx.doc] : use.map(c => c.doc)).filter(Boolean).forEach(code => add('doc', cfg.doctors, code));
    if (people.indexOf('mp') >= 0) (ctx.mp ? [ctx.mp] : use.map(c => c.mp)).filter(Boolean).forEach(code => add('mp', cfg.staff, code));
  } catch (e) { console.log('ntfPeople ' + e); }
  return out;
}
// ส่งข้อความ (กล่องข้อความ + Telegram ส่วนตัว · ไม่ส่งอีเมล) · ข้อความ = HN + ข้อความประกาศ (ไม่มีชื่อผู้ป่วย) · คืนจำนวนผู้รับ
function ntfDm_(cfg, by, to, hn, text, ref) {
  if (!to.length) return 0;
  const body = (hn ? 'HN ' + hn + ' · ' : '') + text;
  Object.keys(NTF_PPL_).forEach(t => { const xs = to.filter(r => r.type === t).map(r => ({ acc: r.acc, name: r.name })); if (xs.length) inboxPost_(cfg, { acc: '', name: by }, xs, 'msg', 'ประกาศถึง' + NTF_PPL_[t], body, ref, false, []); });
  return to.length;
}
// ต่อท้าย " · ห้อง X" (ห้องที่มีในข้อความแล้วไม่ต่อซ้ำ)
const ntfRoomText_ = (text, rooms) => { const t = String(text || ''), rs = (rooms || []).filter(r => t.indexOf(r) < 0); return rs.length ? (t + ' · ห้อง ' + rs.join(', ')).slice(0, 300) : t; };
// ข้อความ: แทนที่ {วันที่} {แพทย์} {ห้อง} {รอบ} (ไม่มีค่า = ว่าง) · ไม่มีช่องชื่อผู้ป่วย (HN / ชื่อแนบแยกแบบประกาศผู้ป่วย)
// 2026-11-26.4: {วันที่ start RT} = "(Start RT วว/ดด)" (ข้อความเขียน Start RT ไว้เองแล้ว = วันที่อย่างเดียว · ไม่มีวัน = ว่าง)
const ntfSimTxt_ = (tpl, sd) => { if (!sd) return ''; const d = sd.slice(8, 10) + '/' + sd.slice(5, 7); return /start\s*rt/i.test(String(tpl || '').replace(/\{วันที่ start RT\}/g, '')) ? d : '(Start RT ' + d + ')'; };
const ntfText_ = (tpl, v) => String(tpl || '').replace(/\{(HN|วันที่ start RT|วันที่|วันเดิม|แพทย์|ห้องฉาย|ห้องเดิม|ห้อง|รอบ)\}/g, (m, p) => String((v && v[p]) || '')).replace(/\(\s*\)/g, '').replace(/\s+/g, ' ').replace(/\s+\)/g, ')').trim().slice(0, 200);
/** หน้าเว็บเรียกหลังบันทึกสำเร็จ (ปุ่มที่ลิงก์ไว้) · ctx = { ref, hn, name, date, doc, room, round, off }
 * id ประกาศ = lk|คีย์|ref (กดซ้ำไม่ประกาศซ้ำ · off = ยกเลิกประกาศของรายการนั้น เช่น ยกเลิกยืนยัน) · ต้องบันทึกในแถบของปุ่มนั้นได้ */
function ntfLink(key, ctx, token) {
  key = String(key || '');
  const cd = NTF_LINK_[key] ? null : lkCond_(key), def = ntfDef_(cd ? cd.base : key);   // API 133: คีย์เงื่อนไข (ปุ่ม|ช่อง=ค่า) · สิทธิ์ = แถบของปุ่ม · API 138: sv. = แถบใดก็ได้ที่บันทึกได้
  if (!def || def.srv) throw new Error('ไม่รู้จักลิงก์ประกาศนี้');
  const u = (cd ? cd.base : key) === 'nu.dq' ? soEdit_(token) : requireEdit_(token, def.views);   // API 232: Refer ยืนยัน Standing order = ประกาศได้
  ctx = ctx && typeof ctx === 'object' ? ctx : {};
  const cut = (v, n) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n);
  const ref = cut(ctx.ref, 80);
  if (!ref) throw new Error('ไม่มีรายการของประกาศ');
  const id = 'lk|' + key + '|' + ref, by = String(u.name || u.username || u.me || ''), now = new Date().toISOString();
  const cs = !ctx.off && cut(ctx.hn, 40) ? ntfCases_(ss_(), readConfig_(ss_()) || {}, cut(ctx.hn, 40)) : [], rooms = ntfRoomsOf_(cs);   // API 142: ห้องฉายของผู้ป่วย · API 143: เคสสำหรับบุคคล (อ่านก่อนเข้าล็อก)
  const out = withLock_(() => {
    const ss = ss_(), cfg = readConfig_(ss) || {}, x = openRow_(ss, 'notify', null, id), live = !!x.row && !String(x.cur.cancelAt || '');
    if (ctx.off) {
      if (live) writeFields_(x.sh, x.row, x.header, TABLES.notify.fields.filter(f => f[0] === 'cancelBy' || f[0] === 'cancelAt'), { cancelBy: by, cancelAt: now }, x.vals);
      return { rows: [], cfg: cfg };
    }
    const L = ntfLinkCfg_(cfg, key);
    if (!L || !L.on || (!L.roles.length && !L.people.length) || live) return { rows: [], cfg: cfg };   // ไม่ได้ลิงก์ · ประกาศแล้ว (กดซ้ำ) · API 143: บุคคลอย่างเดียวก็ได้
    const d = /^\d{4}-\d{2}-\d{2}$/.test(String(ctx.date || '')) ? String(ctx.date) : '', hn = cut(ctx.hn, 40);
    const sd = /^\d{4}-\d{2}-\d{2}$/.test(String(ctx.sim || '')) ? String(ctx.sim) : '';   // API 141: วันที่ start RT
    const rec = { id: id, text: ntfRoomText_(ntfText_(L.text, { 'HN': hn, 'วันที่': d ? d.slice(8, 10) + '/' + d.slice(5, 7) : '', 'วันที่ start RT': ntfSimTxt_(L.text, sd), 'แพทย์': cut(ctx.doc, 10).toUpperCase(), 'ห้อง': cut(ctx.room, 30), 'ห้องฉาย': cut(ctx.txroom, 30), 'รอบ': cut(ctx.round, 20) }) || def.text, rooms),
      roles: L.roles.join(', '), level: 'urgent', until: today_(ss), by: by, byUser: String(u.username || u.me || ''), at: now, acks: '{}', cancelBy: '', cancelAt: '',
      kind: hn ? 'patient' : 'general', hn: hn, pname: hn ? cut(ctx.name, 200) : '', doc: hn ? ntfDoc_(ctx.doc) || ntfDoc_((cs[cs.length - 1] || {}).doc) : '' };
    if (!L.roles.length) return { rows: [], cfg: cfg, L: L, rec: rec };   // API 143: ไม่เลือกอาชีพ = ไม่ขึ้นแถบประกาศ (ส่งข้อความอย่างเดียว)
    writeFields_(x.sh, x.row || x.sh.getLastRow() + 1, x.header, TABLES.notify.fields, rec, x.row ? x.vals : null);
    return { rows: [rec], cfg: cfg, L: L, rec: rec };
  });
  if (out.rows.length) { try { tgNotify_(out.cfg, out.rows); } catch (e) { console.log('ntfLink tg ' + e); } }   // Telegram หลังปล่อยล็อก
  let dm = 0;
  try {   // API 143: ข้อความส่วนตัวถึงบุคคล (หลังปล่อยล็อก) · ไม่มีประกาศ (บุคคลอย่างเดียว) = กันส่งซ้ำ 6 ชม.
    const c = CacheService.getScriptCache(), dk = pk_('ntfdm_' + id).slice(0, 240);
    if (ctx.off) c.remove(dk);
    else if (out.L && out.L.people.length && (out.rows.length || !c.get(dk))) {
      c.put(dk, '1', 21600);
      const skip = String(ctx.skip || '').split(',');   // API 165: เช่น Approved พร้อมหมายเหตุ = MP ได้ข้อความพร้อมหมายเหตุจาก evalAct แล้ว
      dm = ntfDm_(out.cfg, by, ntfPeople_(out.cfg, out.L.people.filter(t => skip.indexOf(t) < 0), { ref: ref, doc: cut(ctx.doc, 10), mp: cut(ctx.mp, 10) }, cs, String(u.username || '').trim().toLowerCase()), out.rec.hn, out.rec.text, id);
    }
  } catch (e) { console.log('ntfLink dm ' + e); }
  return { rows: out.rows, dm: dm };
}
function noShowNtf_(ss, cfg, u, r, prev) {
  if (!NS_TEXT_[r.what] || r.ev) return [];   // API 208: นัดพบแพทย์ประเมินอาการ = ไม่ประกาศ
  const ns = cfg.noShow && typeof cfg.noShow === 'object' ? cfg.noShow : {}, id = 'ns|' + r.id, x = openRow_(ss, 'notify', null, id);
  const by = String(u.name || u.username || u.me || ''), now = new Date().toISOString();
  if (r.status !== 'noshow') {
    if (x.row && !String(x.cur.cancelAt || '')) writeFields_(x.sh, x.row, x.header, TABLES.notify.fields.filter(f => f[0] === 'cancelBy' || f[0] === 'cancelAt'), { cancelBy: by, cancelAt: now }, x.vals);
    return [];
  }
  if (prev === 'noshow' && x.row) return [];
  const L = ntfLinkCfg_(cfg, 'ns.' + r.what);   // API 132: ลิงก์ประกาศ (ไม่มีลิงก์ = ค่าเดิมใน noShow)
  if (!L || !L.on || !L.roles.length) return [];
  const roles = L.roles;
  const d = String(r.date || ''), rec = { id: id, text: ntfRoomText_(ntfText_(L.text, { 'วันที่': d.slice(8, 10) + '/' + d.slice(5, 7) }), ntfTxRoom_(ss, cfg, r.hn)), roles: roles.join(', '), level: 'urgent', until: today_(ss), by: by,
    byUser: String(u.username || u.me || ''), at: now, acks: '{}', cancelBy: '', cancelAt: '', kind: 'patient', hn: String(r.hn || ''), pname: String(r.name || ''), doc: ntfDoc_(r.doc) };
  writeFields_(x.sh, x.row || x.sh.getLastRow() + 1, x.header, TABLES.notify.fields, rec, x.row ? x.vals : null);
  return [rec];
}
/* ---------- API 91 (18 พ.ย.): RO Jobs → P4P แพทย์ · ตำแหน่งหัวหน้า/ลูกน้องของทุกทีม ---------- */
// ผู้ใช้ ↔ รายชื่อในตั้งค่า (doctors · crew): บัญชี LPCH → อีเมล → ชื่อ-สกุลตรงกันคนเดียวที่ยังไม่เชื่อมบัญชี (เหมือน linkOf ในหน้าเว็บ)
function linkOf_(cfg, list, u) {
  const xs = (cfg && Array.isArray(cfg[list]) ? cfg[list] : []).filter(x => x && typeof x === 'object'), low = v => String(v == null ? '' : v).trim().toLowerCase();
  const user = low(u.username), mail = low(u.me);
  const hit = (user && xs.filter(x => low(x.user) === user)[0]) || (mail && xs.filter(x => low(x.email) === mail)[0]);
  if (hit) return hit;
  const by = u.via === 'lpch' && lpName_(u).trim() ? xs.filter(x => !x.user && String(x.name || '').trim() && nameKey_(x.name) === nameKey_(lpName_(u))) : [];
  return by.length === 1 && nameBound_(by[0].name, u) ? by[0] : null;   // 205 (ข้อ 5)
}
// 205 (ข้อ 5): จับคู่บัญชีกับแถวที่ยังไม่ได้เลือกบัญชีด้วยชื่อ-สกุล = ผูกชื่อนั้นกับบัญชีแรกที่ใช้ (Script Properties NMB_<แฮชของชื่อ>)
// เดิมบัญชีใดก็ได้ที่เปลี่ยนชื่อใน RO Workspace ให้ตรงกับแพทย์ / บุคลากรที่ยังไม่ผูกบัญชี = ได้สิทธิ์และอีเมลของคนนั้น
// แอดมินเลือกบัญชีให้แถวนั้น (ตั้งค่า → ทีม) = ใช้บัญชีที่เลือกก่อนเสมอ ไม่ต้องจับคู่ด้วยชื่อ · ล้างการผูกชื่อ = ลบ property NMB_ ของชื่อนั้น
const NMB_ = 'NMB_';
function nameBound_(name, u) {
  const k = nameKey_(name), acc = String((u && (u.username || u.me)) || '').trim().toLowerCase();
  if (!k || !acc) return false;
  let key;
  try { key = NMB_ + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, 'nm|' + k, Utilities.Charset.UTF_8)).slice(0, 24); } catch (e) { return false; }
  const cur = String(propRead_(key) || '');
  if (cur) return cur === acc;
  try { propSave_(key, acc); } catch (e) { /* บันทึกไม่ได้: ครั้งหน้าผูกใหม่ */ }
  return true;
}
// API 218 (NM1): ชื่อของบัญชีในตั้งค่า → รายชื่อบุคลากร (ทีมนักฟิสิกส์ · แพทย์ · RTT, RA และบุคลากรอื่น) แถวที่เลือกบัญชีนี้ไว้
// (หรืออีเมลตรงในแถวที่ยังไม่เลือกบัญชี) · ไม่พบ = '' (ใช้ชื่อบัญชี LPCH แบบเดิม) · ไม่จับคู่ด้วยชื่อ
function staffName_(cfg, p) {
  const low = v => String(v == null ? '' : v).trim().toLowerCase(), user = low(p && p.username), mail = low(p && p.email);
  const rows = SELF_LISTS_.reduce((a, l) => a.concat((cfg && Array.isArray(cfg[l]) ? cfg[l] : []).filter(x => x && typeof x === 'object' && String(x.name || '').trim())), []);
  const pick = xs => xs.filter(x => x.active !== false)[0] || xs[0] || null;
  const hit = (user && pick(rows.filter(x => low(x.user) === user))) || (mail && pick(rows.filter(x => !low(x.user) && low(x.email) === mail)));
  return hit ? String(hit.name).replace(/\s+/g, ' ').trim().slice(0, 100) : '';
}
// ชื่อบัญชี (ตอนบันทึกรายการเก่า) → ชื่อในรายชื่อบุคลากร: Script Properties NMA_<แฮชของชื่อบัญชี> = { f, t } · จำตอนผู้นั้นเข้าใช้ (เขียนเมื่อเปลี่ยนเท่านั้น)
// เก็บแยกคีย์ต่อชื่อบัญชี = ไม่ทับกันเมื่อเข้าใช้พร้อมกัน · ชื่อบัญชีเดิมหลายชื่อของคนเดียวกันยังแปลงได้
const NMA_ = 'NMA_';
function nmaKey_(from) {
  try { return NMA_ + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, 'nma|' + from, Utilities.Charset.UTF_8)).slice(0, 24); } catch (e) { return ''; }
}
function nmAliasNote_(from, to) {
  from = String(from || '').replace(/\s+/g, ' ').trim().slice(0, 120); to = String(to || '').replace(/\s+/g, ' ').trim().slice(0, 120);
  if (!from || !to || from === to) return;
  const k = nmaKey_(from);
  if (!k) return;
  let cur = null;
  try { cur = JSON.parse(propRead_(k) || 'null'); } catch (e) { cur = null; }
  if (cur && cur.f === from && cur.t === to) return;
  try { propSave_(k, JSON.stringify({ f: from, t: to })); } catch (e) { /* บันทึกไม่ได้: ครั้งหน้าบันทึกใหม่ */ }
}
function nmAliasRead_() {
  propRead_(NMA_);
  const out = {};
  Object.keys(PROPS_ || {}).forEach(k => {
    if (k.indexOf(NMA_) !== 0) return;
    try { const v = JSON.parse(PROPS_[k]); if (v && v.f && v.t && v.f !== v.t) out[String(v.f)] = String(v.t); } catch (e) { /* ข้าม */ }
  });
  return out;
}
// ชื่อบัญชี LPCH (ใช้จับคู่ด้วยชื่อแบบเดิม) · API 218: name อาจเป็นชื่อในรายชื่อบุคลากร
const lpName_ = u => String((u && (u.lpName || u.name)) || '');
// ตำแหน่งในทีมของเดือนนั้น: roles = [{ from: 'YYYY-MM', role: 'head' | 'staff' }] (แบบทีมนักฟิสิกส์) · แถวที่เริ่มล่าสุดก่อนหรือในเดือนนั้น · ไม่มี = ลูกน้อง
function teamRole_(x, ym) {
  const rs = (x && Array.isArray(x.roles) ? x.roles : []).filter(r => r && typeof r === 'object' && String(r.from || '') <= ym)
    .sort((a, b) => String(b.from || '').localeCompare(String(a.from || '')));
  return rs.length && rs[0].role === 'head' ? 'head' : 'staff';
}
const ymNow_ = ss => Utilities.formatDate(new Date(), tz_(ss), 'yyyy-MM');
// หัวหน้าทีมแพทย์ (เดือนนี้) เห็น P4P ของแพทย์ทุกคน
function roHead_(ss, cfg, u) { const d = linkOf_(cfg, 'doctors', u); return !!d && teamRole_(d, ymNow_(ss)) === 'head'; }
// หัวหน้าทีม RTT / RA (เดือนนี้ · ตำแหน่งใน ตั้งค่า → ตารางวันฉาย) เห็นภาระงานของทุกคนในแถบ RTT/RA Jobs
function crewHead_(ss, cfg, u) {
  const c = linkOf_(cfg, 'crew', u);
  if (!c || teamRole_(c, ymNow_(ss)) !== 'head') return false;
  const dr = dutyRoles_(cfg);
  return dr.rtt.concat(dr.ra).indexOf(String(c.role || '')) >= 0;
}
// P4P แพทย์ที่ส่งให้หน้าเว็บ: 13 เดือนล่าสุด · แพทย์เห็นของตัวเอง · หัวหน้าทีมแพทย์ แอดมิน และบัญชี Google เห็นทุกคน
function roJobsFor_(ss, user, cfg) {
  cfg = cfg || readConfig_(ss) || {};
  const from = Utilities.formatDate(new Date(Date.now() - 400 * 864e5), tz_(ss), 'yyyy-MM');
  const all = readTable_(ss, 'roJobs').filter(x => String(x.ym) >= from);
  if (user.via === 'google' || user.isAdmin || roHead_(ss, cfg, user)) return all;
  const me = linkOf_(cfg, 'doctors', user), code = me ? String(me.code || '').trim().toUpperCase() : '';
  return code ? all.filter(x => String(x.doc).toUpperCase() === code) : [];
}
/**
 * RO Jobs → P4P: บันทึกแบบเก็บภาระงานของแพทย์หนึ่งคนหนึ่งเดือน (ของตัวเอง · แอดมินบันทึกแทนได้) · บันทึกทับของเดิมต้องใส่ PIN
 * rec = { ym: 'YYYY-MM', doc: รหัสแพทย์, name, prof (JSON), cells (JSON) } · คืนแถวหลังบันทึก
 */
function roJobsSave(rec, pin, token) {
  const u = requireEdit_(token, EDIT_VIEWS.roJobs);
  rec = rec && typeof rec === 'object' ? rec : {};
  const cut = (v, n) => String(v == null ? '' : v).trim().slice(0, n);
  const ym = cut(rec.ym, 7), doc = cut(rec.doc, 10).toUpperCase(), cfg = readConfig_(ss_()) || {};
  if (!/^\d{4}-\d{2}$/.test(ym)) throw new Error('เดือนไม่ถูกต้อง');
  if (dqDocs_(cfg).indexOf(doc) < 0) throw new Error('ไม่พบแพทย์รหัสนี้ใน ตั้งค่า → ทีมงาน');
  const me = linkOf_(cfg, 'doctors', u), own = !!me && String(me.code || '').trim().toUpperCase() === doc;
  if (!own && !u.isAdmin && u.via !== 'google') throw new Error('บันทึกได้เฉพาะ P4P ของตัวเอง (แอดมินบันทึกแทนได้)');
  const json = (v, max) => {
    const t = String(v == null ? '' : v);
    if (!t) return '';
    if (t.length > max) throw new Error('ข้อมูล P4P ยาวเกินไป');
    let o;
    try { o = JSON.parse(t); } catch (e) { throw new Error('ข้อมูล P4P ไม่ถูกต้อง'); }
    if (!o || typeof o !== 'object' || Array.isArray(o)) throw new Error('ข้อมูล P4P ไม่ถูกต้อง');
    return JSON.stringify(o);
  };
  const cells = json(rec.cells, 45000), prof = json(rec.prof, 3000);
  return withLock_(() => {
    const ss = ss_(), id = doc + '|' + ym, x = openRow_(ss, 'roJobs', null, id);
    pinChange_(u, pin, !!x.row);
    return saveRow_(x, TABLES.roJobs.fields, { id: id, ym: ym, doc: doc, name: cut(rec.name, 120), prof: prof, cells: cells, by: R8_WHO_(u), updated: new Date().toISOString() });
  });
}
/* ---------- API 90 (18 พ.ย.): พบแพทย์นอกตารางนัด ---------- */
function recentVisit_(ss) {
  const from = Utilities.formatDate(new Date(Date.now() - 60 * 864e5), tz_(ss), 'yyyy-MM-dd');
  return readTable_(ss, 'visit').filter(x => String(x.date) >= from);
}
/** แถบ Nurse → นัดพบแพทย์: เพิ่ม / แก้ผู้ป่วยที่พบแพทย์นอกตารางนัด (HN ชื่อ แพทย์ วันที่ เหตุผล) · API 123: HN หนึ่งคนวันละหนึ่งรายการ */
function visitSave(rec, token) {
  const u = requireEdit_(token, EDIT_VIEWS.visit);
  rec = rec && typeof rec === 'object' ? rec : {};
  const cut = (v, n) => String(v == null ? '' : v).trim().slice(0, n);
  const r = { date: cut(rec.date, 10), hn: cut(rec.hn, 40), name: cut(rec.name, 200), doc: cut(rec.doc, 10).toUpperCase(), note: cut(rec.note, 300) };
  if (!R8_DAY_(r.date)) throw new Error('วันที่ไม่ถูกต้อง');
  if (!r.hn) throw new Error('กรอก HN');
  if (!r.name) throw new Error('กรอกชื่อ-สกุล');
  if (dqDocs_(readConfig_(ss_()) || {}).indexOf(r.doc) < 0) throw new Error('เลือกแพทย์');
  return withLock_(() => {
    const ss = ss_(), id = cut(rec.id, 80) || Utilities.getUuid(), x = openRow_(ss, 'visit', null, id), cur = x.cur || {};
    // API 123: HN เดียวกัน วันเดียวกัน มีรายการอยู่แล้ว (ทุกแบบ · รวมที่สร้างจากนัดวันนี้) = ไม่รับ (กันกดซ้ำ / สองเครื่องพร้อมกัน)
    const k = hnKey_(r.hn), dup = readTable_(ss, 'visit').find(v => String(v.id) !== id && String(v.date) === r.date && hnKey_(v.hn) === k);
    if (dup) {
      const p = r.date.split('-');
      throw new Error('HN ' + r.hn + ' มีรายการพบแพทย์วันที่ ' + (+p[2]) + '/' + (+p[1]) + '/' + (+p[0] + 543) + ' แล้ว (แพทย์ ' + String(dup.doc || '') + (dup.seen ? ' · พบแพทย์แล้ว' : '') + ') · ลงซ้ำไม่ได้ · แก้ไขรายการเดิมแทน (โหลดหน้าใหม่ถ้ายังไม่เห็น)');
    }
    if (x.row) ptLock_(u, cur, r);   // API 213 (HA1)
    Object.assign(r, { id: id, by: x.row ? String(cur.by || '') : R8_WHO_(u), at: x.row ? String(cur.at || '') : new Date().toISOString(), seen: x.row ? String(cur.seen || '') : '', seenBy: x.row ? String(cur.seenBy || '') : '' });
    writeFields_(x.sh, x.row || x.sh.getLastRow() + 1, x.header, TABLES.visit.fields, r, x.row ? x.vals : null);
    return r;
  });
}
/** ห้องตรวจ (หรือแถบ Nurse): พบแพทย์แล้ว (on) / ยกเลิก */
function visitMark(id, on, token) {
  const u = requireEdit_(token, ['consult', 'nurse']);
  return withLock_(() => {
    const ss = ss_(), x = openRow_(ss, 'visit', null, String(id || ''));
    if (!x.row) throw new Error('ไม่พบรายการนี้ (อาจถูกยกเลิกไปแล้ว) โหลดหน้าใหม่แล้วลองอีกครั้ง');
    const set = on ? { seen: new Date().toISOString(), seenBy: R8_WHO_(u) } : { seen: '', seenBy: '' };
    writeFields_(x.sh, x.row, x.header, TABLES.visit.fields.filter(f => f[0] in set), set, x.vals);
    return Object.assign(x.cur, set);
  });
}
/** แถบ Nurse: ยกเลิกรายการ (ลบแถว · มีประวัติการบันทึก) */
function visitRemove(id, token) {
  requireEdit_(token, EDIT_VIEWS.visit);
  return withLock_(() => {
    const ss = ss_(), x = openRow_(ss, 'visit', null, String(id || ''));
    if (x.row) delRow_(x.sh, x.row, x.header, x.vals);
    return true;
  });
}
// API 85: นัดที่ผูกกับรายการ CT-SIM ของ HN อื่น → ผูกกับรายการ CT-SIM ของ HN ของนัดเอง (ยังไม่มีนัดอื่นผูก · วันใกล้วันนัดที่สุด) · ไม่มี = กลับไปรอลง CT-SIM
function apptRelink(id, token) {
  requireEdit_(token, EDIT_VIEWS.ctsim.concat(EDIT_VIEWS.appt));
  return withLock_(() => {
    const ss = ss_(), x = openRow_(ss, 'appt', null, id);
    if (!x.row) throw new Error('ไม่พบนัดนี้ (อาจถูกลบไปแล้ว) โหลดหน้าใหม่แล้วลองอีกครั้ง');
    const cur = x.cur, took = String(cur.took || '').trim();
    if (!took || took === 'skip') return cur;
    const cts = readTable_(ss, 'ctsim'), linked = cts.filter(c => c.id === took)[0];
    if (linked && hnKey_(linked.hn) === hnKey_(cur.hn)) return cur;   // ผูกถูกอยู่แล้ว
    const taken = {};
    readTable_(ss, 'appt').forEach(a => { if (a.id !== cur.id && a.took) taken[a.took] = true; });
    const day = /^\d{4}-\d{2}-\d{2}$/.test(String(cur.date)) ? String(cur.date) : String(cur.created).slice(0, 10), t0 = Date.parse(day) || 0;
    const pick = cts.filter(c => hnKey_(c.hn) === hnKey_(cur.hn) && !taken[c.id] && !String(c.img || '').trim()).sort((p, q) => Math.abs((Date.parse(p.date) || 0) - t0) - Math.abs((Date.parse(q.date) || 0) - t0))[0];
    const set = pick ? { took: pick.id } : { took: '', tookBy: '', tookAt: '' };
    return saveRow_(x, TABLES.appt.fields, set);
  });
}
// แถบ CT-SIM (หรือลงนัด): นัดที่ผู้ป่วยไม่มาทำ CT · mark = 'skip' (เฉพาะที่ยังรอลง CT-SIM) หรือ '' (คืนกลับเป็นรอ) · คืนรายการ
function apptMark(id, mark, token) {
  const u = requireEdit_(token, EDIT_VIEWS.ctsim.concat(EDIT_VIEWS.appt));
  mark = mark === 'skip' ? 'skip' : '';
  return withLock_(() => {
    const ss = ss_(), x = openRow_(ss, 'appt', null, id);
    if (!x.row) throw new Error('ไม่พบนัดนี้ (อาจถูกลบไปแล้ว) โหลดหน้าใหม่แล้วลองอีกครั้ง');
    const took = String(x.cur.took || '').trim();
    if (mark ? took : took !== 'skip') throw new Error(took === 'skip' ? 'นัดนี้ตั้งว่าไม่มาทำ CT ไว้แล้ว' : took ? 'นัดนี้ลง CT-SIM ไปแล้ว' : 'นัดนี้ยังรอลง CT-SIM อยู่');
    const set = mark ? { took: 'skip', tookBy: String(u.name || u.username || u.me || ''), tookAt: Utilities.formatDate(new Date(), tz_(ss), 'yyyy-MM-dd HH:mm') } : { took: '', tookBy: '', tookAt: '' };
    return saveRow_(x, TABLES.appt.fields, set);
  });
}

// นัดที่ส่งให้หน้าเว็บ: วันนัด CT ตั้งแต่ 13 เดือนก่อน (รวมนัดล่วงหน้าทั้งหมด)
function recentAppt_(ss) {
  const from = Utilities.formatDate(new Date(Date.now() - 400 * 864e5), tz_(ss), 'yyyy-MM-dd');
  return readTable_(ss, 'appt').filter(x => (x.date === 'on call' || x.date === 'no ct' ? String(x.created).slice(0, 10) : String(x.date)) >= from);   // On Call: นับจากวันที่ลงนัด
}

/* ---------- แถบแจกงานแพทย์ (API 62): ใช้แค่ HN และชื่อ · คิววนแบบเดียวกับแจกเคส MP แต่ลาไม่เสียคิว ---------- */
// ตั้งค่า → แจกงานแพทย์ (config.dq): off = แพทย์ที่ไม่รับคิว · skips = หักคิวรายเดือน { 'YYYY-MM': { รหัส: n } } · pointer = ตำแหน่งคิวที่ตั้งเอง { code, at }
// payback = คืนคิวหลังลาสูงสุดต่อคนต่อรอบ (ไม่ตั้ง = 1 · 0 = ไม่จำกัด) · perMonth = จำนวนเคสต่อเดือน (หน้าเว็บใช้แสดงผล) · ลำดับคิว = ลำดับใน ตั้งค่า → แพทย์ (Doc)
function dqDocs_(cfg) {
  const src = cfg && Array.isArray(cfg.doctors) ? cfg.doctors.map(x => (x && typeof x === 'object' ? x.code : x)) : DEFAULT_DOCTORS, out = [];
  src.forEach(c => { const k = String(c == null ? '' : c).trim().toUpperCase(); if (k && out.indexOf(k) < 0) out.push(k); });
  return out;
}
function dqCfg_(cfg) {
  const q = cfg && cfg.dq && typeof cfg.dq === 'object' ? cfg.dq : {}, off = (Array.isArray(q.off) ? q.off : []).map(c => String(c).trim().toUpperCase());
  return {
    docs: dqDocs_(cfg).filter(c => off.indexOf(c) < 0), skips: q.skips && typeof q.skips === 'object' ? q.skips : {},
    pointer: q.pointer && q.pointer.code && q.pointer.at ? { code: String(q.pointer.code).trim().toUpperCase(), at: String(q.pointer.at) } : null,
    payback: q.payback == null || q.payback === '' ? 1 : Math.max(0, Math.floor(+q.payback) || 0),
    days: dqDays_(q.days), bonus: (Array.isArray(q.bonus) ? q.bonus : []).filter(b => b && b.code && b.at).map(b => ({ code: String(b.code).trim().toUpperCase(), n: Math.max(0, Math.floor(+b.n) || 0), at: String(b.at) })),
    s1wd: q.s1wd && typeof q.s1wd === 'object' ? q.s1wd : {},
  };
}
// วันที่ไม่แจก (ตั้งค่า → แจกงานแพทย์): { 0–6: [รหัส] } (0 = อาทิตย์)
function dqDays_(v) {
  const out = {};
  if (v && typeof v === 'object') Object.keys(v).forEach(k => { if (/^[0-6]$/.test(k) && Array.isArray(v[k])) out[k] = v[k].map(c => String(c).trim().toUpperCase()).filter(Boolean); });
  return out;
}
// แพทย์เวร S1 ของวันที่ (ตารางเวร S1 · ไม่มี = ตามวันในสัปดาห์ใน ตั้งค่า) · ไม่มี = ''
function dqS1_(q, duty, day) {
  const d = (duty || []).filter(x => x.date === day && x.doc)[0];
  return String(d ? d.doc : q.s1wd[new Date(day + 'T00:00:00Z').getUTCDay()] || '').trim().toUpperCase();
}
// แพทย์ที่เป็นผู้ใช้ที่เข้าระบบ (ตั้งค่า → แพทย์: บัญชี LPCH ที่เชื่อม หรืออีเมล) · ไม่ใช่แพทย์ = ''
function dqSelf_(u, cfg) {
  const low = v => String(v == null ? '' : v).trim().toLowerCase(), list = cfg && Array.isArray(cfg.doctors) ? cfg.doctors : [];
  const hit = list.filter(x => x && typeof x === 'object' && ((low(x.user) && low(x.user) === low(u.username)) || (low(x.email) && low(x.email) === low(u.me))))[0];
  return hit ? String(hit.code).trim().toUpperCase() : '';
}
const dqCut_ = (v, n) => String(v == null ? '' : v).trim().slice(0, n);
// Standing order: JSON ของช่องในแบบฟอร์ม (ไม่ใช่ JSON / ยาวเกิน = ไม่เก็บ)
function dqSo_(v) {
  const t = String(v == null ? '' : v).trim();
  if (!t || t.length > 4000) return '';
  try { const o = JSON.parse(t); return o && typeof o === 'object' && !Array.isArray(o) ? JSON.stringify(o) : ''; } catch (e) { return ''; }
}
// แถบย่อยของแถบแจกงานแพทย์ (API 75 · ตั้งค่า → แจกงานแพทย์ → แถบย่อย): config.dq.desks = { call: [ตำแหน่ง], walk: [ตำแหน่ง] }
// ตำแหน่งที่อยู่ในรายการของแถบย่อยใด = ใช้ได้เฉพาะแถบย่อยนั้น · ตำแหน่งอื่น (MP, RO …) แอดมิน และบัญชี Google = ทุกแถบย่อย
const DQ_DESK_DEF = { call: ['Refer'], walk: ['Nurse'] };
const DQ_DESK_NAME = { call: 'Call center', walk: 'ภายใน/Walk in' };
const dqDeskKey_ = v => (v === 'walk' || v === 'in' ? v : '');   // '' = Call center · in = ภายใน · walk = Walk in (สองค่าหลังอยู่ในแถบย่อย ภายใน/Walk in)
function dqDesks_(u, cfg) {
  const all = Object.keys(DQ_DESK_DEF);
  if (!u || u.via === 'google' || u.isAdmin) return all;
  if (u.isSub) {   // API 134: แอดมินรองที่ตั้งคอลัมน์แอดมินรองของแถบนี้ไว้ (ไม่ใช่ "ตามตำแหน่ง") = ทุกแถบย่อยเหมือนแอดมินหลัก
    const x = (cfg && Array.isArray(cfg.nav) ? cfg.nav : []).filter(n => n && n.view === 'dq')[0], a = x && x.access && typeof x.access === 'object' ? x.access[SUB_ROLE] : undefined;
    if (a === 'edit' || a === 'view') return all;
  }
  const set = cfg && cfg.dq && cfg.dq.desks && typeof cfg.dq.desks === 'object' ? cfg.dq.desks : {}, role = String(u.role || '').toUpperCase();
  const mine = all.filter(k => (Array.isArray(set[k]) ? set[k] : DQ_DESK_DEF[k]).map(r => String(r).toUpperCase()).indexOf(role) >= 0);
  return mine.length ? mine : all;
}
function dqDeskCheck_(u, cfg, desk) {
  const k = desk === 'walk' || desk === 'in' ? 'walk' : 'call';
  if (dqDesks_(u, cfg).indexOf(k) < 0) throw new Error('ตำแหน่ง ' + (u.role || '-') + ' ใช้แถบย่อย ' + DQ_DESK_NAME[k] + ' ไม่ได้ (ตั้งค่า → แจกงานแพทย์ → แถบย่อย)');
}
const dqNow_ = () => new Date().toISOString();

/**
 * แจกงานแพทย์ภายใต้ล็อก (ผู้ใช้หลายคนกดพร้อมกันก็ไม่ได้คนซ้ำ) · recs = [{ id?, hn, name, how: auto | manual | emer | owner, doc (เลือกเอง), note }]
 * emer = Emergency (แพทย์เวร S1) · owner = เจ้าของไข้เดิม (API 70) · สองแบบนี้ไม่รันคิว ไม่หักคิว
 * auto = แพทย์ตามคิว (dqPick_) วันที่แจก = วันนี้ · คืนรายการที่บันทึก
 */
function dqAdd(recs, token) {
  const u = requireEdit_(token, EDIT_VIEWS.dq);
  if (!Array.isArray(recs) || !recs.length) throw new Error('ไม่มีผู้ป่วยที่จะแจก');
  if (recs.length > 50) throw new Error('แจกได้ครั้งละไม่เกิน 50 คน');
  return withLock_(() => {
    const ss = ss_(), cfg = readConfig_(ss) || {}, q = dqCfg_(cfg), all = dqDocs_(cfg), day = today_(ss);
    // คิว (dqPick_) ใช้ doc how date created · เจ้าของไข้เดิมใช้ hn · อ่านทั้งตารางช้าตามจำนวนที่แจกสะสม
    const rows = readCols_(ss, 'dq', null, ['hn', 'doc', 'how', 'date', 'created']), known = rows.map(x => x.id);
    const leaves = readTable_(ss, 'dqLeave').filter(l => l.take !== 'yes'), by = String(u.name || u.username || u.me || ''), t0 = Date.now(), out = [];   // ลาแต่ยังรับเคส = ไม่นับ
    let duty = null;
    recs.forEach((r, i) => {
      r = r && typeof r === 'object' ? r : {};
      const desk = dqDeskKey_(r.desk);
      dqDeskCheck_(u, cfg, desk);
      const hn = dqCut_(r.hn, 40), how = r.how === 'manual' || r.how === 'emer' || r.how === 'owner' ? r.how : 'auto';   // owner (API 70) = เจ้าของไข้เดิม
      if (!hn) throw new Error('กรอก HN');
      let doc = how === 'auto' ? '' : dqCut_(r.doc, 10).toUpperCase();
      if (how === 'emer' && !doc) { doc = dqS1_(q, duty || (duty = readTable_(ss, 'dqDuty')), day); if (!doc) throw new Error('ยังไม่ได้กำหนดแพทย์เวร S1 ของวันนี้ (ปุ่ม เวร S1 ในแถบ) · หรือเลือกแพทย์เอง'); }
      if (how === 'owner' && !doc) {   // เจ้าของไข้เดิม: หน้าเว็บส่งแพทย์มา · ไม่ส่ง = แพทย์ของการแจกครั้งล่าสุดของ HN นี้
        const prev = rows.filter(x => x.hn === hn && x.doc).sort((a, b) => String(b.created).localeCompare(String(a.created)))[0];
        doc = prev ? prev.doc : '';
        if (!doc) throw new Error('ไม่พบเจ้าของไข้เดิมของ HN ' + hn + ' · เลือกแพทย์เอง');
      }
      if (how !== 'auto' && all.indexOf(doc) < 0) throw new Error('ไม่พบรหัสแพทย์ ' + doc);
      if (how === 'auto') doc = dqPick_({ docs: q.docs, leaves: leaves, rows: rows, skips: q.skips, pointer: q.pointer, payback: q.payback, days: q.days, bonus: q.bonus, date: day });
      if (!doc) throw new Error(q.docs.length ? 'ไม่มีแพทย์ที่รับเคสได้วันนี้ (ลาหรือวันที่ไม่แจกทุกคน)' : 'ยังไม่มีแพทย์ในคิว (ตั้งค่า → แจกงานแพทย์)');
      const rec = { id: dqCut_(r.id, 80) || Utilities.getUuid(), hn: hn, name: dqCut_(r.name, 200), doc: doc, how: how, date: day, st: '', note: dqCut_(r.note, 500), by: by, created: new Date(t0 + i).toISOString(), updated: '', desk: desk, so: dqSo_(r.so) };
      rows.push(rec);
      out.push(rec);
    });
    appendNew_(ss, 'dq', out, known);
    return out;
  });
}
// แก้รายการ (PIN): HN ชื่อ Note · st = skip (ไม่ต้องลงนัด) | '' (รอลงนัด) · เปลี่ยนแพทย์ = เลือกเอง (คิวเดิมยังเป็นของคนที่ถึงคิว คนใหม่ถูกข้ามเมื่อคิววนมาถึง)
function dqEdit(id, ch, pin, token) {
  const u = requireEdit_(token, EDIT_VIEWS.dq);
  ch = ch && typeof ch === 'object' ? ch : {};
  pinChange_(u, pin, true);
  return withLock_(() => {
    const ss = ss_(), cfg = readConfig_(ss) || {}, x = openRow_(ss, 'dq', null, id);
    if (!x.row) throw new Error('ไม่พบรายการนี้ (อาจถูกลบไปแล้ว) โหลดหน้าใหม่แล้วลองอีกครั้ง');
    const cur = x.cur, set = {};
    dqDeskCheck_(u, cfg, cur.desk);
    if ('hn' in ch) { set.hn = dqCut_(ch.hn, 40); if (!set.hn) throw new Error('กรอก HN'); }
    if ('name' in ch) set.name = dqCut_(ch.name, 200);
    ptLock_(u, cur, set);   // API 213 (HA1)
    if ('note' in ch) set.note = dqCut_(ch.note, 500);
    if ('st' in ch) set.st = ch.st === 'skip' ? 'skip' : '';
    if ('so' in ch) set.so = dqSo_(ch.so);
    if ('desk' in ch) {   // API 76: ภายใน ↔ Walk in (ในแถบย่อย ภายใน/Walk in เท่านั้น)
      const d = dqDeskKey_(ch.desk);
      if (!d || !(cur.desk === 'in' || cur.desk === 'walk')) throw new Error('เปลี่ยนได้เฉพาะ ภายใน / Walk in ของรายการในแถบย่อย ภายใน/Walk in');
      if (d !== cur.desk) set.desk = d;
    }
    let moved = [];
    if ('doc' in ch) {
      const d = dqCut_(ch.doc, 10).toUpperCase(), old = String(cur.doc || '').toUpperCase();
      if (dqDocs_(cfg).indexOf(d) < 0) throw new Error('ไม่พบรหัสแพทย์ ' + d);
      if (d !== cur.doc) {
        set.doc = d; if (cur.how !== 'import' && cur.how !== 'emer') set.how = 'manual';   // ดึงจากรายงาน: ยังไม่นับในคิว · Emergency (EM3) = คงเป็น Emergency ไม่นับคิว
        if (ch.appt) moved = dqMoveAppt_(ss, cur.hn, String(cur.date || '').slice(0, 10), old, d);   // API 106: ย้ายแพทย์เจ้าของไข้ = เปลี่ยนแพทย์ในนัด CT Order ด้วย
      }
    }
    set.updated = dqNow_();
    writeFields_(x.sh, x.row, x.header, TABLES.dq.fields.filter(f => f[0] in set), set, x.vals);
    const out = Object.assign(cur, set);
    if (moved.length) out.apptRows = moved;
    return out;
  });
}
/**
 * API 106: ย้ายแพทย์เจ้าของไข้ — นัด CT Order ของ HN นั้นที่ลงตั้งแต่วันที่แจก (ไม่นับนัดที่ตั้งว่าไม่มาทำ CT) และแพทย์ยังเป็นคนเดิม เปลี่ยนเป็นแพทย์ใหม่
 * (เหมือน dqAppt ในหน้าเว็บ: นัดของการแจกครั้งนั้น) · คืนแถวนัดที่เปลี่ยน
 */
function dqMoveAppt_(ss, hn, date, oldDoc, newDoc) {
  const tz = tz_(ss), now = new Date().toISOString(), out = [];
  rowsOfHn_(ss, 'appt', hn).forEach(a => {
    const made = a.created ? Utilities.formatDate(new Date(a.created), tz, 'yyyy-MM-dd') : '';
    if (String(a.took || '') === 'skip' || String(a.doc || '').toUpperCase() !== oldDoc || !made || made < date) return;
    const x = openRow_(ss, 'appt', null, a.id);
    if (!x.row) return;
    const set = { doc: newDoc, updated: now };
    writeFields_(x.sh, x.row, x.header, TABLES.appt.fields.filter(f => f[0] in set), set, x.vals);
    markDirty_('appt');
    out.push(Object.assign(x.cur, set));
  });
  return out;
}
/**
 * ดึงจากรายงานผู้ป่วยที่รับ Consult ของ HIS (หน้าเว็บอ่านไฟล์ จับคู่แพทย์ผู้นัด → รหัสแพทย์แล้วส่งมา) · recs = [{ hn, name, doc, date: วันที่รับ Consult, visit, chan, refer, icd }]
 * ใหม่ = how import (ไม่นับในคิว ไม่ไปรอลงนัด) · HN เดียวกันที่แจกไว้แล้วภายใน 30 วัน = ไม่เพิ่ม เติมเฉพาะช่องที่ยังว่าง (วันที่นัดมา ช่องทาง ส่งตัวจาก ICD10) · ดึงไฟล์เดิมซ้ำได้
 */
const DQ_IMPORT_DAYS = 30;
function dqImport(recs, token) {
  const u = requireEdit_(token, EDIT_VIEWS.dq);
  if (!Array.isArray(recs) || !recs.length) throw new Error('ไม่มีรายการที่จะดึง');
  if (recs.length > 3000) throw new Error('ดึงได้ครั้งละไม่เกิน 3000 รายการ');
  const isDate = v => /^\d{4}-\d{2}-\d{2}$/.test(v), dayMs = v => Date.parse(v + 'T00:00:00Z');
  return withLock_(() => {
    const ss = ss_(), cfg = readConfig_(ss) || {}, all = dqDocs_(cfg), sh = tableSheet_(ss, 'dq'), header = headerOf_(sh);
    const tz = tz_(ss), cv = rowConv_(TABLES.dq, header, tz), n = sh.getLastRow() - 1;
    const cur = n > 0 ? sh.getRange(2, 1, n, header.length).getValues().map((r, i) => Object.assign(cv.conv(r), { row: i + 2 })) : [];
    const byHn = {};
    cur.forEach(r => { const k = hnLoose_(r.hn); if (k) (byHn[k] = byHn[k] || []).push(r); });
    const by = String(u.name || u.username || u.me || ''), t0 = Date.now(), add = [], skip = { have: 0, nodoc: 0, bad: 0 }, filled = [];
    recs.forEach((r, i) => {
      r = r && typeof r === 'object' ? r : {};
      const hn = dqCut_(r.hn, 40), doc = dqCut_(r.doc, 10).toUpperCase(), date = dqCut_(r.date, 10), k = hnLoose_(hn);
      if (!hn || !isDate(date)) { skip.bad++; return; }
      if (all.indexOf(doc) < 0) { skip.nodoc++; return; }
      const ext = { visit: isDate(dqCut_(r.visit, 10)) ? dqCut_(r.visit, 10) : '', chan: dqCut_(r.chan, 100), refer: dqCut_(r.refer, 200), icd: dqCut_(r.icd, 200) };
      const same = (byHn[k] || []).filter(x => isDate(x.date) && Math.abs(dayMs(x.date) - dayMs(date)) <= DQ_IMPORT_DAYS * 864e5)[0];
      if (same) {
        skip.have++;
        const set = {};
        Object.keys(ext).forEach(f => { if (ext[f] && !String(same[f] || '').trim()) set[f] = ext[f]; });
        if (same.row && Object.keys(set).length) {
          set.updated = dqNow_();
          writeFields_(sh, same.row, header, TABLES.dq.fields.filter(f => f[0] in set), set);
          Object.assign(same, set);
          filled.push(Object.assign({}, same, { row: undefined }));
        }
        return;
      }
      const rec = Object.assign({ id: Utilities.getUuid(), hn: hn, name: dqCut_(r.name, 200), doc: doc, how: 'import', date: date, st: '', note: '', src: 'his', by: by, created: new Date(t0 + i).toISOString(), updated: '' }, ext);
      add.push(rec);
      (byHn[k] = byHn[k] || []).push(rec);
    });
    if (add.length) appendNew_(ss, 'dq', add);
    return { added: add, filled: filled.map(x => { delete x.row; return x; }), skipped: skip };
  });
}
// ตารางเวร S1 (แถบแจกงานแพทย์): list = [{ date, doc }] · doc ว่าง = ใช้ตามวันในสัปดาห์ (ลบรายการของวันนั้น) · คืนตารางเวรทั้งหมด
function dqDutySave(list, token) {
  const u = dqDutyEditor_(token, Array.isArray(list) && list.length > 0);
  if (!Array.isArray(list) || !list.length) return readTable_(ss_(), 'dqDuty');
  if (list.length > 400) throw new Error('บันทึกเวรได้ครั้งละไม่เกิน 400 วัน');
  return withLock_(() => {
    const ss = ss_(), all = dqDocs_(readConfig_(ss) || {}), sh = tableSheet_(ss, 'dqDuty'), header = headerOf_(sh), by = String(u.name || u.username || u.me || '');
    list.forEach(x => {
      const date = dqCut_(x && x.date, 10), doc = dqCut_(x && x.doc, 10).toUpperCase();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('วันที่ไม่ถูกต้อง');
      if (doc && all.indexOf(doc) < 0) throw new Error('ไม่พบรหัสแพทย์ ' + doc);
      const row = findRow_(sh, header.indexOf('id') + 1, date);
      if (!doc) { if (row) delRow_(sh, row); return; }
      const set = { id: date, date: date, doc: doc, by: by, updated: dqNow_() };
      writeFields_(sh, row || sh.getLastRow() + 1, header, TABLES.dqDuty.fields, set);
    });
    return readTable_(ss, 'dqDuty');
  });
}
// API 221: ใครแก้เวร S1 ได้ = คนที่บันทึกแถบแจกงานแพทย์ได้ (เหมือนเดิม) หรือ ผู้จัดเวรทีมแพทย์ในโปรแกรมตารางเวร (แอดมินหลักของตารางเวร / ผู้จัดเวรของทีมแพทย์ที่มีรหัสเวร S1)
//   ตรวจกับเว็บตารางเวรเอง (ไม่เชื่อหน้าเว็บ): ขอบัตรผ่านจาก LPCH ด้วย token ของผู้ใช้ → DUTY_URL?api=s1right&sso=<บัตร> → บัญชีต้องตรงกัน · ผลเก็บ 10 นาที (ไม่ใช่ = 2 นาที · ตรวจไม่ได้ = ไม่เก็บ)
//   write = false (อ่านตารางเวร S1 อย่างเดียว) = ทุกคนที่เข้าระบบ (หน้าตารางเวรต้องรู้เวร S1 ปัจจุบันก่อนแก้)
function dqDutyEditor_(token, write) {
  let err = null;
  try { return requireEdit_(token, EDIT_VIEWS.dq); } catch (e) { err = e; }
  const u = who_(token);
  if (!write) return u;
  if (u.via === 'lpch' && dutyS1Sched_(token, u)) return u;
  throw new Error(String(err && err.message || err) + ' · และไม่ได้เป็นผู้จัดเวรทีมแพทย์ในโปรแกรมตารางเวร');
}
function dutyUrl_() {
  let v = null;
  try { v = propRead_('DUTY_URL'); } catch (e) { v = null; }
  v = String(v == null || v === '' ? DUTY_URL : v).trim();
  return v === '-' ? '' : v;
}
function dutyS1Sched_(token, u) {
  const url = dutyUrl_(), name = String(u && u.username || '').trim().toLowerCase();
  if (!url || !name || !token) return false;
  const cache = CacheService.getScriptCache(), key = 'dutyS1:' + Utilities.base64EncodeWebSafe(name).slice(0, 200);
  const hit = cache.get(key);
  if (hit === '1' || hit === '0') return hit === '1';
  let ok = false;
  try {
    const t = lpchCall_({ action: 'ssoTicket', token: String(token), app: 'ตารางเวร', ua: 'RT Hub (เวร S1)' });
    if (!t || !t.ticket) return false;
    const res = UrlFetchApp.fetch(url + (url.indexOf('?') >= 0 ? '&' : '?') + 'api=s1right&sso=' + encodeURIComponent(String(t.ticket)), { muteHttpExceptions: true, followRedirects: true });
    let j = null;
    try { j = JSON.parse(String(res.getContentText('UTF-8') || '')); } catch (e) { j = null; }
    if (!j || !j.ok) return false;   // ตรวจไม่ได้ (เว็บตารางเวรรุ่นเก่า / ไม่ว่าง) = ไม่เก็บผล ลองใหม่ครั้งหน้า
    ok = !!j.s1 && String(j.user || '').trim().toLowerCase() === name;
  } catch (e) { console.log('dutyS1Sched_: ' + String(e && e.message || e).slice(0, 200)); return false; }
  cache.put(key, ok ? '1' : '0', ok ? 600 : 120);
  return ok;
}
// ลบรายการ (PIN) · รายการตามคิวที่ลบ = คิวนั้นกลับไปเป็นของคนที่ถึงคิว
function dqRemove(id, pin, token) {
  const u = requireEdit_(token, EDIT_VIEWS.dq);
  pinChange_(u, pin, true);
  return withLock_(() => {
    const sh = tableSheet_(ss_(), 'dq'), row = findRow_(sh, headerOf_(sh).indexOf('id') + 1, id);
    if (row) delRow_(sh, row);
    return !!row;
  });
}
// วันลาแพทย์: ผู้ที่บันทึกในแถบแจกงานแพทย์ได้ (ทุกแพทย์) หรือแพทย์ของตัวเอง (บัญชีที่เชื่อมใน ตั้งค่า → แพทย์ และเห็นแถบนี้)
// API 78: แพทย์เป็นผู้กำหนดวันลาเอง (แถบ RO Jobs → วันลา) · ตำแหน่งอื่นดูได้อย่างเดียว · แอดมินและบัญชี Google ลงให้ได้ทุกแพทย์
// any = true (Code.gs 2026-12-05.1): ยังไม่รู้ว่าเป็นวันลาของแพทย์คนไหน (ตรวจก่อนค้นรายการ) = ผ่านเมื่อเป็นแพทย์ที่เชื่อมบัญชีและเห็นแถบนี้ · ตรวจแพทย์เจ้าของวันลาอีกครั้งหลังค้นพบ
function dqLeaveUser_(token, doc, any) {
  const ss = ss_(), cfg = readConfig_(ss) || {}, u = who_(token, ss, cfg);
  if (u.via === 'google' || u.isAdmin) return u;
  const self = userAccess_(cfg, 'rojobs', u) || userAccess_(cfg, 'dq', u) ? dqSelf_(u, cfg) : '';
  if (self && (any || self === doc)) return u;
  throw new Error('วันลาแพทย์ลงได้เฉพาะแพทย์ลงของตัวเอง (บัญชีที่เชื่อมใน ตั้งค่า → แพทย์) หรือแอดมิน · ตำแหน่งอื่นดูได้อย่างเดียว');
}
const LTYPE_ = v => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, 40);   // API 116: ประเภทใบลา (ข้อความตามตั้งค่า → RTT/RA Jobs → ประเภทการลา)
function dqLeaveSave(rec, token) {
  rec = rec && typeof rec === 'object' ? rec : {};
  const doc = dqCut_(rec.doc, 10).toUpperCase(), from = dqCut_(rec.from, 10), to = dqCut_(rec.to, 10) || from, isDate = v => /^\d{4}-\d{2}-\d{2}$/.test(v);
  const u = dqLeaveUser_(token, doc);
  if (!isDate(from) || !isDate(to)) throw new Error('วันที่ลาไม่ถูกต้อง');
  if (to < from) throw new Error('วันสิ้นสุดต้องไม่ก่อนวันเริ่มลา');
  const kind = rec.kind === 'long' || rec.kind === 'off' ? rec.kind : '', assign = kind === 'long' ? dqCut_(rec.assign, 10) : '';   // API 80: off = วันไม่รับเคส (ไม่ใช่วันลา) · ไม่แจกเคส คิวเสียไปเหมือน long
  if (assign && (!isDate(assign) || assign <= from || assign > to)) throw new Error('วันที่เริ่มแจกงานต้องอยู่หลังวันเริ่มลา และไม่เกินวันลาวันสุดท้าย');
  return withLock_(() => {
    const ss = ss_();
    if (dqDocs_(readConfig_(ss) || {}).indexOf(doc) < 0) throw new Error('ไม่พบรหัสแพทย์ ' + doc);
    const take = rec.take === 'yes' ? 'yes' : '';
    const r = { id: dqCut_(rec.id, 80) || Utilities.getUuid(), doc: doc, from: from, to: to, note: dqCut_(rec.note, 300), by: String(u.name || u.username || u.me || ''), created: dqNow_(), updated: '', kind: kind, assign: assign, take: take , ltype: LTYPE_(rec.ltype) };
    // API 73: id ที่มีอยู่แล้ว = แก้วันลา (ยืนยันด้วย PIN · แพทย์แก้ได้เฉพาะของตัวเอง เหมือนลงวันลา)
    const x = rec.id ? openRow_(ss, 'dqLeave', null, r.id) : null, row = x ? x.row : 0;
    if (row) {
      const cur = x.cur;
      if (cur.doc !== doc) dqLeaveUser_(token, cur.doc);   // ย้ายวันลาไปแพทย์อื่น: ต้องแก้ของแพทย์เดิมได้ด้วย
      pinChange_(u, rec.pin, true);
      const set = { doc: doc, from: from, to: to, note: r.note, kind: kind, assign: assign, take: take, updated: dqNow_() };
      if (rec.ltype !== undefined) set.ltype = LTYPE_(rec.ltype);   // API 116: แก้จากแถบแจกงานแพทย์ (ไม่ส่ง ltype) = คงประเภทใบลาเดิม
      writeFields_(x.sh, row, x.header, TABLES.dqLeave.fields.filter(f => f[0] in set), set, x.vals);
      return Object.assign(cur, set);
    }
    appendNew_(ss, 'dqLeave', [r]);
    return r;
  });
}
/* ---------- API 116: ใบลา · หัวหน้างานรับทราบ ----------
 * req = { src: mp | ro | rtt, key, who, from, to, type, undo } · ทีมของผู้ลาคิดจาก config (mp = MP · ro = RO · rtt = ตำแหน่งในรายชื่อบุคลากร)
 * ผู้กดได้: หัวหน้างานของทีมนั้น (config.leave.heads[ทีม] = บัญชี RO Workspace หรืออีเมล) หรือรักษาการแทน (config.leave.hAct[ทีม] ในช่วง hFrom–hTo · ไม่ใส่ = ตลอด)
 * API 122: แอดมินกดแทนไม่ได้แล้ว · กดซ้ำ = เวลาใหม่ · undo = เอาตราออก */
const LVACK_SRC = ['mp', 'ro', 'rtt'];
function leaveTeam_(cfg, src, who) {
  const k = nameKey_(who);
  if (src === 'mp') return (Array.isArray(cfg.staff) ? cfg.staff : []).some(x => x && String(x.code || '').toUpperCase() === String(who).toUpperCase()) ? 'MP' : '';
  if (src === 'ro') return dqDocs_(cfg).indexOf(String(who).toUpperCase()) >= 0 ? 'RO' : '';
  const c = (Array.isArray(cfg.crew) ? cfg.crew : []).filter(x => x && k && nameKey_(x.name) === k)[0];
  return c ? String(c.role || '') || '-' : '';
}
function leaveHeadOk_(cfg, u, team) {
  const lv = cfg.leave && typeof cfg.leave === 'object' ? cfg.leave : {}, me = [u.username, u.me].map(x => String(x || '').trim().toLowerCase()).filter(String);
  const val = k => { const m = lv[k] && typeof lv[k] === 'object' ? lv[k] : {}; return String(m[team] || '').trim(); };
  const h = val('heads').toLowerCase(), a = val('hAct').toLowerCase(), f = val('hFrom'), t = val('hTo'), td = today_();
  return (!!h && me.indexOf(h) >= 0) || (!!a && (!f || td >= f) && (!t || td <= t) && me.indexOf(a) >= 0);
}
function leaveAck(req, token) {
  req = req && typeof req === 'object' ? req : {};
  const isDate = v => /^\d{4}-\d{2}-\d{2}$/.test(v), cut = (v, n) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n);
  const src = LVACK_SRC.indexOf(req.src) >= 0 ? req.src : '', key = cut(req.key, 200), who = cut(req.who, 120), from = cut(req.from, 10), to = cut(req.to, 10) || from, type = LTYPE_(req.type);
  if (!src || !key || !who) throw new Error('ไม่ได้ระบุวันลา');
  if (!isDate(from) || !isDate(to) || to < from) throw new Error('วันที่ลาไม่ถูกต้อง');
  const ss0 = ss_(), cfg = readConfig_(ss0) || {}, u = who_(token, ss0, cfg), team = leaveTeam_(cfg, src, who);
  if (!team) throw new Error('ไม่พบผู้ลา ' + who + ' ในรายชื่อบุคลากร (ตั้งค่า → ทีม)');
  if (!leaveHeadOk_(cfg, u, team)) throw new Error('รับทราบใบลาได้เฉพาะหัวหน้างานหรือรักษาการแทนของทีม ' + team + ' ที่ตั้งไว้ (ตั้งค่า → ทีม → ใบลา)');
  const id = src + '|' + key;
  return withLock_(() => {
    const ss = ss_(), x = openRow_(ss, 'lvack', null, id);
    const set = req.undo ? { by: '', user: '', at: '' }
      : { id: id, src: src, key: key, who: who, team: team, from: from, to: to, type: type, by: String(u.name || u.username || u.me || ''), user: String(u.username || u.me || ''), at: new Date().toISOString() };
    if (req.undo && !x.row) return { id: id, src: src, key: key, who: who, team: team, from: from, to: to, type: type, by: '', user: '', at: '' };
    return saveRow_(x, TABLES.lvack.fields, set);
  });
}
/* ---------- API 128 (24 พ.ย.): ขอยกเลิกวันลา (ทุกทีม) · หัวหน้างานอนุมัติก่อนจึงยกเลิกได้ ----------
 * แถวในชีต LeaveAck id = can|src|key · by / user / at = ผู้ขอ · reason = เหตุผล · dec: ว่าง = รออนุมัติ · ok = อนุมัติ (ระบบลบวันลาให้) · no = ไม่อนุมัติ · wd = ถอนคำขอ
 * act: ask / undo = ผู้ลาเอง (บัญชีในรายชื่อบุคลากร) หรือผู้ที่แก้วันลานั้นได้ · ok / no = หัวหน้างานหรือรักษาการแทนของทีม (แบบเดียวกับรับทราบใบลา · แอดมินกดแทนไม่ได้)
 * ทีมที่ยังไม่ได้ตั้งหัวหน้างาน = ขอไม่ได้ (ยกเลิกวันลาได้ตามเดิม) · ข้อความแจ้งหัวหน้างาน / ผู้ขอ ส่งจากหน้าเว็บ (msgSend) */
function leaveMine_(cfg, u, src, who) {
  const me = [u.username, u.me, u.email].map(x => String(x || '').trim().toLowerCase()).filter(String);
  const list = src === 'mp' ? cfg.staff : src === 'ro' ? cfg.doctors : cfg.crew;
  const p = (Array.isArray(list) ? list : []).filter(x => x && (src === 'rtt' ? nameKey_(x.name) === nameKey_(who) : String(x.code || '').toUpperCase() === String(who).toUpperCase()))[0];
  const acc = p ? [p.user, p.email].map(x => String(x || '').trim().toLowerCase()).filter(String) : [];
  return acc.some(a => me.indexOf(a) >= 0);
}
function leaveEditor_(token, src, who, team) {
  try {
    if (src === 'ro') dqLeaveUser_(token, who); else requireEdit_(token, src === 'mp' ? EDIT_VIEWS.leaves : /nurse|พยาบาล/i.test(String(team || '')) ? EDIT_VIEWS.nurse : EDIT_VIEWS.jobs);   // 212: วันลา Nurse (ตำแหน่ง Nurse ในรายชื่อบุคลากร) = สิทธิ์บันทึกแถบ Nurse
    return true;
  } catch (e) { return false; }
}
const leaveHeadSet_ = (cfg, team) => { const lv = cfg.leave && typeof cfg.leave === 'object' ? cfg.leave : {}, h = lv.heads && typeof lv.heads === 'object' ? lv.heads : {}; return !!String(h[team] || '').trim(); };
// อนุมัติแล้ว: ลบวันลา · mp = ชีต Leaves · ro = DocLeaves · rtt = วันลาในแบบฟอร์มภาระงาน (ทุกเดือนในช่วง · ประเภทเดียวกัน) · คืนเฉพาะ id / วันลา (ไม่ส่งภาระงานของคนอื่น)
function leaveDrop_(ss, src, key, who, from, to, type) {
  if (src === 'mp' || src === 'ro') {
    const t = src === 'mp' ? 'leaves' : 'dqLeave', x = openRow_(ss, t, null, key);
    if (x.row) delRow_(x.sh, x.row, x.header, x.vals);
    return { table: t, id: key, found: !!x.row };
  }
  const k = nameKey_(who), m0 = from.slice(0, 7), m1 = to.slice(0, 7), jobs = [];
  readTable_(ss, 'jobs').forEach(j => {
    if (nameKey_(j.who) !== k || String(j.ym) < m0 || String(j.ym) > m1) return;
    let ls;
    try { ls = JSON.parse(j.leaves || '[]'); } catch (e) { ls = []; }
    if (!Array.isArray(ls)) return;
    const keep = ls.filter(l => !(l && String(l.date || '') >= from && String(l.date || '') <= to && LTYPE_(l.type) === type));
    if (keep.length === ls.length) return;
    const x = openRow_(ss, 'jobs', null, String(j.id));
    if (!x.row) return;
    const set = { leaves: JSON.stringify(keep) };
    writeFields_(x.sh, x.row, x.header, TABLES.jobs.fields.filter(f => f[0] === 'leaves'), set, x.vals);
    jobs.push({ id: String(j.id), who: String(j.who || ''), ym: String(j.ym || ''), leaves: set.leaves });
  });
  return { table: 'jobs', jobs: jobs, found: jobs.length > 0 };
}
function leaveCancel(req, token) {
  req = req && typeof req === 'object' ? req : {};
  const isDate = v => /^\d{4}-\d{2}-\d{2}$/.test(v), cut = (v, n) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n);
  const act = ['ask', 'undo', 'ok', 'no'].indexOf(req.act) >= 0 ? req.act : '';
  const src = LVACK_SRC.indexOf(req.src) >= 0 ? req.src : '', key = cut(req.key, 200), who = cut(req.who, 120), from = cut(req.from, 10), to = cut(req.to, 10) || from, type = LTYPE_(req.type);
  if (!act) throw new Error('ไม่รู้จักคำสั่ง');
  if (!src || !key || !who) throw new Error('ไม่ได้ระบุวันลา');
  if (!isDate(from) || !isDate(to) || to < from) throw new Error('วันที่ลาไม่ถูกต้อง');
  const ss0 = ss_(), cfg = readConfig_(ss0) || {}, u = who_(token, ss0, cfg), head = act === 'ok' || act === 'no';
  // 205 (ข้อ 4): อนุมัติ / ไม่อนุมัติ / ถอนคำขอ = ตรวจสิทธิ์และลบวันลาจากคำขอที่เก็บไว้ (ผู้ลา ทีม วันที่) ไม่ใช่ค่าที่หน้าเว็บส่งมา
  // เดิมใช้ชื่อผู้ลาที่หน้าเว็บส่งมา = หัวหน้างานทีมหนึ่งส่งชื่อคนในทีมตัวเองแล้วอนุมัติคำขอของอีกทีมได้
  const check = (who, team, src) => {
    if (!team) throw new Error('ไม่พบผู้ลา ' + who + ' ในรายชื่อบุคลากร (ตั้งค่า → ทีม)');
    if (head && !leaveHeadOk_(cfg, u, team)) throw new Error('อนุมัติการยกเลิกวันลาได้เฉพาะหัวหน้างานหรือรักษาการแทนของทีม ' + team + ' ที่ตั้งไว้ (ตั้งค่า → ทีม)');
    if (!head && !leaveMine_(cfg, u, src, who) && !leaveEditor_(token, src, who, team)) throw new Error('ขอยกเลิกได้เฉพาะเจ้าของวันลา (หรือผู้ที่แก้วันลานี้ได้)');
  };
  const team = leaveTeam_(cfg, src, who);
  check(who, team, src);   // ค่าที่ส่งมา (ตรวจก่อนได้ล็อก) · คำขอที่มีอยู่แล้วตรวจซ้ำจากค่าที่เก็บไว้ในล็อก
  if (act === 'ask' && !leaveHeadSet_(cfg, team)) throw new Error('ทีม ' + team + ' ยังไม่ได้ตั้งหัวหน้างาน (ตั้งค่า → ทีม) · ยกเลิกวันลาได้ตามเดิมโดยไม่ต้องขออนุมัติ');
  const id = 'can|' + src + '|' + key, now = new Date().toISOString(), me = String(u.name || u.username || u.me || ''), acc = String(u.username || u.me || '');
  return withLock_(() => {
    const ss = ss_(), x = openRow_(ss, 'lvack', null, id), pend = !!x.row && !String(x.cur.dec || '');
    if (act === 'ask') {
      if (pend) throw new Error('ขอยกเลิกวันลานี้ไว้แล้ว · รอหัวหน้างานอนุมัติ');
      // 205 (ข้อ 4): วันลา MP / แพทย์ = แถวที่จะถูกลบเมื่ออนุมัติ (id = key) ต้องเป็นของผู้ลาที่ขอ
      if (src === 'mp' || src === 'ro') {
        const lv = openRow_(ss, src === 'mp' ? 'leaves' : 'dqLeave', null, key), owner = lv.row ? String((src === 'mp' ? lv.cur.mp : lv.cur.doc) || '').trim().toUpperCase() : '';
        if (!lv.row) throw new Error('ไม่พบวันลานี้ (อาจถูกลบไปแล้ว) โหลดหน้าใหม่');
        if (owner !== who.toUpperCase()) throw new Error('วันลานี้ไม่ใช่ของ ' + who + ' · โหลดหน้าใหม่แล้วลองอีกครั้ง');
      }
      return { row: saveRow_(x, TABLES.lvack.fields, { id: id, src: src, key: key, who: who, team: team, from: from, to: to, type: type, by: me, user: acc, at: now, reason: cut(req.reason, 300), ref: cut(req.ref, 200), dec: '', decBy: '', decAt: '' }) };
    }
    if (!pend) throw new Error('ไม่มีคำขอยกเลิกที่รออนุมัติ (อาจถูกถอนหรือพิจารณาไปแล้ว)');
    const c = x.cur, sWho = String(c.who || ''), sSrc = LVACK_SRC.indexOf(String(c.src)) >= 0 ? String(c.src) : src;
    check(sWho, leaveTeam_(cfg, sSrc, sWho) || String(c.team || ''), sSrc);
    const row = saveRow_(x, TABLES.lvack.fields, { dec: act === 'undo' ? 'wd' : act, decBy: me, decAt: now });
    return act === 'ok' ? { row: row, gone: leaveDrop_(ss, sSrc, String(c.key || key), sWho, String(c.from || ''), String(c.to || '') || String(c.from || ''), LTYPE_(c.type)) } : { row: row };
  });
}
// สถานะจากแถบ Consult / แจกงานแพทย์ (API 73 · ไม่ต้องใช้ PIN เหมือนไม่มาทำ CT): doc = ขอเอกสารเพิ่ม (ต้องมีรายละเอียด) · nort = ไม่ RT · '' = กลับไปรอลงนัด
// API 84: รับคืนจากแพทย์ (คอลัมน์ รับคืน ในแถบแจกงานแพทย์) · on = ติ๊ก / เอาติ๊กออก
function dqBack(id, on, token) {
  const u = requireEdit_(token, EDIT_VIEWS.dq);
  return withLock_(() => {
    const ss = ss_(), cfg = readConfig_(ss) || {}, x = openRow_(ss, 'dq', null, id);
    if (!x.row) throw new Error('ไม่พบรายการนี้ (อาจถูกลบไปแล้ว) โหลดหน้าใหม่แล้วลองอีกครั้ง');
    dqDeskCheck_(u, cfg, x.cur.desk);
    const set = on ? { back: dqNow_(), backBy: String(u.name || u.username || u.me || '') } : { back: '', backBy: '' };
    set.updated = dqNow_();
    writeFields_(x.sh, x.row, x.header, TABLES.dq.fields.filter(f => f[0] in set), set, x.vals);
    return Object.assign(x.cur, set);
  });
}
function dqMark(id, st, text, token) {
  const u = requireEdit_(token, EDIT_VIEWS.dq.concat(['consult']));
  const snap = text && typeof text === 'object' ? text.snap : null;   // API 226: text = { text, snap } เมื่อขอเอกสาร / ส่งกลับ
  if (text && typeof text === 'object') text = text.text;
  const got = st === 'got';   // API 184: ได้เอกสารแล้ว · ส่งกลับ = เหมือน '' และเก็บคำขอเดิมลง stOld (Code.gs รุ่นก่อนถือว่า got = '')
  st = st === 'doc' || st === 'nort' || st === 'notx' || st === 'hdr' ? st : '';   // API 188: notx = No Treatment · API 197: hdr = ใส่แร่อย่างเดียว
  text = got ? '' : dqCut_(text, 500);
  if (st === 'doc' && !text) throw new Error('กรอกเอกสารที่ขอเพิ่ม');
  return withLock_(() => {
    const ss = ss_(), x = openRow_(ss, 'dq', null, id);
    if (!x.row) throw new Error('ไม่พบรายการนี้ (อาจถูกลบไปแล้ว) โหลดหน้าใหม่แล้วลองอีกครั้ง');
    const cur = x.cur;
    const set = { st: st, stNote: text, stBy: String(u.name || u.username || u.me || ''), stAt: dqNow_(), stCm: '', updated: dqNow_() };
    if (String(cur.nurse || '') && (st !== String(cur.st || '') || text !== String(cur.stNote || ''))) { set.nurse = ''; set.nurseBy = ''; }   // API 208   // API 180: ขอใหม่ / ส่งกลับ = ล้างโน้ตของคำขอเดิม (ยังอยู่ในประวัติ)
    if (got && cur.st === 'doc' && String(cur.stNote || '').trim()) set.stOld = dqStOld_(cur, u);
    // API 226: ล้างการยืนยัน / ลบคำขอเอกสาร = ฉบับนั้นมีป้ายยกเลิก · ขอเอกสาร = เก็บฉบับใหม่ (Call center)
    let ver = String(cur.soVer || '');
    if (set.nurse === '') ver = soVerOff_(cur, 'ok', R8_WHO_(u));
    if (cur.st === 'doc' && !got && st !== 'doc') ver = soVerOff_(Object.assign({}, cur, { soVer: ver }), 'doc', R8_WHO_(u));
    // ส่งกลับ (got) ของคำขอที่ยังไม่มีสำเนา (ขอก่อนรุ่นนี้) = เก็บจาก snap ก่อนส่งกลับ
    if (got && cur.st === 'doc' && snap && !String(cur.desk || '') && !soVerList_(ver).some(d => d.k === 'doc' && !d.off && d.at === String(cur.stAt || ''))) ver = soVerAdd_(Object.assign({}, cur, { soVer: ver }), 'doc', snap, String(cur.stBy || ''), String(cur.stAt || ''));
    if (st === 'doc' && snap && !String(cur.desk || '')) ver = soVerAdd_(Object.assign({}, cur, set, { soVer: ver }), 'doc', snap, R8_WHO_(u), set.stAt);
    if (ver !== String(cur.soVer || '')) set.soVer = ver;
    writeFields_(x.sh, x.row, x.header, TABLES.dq.fields.filter(f => f[0] in set), set, x.vals);
    return Object.assign(cur, set);
  });
}
// API 184: คำขอเอกสารที่ได้เอกสารแล้ว → stOld (JSON) · เก็บ 5 รายการล่าสุด · t = เอกสารที่ขอ · by / at = ผู้ขอ / เวลาที่ขอ · gBy / gAt = ผู้ส่งกลับ / เวลา
function dqStOld_(cur, u) {
  let a = [];
  try { const v = JSON.parse(String(cur.stOld || '') || '[]'); if (Array.isArray(v)) a = v.filter(d => d && typeof d === 'object' && d.t); } catch (e) { a = []; }
  const n = a.reduce((m, d, i) => Math.max(m, +d.n || i + 1), 0) + 1;   // API 191: ครั้งที่ส่งกลับ (นับต่อจากรายการเดิม · รายการก่อน API 191 = ลำดับในรายการ)
  a.push({ t: String(cur.stNote || '').trim().slice(0, 500), by: String(cur.stBy || '').slice(0, 120), at: String(cur.stAt || '').slice(0, 40), gBy: R8_WHO_(u), gAt: dqNow_(), n: n });
  a = a.slice(-5);
  let s = JSON.stringify(a);
  while (s.length > 4000 && a.length > 1) { a.shift(); s = JSON.stringify(a); }
  return s;
}
/**
 * API 180 (8 ธ.ค.): รอเอกสาร · โน้ต / คอมเมนต์ของคำขอเอกสาร
 * side ex = ห้องตรวจ → รอเอกสาร (สิทธิ์บันทึกในห้องตรวจ หรือแจกงานแพทย์) · side dq = แจกงานแพทย์ → รอเอกสารเพิ่มเติม (สิทธิ์แจกงานแพทย์ + แถบย่อยของรายการ)
 * act: add { text } · edit { cid, text } · del { cid } (แก้ / ลบได้เฉพาะข้อความของฝั่งตัวเอง) · req { text } = แก้เอกสารที่ขอ (ฝั่งห้องตรวจ)
 * ใช้ได้เฉพาะรายการที่ยังรอเอกสาร (st = doc) · คืนรายการหลังบันทึก
 */
const DQ_CM_MAX_ = 50;
function dqCmList_(v) {
  try { const a = JSON.parse(String(v || '') || '[]'); return Array.isArray(a) ? a.filter(c => c && typeof c === 'object' && c.id) : []; } catch (e) { return []; }
}
function dqDocNote(id, side, act, data, token) {
  side = side === 'dq' ? 'dq' : 'ex';
  const u = requireEdit_(token, side === 'dq' ? EDIT_VIEWS.dq : EDIT_VIEWS.dq.concat(['consult']));
  act = String(act || '');
  if (['add', 'edit', 'del', 'req'].indexOf(act) < 0) throw new Error('คำสั่งไม่ถูกต้อง');
  data = data && typeof data === 'object' ? data : {};
  const text = dqCut_(data.text, 500), cid = dqCut_(data.cid, 40);
  if (act === 'req' && side !== 'ex') throw new Error('แก้เอกสารที่ขอได้จากแถบห้องตรวจ');
  if (act !== 'del' && !text) throw new Error(act === 'req' ? 'กรอกเอกสารที่ขอเพิ่ม' : 'พิมพ์ข้อความก่อนบันทึก');
  if ((act === 'edit' || act === 'del') && !cid) throw new Error('ไม่พบข้อความนี้');
  return withLock_(() => {
    const ss = ss_(), x = openRow_(ss, 'dq', null, dqCut_(id, 80));
    if (!x.row) throw new Error('ไม่พบรายการนี้ (อาจถูกลบไปแล้ว) โหลดหน้าใหม่แล้วลองอีกครั้ง');
    if (String(x.cur.st || '') !== 'doc') throw new Error('รายการนี้ไม่ได้รอเอกสารแล้ว (อาจส่งกลับไปแล้ว) โหลดหน้าใหม่แล้วลองอีกครั้ง');
    if (side === 'dq') dqDeskCheck_(u, readConfig_(ss) || {}, x.cur.desk);
    const who = R8_WHO_(u), now = dqNow_(), set = { updated: now };
    if (act === 'req') {
      set.stNote = text;
      const vs = soVerList_(x.cur.soVer), v = vs.filter(d => d.k === 'doc' && !d.off).pop(), q = v && (v.req || []).filter(d => d.wait).pop();   // API 226: แก้เอกสารที่ขอ = แก้ในฉบับขอเอกสารด้วย
      if (q) { q.t = text; set.soVer = soVerStr_(vs); }
    }
    else {
      const cm = dqCmList_(x.cur.stCm), i = cid ? cm.findIndex(c => String(c.id) === cid) : -1;
      if (act === 'add') {
        if (cm.length >= DQ_CM_MAX_) throw new Error('โน้ตครบ ' + DQ_CM_MAX_ + ' ข้อความแล้ว · ลบข้อความเก่าก่อน');
        cm.push({ id: 'c' + Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36), side: side, by: who, at: now, text: text });
      } else {
        if (i < 0) throw new Error('ไม่พบข้อความนี้ (อาจถูกลบไปแล้ว) โหลดหน้าใหม่แล้วลองอีกครั้ง');
        if (String(cm[i].side) !== side) throw new Error('แก้ / ลบได้เฉพาะข้อความของฝั่งตัวเอง');
        if (act === 'del') cm.splice(i, 1);
        else Object.assign(cm[i], { text: text, ed: now, edBy: who });
      }
      set.stCm = cm.length ? JSON.stringify(cm) : '';
      if (set.stCm.length > 20000) throw new Error('โน้ตรวมยาวเกินไป · ลบข้อความเก่าก่อน');
    }
    writeFields_(x.sh, x.row, x.header, TABLES.dq.fields.filter(f => f[0] in set), set, x.vals);
    return Object.assign(x.cur, set);
  });
}
function dqLeaveRemove(id, pin, token) {
  // Code.gs 2026-12-05.1: ตรวจสิทธิ์และ PIN ก่อนค้นรายการ · เดิมค้นก่อน ผู้ที่ไม่มีสิทธิ์ (รวมผู้ที่ไม่ได้เข้าสู่ระบบ) จึงรู้ได้ว่ารหัสวันลานั้นมีอยู่หรือไม่ (ลบไม่ได้)
  pinChange_(dqLeaveUser_(token, '', true), pin, true);
  const cur = readTable_(ss_(), 'dqLeave').filter(x => x.id === String(id))[0];
  if (!cur) return false;
  dqLeaveUser_(token, cur.doc);
  return withLock_(() => {
    const sh = tableSheet_(ss_(), 'dqLeave'), row = findRow_(sh, headerOf_(sh).indexOf('id') + 1, id);
    if (row) delRow_(sh, row);
    return !!row;
  });
}
/*
 * คิวแจกงานแพทย์ (โค้ดชุดเดียวกับ dqPick ใน index.html · ใช้แค่ HN และชื่อ)
 * o = { docs: รหัสแพทย์ตามลำดับคิว, leaves: [{ doc, from, to, kind, assign }], rows: [{ doc, how, date, created }] (แจกแล้ว),
 *       skips: { 'YYYY-MM': { รหัส: n } }, pointer: { code, at } | null, payback: คืนคิวสูงสุดต่อคนต่อรอบ (0 = ไม่จำกัด), date: วันที่แจก ('' = ไม่ดูวันลา), ym: หักคิวรายเดือนนับถึงเดือนนี้,
 *       days: { วันในสัปดาห์ 0–6: [รหัสที่ไม่แจกวันนั้น] }, bonus: [{ code, n, at }] (คิวชดเชย) }
 * - วนตามลำดับแพทย์ · เลือกเอง (how = manual): คิวไม่ขยับ คนที่ได้ถูกข้าม 1 ครั้งเมื่อคิววนมาถึง · หักคิวรายเดือน: ข้ามตามจำนวนครั้ง (ใช้ไม่หมดยกไปเดือนถัดไป)
 * - ถึงคิวแพทย์ที่ลา: แพทย์ที่ไม่ลารับแทน (คนที่ติดค้างน้อยที่สุด ถัดจากคนลา) และติดคิวไว้ · คิววนถึงคนที่รับแทนเมื่อแพทย์ที่ลากลับมาแล้ว = คืนคิวให้แพทย์ที่ลา (ลาไม่เสียคิว)
 * - วันที่ไม่แจกแพทย์คนนั้น (days · ตั้งค่า) = เหมือนลา: คนอื่นรับแทน แล้วคืนคิวในวันอื่น (ไม่เสียคิว)
 * - คิวชดเชย (bonus · ตั้งค่า): แพทย์คนนั้นได้คิวแทรกเพิ่ม n คิว ตั้งแต่เวลา at (ไม่เกินจำนวนคืนคิวต่อรอบ) เช่น กลับจากลาก่อนเริ่มใช้ระบบ
 * - แจกแล้วไม่ตรงคิว (เช่น ลงวันลาย้อนหลัง): คิวไม่ขยับ คนที่ได้ถูกข้ามเมื่อคิววนมาถึง (เหมือนเลือกเอง) · ดึงจากรายงาน HIS (how = import) และเคส Emergency (how = emer · แพทย์เวร S1) = ไม่นับในคิว
 * คืนรหัสแพทย์ที่ได้เคสถัดไป ('' = ไม่มีใครรับได้) · trace: log (ผลของแต่ละรายการ), credit (รอหักคิว), owe (ค้างคืนคิว), next, ahead(k, d, rest) (ถัดไป k เคส: เคสแรกวันที่ d ที่เหลือวันที่ rest · '' = ไม่ดูวันลา)
 */
function dqPick_(o, trace) {
  const docs = o.docs || [], n = docs.length, idx = c => docs.indexOf(c);
  const offDay = (c, d) => { const l = o.days && o.days[new Date(d + 'T00:00:00Z').getUTCDay()]; return Array.isArray(l) && l.indexOf(c) >= 0; };
  // ลาปกติ (และวันที่ไม่แจกตามวัน): แพทย์คนอื่นรับแทน แล้วคืนคิวเมื่อกลับมา · ลายาว (kind = long): ไม่แจก คิวที่ถึงระหว่างนั้นเสียไป ไม่ชดเชย
  // ลายาว แจกงานตั้งแต่ (assign): รับเคสได้ตั้งแต่วันนั้น (ก่อนกลับมาได้) · ไม่ระบุ = หลังวันลาวันสุดท้าย
  const away = (c, d) => !!d && (offDay(c, d) || (o.leaves || []).some(l => l.doc === c && l.kind !== 'long' && l.kind !== 'off' && l.from <= d && d <= (l.to || l.from)));
  const longOff = (c, d) => !!d && (o.leaves || []).some(l => l.doc === c && (l.kind === 'long' || l.kind === 'off') && l.from <= d && (l.assign ? d < l.assign : d <= (l.to || l.from)));
  const lim = Math.max(0, Math.floor(+o.payback) || 0);
  const copy = s => ({ pos: s.pos, credit: Object.assign({}, s.credit), owe: s.owe.slice(), paid: Object.assign({}, s.paid) });
  // หนึ่งเคสวันที่ d (แก้ s): { code, owner: เจ้าของคิว, kind: own | cover (รับแทนคนลา) | repay (คืนคิว), skipped: ข้ามเพราะหักคิว } · ไม่มีใครรับได้ = null
  const walk = (s, d) => {
    let limit = n;
    Object.keys(s.credit).forEach(k => { limit += n * Math.max(0, s.credit[k] || 0); });
    const skipped = [];
    for (let k = 0; k < limit; k++) {
      const at = s.pos + k, x = docs[at % n], r = Math.floor(at / n);
      if (longOff(x, d)) continue;   // ลายาว: คิวนี้เสียไป (หักคิวที่รออยู่เก็บไว้จนกลับมา)
      if (s.credit[x] > 0) { s.credit[x]--; skipped.push(x); continue; }
      if (away(x, d)) {
        // คนรับแทน: แพทย์ที่ไม่ลาที่ติดค้างน้อยที่สุด (รับแทนอยู่ + รอหักคิว) ถัดจากคนลาตามลำดับ (ไม่ให้คนเดียวรับแทนทั้งหมด)
        let y = '', best = 0;
        for (let j = 1; j < n; j++) {
          const c = docs[(at + j) % n];
          if (away(c, d) || longOff(c, d)) continue;
          let load = Math.max(0, s.credit[c] || 0);
          s.owe.forEach(e => { if (e.by === c) load++; });
          if (!y || load < best) { y = c; best = load; }
        }
        if (!y) return null;
        s.pos = at + 1;
        s.owe.push({ by: y, to: x });
        return { code: y, owner: x, kind: 'cover', skipped: skipped };
      }
      let w = -1;
      for (let j = 0; j < s.owe.length && w < 0; j++) {
        const e = s.owe[j], pd = s.paid[e.to];
        if (e.by === x && idx(e.to) >= 0 && !away(e.to, d) && !longOff(e.to, d) && (!lim || !pd || pd.r !== r || pd.n < lim)) w = j;
      }
      s.pos = at + 1;
      if (w < 0) return { code: x, owner: x, kind: 'own', skipped: skipped };
      const e = s.owe.splice(w, 1)[0], pd = s.paid[e.to];
      s.paid[e.to] = { r: r, n: pd && pd.r === r ? pd.n + 1 : 1 };
      return { code: e.to, owner: x, kind: 'repay', skipped: skipped };
    }
    return null;
  };
  let st = { pos: 0, credit: {}, owe: [], paid: {} };
  const log = [], pointer = o.pointer && idx(o.pointer.code) >= 0 ? o.pointer : null;
  let pointerDone = !pointer;
  const setPointer = () => { st.pos = (Math.floor(st.pos / n) + 1) * n + idx(pointer.code); pointerDone = true; };
  const ym = String(o.ym || o.date || '').slice(0, 7);
  const skipDays = n ? Object.keys(o.skips || {}).filter(m => m <= ym).map(m => ({ created: m + '-01', skip: o.skips[m] })) : [];
  const bonus = n ? (o.bonus || []).filter(b => b && b.at && idx(b.code) >= 0).map(b => ({ created: String(b.at), bonus: b })) : [];
  const list = (n ? o.rows || [] : []).concat(skipDays, bonus).sort((a, b) => (a.created < b.created ? -1 : a.created > b.created ? 1 : 0));
  list.forEach(c => {
    if (!pointerDone && c.created >= pointer.at) setPointer();
    if (c.skip) {
      Object.keys(c.skip).forEach(code => { const m = Math.min(50, Math.max(0, Math.floor(+c.skip[code]) || 0)); if (m && idx(code) >= 0) st.credit[code] = (st.credit[code] || 0) + m; });
      return;
    }
    if (c.bonus) {   // คิวชดเชย: แพทย์คนอื่นผลัดกันคืนให้ (ถัดจากคนนั้นตามลำดับ) ไม่ใช่คนเดียว
      const t = idx(c.bonus.code), m = Math.min(50, Math.max(0, Math.floor(+c.bonus.n) || 0));
      for (let i = 0; n > 1 && i < m; i++) st.owe.push({ by: docs[(t + 1 + (i % (n - 1))) % n], to: c.bonus.code });
      return;
    }
    if (c.how === 'import' || c.how === 'emer' || c.how === 'owner') { log.push({ row: c, kind: c.how }); return; }   // ดึงจากรายงาน HIS · Emergency (แพทย์เวร S1) · เจ้าของไข้เดิม: ไม่นับในคิว
    if (idx(c.doc) < 0) { log.push({ row: c, kind: 'out' }); return; }   // แพทย์ที่ไม่อยู่ในคิว
    if (c.how === 'manual') { st.credit[c.doc] = (st.credit[c.doc] || 0) + 1; log.push({ row: c, kind: 'manual' }); return; }
    const s = copy(st), res = walk(s, c.date);
    if (res && res.code === c.doc) { st = s; log.push({ row: c, kind: res.kind, owner: res.owner, skipped: res.skipped }); return; }
    st.credit[c.doc] = (st.credit[c.doc] || 0) + 1;
    log.push({ row: c, kind: 'early', owner: res ? res.code : '' });
  });
  if (!pointerDone && n) setPointer();
  const next = n ? walk(copy(st), o.date) : null;
  if (trace) {
    trace.log = log;
    trace.credit = Object.assign({}, st.credit);
    trace.owe = st.owe.slice();
    trace.next = next;
    trace.ahead = (k, d, rest) => { const s = copy(st), out = []; for (let i = 0; i < k; i++) { const r = walk(s, (i && rest !== undefined ? rest : d) || ''); if (!r) break; out.push(r); } return out; };
  }
  return next ? next.code : '';
}

/**
 * แถบ RTT/RA Jobs: บันทึกภาระงานของเดือน (ของตัวเอง · แอดมินบันทึกแทนได้) ยืนยันด้วยรหัส PIN (ตั้งค่า → รหัส PIN: RTT/RA Jobs)
 * rec = { ym: 'YYYY-MM', who: ชื่อ-สกุล (ตรงกับชื่อในผู้ปฏิบัติงานประจำวัน), kind: 'rtt' | 'ra', prof, cells, leaves (JSON) } · คืนรายการหลังบันทึก
 */
const JOB_KINDS = ['rtt', 'ra', 'ns'];   // 212: ns = วันลา Nurse (แถวที่มีแต่วันลา)
// ชื่อเทียบกัน: ไม่สนคำนำหน้าและช่องว่าง (เหมือน nameKey ในหน้าเว็บ)
// 2026-11-23.2: ไม่สนคำนำหน้า (ซ้อนกันได้ เช่น ผศ.นพ.) ช่องว่าง และตัวอักษรที่มองไม่เห็น · เหมือน nmKey ของหน้าเว็บ 2026-11-22.18
const NM_TITLE_ = /^(?:ว่าที่\s*(?:ร้อยตรี|ร\.\s*ต\.)(?:\s*หญิง)?|นายแพทย์|แพทย์หญิง|ทันตแพทย์หญิง|ทันตแพทย์|เภสัชกรหญิง|เภสัชกร|นางสาว|นาง|นาย|ทพญ\.|ทพ\.|ภญ\.|ภก\.|นพ\.|พญ\.|น\.ส\.|นส\.|ด\.ช\.|ด\.ญ\.|ผศ\.|รศ\.|ศ\.|ดร\.|(?:mrs|mr|ms|dr)\.|(?:mrs|mr|ms|miss|dr)\s)/i;
const nameKey_ = v => {
  let x = String(v == null ? '' : v).replace(/[\u200b-\u200d\u2060\ufeff]/g, '').trim();
  for (let i = 0; i < 4; i++) { const y = x.replace(NM_TITLE_, '').trim(); if (y === x) break; x = y; }
  return x.replace(/\s+/g, '').toLowerCase();
};
// id แถวภาระงาน (Jobs): แบบเดิม (ก่อน 2026-11-23.2) ไม่เปลี่ยน · แถวที่บันทึกไว้แล้วหาเจอเหมือนเดิม
const jobRowKey_ = v => String(v == null ? '' : v).trim().replace(/^(นางสาว|นาง|นาย|น\.ส\.|ดร\.|นพ\.|พญ\.)/, '').replace(/\s+/g, '').toLowerCase();
function jobsSave(rec, pin, token) {
  rec = rec && typeof rec === 'object' ? rec : {};
  const u = requireEdit_(token, String(rec.kind || '') === 'ns' ? EDIT_VIEWS.nurse : EDIT_VIEWS.jobs);   // 212: วันลา Nurse = สิทธิ์บันทึกแถบ Nurse
  const cut = (v, n) => String(v == null ? '' : v).trim().slice(0, n);
  const ym = cut(rec.ym, 7), who = cut(rec.who, 120), kind = cut(rec.kind, 10);
  if (!/^\d{4}-\d{2}$/.test(ym)) throw new Error('เดือนไม่ถูกต้อง');
  if (!nameKey_(who)) throw new Error('ไม่มีชื่อผู้ปฏิบัติงาน');
  if (JOB_KINDS.indexOf(kind) < 0) throw new Error('แบบฟอร์มไม่ถูกต้อง');
  const own = u.via === 'lpch' && jobNames_(u, readConfig_(ss_()) || {}).indexOf(nameKey_(who)) >= 0;
  if (!own && !u.isAdmin) throw new Error('บันทึกได้เฉพาะภาระงานของตัวเอง (แอดมินบันทึกแทนได้)');
  const json = (v, isArr, max) => {
    const t = String(v == null ? '' : v);
    if (!t) return '';
    if (t.length > max) throw new Error('ข้อมูลภาระงานยาวเกินไป');
    let o;
    try { o = JSON.parse(t); } catch (e) { throw new Error('ข้อมูลภาระงานไม่ถูกต้อง'); }
    if (isArr ? !Array.isArray(o) : !o || typeof o !== 'object' || Array.isArray(o)) throw new Error('ข้อมูลภาระงานไม่ถูกต้อง');
    return JSON.stringify(o);
  };
  const ns = kind === 'ns', cells = ns ? '' : json(rec.cells, false, 45000), leaves = json(rec.leaves, true, 5000), prof = ns ? '' : json(rec.prof, false, 2000);   // 212: วันลา Nurse ไม่มีภาระงาน
  return withLock_(() => {
    const ss = ss_(), id = jobRowKey_(who) + '|' + ym, x = openRow_(ss, 'jobs', null, id), row = x.row;
    const old = row ? x.cur : null;
    if (old && (String(old.kind || '') === 'ns') !== ns) throw new Error(ns ? 'ชื่อนี้มีภาระงาน RTT/RA ในเดือนนี้ · ลงวันลาที่แถบ RTT/RA Jobs' : 'ชื่อนี้ลงวันลาไว้ที่แถบ Nurse ในเดือนนี้');
    pinChange_(u, pin, !!row);
    const set = { id: id, ym: ym, who: who, user: own ? String(u.username || '') : (old && old.user) || cut(rec.user, 80), kind: kind, prof: prof, cells: cells, leaves: leaves,
      by: String(u.name || u.username || u.me || ''), updated: new Date().toISOString() };
    // 204: _base = ค่าตอนเริ่มแก้ · รวมรายช่อง (หัวหน้าทีม / แอดมินแก้แทนพร้อมเจ้าของ = ช่องที่อีกคนแก้ไม่หาย)
    const b = old && rec._base && typeof rec._base === 'object' && !Array.isArray(rec._base) ? rec._base : null;
    if (b) ['cells', 'leaves', 'prof'].forEach(k => { set[k] = jobMix_(old[k], set[k], b[k]); });
    return saveRow_(x, TABLES.jobs.fields, set);
  });
}
// 204: ค่า JSON ของแถวภาระงาน รวมแบบ 3 ทาง (cfgMerge_) · อ่านไม่ได้ = ค่าของหน้านี้
function jobMix_(cur, mine, base) {
  const P = t => { const s = String(t == null ? '' : t); if (!s) return null; try { return JSON.parse(s); } catch (e) { return undefined; } };
  const c = P(cur), m = P(mine), b = P(base);
  if (c === undefined || m === undefined || b === undefined) return mine;
  const v = cfgMerge_(c, m, b);
  return v == null ? '' : JSON.stringify(v);
}
// ภาระงานที่ส่งให้หน้าเว็บ: 13 เดือนล่าสุด · ของตัวเอง (ชื่อตรงกับบัญชี LPCH) · แอดมินและบัญชี Google ได้ทุกคน
function jobsFor_(ss, user, cfg) {
  const d = new Date(Date.now() - 400 * 864e5), from = Utilities.formatDate(d, tz_(ss), 'yyyy-MM');
  const all = readTable_(ss, 'jobs').filter(x => String(x.id).split('|')[1] >= from);
  if (user.via === 'google' || user.isAdmin || crewHead_(ss, cfg || readConfig_(ss) || {}, user)) return all;   // API 91: หัวหน้าทีม RTT / RA
  const mine = jobNames_(user, cfg || readConfig_(ss) || {});
  return all.filter(x => mine.indexOf(nameKey_(x.who)) >= 0);
}
// ชื่อของผู้ใช้ในแถบ RTT/RA Jobs: ชื่อใน LPCH และชื่อใน ตั้งค่า → RTT, RA และบุคลากรอื่น ที่เชื่อมบัญชี LPCH นี้ไว้ (เทียบแบบไม่สนคำนำหน้า)
function jobNames_(user, cfg) {
  const out = [nameBound_(lpName_(user), user) ? nameKey_(lpName_(user)) : ''], uname = String(user.username || '').toLowerCase();   // 205 (ข้อ 5): ชื่อในบัญชีที่ผูกกับบัญชีอื่นไว้แล้ว = ไม่ใช่ของบัญชีนี้
  (Array.isArray(cfg.crew) ? cfg.crew : []).forEach(x => { if (x && uname && String(x.user || '').toLowerCase() === uname && nameKey_(x.name)) out.push(nameKey_(x.name)); });
  return out.filter(Boolean);
}

// ตำแหน่งใน LPCH ที่เป็น RTT / RA (ตั้งค่า → ตารางวันฉาย · config.dutyRoles)
function dutyRoles_(cfg) {
  const r = cfg && cfg.dutyRoles && typeof cfg.dutyRoles === 'object' ? cfg.dutyRoles : {};
  const list = (v, d) => (Array.isArray(v) ? v.map(x => String(x).trim()).filter(Boolean) : d);
  return { rtt: list(r.rtt, ['RTT']), ra: list(r.ra, ['RA']) };
}

// เก็บรายชื่อ RTT / RA ล่าสุดที่ดึงจาก LPCH ได้ (Script property DUTY_MEMBERS) ไว้ใช้ตอนที่ LPCH ไม่ให้ดึงด้วยบัญชีนั้น
function keepDutyMembers_(users) {
  try {
    const roles = dutyRoles_(readConfig_(ss_()) || {}), want = roles.rtt.concat(roles.ra);
    let keep = users.filter(x => want.indexOf(x.role) >= 0).map(x => ({ username: x.username, name: x.name, role: x.role }));
    let text = JSON.stringify({ at: new Date().toISOString(), users: keep });
    while (text.length > 8500 && keep.length) { keep = keep.slice(0, Math.floor(keep.length * 0.8)); text = JSON.stringify({ at: new Date().toISOString(), users: keep }); }
    PropertiesService.getScriptProperties().setProperty('DUTY_MEMBERS', text);
  } catch (e) { /* เก็บไม่ได้: ครั้งหน้าดึงใหม่ */ }
}

/**
 * รายชื่อให้เลือกผู้ปฏิบัติงานประจำวัน: สมาชิก LPCH RO Workspace ที่ตำแหน่งตรงกับ RTT / RA ใน ตั้งค่า (ไม่ส่งตำแหน่งอื่น)
 * ดึงจาก LPCH ด้วยบัญชีที่เข้าระบบ · ดึงไม่ได้ (LPCH ไม่ให้ หรือเปิดจากเมนูในชีต) ใช้รายชื่อล่าสุดที่เคยดึงได้ · { rtt, ra, at, live, why }
 */
function dutyMembers(token) {
  const u = requireEdit_(token, EDIT_VIEWS.course.concat(EDIT_VIEWS.ctsim));
  const roles = dutyRoles_(readConfig_(ss_()) || {});
  let users = null, why = '';
  if (u.via === 'lpch') {
    try {
      const out = lpchCall_({ action: 'directory', token: String(token) });
      users = (Array.isArray(out.users) ? out.users : []).map(x => ({ username: String(x.username || ''), name: String(x.fullName || x.username || ''), role: String(x.role || '') })).filter(x => x.username);
      keepDutyMembers_(users);
    } catch (e) { why = e.message; }
  } else why = 'บัญชี Google ดึงรายชื่อจาก LPCH ไม่ได้';
  let at = new Date().toISOString();
  if (!users) {
    let kept = null;
    try { kept = JSON.parse(PropertiesService.getScriptProperties().getProperty('DUTY_MEMBERS') || 'null'); } catch (e) { kept = null; }
    users = kept && Array.isArray(kept.users) ? kept.users : [];
    at = kept ? String(kept.at || '') : '';
  }
  const pick = list => users.filter(x => list.indexOf(x.role) >= 0).map(x => ({ username: x.username, name: x.name, role: x.role }));
  return { rtt: pick(roles.rtt), ra: pick(roles.ra), at: at, live: !why, why: why };
}

/* ---------- สถิติ Brachytherapy จากระบบนัด Brachytherapy (อ่าน Google Sheet ของระบบนั้นโดยตรง) ---------- */
// ตั้งค่า → Brachytherapy (config.brachySync): { on, src: '' = ชีตของระบบนัดเดิม | 'internal' = แถบนัดคิวใส่แร่ของระบบนี้, url = ลิงก์ชีตของระบบนัด, sheet = แท็บ, map = { คีย์: หัวคอลัมน์ }, count: 'all' | 'done', from: 'yyyy-MM-dd' }
// นัดหนึ่งครั้ง (ไม่ยกเลิก · count 'done' = เฉพาะ "มาตามนัด") = กิจกรรม Brachy ของผู้วางแผน (MP) + RC ของคน RC (HN ชื่อ วันนัด)
// เทคนิค Interstitial needle / เสียบเข็ม = Brachy เสียบเข็ม · MP / RC ในระบบนัดเป็นรหัส ชื่อผู้ใช้ อีเมล หรือชื่อ-สกุล (ตั้งค่า → ทีมนักฟิสิกส์)
// รายการที่ดึงมามี src = brachy:<รหัสนัด>:plan|rc · ต้นทางแก้ = แก้ตาม · ยกเลิกหรือหายไป = ลบ · มีรายการที่บันทึกเอง (วัน HN คน ประเภทเดียวกัน) = ไม่เพิ่มซ้ำ
// ดึงเมื่อ: หน้าเว็บเปิดและดึงครั้งล่าสุดเกิน BRACHY_EVERY_MIN นาที (brachyPull) · ปุ่มดึงตอนนี้ (แอดมิน) · ตัวตั้งเวลาของ Apps Script ที่เจ้าของสร้างเอง (brachyTick)
const BRACHY_ST_DONE = 'มาตามนัด', BRACHY_ST_CANCEL = 'ยกเลิก';
const BRACHY_EVERY_MIN = 10;
const BRACHY_KEYS = {
  id: ['apptid', 'appointmentid', 'appt', 'id', 'รหัสนัด', 'เลขนัด', 'เลขที่นัด', 'รหัสนัดหมาย', 'ไอดี'],
  date: ['date', 'วันที่', 'วันนัด', 'วันที่นัด', 'นัดวันที่', 'apptdate', 'appointmentdate'],
  hn: ['hn'],
  name: ['name', 'ชื่อ', 'ชื่อสกุล', 'ชื่อผู้ป่วย', 'ชื่อสกุลผู้ป่วย', 'ผู้ป่วย', 'patient', 'patientname', 'fullname'],
  technique: ['technique', 'เทคนิค', 'tech', 'รูปแบบการใส่', 'รูปแบบการใส่แร่', 'การใส่', 'การใส่แร่', 'ชนิดการใส่', 'รูปแบบ', 'applicator', 'applicatortype', 'insertion', 'insertiontype', 'วิธี', 'method', 'type', 'ชนิด'],
  mp: ['mp', 'ผู้วางแผน', 'วางแผน', 'planner', 'plannedby', 'planby', 'physicist', 'นักฟิสิกส์', 'นักฟิสิกส์การแพทย์', 'mpวางแผน'],
  rc: ['rc', 'ผู้ตรวจ', 'checker', 'mprc'],
  status: ['status', 'สถานะ'],
  fx: ['fx', 'fraction', 'ครั้งที่', 'fxที่', 'fractionที่'],
  totalFx: ['totalfx', 'fxทั้งหมด', 'จำนวนครั้ง', 'จำนวนfx', 'totalfraction', 'จำนวนfraction'],
};
// ต้องมี: วันที่ HN MP · ไม่มีรหัสนัด = ใช้ HN + วันที่ + Fx แทน (เลื่อนวันนัด = ลบรายการเดิม เพิ่มรายการใหม่)
const BRACHY_NEED = ['date', 'hn', 'mp'];
// รูปแบบการใส่ / เทคนิคที่เป็นเสียบเข็ม (Interstitial needle · เสียบเข็ม · รหัส I ของระบบนัด) = Brachy เสียบเข็ม
const BRACHY_NEEDLE = /interstitial|needle|เข็ม|^i$/i;
const BRACHY_LABEL = { id: 'รหัสนัด', date: 'วันที่', hn: 'HN', mp: 'MP (ผู้วางแผน)' };
const brachyNorm_ = v => String(v || '').toLowerCase().replace(/[\s_.\-:]+/g, '');
// หัวคอลัมน์ → คำที่ใช้เทียบ: ทั้งชื่อ · ส่วนนอกวงเล็บ · ส่วนในวงเล็บ (เช่น "MP (ผู้วางแผน)" = mp, ผู้วางแผน)
function brachyHeadKeys_(h) {
  const t = String(h || ''), out = [t, t.replace(/\(.*?\)/g, '')];
  (t.match(/\(([^)]*)\)/g) || []).forEach(x => out.push(x.slice(1, -1)));
  return out.map(brachyNorm_).filter(Boolean);
}

// เปิดชีตของระบบอื่นจากลิงก์ในตั้งค่า (what = ชื่อระบบในข้อความ · ชื่ออังกฤษเว้นวรรคหน้า)
function extBook_(s, what) {
  what = /^[A-Za-z]/.test(what) ? ' ' + what : what;
  const raw = String((s && s.url) || '').trim();
  const m = /\/d\/([\w-]{20,})/.exec(raw) || /^([\w-]{20,})$/.exec(raw);
  if (!m) throw new Error(raw ? 'ลิงก์ชีตของ' + what + ' ต้องเป็นลิงก์ Google Sheet (docs.google.com/spreadsheets/d/…) ไม่ใช่ลิงก์หน้าเว็บ' : 'ยังไม่ได้ใส่ลิงก์ชีตของ' + what);
  try { return SpreadsheetApp.openById(m[1]); } catch (e) {
    throw new Error('เปิดชีตของ' + what + ' ไม่ได้ (' + e.message + ') · บัญชี Google ที่ Deploy ระบบนี้ต้องเปิดชีตนั้นได้ (แชร์ให้อย่างน้อยดูได้)');
  }
}
const brachyBook_ = s => extBook_(s, 'ระบบนัด Brachytherapy');

/* ---------- TDF Dose Calculator (17 พ.ย. รอบ 2): หน้าเครื่องคำนวณ TDF ฝังในแถบย่อยของ Planning · บันทึกลงชีตเดิมของเว็บ TDF ----------
 * ทำแบบเดียวกับ tdfList / tdfSave / tdfRecheck / tdfSavePdf / tdfWithdraw ของเว็บ TDF (แถว คอลัมน์ สถานะ เลขที่ ลายเซ็น PDF) · ผู้ใช้ = บัญชีที่เข้าสู่ระบบนี้
 * ชีต: config.tdfApp.rec (ว่าง = ลิงก์ของ RC จาก TDF · config.tdfSync.url) แท็บ Records · PDF: config.tdfApp.pdf หรือโฟลเดอร์ "TDF Reports (อนุมัติแล้ว)" */
const TDFX_HEAD = ['id', 'createdAt', 'status', 'type', 'hn', 'patient', 'doctor', 'tdf', 'calcUser', 'calcName', 'calcRole', 'reviewUser', 'reviewName', 'reviewRole',
  'reviewAt', 'reviewNote', 'recheckTdf', 'sig', 'json', 'pdfFileId', 'pdfUrl'];
const TDFX_ROLE = 'MP', TDFX_LIMIT = 300, TDFX_PDF_FOLDER = 'TDF Reports (อนุมัติแล้ว)', TDFX_PDF_MAX = 15 * 1024 * 1024, TDFX_TYPES = { frac: 1, gap: 1, brachy: 1 };
const tdfxUrl_ = cfg => String((cfg.tdfApp || {}).rec || '').trim() || String((cfg.tdfSync || {}).url || '').trim();
function tdfxSheet_(url) {
  if (!url) throw new Error('ยังไม่ได้ตั้งลิงก์ชีตบันทึกของ TDF (ตั้งค่า → แถบงานอื่น → TDF Dose Calculator)');
  const book = extBook_({ url: url }, 'TDF Dose Calculator'), sh = book.getSheetByName('Records');
  if (!sh) throw new Error('ไม่พบแท็บ Records ในชีต ' + book.getName() + ' (ต้องเป็นชีตที่เว็บ TDF Dose Calculator ใช้เก็บรายการ: TDF Calculator Records)');
  const head = sh.getRange(1, 1, 1, TDFX_HEAD.length).getValues()[0].map(String);
  if (head.join('|') !== TDFX_HEAD.join('|')) throw new Error('หัวคอลัมน์ของแท็บ Records ในชีต ' + book.getName() + ' ไม่ตรงกับเว็บ TDF จึงไม่บันทึก (ต้องเป็น ' + TDFX_HEAD.join(', ') + ')');
  return sh;
}
// ผู้ใช้ที่เห็นแถบ TDF · edit = กรอก บันทึก recheck (ตำแหน่ง MP ใน Workspace เหมือนเว็บ TDF)
function tdfxUser_(token, edit) {
  const ss = ss_(), cfg = readConfig_(ss) || {}, u = who_(token, ss, cfg);
  if (u.via !== 'google' && !userAccess_(cfg, 'tdfcalc', u)) throw new Error('ตำแหน่ง ' + (u.role || '-') + ' ไม่เห็นแถบ TDF Dose Calculator');
  if (edit && u.role !== TDFX_ROLE) throw new Error('ดูได้อย่างเดียว · การกรอกค่า บันทึก และ recheck ทำได้เฉพาะนักฟิสิกส์การแพทย์ (ตำแหน่ง ' + TDFX_ROLE + ' ใน Workspace)');
  return { cfg: cfg, me: { username: String(u.username || ''), name: String(u.name || u.username || ''), role: String(u.role || '') } };
}
function tdfxLocked_(fn) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) throw new Error('ระบบกำลังบันทึกข้อมูลของผู้ใช้อื่นอยู่ กรุณาลองใหม่อีกครั้งในอีกสักครู่');
  try { return fn(); } finally { lock.releaseLock(); }
}
// แถวที่จะเขียนลงชีต TDF: ข้อความขึ้นต้นด้วย = ไม่กลายเป็นสูตร (ค่าที่อ่านกลับมาไม่มี ' นำหน้า จึงต้องกันทุกครั้งที่เขียนซ้ำ)
function tdfxSafe_(row) {
  return row.map(v => (typeof v === 'string' ? safeText_(v) : v));
}
function tdfxRecord_(row) {
  let j = {};
  try { j = JSON.parse(row[18] || '{}'); } catch (e) { j = {}; }
  const t = v => (v ? new Date(v).getTime() : null);
  return {
    id: String(row[0]), at: t(row[1]), status: String(row[2]), type: String(row[3]), tdf: Number(row[7]), ref: j.ref,
    title: j.title || '', summary: j.summary || '', sig: String(row[17]), state: j.state, patient: j.patient || {}, doctor: String(row[6]),
    snap: j.snap || {},
    calc: { username: String(row[8]), name: String(row[9]), role: String(row[10]), at: t(row[1]) },
    review: row[11] ? { username: String(row[11]), name: String(row[12]), role: String(row[13]), at: t(row[14]), note: String(row[15] || ''), recheckTdf: row[16] === '' ? null : Number(row[16]) } : null,
    pdf: row[19] ? { id: String(row[19]), url: String(row[20] || '') } : null,
  };
}
function tdfxBySig_(rows, sig) {
  const out = { approved: null, pending: null };
  for (let i = rows.length - 1; i >= 1; i--) {
    if (rows[i][17] !== sig) continue;
    if (rows[i][2] === 'approved' && !out.approved) out.approved = { row: i + 1, values: rows[i] };
    if (rows[i][2] === 'pending' && !out.pending) out.pending = { row: i + 1, values: rows[i] };
  }
  return out;
}
function tdfxFind_(rows, id) {
  for (let i = rows.length - 1; i >= 1; i--) if (String(rows[i][0]) === String(id)) return { row: i + 1, values: rows[i] };
  return null;
}
// รายการที่บันทึกไว้ซึ่งเปิดจาก "รายการคำนวณ" มาบนหน้าจอ (rec.savedId) เมื่อหาด้วยลายเซ็นไม่พบ: ต้องเป็นชนิด ผู้ป่วย (HN) และค่า TDF เดียวกัน
// strict = recheck: เลขที่ไม่พบหรือไม่ตรงกับหน้าจอ = แจ้งเหตุ (ไม่ถือว่าผู้ที่เข้าสู่ระบบอยู่เป็นผู้คำนวณ)
function tdfxSaved_(rows, rec, strict) {
  const out = { approved: null, pending: null }, id = String(rec.savedId || '').trim().slice(0, 40);
  if (!id) return out;
  const f = tdfxFind_(rows, id), r = f && f.values, hn = v => String(v === null || v === undefined ? '' : v).trim().slice(0, 20).replace(/^0+/, '');
  const same = !!r && String(r[3]) === String(rec.type) && hn(r[4]) === hn((rec.patient || {}).hn) && Math.abs(Number(r[7]) - Number(rec.tdf)) < 0.05;
  if (!same || (r[2] !== 'pending' && r[2] !== 'approved')) {
    if (!strict) return out;
    throw new Error(!r ? 'ไม่พบรายการเลขที่ ' + id + ' (อาจถูกผู้คำนวณถอนแล้ว) · เปิด “รายการคำนวณ” ใหม่อีกครั้ง'
      : 'รายการเลขที่ ' + id + ' ไม่ตรงกับการคำนวณบนหน้าจอ (ชนิด ผู้ป่วย หรือค่า TDF ต่างกัน) · เปิดรายการนั้นจาก “รายการคำนวณ” ใหม่แล้ว recheck อีกครั้ง');
  }
  out[r[2]] = f;
  return out;
}
const tdfxId_ = date => Utilities.formatDate(date, 'Asia/Bangkok', 'yyMMdd') + '-' + Utilities.getUuid().slice(0, 6);
const tdfxName_ = p => ((p.prefix && p.prefix !== '-' ? String(p.prefix) : '') + [p.first, p.last].filter(x => x).join(' ')).trim().slice(0, 120);
function tdfxJson_(rec) {
  if (!rec || typeof rec !== 'object') throw new Error('ไม่มีข้อมูลการคำนวณ');
  const p = rec.patient = rec.patient || {};
  if (!TDFX_TYPES[rec.type]) throw new Error('ชนิดการคำนวณไม่ถูกต้อง');
  if (!isFinite(rec.tdf) || !isFinite(rec.ref)) throw new Error('ค่า TDF ไม่ถูกต้อง');
  const blank = v => !String(v || '').trim();
  if (blank(p.hn) || blank(p.prefix) || blank(p.first) || blank(p.last) || blank(rec.doctor)) throw new Error('กรอก HN คำนำหน้าชื่อ ชื่อ นามสกุล และแพทย์ผู้รักษาให้ครบก่อนบันทึกหรือ recheck');
  const json = JSON.stringify({ title: rec.title, ref: rec.ref, summary: rec.summary, state: rec.state, patient: p, snap: rec.snap });
  if (json.length > 45000) throw new Error('ข้อมูลการคำนวณยาวเกินไป');
  return json;
}
const TDFX_DONE = id => 'การคำนวณนี้ recheck แล้ว (เลขที่ ' + id + ') กด “สร้างรายงาน PDF” เพื่อดาวน์โหลดรายงาน';
/** รายการคำนวณล่าสุด 300 รายการ (ใหม่ก่อน) */
function tdfxList(token) {
  const x = tdfxUser_(token, false), rows = tdfxSheet_(tdfxUrl_(x.cfg)).getDataRange().getValues().slice(1);
  return rows.slice(-TDFX_LIMIT).reverse().map(tdfxRecord_);
}
/** บันทึกไว้ก่อน (รอ recheck) · การคำนวณเดิมซ้ำ = คืนรายการที่มีอยู่ */
function tdfxSave(rec, token) {
  const x = tdfxUser_(token, true), me = x.me, json = tdfxJson_(rec), p = rec.patient, sh = tdfxSheet_(tdfxUrl_(x.cfg));
  return tdfxLocked_(() => {
    const sig = String(rec.sig || ''), rows = sh.getDataRange().getValues();
    let found = tdfxBySig_(rows, sig);
    if (!found.approved && !found.pending) found = tdfxSaved_(rows, rec, false);
    if (found.approved) throw new Error(TDFX_DONE(found.approved.values[0]));
    if (found.pending) { const kept = tdfxRecord_(found.pending.values); kept.existing = true; return kept; }
    const now = new Date(), row = [tdfxId_(now), now, 'pending', rec.type, String(p.hn).slice(0, 20), tdfxName_(p), String(rec.doctor).slice(0, 80), Number(rec.tdf),
      me.username, me.name, me.role, '', '', '', '', '', '', sig, json, '', ''];
    sh.appendRow(tdfxSafe_(row));
    return tdfxRecord_(row);
  });
}
/** Recheck โดยนักฟิสิกส์การแพทย์คนที่ 2 (ชื่อผู้ใช้และรหัสผ่าน Workspace ของคนนั้น · ตรวจแล้วออกจากระบบทันที ไม่เก็บรหัสผ่าน) */
function tdfxRecheck(rec, username, password, token) {
  const x = tdfxUser_(token, true), me = x.me, json = tdfxJson_(rec), p = rec.patient;
  username = String(username || '').trim();
  if (!username || !password) throw new Error('กรอกชื่อผู้ใช้และรหัสผ่านของนักฟิสิกส์การแพทย์ผู้ recheck');
  let res;
  try { res = lpchCall_({ action: 'login', username: username, password: String(password) }); } catch (e) { throw new Error('Recheck ไม่สำเร็จ: ' + (e.message || e)); }
  try { if (res.token) lpchCall_({ action: 'logout', token: String(res.token) }); } catch (e) { /* ปล่อยให้หมดอายุเอง */ }
  const ru = res.user || {}, v = { username: String(ru.username || ''), name: String(ru.fullName || ru.username || ''), role: String(ru.role || '') };
  if (v.role !== TDFX_ROLE) throw new Error('ผู้ recheck ต้องเป็นนักฟิสิกส์การแพทย์ (ตำแหน่ง ' + TDFX_ROLE + ' ใน Workspace)');
  const sh = tdfxSheet_(tdfxUrl_(x.cfg));
  return tdfxLocked_(() => {
    const sig = String(rec.sig || ''), rows = sh.getDataRange().getValues(), now = new Date();
    // รายการที่บันทึกไว้ = ผู้คำนวณคือผู้บันทึก (ผู้ recheck เข้าสู่ระบบเองทีหลังได้) · หาด้วยลายเซ็น ไม่พบ = เลขที่ของรายการที่เปิดบนหน้าจอ
    let found = tdfxBySig_(rows, sig);
    if (!found.approved && !found.pending) found = tdfxSaved_(rows, rec, true);
    if (found.approved) throw new Error(TDFX_DONE(found.approved.values[0]));
    if (found.pending) {
      const row = found.pending.values;
      if (v.username.toLowerCase() === String(row[8]).toLowerCase()) throw new Error('ผู้ recheck ต้องเป็นนักฟิสิกส์การแพทย์คนละคนกับผู้คำนวณ (' + row[9] + ')');
      row[2] = 'approved'; row[11] = v.username; row[12] = v.name; row[13] = v.role; row[14] = now; row[15] = ''; row[16] = Number(rec.tdf);
      if (sig) row[17] = sig;   // ลายเซ็นของสิ่งที่ผู้ recheck ตรวจบนหน้าจอ (บันทึกซ้ำจากหน้าจอนี้ = recheck แล้ว)
      sh.getRange(found.pending.row, 1, 1, row.length).setValues([tdfxSafe_(row)]);
      return tdfxRecord_(row);
    }
    if (v.username.toLowerCase() === me.username.toLowerCase()) throw new Error('ผู้ recheck ต้องเป็นนักฟิสิกส์การแพทย์คนละคนกับผู้คำนวณ · การคำนวณบนหน้าจอยังไม่ได้บันทึกไว้ ผู้คำนวณจึงเป็นผู้ที่เข้าสู่ระบบอยู่ (' + me.name + ') · ถ้าจะ recheck รายการที่ผู้อื่นบันทึกไว้ เปิดรายการนั้นจาก “รายการคำนวณ” แล้วกด Recheck โดยไม่แก้ค่า');
    const fresh = [tdfxId_(now), now, 'approved', rec.type, String(p.hn).slice(0, 20), tdfxName_(p), String(rec.doctor).slice(0, 80), Number(rec.tdf),
      me.username, me.name, me.role, v.username, v.name, v.role, now, '', Number(rec.tdf), sig, json, '', ''];
    sh.appendRow(tdfxSafe_(fresh));
    return tdfxRecord_(fresh);
  });
}
// โฟลเดอร์ PDF (ตั้งค่า หรือชื่อ TDF Reports (อนุมัติแล้ว) ที่ยังไม่ถูกลบ) · date = โฟลเดอร์ย่อยของเดือนนั้น · find = ไม่สร้าง
function tdfxFolder_(pdf, date, find) {
  const raw = String(pdf || '').trim(), m = /\/folders\/([\w-]{20,})/.exec(raw) || /^([\w-]{20,})$/.exec(raw);
  let root = null;
  if (m) {
    try { root = DriveApp.getFolderById(m[1]); } catch (e) { throw new Error('เปิดโฟลเดอร์ PDF ของ TDF ไม่ได้ (' + e.message + ') · บัญชีที่ Deploy ระบบนี้ต้องแก้ไขโฟลเดอร์นั้นได้'); }
  } else if (raw) {
    throw new Error('ลิงก์โฟลเดอร์ PDF ของ TDF ต้องเป็นลิงก์โฟลเดอร์ Google Drive (drive.google.com/drive/folders/…)');
  } else {
    const it = DriveApp.getFoldersByName(TDFX_PDF_FOLDER);
    while (it.hasNext() && !root) { const f = it.next(); if (!f.isTrashed()) root = f; }
    if (!root && !find) root = DriveApp.createFolder(TDFX_PDF_FOLDER);
  }
  if (!root || !date) return root;
  const month = Utilities.formatDate(new Date(date), 'Asia/Bangkok', 'yyyy-MM'), sub = root.getFoldersByName(month);
  return sub.hasNext() ? sub.next() : root.createFolder(month);
}
/** เก็บรายงาน PDF ของรายการที่ recheck แล้วใน Google Drive (ผู้คำนวณหรือผู้ recheck · เก็บครั้งเดียว) */
function tdfxSavePdf(id, base64, fileName, token) {
  const x = tdfxUser_(token, true), me = x.me;
  let bytes;
  try { bytes = Utilities.base64Decode(String(base64 || '')); } catch (e) { throw new Error('ไฟล์ PDF ไม่ถูกต้อง'); }
  if (!bytes.length || bytes.length > TDFX_PDF_MAX) throw new Error('ไฟล์ PDF ว่างหรือใหญ่เกินไป');
  if (String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]) !== '%PDF') throw new Error('ไฟล์ที่ส่งมาไม่ใช่ PDF');
  const sh = tdfxSheet_(tdfxUrl_(x.cfg));
  return tdfxLocked_(() => {
    const found = tdfxFind_(sh.getDataRange().getValues(), id);
    if (!found) throw new Error('ไม่พบรายการ');
    const row = found.values;
    if (row[2] !== 'approved') throw new Error('เก็บ PDF ได้เฉพาะรายการที่ recheck แล้ว');
    if (me.username !== row[8] && me.username !== row[11]) throw new Error('เก็บ PDF ได้เฉพาะผู้คำนวณหรือผู้ recheck ของรายการนี้');
    if (row[19]) return tdfxRecord_(row);
    const name = String(fileName || '').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '_').trim().slice(0, 120) || ('Decay Dose_' + row[4] + '.pdf');
    const file = tdfxFolder_((x.cfg.tdfApp || {}).pdf, row[14] || new Date()).createFile(Utilities.newBlob(bytes, 'application/pdf', name));
    file.setDescription('TDF ' + Number(row[7]).toFixed(1) + ' · HN ' + row[4] + ' ' + row[5] + ' · แพทย์ ' + row[6] + ' · คำนวณ ' + row[9] + ' · recheck ' + row[12] + ' · เลขที่ ' + row[0]);
    row[19] = file.getId();
    row[20] = file.getUrl();
    sh.getRange(found.row, 1, 1, row.length).setValues([tdfxSafe_(row)]);
    return tdfxRecord_(row);
  });
}
/** ผู้คำนวณถอนรายการของตัวเองที่ยังรอ recheck (recheck แล้วถอนไม่ได้) */
function tdfxWithdraw(id, token) {
  const x = tdfxUser_(token, true), sh = tdfxSheet_(tdfxUrl_(x.cfg));
  return tdfxLocked_(() => {
    const found = tdfxFind_(sh.getDataRange().getValues(), id);
    if (!found) return true;
    if (found.values[8] !== x.me.username) throw new Error('ถอนได้เฉพาะรายการที่คุณเป็นผู้คำนวณ');
    if (found.values[2] === 'approved') throw new Error('รายการที่ recheck แล้วถอนไม่ได้');
    sh.deleteRow(found.row);
    return true;
  });
}
/** แอดมิน: ตรวจชีตบันทึกและโฟลเดอร์ PDF ของ TDF ด้วยค่าที่กำลังตั้ง (ไม่เขียนอะไร) */
function tdfxCheck(s, token) {
  const u = who_(token);
  if (!u.isAdmin && !subAll_(u)) throw new Error('ตรวจชีตของ TDF ได้เฉพาะแอดมิน');
  s = s && typeof s === 'object' ? s : {};
  const sh = tdfxSheet_(String(s.rec || '').trim()), rows = sh.getDataRange().getValues().slice(1);
  const dates = rows.map(r => (r[1] instanceof Date ? Utilities.formatDate(r[1], 'Asia/Bangkok', 'yyyy-MM-dd') : '')).filter(String).sort();
  const f = tdfxFolder_(s.pdf, null, true);
  return { title: sh.getParent().getName(), rows: rows.length, pending: rows.filter(r => r[2] === 'pending').length, approved: rows.filter(r => r[2] === 'approved').length,
    last: dates[dates.length - 1] || '', folder: f ? { name: f.getName(), url: f.getUrl() } : null };
}

/* ---------- ทะเบียนหนังสือส่ง (20 พ.ย. · API 107): แถบย่อยของ Planning · อ่าน / บันทึกในชีตเดิมของเว็บทะเบียนหนังสือส่ง ----------
 * ชีต: config.sendBook.url · หนึ่งแท็บต่อปี พ.ศ. (ชื่อแท็บ = ปี 4 หลัก) · แถวหัว: เลขทะเบียนส่ง | ที่ | ลงวันที่ | จาก | ถึง | เรื่อง | การปฏิบัติ | หมายเหตุ
 * คอลัมน์ A มีเลขเรียงไว้ล่วงหน้าได้ (แถวที่มีแต่เลข = ยังไม่ได้ใช้) · ลบรายการ = ล้าง B:H คงเลขไว้ในคอลัมน์ A
 * วันที่เก็บเป็นวันที่ ค.ศ. รูปแบบ d/m/yyyy (ค่าเดิมที่พิมพ์ปีเป็น พ.ศ. = ปี ≥ 2400 อ่านเป็น พ.ศ.) · ข้อความที่อ่านเป็นวันที่ไม่ได้ส่งเป็น dateText
 * เลขถัดไปของปี = เลขว่างตัวแรกนับจากตัวนับของปีนั้น (Script property SBK_NEXT · ไม่ได้ตั้ง = เลขมากสุดที่มีข้อมูล + 1) · เลขที่มีข้อมูลแล้วถูกข้าม */
const SBK_HEAD = ['เลขทะเบียนส่ง', 'ที่', 'ลงวันที่', 'จาก', 'ถึง', 'เรื่อง', 'การปฏิบัติ', 'หมายเหตุ'];
const SBK_VIEW = 'sendbook', SBK_PROP = 'SBK_NEXT', SBK_LEN = { ref: 100, from: 200, to: 200, subject: 1000, action: 200, note: 1000 };
const sbkYearOk_ = n => /^\d{4}$/.test(String(n)) && +n >= 2400 && +n <= 2700;
const sbkStr_ = (v, n) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n);
// API 158: kind 'rtt' = ทะเบียนหนังสือส่ง (RTT) แถบย่อยของ RTT/RA Jobs · ชีตของตัวเอง (config.sendBookRtt.url) · สิทธิ์ตามแถบ RTT/RA Jobs
const sbkKind_ = v => (String(v || '') === 'rtt' ? 'rtt' : 'mp');
function sbkUser_(token, edit, kind) {
  const rtt = sbkKind_(kind) === 'rtt', view = rtt ? 'jobs' : SBK_VIEW, name = rtt ? 'ทะเบียนหนังสือส่ง (RTT) ของแถบ RTT/RA Jobs' : 'ทะเบียนหนังสือส่ง';
  const ss = ss_(), cfg = readConfig_(ss) || {}, u = who_(token, ss, cfg), acc = u.via === 'google' ? 'edit' : userAccess_(cfg, view, u);
  if (!acc) throw new Error('ตำแหน่ง ' + (u.role || '-') + ' ไม่เห็นแถบ' + name);
  if (edit && acc !== 'edit') throw new Error('ดูได้อย่างเดียว · ตำแหน่ง ' + (u.role || '-') + ' ออกเลข / แก้ไข' + name + 'ไม่ได้ (ตั้งค่า → แถบเมนู)');
  return { cfg: cfg, u: u, kind: rtt ? 'rtt' : 'mp' };
}
function sbkBook_(url, kind) {
  url = String(url || '').trim();
  const rtt = sbkKind_(kind) === 'rtt';
  if (!url) throw new Error(rtt ? 'ยังไม่ได้ตั้งลิงก์ชีตของทะเบียนหนังสือส่ง (RTT) (ตั้งค่า → RTT/RA Jobs → แถบย่อย ทะเบียนหนังสือส่ง)' : 'ยังไม่ได้ตั้งลิงก์ชีตของทะเบียนหนังสือส่ง (ตั้งค่า → แถบงานอื่น → ทะเบียนหนังสือส่ง)');
  return extBook_({ url: url }, rtt ? 'ทะเบียนหนังสือส่ง (RTT)' : 'ทะเบียนหนังสือส่ง');
}
const sbkUrl_ = (cfg, kind) => String((cfg[sbkKind_(kind) === 'rtt' ? 'sendBookRtt' : 'sendBook'] || {}).url || '').trim();
function sbkLocked_(fn) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) throw new Error('ระบบกำลังบันทึกข้อมูลของผู้ใช้อื่นอยู่ กรุณาลองใหม่อีกครั้งในอีกสักครู่');
  try { return fn(); } finally { lock.releaseLock(); }
}
// ค่าในคอลัมน์ ลงวันที่ → { date: 'yyyy-MM-dd' (ค.ศ.) หรือ '' · text: ข้อความเดิมเมื่ออ่านเป็นวันที่ไม่ได้ }
// .03.7: tab = ปี พ.ศ. ของแท็บ (ถ้ารู้) · ปี 2 หลักที่พิมพ์เป็น พ.ศ. แล้วชีตเก็บเป็น ค.ศ. 19xx (เช่น 13/11/69 = 1969) = พ.ศ. 25xx เมื่อตรงกับปีของแท็บ
// ข้อความปี 2 หลัก = พ.ศ. · ยกเว้นแท็บบอกว่าเป็น ค.ศ. 2 หลัก (เช่น 14/1/26 ในแท็บ 2569)
function sbkDate_(v, tz, tab) {
  if (v instanceof Date && !isNaN(v.getTime())) {
    const s = Utilities.formatDate(v, tz, 'yyyy-MM-dd');
    let y = +s.slice(0, 4);
    if (y >= 2400) y -= 543;
    else if (tab && y >= 1900 && y < 2000 && Math.abs(2500 + (y % 100) - tab) <= 1) y = 2500 + (y % 100) - 543;
    return { date: y + s.slice(4), text: '' };
  }
  const t = String(v == null ? '' : v).trim();
  if (!t) return { date: '', text: '' };
  const m = /^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2}|\d{4})$/.exec(t);
  if (m) {
    const d = +m[1], mo = +m[2];
    let y = +m[3];
    if (m[3].length === 2) y += tab && Math.abs(2500 + y - tab) > 1 && Math.abs(2543 + y - tab) <= 1 ? 2000 : 2500;   // ปี 2 หลัก = พ.ศ. (ค.ศ. เมื่อตรงกับปีของแท็บ)
    if (y >= 2400) y -= 543;
    const dt = new Date(Date.UTC(y, mo - 1, d));
    if (y >= 1900 && y <= 2200 && mo >= 1 && mo <= 12 && dt.getUTCDate() === d) return { date: y + '-' + ('0' + mo).slice(-2) + '-' + ('0' + d).slice(-2), text: '' };
  }
  return { date: '', text: t.slice(0, 60) };
}
const sbkNo_ = v => { const n = typeof v === 'number' ? v : /^\d+$/.test(String(v == null ? '' : v).trim()) ? +String(v).trim() : NaN; return n > 0 && Math.floor(n) === n ? n : 0; };
// แท็บของปี: หัวคอลัมน์ต้องตรงกับเว็บทะเบียนหนังสือส่ง · rows = [{ row, no, data, v }] (ทุกแถวที่มีอะไรอยู่)
// .03.7: หัวคอลัมน์อยู่แถวใดก็ได้ใน 5 แถวแรก (แถวบนเป็นชื่อเรื่องได้ เช่นชีตของ RTT) · เทียบโดยไม่สนช่องว่าง และ ฎ = ฏ (การปฎิบัติ)
// แถวที่มีแต่เลข หรือเลข + ช่อง "ที่" (กรอกรหัสหน่วยงานไว้ล่วงหน้า) = ยังไม่ได้ใช้ · head = แถวหัวคอลัมน์ · pad = ความยาวเลขแบบข้อความเติม 0 (เช่น 001)
const sbkNorm_ = v => String(v == null ? '' : v).replace(/[\s\u200b-\u200d\ufeff]+/g, '').replace(/ฎ/g, 'ฏ');
const SBK_HEAD_KEY = SBK_HEAD.map(sbkNorm_).join('|');
function sbkSheet_(sh) {
  const last = sh.getLastRow(), vals = last ? sh.getRange(1, 1, last, SBK_HEAD.length).getValues() : [];
  let head = 0;
  for (let i = 0; i < Math.min(vals.length, 5) && !head; i++) if (vals[i].map(sbkNorm_).join('|') === SBK_HEAD_KEY) head = i + 1;
  const rows = head ? vals.slice(head).map((v, i) => ({ row: head + i + 1, no: sbkNo_(v[0]), data: v.slice(2).some(x => x !== '' && x != null), v: v })) : [];
  const padded = rows.map(r => r.v[0]).filter(x => typeof x === 'string' && /^0\d+$/.test(x.trim()));
  return { ok: head > 0, head: head, rows: rows, pad: padded.length ? padded[padded.length - 1].trim().length : 0 };
}
// เลขทะเบียนที่เขียนลงคอลัมน์แรก: แท็บที่ใช้เลขเติม 0 (001) = ข้อความยาวเท่าเดิม · ไม่งั้นเป็นตัวเลข
function sbkPutNo_(sh, row, no, pad) {
  const c = sh.getRange(row, 1);
  if (pad) c.setNumberFormat('@').setValue(('0'.repeat(pad) + no).slice(-Math.max(pad, String(no).length)));
  else c.setValue(no);
}
function sbkRecord_(year, x, tz, dup) {
  const v = x.v, d = sbkDate_(v[2], tz, year);
  return { id: year + '-' + x.no + (dup ? '-r' + x.row : ''), year: year, no: x.no, row: x.row, ref: sbkStr_(v[1], 200), date: d.date, dateText: d.text,
    from: sbkStr_(v[3], 300), to: sbkStr_(v[4], 300), subject: sbkStr_(v[5], 2000), action: sbkStr_(v[6], 300), note: sbkStr_(v[7], 2000) };
}
const sbkCounters_ = () => { try { const o = JSON.parse(propRead_(SBK_PROP) || '{}'); return o && typeof o === 'object' ? o : {}; } catch (e) { return {}; } };
// เลขถัดไป: เลขว่าง (ยังไม่มีข้อมูล) ตัวแรก นับจากตัวนับที่ตั้งไว้ · ไม่ได้ตั้ง = เลขมากสุดที่มีข้อมูล + 1
function sbkNext_(bookId, year, rows, counters) {
  const used = {}; let max = 0;
  rows.forEach(x => { if (x.no && x.data) { used[x.no] = 1; if (x.no > max) max = x.no; } });
  let n = sbkNo_((counters || {})[bookId + '|' + year]) || max + 1;
  while (used[n]) n++;
  return n;
}
function sbkRead_(book) {
  const tz = book.getSpreadsheetTimeZone() || 'Asia/Bangkok', id = book.getId(), counters = sbkCounters_();
  const records = [], nextNo = {}, bad = [];
  book.getSheets().forEach(sh => {
    const name = String(sh.getName()).trim();
    if (!sbkYearOk_(name)) return;
    const year = +name, s = sbkSheet_(sh);
    if (!s.ok) { bad.push(name); return; }
    const seen = {};
    s.rows.forEach(x => { if (!x.no || !x.data) return; records.push(sbkRecord_(year, x, tz, !!seen[x.no])); seen[x.no] = 1; });
    nextNo[year] = sbkNext_(id, year, s.rows, counters);
  });
  const now = Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd');
  return { records: records, nextNo: nextNo, currentYear: +now.slice(0, 4) + 543, sheetUrl: book.getUrl(), title: book.getName(), bad: bad };
}
// API 158: sbkState(token) = ของ Planning · sbkState({ book: 'rtt' }, token) = ของ RTT/RA Jobs
function sbkState(a, b) {
  const o = a && typeof a === 'object' ? a : {}, token = a && typeof a === 'object' ? b : a;
  const x = sbkUser_(token, false, o.book);
  return sbkRead_(sbkBook_(sbkUrl_(x.cfg, x.kind), x.kind));
}
// ค่าจากฟอร์ม → ค่าที่เขียนลงแถว (B:H) · date = yyyy-MM-dd (ค.ศ.) · keepDate = แก้ไขรายการที่วันที่ในชีตอ่านไม่ได้และไม่ได้ระบุใหม่
function sbkBody_(body, tz, needDate) {
  body = body && typeof body === 'object' ? body : {};
  const iso = String(body.date || '').trim(), subject = sbkStr_(body.subject, SBK_LEN.subject);
  let date = null;
  if (iso) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) throw new Error('วันที่ไม่ถูกต้อง');
    const y = +iso.slice(0, 4), t = new Date(Date.UTC(y, +iso.slice(5, 7) - 1, +iso.slice(8)));
    if (y < 1990 || y > 2200 || t.getUTCDate() !== +iso.slice(8)) throw new Error('วันที่ไม่ถูกต้อง');
    date = Utilities.parseDate(iso, tz, 'yyyy-MM-dd');
  } else if (needDate) throw new Error('กรุณาระบุวันที่');
  if (!subject) throw new Error('กรุณาระบุเรื่อง');
  return { iso: iso, date: date, ref: sbkStr_(body.ref, SBK_LEN.ref), from: sbkStr_(body.from, SBK_LEN.from), to: sbkStr_(body.to, SBK_LEN.to), subject: subject,
    action: sbkStr_(body.action, SBK_LEN.action), note: sbkStr_(body.note, SBK_LEN.note) };
}
// เขียน B:H ของแถว · ข้อความเก็บเป็นข้อความ (@) · วันที่รูปแบบ d/m/yyyy · ช่องที่มีรายการให้เลือก (data validation) และค่าไม่อยู่ในรายการ = เอากติกาของช่องนั้นออกแล้วเขียนใหม่
function sbkWrite_(sh, row, b, keepDate) {
  const put = (col, val, fmt) => {
    const c = sh.getRange(row, col);
    try { c.setNumberFormat(fmt).setValue(val); } catch (e) {
      if (!/validation|ตรวจสอบ/i.test(String(e && e.message))) throw e;
      c.clearDataValidations(); c.setNumberFormat(fmt).setValue(val);
    }
  };
  put(2, b.ref, '@');
  let df = '';
  try { df = String(sh.getRange(row, 3).getNumberFormat() || ''); } catch (e) { df = ''; }
  df = /d/i.test(df) && /m/i.test(df) && /y/i.test(df) ? df : 'd/m/yyyy';   // .03.7: ช่องวันที่ที่ตั้งรูปแบบไว้แล้ว (เช่นแสดงปี พ.ศ.) = คงไว้
  if (b.date) put(3, b.date, df); else if (!keepDate) put(3, '', df);
  put(4, b.from, '@'); put(5, b.to, '@'); put(6, b.subject, '@'); put(7, b.action, '@'); put(8, b.note, '@');
}
// แท็บของปี (ไม่มี = สร้างใหม่ไว้หน้าสุด พร้อมแถวหัว)
function sbkYearSheet_(book, year, create) {
  let sh = book.getSheetByName(String(year));
  if (!sh && create) {
    // .03.7: แท็บปีล่าสุดมีแถวชื่อเรื่องเหนือหัวคอลัมน์ (เช่นชีตของ RTT) = แท็บใหม่ใช้แบบเดียวกัน (คัดลอกแถวบน · เปลี่ยนเลขปีในชื่อเรื่อง)
    let tpl = null, tplYear = 0, tplHead = 0;
    book.getSheets().forEach(x => {
      const n = String(x.getName()).trim();
      if (!sbkYearOk_(n) || +n <= tplYear) return;
      const t = sbkSheet_(x);
      if (t.ok) { tpl = x; tplYear = +n; tplHead = t.head; }
    });
    sh = book.insertSheet(String(year), 0);
    if (tpl && tplHead > 1) {
      tpl.getRange(1, 1, tplHead, SBK_HEAD.length).copyTo(sh.getRange(1, 1, tplHead, SBK_HEAD.length));
      const top = sh.getRange(1, 1, tplHead - 1, SBK_HEAD.length);
      top.setValues(top.getValues().map(r => r.map(v => (typeof v === 'string' ? v.split(String(tplYear)).join(String(year)) : v))));
    } else sh.getRange(1, 1, 1, SBK_HEAD.length).setValues([SBK_HEAD]).setFontWeight('bold');
    try { sh.setFrozenRows(tpl && tplHead > 1 ? tplHead : 1); } catch (e) { /* ไม่จำเป็น */ }
  }
  if (!sh) throw new Error('ไม่พบแท็บปี ' + year + ' ในชีตทะเบียนหนังสือส่ง');
  return sh;
}
function sbkCreate(body, token) {
  const x = sbkUser_(token, true, body && body.book), book = sbkBook_(sbkUrl_(x.cfg, x.kind), x.kind), tz = book.getSpreadsheetTimeZone() || 'Asia/Bangkok', b = sbkBody_(body, tz, true);
  const year = +b.iso.slice(0, 4) + 543;
  return sbkLocked_(() => {
    const sh = sbkYearSheet_(book, year, true), s = sbkSheet_(sh);
    if (!s.ok) throw new Error('หัวคอลัมน์ของแท็บ ' + year + ' ไม่ตรงกับทะเบียนหนังสือส่ง จึงไม่บันทึก (ต้องเป็น ' + SBK_HEAD.join(', ') + ')');
    const counters = sbkCounters_(), key = book.getId() + '|' + year, no = sbkNext_(book.getId(), year, s.rows, counters);
    const free = s.rows.filter(r => r.no === no && !r.data)[0];   // แถวที่มีเลขนี้เรียงไว้ล่วงหน้า
    let row = free ? free.row : 0;
    if (free && !b.ref) b.ref = sbkStr_(free.v[1], SBK_LEN.ref);   // .03.7: ช่อง "ที่" ที่กรอกไว้ล่วงหน้า (ฟอร์มว่าง = คงไว้)
    if (!row) {
      const lastData = s.rows.filter(r => r.data || r.no).map(r => r.row).pop() || s.head;
      row = lastData + 1;
      sbkPutNo_(sh, row, no, s.pad);
    }
    sbkWrite_(sh, row, b, false);
    if (counters[key] != null) { counters[key] = no + 1; propSave_(SBK_PROP, JSON.stringify(counters)); }
    SpreadsheetApp.flush();
    return sbkRecord_(year, { row: row, no: no, v: [no, b.ref, b.date, b.from, b.to, b.subject, b.action, b.note] }, tz, false);
  });
}
// หาแถวของรายการ: ตามแถวที่หน้าเว็บส่งมา (ถ้าเลขยังตรง) ไม่งั้นแถวแรกที่มีเลขนั้นและมีข้อมูล
function sbkFind_(rows, key) {
  const no = sbkNo_(key && key.no), row = +(key && key.row) || 0;
  return rows.filter(r => r.row === row && r.no === no && r.data)[0] || rows.filter(r => r.no === no && r.data)[0] || null;
}
function sbkUpdate(key, body, token) {
  const x = sbkUser_(token, true, (key && key.book) || (body && body.book)), book = sbkBook_(sbkUrl_(x.cfg, x.kind), x.kind), tz = book.getSpreadsheetTimeZone() || 'Asia/Bangkok';
  const year = +(key && key.year);
  if (!sbkYearOk_(year)) throw new Error('ไม่รู้จักปีของรายการ');
  return sbkLocked_(() => {
    const sh = sbkYearSheet_(book, year, false), s = sbkSheet_(sh);
    if (!s.ok) throw new Error('หัวคอลัมน์ของแท็บ ' + year + ' ไม่ตรงกับทะเบียนหนังสือส่ง จึงไม่บันทึก');
    const cur = sbkFind_(s.rows, key);
    if (!cur) throw new Error('ไม่พบเลขที่ ' + (key && key.no) + ' ของปี ' + year + ' ในชีต (อาจถูกลบหรือแก้เลขไปแล้ว) · กดรีเฟรช');
    const had = sbkDate_(cur.v[2], tz, year), b = sbkBody_(body, tz, !had.text);
    const no = body && body.no !== undefined && body.no !== '' ? sbkNo_(body.no) : cur.no;
    if (!no) throw new Error('เลขทะเบียนส่งต้องเป็นจำนวนเต็มบวก');
    if (no !== cur.no) {
      if (s.rows.some(r => r.no === no && r.data && r.row !== cur.row)) throw new Error('เลขที่ ' + no + ' ของปี ' + year + ' มีอยู่แล้ว');
      const blank = s.rows.filter(r => r.no === no && !r.data && r.row !== cur.row)[0];
      if (blank) sbkPutNo_(sh, blank.row, cur.no, s.pad);   // สลับเลขกับแถวว่างที่เรียงเลขไว้ล่วงหน้า (เลขไม่ซ้ำ ไม่หาย)
      sbkPutNo_(sh, cur.row, no, s.pad);
    }
    sbkWrite_(sh, cur.row, b, !b.date);
    SpreadsheetApp.flush();
    return sbkRecord_(year, { row: cur.row, no: no, v: [no, b.ref, b.date || cur.v[2], b.from, b.to, b.subject, b.action, b.note] }, tz, false);
  });
}
function sbkDelete(key, token) {
  const x = sbkUser_(token, true, key && key.book), book = sbkBook_(sbkUrl_(x.cfg, x.kind), x.kind), year = +(key && key.year);
  if (!sbkYearOk_(year)) throw new Error('ไม่รู้จักปีของรายการ');
  return sbkLocked_(() => {
    const sh = sbkYearSheet_(book, year, false), s = sbkSheet_(sh), cur = s.ok ? sbkFind_(s.rows, key) : null;
    if (!cur) throw new Error('ไม่พบเลขที่ ' + (key && key.no) + ' ของปี ' + year + ' ในชีต (อาจถูกลบไปแล้ว) · กดรีเฟรช');
    sh.getRange(cur.row, 2, 1, SBK_HEAD.length - 1).clearContent();   // คงเลขไว้ในคอลัมน์แรก
    SpreadsheetApp.flush();
    return { year: year, no: cur.no };
  });
}
function sbkSetNext(year, next, token) {
  const yo = year && typeof year === 'object' ? year : { year: year };   // API 158: { year, book: 'rtt' }
  const x = sbkUser_(token, true, yo.book), book = sbkBook_(sbkUrl_(x.cfg, x.kind), x.kind);
  year = +yo.year; next = sbkNo_(next);
  if (!sbkYearOk_(year)) throw new Error('ปีไม่ถูกต้อง');
  if (!next) throw new Error('กรุณาใส่จำนวนเต็มบวก');
  return sbkLocked_(() => {
    const counters = sbkCounters_();
    counters[book.getId() + '|' + year] = next;
    propSave_(SBK_PROP, JSON.stringify(counters));
    const sh = book.getSheetByName(String(year)), s = sh ? sbkSheet_(sh) : { ok: true, rows: [] };
    return { year: year, next: sbkNext_(book.getId(), year, s.ok ? s.rows : [], counters) };
  });
}
// ตั้งค่า: ตรวจลิงก์ชีต (แอดมิน)
function sbkCheck(s, token) {
  const u = who_(token);
  if (!u.isAdmin && !subAll_(u)) throw new Error('ตรวจชีตของทะเบียนหนังสือส่งได้เฉพาะแอดมิน');
  const st = sbkRead_(sbkBook_(String((s && s.url) || '').trim())), years = Object.keys(st.nextNo).map(Number).sort((a, b) => b - a);
  return { title: st.title, years: years.map(y => ({ year: y, n: st.records.filter(r => r.year === y).length, next: st.nextNo[y] })), bad: st.bad };
}

/* ---------- HDR Activity (17 พ.ย.): ช่องกรอกหลังช่องค้นหา HN ในแถบนัดคิวใส่แร่ · อ่าน/บันทึกในชีตของเว็บ HDR Activity ----------
 * ตั้งค่า → นัดคิวใส่แร่ → HDR Activity (config.bq.hdr = { on, url, sheet, tol }) · ข้อมูลอยู่ที่ชีตของเว็บนั้นที่เดียว
 * แท็บ Record: A วันที่ · C Calculation (สูตร) · D %Diff (สูตร) · E Planning · F MP · G t (สูตร) · J2 Serial · K2:K5 Isotope, Acceptance date, A0, T½ · K6 e
 * บันทึกแบบ addRecord ของเว็บนั้น: แถวแรกที่คอลัมน์ A ว่าง · แถวนั้นยังไม่มีสูตร = คัดลอกสูตร C:D และ G จากแถวก่อนหน้า */
const HDR_FIRST_ROW = 2;
const hdrCfg_ = cfg => (cfg && cfg.bq && cfg.bq.hdr && typeof cfg.bq.hdr === 'object' ? cfg.bq.hdr : {});
function hdrSheet_(s) {
  s = s && typeof s === 'object' ? s : {};
  const book = extBook_(s, 'HDR Activity'), name = String(s.sheet || '').trim() || 'Record', sh = book.getSheetByName(name);
  if (!sh) throw new Error('ไม่พบแท็บ "' + name + '" ในชีตของ HDR Activity (' + book.getName() + ')');
  return sh;
}
function hdrRead_(sh) {
  const book = sh.getParent(), tz = book.getSpreadsheetTimeZone(), iso = d => Utilities.formatDate(d, tz, 'yyyy-MM-dd');
  const num = v => (typeof v === 'number' && isFinite(v) ? v : null);
  const last = sh.getLastRow(), rows = last >= HDR_FIRST_ROW ? sh.getRange(HDR_FIRST_ROW, 1, last - HDR_FIRST_ROW + 1, 6).getValues() : [];
  const records = [];
  rows.forEach(r => { if (r[0] instanceof Date) records.push({ date: iso(r[0]), calc: num(r[2]), diff: num(r[3]), planning: num(r[4]), mp: String(r[5] || '') }); });
  const v = sh.getRange('J2:K6').getValues(), rule = sh.getRange('F2').getDataValidation();
  let mpList = [];
  if (rule && rule.getCriteriaType() === SpreadsheetApp.DataValidationCriteria.VALUE_IN_LIST) mpList = (rule.getCriteriaValues()[0] || []).map(String).filter(String);
  if (!mpList.length) records.forEach(r => { if (r.mp && mpList.indexOf(r.mp) < 0) mpList.push(r.mp); });   // ไม่มีรายการในเซลล์ F2 = MP ที่เคยบันทึก
  return {
    title: book.getName(), tab: sh.getName(), rows: records.length, mpList: mpList, records: records.slice(-60),
    source: { serial: String(v[0][0] || ''), isotope: String(v[0][1] || ''), refDate: v[1][1] instanceof Date ? iso(v[1][1]) : '', a0: num(v[2][1]), halfLife: num(v[3][1]), e: num(v[4][1]) || Math.E },
  };
}
/** หน้าเว็บ: Source, รายชื่อ MP, บันทึกล่าสุด 60 แถว · s = ค่าที่กำลังตั้ง (แอดมินกดตรวจชีต) · null = ตามที่บันทึกไว้ */
function hdrGet(s, token) {
  const ss = ss_(), cfg = readConfig_(ss) || {}, u = who_(token, ss, cfg);
  if (s && typeof s === 'object') {
    if (!u.isAdmin && !subAll_(u)) throw new Error('ตรวจชีตของ HDR Activity ได้เฉพาะแอดมิน');
    return hdrRead_(hdrSheet_(s));
  }
  if (u.via !== 'google' && !userAccess_(cfg, 'bq', u)) throw new Error('ตำแหน่ง ' + (u.role || '-') + ' ไม่เห็นแถบนัดคิวใส่แร่');
  const h = hdrCfg_(cfg);
  if (!h.on) throw new Error('ยังไม่ได้เปิด HDR Activity (ตั้งค่า → นัดคิวใส่แร่)');
  return hdrRead_(hdrSheet_(h));
}
/** บันทึก Planning ของวันนั้นลงชีตของเว็บ HDR Activity (ผู้ที่บันทึกในแถบนัดคิวใส่แร่ได้) · คืนข้อมูลล่าสุดแบบ hdrGet */
function hdrAdd(dateIso, planning, mp, token) {
  requireEdit_(token, ['bq']);
  const h = hdrCfg_(readConfig_(ss_()) || {});
  if (!h.on) throw new Error('ยังไม่ได้เปิด HDR Activity (ตั้งค่า → นัดคิวใส่แร่)');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dateIso))) throw new Error('วันที่ไม่ถูกต้อง');
  const value = Number(planning);
  if (!isFinite(value) || value <= 0) throw new Error('ค่า Planning ไม่ถูกต้อง');
  const sh = hdrSheet_(h), book = sh.getParent(), lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const maxRows = sh.getMaxRows(), n = maxRows - HDR_FIRST_ROW + 1, colA = n > 0 ? sh.getRange(HDR_FIRST_ROW, 1, n, 1).getValues() : [];
    let row = -1;
    for (let i = 0; i < colA.length; i++) if (colA[i][0] === '' || colA[i][0] === null) { row = HDR_FIRST_ROW + i; break; }
    if (row < 0) { sh.insertRowAfter(maxRows); row = maxRows + 1; }
    if (!sh.getRange(row, 3).getFormula() && row > HDR_FIRST_ROW) {   // แถวที่ยังไม่มีสูตร: คัดลอกสูตรจากแถวก่อนหน้า
      sh.getRange(row - 1, 3, 1, 2).copyTo(sh.getRange(row, 3, 1, 2));
      sh.getRange(row - 1, 7).copyTo(sh.getRange(row, 7));
    }
    sh.getRange(row, 1).setValue(Utilities.parseDate(String(dateIso), book.getSpreadsheetTimeZone(), 'yyyy-MM-dd'));
    sh.getRange(row, 5).setValue(value);
    sh.getRange(row, 6).setValue(safeText_(String(mp || '').trim().slice(0, 40)));
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }
  return hdrRead_(sh);
}

// หัวคอลัมน์ที่น่าจะเป็นแต่ละคีย์ · แท็บที่ตรงมากสุด (ต้องมี รหัสนัด วันที่ HN MP)
function brachyGuess_(headers, keys) {
  const map = {}, used = {};
  keys = keys || BRACHY_KEYS;
  Object.keys(keys).forEach(k => {
    const names = keys[k].map(brachyNorm_);
    const h = headers.filter(x => !used[x] && brachyHeadKeys_(x).some(v => names.indexOf(v) >= 0))[0];
    if (h) { map[k] = h; used[h] = true; }
  });
  return map;
}
// แท็บในชีตของระบบอื่น · ระบบนั้นย้ายข้อมูลมาไว้ในชีตของระบบนี้ (ลิงก์เดียวกัน) = ไม่นับแท็บของระบบนี้ (BrachyQueue หัวคอลัมน์คล้ายแท็บนัดของระบบเดิม)
function brachyTabs_(book) {
  const own = book.getId() === ss_().getId() ? Object.keys(TABLES).map(k => TABLES[k].sheet).concat([CONFIG_SHEET]) : [];
  return book.getSheets().filter(sh => own.indexOf(sh.getName()) < 0)
    .map(sh => ({ name: sh.getName(), headers: headerOf_(sh).filter(Boolean).slice(0, 40), rows: Math.max(0, sh.getLastRow() - 1) }));
}
function brachyPick_(tabs, s, keys, enough) {
  const named = s && s.sheet ? tabs.filter(t => t.name === s.sheet)[0] : null;
  if (named) return named;
  let best = null, score = -1;
  enough = enough || (g => BRACHY_NEED.every(k => g[k]));
  tabs.forEach(t => {
    const g = brachyGuess_(t.headers, keys), n = Object.keys(g).length + (enough(g) ? 100 : 0);
    if (n > score) { best = t; score = n; }
  });
  return best;
}

// อ่านนัดทั้งหมดของแท็บที่เลือก [{ key, id, date, hn, name, technique, mp, rc, status, fx, totalFx }]
// soft = ตรวจชีต: คอลัมน์ที่ต้องมียังไม่ครบไม่ถือว่าผิด (คืน missing ให้แอดมินเลือกคอลัมน์)
function brachyRead_(book, s, soft) {
  const tabs = brachyTabs_(book), tab = brachyPick_(tabs, s);
  if (!tab) throw new Error('ไม่พบแท็บในชีตของระบบนัด');
  const map = Object.assign(brachyGuess_(tab.headers), s && s.map && typeof s.map === 'object' ? s.map : {});
  const miss = BRACHY_NEED.filter(k => !map[k] || tab.headers.indexOf(map[k]) < 0);
  if (miss.length && soft) return { tab: tab, map: map, tabs: tabs, rows: [], missing: miss };
  if (miss.length) throw new Error('ยังไม่ได้เลือกคอลัมน์ ' + miss.map(k => BRACHY_LABEL[k]).join(', ') + ' ของแท็บ ' + tab.name + ' · ตั้งค่า → Brachytherapy จากระบบนัด → ตรวจชีต แล้วเลือกคอลัมน์');
  const sh = sheet_(book, tab.name), tz = tz_(book);
  const last = sh.getLastRow(), width = sh.getLastColumn();
  const values = last > 1 ? sh.getRange(1, 1, last, width).getValues() : [];
  const header = (values.shift() || []).map(v => String(v).trim());
  const col = {};
  Object.keys(BRACHY_KEYS).forEach(k => { col[k] = map[k] ? header.indexOf(map[k]) : -1; });
  const rows = values.map(r => {
    const o = {};
    Object.keys(col).forEach(k => { o[k] = col[k] < 0 ? '' : cellText_(r[col[k]], tz); });
    o.date = brachyDate_(o.date);
    o.hn = String(o.hn).replace(/\.0$/, '');
    o.key = o.id || (o.hn && o.date ? o.hn + '|' + o.date + '|' + o.fx : '');
    return o;
  }).filter(o => o.key);
  return { tab: tab, map: map, tabs: tabs, rows: rows, missing: [] };
}

// วันที่ของระบบนัด: วันที่ของชีต (yyyy-MM-dd) หรือข้อความ d/M/yyyy (ปี พ.ศ. ได้)
function brachyDate_(v) {
  const t = String(v || '').trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(t)) return t.slice(0, 10);
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(t);
  if (!m) return t;
  const y = +m[3] > 2400 ? +m[3] - 543 : +m[3];
  return y + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2);
}

// จับคู่คนจากระบบอื่นกับทีมนักฟิสิกส์ · ยึดชื่อผู้ใช้ RO Workspace เป็นหลัก: ชื่อผู้ใช้ → อีเมล → รหัส → ชื่อ-สกุล
// uname = ชื่อผู้ใช้ที่มากับรายการ (ถ้ามี): จับคู่ด้วยชื่อ-สกุลได้เฉพาะคนที่ยังไม่เชื่อมบัญชี หรือเชื่อมบัญชีเดียวกัน
function brachyStaff_(cfg) {
  const staff = Array.isArray(cfg && cfg.staff) && cfg.staff.length ? cfg.staff : DEFAULT_STAFF.map(code => ({ code: code }));
  const key = v => String(v || '').trim().replace(/^(นางสาว|นาง|นาย|น\.ส\.|ดร\.|นพ\.|พญ\.)/, '').replace(/\s+/g, '').toLowerCase();
  // ชื่อสะกดต่างกันแค่สระบน-ล่าง วรรณยุกต์ การันต์ (เช่น พันธุ์ / พันธ์) = คนเดียวกัน ถ้าตรงกับนักฟิสิกส์คนเดียวเท่านั้น
  const loose = v => key(v).replace(/[\u0E31\u0E34-\u0E3A\u0E47-\u0E4E]/g, '');
  const low = v => String(v || '').trim().toLowerCase();
  return (v, uname) => {
    const t = String(v || '').trim(), l = low(t), u = low(uname);
    if (!t) return '';
    const one = list => (list.length === 1 ? list[0] : null);
    const byName = x => !u || !x.user || low(x.user) === u;
    const hit = staff.filter(x => x.user && low(x.user) === l)[0]
      || staff.filter(x => x.email && low(x.email) === l)[0]
      || staff.filter(x => String(x.code || '').toUpperCase() === t.toUpperCase())[0]
      || one(staff.filter(x => x.name && byName(x) && key(x.name) === key(t)))
      || (loose(t).length >= 4 ? one(staff.filter(x => x.name && byName(x) && loose(x.name) === loose(t))) : null);
    return hit ? String(hit.code).toUpperCase() : '';
  };
}

// รายการกิจกรรมที่ควรมี { src: rec } และสรุป (นัดที่นับ, MP/RC ที่ไม่รู้จัก)
function brachyWanted_(rows, s, cfg) {
  const want = {}, unknown = {}, staffOf = brachyStaff_(cfg), acts = cfg && cfg.acts;
  const needleOn = !acts || !!acts.brachyn;
  const label = k => (acts && acts[k] && acts[k].label) || (k === 'brachyn' ? 'Brachy เสียบเข็ม' : 'Brachy 3D');
  const from = /^\d{4}-\d{2}-\d{2}$/.test(String(s.from || '')) ? s.from : '';
  let counted = 0;
  rows.forEach(r => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(r.date) || (from && r.date < from)) return;
    const st = String(r.status).trim();
    if (st === BRACHY_ST_CANCEL || st === BQ_NOSHOW || st === BQ_PP || (s.count === 'done' && st !== BRACHY_ST_DONE)) return;   // ยกเลิก / ไม่มา / เลื่อนนัดไม่มีกำหนด ไม่นับ
    counted++;
    const mp = staffOf(r.mp), rc = staffOf(r.rc);
    if (r.mp && !mp) unknown[r.mp] = (unknown[r.mp] || 0) + 1;
    if (r.rc && !rc) unknown[r.rc] = (unknown[r.rc] || 0) + 1;
    const kind = needleOn && BRACHY_NEEDLE.test(String(r.technique).trim()) ? 'brachyn' : 'brachy';
    const fx = r.fx ? 'Fx ' + r.fx + (r.totalFx ? '/' + r.totalFx : '') : '';
    const note = [fx, r.technique, 'ระบบนัด Brachytherapy'].filter(Boolean).join(' · ');
    const base = { date: r.date, hn: r.hn, name: r.name, note: note };
    if (mp) want['brachy:' + r.key + ':plan'] = Object.assign({ kind: kind, mp: mp, title: '' }, base);
    if (rc && mp && rc !== mp) want['brachy:' + r.key + ':rc'] = Object.assign({ kind: 'rc', mp: rc, title: label(kind) + ' ของ ' + mp }, base);
  });
  return { want: want, unknown: unknown, counted: counted, from: from };
}

// ระบบอื่นที่ดึงมาบันทึก: Brachytherapy (ระบบนัด) · RC จาก TDF Dose Calculator · src ของรายการขึ้นต้นด้วยคีย์
const EXT = {
  brachy: { cfg: 'brachySync', prop: 'BRACHY_SYNC', what: 'ระบบนัด Brachytherapy', read: (b, s, soft) => (s.src === 'internal' ? bqRows_(ss_()) : brachyRead_(b, s, soft)), wanted: (r, s, c) => brachyWanted_(r, s, c) },
  tdf: { cfg: 'tdfSync', prop: 'TDF_SYNC', what: 'TDF Dose Calculator', read: (b, s, soft) => tdfRead_(b, s, soft), wanted: (r, s, c) => tdfWanted_(r, s, c) },
};

// ดึงและบันทึก · คืนสรุปที่เก็บไว้ใน Script property (BRACHY_SYNC, TDF_SYNC)
function brachySync_(ss, cfg, why) { return extSync_(ss, cfg, 'brachy', why); }
function extSync_(ss, cfg, key, why) {
  const x = EXT[key], s = (cfg && cfg[x.cfg]) || {};
  const res = { at: new Date().toISOString(), why: why || '', ok: false, added: 0, updated: 0, removed: 0, manual: 0, counted: 0, unknown: {}, tab: '', error: '' };
  try {
    const book = key === 'brachy' && s.src === 'internal' ? null : extBook_(s, x.what), got = x.read(book, s), w = x.wanted(got.rows, s, cfg);
    Object.assign(res, { tab: got.tab.name, counted: w.counted, unknown: w.unknown });
    if (w.self) res.self = w.self;
    withLock_(() => {
      const sh = tableSheet_(ss, 'logs'), header = headerOf_(sh), fields = TABLES.logs.fields;
      const logs = readTable_(ss, 'logs');
      const mine = {}, manual = [];
      logs.forEach(l => { if (String(l.src).indexOf(key + ':') === 0) mine[l.src] = l; else if (!l.src) manual.push(l); });
      const same = (a, b) => ['kind', 'mp', 'date', 'hn', 'name', 'title', 'note'].every(k => String(a[k] || '') === String(b[k] || ''));
      const isDup = r => manual.some(l => l.date === r.date && l.hn === r.hn && l.mp === r.mp && (r.kind === 'rc' ? l.kind === 'rc' : l.kind === 'brachy' || l.kind === 'brachyn'));
      const now = new Date().toISOString();
      // แก้รายการเดิม
      Object.keys(mine).forEach(k => {
        const r = w.want[k];
        if (!r || same(mine[k], r)) return;
        const row = findRow_(sh, header.indexOf('id') + 1, mine[k].id);
        if (row) { writeFields_(sh, row, header, fields, Object.assign({}, mine[k], r, { updated: now })); res.updated++; }
      });
      // ลบ: นัดถูกยกเลิก เปลี่ยนเป็นไม่นับ หรือหายไป (เฉพาะวันที่ตั้งแต่ "ดึงตั้งแต่")
      const drop = Object.keys(mine).filter(k => !w.want[k] && (!w.from || mine[k].date >= w.from)).map(k => findRow_(sh, header.indexOf('id') + 1, mine[k].id)).filter(Boolean).sort((a, b) => b - a);
      drop.forEach(r => delRow_(sh, r));
      res.removed = drop.length;
      // เพิ่มใหม่ (ทีละชุด)
      const add = [];
      Object.keys(w.want).forEach(k => {
        if (mine[k]) return;
        const r = w.want[k];
        if (isDup(r)) { res.manual++; return; }
        add.push(Object.assign({ id: Utilities.getUuid(), caseId: '', min: '', k: '', created: now, updated: '', src: k, rev: now }, r));
      });
      if (add.length) {
        const cols = header.map(h => fields.filter(f => f[1] === h)[0]);
        sh.getRange(sh.getLastRow() + 1, 1, add.length, header.length).setNumberFormat('@')
          .setValues(add.map(rec => cols.map(f => (f ? safeText_(rec[f[0]]) : ''))));
      }
      res.added = add.length;
    });
    res.ok = true;
  } catch (e) { res.error = e.message; }
  try { propSave_(x.prop, JSON.stringify(res).slice(0, 8000)); } catch (e) { /* เก็บสรุปไม่ได้: ครั้งหน้าดึงใหม่ */ }
  return res;
}
function extStatus_(key) {
  try { return JSON.parse(propRead_(EXT[key].prop) || 'null'); } catch (e) { return null; }
}
function brachyStatus_() { return extStatus_('brachy'); }

/**
 * แอดมิน: ตรวจชีตของระบบนัดด้วยค่าที่กำลังตั้ง (ยังไม่บันทึก) · ไม่เขียนอะไร
 * { title, tabs: [{ name, headers, rows }], tab, map, preview: { rows, counted, plan, rc, needle, statuses, unknown, first, last } }
 */
function brachyCheck(s, token) {
  const u = who_(token);
  if (!u.isAdmin) throw new Error('ตั้งค่าการดึง Brachytherapy ได้เฉพาะแอดมิน');
  s = s && typeof s === 'object' ? s : {};
  const inside = s.src === 'internal', book = inside ? null : brachyBook_(s), got = inside ? bqRows_(ss_()) : brachyRead_(book, s, true), w = brachyWanted_(got.rows, s, readConfig_(ss_()) || {});
  const statuses = {}, techniques = {}, keys = Object.keys(w.want);
  got.rows.forEach(r => {
    const k = String(r.status).trim() || '(ว่าง)', t = String(r.technique).trim() || '(ว่าง)';
    statuses[k] = (statuses[k] || 0) + 1;
    techniques[t] = (techniques[t] || 0) + 1;
  });
  const dates = got.rows.map(r => r.date).filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort();
  return {
    title: inside ? 'แถบนัดคิวใส่แร่ (ระบบนี้)' : book.getName(), tabs: got.tabs, tab: got.tab.name, map: got.map, missing: got.missing,
    preview: got.missing.length ? null : {
      rows: got.rows.length, counted: w.counted, statuses: statuses, techniques: techniques, unknown: w.unknown, first: dates[0] || '', last: dates[dates.length - 1] || '',
      plan: keys.filter(k => /:plan$/.test(k)).length, rc: keys.filter(k => /:rc$/.test(k)).length, needle: keys.filter(k => w.want[k].kind === 'brachyn').length,
    },
  };
}

// หน้าเว็บเรียกตอนเปิด: ดึงเมื่อครั้งล่าสุดเกิน BRACHY_EVERY_MIN นาที (force = ปุ่มดึงตอนนี้ของแอดมิน) · คืนสรุปล่าสุด
function brachyPull(force, token) { return extPull_('brachy', force, token); }
function tdfPull(force, token) { return extPull_('tdf', force, token); }
function extPull_(key, force, token) {
  const u = who_(token), x = EXT[key];
  if (force && !u.isAdmin) throw new Error('ดึงตอนนี้ได้เฉพาะแอดมิน');
  const ss = ss_(), cfg = readConfig_(ss) || {};
  if (!cfg[x.cfg] || !cfg[x.cfg].on) return extStatus_(key);
  const last = extStatus_(key);
  if (!force && last && Date.now() - new Date(last.at).getTime() < BRACHY_EVERY_MIN * 60000) return last;
  const cache = CacheService.getScriptCache();
  if (!force && cache.get(key + '_busy')) return last;
  cache.put(key + '_busy', '1', 120);
  try { return extSync_(ss, cfg, key, force ? 'ดึงตอนนี้ (' + (u.name || u.username || u.me || '') + ')' : 'เปิดหน้าเว็บ'); } finally { cache.remove(key + '_busy'); }
}

// ตัวตั้งเวลาของ Apps Script (เจ้าของสร้างเอง: Triggers → Add Trigger → brachyTick → Time-driven ทุก 10 นาที) ดึงแม้ไม่มีใครเปิดหน้าเว็บ
// ดึงทุกระบบที่เปิดไว้ (Brachytherapy และ RC จาก TDF)
// API 140 (25 พ.ย.): คำสั่งตั้งระบบและตัวตั้งเวลา ทำงานได้เฉพาะ (1) ตัวตั้งเวลาของโปรเจกต์นี้ (e.triggerUid ตรงกับทริกเกอร์จริง)
// หรือ (2) เจ้าของกด Run ในหน้า Apps Script · เรียกผ่านหน้าเว็บ (google.script.run) ไม่ได้: คนที่มีลิงก์ระบบสั่งสำรอง / ดึงข้อมูล / อ่านข้อมูลการติดตั้งเองไม่ได้
function ownerRun_(e) {
  const uid = e && typeof e === 'object' && e.triggerUid ? String(e.triggerUid) : '';
  if (uid) { try { if (ScriptApp.getProjectTriggers().some(t => String(t.getUniqueId()) === uid)) return true; } catch (x) { /* ตรวจด้วยบัญชีแทน */ } }
  let me = '', owner = '';
  try { me = String(Session.getActiveUser().getEmail() || '').toLowerCase(); } catch (x) { me = ''; }
  try { owner = String(Session.getEffectiveUser().getEmail() || '').toLowerCase(); } catch (x) { owner = ''; }
  if (me && me === owner) return true;
  throw new Error('คำสั่งนี้ใช้ได้เฉพาะเจ้าของระบบ (กด Run ในหน้า Apps Script) หรือตัวตั้งเวลา');
}
function brachyTick(e) {
  ownerRun_(e);   // API 140
  const ss = ss_(), cfg = readConfig_(ss) || {};
  Object.keys(EXT).forEach(k => { if (cfg[EXT[k].cfg] && cfg[EXT[k].cfg].on) extSync_(ss, cfg, k, 'ตั้งเวลา'); });
  if (cfg.reg && cfg.reg.drive && cfg.reg.drive.on) regDriveSync_(ss, cfg, false, 'ตั้งเวลา');   // ผู้ป่วยจากโฟลเดอร์ Google Drive (ตามรอบที่ตั้ง)
  if (cfg.appt && cfg.appt.spq && cfg.appt.spq.on && cfg.appt.spq.url) spqSync_(ss, cfg, 'ตั้งเวลา');   // นัดจากระบบนัดคิวเทคนิคพิเศษ
  try { regArchive_(ss, cfg, false); } catch (e) { /* ครั้งหน้า */ }   // ผู้ป่วยเก่า → ที่เก็บถาวร (วันละครั้ง)
}
// ตัวตั้งเวลาเฉพาะการดึงผู้ป่วยจากโฟลเดอร์ Google Drive (ไม่ได้ตั้ง brachyTick ไว้) · Triggers → Add Trigger → regDriveTick → Time-driven
function regDriveTick(e) {
  ownerRun_(e);   // API 140
  const ss = ss_(), cfg = readConfig_(ss) || {};
  if (cfg.reg && cfg.reg.drive && cfg.reg.drive.on) regDriveSync_(ss, cfg, false, 'ตั้งเวลา');
}

/* ---------- นำเข้านัดจากระบบนัดคิวเทคนิคพิเศษ (ตั้งค่า → ลงนัด: config.appt.spq = { on, url }) ---------- */
// อ่านแท็บ "นัดเทคนิคพิเศษ" ของระบบนั้น (หัวคอลัมน์ภาษาไทยตายตัว) → แท็บ SpecialQueue ของระบบนี้ เฉพาะนัดที่ HN มีในระบบแล้ว (ลงทะเบียน นัด CT-SIM เคส ฯลฯ)
// ไม่แก้ข้อมูลเดิม: หน้าเว็บจับคู่กับนัด / รายการ CT-SIM / เคสด้วย HN และช่วงวันฉาย · นับเป็นเทคนิคพิเศษ และวันทำ CBCT นับเป็นผู้ป่วยใหม่ในปฏิทิน Start RT
const SPQ_KEYS = {
  id: ['id'],
  hn: ['hn'],
  tech: ['เทคนิค', 'technique'],
  other: ['เทคนิคอื่นๆ', 'techniqueother'],
  site: ['ตำแหน่งที่ฉาย', 'site'],
  fx: ['จำนวนครั้ง', 'fractions'],
  freq: ['ความถี่ในการฉาย', 'frequency'],
  start: ['วันเริ่มฉายรังสี', 'startdate'],
  end: ['วันสิ้นสุดการฉาย', 'enddate'],
  dates: ['วันฉายทั้งหมด', 'treatmentdates'],
  cbct: ['วัน CBCT ระหว่างฉาย', 'cbctdates'],
  verify: ['วันทำ CBCT ก่อนเริ่มฉาย', 'verifydate'],
  pattern: ['รูปแบบ CBCT ระหว่างฉาย', 'cbctpattern'],
};
const SPQ_NEED = ['hn', 'start'];
const SPQ_LABEL = { hn: 'HN', start: 'วันเริ่มฉายรังสี' };
const SPQ_TAB = 'นัดเทคนิคพิเศษ';
const SPQ_PROP = 'SPQ_SYNC';
const SPQ_KEEP_DAYS = 120;   // นัดที่ฉายจบนานกว่านี้ไม่นำเข้า
const strHash_ = t => { let h = 5381; for (let i = 0; i < t.length; i++) h = ((h * 33) ^ t.charCodeAt(i)) >>> 0; return h.toString(36) + '.' + t.length; };
const spqBook_ = s => extBook_(s, 'ระบบนัดคิวเทคนิคพิเศษ');

// นัดทั้งหมดของแท็บ [{ id, hn, tech, site, fx, freq, start, end, cbct: [วัน], pattern }] · soft = ตรวจชีต (คอลัมน์ไม่ครบคืน missing)
function spqRead_(book, soft) {
  const tabs = brachyTabs_(book), tab = tabs.filter(t => t.name === SPQ_TAB)[0] || brachyPick_(tabs, null, SPQ_KEYS, g => SPQ_NEED.every(k => g[k]));
  if (!tab) throw new Error('ไม่พบแท็บในชีตของระบบนัดคิวเทคนิคพิเศษ');
  const map = brachyGuess_(tab.headers, SPQ_KEYS), miss = SPQ_NEED.filter(k => !map[k]);
  if (miss.length && soft) return { tab: tab, tabs: tabs, map: map, rows: [], missing: miss.map(k => SPQ_LABEL[k]) };
  if (miss.length) throw new Error('แท็บ ' + tab.name + ' ไม่มีคอลัมน์ ' + miss.map(k => SPQ_LABEL[k]).join(', ') + ' · ต้องเป็นชีตของระบบนัดคิวเทคนิคพิเศษ');
  const sh = sheet_(book, tab.name), tz = tz_(book), last = sh.getLastRow(), width = sh.getLastColumn();
  const values = last > 1 ? sh.getRange(1, 1, last, width).getValues() : [];
  const header = (values.shift() || []).map(v => String(v).trim()), col = {};
  Object.keys(SPQ_KEYS).forEach(k => { col[k] = map[k] ? header.indexOf(map[k]) : -1; });
  const isDay = v => /^\d{4}-\d{2}-\d{2}$/.test(v);
  const list = v => String(v || '').split(/[,\s]+/).map(brachyDate_).filter(isDay);
  const uniq = a => a.filter((x, i) => a.indexOf(x) === i).sort();
  const rows = values.map(r => {
    const g = k => (col[k] < 0 ? '' : cellText_(r[col[k]], tz));
    const dates = uniq(list(g('dates'))), start = isDay(brachyDate_(g('start'))) ? brachyDate_(g('start')) : dates[0] || '';
    const end0 = isDay(brachyDate_(g('end'))) ? brachyDate_(g('end')) : dates[dates.length - 1] || start;
    const tech = String(g('tech')).trim(), other = String(g('other')).trim(), hn = String(g('hn')).replace(/\.0$/, '').trim();
    return { id: String(g('id')).trim() || hn + '|' + start, hn: hn, tech: tech === 'อื่นๆ' && other ? other : tech, site: g('site'), fx: g('fx'), freq: g('freq'),
      start: start, end: end0 < start ? start : end0, cbct: uniq(list(g('cbct')).concat(list(g('verify')))), pattern: g('pattern') };
  }).filter(o => o.hn && isDay(o.start));
  return { tab: tab, tabs: tabs, map: map, rows: rows, missing: [] };
}
// นัดที่นำเข้า: HN มีในระบบ (seen = hnSeen_) และยังฉายไม่จบเกิน SPQ_KEEP_DAYS วัน · รหัสซ้ำ = ต่อท้าย +
function spqWanted_(rows, seen) {
  const from = new Date(Date.now() - SPQ_KEEP_DAYS * 864e5).toISOString().slice(0, 10), keep = [], ids = {};
  let unmatched = 0, old = 0;
  rows.forEach(r => {
    if (r.end < from) { old++; return; }
    if (!seen[hnLoose_(r.hn)]) { unmatched++; return; }
    let id = r.id;
    while (ids[id]) id += '+';
    ids[id] = true;
    keep.push({ id: id, hn: r.hn, tech: r.tech, site: r.site, fx: r.fx, freq: r.freq, start: r.start, end: r.end, cbct: r.cbct.join(', '), pattern: r.pattern });
  });
  return { keep: keep, unmatched: unmatched, old: old };
}
function spqStatus_() {
  try { return JSON.parse(propRead_(SPQ_PROP) || 'null'); } catch (e) { return null; }
}
// ดึงและเขียนแท็บ SpecialQueue (เขียนเมื่อข้อมูลเปลี่ยน) · คืนสรุป { at, why, ok, rows, matched, unmatched, old, tab, sig, error } (เก็บใน Script property SPQ_SYNC)
function spqSync_(ss, cfg, why) {
  const s = (cfg && cfg.appt && cfg.appt.spq) || {}, prev = spqStatus_() || {};
  const res = { at: new Date().toISOString(), why: why || '', ok: false, rows: 0, matched: 0, unmatched: 0, old: 0, tab: '', sig: prev.sig || '', error: '' };
  try {
    const got = spqRead_(spqBook_(s), false), w = spqWanted_(got.rows, hnSeen_(ss)), sig = strHash_(JSON.stringify(w.keep));
    Object.assign(res, { tab: got.tab.name, rows: got.rows.length, matched: w.keep.length, unmatched: w.unmatched, old: w.old, sig: sig });
    if (sig !== prev.sig || !sheet_(ss, TABLES.spq.sheet)) {
      withLock_(() => {
        const sh = tableSheet_(ss, 'spq'), header = headerOf_(sh), fields = TABLES.spq.fields, cols = header.map(h => fields.filter(f => f[1] === h)[0]), last = sh.getLastRow();
        if (last > 1) sh.getRange(2, 1, last - 1, header.length).clearContent();
        if (w.keep.length) sh.getRange(2, 1, w.keep.length, header.length).setNumberFormat('@').setValues(w.keep.map(r => cols.map(f => (f ? safeText_(r[f[0]]) : ''))));
      });
    }
    res.ok = true;
  } catch (e) { res.error = String(e.message || e).slice(0, 400); }
  try { propSave_(SPQ_PROP, JSON.stringify(res)); } catch (e) { /* เก็บสรุปไม่ได้: ครั้งหน้าดึงใหม่ */ }
  return res;
}
// แอดมิน (หรือแอดมินรองหมวดแถบ): ตรวจชีตด้วยค่าที่กำลังตั้ง (ยังไม่บันทึก) · ไม่เขียนอะไร · ไม่ส่ง HN หรือชื่อผู้ป่วย
function spqCheck(s, token) {
  const u = who_(token);
  if (!u.isAdmin && !(u.sub && u.sub.indexOf('tabs') >= 0)) throw new Error('ตั้งค่าการนำเข้านัดเทคนิคพิเศษได้เฉพาะแอดมิน');
  s = s && typeof s === 'object' ? s : {};
  const book = spqBook_(s), got = spqRead_(book, true), out = { title: book.getName(), tab: got.tab.name, missing: got.missing, preview: null };
  if (got.missing.length) return out;
  const w = spqWanted_(got.rows, hnSeen_(ss_())), techs = {}, starts = got.rows.map(r => r.start).sort();
  got.rows.forEach(r => { const t = r.tech || '(ว่าง)'; techs[t] = (techs[t] || 0) + 1; });
  out.preview = { rows: got.rows.length, matched: w.keep.length, unmatched: w.unmatched, old: w.old, techs: techs, first: starts[0] || '', last: starts[starts.length - 1] || '',
    cbct: w.keep.reduce((n, r) => n + (r.cbct ? r.cbct.split(', ').length : 0), 0) };
  return out;
}
// หน้าเว็บเรียกตอนเปิด: ดึงเมื่อครั้งล่าสุดเกิน 10 นาที · force = ปุ่มดึงตอนนี้ (แอดมิน / แอดมินรองหมวดแถบ) · คืนสรุปล่าสุด
function spqPull(force, token) {
  const u = who_(token);
  if (force && !u.isAdmin && !(u.sub && u.sub.indexOf('tabs') >= 0)) throw new Error('ดึงตอนนี้ได้เฉพาะแอดมิน');
  const ss = ss_(), cfg = readConfig_(ss) || {}, s = (cfg.appt && cfg.appt.spq) || {};
  if (!s.url) { if (force) throw new Error('ยังไม่ได้ใส่ลิงก์ชีตของระบบนัดคิวเทคนิคพิเศษ (ตั้งค่า → ลงนัด) · ใส่ลิงก์แล้วกดบันทึกการตั้งค่าก่อน'); return spqStatus_(); }
  const last = spqStatus_();
  if (!force && (!s.on || (last && Date.now() - new Date(last.at).getTime() < BRACHY_EVERY_MIN * 60000))) return last;
  const cache = CacheService.getScriptCache();
  if (!force && cache.get('spq_busy')) return last;
  cache.put('spq_busy', '1', 120);
  try { return spqSync_(ss, cfg, force ? 'ดึงตอนนี้ (' + (u.name || u.username || u.me || '') + ')' : 'เปิดหน้าเว็บ'); } finally { cache.remove('spq_busy'); }
}

/* ---------- RC จาก TDF Dose Calculator (อ่าน Google Sheet ของระบบนั้นโดยตรง) ---------- */
// ตั้งค่า → RC จาก TDF Dose Calculator (config.tdfSync): { on, url, sheet, map, count: 'approved' | 'reviewed', from }
// ผลคำนวณที่มีคน Recheck (approved · 'reviewed' = รวมไม่ผ่าน) = RC ของคน Recheck: "TDF <ประเภท> ของ <คนคำนวณ>" HN ชื่อผู้ป่วย วันที่ Recheck
// และ RC ของคนคำนวณ (แต้ม RC เท่ากัน): "TDF <ประเภท> ที่คำนวณเอง · Recheck โดย <คน Recheck>" · คนคำนวณ Recheck เอง = ไม่นับทั้งคู่
// ชีตเก็บเป็นคอลัมน์ หรือเก็บทั้งรายการเป็น JSON ในช่องเดียว ({ id, at, status, type, calc, review, patient }) ก็อ่านได้
const TDF_KEYS = {
  id: ['id', 'recordid', 'รหัส'],
  json: ['json', 'data', 'record', 'payload', 'ข้อมูล', 'rec'],
  date: ['at', 'date', 'created', 'createdat', 'วันที่', 'วันที่คำนวณ'],
  reviewAt: ['reviewat', 'recheckat', 'reviewedat', 'วันที่recheck', 'วันที่ตรวจ'],
  status: ['status', 'สถานะ'],
  type: ['type', 'ประเภท', 'ชนิด'],
  calc: ['calc', 'calcby', 'calculator', 'calcname', 'calcusername', 'คนคำนวณ', 'ผู้คำนวณ'],
  rc: ['review', 'reviewer', 'reviewby', 'reviewname', 'reviewusername', 'recheck', 'recheckby', 'rc', 'ผู้ตรวจ', 'คนตรวจ', 'ผู้recheck', 'คนrecheck'],
  hn: ['hn', 'patienthn'],
  name: ['name', 'patientname', 'ชื่อ', 'ชื่อผู้ป่วย', 'ชื่อสกุล'],
};
const TDF_TYPE = { frac: 'Fractionated', gap: 'Treatment gap', brachy: 'Brachytherapy' };
const TDF_LABEL = { json: 'ข้อมูล (JSON)', date: 'วันที่', hn: 'HN', rc: 'คน Recheck (RC)' };
// วันที่: วันที่ของชีต · เวลาเป็นมิลลิวินาที (Date.now()) · ISO · d/M/yyyy
function extDay_(v, tz) {
  if (v === null || v === undefined || v === '') return '';
  if (Object.prototype.toString.call(v) === '[object Date]') return isNaN(v) ? '' : Utilities.formatDate(v, tz, 'yyyy-MM-dd');
  const t = String(v).trim();
  if (typeof v === 'number' || /^\d{11,13}$/.test(t)) return +t > 1e11 ? Utilities.formatDate(new Date(+t), tz, 'yyyy-MM-dd') : '';
  if (/^\d{4}-\d{2}-\d{2}T/.test(t)) { const d = new Date(t); return isNaN(d) ? t.slice(0, 10) : Utilities.formatDate(d, tz, 'yyyy-MM-dd'); }
  return brachyDate_(t);
}
const extObj_ = v => {
  if (v && typeof v === 'object' && Object.prototype.toString.call(v) !== '[object Date]') return v;
  const t = String(v || '').trim();
  if (t.charAt(0) === '{') { try { const o = JSON.parse(t); return o && typeof o === 'object' ? o : null; } catch (e) { return null; } }
  return null;
};
// คน (คนคำนวณ / คน Recheck): { username, name } หรือข้อความ → [ชื่อผู้ใช้, ชื่อ, อีเมล] ที่ใช้จับคู่กับทีม
const extWho_ = v => { const o = extObj_(v); return o ? [o.username, o.name, o.email].map(x => String(x || '').trim()).filter(Boolean) : (String(v || '').trim() ? [String(v).trim()] : []); };

function tdfRead_(book, s, soft) {
  const tabs = brachyTabs_(book);
  const tab = brachyPick_(tabs, s, TDF_KEYS, g => !!g.json || (!!g.rc && !!g.hn));
  if (!tab) throw new Error('ไม่พบแท็บในชีตของ TDF Dose Calculator');
  const sh = sheet_(book, tab.name), tz = tz_(book);
  const last = sh.getLastRow(), width = sh.getLastColumn();
  const values = last > 1 ? sh.getRange(1, 1, last, width).getValues() : [];
  const header = (values.shift() || []).map(v => String(v).trim());
  const map = Object.assign(brachyGuess_(tab.headers, TDF_KEYS), s && s.map && typeof s.map === 'object' ? s.map : {});
  // ไม่มีหัวคอลัมน์ JSON: ดูช่องในแถวแรกที่เป็น JSON ของรายการ (มี calc / review / patient)
  if (!(s && s.map && 'json' in s.map) && !map.json && values.length) {
    const j = header.filter((h, i) => { const o = extObj_(values[0][i]); return !!o && ('calc' in o || 'review' in o || 'patient' in o); })[0];
    if (j) map.json = j;
  }
  const has = k => !!map[k] && header.indexOf(map[k]) >= 0;
  const miss = has('json') ? [] : ['date', 'hn', 'rc'].filter(k => (k === 'date' ? !has('date') && !has('reviewAt') : !has(k)));
  if (miss.length && soft) return { tab: tab, map: map, tabs: tabs, rows: [], missing: miss };
  if (miss.length) throw new Error('ยังไม่ได้เลือกคอลัมน์ ' + miss.map(k => TDF_LABEL[k]).join(', ') + ' ของแท็บ ' + tab.name + ' · ตั้งค่า → RC จาก TDF Dose Calculator → ตรวจชีต แล้วเลือกคอลัมน์');
  const col = {};
  Object.keys(TDF_KEYS).forEach(k => { col[k] = has(k) ? header.indexOf(map[k]) : -1; });
  const rows = values.map(r => {
    const c = k => (col[k] >= 0 ? r[col[k]] : '');
    const j = extObj_(c('json')) || {}, p = extObj_(j.patient) || {};
    const ca = j.calc || c('calc'), rv = j.review || c('rc'), rvo = extObj_(rv) || {};
    const o = {
      id: String(j.id || cellText_(c('id'), tz) || '').trim(),
      status: String(j.status || cellText_(c('status'), tz) || '').trim(),
      type: String(j.type || cellText_(c('type'), tz) || '').trim(),
      calc: extWho_(ca), rc: extWho_(rv), rcRaw: rv, calcUser: String((extObj_(ca) || {}).username || '').trim(), rcUser: String(rvo.username || '').trim(),
      calcName: String((extObj_(ca) || {}).name || (extObj_(ca) ? '' : cellText_(ca, tz)) || '').trim(),
      hn: String(p.hn || cellText_(c('hn'), tz) || '').replace(/\.0$/, '').trim(),
      name: String(p.name || p.fullName || cellText_(c('name'), tz) || '').trim(),
      date: extDay_(rvo.at || c('reviewAt') || j.at || c('date'), tz),
    };
    o.key = o.id || (o.hn && o.date ? o.hn + '|' + o.date : '');
    return o;
  }).filter(o => o.key);
  return { tab: tab, map: map, tabs: tabs, rows: rows, missing: [] };
}

function tdfWanted_(rows, s, cfg) {
  const want = {}, unknown = {}, staffOf = brachyStaff_(cfg);
  const from = /^\d{4}-\d{2}-\d{2}$/.test(String(s.from || '')) ? s.from : '';
  const code = (list, uname) => list.map(v => staffOf(v, uname)).filter(Boolean)[0] || '';   // ชื่อผู้ใช้ก่อน แล้วชื่อ-สกุล อีเมล
  let counted = 0, self = 0;
  rows.forEach(r => {
    const st = r.status.toLowerCase();
    const counts = st === 'approved' || (s.count === 'reviewed' && st === 'rejected') || (!st && r.rc.length > 0);
    if (!counts || !r.rc.length || !/^\d{4}-\d{2}-\d{2}$/.test(r.date) || (from && r.date < from)) return;
    counted++;
    const rc = code(r.rc, r.rcUser), calc = code(r.calc, r.calcUser), miss = list => { const k = list.slice().reverse().join(' / '); unknown[k] = (unknown[k] || 0) + 1; };
    if (calc && calc === rc) { self++; return; }   // คนคำนวณ Recheck เอง: ไม่นับเป็น RC
    if (!rc) miss(r.rc);
    if (r.calc.length && !calc) miss(r.calc);
    const typ = ['TDF', TDF_TYPE[r.type] || r.type].filter(Boolean).join(' ');
    const rec = (mp, title) => ({ kind: 'rc', mp: mp, date: r.date, hn: r.hn, name: r.name, title: title, note: 'TDF Dose Calculator' + (st === 'rejected' ? ' · Recheck ไม่ผ่าน' : '') });
    const rcName = (extObj_(r.rcRaw) || {}).name || r.rc[r.rc.length - 1] || '?';
    if (rc) want['tdf:' + r.key + ':rc'] = rec(rc, typ + ' ของ ' + (calc || r.calcName || r.calc[0] || '?'));
    if (calc) want['tdf:' + r.key + ':calc'] = rec(calc, typ + ' ที่คำนวณเอง · Recheck โดย ' + (rc || rcName));
  });
  return { want: want, unknown: unknown, counted: counted, from: from, self: self };
}

/**
 * แอดมิน: ตรวจชีตของ TDF Dose Calculator ด้วยค่าที่กำลังตั้ง · ไม่เขียนอะไร
 * { title, tabs, tab, map, missing, preview: { rows, counted, rc, calc, self, statuses, types, unknown, first, last } }
 */
function tdfCheck(s, token) {
  const u = who_(token);
  if (!u.isAdmin) throw new Error('ตั้งค่าการดึง RC จาก TDF ได้เฉพาะแอดมิน');
  s = s && typeof s === 'object' ? s : {};
  const book = extBook_(s, EXT.tdf.what), got = tdfRead_(book, s, true), w = tdfWanted_(got.rows, s, readConfig_(ss_()) || {});
  const statuses = {}, types = {};
  got.rows.forEach(r => {
    const k = r.status || '(ว่าง)', t = TDF_TYPE[r.type] || r.type || '(ว่าง)';
    statuses[k] = (statuses[k] || 0) + 1;
    types[t] = (types[t] || 0) + 1;
  });
  const dates = got.rows.map(r => r.date).filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort();
  return {
    title: book.getName(), tabs: got.tabs, tab: got.tab.name, map: got.map, missing: got.missing,
    preview: got.missing.length ? null : {
      rows: got.rows.length, counted: w.counted, rc: Object.keys(w.want).filter(k => /:rc$/.test(k)).length, calc: Object.keys(w.want).filter(k => /:calc$/.test(k)).length,
      self: w.self, statuses: statuses, types: types, unknown: w.unknown,
      first: dates[0] || '', last: dates[dates.length - 1] || '',
    },
  };
}

/* ---------- วันหยุดราชการไทย (ปฏิทินวันหยุดสาธารณะของ Google) ---------- */

const TH_HOLIDAY_CAL = 'th.th#holiday@group.v.calendar.google.com';   // ชื่อภาษาไทย
const EN_HOLIDAY_CAL = 'en.th#holiday@group.v.calendar.google.com';   // ใช้แยกวันหยุดจริงกับวันสำคัญ (Observance)

// วันหยุดของปีนั้น [{ date, name }] ตัดวันสำคัญที่ไม่ใช่วันหยุดออก · เก็บผลไว้ 6 ชั่วโมง
function thaiHolidays(year, token) {
  who_(token);
  year = Math.floor(+year);
  if (!(year >= 2000 && year < 2100)) throw new Error('ปีไม่ถูกต้อง');
  const cache = CacheService.getScriptCache(), key = 'thhol_' + year, hit = cache.get(key);
  if (hit) return JSON.parse(hit);
  const fetchCal = id => {
    const res = UrlFetchApp.fetch('https://calendar.google.com/calendar/ical/' + encodeURIComponent(id) + '/public/basic.ics', { muteHttpExceptions: true });
    if (res.getResponseCode() !== 200) throw new Error('HTTP ' + res.getResponseCode());
    return parseIcs_(res.getContentText('UTF-8'));
  };
  let th;
  try { th = fetchCal(TH_HOLIDAY_CAL); } catch (e) { throw new Error('ดึงปฏิทินวันหยุดจาก Google ไม่ได้ (' + e.message + ')'); }
  let en = [];
  try { en = fetchCal(EN_HOLIDAY_CAL); } catch (e) { en = []; }
  const observance = {};
  en.forEach(ev => { if (/observance/i.test(ev.desc)) observance[ev.uid] = true; });
  const byDate = {};
  th.filter(ev => ev.date.slice(0, 4) === String(year) && !observance[ev.uid] && !/observance|วันสำคัญ|การปฏิบัติตาม/i.test(ev.desc))
    .forEach(ev => { byDate[ev.date] = byDate[ev.date] ? byDate[ev.date] + ' / ' + ev.name : ev.name; });
  const out = Object.keys(byDate).sort().map(d => ({ date: d, name: byDate[d] }));
  cache.put(key, JSON.stringify(out), 6 * 3600);
  return out;
}

// อ่านไฟล์ iCalendar: เหตุการณ์ทั้งวัน → [{ date, name, desc, uid }] (หลายวันแตกเป็นรายวัน)
function parseIcs_(text) {
  const lines = String(text).replace(/\r?\n[ \t]/g, '').split(/\r?\n/);
  const events = [];
  let ev = null;
  lines.forEach(line => {
    if (line === 'BEGIN:VEVENT') { ev = {}; return; }
    if (line === 'END:VEVENT') { if (ev && ev.start) events.push(ev); ev = null; return; }
    if (!ev) return;
    const i = line.indexOf(':');
    if (i < 0) return;
    const k = line.slice(0, i).split(';')[0], v = line.slice(i + 1).replace(/\\n/gi, ' ').replace(/\\([,;\\])/g, '$1').trim();
    if (k === 'DTSTART') ev.start = v.slice(0, 8);
    else if (k === 'DTEND') ev.end = v.slice(0, 8);
    else if (k === 'SUMMARY') ev.name = v;
    else if (k === 'DESCRIPTION') ev.desc = v;
    else if (k === 'UID') ev.uid = v;
  });
  const ymd = s => s.slice(0, 4) + '-' + s.slice(4, 6) + '-' + s.slice(6, 8);
  const next = d => { const t = new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10) + 1)); return t.toISOString().slice(0, 10); };
  const out = [];
  events.forEach(e => {
    if (!/^\d{8}$/.test(e.start)) return;
    const end = /^\d{8}$/.test(e.end || '') ? ymd(e.end) : '';
    let d = ymd(e.start), n = 0;
    do { out.push({ date: d, name: e.name || '', desc: e.desc || '', uid: e.uid || '' }); d = next(d); } while (end && d < end && ++n < 31);
  });
  return out;
}

/* ---------- รหัส PIN 4 หลักของแต่ละคน (ยืนยันตัวตอนกดปุ่มขั้นตอน) ---------- */
// เก็บแบบแฮชพร้อม salt ใน Script properties (คนที่เปิดชีตก็ไม่เห็น) · ใส่ผิด PIN_TRIES ครั้ง ล็อก PIN_LOCK_SECONDS

const PIN_TRIES = 5;
const PIN_LOCK_SECONDS = 300;
// 205 (ข้อ 6): ถูกล็อกซ้ำ = ล็อกนานขึ้นเท่าตัว (5 → 10 → 20 … นาที สูงสุด 6 ชั่วโมง) · นับรอบที่ถูกล็อกไว้ 6 ชั่วโมงหลังใส่ผิดครั้งล่าสุด · ใส่ถูก = เริ่มนับใหม่
// เดิมล็อก 5 นาทีเท่ากันทุกรอบ = เดา PIN 4 หลักได้ราว 1,440 ครั้งต่อวัน · ตอนนี้ไม่เกินราว 50 ครั้งต่อวัน
const PIN_LOCK_MAX = 21600;
const pinLockSecs_ = lv => Math.min(PIN_LOCK_MAX, PIN_LOCK_SECONDS * Math.pow(2, Math.max(0, lv - 1)));
const lockText_ = s => (s >= 3600 ? Math.ceil(s / 3600) + ' ชั่วโมง' : Math.max(1, Math.ceil(s / 60)) + ' นาที');

function pinKey_(u) {
  return 'PIN_' + (u.via === 'lpch' ? 'lpch:' + String(u.username).toLowerCase() : 'google:' + String(u.me || '').toLowerCase());
}

function pinHash_(salt, pin) {
  return Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, salt + ':' + pin, Utilities.Charset.UTF_8));
}

function pinRecord_(u) {
  if (!u || (u.via === 'lpch' ? !u.username : !u.me)) return null;
  try { return JSON.parse(propRead_(pinKey_(u)) || 'null'); } catch (e) { return null; }
}

// ทุกแถบ ทุกงาน: บันทึกใหม่ไม่ต้องใส่ PIN · แก้ไขหรือลบของที่บันทึกไว้แล้วต้องใส่ PIN ของคนที่เข้าสู่ระบบ (กติกาเดียวกับ pinFresh ในหน้าเว็บ)
// PIN ว่างแต่ต้องใส่ = PINNEED| ให้หน้าเว็บเปิดช่อง PIN · ยังไม่ได้ตั้ง PIN = PIN| (ตั้งรหัสใหม่)
function pinChange_(u, pin, change) {
  if (!change) return;
  if (String(pin == null ? '' : pin) === '' && pinRecord_(u)) throw new Error('PINNEED|การแก้ไขหรือลบต้องใส่รหัส PIN');
  checkPin_(u, pin);
}
// แก้เคสเดียวภายใต้ล็อก: อ่านแถวครั้งเดียว (เดิมอ่านก่อนล็อก 1 รอบ ในล็อกอีก 2–3 รอบ) แล้วคืนเคสหลังบันทึกจากค่าที่เขียน (ไม่อ่านกลับ)
// change(cur) = ต้องยืนยัน PIN ไหม (cur = null เมื่อไม่พบเคส) · build(cur, ss, cfg) คืนช่องที่จะเขียน
function caseEdit_(u, id, pin, change, build) {
  return withLock_(() => {
    const ss = ss_(), cfg = readConfig_(ss), x = openRow_(ss, 'cases', cfg, id);
    pinChange_(u, pin, change(x.cur));
    if (!x.row) throw new Error('ไม่พบเคสนี้ (อาจถูกลบไปแล้ว) โหลดหน้าใหม่แล้วลองอีกครั้ง');
    const set = build(x.cur, ss, cfg);
    if (REQ_.dry) return null;   // casesDo รอบตรวจ: ยังไม่เขียน
    const out = saveRow_(x, TABLES.cases.fields, set);
    if (x.pre) x.pre.vals = null;   // แถวที่อ่านล่วงหน้าใช้ได้ครั้งเดียว (เขียนแล้ว = อ่านใหม่ถ้าถูกเรียกอีก)
    return out;
  });
}
/**
 * API 74: คำสั่งเดียวกันกับทุกเคสของผู้ป่วยคนเดียว (หลายเทคนิค) ในรอบเดียว ล็อกเดียว · เดิมหน้าเว็บเรียกทีละเคส = ช้าเป็นเท่าตัว
 * fn = ชื่อฟังก์ชันใน CASE_BATCH · args = พารามิเตอร์หลัง id (ไม่รวม token) · คืนเคสหลังบันทึกตามลำดับ ids
 * ตรวจทุกเคสก่อน (PIN · ไม่พบเคส · ค่าที่ไม่ถูกต้อง) แล้วจึงเขียน: ผิดเคสใดเคสหนึ่ง = ไม่เขียนเลยสักเคส
 */
const CASE_BATCH = { fractionCase: 3, tagCase: 2, timeCase: 2, courseCase: 4, moveCase: 3, addFxCase: 3 };   // จำนวนพารามิเตอร์หลัง id
function casesDo(fn, ids, args, token) {
  if (!Object.prototype.hasOwnProperty.call(CASE_BATCH, fn)) throw new Error('คำสั่งนี้ใช้กับหลายเคสไม่ได้');
  ids = (Array.isArray(ids) ? ids : []).map(v => String(v == null ? '' : v)).filter((v, i, a) => v && a.indexOf(v) === i);
  if (!ids.length || ids.length > 20) throw new Error('จำนวนเคสไม่ถูกต้อง');
  args = Array.isArray(args) ? args.slice(0, CASE_BATCH[fn]) : [];
  while (args.length < CASE_BATCH[fn]) args.push('');
  const f = { fractionCase: fractionCase, tagCase: tagCase, timeCase: timeCase, courseCase: courseCase, moveCase: moveCase, addFxCase: addFxCase }[fn];
  const all = () => ids.map(id => f.apply(null, [id].concat(args, [token])));
  return withLock_(() => {
    const ss = ss_(), cfg = readConfig_(ss);
    try {
      REQ_.rows = openRows_(ss, 'cases', cfg, v => ids.indexOf(v) >= 0);   // แถวของทุกเคส: คอลัมน์ id รอบเดียว + แถวที่ต้องการ
      REQ_.dry = true;
      all();
      REQ_.dry = false;
      return all();
    } finally { REQ_.dry = false; REQ_.rows = null; }
  });
}
// อ่านเฉพาะคอลัมน์ที่ใช้ของตารางใหญ่ (อ่านทั้งตาราง = ช้าตามจำนวนช่อง) · คืนรายการแบบ readTable_ ที่มีเฉพาะ id + keys
// คอลัมน์ที่อยู่ห่างกันไม่เกิน 3 อ่านเป็นช่วงเดียว (ลดจำนวนรอบ)
function readCols_(ss, table, cfg, keys) {
  const def = tableDef_(table, cfg), sh = sheet_(ss, def.sheet);
  if (!sh) return [];
  const last = sh.getLastRow();
  if (last < 2) return [];
  const tz = tz_(ss), cv = rowConv_(def, headerOf_(sh), tz);
  if (cv.cols[0] < 0) return [];
  const want = def.fields.map((f, i) => ({ k: f[0], col: cv.cols[i] })).filter(x => (x.k === 'id' || keys.indexOf(x.k) >= 0) && x.col >= 0).sort((a, b) => a.col - b.col);
  const spans = [];
  want.forEach(x => { const sp = spans[spans.length - 1]; if (sp && x.col - sp.to <= 3) sp.to = x.col; else spans.push({ from: x.col, to: x.col }); x.span = spans.length - 1; });
  const data = spans.map(sp => sh.getRange(2, sp.from + 1, last - 1, sp.to - sp.from + 1).getValues());
  const out = [];
  for (let r = 0; r < last - 1; r++) {
    const o = {};
    want.forEach(x => { o[x.k] = cellText_(data[x.span][r][x.col - spans[x.span].from], tz); });
    if (o.id !== '') out.push(o);
  }
  return out;
}
// เคสเดียวตาม id: อ่านคอลัมน์ id แล้วอ่านเฉพาะแถวนั้น (เดิมอ่านทั้งชีต Cases = ช้ามากเมื่อข้อมูลเยอะ · บันทึกสถานะ fraction ค้าง)
const caseOf_ = id => {
  if (!id) return null;
  const ss = ss_(), cfg = readConfig_(ss), sh = sheet_(ss, tableDef_('cases', cfg).sheet);
  if (!sh || sh.getLastRow() < 2) return null;
  const header = headerOf_(sh), row = findRow_(sh, header.indexOf('id') + 1, id);
  return row ? rowAt_(ss, 'cases', cfg, sh, header, row) : null;
};
// มีรายการ id นี้ไหม: อ่านเฉพาะคอลัมน์ id (เดิมอ่านทั้งตาราง · แถบลงทะเบียน 2 หมื่นแถว = หลายวินาที)
const rowExists_ = (table, id) => {
  if (!id) return false;
  const sh = sheet_(ss_(), tableDef_(table).sheet);
  return !!sh && sh.getLastRow() > 1 && findRow_(sh, headerOf_(sh).indexOf('id') + 1, id) > 0;
};
const jsonList_ = v => { try { const a = JSON.parse(String(v || '[]')); return Array.isArray(a) ? a : []; } catch (e) { return []; } };
const has_ = v => String(v == null ? '' : v).trim() !== '';
// act = กลุ่มงาน (ตั้งค่า → รหัส PIN ในหน้าเว็บ: steps, edit, logs, fx, course, ptags, mqt, ptadd, duty, ct, appt, jobs, reg, bq) · แอดมินตั้ง config.pin[act] = false = ไม่ต้องใส่ PIN
// (ยังรู้ว่าใครทำจากบัญชีที่เข้าระบบ) · ไม่ระบุ act = ตรวจเสมอ
function checkPin_(u, pin, act) {
  if (act) { const cfg = readConfig_(ss_()) || {}; if (cfg.pin && cfg.pin[act] === false) return; }
  const rec = pinRecord_(u);
  if (!rec) throw new Error('PIN|ยังไม่ได้ตั้งรหัส PIN');
  const okKey = pinKey_(u) + ':' + String(pin == null ? '' : pin);
  if (REQ_.pinOk === okKey) return;   // ตรวจผ่านแล้วในคำขอนี้ (หลายเคสของผู้ป่วยคนเดียว)
  const cache = CacheService.getScriptCache(), key = 'pintry_' + pinKey_(u), lvKey = 'pinlv_' + pinKey_(u), lkKey = 'pinlk_' + pinKey_(u);
  const tries = +(cache.get(key) || 0);
  if (tries >= PIN_TRIES) {
    const until = +(cache.get(lkKey) || 0), wait = until > Date.now() ? Math.ceil((until - Date.now()) / 1000) : PIN_LOCK_SECONDS;
    throw new Error('ใส่รหัส PIN ผิด ' + PIN_TRIES + ' ครั้ง รอ ' + lockText_(wait) + 'แล้วลองใหม่');
  }
  if (!/^\d{4}$/.test(String(pin == null ? '' : pin)) || pinHash_(rec.s, String(pin)) !== rec.h) {
    const left = PIN_TRIES - tries - 1;
    if (left > 0) { cache.put(key, String(tries + 1), PIN_LOCK_SECONDS); throw new Error('รหัส PIN ไม่ถูกต้อง (ใส่ได้อีก ' + left + ' ครั้ง)'); }
    const lv = +(cache.get(lvKey) || 0) + 1, secs = pinLockSecs_(lv);   // 205 (ข้อ 6): ล็อกรอบที่ lv
    cache.put(key, String(PIN_TRIES), secs);
    cache.put(lkKey, String(Date.now() + secs * 1000), secs);
    cache.put(lvKey, String(lv), PIN_LOCK_MAX);
    alert_('pin_' + pinKey_(u), 'รหัส PIN ถูกล็อก', String(u.name || u.username || u.me || 'ผู้ใช้') + ' (' + String(u.username || u.me || '-') + ') ใส่รหัส PIN ผิด ' + PIN_TRIES + ' ครั้ง ถูกล็อก ' + lockText_(secs) + (lv > 1 ? ' (ครั้งที่ ' + lv + ' ติดกัน)' : '') + ' · ถ้าไม่ใช่เจ้าของบัญชี อาจมีคนพยายามใช้บัญชีนี้');
    throw new Error('รหัส PIN ไม่ถูกต้อง รอ ' + lockText_(secs) + 'แล้วลองใหม่');
  }
  if (tries || cache.get(lvKey)) { cache.remove(key); cache.remove(lvKey); cache.remove(lkKey); }   // ใส่ถูก = เริ่มนับใหม่
  REQ_.pinOk = okKey;
}

// ตั้งหรือเปลี่ยนรหัส PIN ของตัวเอง · มีรหัสอยู่แล้วต้องใส่ proof = { pin: รหัสเดิม } หรือ { password: รหัสผ่าน LPCH } (ลืม PIN)
function setPin(pin, proof, token) {
  const u = who_(token);
  pin = String(pin == null ? '' : pin);
  if (!/^\d{4}$/.test(pin)) throw new Error('รหัส PIN ต้องเป็นตัวเลข 4 หลัก');
  if (pinRecord_(u)) {
    proof = proof || {};
    if (proof.pin != null && proof.pin !== '') checkPin_(u, proof.pin);
    else if (proof.password && u.via === 'lpch') checkLpchPassword_(u.username, proof.password);
    else throw new Error('ใส่รหัส PIN เดิม' + (u.via === 'lpch' ? ' หรือรหัสผ่าน LPCH' : '') + ' เพื่อเปลี่ยนรหัส PIN');
  }
  const salt = Utilities.getUuid();
  propSave_(pinKey_(u), JSON.stringify({ s: salt, h: pinHash_(salt, pin), at: new Date().toISOString() }));
  ['pintry_', 'pinlv_', 'pinlk_'].forEach(k => CacheService.getScriptCache().remove(k + pinKey_(u)));
  return true;
}

// ลืม PIN: ตรวจรหัสผ่านกับ LPCH (เข้าสู่ระบบแล้วออกทันที) รหัสผ่านไม่ถูกเก็บที่นี่
function checkLpchPassword_(username, password) {
  const out = lpchCall_({ action: 'login', username: String(username), password: String(password) });
  try { lpchCall_({ action: 'logout', token: out.token }); } catch (e) { /* ปล่อยให้หมดอายุเอง */ }
}

/* ---------- ผู้ใช้: บัญชี LPCH RO Workspace หรือบัญชี Google ---------- */

/**
 * ผู้ใช้ของคำขอนี้ {via, name, username, role, me, owner, canEdit, isAdmin, lpchAdmin}
 * - เปิดลิงก์ LPCH (มี token): บันทึกได้เฉพาะ LPCH_EDIT_ROLES · แก้การตั้งค่าได้ถ้าเป็น MP และเป็นแอดมินของ LPCH หรืออยู่ในรายชื่อแอดมิน
 * - บัญชี Google ที่เป็นเจ้าของไฟล์หรือแอดมิน (เช่นเปิดจากเมนูในชีต): ทำได้ทุกอย่าง
 * - ปิด LPCH (LPCH_URL = -): ใช้บัญชี Google อย่างเดียวแบบเดิม
 * ยังไม่ได้เข้าสู่ระบบ → Error ที่ขึ้นต้นด้วย LOGIN| หน้าเว็บจะแสดงช่องเข้าสู่ระบบ
 */
function who_(token, ss, cfg) {
  const memo = REQ_.who || (REQ_.who = {}), key = 't:' + String(token == null ? '' : token);
  if (memo[key]) return (AUDIT_U_ = memo[key]);
  return (memo[key] = who0_(token, ss, cfg));
}
function who0_(token, ss, cfg) {
  ss = ss || ss_();
  cfg = cfg || readConfig_(ss) || {};
  if (token && token !== SHEET_DIALOG && /^[\w-]{20,200}$/.test(String(token))) cachePre_(['ssOwner_' + ss.getId(), 'lpch_' + token, pk_('ssTz')]);
  const g = adminInfo_(ss, cfg);
  const google = { via: 'google', name: g.me, username: '', role: '', me: g.me, owner: g.owner, canEdit: true, isAdmin: g.isAdmin, lpchAdmin: false };
  AUDIT_U_ = google;
  if (!lpchUrl_()) return google;
  // เปิด LPCH แล้ว: เว็บใช้บัญชี LPCH เสมอ (รวมเจ้าของไฟล์) บัญชี Google ใช้ได้เฉพาะหน้าที่เปิดจากเมนูในชีต
  // และต้องเป็นเจ้าของไฟล์หรืออีเมลในรายชื่อแอดมิน (Google ยืนยันตัวตนให้ ค่า SHEET_DIALOG ไม่ได้ให้สิทธิ์เพิ่มเอง)
  const googleAdmin = !!g.me && (g.me === g.owner || adminList_(cfg).indexOf(g.me) >= 0);
  const fromSheet = token === SHEET_DIALOG;
  let why = '';   // ไม่มี token = เพิ่งเปิดหน้า: แสดงช่องเข้าสู่ระบบเฉย ๆ ไม่ต้องมีข้อความเตือน
  if (token && !fromSheet) {
    const p = lpchUser_(token);
    if (!p.error) {
      const admins = adminList_(cfg);
      const listed = (!!p.email && admins.indexOf(p.email) >= 0) || admins.indexOf(p.username) >= 0;
      // canEdit = บันทึกได้อย่างน้อยหนึ่งแถบ (ตั้งค่า → แถบเมนู) · แอดมินต้องเป็น MP (p.canEdit) และเป็นแอดมินของ LPCH หรืออยู่ในรายชื่อแอดมิน
      // API 214 (SF1): แอดมินรองแบบทุกหมวด (ค่าเริ่มต้น) = เท่าแอดมินหลักทุกฟังก์ชัน (isAdmin + subFull) · แอดมินรองที่จำกัดหมวด = แบบเดิม (คำขอรออนุมัติ)
      const main = p.canEdit && (p.lpchAdmin || listed), se = main ? null : subEntry_(cfg, p), subFull = !!se && se.all !== false;
      const isAdmin = main || subFull, isSub = !!se && !subFull;
      const me = { via: 'lpch', isAdmin: isAdmin, isSub: isSub, role: p.role };
      const anyEdit = Object.keys(EDIT_VIEWS).reduce((a, t) => a.concat(EDIT_VIEWS[t]), []).some(v => userAccess_(cfg, v, me) === 'edit');
      const hubNm = staffName_(cfg, p), name = hubNm || p.name;   // API 218 (NM1): ชื่อในรายชื่อบุคลากรที่เลือกบัญชีนี้ไว้ก่อนชื่อบัญชี LPCH
      if (hubNm && hubNm !== p.name) nmAliasNote_(p.name, hubNm);
      return (AUDIT_U_ = { via: 'lpch', name: name, lpName: p.name, username: p.username, role: p.role, me: p.email, owner: g.owner,
        canEdit: anyEdit, isAdmin: isAdmin, isSub: isSub, subFull: subFull, lpchAdmin: p.lpchAdmin, sub: isSub ? subTabs_(cfg, p) : [] });
    }
    why = p.error;
  }
  if (fromSheet && googleAdmin) return Object.assign(google, { isAdmin: true });
  throw new Error('LOGIN|' + why);
}

// บันทึกได้เมื่อตำแหน่งของผู้ใช้บันทึกได้อย่างน้อยหนึ่งแถบใน views (ไม่ระบุ = แถบไหนก็ได้) · บัญชี Google (เจ้าของไฟล์/แอดมิน) บันทึกได้ทุกแถบ
function requireEdit_(token, views) {
  const ss = ss_(), cfg = readConfig_(ss) || {};
  const u = who_(token, ss, cfg);
  if (u.via === 'google') return u;
  const list = views || Object.keys(EDIT_VIEWS).reduce((a, t) => a.concat(EDIT_VIEWS[t]), []);
  if (!list.some(v => userAccess_(cfg, v, u) === 'edit')) {
    throw new Error('ตำแหน่ง ' + (u.isAdmin ? 'Admin (แอดมิน)' : u.isSub ? 'แอดมินรอง (' + (u.role || '-') + ')' : u.role || '-') + ' บันทึกในแถบนี้ไม่ได้ (บัญชี ' + u.username + ' ดูได้อย่างเดียว) · แอดมินเปิดสิทธิ์ได้ที่ ตั้งค่า → แถบเมนู');
  }
  return u;
}

// แอดมิน: ดึงสมาชิกที่ใช้งานอยู่และตำแหน่งจาก LPCH RO Workspace (คำสั่ง directory) ใช้ตั้งสิทธิ์รายแถบ และเชื่อมบัญชีของนักฟิสิกส์ / แพทย์ ในตั้งค่า
// ส่งอีเมลด้วยถ้า LPCH ส่งมา · ไม่เก็บรายชื่อไว้ที่นี่
function lpchMembers(token) {
  const u = who_(token);
  if (!u.isAdmin && !subAll_(u)) throw new Error('ดูรายชื่อสมาชิกได้เฉพาะแอดมิน');   // API 105: แอดมินรองแบบทุกหมวดดูได้ (ใช้ตั้งสิทธิ์ในคำขอ)
  if (u.via !== 'lpch') throw new Error('ดึงรายชื่อได้เมื่อเข้าสู่ระบบด้วยบัญชี LPCH RO Workspace');
  const out = lpchCall_({ action: 'directory', token: String(token) });
  const users = (Array.isArray(out.users) ? out.users : []).map(x => ({ username: String(x.username || ''), name: String(x.fullName || x.username || ''), role: String(x.role || ''), email: String(x.email || x.mail || x.emailAddress || '').trim().toLowerCase() || lmailOf_(x.username) })).filter(x => x.username);   // API 166: ไม่มีอีเมลในรายชื่อ = อีเมลที่ได้ตอนเข้าสู่ระบบ
  const roles = LPCH_ROLES.slice();
  users.forEach(x => { if (x.role && roles.indexOf(x.role) < 0) roles.push(x.role); });
  keepDutyMembers_(users);
  return { roles: roles, users: users };
}

function lpchUrl_() {
  let v = null;
  try { v = propRead_('LPCH_URL'); } catch (e) { v = null; }
  v = String(v == null || v === '' ? LPCH_URL : v).trim();
  return v === '-' ? '' : v;
}

// 20 พ.ย.: LPCH ไม่ว่างชั่วคราว = ข้อผิดพลาดของ Apps Script ฝั่ง LPCH ที่ลองใหม่แล้วมักผ่าน (LockService ของ LPCH รอคิวไม่ทัน ฯลฯ)
// เจอที่หน้าเข้าสู่ระบบ: "Error: Lock timeout: another process was holding the lock for too long." · ไม่รวมข้อความเรื่องรหัสผ่าน / บัญชี (ลองซ้ำ = นับพยายามผิดเพิ่ม)
const LPCH_BUSY_RE = /lock timeout|holding the lock for too long|service invoked too many times|exceeded maximum execution time|service spreadsheets (failed|timed out)|service error: spreadsheets/i;
const LPCH_BUSY_MSG = 'ระบบเข้าสู่ระบบกลาง LPCH RO Workspace ไม่ว่างชั่วคราว (มีผู้ใช้พร้อมกันหลายคน) · รอสักครู่แล้วลองอีกครั้ง';
const LPCH_GRACE_SECONDS = 1800;   // ผลตรวจบัญชีครั้งล่าสุดที่ผ่าน ใช้ต่อได้นานเท่านี้ระหว่าง LPCH ไม่ว่าง (ผู้ที่เข้าระบบอยู่แล้วทำงานต่อได้)
// เรียก API ของ LPCH RO Workspace (doPost) โยนข้อความผิดพลาดของ LPCH ต่อ · LPCH ไม่ว่างชั่วคราว = ลองใหม่เองไม่เกิน 2 ครั้ง (รวมไม่เกิน ~25 วินาที)
function lpchCall_(req) {
  const url = lpchUrl_();
  if (!url) throw new Error('ยังไม่ได้เชื่อมกับ LPCH RO Workspace (ตั้ง Script property LPCH_URL)');
  const t0 = Date.now();
  let res = null, body = '', out = null;
  for (let i = 0; ; i++) {
    try { res = UrlFetchApp.fetch(url, { method: 'post', contentType: 'application/json', payload: JSON.stringify(req), muteHttpExceptions: true }); }
    catch (e) {   // 2026-11-26.1: exception มี URL ของ Workspace = ไม่ส่งข้อความดิบกลับ
      if (i >= 1 || Date.now() - t0 > 25000) throw new Error('เชื่อมต่อ LPCH RO Workspace ไม่ได้ชั่วคราว ลองใหม่อีกครั้ง');
      try { Utilities.sleep(1200); } catch (x) { /* ไม่มี sleep (ทดสอบ) */ }
      continue;
    }
    body = String(res.getContentText('UTF-8') || '');
    out = null;
    try { out = JSON.parse(body); } catch (e) { out = null; }
    if (!out || out.ok || !LPCH_BUSY_RE.test(String(out.error || '')) || i >= 2 || Date.now() - t0 > 25000) break;
    Utilities.sleep(i ? 2500 : 1200);
  }
  if (out && !out.ok && LPCH_BUSY_RE.test(String(out.error || ''))) {
    console.log('lpch busy ' + String(req && req.action) + ': ' + String(out.error).slice(0, 200));
    const e = new Error(LPCH_BUSY_MSG);
    e.lpchBusy = true;
    throw e;
  }
  if (!out) {
    // สคริปต์ของ LPCH พังหรือถูกวางโค้ดอื่นทับ: Apps Script ตอบหน้า Error (HTML, HTTP 200) เช่น "Script function not found: doPost"
    const why = ((/<title>Error<\/title>[\s\S]*<div[^>]*>([^<]{3,200})<\/div>\s*<\/body>/.exec(body) || [])[1] || '').trim();
    if (/doPost/.test(why)) throw new Error('เชื่อมต่อ LPCH RO Workspace ไม่ได้: Apps Script ที่ LPCH_URL ไม่มี doPost (' + why + ') แปลว่าโปรเจกต์ของ LPCH ถูกวางโค้ดอื่นทับ เช่น Code.gs ของระบบนี้ · ผู้ดูแล: วาง Code.gs ของ LPCH RO Workspace กลับในโปรเจกต์ LPCH แล้ว Deploy เวอร์ชันใหม่');
    throw new Error('เชื่อมต่อ LPCH RO Workspace ไม่ได้ (HTTP ' + res.getResponseCode() + (why ? ': ' + why : '') + ') ผู้ดูแล: ตรวจ LPCH_URL และ Deploy ของ LPCH แบบ Who has access: Anyone');
  }
  if (!out.ok) throw new Error(out.error || 'LPCH RO Workspace ตอบกลับไม่สำเร็จ');
  return out;
}

// สมาชิก LPCH ที่ใช้งานอยู่ทุกคนดูได้ บันทึกได้เฉพาะ LPCH_EDIT_ROLES
function lpchProfile_(u) {
  if (!u || !u.username) return { error: 'ไม่พบบัญชี LPCH RO Workspace' };
  const role = String(u.role || '');
  return {
    username: String(u.username), name: String(u.fullName || u.username), role: role,
    email: String(u.email || '').trim().toLowerCase(),
    lpchAdmin: u.isAdmin === true || String(u.isAdmin).toUpperCase() === 'TRUE',
    canEdit: LPCH_EDIT_ROLES.indexOf(role) >= 0,
  };
}

// สมาชิกเจ้าของ token (ถาม LPCH ด้วยคำสั่ง me) เก็บผลไว้ LPCH_CHECK_SECONDS ระงับบัญชีใน LPCH ก็ใช้ที่นี่ไม่ได้ด้วย
function lpchUser_(token) {
  token = String(token || '');
  if (!/^[\w-]{20,200}$/.test(token)) return { error: 'การเข้าสู่ระบบไม่ถูกต้อง กรุณาเข้าสู่ระบบอีกครั้ง' };
  const key = 'lpch_' + token;
  const hit = reqCacheGet_(key);
  if (hit) return JSON.parse(hit);
  let p;
  try { p = lpchProfile_(lpchCall_({ action: 'me', token: token }).user); } catch (e) {
    if (e.message !== 'session_expired') {
      // 20 พ.ย.: LPCH ไม่ว่างชั่วคราว = ใช้ผลตรวจครั้งล่าสุดที่ผ่านของ token นี้ต่อ (ไม่เกิน LPCH_GRACE_SECONDS) แล้วถามใหม่ในอีก 1 นาที · ไม่มีผลเดิม = แจ้งตามจริง ไม่ออกจากระบบ
      const old = e.lpchBusy ? CacheService.getScriptCache().get('lpchOk_' + token) : null;
      if (!old) throw e;
      reqCachePut_(key, old, 60);
      return JSON.parse(old);
    }
    p = { error: 'การเข้าสู่ระบบด้วยบัญชี LPCH หมดอายุ กรุณาเข้าสู่ระบบอีกครั้ง' };
  }
  reqCachePut_(key, JSON.stringify(p), LPCH_CHECK_SECONDS);
  if (p.error) CacheService.getScriptCache().remove('lpchOk_' + token);
  else CacheService.getScriptCache().put('lpchOk_' + token, JSON.stringify(p), LPCH_GRACE_SECONDS);
  if (!p.error) lmailNote_(p);   // API 166
  return p;
}

// ผลการเข้าสู่ระบบของ LPCH ({token, user}) → {token, ...สมาชิก}
// late (API 174) = จดอีเมลทีหลัง (หลังบอกคำขออ่านข้อมูลที่รออยู่)
function lpchFinish_(out, late) {
  const p = lpchProfile_(out.user);
  if (p.error) throw new Error(p.error);
  const c = CacheService.getScriptCache();
  if (typeof c.putAll === 'function') { const o = {}; o['lpch_' + out.token] = JSON.stringify(p); c.putAll(o, LPCH_CHECK_SECONDS); o['lpchOk_' + out.token] = o['lpch_' + out.token]; delete o['lpch_' + out.token]; c.putAll(o, LPCH_GRACE_SECONDS); }
  else { c.put('lpch_' + out.token, JSON.stringify(p), LPCH_CHECK_SECONDS); c.put('lpchOk_' + out.token, JSON.stringify(p), LPCH_GRACE_SECONDS); }
  if (!late) lmailNote_(p);   // API 166
  return Object.assign({ token: out.token }, p);
}

// ช่องเข้าสู่ระบบในหน้าเว็บ: ชื่อผู้ใช้ (หรืออีเมล) และรหัสผ่านตรวจที่ LPCH ไม่เก็บที่นี่
// API 89: have = { pack } (หน้าเว็บรุ่นใหม่) = ส่งข้อมูลทั้งหมดมาพร้อมผลเข้าสู่ระบบ (ไม่ต้องเรียก getData อีกรอบ)
// API 174: have.nonce = หน้าเว็บเรียก getData({wait: nonce}) พร้อมกัน (อ่านข้อมูลระหว่างรอ LPCH) · ไม่ส่งข้อมูลกลับในคำขอนี้
// 205 (ข้อ 6): นับรหัสผ่านผิดต่อชื่อผู้ใช้ · ผิด LOGIN_TRIES ครั้งภายใน 15 นาที = ไม่ส่งไปตรวจที่ LPCH อีกจนครบ 15 นาที (เดิมไม่นับ)
const LOGIN_TRIES = 10, LOGIN_LOCK_SECONDS = 900;
const loginKey_ = name => 'lgf_' + String(name == null ? '' : name).trim().toLowerCase().slice(0, 120);
function lpchLogin(username, password, have) {
  const ua = have && typeof have === 'object' ? signupText_(have.ua, 300) : '';   // API 126: เบราว์เซอร์ (บัญชีของฉัน → อุปกรณ์)
  const nonce = parNonce_(have && typeof have === 'object' ? have.nonce : '');
  const lk = loginKey_(username), cache = CacheService.getScriptCache();
  let fails = 0;
  try { fails = +(cache.get(lk) || 0); } catch (e) { fails = 0; }
  if (String(username || '').trim() && fails >= LOGIN_TRIES) {
    if (nonce) parMark_('lgw_' + nonce, '{"e":1}');
    throw new Error('ใส่รหัสผ่านผิด ' + LOGIN_TRIES + ' ครั้ง รอ 15 นาทีแล้วลองใหม่ · ลืมรหัสผ่าน = กด "ลืมรหัสผ่าน" ที่ LPCH RO Workspace');
  }
  const ask = () => {
    try {
      const out = lpchCall_(Object.assign({ action: 'login', username: String(username || ''), password: String(password || '') }, ua ? { ua: ua } : {}));
      if (fails) { try { cache.remove(lk); } catch (e) { /* หมดอายุเอง */ } }
      return out;
    } catch (e) {   // LPCH ตอบว่าไม่สำเร็จ (ชื่อผู้ใช้ / รหัสผ่าน) = นับ · เชื่อมต่อไม่ได้ / ระบบไม่ว่าง = ไม่นับ
      if (!e.lpchBusy && !/^เชื่อมต่อ LPCH|^ยังไม่ได้เชื่อม/.test(String(e && e.message || '')) && String(username || '').trim()) { try { cache.put(lk, String(fails + 1), LOGIN_LOCK_SECONDS); } catch (x) { /* นับไม่ได้ */ } }
      throw e;
    }
  };
  const r = parLogin_(nonce, ask,
    'กรอกชื่อผู้ใช้และรหัสผ่าน', 'ชื่อผู้ใช้ + รหัสผ่าน', ua);   // API 98 บันทึกการเข้าสู่ระบบ · API 154 กลุ่ม Telegram login
  if (!nonce && have && typeof have === 'object' && have.pack && r.token) { try { r.data = getData({ pack: 1 }, r.token); } catch (e) { console.log('lpchLogin data ' + e); } }
  return r;
}

/* ---------- API 174 (3 ธ.ค.): เข้าสู่ระบบ / เปิดหน้าเว็บเร็วขึ้น ----------
 * เดิม: ตรวจกับ LPCH (1–3 วินาที) → บันทึก log + Telegram → อ่านข้อมูล ต่อกันในคำขอเดียว
 * ใหม่: หน้าเว็บเรียกสองคำขอพร้อมกัน (Apps Script รันพร้อมกันได้)
 *   ก. lpchLogin / lpchSso / lpchCheck = ตรวจกับ LPCH · ผ่านแล้วผูกผลไว้ในแคช (lgw_<nonce> = token · lpch_<token> = บัญชี) แล้วค่อยบันทึก log + Telegram (ยังทำทุกครั้ง)
 *   ข. getData({wait: nonce} / {par: 1}) = อ่านสำเนาตารางในแคชระหว่างรอ · ส่งข้อมูลหลัง ก. ผูกผลแล้วเท่านั้น (LPCH ยืนยันแล้ว) · ก. ไม่ผ่าน = ข. ไม่ส่งอะไร
 * nonce = ค่าสุ่มของหน้าเว็บ (ใช้ครั้งเดียว ลบทันทีที่ ข. อ่าน) · ไม่ได้ผลภายในเวลา = ข. แจ้ง LGW| แล้วหน้าเว็บโหลดแบบเดิม */
const PAR_RE_ = /^[A-Za-z0-9_-]{22,64}$/, PAR_START_MS = 6000, PAR_WAIT_MS = 45000, PAR_FAIL = 'LGW|รอผลเข้าสู่ระบบไม่ได้';
const parNonce_ = v => (PAR_RE_.test(String(v == null ? '' : v)) ? String(v) : '');
function parMark_(k, v) { try { CacheService.getScriptCache().put(k, v, 120); } catch (e) { /* คำขออ่านข้อมูลรอไม่ได้ = หน้าเว็บโหลดแบบเดิม */ } }
// ask() = คำสั่งของ LPCH (login / ssoRedeem) · ผลเหมือน lpchFinish_ + บันทึก log + Telegram
function parLogin_(nonce, ask, howLog, howTg, ua) {
  if (nonce) parMark_('lgm_' + nonce, '1');
  let r;
  try { r = lpchFinish_(ask(), !!nonce); } catch (e) { if (nonce) parMark_('lgw_' + nonce, '{"e":1}'); throw e; }
  if (nonce) { parMark_('lgw_' + nonce, JSON.stringify({ t: r.token })); lmailNote_(r); }
  txsLoginLog_(r, howLog);   // API 98
  loginTg_(r, howTg, ua);   // API 154
  return r;
}
// กดปุ่มจาก LPCH RO Workspace (?sso=…): หน้าเว็บแลกบัตรผ่านเอง (แทนการแลกใน doGet ก่อนส่งหน้าเว็บ)
function lpchSso(ticket, have) {
  const t = String(ticket == null ? '' : ticket).slice(0, 500);
  if (!t) throw new Error('ไม่พบบัตรผ่านจาก LPCH RO Workspace · กดปุ่มที่ RO Workspace อีกครั้ง');
  const nonce = parNonce_(have && typeof have === 'object' ? have.nonce : '');
  return parLogin_(nonce, () => lpchCall_({ action: 'ssoRedeem', ticket: t }), 'ปุ่มจาก LPCH RO Workspace', 'ปุ่มจาก LPCH RO Workspace', '');
}
// เปิดหน้าเว็บที่มี token: ตรวจบัญชีกับ LPCH (ผลตรวจในแคชยังไม่หมดอายุ = ตอบทันที) พร้อมกับ getData({par: 1}) · ไม่ส่งข้อมูลใด ๆ
function lpchCheck(token) {
  token = String(token == null ? '' : token);
  if (!/^[\w-]{20,200}$/.test(token)) return { ok: false };
  if (CacheService.getScriptCache().get('lpch_' + token)) return { ok: true };
  parMark_('lpchq_' + token, '1');
  let p;
  try { p = lpchUser_(token); } catch (e) { parMark_('lpchq_' + token, 'x'); throw e; }
  return { ok: !p.error };
}
// getData({wait}): รอ ก. ผูก token (อ่านสำเนาตารางระหว่างรอ เมื่อเห็นว่า ก. เริ่มแล้ว) · ก. ไม่ผ่าน / ไม่มา = LGW|
function parWait_(nonce, ss, config) {
  if (!nonce) throw new Error(PAR_FAIL);
  const c = CacheService.getScriptCache(), t0 = Date.now(), kw = 'lgw_' + nonce, km = 'lgm_' + nonce;
  let pre = false;
  for (;;) {
    const got = c.getAll([kw, km]) || {};
    if (got[kw]) {
      try { if (typeof c.removeAll === 'function') c.removeAll([kw, km]); else c.remove(kw); } catch (e) { /* หมดอายุเอง 2 นาที */ }   // ใช้ครั้งเดียว (ส่งซ้ำ = ไม่มีทั้งผลและเครื่องหมาย)
      let o = null;
      try { o = JSON.parse(got[kw]); } catch (e) { o = null; }
      if (o && typeof o.t === 'string' && o.t) return o.t;
      throw new Error(PAR_FAIL);
    }
    const ms = Date.now() - t0;
    if (ms > PAR_WAIT_MS || (!got[km] && ms > PAR_START_MS)) throw new Error(PAR_FAIL);
    if (got[km] && !pre) { pre = true; tablesPre_(ss, config); continue; }
    Utilities.sleep(100);
  }
}
// getData({par}) ของ token เดิม: ผลตรวจบัญชีในแคชหมดอายุ และ lpchCheck กำลังถาม LPCH = อ่านสำเนาตารางระหว่างรอ · ไม่ได้ผล = who_ ถาม LPCH เองแบบเดิม
function parTok_(token, ss, config) {
  if (!/^[\w-]{20,200}$/.test(token)) return;
  const c = CacheService.getScriptCache(), k = 'lpch_' + token, kq = 'lpchq_' + token, t0 = Date.now();
  let pre = false;
  for (;;) {
    const got = c.getAll([k, kq]) || {};
    if (got[k]) { if (REQ_.cache) REQ_.cache[k] = got[k]; return; }
    const q = got[kq], ms = Date.now() - t0;
    if (q === 'x' || ms > PAR_WAIT_MS || (!q && ms > PAR_START_MS)) return;
    if (q && !pre) { pre = true; tablesPre_(ss, config); continue; }
    Utilities.sleep(100);
  }
}
// อ่าน + แตกสำเนาตารางทุกตาราง (ยังไม่รู้ตำแหน่งของผู้ใช้) ไว้ใน REQ_ · tablesFor_ ใช้ต่อ (ไม่อ่านแคชซ้ำ) · ไม่ส่งออกจนกว่าจะรู้ผู้ใช้
function tablesPre_(ss, config) {
  try {
    const td = today_(ss), now0 = Date.now(), ex = '.' + strHash_(JSON.stringify(extraFields_(config || {}))), keys = [];
    Object.keys(OUT_TABLES).forEach(k => { if (SNAP_SKIP.indexOf(k) < 0) { keys.push(k + (k === 'cases' ? ex : '')); if (k === 'bq') keys.push('bq.r'); } });
    snapPreload_(keys, (key, m) => m.td === td && now0 - m.b < SNAP_FULL_MS);
    const dec = {};
    Object.keys(REQ_.snap || {}).forEach(key => { dec[key] = snapGet_(key); });
    REQ_.snapDec = dec;
    REQ_.snapPre = true;
    tableVers_();
  } catch (e) { REQ_.snap = {}; REQ_.snapDec = null; REQ_.snapPre = false; console.log('tablesPre_ ' + e); }
}

/* ---------- API 125 (24 พ.ย.): สมัครสมาชิก / ลืมรหัสผ่าน จากหน้าเข้าสู่ระบบของ RT Hub ----------
 * บัญชีเก็บที่ LPCH RO Workspace ที่เดียว: ส่งต่อคำสั่ง rolesGet / register / forgotPassword / resetPassword ของ RO Workspace
 * (คำสั่งเดียวกับหน้าสมัครสมาชิกของ RO Workspace · ไม่ต้องเข้าสู่ระบบ) · บัญชีเดียวใช้ได้ทั้ง RO Workspace, RT Hub และแอปอื่นที่เชื่อม
 * ไม่เก็บรหัสผ่านหรือข้อมูลผู้สมัครที่นี่ ไม่เขียนลง log · ผู้ดูแลระบบ RO Workspace อนุมัติที่หน้าจัดการสมาชิกของ RO Workspace
 * จำกัดจำนวนคำขอรวมต่อ 10 นาที (กันการยิงซ้ำจนโควตา UrlFetch หมด) · RO Workspace จำกัดการขอรหัสต่อบัญชีอีกชั้น
 */
const SIGNUP_LIMIT_ = { reg: 20, pw: 40, code: 30 };
const SIGNUP_USER_RE_ = /^[a-z0-9._-]{3,30}$/;
const SIGNUP_EMAIL_RE_ = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;
const LPCH_OLD_MSG = 'LPCH RO Workspace ยังไม่รองรับคำสั่งนี้จากระบบอื่น · สมัครสมาชิก / ตั้งรหัสผ่านใหม่ที่หน้า LPCH RO Workspace ได้เลย';
const lpchOld_ = e => /ไม่รู้จักคำสั่ง/.test(String((e && e.message) || ''));
function signupGuard_(kind) {
  if (!lpchUrl_()) throw new Error('ระบบนี้ไม่ได้เชื่อมกับ LPCH RO Workspace (ใช้บัญชี Google) · สมัครสมาชิกที่นี่ไม่ได้');
  const c = CacheService.getScriptCache(), k = 'signup_' + kind + '_' + Math.floor(Date.now() / 600000);
  const n = Number(c.get(k) || 0);
  if (n >= SIGNUP_LIMIT_[kind]) throw new Error('มีคำขอจำนวนมากในช่วงนี้ · รอสักครู่แล้วลองอีกครั้ง');
  c.put(k, String(n + 1), 660);
}
// API 140: จำกัดต่อบัญชี (นอกจากจำกัดรวมของ signupGuard_) · คืนค่าที่นับอยู่และฟังก์ชันเพิ่ม / ล้าง
function pwLimit_(kind, login, max, sec, msg) {
  const c = CacheService.getScriptCache(), k = 'pwl_' + kind + '_' + String(login).slice(0, 120), n = Number(c.get(k) || 0);
  if (n >= max) throw new Error(msg);
  return { add: () => c.put(k, String(n + 1), sec), clear: () => c.remove(k) };
}
const PW_ASK_MAX = 3, PW_ASK_SEC = 3600, PW_TRY_MAX = 5, PW_TRY_SEC = 900;
const signupText_ = (v, n) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n);
// ตำแหน่งให้เลือกในหน้าสมัคร (ตามที่ผู้ดูแล RO Workspace ตั้งไว้ · จำไว้ 10 นาที) · RO Workspace รุ่นก่อนมี rolesGet = รายการตั้งต้น
function lpchRoles() {
  if (!lpchUrl_()) return { roles: [] };
  const c = CacheService.getScriptCache(), hit = c.get('lpchRoles');
  if (hit) return { roles: JSON.parse(hit) };
  let roles = [];
  try {
    const out = lpchCall_({ action: 'rolesGet' });
    roles = (Array.isArray(out.roles) ? out.roles : []).map(r => ({ code: signupText_(r && r.code, 20), label: signupText_(r && (r.label || r.code), 60) })).filter(r => r.code);
  } catch (e) {
    if (!lpchOld_(e)) throw e;
  }
  if (!roles.length) roles = LPCH_ROLES.map(x => ({ code: x, label: x }));
  c.put('lpchRoles', JSON.stringify(roles), 600);
  return { roles: roles };
}
/* ---------- API 158 (28 พ.ย.): สมัครสมาชิกต้องยืนยันอีเมลด้วยรหัส 6 หลัก ----------
 * ขั้นที่ 1 signupCode(email): ส่งรหัสไปที่อีเมลนั้น (MailApp ของ RT Hub · ใช้ได้ 15 นาที · ขอใหม่ = รหัสเดิมใช้ไม่ได้)
 * ขั้นที่ 2 lpchRegister(rec.code): รหัสต้องตรงกับอีเมลที่สมัครจึงส่งต่อไป RO Workspace · สมัครสำเร็จ = รหัสนั้นใช้ไม่ได้อีก
 * เก็บเฉพาะค่าแฮชของรหัส (+ salt) ใน Cache · ไม่เขียนอีเมลหรือรหัสลง log · ขอรหัสได้ 3 ครั้ง / อีเมล / ชั่วโมง · ใส่ผิด 5 ครั้ง = รอ 15 นาที
 */
const SIGNUP_CODE_SEC = 900, SIGNUP_CODE_ASK = 3, SIGNUP_CODE_TRY = 5;
const signupCodeKey_ = email => 'sucode_' + String(email).slice(0, 120);
const signupCodeHash_ = (salt, code) => Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(salt) + ':' + String(code)).map(b => ((b + 256) % 256).toString(16).padStart(2, '0')).join('');
const signupMask_ = email => { const m = /^([^@]*)@(.+)$/.exec(String(email)) || []; return String(m[1] || '').slice(0, 2) + '***@' + String(m[2] || ''); };
function signupCode(email) {
  const e = signupText_(email, 120).toLowerCase();
  if (!e) throw new Error('กรุณากรอกอีเมล');
  if (e.length > 100 || !SIGNUP_EMAIL_RE_.test(e)) throw new Error('รูปแบบอีเมลไม่ถูกต้อง');
  signupGuard_('code');
  const lim = pwLimit_('sucode', e, SIGNUP_CODE_ASK, 3600, 'ขอรหัสยืนยันของอีเมลนี้หลายครั้งแล้ว · ใช้รหัสล่าสุดในอีเมล หรือรอ 1 ชั่วโมงแล้วขอใหม่');
  if (MailApp.getRemainingDailyQuota() < 1) throw new Error('วันนี้ระบบส่งอีเมลครบโควตาแล้ว · ลองใหม่พรุ่งนี้ หรือติดต่อผู้ดูแลระบบ');
  const hex = String(Utilities.getUuid()).replace(/[^0-9a-f]/gi, ''), salt = hex.slice(0, 8) || 's';
  const code = String((parseInt(hex.slice(-12) || '0', 16) || 0) % 1000000).padStart(6, '0');
  const c = CacheService.getScriptCache(), key = signupCodeKey_(e);
  c.put(key, JSON.stringify({ s: salt, h: signupCodeHash_(salt, code) }), SIGNUP_CODE_SEC);
  const note = 'กรอกรหัสนี้ในหน้าสมัครสมาชิก · ใช้ได้ ' + (SIGNUP_CODE_SEC / 60) + ' นาที', not = 'ถ้าคุณไม่ได้สมัครสมาชิก ไม่ต้องทำอะไร (ไม่มีรหัสนี้ สมัครด้วยอีเมลนี้ไม่ได้)';
  try {
    MailApp.sendEmail({ to: e, subject: '[RT Hub] รหัสยืนยันการสมัครสมาชิก', name: 'LPCH RT Hub',
      body: 'รหัสยืนยันการสมัครสมาชิก LPCH RT Hub\n\n' + code + '\n\n' + note + '\n' + not,
      htmlBody: '<p>รหัสยืนยันการสมัครสมาชิก LPCH RT Hub</p><p style="font-size:28px;font-weight:700;letter-spacing:6px">' + code + '</p><p>' + note + '</p><p style="color:#666">' + not + '</p>' });
  } catch (x) {
    c.remove(key);
    console.log('signupCode: ส่งอีเมลไม่สำเร็จ');
    throw new Error('ส่งอีเมลรหัสยืนยันไม่สำเร็จ · ตรวจอีเมลแล้วลองใหม่อีกครั้ง');
  }
  lim.add();
  return { to: signupMask_(e), min: SIGNUP_CODE_SEC / 60 };
}
// ตรวจรหัสก่อนสมัคร: ไม่มี / หมดอายุ = บอกให้ขอใหม่ (ไม่นับครั้ง) · ผิด = นับครั้ง · ถูก = คืนตัวนับ (ล้างหลังสมัครสำเร็จ)
function signupCodeCheck_(email, code) {
  const lim = pwLimit_('sutry', email, SIGNUP_CODE_TRY, SIGNUP_CODE_SEC, 'ใส่รหัสยืนยันผิดหลายครั้ง · รอ 15 นาทีแล้วขอรหัสใหม่');
  let o = null;
  try { o = JSON.parse(CacheService.getScriptCache().get(signupCodeKey_(email)) || 'null'); } catch (e) { o = null; }
  if (!o || !o.h) throw new Error('รหัสยืนยันหมดอายุ หรือยังไม่ได้ขอรหัสสำหรับอีเมลนี้ · กด "ส่งรหัสยืนยัน" แล้วใช้รหัสใหม่');
  if (signupCodeHash_(o.s, code) !== o.h) { lim.add(); throw new Error('รหัสยืนยันไม่ถูกต้อง · ใช้รหัสล่าสุดที่ส่งไปที่อีเมลนี้'); }
  return lim;
}
const signupCodeDone_ = (email, lim) => { CacheService.getScriptCache().remove(signupCodeKey_(email)); if (lim) lim.clear(); };
// สมัครสมาชิก: RO Workspace ตั้งให้รออนุมัติ (ค่าตั้งต้น) = { status: 'pending', message } · ไม่ต้องรอ = เข้าสู่ระบบให้เลยเหมือน lpchLogin
function lpchRegister(rec, have) {
  rec = rec && typeof rec === 'object' ? rec : {};
  const username = signupText_(rec.username, 40).toLowerCase(), fullName = signupText_(rec.fullName, 100), role = signupText_(rec.role, 30);
  const email = signupText_(rec.email, 120).toLowerCase(), phone = signupText_(rec.phone, 40), password = String(rec.password == null ? '' : rec.password);
  if (!fullName) throw new Error('กรุณากรอกชื่อ-นามสกุล');
  if (fullName.length > 80) throw new Error('ชื่อยาวเกินไป');
  if (!role) throw new Error('กรุณาเลือกตำแหน่ง');
  if (!SIGNUP_USER_RE_.test(username)) throw new Error('ชื่อผู้ใช้ต้องเป็นภาษาอังกฤษ ตัวเลข หรือ . _ - ความยาว 3–30 ตัวอักษร');
  if (!email) throw new Error('กรุณากรอกอีเมล (ใช้รับรหัสเมื่อลืมรหัสผ่าน)');
  if (email.length > 100 || !SIGNUP_EMAIL_RE_.test(email)) throw new Error('รูปแบบอีเมลไม่ถูกต้อง');
  if (password.length < 8) throw new Error('รหัสผ่านต้องมีอย่างน้อย 8 ตัวอักษร');
  if (password.length > 200) throw new Error('รหัสผ่านยาวเกินไป');
  signupGuard_('reg');
  const code = String(rec.code == null ? '' : rec.code).replace(/\s/g, '').slice(0, 12);   // API 158: รหัสยืนยันจากอีเมล (หลังตรวจว่าเชื่อม LPCH และไม่ถูกจำกัดจำนวน)
  if (!/^\d{6}$/.test(code)) throw new Error('กรอกรหัสยืนยัน 6 หลักที่ส่งไปที่อีเมล (กด "ส่งรหัสยืนยัน" ก่อน)');
  const vlim = signupCodeCheck_(email, code);
  let out;
  try { out = lpchCall_({ action: 'register', username: username, fullName: fullName, role: role, email: email, phone: phone, password: password, ua: (have && typeof have === 'object' && signupText_(have.ua, 300)) || 'LPCH RT Hub' }); } catch (e) { throw lpchOld_(e) ? new Error(LPCH_OLD_MSG) : e; }
  signupCodeDone_(email, vlim);   // API 158: สมัครแล้ว = รหัสนี้ใช้ไม่ได้อีก
  if (out.token && out.user) {
    const r = lpchFinish_(out);
    if (have && typeof have === 'object' && have.pack) { try { r.data = getData({ pack: 1 }, r.token); } catch (e) { console.log('lpchRegister data ' + e); } }
    return Object.assign(r, { status: 'active' });
  }
  try { signupNotify_({ username: username, fullName: fullName, role: role, email: email, phone: phone }); } catch (e) { console.log('signupNotify ' + e); }   // API 126
  return { status: String(out.status || 'pending'), username: username, message: String(out.message || 'สมัครสมาชิกสำเร็จ กรุณารอผู้ดูแลระบบอนุมัติก่อนเข้าใช้งาน') };
}
// API 126: แจ้งผู้รับที่ตั้งไว้ (ตั้งค่า → ระบบ → ข้อความส่วนตัว · ไม่เลือก = แอดมินหลัก) ว่ามีผู้สมัครรออนุมัติ · ข้อความส่วนตัว + สำเนาอีเมลตาม config.msg.mail
// ผู้รับที่มีสิทธิ์จัดการสมาชิกใน RO Workspace กด "จัดการสมาชิก" ในข้อความแล้วอนุมัติใน RT Hub ได้เลย
function signupNotify_(p) {
  const cfg = readConfig_(ss_()) || {}, m = cfg.msg || {};
  if (m.signup === false) return [];
  const list = Array.isArray(m.signupTo) && m.signupTo.length ? m.signupTo : adminList_(cfg);
  const to = list.map(x => String(x == null ? '' : x).trim().toLowerCase()).filter((x, i, a) => x && /^[a-z0-9._@+-]+$/.test(x) && a.indexOf(x) === i).slice(0, MSG_MAX_TO);
  if (!to.length) return [];
  const people = [].concat(cfg.staff || [], cfg.doctors || [], cfg.crew || []);
  const nameOf = acc => { const x = people.filter(q => q && [q.user, q.email].map(v => String(v || '').trim().toLowerCase()).indexOf(acc) >= 0)[0]; return String((x && x.name) || acc); };
  let label = p.role;
  try { const r = (lpchRoles().roles || []).filter(x => x.code === p.role)[0]; if (r) label = r.label; } catch (e) { /* ใช้รหัสตำแหน่ง */ }
  const title = ('สมัครสมาชิกใหม่ รออนุมัติ: ' + p.fullName).slice(0, 120);
  const text = ['ตำแหน่ง ' + label, 'ชื่อผู้ใช้ ' + p.username, 'อีเมล ' + p.email].concat(p.phone ? ['โทร ' + p.phone] : []).join(' · ')
    + '\nอนุมัติได้ที่ ไอคอนบัญชีของฉัน → จัดการสมาชิก (ผู้ที่มีสิทธิ์จัดการสมาชิกใน LPCH RO Workspace) หรือที่หน้า LPCH RO Workspace';
  return inboxPost_(cfg, { acc: '', name: 'ระบบสมัครสมาชิก' }, to.map(a => ({ acc: a, name: nameOf(a) })), 'signup', title, text.slice(0, 1000), 'signup|' + p.username, m.mail !== false, []);
}

/* ---------- API 126 (24 พ.ย.): บัญชีของฉัน / จัดการสมาชิก ----------
 * token ของ RT Hub คือการเข้าสู่ระบบของ LPCH RO Workspace: ส่งคำสั่งของ RO Workspace ต่อด้วย token ของผู้ใช้เอง
 * (me / updateProfile / changePassword / sessionList / sessionRevoke / listUsers / updateUser / deleteUser) · RO Workspace ตรวจสิทธิ์เอง
 * จัดการสมาชิก = ผู้ที่มีสิทธิ์ "จัดการสมาชิก" ใน RO Workspace (admin หลัก หรือ admin รองที่ได้สิทธิ์นี้) · ไม่ตั้ง / เปลี่ยนระดับ admin ที่นี่ (ทำที่ RO Workspace)
 * ไม่เก็บรหัสผ่านที่นี่ ไม่เขียนลง log
 */
function acctUser_(token) {
  const u = who_(token);
  if (u.via !== 'lpch') throw new Error('บัญชีของฉันใช้ได้เมื่อเข้าสู่ระบบด้วยบัญชี LPCH RO Workspace');
  return u;
}
function acctCall_(req, token) {
  try { return lpchCall_(Object.assign({}, req, { token: String(token) })); } catch (e) {
    if (e.message === 'session_expired') { lpchDrop_(token); throw new Error('LOGIN|การเข้าสู่ระบบด้วยบัญชี LPCH หมดอายุ กรุณาเข้าสู่ระบบอีกครั้ง'); }
    if (lpchOld_(e)) throw new Error('LPCH RO Workspace ยังไม่รองรับคำสั่งนี้จากระบบอื่น · ทำที่หน้า LPCH RO Workspace ได้เลย');
    throw e;
  }
}
const acctOut_ = u => ({ username: String(u.username || ''), fullName: String(u.fullName || ''), role: String(u.role || ''), phone: String(u.phone || ''), email: String(u.email || ''),
  status: String(u.status || ''), adminLevel: String(u.adminLevel || (u.isAdmin === true || String(u.isAdmin).toUpperCase() === 'TRUE' ? 'main' : '')),
  perms: Array.isArray(u.perms) ? u.perms.map(String) : [], createdAt: Number(u.createdAt) || null, lastLogin: Number(u.lastLogin) || null });
const acctRoles_ = () => { try { return lpchRoles().roles; } catch (e) { return []; } };
// ข้อมูลบัญชีของฉัน (จาก RO Workspace) + รายการตำแหน่ง
function acctMe(token) {
  acctUser_(token);
  return { user: acctOut_(acctCall_({ action: 'me' }, token).user || {}), roles: acctRoles_() };
}
// แก้ชื่อ-นามสกุล อีเมล เบอร์โทรของตัวเอง · ชื่อใหม่ใช้ใน RT Hub ทันที (ไม่ต้องรอแคช)
function acctSave(rec, token) {
  acctUser_(token);
  rec = rec && typeof rec === 'object' ? rec : {};
  const fullName = signupText_(rec.fullName, 100), email = signupText_(rec.email, 120).toLowerCase(), phone = signupText_(rec.phone, 40);
  if (!fullName) throw new Error('กรุณากรอกชื่อ-นามสกุล');
  if (fullName.length > 80) throw new Error('ชื่อยาวเกินไป');
  if (!email) throw new Error('กรุณากรอกอีเมล (ใช้รับรหัสเมื่อลืมรหัสผ่าน)');
  if (email.length > 100 || !SIGNUP_EMAIL_RE_.test(email)) throw new Error('รูปแบบอีเมลไม่ถูกต้อง');
  const out = acctCall_({ action: 'updateProfile', fullName: fullName, email: email, phone: phone }, token);
  if (out.user) { try { lpchFinish_({ token: String(token), user: out.user }); if (REQ_.cache) delete REQ_.cache['lpch_' + token]; REQ_.who = null; } catch (e) { /* ครั้งหน้าถาม RO Workspace ใหม่ */ } }
  return { user: acctOut_(out.user || {}), message: String(out.message || 'บันทึกข้อมูลเรียบร้อย') };
}
/* ---------- API 129 (24 พ.ย.): บัญชีของฉัน → ข้อมูลใบลาของตัวเอง ----------
 * แก้ตำแหน่ง (ใบลา) และเบอร์โทรระหว่างลา ในแถวของตัวเองในรายชื่อบุคลากร (ตั้งค่า → ทีม: นักฟิสิกส์ / แพทย์ / RTT, RA และบุคลากรอื่น)
 * แถวของตัวเอง = เชื่อมบัญชีนี้ไว้ · ไม่มี = แถวที่ยังไม่เชื่อมบัญชีแต่อีเมลตรง · ไม่มี = ชื่อ-สกุลตรงกันแถวเดียว (เชื่อมบัญชีให้)
 * บันทึกแล้วอีเมลในแถวนั้น = อีเมลของบัญชีใน RO Workspace (ข้อความแจ้งเตือน / อีเมลส่งถึงอีเมลนี้) · ไม่ต้องเป็นแอดมิน */
const SELF_LISTS_ = ['staff', 'doctors', 'crew'];
function selfRows_(cfg, u) {
  const me = [u.username, u.me, u.email].map(v => String(v || '').trim().toLowerCase()).filter(String), out = [];
  const each = fn => SELF_LISTS_.forEach(l => (Array.isArray(cfg[l]) ? cfg[l] : []).forEach((x, i) => { if (x && typeof x === 'object') fn(l, i, x); }));
  each((l, i, x) => { if (me.indexOf(String(x.user || '').trim().toLowerCase()) >= 0) out.push({ l: l, i: i }); });
  if (!out.length) each((l, i, x) => { if (!String(x.user || '').trim() && me.indexOf(String(x.email || '').trim().toLowerCase()) >= 0) out.push({ l: l, i: i }); });
  if (!out.length && lpName_(u).trim()) {
    const k = nameKey_(lpName_(u)), hit = [];
    each((l, i, x) => { if (k && !String(x.user || '').trim() && nameKey_(x.name) === k) hit.push({ l: l, i: i }); });
    if (hit.length === 1 && nameBound_(lpName_(u), u)) out.push(hit[0]);   // 205 (ข้อ 5)
  }
  return out;
}
function selfProfile(rec, token) {
  const u = acctUser_(token);
  rec = rec && typeof rec === 'object' ? rec : {};
  const cut = (v, n) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n);
  const mail = String(u.email || u.me || '').trim().toLowerCase(), okMail = !!mail && SIGNUP_EMAIL_RE_.test(mail);
  return withLock_(() => {
    const ss = ss_(), cfg = readConfig_(ss) || {}, rows = selfRows_(cfg, u);
    if (!rows.length) throw new Error('บัญชีนี้ยังไม่อยู่ในรายชื่อบุคลากรของ RT Hub (ตั้งค่า → ทีม) · ติดต่อแอดมินให้เลือกบัญชีนี้ในรายชื่อก่อน');
    const out = rows.map(r => {
      const x = cfg[r.l][r.i];
      if (!String(x.user || '').trim() && u.username) x.user = String(u.username);
      if (okMail) x.email = mail;
      if (rec.title !== undefined) x.title = cut(rec.title, 120);
      if (rec.phone !== undefined) x.phone = cut(rec.phone, 40);
      return { list: r.l, code: String(x.code || ''), name: String(x.name || ''), user: String(x.user || ''), email: String(x.email || ''), title: String(x.title || ''), phone: String(x.phone || '') };
    });
    writeConfig_(ss, cfg);
    audit_('config', '', '', 'edit', { 'หัวข้อที่แก้': 'ข้อมูลใบลาของตัวเอง (' + out.map(r => r.code || r.name).join(', ') + ')' });
    return { rows: out };
  });
}
/* ---------- API 130 (24 พ.ย.): ลายเซ็นอิเล็กทรอนิกส์ของตัวเอง (บัญชีของฉัน) ----------
 * รูป PNG พื้นโปร่ง (หน้าเว็บย่อ ตัดพื้นขาว และตัดขอบให้แล้ว) หนึ่งแถวต่อบัญชีในชีต Signatures · ไม่ส่งไปกับข้อมูลของหน้าเว็บ (ไม่อยู่ในตารางที่โหลดทุกครั้ง)
 * อ่าน / เปลี่ยน / ลบ ได้เฉพาะเจ้าของบัญชี · ประวัติการบันทึกเก็บแค่ว่าเปลี่ยน / ลบ (ไม่เก็บรูป) · ใช้ประทับในฟอร์มของระบบภายหลัง */
TABLES.sig = { sheet: 'Signatures', fields: [['id', 'id'], ['user', 'บัญชี'], ['name', 'ชื่อ'], ['img', 'ลายเซ็น (PNG)'], ['at', 'บันทึกเมื่อ']] };
const SIG_MAX_ = 45000;   // ตัวอักษรต่อช่อง (Google Sheet รับได้ 50,000)
const SIG_RE_ = /^data:image\/png;base64,iVBORw0KGgo[A-Za-z0-9+\/]*={0,2}$/;   // PNG (8 ไบต์แรก) เท่านั้น
const sigKey_ = u => String(u.username || u.me || '').trim().toLowerCase();
function sigAt_(ss, key) {
  const sh = sheet_(ss, TABLES.sig.sheet);
  if (!sh || sh.getLastRow() < 2) return { sh: sh, header: sh ? headerOf_(sh) : [], row: 0 };
  const header = headerOf_(sh);
  return { sh: sh, header: header, row: findRow_(sh, header.indexOf('id') + 1, key) };
}
function sigMine(token) {
  const u = acctUser_(token), key = sigKey_(u);
  if (!key) return { img: '', at: '' };
  const x = sigAt_(ss_(), key);
  if (!x.row) return { img: '', at: '' };
  const v = x.sh.getRange(x.row, 1, 1, x.header.length).getValues()[0], col = h => x.header.indexOf(h);
  return { img: String(v[col('ลายเซ็น (PNG)')] || ''), at: String(v[col('บันทึกเมื่อ')] || '') };
}
function sigSave(img, token) {
  const u = acctUser_(token), key = sigKey_(u);
  img = String(img == null ? '' : img);
  if (!key) throw new Error('เข้าสู่ระบบด้วยบัญชี LPCH RO Workspace ก่อน');
  if (!SIG_RE_.test(img)) throw new Error('รูปลายเซ็นไม่ถูกต้อง (ต้องเป็นรูป PNG ที่หน้าเว็บเตรียมให้)');
  if (img.length > SIG_MAX_) throw new Error('รูปลายเซ็นใหญ่เกินไป · ครอปให้ชิดลายเซ็นแล้วอัปโหลดใหม่');
  return withLock_(() => {
    const ss = ss_(), sh = tableSheet_(ss, 'sig'), header = headerOf_(sh), row = findRow_(sh, header.indexOf('id') + 1, key) || sh.getLastRow() + 1;
    const rec = { id: key, user: key, name: String(u.name || ''), img: img, at: new Date().toISOString() };
    sh.getRange(row, 1, 1, header.length).setNumberFormat('@').setValues([header.map(h => { const f = TABLES.sig.fields.filter(x => x[1] === h)[0]; return f ? safeText_(rec[f[0]]) : ''; })]);
    audit_('sig', key, '', 'edit', { 'ลายเซ็น': 'บันทึกรูปใหม่' });
    return { img: img, at: rec.at };
  });
}
function sigDelete(token) {
  const u = acctUser_(token), key = sigKey_(u);
  return withLock_(() => {
    const x = sigAt_(ss_(), key);
    if (!x.row) return { ok: true };
    x.sh.deleteRow(x.row);   // ไม่เก็บรูปในถังขยะ
    audit_('sig', key, '', 'del', { 'ลายเซ็น': 'ลบ' });
    return { ok: true };
  });
}
/* ---------- API 131 (24 พ.ย.): ลายเซ็นในฟอร์ม ----------
 * kind lv = ใบลา (id = src|key แบบเดียวกับรับทราบใบลา): me = ผู้ลา · ack = หัวหน้างานที่กดรับทราบ (ช่องลงชื่อในตรา)
 * kind so = Standing order (id = แถวแจกงานแพทย์): doc = แพทย์ · rn = พยาบาลรังสีรักษาที่ยืนยัน · cc = พยาบาล call center
 * kind ct = ใบสั่ง CT Simulation (id = นัด CT Order): doc = แพทย์ผู้สั่ง (Attending Oncologist)
 * คนในฟอร์มหาจากรายการที่บันทึกไว้เท่านั้น (ขอลายเซ็นของใครก็ได้ตรง ๆ ไม่ได้) · ผู้ขอต้องเห็นแถบที่มีฟอร์มนั้น (หรือเป็นผู้ลาเอง / หัวหน้างานของทีม)
 * คน → ลายเซ็น: บัญชีที่เชื่อมในรายชื่อบุคลากร (ตั้งค่า → ทีม) · ไม่ได้เชื่อม = ชื่อตรงกับชื่อของบัญชีที่บันทึกลายเซ็น (ชื่อซ้ำหลายบัญชี = ไม่ใส่)
 * ไม่มีลายเซ็น = ไม่ส่งช่องนั้น (หน้าเว็บเว้นว่างเหมือนเดิม) · who = รหัส / ชื่อที่ใช้หา (หน้าเว็บใส่เฉพาะเมื่อตรงกับที่ฟอร์มแสดง) */
const SIG_FORM_VIEWS_ = { lv: GUEST_TABLES.lvack, so: ['dq', 'nurse', 'consult', 'appt'], ct: ['appt', 'ctsim', 'nurse', 'consult', 'contour'] };
function sigPerson_(cfg, src, who) {
  const w = String(who == null ? '' : who).trim();
  if (!w) return null;
  const list = k => (Array.isArray(cfg[k]) ? cfg[k] : []).filter(x => x && typeof x === 'object');
  const code = x => String(x.code || '').trim().toUpperCase() === w.toUpperCase(), nm = x => !!String(x.name || '').trim() && nameKey_(x.name) === nameKey_(w);
  const rows = src === 'mp' ? list('staff').filter(code) : src === 'ro' ? list('doctors').filter(code) : src === 'rtt' ? list('crew').filter(nm)
    : list('staff').concat(list('doctors'), list('crew')).filter(nm);
  const users = rows.map(x => String(x.user || '').trim().toLowerCase()).filter(String).filter((v, i, a) => a.indexOf(v) === i);
  const p = rows[0];
  return { who: w, user: users.length === 1 ? users[0] : '', name: p && String(p.name || '').trim() ? String(p.name).trim() : src === 'mp' || src === 'ro' ? '' : w };
}
function sigForm(kind, id, token) {
  kind = String(kind || '');
  id = String(id == null ? '' : id).slice(0, 300);
  if (!SIG_FORM_VIEWS_[kind]) throw new Error('ไม่รู้จักฟอร์มนี้');
  if (!id) throw new Error('ไม่พบรายการของฟอร์มนี้');
  const ss = ss_(), cfg = readConfig_(ss) || {}, u = who_(token, ss, cfg);
  const sees = u.via === 'google' || u.isAdmin || u.isSub || SIG_FORM_VIEWS_[kind].some(v => !!userAccess_(cfg, v, u));
  const want = {};
  if (kind === 'lv') {
    const i = id.indexOf('|'), src = id.slice(0, i), key = id.slice(i + 1);
    if (LVACK_SRC.indexOf(src) < 0 || !key) throw new Error('ไม่พบใบลานี้');
    let who = '';
    if (src === 'mp' || src === 'ro') {
      const x = openRow_(ss, src === 'mp' ? 'leaves' : 'dqLeave', null, key);
      if (!x.row) throw new Error('ไม่พบวันลานี้ (อาจถูกลบไปแล้ว)');
      who = String(src === 'mp' ? x.cur.mp : x.cur.doc).toUpperCase();
    } else {
      const p = key.split('|'), from = p[1] || '', type = LTYPE_(p.slice(3).join('|'));
      const l = jobLeaves_(ss).filter(y => nameKey_(y.who) === p[0] && y.date === from && LTYPE_(y.type) === type)[0];
      if (!l) throw new Error('ไม่พบวันลานี้ (อาจถูกลบไปแล้ว)');
      who = l.who;
    }
    const team = leaveTeam_(cfg, src, who);
    if (!sees && !leaveMine_(cfg, u, src, who) && !(team && leaveHeadOk_(cfg, u, team))) throw new Error('ไม่มีสิทธิ์ดูใบลานี้');
    want.me = sigPerson_(cfg, src, who);
    const a = openRow_(ss, 'lvack', null, id);
    if (a.row && String(a.cur.at || '')) want.ack = { who: String(a.cur.user || ''), user: String(a.cur.user || '').trim().toLowerCase(), name: String(a.cur.by || '') };
  } else {
    if (!sees) throw new Error('ไม่มีสิทธิ์ดูฟอร์มนี้');
    const x = kind === 'so' ? soOpen_(ss, id) : openRow_(ss, 'appt', null, id);   // API 237
    if (!x.row) throw new Error('ไม่พบรายการของฟอร์มนี้ (อาจถูกลบไปแล้ว)');
    if (kind === 'so' && bsoId_(id)) {   // API 237: แพทย์ของนัดใส่แร่เก็บเป็นชื่อได้ → รหัส (ช่องลงชื่อในใบใช้รหัส)
      const d = (Array.isArray(cfg.doctors) ? cfg.doctors : []).filter(v => v && String(v.name || '').trim() && nameKey_(v.name) === nameKey_(x.cur.doc))[0];
      if (d) x.cur.doc = String(d.code || '');
    }
    want.doc = sigPerson_(cfg, 'ro', x.cur.doc);
    if (kind === 'so') {
      if (String(x.cur.nurse || '')) want.rn = sigPerson_(cfg, 'name', x.cur.nurseBy);
      let so = {};
      try { so = JSON.parse(x.cur.so || '{}') || {}; } catch (e) { so = {}; }
      want.cc = sigPerson_(cfg, 'name', String(so.rn || '').trim() || x.cur.by);
    }
  }
  // ลายเซ็น: อ่านเฉพาะคอลัมน์บัญชี / ชื่อ แล้วอ่านรูปเฉพาะแถวที่ต้องใช้
  const out = {}, sh = sheet_(ss, TABLES.sig.sheet);
  if (!sh || sh.getLastRow() < 2) return { slots: out };
  const header = headerOf_(sh), col = h => header.indexOf(h), cu = col('บัญชี'), cn = col('ชื่อ'), ci = col('ลายเซ็น (PNG)'), ca = col('บันทึกเมื่อ');
  if (cu < 0 || ci < 0) return { slots: out };
  const w = Math.max(cu, cn) + 1, rows = sh.getRange(2, 1, sh.getLastRow() - 1, w).getValues();
  const byUser = {}, byName = {};
  rows.forEach((r, i) => {
    const us = String(r[cu] || '').trim().toLowerCase(), nk = cn >= 0 ? nameKey_(r[cn]) : '';
    if (us) byUser[us] = i + 2;
    if (nk) byName[nk] = byName[nk] === undefined ? i + 2 : 0;   // ชื่อซ้ำหลายบัญชี = 0 (ไม่ใช้)
  });
  const imgs = {};
  Object.keys(want).forEach(k => {
    const p = want[k];
    if (!p) return;
    const row = (p.user && byUser[p.user]) || (!p.user && p.name ? byName[nameKey_(p.name)] || 0 : 0);
    if (!row) return;
    if (!imgs[row]) imgs[row] = sh.getRange(row, 1, 1, Math.max(ci, ca) + 1).getValues()[0];
    const img = String(imgs[row][ci] || '');
    if (SIG_RE_.test(img)) out[k] = { img: img, who: String(p.who || '') };
  });
  return { slots: out };
}
// เปลี่ยนรหัสผ่าน · ใส่รหัสเดิมผิดได้ 5 ครั้งต่อ 15 นาที (RO Workspace ไม่ได้นับให้คำสั่งนี้)
function acctPassword(oldPw, newPw, token) {
  const u = acctUser_(token), o = String(oldPw == null ? '' : oldPw), n = String(newPw == null ? '' : newPw);
  if (!o) throw new Error('กรอกรหัสผ่านเดิม');
  if (n.length < 8) throw new Error('รหัสผ่านใหม่ต้องมีอย่างน้อย 8 ตัวอักษร');
  if (n.length > 200) throw new Error('รหัสผ่านยาวเกินไป');
  if (n === o) throw new Error('รหัสผ่านใหม่ต้องไม่ซ้ำกับรหัสเดิม');
  const c = CacheService.getScriptCache(), k = 'pwfail_' + String(u.username || '').toLowerCase(), fails = Number(c.get(k) || 0);
  if (fails >= 5) throw new Error('ใส่รหัสผ่านเดิมผิดหลายครั้ง กรุณารอ 15 นาที (หรือใช้ ลืมรหัสผ่าน ที่หน้าเข้าสู่ระบบ)');
  let out;
  try { out = acctCall_({ action: 'changePassword', oldPassword: o, newPassword: n }, token); } catch (e) {
    if (/รหัสผ่านเดิมไม่ถูกต้อง/.test(e.message)) c.put(k, String(fails + 1), 900);
    throw e;
  }
  c.remove(k);
  return { message: String(out.message || 'เปลี่ยนรหัสผ่านเรียบร้อย') };
}
// อุปกรณ์ / แอปที่เข้าสู่ระบบด้วยบัญชีนี้ (ไม่ส่ง token ของเครื่องอื่น: รหัสอ้างอิง 16 ตัว)
function acctSessions(token) {
  acctUser_(token);
  const out = acctCall_({ action: 'sessionList' }, token);
  return { sessions: (Array.isArray(out.sessions) ? out.sessions : []).slice(0, 60).map(s => ({ id: String(s.id || ''), current: s.current === true, ua: String(s.ua || '').slice(0, 300),
    via: String(s.via || '').slice(0, 20), app: String(s.app || '').slice(0, 80), createdAt: Number(s.createdAt) || null, lastSeen: Number(s.lastSeen) || null, expiresAt: Number(s.expiresAt) || null })) };
}
// ออกจากระบบเครื่องหนึ่ง (id) หรือทุกเครื่องยกเว้นเครื่องนี้ ('others')
function acctSignOut(id, token) {
  acctUser_(token);
  const others = id === 'others', sid = String(id == null ? '' : id);
  if (!others && !/^[0-9a-f]{16}$/.test(sid)) throw new Error('ไม่พบการเข้าสู่ระบบนี้');
  const out = acctCall_(others ? { action: 'sessionRevoke', others: true } : { action: 'sessionRevoke', id: sid }, token);
  if (out.self) lpchDrop_(token);
  return { count: Number(out.count) || 0, self: out.self === true, message: String(out.message || '') };
}
// จัดการสมาชิก (สิทธิ์ "จัดการสมาชิก" ใน RO Workspace)
function acctMembers(token) {
  acctUser_(token);
  const out = acctCall_({ action: 'listUsers' }, token);
  return { users: (Array.isArray(out.users) ? out.users : []).map(acctOut_), roles: acctRoles_() };
}
const ACCT_USER_RE_ = /^[a-z0-9._-]{3,30}$/;
// อนุมัติ / ระงับ / เปิดใช้ (status) และเปลี่ยนตำแหน่ง (role) · ไม่แตะระดับ admin
function acctMemberSave(rec, token) {
  const me = acctUser_(token);
  rec = rec && typeof rec === 'object' ? rec : {};
  const username = signupText_(rec.username, 40).toLowerCase(), status = signupText_(rec.status, 12), role = signupText_(rec.role, 30);
  if (!ACCT_USER_RE_.test(username)) throw new Error('ไม่พบผู้ใช้');
  if (status && ['active', 'pending', 'disabled'].indexOf(status) < 0) throw new Error('สถานะไม่ถูกต้อง');
  if (!status && !role) throw new Error('ไม่มีอะไรเปลี่ยน');
  const req = { action: 'updateUser', username: username };
  if (status) req.status = status;
  if (role) req.role = role;
  const user = acctOut_(acctCall_(req, token).user || {});
  if (rec.from === 'pending' && status === 'active' && user.username) { try { acctWelcome_(user, me); } catch (e) { console.log('acctWelcome ' + e); } }
  return { user: user };
}
// อนุมัติแล้ว: ข้อความถึงบัญชีนั้น (เห็นเมื่อเข้าสู่ระบบ) + อีเมลถึงอีเมลที่ใช้สมัคร (ตาม config.msg.mail)
function acctWelcome_(user, admin) {
  const cfg = readConfig_(ss_()) || {}, m = cfg.msg || {};
  const title = 'บัญชีของคุณได้รับอนุมัติแล้ว', text = 'เข้าสู่ระบบ LPCH RT Hub และ LPCH RO Workspace ได้ด้วยชื่อผู้ใช้ ' + user.username + ' และรหัสผ่านที่ตั้งไว้ตอนสมัคร';
  inboxPost_(cfg, { acc: '', name: 'ระบบสมัครสมาชิก' }, [{ acc: user.username, name: user.fullName || user.username }], 'acct', title, text, '', false, []);
  if (m.mail === false || !SIGNUP_EMAIL_RE_.test(user.email) || MailApp.getRemainingDailyQuota() < 1) return;
  const url = tgUrl_();
  MailApp.sendEmail({ to: user.email, subject: '[RT Hub] ' + title, name: 'LPCH RT Hub',
    body: 'เรียน ' + (user.fullName || user.username) + '\n\n' + text + (url ? '\nเปิด RT Hub: ' + url : '') + '\n\nอนุมัติโดย ' + String(admin.name || admin.username || '') });
}
// ลบได้เฉพาะบัญชีที่รออนุมัติ (ปฏิเสธการสมัคร) · บัญชีอื่น = ระงับ หรือลบที่หน้า RO Workspace
function acctMemberDelete(username, token) {
  acctUser_(token);
  const name = signupText_(username, 40).toLowerCase();
  if (!ACCT_USER_RE_.test(name)) throw new Error('ไม่พบผู้ใช้');
  const cur = (acctCall_({ action: 'listUsers' }, token).users || []).filter(x => String(x.username) === name)[0];
  if (!cur) throw new Error('ไม่พบผู้ใช้');
  if (cur.status !== 'pending') throw new Error('ลบได้เฉพาะบัญชีที่รออนุมัติ (ปฏิเสธการสมัคร) · บัญชีอื่นใช้ ระงับ แทน หรือลบที่หน้า LPCH RO Workspace');
  acctCall_({ action: 'deleteUser', username: name }, token);
  return { ok: true };
}
// ลืมรหัสผ่าน ขั้นที่ 1: RO Workspace ส่งรหัส 6 หลักไปที่อีเมลของบัญชี (ข้อความเดียวกันทุกกรณี ไม่บอกว่ามีบัญชีหรือไม่)
function lpchForgot(login) {
  const l = signupText_(login, 120).toLowerCase();
  if (!l) throw new Error('กรุณากรอกชื่อผู้ใช้หรืออีเมล');
  signupGuard_('pw');
  const lim = pwLimit_('ask', l, PW_ASK_MAX, PW_ASK_SEC, 'ขอรหัสยืนยันของบัญชีนี้หลายครั้งแล้ว · ใช้รหัสล่าสุดในอีเมล หรือรอ 1 ชั่วโมงแล้วขอใหม่');   // API 140
  lim.add();
  try { return { message: String(lpchCall_({ action: 'forgotPassword', login: l }).message || '') }; } catch (e) { throw lpchOld_(e) ? new Error(LPCH_OLD_MSG) : e; }
}
// ขั้นที่ 2: รหัสจากอีเมล + รหัสผ่านใหม่ → ตั้งที่ RO Workspace แล้วเข้าสู่ระบบให้เลย (เข้าไม่ได้ เช่น บัญชีรออนุมัติ = loginErr ให้เข้าสู่ระบบเอง)
function lpchReset(login, code, newPassword, have) {
  const l = signupText_(login, 120).toLowerCase(), c = String(code == null ? '' : code).replace(/\s/g, '').slice(0, 12), p = String(newPassword == null ? '' : newPassword);
  if (!l) throw new Error('กรุณากรอกชื่อผู้ใช้หรืออีเมล');
  if (!/^\d{6}$/.test(c)) throw new Error('กรอกรหัสยืนยัน 6 หลักจากอีเมล');
  if (p.length < 8) throw new Error('รหัสผ่านต้องมีอย่างน้อย 8 ตัวอักษร');
  if (p.length > 200) throw new Error('รหัสผ่านยาวเกินไป');
  signupGuard_('pw');
  const lim = pwLimit_('try', l, PW_TRY_MAX, PW_TRY_SEC, 'ใส่รหัสยืนยันผิดหลายครั้ง · รอ 15 นาทีแล้วขอรหัสใหม่');   // API 140: กันเดารหัส 6 หลัก
  let out;
  try { out = lpchCall_({ action: 'resetPassword', login: l, code: c, newPassword: p }); } catch (e) { if (!lpchOld_(e)) lim.add(); throw lpchOld_(e) ? new Error(LPCH_OLD_MSG) : e; }
  lim.clear();
  const r = { username: String(out.username || ''), message: String(out.message || 'ตั้งรหัสผ่านใหม่เรียบร้อย') };
  if (r.username) { try { Object.assign(r, lpchLogin(r.username, p, have)); } catch (e) { r.loginErr = String(e.message || e); } }
  return r;
}

/* ---------- Treatment Summary (API 98): หน่วยงานภายนอกดูสรุปการรักษาของผู้ป่วยกำลังฉายและ Complete course ----------
 * หน่วยงาน = ตำแหน่ง (role) ในบัญชีกลาง LPCH RO Workspace · ตารางหน่วยงาน (config.txs.units): ดูอย่างเดียว / ดูและพิมพ์ · ขอบเขต ผู้ป่วยทั้งหมด / ผู้ป่วยที่ส่งต่อ
 * ตำแหน่งที่ไม่ใช่ของแผนก (ไม่อยู่ใน LPCH_ROLES) ที่อยู่ในตาราง = หน่วยงานภายนอก เห็นเฉพาะแถบนี้ ได้ข้อมูลเฉพาะที่ใช้ทำสรุป (ชื่อผู้ป่วยแบบย่อ · ผู้ป่วยในขอบเขต)
 * หน่วยงานที่ไม่อยู่ในตาราง = เข้าแถบนี้ไม่ได้ (ตำแหน่งของแผนกตาม ตั้งค่า → แถบเมนู · ค่าเริ่มต้น MP และแอดมินดูได้)
 * ทุกการเข้าสู่ระบบของหน่วยงาน การดู การพิมพ์ การเปิด PDF และการปฏิเสธ = หนึ่งแถวในชีต TxsLog (เพิ่มอย่างเดียว ไม่มีฟังก์ชันแก้หรือลบ · ป้องกันชีตให้เจ้าของไฟล์เท่านั้น)
 * ผู้ป่วยที่ส่งต่อ (ชีต TxsRefer) แอดมินเพิ่ม / ลบ · ชื่อเต็มของผู้ป่วยส่งเฉพาะตอนพิมพ์ (หน่วยงานที่พิมพ์ได้) */
/* ---------- API 145 (26 พ.ย.): Chart check ตาม AAPM TG-275 / MPPG 11.a (แถบ chartchk · ทดลองใช้) ----------
 * ตรวจ chart ของคอร์สฉายรังสี 3 ช่วง: initial (ก่อน Fx 1) · weekly (ไม่เกินทุก 5 fx) · eot (จบการรักษา) · หน้าเว็บคำนวณว่าถึงกำหนดเมื่อไร
 * ลงชื่อ = ต้องบันทึกได้ในแถบ chartchk · ตอบทุกข้อ (ผ่าน / พบปัญหา + หมายเหตุ / ไม่เกี่ยว) · ยกเลิก = ผู้ลงชื่อเองหรือแอดมิน */
const CCK_VIEW = 'chartchk';
const CCK_TYPES = ['initial', 'weekly', 'eot'];
function chartCheck(req, token) {
  req = req && typeof req === 'object' ? req : {};
  const u = requireEdit_(token, [CCK_VIEW]);
  const cut = (v, n) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n);
  const me = String(u.name || u.username || u.me || ''), acct = String(u.username || u.me || '').trim().toLowerCase(), now = new Date().toISOString();
  if (req.undo) {
    const id = cut(req.id, 120);
    if (!id) throw new Error('ไม่ได้ระบุ Chart check');
    return withLock_(() => {
      const ss = ss_(), x = openRow_(ss, 'cck', null, id), cur = x.cur;
      if (!x.row || !cur || String(cur.undo || '')) throw new Error('ไม่พบ Chart check นี้ (อาจถูกยกเลิกไปแล้ว)');
      const mine = !!acct && String(cur.user || '').trim().toLowerCase() === acct;
      if (!mine && !u.isAdmin && !u.isSub && u.via !== 'google') throw new Error('ยกเลิก Chart check ได้เฉพาะผู้ลงชื่อหรือแอดมิน');
      return saveRow_(x, TABLES.cck.fields, { undo: now, undoBy: me });
    });
  }
  const cs = cut(req.case, 60), type = CCK_TYPES.indexOf(req.type) >= 0 ? req.type : '';
  if (!cs || cs.indexOf('|') >= 0) throw new Error('ไม่ได้ระบุเคส');
  if (!type) throw new Error('ช่วงของ Chart check ไม่ถูกต้อง (initial / weekly / eot)');
  const fx = Math.floor(+req.fx), total = Math.floor(+req.total);
  if (!(fx >= 0 && fx <= 300) || !(total >= 0 && total <= 300)) throw new Error('จำนวน fraction ไม่ถูกต้อง');
  const src = req.items && typeof req.items === 'object' && !Array.isArray(req.items) ? req.items : {}, items = {};
  let issues = 0;
  Object.keys(src).slice(0, 40).forEach(k => {
    const v = src[k] && typeof src[k] === 'object' ? src[k] : {}, a = ['ok', 'bad', 'na'].indexOf(v.a) >= 0 ? v.a : '';
    if (!/^[a-z0-9]{1,16}$/.test(k) || !a) return;
    const n = cut(v.n, 300);
    if (a === 'bad' && !n) throw new Error('ข้อที่พบปัญหาต้องมีหมายเหตุ');
    items[k] = n ? { a: a, n: n } : { a: a };
    if (a === 'bad') issues++;
  });
  if (!Object.keys(items).length) throw new Error('ยังไม่ได้ตอบรายการตรวจ');
  const id = cs + '|' + type + (type === 'weekly' ? '|' + fx : '');
  return withLock_(() => {
    const ss = ss_(), x = openRow_(ss, 'cck', null, id);
    if (x.row && x.cur && !String(x.cur.undo || '')) throw new Error('Chart check นี้ลงชื่อไว้แล้วโดย ' + (x.cur.by || '-') + ' (ยกเลิกก่อนถ้าต้องการตรวจใหม่)');
    return saveRow_(x, TABLES.cck.fields, { id: id, case: cs, hn: cut(req.hn, 20), name: cut(req.name, 120), type: type, fx: String(fx), total: String(total), items: JSON.stringify(items),
      issues: String(issues), note: cut(req.note, 500), by: me, user: acct, at: now, undo: '', undoBy: '' });
  });
}
/* ---------- API 178 (5 ธ.ค.): Doctor Note ต่อผู้ป่วย (ผูกกับ HN) ----------
 * req = { hn, text, base, pin } · บันทึกได้ในแถบห้องตรวจ · ข้อความว่าง = ลบ
 * เขียนครั้งแรก (ยังไม่มี Note หรือ Note ถูกลบแล้ว) ไม่ต้องใส่ PIN · แก้หรือลบ Note ที่มีอยู่ต้องใส่ PIN ของคนที่เข้าสู่ระบบ
 * base = เวลาบันทึก (at) ของ Note ที่หน้าเว็บเห็น · ไม่ตรงกับในชีต = มีคนแก้ไปก่อน (ไม่เขียนทับ) */
const DNOTE_VIEWS = ['consult'], DNOTE_MAX = 300, DNOTE_HIST = 10;
function dnoteSave(req, token) {
  req = req && typeof req === 'object' ? req : {};
  const u = requireEdit_(token, DNOTE_VIEWS);
  const hn = String(req.hn == null ? '' : req.hn).replace(/\s+/g, ' ').trim().slice(0, 40), id = hnKey_(hn);
  if (!id || id.indexOf('|') >= 0) throw new Error('ไม่ได้ระบุ HN ของผู้ป่วย');
  const text = String(req.text == null ? '' : req.text).replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, DNOTE_MAX);
  const base = String(req.base == null ? '' : req.base);
  const me = String(u.name || u.username || u.me || ''), acct = String(u.username || u.me || '').trim().toLowerCase();
  return withLock_(() => {
    const ss = ss_(), x = openRow_(ss, 'dnote', null, id), cur = x.cur || {}, old = String(cur.text || '');
    if (old && base !== String(cur.at || '')) throw new Error('Doctor Note ของผู้ป่วยนี้ถูกแก้แล้วโดย ' + (cur.by || '-') + ' · โหลดหน้าใหม่แล้วลองอีกครั้ง');
    if (!old && !text) throw new Error(x.row ? 'Doctor Note นี้ถูกลบไปแล้ว' : 'ยังไม่ได้พิมพ์ Doctor Note');
    if (old === text) return x.cur;
    pinChange_(u, req.pin, !!old);
    let hist = [];
    try { hist = JSON.parse(String(cur.hist || '[]')); } catch (e) { hist = []; }
    if (!Array.isArray(hist)) hist = [];
    if (old) hist.unshift({ t: old, by: String(cur.by || ''), at: String(cur.at || '') });
    return saveRow_(x, TABLES.dnote.fields, { id: id, hn: hn, text: text, by: me, user: acct, at: new Date().toISOString(), hist: JSON.stringify(hist.slice(0, DNOTE_HIST)) });
  });
}
/* ---------- API 231 (PR1 · 24 ธ.ค.): แถบทะเบียนประวัติผู้ป่วย ----------
 * แอดมิน (แอดมินหลัก / แอดมินรอง) ที่บันทึกในแถบนี้ได้ ส่งคำขอแก้ → ข้อมูลเดิมยังไม่เปลี่ยน → แอดมินอีกคนอนุมัติ / ไม่อนุมัติ (ใส่ PIN)
 * ผู้ขอตัดสินคำขอของตัวเองไม่ได้ (ยกเลิกได้) · อนุมัติแล้วเขียนลงตารางจริง ทุกแถบจึงเห็นค่าเดียวกัน · fraction ที่ฉายแล้วแก้ที่นี่ไม่ได้ */
const PREG_VIEW = 'ptreg', PREG_EXT = ['when', 'place', 'area', 'tech', 'dose', 'note'];
const PREG_BASE = ['title', 'name', 'sex', 'birth', 'phone', 'prov', 'provNote', 'right', 'doc', 'icd', 'dx', 'refer', 'alert'];
const pregT_ = v => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim();
const pregMe_ = u => String(u.username || u.me || '').trim().toLowerCase();
const pregFx_ = v => (/^\d{1,3}$/.test(String(v)) ? +v : 0);
function pregSites_(c) { try { const a = JSON.parse(c.sites || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
// ผู้ที่ไม่ใช่แอดมินได้เฉพาะประวัติจากที่อื่นที่อนุมัติแล้ว (ไม่เห็นคำขอ / เหตุผล)
function ptreqFor_(ss, u, cfg) {
  const rows = readTable_(ss, 'ptreq');
  if (u && (u.via === 'google' || (ptAdmin_(u) && userAccess_(cfg, PREG_VIEW, u) === 'edit'))) return rows;
  return rows.filter(r => r.kind === 'ext' && r.status === 'approved').map(r => Object.assign({}, r, { why: '', byUser: '', decUser: '', decWhy: '' }));
}
function pregUser_(token) {
  const u = requireEdit_(token, [PREG_VIEW]);
  if (!ptAdmin_(u)) throw new Error('แก้ทะเบียนประวัติผู้ป่วยได้เฉพาะแอดมิน');
  if (!pregMe_(u)) throw new Error('ไม่ทราบบัญชีผู้ใช้ · เข้าสู่ระบบใหม่แล้วลองอีกครั้ง');
  return u;
}
// ค่าปัจจุบันของช่อง k (คอร์ส: area.1 = ช่อง area ของบริเวณเพิ่มเติมลำดับ 1)
function pregCur_(rec, k) {
  const m = /^(area|dpf|fx)\.(\d{1,2})$/.exec(k);
  if (!m) return pregT_(rec[k]);
  const x = pregSites_(rec)[+m[2] - 1];
  return x && typeof x === 'object' ? pregT_(x[m[1]]) : null;
}
// รายการที่คำขออ้างถึง: { x: แถวที่เปิดไว้ (base / co), cur, rows (bq) }
function pregOpen_(ss, cfg, kind, ref, hn) {
  if (kind === 'base') {
    let sh = tableSheet_(ss, 'reg'), look = regLookup_(sh, headerOf_(sh), '', hnLoose_(hn));
    if (!look.dupRow && regArchHas_(ss, hnLoose_(hn))) { regMoveBack_(ss, r => hnLoose_(r.hn) === hnLoose_(hn)); sh = tableSheet_(ss, 'reg'); look = regLookup_(sh, headerOf_(sh), '', hnLoose_(hn)); }
    if (!look.dupRow) throw new Error('HN นี้ยังไม่มีในแถบลงทะเบียน · ลงทะเบียนผู้ป่วยก่อน');
    const x = openRow_(ss, 'reg', null, regRowAt_(ss, sh, headerOf_(sh), look.dupRow).id);
    return { x: x, cur: x.cur };
  }
  if (kind === 'co') {
    const x = openRow_(ss, 'cases', cfg, ref);
    if (!x.row || hnKey_(x.cur.hn) !== hnKey_(hn)) throw new Error('ไม่พบคอร์สนี้ (อาจถูกลบไปแล้ว) โหลดหน้าใหม่แล้วลองอีกครั้ง');
    return { x: x, cur: x.cur };
  }
  const rows = rowsOfHn_(ss, 'bq', hn).filter(r => (r.course || r.id) === ref).sort((a, b) => String(a.date).localeCompare(String(b.date)));
  if (!rows.length) throw new Error('ไม่พบคอร์สใส่แร่นี้ โหลดหน้าใหม่แล้วลองอีกครั้ง');
  return { rows: rows, cur: rows[0] };
}
function pregCheck_(kind, cur, k, to, given) {
  const f = k.split('.')[0];
  if (kind === 'base') {
    if (k === 'name' && !to) throw new Error('ชื่อ-สกุลต้องไม่ว่าง');
    if (k === 'birth' && !/^\d{4}-\d{2}-\d{2}$/.test(to)) throw new Error(to ? 'วันเดือนปีเกิดไม่ถูกต้อง' : 'วันเดือนปีเกิดต้องไม่ว่าง');
  } else if (f === 'dpf') {
    if (!(+to > 0) || +to > 50) throw new Error('cGy ต่อ fraction ต้องมากกว่า 0 และไม่เกิน 5000');
  } else if (f === 'fx') {
    const n = pregFx_(to);
    if (n < 1 || n > 100) throw new Error('จำนวน fraction ต้องเป็นเลขจำนวนเต็ม 1–100');
    let min = pregFx_((given || {})[k.split('.')[1] || '0']);
    if (!pregSites_(cur).length && !String(cur.fxadd || '').replace(/[\[\]\s]/g, '')) { let l = []; try { l = JSON.parse(cur.fxlog || '[]'); } catch (e) { l = []; } min = Math.max(min, (Array.isArray(l) ? l : []).filter(e => e && e.act === 'given').length); }
    if (n < min) throw new Error('จำนวน fraction ต้องไม่น้อยกว่าที่ให้แล้ว (' + min + ')');
  } else if (kind === 'bq' && k === 'tech' && !to) throw new Error('รูปแบบการใส่ต้องไม่ว่าง');
}
/**
 * ส่งคำขอ · req = { kind, hn, name, ref, title, vals: { ช่อง: ค่าใหม่ }, was: { ช่อง: ค่าที่หน้าเว็บแสดง }, why, given: { บริเวณ: fraction ที่ให้แล้ว } }
 * ค่าเดิม (from) อ่านจากชีตเอง · หนึ่งส่วน / หนึ่งคอร์ส มีคำขอรออนุมัติได้ครั้งละหนึ่งคำขอ · คืนคำขอ
 */
function ptreqSave(req, token) {
  req = req && typeof req === 'object' ? req : {};
  const u = pregUser_(token), kind = String(req.kind || ''), hn = pregT_(req.hn).slice(0, 40), ref = String(req.ref || '').slice(0, 120), why = pregT_(req.why).slice(0, 500);
  const vals = req.vals && typeof req.vals === 'object' ? req.vals : {}, was = req.was && typeof req.was === 'object' ? req.was : {};
  if (['base', 'co', 'bq', 'ext'].indexOf(kind) < 0 || !hnKey_(hn)) throw new Error('คำขอไม่ถูกต้อง');
  if (!why) throw new Error('ใส่เหตุผลที่แก้');
  const okKey = k => (kind === 'base' ? PREG_BASE.indexOf(k) >= 0 : kind === 'ext' ? PREG_EXT.indexOf(k) >= 0 : kind === 'bq' ? k === 'tech' || k === 'note' : /^(area|tech|note|dpf|fx|(area|dpf|fx)\.\d{1,2})$/.test(k));
  const keys = Object.keys(vals);
  if (keys.some(k => !okKey(k))) throw new Error('มีช่องที่แก้จากแถบนี้ไม่ได้');
  return withLock_(() => {
    const ss = ss_(), cfg = readConfig_(ss) || {}, o = kind === 'ext' ? null : pregOpen_(ss, cfg, kind, ref, hn), changes = [];
    keys.forEach(k => {
      const to = pregT_(vals[k]).slice(0, k === 'note' || k === 'dx' ? 2000 : 300), from = o ? pregCur_(o.cur, k) : '';
      if (from === null) throw new Error('ไม่พบบริเวณนี้ในคอร์สแล้ว โหลดหน้าใหม่แล้วลองอีกครั้ง');
      if (from === to) return;
      if (o) pregCheck_(kind, o.cur, k, to, req.given);
      const c = { k: k, from: from, to: to }, w = pregT_(was[k]).slice(0, 2000);
      if (w && w !== from) c.was = w;
      changes.push(c);
    });
    if (!changes.length) throw new Error('ยังไม่มีข้อมูลที่เปลี่ยน');
    if (kind === 'ext' && !(pregT_(vals.when) && pregT_(vals.area))) throw new Error('ใส่ช่วงเวลาและบริเวณ');
    const rid = kind === 'base' ? o.cur.id : kind === 'ext' ? '' : ref;
    if (kind !== 'ext' && readTable_(ss, 'ptreq').some(r => r.status === 'pending' && r.kind === kind && hnKey_(r.hn) === hnKey_(hn) && (kind === 'base' || r.ref === rid))) throw new Error('รายการนี้มีคำขอรออนุมัติอยู่แล้ว');
    const js = JSON.stringify(changes);
    if (js.length > 20000) throw new Error('ข้อมูลยาวเกินไป');
    return saveRow_(openRow_(ss, 'ptreq', null, ''), TABLES.ptreq.fields, { id: Utilities.getUuid(), hn: kind === 'base' ? o.cur.hn : hn, name: kind === 'base' ? regName_(o.cur) : pregT_(req.name).slice(0, 200), kind: kind, ref: rid,
      title: pregT_(req.title).slice(0, 200), changes: js, why: why, by: String(u.name || u.username || u.me || ''), byUser: pregMe_(u), at: new Date().toISOString(), status: 'pending', decBy: '', decUser: '', decAt: '', decWhy: '' });
  });
}
// ชื่อ (ทุกรายการของ HN ที่เขียนชื่อเดิม) · แพทย์ และ Diag (เฉพาะรายการที่ยังไม่จบ ที่ใช้ค่าเดิม) ตามทะเบียนที่แก้ · คิวแจกงานแพทย์และคอร์สที่จบแล้วไม่เปลี่ยน
function pregSpread_(ss, cfg, hn, o, n, was) {
  const td = today_(ss), sq = v => String(v || '').replace(/\s+/g, ''), names = {}, oF = regName_(o), nF = regName_(n), on = k => o[k] !== n[k], old = k => was[k] || o[k];
  if (oF !== nF) { if (sq(o.name)) names[sq(o.name)] = n.name; if (sq(oF)) names[sq(oF)] = nF; }
  const live = {
    cases: r => !r.rt, ctsim: r => String(r.date) >= td, bq: r => r.status === BQ_BOOKED && String(r.date) >= td,
    appt: r => !r.took && (r.date === 'on call' || r.date === 'no ct' || String(r.date) >= td),
  };
  Object.keys(TABLES).forEach(t => {
    if (['reg', 'regArch', 'ptreq', 'spq'].indexOf(t) >= 0) return;
    const has = {}, sets = {};
    TABLES[t].fields.forEach(f => { has[f[0]] = true; });
    if (!has.hn || !((has.name && oF !== nF) || (live[t] && (on('doc') || on('icd') || on('dx'))))) return;
    rowsOfHn_(ss, t, hn).forEach(r => {
      const set = {}, nm = has.name ? names[sq(r.name)] : undefined;
      if (nm !== undefined && nm !== r.name) set.name = nm;
      if (live[t] && live[t](r)) {
        if (has.doc && on('doc') && old('doc') && r.doc === old('doc')) set.doc = n.doc;
        if (has.icd && has.dx && (r.icd || r.dx) && r.icd === old('icd')) {
          if (on('icd')) set.icd = n.icd;
          if (on('dx') && (on('icd') || r.dx === old('dx'))) set.dx = n.dx;
        }
      }
      if (Object.keys(set).length) sets[r.id] = set;
    });
    if (!Object.keys(sets).length) return;
    const X = openRows_(ss, t, t === 'cases' ? cfg : null, id => Object.prototype.hasOwnProperty.call(sets, id));
    Object.keys(sets).forEach(id => { const a = X.at[id]; if (a) saveRow_({ sh: X.sh, header: X.header, row: a.row, vals: a.vals, cv: X.cv }, TABLES[t].fields, sets[id]); });
  });
}
// Prescription รวมหลังแก้: ว่าง = ว่าง (คำนวณจาก Dose/fx × Fx) · มีค่า = เดิม − ส่วนเดิม + ส่วนใหม่ (คอร์สที่เคยเปลี่ยนแผนกลางทาง รวมไม่เท่า Dose/fx × Fx ก็ยังถูก)
function pregRx_(rx, d0, f0, d1, f1) {
  if (!(+rx > 0)) return String(rx == null ? '' : rx);
  const v = +rx - (+d0 || 0) * (+f0 || 0) + (+d1 || 0) * (+f1 || 0);
  return v > 0 ? String(+v.toFixed(6)) : '';
}
function pregApply_(ss, cfg, r, changes) {
  const o = pregOpen_(ss, cfg, r.kind, r.ref, r.hn), ch = {}, was = {};
  changes.forEach(c => {
    const now = pregCur_(o.cur, c.k);
    if (now !== c.from && now !== c.to) throw new Error('ข้อมูลเปลี่ยนไปหลังส่งคำขอนี้ (มีคนแก้จากแถบอื่น) · ไม่อนุมัติ แล้วให้ผู้ขอส่งคำขอใหม่');
    ch[c.k] = c.to;
    if (c.was) was[c.k] = c.was;
  });
  if (r.kind === 'base') {
    const old = Object.assign({}, o.cur), set = Object.assign({}, ch, { updated: new Date().toISOString() });
    Object.keys(ch).forEach(k => pregCheck_('base', old, k, ch[k]));
    saveRow_(o.x, TABLES.reg.fields, set);
    pregSpread_(ss, cfg, old.hn, old, Object.assign({}, old, ch), was);
  } else if (r.kind === 'bq') {
    const X = openRows_(ss, 'bq', null, id => o.rows.some(b => b.id === id));
    o.rows.forEach(b => {
      const a = X.at[b.id], set = {};
      changes.forEach(c => { if (pregT_(b[c.k]) === c.from) set[c.k] = c.to; });
      if (a && Object.keys(set).length) saveRow_({ sh: X.sh, header: X.header, row: a.row, vals: a.vals, cv: X.cv }, TABLES.bq.fields, set);
    });
  } else {
    const c = o.cur, set = {}, sites = pregSites_(c), given = {};
    Object.keys(ch).forEach(k => pregCheck_('co', c, k, ch[k], given));
    ['area', 'tech', 'note', 'dpf', 'fx'].forEach(k => { if (k in ch) set[k] = ch[k]; });
    if ('dpf' in ch || 'fx' in ch) set.rx = pregRx_(c.rx, c.dpf, c.fx, 'dpf' in ch ? ch.dpf : c.dpf, 'fx' in ch ? ch.fx : c.fx);
    let more = false;
    sites.forEach((x, i) => {
      const g = k => (k + '.' + (i + 1) in ch ? ch[k + '.' + (i + 1)] : x[k]), n = { area: g('area'), dpf: g('dpf'), fx: g('fx') };
      if (n.area === x.area && n.dpf === x.dpf && n.fx === x.fx) return;
      more = true;
      if (n.dpf !== x.dpf || n.fx !== x.fx) n.rx = pregRx_(x.rx, x.dpf, x.fx, n.dpf, n.fx);
      if (n.rx === '' && !x.rx) delete n.rx;
      Object.assign(x, n);
    });
    if (more) set.sites = JSON.stringify(sites);
    saveRow_(o.x, TABLES.cases.fields, set);
  }
}
/** ตัดสินคำขอ · req = { id, act: ok | no | cancel, why, given, pin } · อนุมัติ / ไม่อนุมัติ = แอดมินคนอื่น · ยกเลิก = ผู้ขอ · คืนคำขอหลังตัดสิน */
function ptreqDecide(req, token) {
  req = req && typeof req === 'object' ? req : {};
  const u = pregUser_(token), act = String(req.act || ''), why = pregT_(req.why).slice(0, 500);
  if (['ok', 'no', 'cancel'].indexOf(act) < 0) throw new Error('คำขอไม่ถูกต้อง');
  let kind = '';
  const out = withLock_(() => {
    const ss = ss_(), cfg = readConfig_(ss) || {}, x = openRow_(ss, 'ptreq', null, String(req.id || '')), r = x.cur;
    if (!r) throw new Error('ไม่พบคำขอนี้');
    if (r.status !== 'pending') throw new Error('คำขอนี้ตัดสินไปแล้ว');
    const mine = String(r.byUser).toLowerCase() === pregMe_(u);
    if (act === 'cancel' ? !mine : mine) throw new Error(mine ? 'อนุมัติคำขอของตัวเองไม่ได้ · รอแอดมินคนอื่นอนุมัติ' : 'ยกเลิกได้เฉพาะผู้ขอ');
    if (act === 'no' && !why) throw new Error('ใส่เหตุผลที่ไม่อนุมัติ');
    pinChange_(u, req.pin, true);
    if (act === 'ok' && r.kind !== 'ext') {
      const changes = JSON.parse(r.changes || '[]');
      if (r.kind === 'co') { const c = pregOpen_(ss, cfg, 'co', r.ref, r.hn).cur; changes.forEach(v => { if (/^fx/.test(v.k)) pregCheck_('co', c, v.k, v.to, req.given); }); }
      pregApply_(ss, cfg, r, changes);
      kind = r.kind;
    }
    return saveRow_(x, TABLES.ptreq.fields, { status: act === 'ok' ? 'approved' : act === 'no' ? 'rejected' : 'cancelled', decBy: String(u.name || u.username || u.me || ''), decUser: pregMe_(u), decAt: new Date().toISOString(), decWhy: why });
  });
  if (kind === 'bq') bqStats_();
  return out;
}
/* ---------- API 146 (26 พ.ย.): Treatment Order ของรังสีระยะไกล (เริ่มที่แถบ Contouring) ----------
 * act: save / sign = แพทย์ (บันทึกได้ในแถบ Evaluation) · mp = นักฟิสิกส์ใส่ค่าที่ได้จากแผน + ข้อมูลแผน (บันทึกได้ในแถบงาน / งานรอ / ตารางแจกเคส)
 * note / done = ทุกคนที่เห็นใบสั่ง · ack / unack = RTT รับทราบคำสั่งการฉาย (บันทึกได้ในแถบห้องฉาย) หลังลงนาม Rx
 * แก้ Rx หลังลงนาม = เวอร์ชันใหม่ (ver + 1) ต้องลงนามใหม่ · note ถึง RO / MP = ข้อความส่วนตัวถึงแพทย์เจ้าของไข้ / MP ของเคส (HN + ข้อความ · ไม่มีชื่อผู้ป่วย) */
const TXO_VIEWS = ['contour', 'work', 'pend', 'queue', 'evaluate', 'course', 'pchart', 'chartchk'];
const txoCut_ = (v, n) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n);
const txoNum_ = (v, lo, hi) => { if (v === '' || v == null) return null; const n = parseFloat(v); return isFinite(n) && n >= lo && n <= hi ? Math.round(n * 1000) / 1000 : null; };
function txoJson_(v, def) { try { const x = JSON.parse(String(v || '')); return x == null || typeof x !== typeof def || Array.isArray(x) !== Array.isArray(def) ? def : x; } catch (e) { return def; } }
const txoPick_ = (v, list) => (list.indexOf(v) >= 0 ? v : '');
function txoClin_(o) {
  o = o && typeof o === 'object' ? o : {};
  return { stage: txoCut_(o.stage, 80), path: txoCut_(o.path, 120), ecog: txoPick_(String(o.ecog == null ? '' : o.ecog), ['0', '1', '2', '3', '4']), chemo: txoCut_(o.chemo, 160),
    lat: txoPick_(o.lat, ['Left', 'Right', 'Bilateral', 'Midline', 'N/A']), cied: txoPick_(o.cied, ['no', 'yes']), prev: txoPick_(o.prev, ['no', 'yes']), preg: txoPick_(o.preg, ['na', 'no', 'yes']), risk: txoCut_(o.risk, 200) };
}
function txoTv_(o) { o = o && typeof o === 'object' ? o : {}; return { fusion: txoCut_(o.fusion, 200), targets: txoCut_(o.targets, 300), oars: txoCut_(o.oars, 400) }; }
function txoDlv_(o) { o = o && typeof o === 'object' ? o : {}; return { aim: txoPick_(o.aim, ['Curative', 'Palliative']), freq: txoCut_(o.freq, 60), tgt: txoCut_(o.tgt, 300), oar: txoCut_(o.oar, 400), tech: txoCut_(o.tech, 120), energy: txoCut_(o.energy, 60), bolus: txoCut_(o.bolus, 120), motion: txoCut_(o.motion, 120), special: txoCut_(o.special, 400) }; }
function txoPlan_(o) { o = o && typeof o === 'object' ? o : {}; return { name: txoCut_(o.name, 80), algo: txoCut_(o.algo, 80), note: txoCut_(o.note, 300) }; }
function txoRx_(a) {
  return (Array.isArray(a) ? a : []).slice(0, 8).map(r => { r = r && typeof r === 'object' ? r : {}; return { ph: txoCut_(r.ph, 40), t: txoCut_(r.t, 40), site: txoCut_(r.site, 120), dpf: txoNum_(r.dpf, 0, 30), fx: txoNum_(r.fx, 0, 60), freq: txoCut_(r.freq, 40), how: txoCut_(r.how, 120) }; })
    .filter(r => r.t || r.site || r.dpf || r.fx);
}
const txoKey_ = c => c.s + '|' + c.m;
function txoCon_(a, old) {
  const got = {};
  (Array.isArray(old) ? old : []).forEach(c => { if (c && c.s) got[txoKey_(c)] = c.got; });
  return (Array.isArray(a) ? a : []).slice(0, 40).map(c => {
    c = c && typeof c === 'object' ? c : {};
    const r = { s: txoCut_(c.s, 40), m: txoCut_(c.m, 24), op: c.op === '≥' ? '≥' : '≤', lim: txoNum_(c.lim, -1000, 100000), u: txoPick_(c.u, ['Gy', '%', 'cc', 'cGy']) || 'Gy', pr: c.pr === 'must' ? 'must' : 'want', got: null };
    const g = got[txoKey_(r)];
    r.got = g === undefined || g === null ? null : txoNum_(g, -1000, 100000);
    const ref = txoCut_(c.ref, 80), txt = txoCut_(c.txt, 80);   // API 156: จากตาราง Dose constraint ของ RT Hub (แหล่ง · fractionation / เกณฑ์ตามต้นฉบับ)
    if (ref) r.ref = ref;
    if (txt) r.txt = txt;
    return r;
  }).filter(c => c.s && c.m && c.lim !== null);
}
function txOrder(req, token) {
  req = req && typeof req === 'object' ? req : {};
  const act = String(req.act || ''), id = txoCut_(req.id, 80);
  if (['save', 'sign', 'mp', 'note', 'done', 'ack', 'unack', 'rem', 'rck'].indexOf(act) < 0) throw new Error('คำสั่งของ Treatment Order ไม่ถูกต้อง');
  if (!id) throw new Error('ไม่ได้ระบุรายการ CT-SIM ของใบสั่ง');
  const views = act === 'save' || act === 'sign' ? ['evaluate'] : act === 'mp' || act === 'rck' ? EDIT_VIEWS.cases : act === 'ack' || act === 'unack' ? ['course'] : act === 'rem' ? ['course', 'evaluate'] : null;   // API 148: rem = Treatment Remark (RTT / แพทย์) · rck = MP Recheck
  const ss0 = ss_(), cfg = readConfig_(ss0) || {};
  const u = views ? requireEdit_(token, views) : who_(token, ss0, cfg);
  if (!views && u.via !== 'google' && !TXO_VIEWS.some(v => userAccess_(cfg, v, u))) throw new Error('ไม่มีสิทธิ์ดู Treatment Order');
  const me = String(u.name || u.username || u.me || ''), acct = String(u.username || u.me || '').trim().toLowerCase(), now = new Date().toISOString();
  let dm = null;
  const row = withLock_(() => {
    const ss = ss_(), x = openRow_(ss, 'txo', null, id), cur = x.row && x.cur ? x.cur : null, set = {};
    if (!cur) {
      if (act !== 'save' && act !== 'sign' && act !== 'note') throw new Error('ยังไม่มี Treatment Order ของรายการนี้');
      const ct = openRow_(ss, 'ctsim', null, id);
      if (!ct.row || !ct.cur) throw new Error('ไม่พบรายการ CT-SIM ของใบสั่งนี้ (อาจถูกลบไปแล้ว)');
      Object.assign(set, { id: id, hn: String(ct.cur.hn || ''), name: String(ct.cur.name || ''), ctDate: String(ct.cur.date || '').slice(0, 10), doc: String(ct.cur.doc || '').toUpperCase(),
        form: 'full', ver: '1', clin: '{}', tv: '{}', rx: '[]', con: '[]', dlv: '{}', plan: '{}', notes: '[]', rxBy: '', rxUser: '', rxAt: '', rttBy: '', rttAt: '' });
    }
    const base = cur || set, J = (k, d) => txoJson_(base[k], d);
    if (act === 'save' || act === 'sign') {
      const rx = req.rx !== undefined ? txoRx_(req.rx) : txoRx_(J('rx', []));
      set.form = req.form === 'short' || req.form === 'full' ? req.form : String(base.form || 'full') === 'short' ? 'short' : 'full';
      set.rx = JSON.stringify(rx);
      if (req.clin !== undefined) set.clin = JSON.stringify(txoClin_(req.clin));
      if (req.tv !== undefined) set.tv = JSON.stringify(txoTv_(req.tv));
      if (req.dlv !== undefined) { const rem = J('dlv', {}).rem; set.dlv = JSON.stringify(Object.assign(txoDlv_(req.dlv), Array.isArray(rem) ? { rem: rem } : {})); }   // API 148: Treatment Remark คงเดิม
      if (req.con !== undefined) set.con = JSON.stringify(txoCon_(req.con, J('con', [])));
      if (cur && String(cur.rxAt || '') && JSON.stringify(rx) !== JSON.stringify(txoRx_(J('rx', [])))) {   // แก้ Rx หลังลงนาม = เวอร์ชันใหม่
        Object.assign(set, { ver: String((parseInt(cur.ver, 10) || 1) + 1), rxBy: '', rxUser: '', rxAt: '', rttBy: '', rttAt: '' });
      }
      if (act === 'sign') {
        if (!rx.length || rx.some(r => !(r.dpf > 0) || !(r.fx >= 1) || Math.floor(r.fx) !== r.fx || !(r.t || r.site))) throw new Error('Prescription ต้องมีอย่างน้อย 1 แถว และทุกแถวมี Target หรือตำแหน่ง, Gy/fx และจำนวน Fx (จำนวนเต็ม)');
        Object.assign(set, { rxBy: me, rxUser: acct, rxAt: now });
      }
    }
    if (act === 'mp') {
      const con = txoCon_(J('con', []), J('con', [])), got = req.got && typeof req.got === 'object' ? req.got : {};
      con.forEach(c => { const k = txoKey_(c); if (Object.prototype.hasOwnProperty.call(got, k)) c.got = txoNum_(got[k], -1000, 100000); });
      set.con = JSON.stringify(con);
      if (req.plan !== undefined) { const p0 = J('plan', {}); set.plan = JSON.stringify(Object.assign(txoPlan_(req.plan), p0.rckAt ? { rck: String(p0.rck || ''), rckAt: String(p0.rckAt) } : {})); }   // API 148: MP Recheck คงเดิม
    }
    if (act === 'rck') {   // API 148: MP Recheck (MP อีกคนตรวจแผน) · กดซ้ำ = ยกเลิก
      const p0 = J('plan', {});
      if (p0.rckAt) { delete p0.rck; delete p0.rckAt; } else Object.assign(p0, { rck: me, rckAt: now });
      set.plan = JSON.stringify(p0);
    }
    if (act === 'rem') {   // API 148: Treatment Remark (วันที่ · เวลา · ผู้ลงชื่อ) · เพิ่มอย่างเดียว
      const d0 = J('dlv', {}), rem = Array.isArray(d0.rem) ? d0.rem : [], text = txoCut_(req.text, 300);
      if (!text) throw new Error('พิมพ์ Treatment Remark');
      if (rem.length >= 60) throw new Error('Treatment Remark เต็มแล้ว (60 รายการ)');
      rem.push({ at: now, by: me, role: String(u.role || ''), text: text });
      d0.rem = rem;
      set.dlv = JSON.stringify(d0);
    }
    if (act === 'note' || act === 'done') {
      const notes = J('notes', []).filter(n => n && typeof n === 'object'), role = String(u.role || (u.isAdmin ? 'Admin' : ''));
      if (act === 'note') {
        const sec = /^[A-I]$/.test(String(req.sec || '')) ? String(req.sec) : '', to = txoPick_(req.to, ['RO', 'MP', 'RTT', 'Nurse']), text = txoCut_(req.text, 500);
        if (!sec || !to || !text) throw new Error('ใส่ส่วนของใบสั่ง ผู้รับ และข้อความของ note');
        if (notes.length >= 300) throw new Error('Note ของใบสั่งนี้เต็มแล้ว (300 ข้อความ)');
        notes.forEach(n => { if (n.sec === sec && !n.done && role && n.to === role) { n.done = now; n.doneBy = me; } });   // ตอบในส่วนเดียวกัน = note ที่ส่งถึงตำแหน่งนี้ตอบแล้ว
        notes.push({ id: Utilities.getUuid().slice(0, 8), sec: sec, by: me, user: acct, role: role, at: now, to: to, text: text, done: '', doneBy: '' });
        dm = { to: to, text: text };
      } else {
        const n = notes.filter(v => v.id === String(req.nid || ''))[0];
        if (!n) throw new Error('ไม่พบ note นี้');
        if (!(n.to === role || n.user === acct || u.isAdmin || u.isSub || u.via === 'google')) throw new Error('ปิด note ได้เฉพาะผู้รับ ผู้เขียน หรือแอดมิน');
        n.done = n.done ? '' : now;
        n.doneBy = n.done ? me : '';
      }
      set.notes = JSON.stringify(notes);
    }
    if (act === 'ack') {
      if (!String(base.rxAt || '')) throw new Error('Rx ยังไม่ลงนาม จึงรับทราบคำสั่งการฉายไม่ได้');
      Object.assign(set, { rttBy: me, rttAt: now });
    }
    if (act === 'unack') Object.assign(set, { rttBy: '', rttAt: '' });
    Object.assign(set, { by: me, at: now });
    return saveRow_(x, TABLES.txo.fields, set);
  });
  // note ถึงแพทย์ / MP = ข้อความส่วนตัว (กล่องข้อความ + Telegram ส่วนตัว · ไม่ส่งอีเมล · HN ไม่มีชื่อผู้ป่วย)
  if (dm && (dm.to === 'RO' || dm.to === 'MP')) {
    try {
      const ppl = ntfPeople_(cfg, [dm.to === 'RO' ? 'doc' : 'mp'], { doc: String(row.doc || ''), mp: txoCut_(req.mp, 12) }, [], acct);
      if (ppl.length) { inboxPost_(cfg, { acc: acct, name: me }, ppl.map(p => ({ acc: p.acc, name: p.name })), 'msg', 'Treatment Order · HN ' + String(row.hn || ''), 'note ถึง ' + dm.to + ': ' + dm.text, 'txo|' + id, false, []); row.sent = ppl.length; }
    } catch (e) { console.log('txOrder note ' + e); }
  }
  return row;
}
// API 148 (27 พ.ย.): HDR ในแถบ Contouring / Evaluation · ต่อนัดใส่แร่ (BrachyQueue)
// cn = Contour เสร็จต่อรอบ CT ที่บันทึกในแถบนัดคิวใส่แร่ { CT: { at, by }, 'Re-CT1': … } · ev = ประเมินแผน HDR { act: ok | edit, at, by, note, h: ประวัติ }
// Edit = ส่งกลับ MP (ล้าง MP ของนัด · MP กด + MP ใหม่เมื่อแก้เสร็จ)
function bqHdr(req, token) {
  req = req && typeof req === 'object' ? req : {};
  const act = String(req.act || ''), id = bqCut_(req.id, 80);
  if (['cn', 'ok', 'edit', 'undo'].indexOf(act) < 0) throw new Error('คำสั่งของ HDR ไม่ถูกต้อง');
  if (!id) throw new Error('ไม่ได้ระบุนัดใส่แร่');
  const u = requireEdit_(token, act === 'cn' ? ['contour'] : ['evaluate']);
  const me = String(u.name || u.username || u.me || ''), acct = String(u.username || u.me || '').trim().toLowerCase(), now = new Date().toISOString();
  const J = v => { try { const o = JSON.parse(String(v || '')); return o && typeof o === 'object' && !Array.isArray(o) ? o : {}; } catch (e) { return {}; } };
  return withLock_(() => {
    const ss = ss_(), x = openRow_(ss, 'bq', null, id), cur = x.cur;
    if (!x.row || !cur) throw new Error('ไม่พบนัดใส่แร่นี้ (อาจถูกลบไปแล้ว)');
    if ([BRACHY_ST_CANCEL, BQ_NOSHOW, BQ_PP].indexOf(String(cur.status || '')) >= 0) throw new Error('นัดนี้ยกเลิก / ไม่มา / เลื่อนนัดแล้ว');
    const set = {};
    if (act === 'cn') {
      const round = bqCut_(req.round, 20), cts = String(cur.ct || '').split(',').map(s => s.trim()).filter(Boolean), cn = J(cur.cn);
      if (cts.indexOf(round) < 0) throw new Error('ยังไม่ได้บันทึก ' + round + ' ในแถบนัดคิวใส่แร่');
      if (req.on) cn[round] = { at: now, by: me }; else delete cn[round];
      set.cn = JSON.stringify(cn);
    } else {
      const ev = J(cur.ev), h = Array.isArray(ev.h) ? ev.h : [], note = bqCut_(req.note, 300);
      if (act !== 'undo' && !String(cur.mp || '').trim()) throw new Error('MP ยังไม่ได้ลงชื่อวางแผน (+ MP ในแถบนัดคิวใส่แร่)');
      if (act === 'edit' && !note) throw new Error('ใส่หมายเหตุสิ่งที่ให้แก้');
      if (act === 'undo' && !(ev.act === 'ok' && ev.at)) throw new Error('แผนนี้ยังไม่ได้ Approved');
      if (act === 'undo' && ev.user && ev.user !== acct && !u.isAdmin) throw new Error('ยกเลิก Approved ได้เฉพาะแพทย์ที่กด Approved');
      h.push({ act: act, at: now, by: me, note: note });
      const nev = act === 'undo' ? {} : { act: act, at: now, by: me, user: acct, note: note, mp: String(cur.mp || '') };
      nev.h = h.slice(-20);
      set.ev = JSON.stringify(nev);
      if (act === 'edit') set.mp = '';   // ส่งกลับ MP
    }
    Object.assign(set, { updated: now, editedBy: me });
    return saveRow_(x, TABLES.bq.fields, set);
  });
}
// API 148: HDR Order (Brachytherapy process form) · หนึ่งแถวต่อนัดใส่แร่ (id = id ของนัด) · f = ข้อมูลในฟอร์ม (JSON) · sig = ลงนามแต่ละตำแหน่ง { RO: { by, user, at }, MP, RTT, Nurse }
const HDR_VIEWS = ['bq', 'contour', 'evaluate', 'nurse'];
const HDR_SIGN = ['RO', 'MP', 'RTT', 'Nurse'];
const HDR_FILL = ['RO', 'MP', 'RTT', 'Nurse'];   // API 160: ตำแหน่งที่กรอก / บันทึก HDR Order ได้เสมอ (เห็นแถบใดแถบหนึ่งของ HDR ก็พอ)
// API 160: สิทธิ์บันทึก HDR Order = สิทธิ์แก้ในแถบของ HDR หรือ ตำแหน่งใน HDR_FILL ที่เห็นแถบของ HDR
function hdrUser_(token) {
  const ss = ss_(), cfg = readConfig_(ss) || {}, u = who_(token, ss, cfg);
  if (u.via === 'google' || HDR_VIEWS.some(v => userAccess_(cfg, v, u) === 'edit')) return u;
  if (HDR_FILL.indexOf(String(u.role || '')) >= 0 && HDR_VIEWS.some(v => userAccess_(cfg, v, u))) return u;
  throw new Error('ตำแหน่ง ' + (u.role || '-') + ' บันทึก HDR Order ไม่ได้ (บันทึกได้: ' + HDR_FILL.join(' · ') + ' หรือผู้มีสิทธิ์แก้ในแถบนัดคิวใส่แร่)');
}
function hdrF_(o) {
  o = o && typeof o === 'object' && !Array.isArray(o) ? o : {};
  const out = {};
  Object.keys(o).slice(0, 80).forEach(k => {
    if (!/^[a-zA-Z][a-zA-Z0-9]{0,20}$/.test(k)) return;
    const v = o[k];
    if (k === 'draw') { out[k] = String(v == null ? '' : v).replace(/[^a-z0-9: ]/g, '').replace(/ +/g, ' ').trim().slice(0, 36000); return; }   // API 149: เส้นที่วาดบนรูป (cxi2:xxyy… คั่นด้วยช่องว่าง)
    out[k] = Array.isArray(v) ? v.slice(0, 12).map(s => String(s == null ? '' : s).replace(/\s+/g, ' ').trim().slice(0, 40)) : String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, k === 'note' || k === 'pv' ? 800 : 200);
  });
  return out;
}
function recentHdro_(ss) {
  const from = Utilities.formatDate(new Date(Date.now() - 400 * 864e5), tz_(ss), 'yyyy-MM-dd');
  return readTable_(ss, 'hdro').filter(x => !String(x.date || '') || String(x.date) >= from);
}
function hdrOrder(req, token) {
  req = req && typeof req === 'object' ? req : {};
  const act = String(req.act || ''), id = bqCut_(req.id, 80);
  if (['save', 'sign', 'unsign'].indexOf(act) < 0) throw new Error('คำสั่งของ HDR Order ไม่ถูกต้อง');
  if (!id) throw new Error('ไม่ได้ระบุนัดใส่แร่ของใบสั่ง');
  const u = hdrUser_(token);   // API 160
  const me = String(u.name || u.username || u.me || ''), acct = String(u.username || u.me || '').trim().toLowerCase(), now = new Date().toISOString();
  const J = v => { try { const o = JSON.parse(String(v || '')); return o && typeof o === 'object' && !Array.isArray(o) ? o : {}; } catch (e) { return {}; } };
  return withLock_(() => {
    const ss = ss_(), x = openRow_(ss, 'hdro', null, id), set = {};
    let cur = x.row && x.cur ? x.cur : null;
    if (!cur) {
      const b = openRow_(ss, 'bq', null, id);
      if (!b.row || !b.cur) throw new Error('ไม่พบนัดใส่แร่ของใบสั่งนี้ (อาจถูกลบไปแล้ว)');
      Object.assign(set, { id: id, hn: String(b.cur.hn || ''), name: String(b.cur.name || ''), date: String(b.cur.date || '').slice(0, 10), doc: String(b.cur.doc || '').toUpperCase(), f: '{}', sig: '{}' });
      cur = set;
    }
    if (act === 'save') {
      const f = JSON.stringify(hdrF_(req.f));
      if (f.length > 46000) throw new Error('ข้อมูลในใบสั่งยาวเกินไป (รูปที่วาดมีเส้นมากเกินไป · ลบบางเส้นก่อนบันทึก)');   // API 149: ช่องในชีตเก็บได้ 50000 ตัวอักษร
      set.f = f;
    } else {
      const role = String(req.role || ''), sig = J(cur.sig);
      if (HDR_SIGN.indexOf(role) < 0) throw new Error('ตำแหน่งที่ลงนามไม่ถูกต้อง');
      if (act === 'sign') {
        if (String(u.role || '') !== role && !u.isAdmin && u.via !== 'google') throw new Error('ลงนามได้เฉพาะช่องของตำแหน่งตัวเอง (' + String(u.role || '–') + ')');
        sig[role] = { by: me, user: acct, at: now };
      } else {
        const s = sig[role];
        if (s && s.user && s.user !== acct && !u.isAdmin && u.via !== 'google') throw new Error('ยกเลิกลงนามได้เฉพาะผู้ลงนามหรือแอดมิน');
        delete sig[role];
      }
      set.sig = JSON.stringify(sig);
    }
    Object.assign(set, { by: me, at: now });
    return saveRow_(x, TABLES.hdro.fields, set);
  });
}
const TXS_VIEW = 'txsum';
const TXS_UNITS = [
  { role: 'Chemo', label: 'เคมีบำบัด', print: false, scope: 'all' },
  { role: 'WardM', label: 'หอผู้ป่วยชาย', print: false, scope: 'all' },
  { role: 'WardF', label: 'หอผู้ป่วยหญิง', print: false, scope: 'all' },
  { role: 'ICU', label: 'ICU', print: false, scope: 'all' },
  { role: 'QLU', label: 'QLU (หอผู้ป่วย)', print: false, scope: 'all' },
  { role: 'NM', label: 'เวชศาสตร์นิวเคลียร์', print: false, scope: 'all' },
  { role: 'Refer', label: 'ศูนย์ refer (ภายใน รพ.)', print: true, scope: 'refer' },
];
const TXS_FROM = '2026-12-01';   // 21 พ.ย.: Treatment Summary แสดงเฉพาะผู้ป่วยที่เริ่มฉายตั้งแต่วันนี้ (แอดมินเปลี่ยนได้ · ว่าง = ทั้งหมด) · หน้าเว็บกรองตามค่านี้
const TXS_DAYS = 180;   // Complete course แสดงถึงกี่วันหลังฉายครั้งสุดท้าย (ตั้งได้ 7–730)
const TXS_LOG = 'TxsLog';
const TXS_LOG_HEAD = ['เวลา', 'การทำ', 'หน่วยงาน', 'ตำแหน่ง', 'ผู้ใช้', 'ชื่อผู้ใช้', 'เลขที่เอกสาร', 'HN', 'รายละเอียด'];
const TXS_REFER = 'TxsRefer';
const TXS_REFER_HEAD = ['HN', 'หมายเหตุ', 'เพิ่มโดย', 'เวลา'];
const TXS_ACTS = { pub: 'ตรวจสอบและเผยแพร่', unpub: 'ไม่เผยแพร่', login: 'เข้าสู่ระบบ', open: 'เปิดหน้าเว็บ', view: 'ดูเอกสาร', print: 'พิมพ์', pdf: 'เปิด PDF ที่จัดเก็บ', deny: 'ปฏิเสธ', 'refer+': 'เพิ่มผู้ป่วยที่ส่งต่อ', 'refer-': 'ลบผู้ป่วยที่ส่งต่อ', cfg: 'ตั้งค่าหน่วยงาน' };
const TXS_CASE_KEYS = ['id', 'cat', 'how', 'mp', 'hn', 'name', 'icd', 'dx', 'doc', 'aim', 'tech', 'room', 'dpf', 'fx', 'rx', 'freq', 'area', 'sites', 'sim', 'in', 'ct', 'pc', 'eval', 'rt', 'rtDate', 'fxlog', 'rmove', 'fxadd', 'bsteps', 'replan', 'type', 'created'];
const TXS_BQ_KEYS = ['id', 'course', 'date', 'hn', 'name', 'doc', 'tech', 'fx', 'total', 'status', 'rtt', 'mp', 'rc', 'ct', 'ctRoom', 'us', 'rtRoom', 'created'];
const TXS_ROLE_RE = /^[\w -]{1,20}$/;
const txsLow_ = v => String(v == null ? '' : v).trim().toLowerCase();
function txsCfg_(config) {
  const t = config && config.txs && typeof config.txs === 'object' ? config.txs : {}, seen = {};
  const units = (Array.isArray(t.units) ? t.units : TXS_UNITS).filter(u => u && TXS_ROLE_RE.test(String(u.role || '').trim()))
    .map(u => ({ role: String(u.role).trim(), label: String(u.label || u.role).replace(/\s+/g, ' ').trim().slice(0, 60), print: u.print === true, scope: u.scope === 'refer' ? 'refer' : 'all' }))
    .filter(u => { const k = u.role.toLowerCase(); if (seen[k]) return false; seen[k] = 1; return true; });
  const from = String(t.from == null ? '' : t.from).trim();
  const pubTeams = (Array.isArray(t.pubTeams) ? t.pubTeams : []).map(x => String(x == null ? '' : x).trim()).filter((x, i, a) => /^[\w -]{1,20}$/.test(x) && a.indexOf(x) === i).slice(0, 30);   // API 141
  return { pubTeams: pubTeams, units: units, days: Math.min(730, Math.max(7, Math.floor(+t.days) || TXS_DAYS)), folder: /^[\w-]{10,120}$/.test(String(t.folder || '').trim()) ? String(t.folder).trim() : '',
    from: /^\d{4}-\d{2}-\d{2}$/.test(from) ? from : t.from === '' ? '' : TXS_FROM };
}
function txsUnit_(config, role) { const r = txsLow_(role); return r ? txsCfg_(config).units.filter(u => u.role.toLowerCase() === r)[0] || null : null; }
// หน่วยงานภายนอก: อยู่ในตารางหน่วยงาน และไม่ใช่ตำแหน่งของแผนก (LPCH_ROLES · Admin · แอดมินรอง)
function txsOuter_(config, role) {
  const r = txsLow_(role);
  return !!r && r !== ADMIN_ROLE.toLowerCase() && r !== SUB_ROLE.toLowerCase() && !LPCH_ROLES.some(x => x.toLowerCase() === r) && !!txsUnit_(config, role);
}
// สิทธิ์แถบ Treatment Summary: แอดมิน และหน่วยงานในตาราง = ดูได้ · ตำแหน่งอื่นตาม ตั้งค่า → แถบเมนู (ดูได้อย่างมาก · ยังไม่ตั้ง = MP ดูได้)
function txsNav_(config, role, base) {
  if (role === ADMIN_ROLE) return 'view';
  if (txsUnit_(config, role === SUB_ROLE ? base : role)) return 'view';
  const nav = config && Array.isArray(config.nav) ? config.nav : [], x = nav.filter(n => n && n.view === TXS_VIEW)[0];
  const acc = x && x.access && typeof x.access === 'object' ? x.access : null;
  if (acc && Object.prototype.hasOwnProperty.call(acc, role) && ['edit', 'view', ''].indexOf(acc[role]) >= 0) return acc[role] ? 'view' : '';
  if (role === SUB_ROLE) return txsNav_(config, base || '', '');
  if (x && x.on === false) return '';
  return LPCH_EDIT_ROLES.indexOf(role) >= 0 ? 'view' : '';
}
// ผู้ใช้กับแถบนี้: ok = เข้าได้ · print = พิมพ์ได้ · scope = all / refer · admin = จัดการรายชื่อ ประวัติ ตารางหน่วยงาน
function txsWho_(config, u) {
  const google = !!u && u.via === 'google', admin = google || !!(u && u.isAdmin);
  const unit = google || !u ? null : txsUnit_(config, u.role);
  return {
    ok: admin || !!(u && userAccess_(config, TXS_VIEW, u)), admin: admin, unit: unit, outer: !google && !!u && txsOuter_(config, u.role),
    print: admin || !!(unit && unit.print), scope: !admin && unit ? unit.scope : 'all',
    label: unit ? unit.label : google ? 'บัญชี Google' : u && u.isAdmin ? 'แอดมิน' : 'ตำแหน่ง ' + ((u && u.role) || '-'),
  };
}
// ชื่อผู้ป่วยแบบย่อ (มุมมองทั่วไป): ไม่มีคำนำหน้า · ชื่อ + อักษรแรกของนามสกุล (สระหน้าไทยรวมพยัญชนะตัวถัดไป) · เหมือน txsShort ในหน้าเว็บ
const TXS_TITLE_RE = /^(?:นางสาว|นาง|นาย|เด็กชาย|เด็กหญิง|ด\.ช\.|ด\.ญ\.|น\.ส\.|mrs\.?|mr\.?|ms\.?|miss)\s*/i;
function txsShort_(name) {
  const t = String(name == null ? '' : name).replace(/\s+/g, ' ').trim().replace(TXS_TITLE_RE, '').trim(), p = t.split(' ');
  if (p.length < 2) return t;
  const last = p.slice(1).join(' ');
  return p[0] + ' ' + (/^[เแโใไ]/.test(last) ? last.slice(0, 2) : last.slice(0, 1)) + '.';
}
// ชีตบันทึกการเข้าถึง: สร้างครั้งแรก (หัวคอลัมน์ · ข้อความล้วน · ป้องกันให้เจ้าของไฟล์แก้ได้คนเดียว)
function txsLogSheet_(ss) {
  const sh = sheet_(ss, TXS_LOG);
  if (sh) return sh;
  return withLock_(() => {
    let x = ss.getSheetByName(TXS_LOG);
    if (x) return x;
    x = ss.insertSheet(TXS_LOG);
    x.getRange(1, 1, Math.max(2, x.getMaxRows()), TXS_LOG_HEAD.length).setNumberFormat('@');
    x.getRange(1, 1, 1, TXS_LOG_HEAD.length).setValues([TXS_LOG_HEAD]).setFontWeight('bold');
    x.setFrozenRows(1);
    try {
      const pr = x.protect().setDescription('บันทึกการเข้าถึง Treatment Summary: ระบบเพิ่มแถวอย่างเดียว ห้ามแก้หรือลบ');
      const me = Session.getEffectiveUser();
      pr.addEditor(me);
      pr.removeEditors(pr.getEditors().filter(e => e.getEmail() !== me.getEmail()));
      if (pr.canDomainEdit()) pr.setDomainEdit(false);
    } catch (e) { console.log('txsLogSheet_ protect ' + e); }
    return x;
  });
}
// หนึ่งแถว (appendRow = ต่อท้ายเสมอ ไม่ทับแถวของคำขออื่น · ไม่ถือล็อกบันทึก)
function txsAppend_(ss, cfg, u, act, doc, hn, detail) {
  const w = u ? txsWho_(cfg, u) : null;
  const row = [new Date().toISOString(), TXS_ACTS[act] || act, w ? w.label : '', u ? String(u.role || (u.via === 'google' ? 'Google' : '')) : '',
    u ? String(u.username || u.me || '') : '', u ? String(u.name || '') : '', String(doc || ''), String(hn || ''), String(detail || '').slice(0, 300)];
  txsLogSheet_(ss).appendRow(row.map(safeText_));
}
function txsLoginLog_(p, how) {
  try {
    if (!p || !p.role) return;
    const ss = ss_(), cfg = readConfig_(ss) || {};
    if (txsUnit_(cfg, p.role)) txsAppend_(ss, cfg, { via: 'lpch', role: p.role, username: p.username, name: p.name }, 'login', '', '', how);
  } catch (e) { console.log('txsLoginLog_ ' + e); }
}
function txsReferSheet_(ss, make) {
  let sh = sheet_(ss, TXS_REFER);
  if (!sh && make) {
    sh = ss.insertSheet(TXS_REFER);
    sh.getRange(1, 1, Math.max(2, sh.getMaxRows()), TXS_REFER_HEAD.length).setNumberFormat('@');
    sh.getRange(1, 1, 1, TXS_REFER_HEAD.length).setValues([TXS_REFER_HEAD]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return sh;
}
function txsReferMap_(ss) {
  if (REQ_.txsRef) return REQ_.txsRef;
  const sh = txsReferSheet_(ss, false), m = {}, last = sh ? sh.getLastRow() : 0;
  if (last > 1) sh.getRange(2, 1, last - 1, TXS_REFER_HEAD.length).getValues().forEach(r => { const k = hnKey_(r[0]); if (k) m[k] = { hn: k, note: String(r[1] || ''), by: String(r[2] || ''), at: String(r[3] || '') }; });
  return (REQ_.txsRef = m);
}
const txsHn_ = v => hnKey_(v).replace(/[^0-9A-Z]/g, '').slice(0, 15);
const txsDoc_ = v => String(v || '').replace(/[^\w.-]/g, '').slice(0, 40);
// getData: ข้อมูลของแถบนี้ (รุ่นเดียวกับที่หน้าเว็บมี = ไม่ส่งซ้ำ) · ตารางที่ผู้ใช้ได้รับอยู่แล้วไม่ส่งซ้ำ
function txsOut_(ss, cfg, w, need, have, out) {
  const vers = tableVers_(), lack = ['cases', 'duty', 'bq', 'reg'].filter(k => !need[k]), refer = w.admin || !w.unit || w.scope === 'refer';
  const v = lack.concat(refer ? [TXS_REFER] : []).concat([TXS_PUB]).map(t => t + ':' + (vers[t] || '')).join('.') + '@' + today_(ss) + '|' + [w.scope, w.print ? 1 : 0, w.admin ? 1 : 0].join('') + '|' + strHash_(JSON.stringify(txsCfg_(cfg)));
  out.ver = out.ver || {};
  out.same = out.same || [];
  out.ver.txs = v;
  if (have && have.v && have.v.txs === v) { out.same.push('txs'); return; }
  out.txs = txsData_(ss, cfg, w, lack, refer);
}
// การตั้งค่าที่ส่งให้หน่วยงานภายนอก: ตัดรายชื่อแอดมิน บัญชี LPCH / อีเมลของบุคลากร รหัสชีตและโฟลเดอร์ของระบบอื่น และการตั้งค่า P4P / งานของแผนก
const TXS_CFG_DROP = ['admins', 'subAdmins', 'brachySync', 'tdfSync', 'tdfApp', 'roP4p', 'reg', 'appt', 'dq', 'jobs', 'vac', 'teams', 'crew', 'positions', 'guarantee', 'rate', 'carry', 'acts', 'order', 'machine', 'sendBook', 'sendBookRtt', 'tg', 'leave'];   // tg (API 115): กลุ่ม Telegram
function txsCfgOut_(c) {
  if (!c || typeof c !== 'object') return c;
  const out = {};
  Object.keys(c).forEach(k => { if (TXS_CFG_DROP.indexOf(k) < 0) out[k] = c[k]; });
  ['staff', 'doctors'].forEach(k => { if (Array.isArray(out[k])) out[k] = out[k].map(x => { if (!x || typeof x !== 'object') return x; const y = Object.assign({}, x); delete y.user; delete y.email; delete y.phone; return y; }); });
  return out;
}
function txsPick_(o, keys) { const r = {}; keys.forEach(k => { if (o[k] != null && o[k] !== '') r[k] = o[k]; }); return r; }
// สถานะ fraction: ไม่ส่งหมายเหตุและผู้บันทึก (เอกสารไม่มีช่องหมายเหตุ)
function txsFxlog_(v) {
  let a = [];
  try { a = JSON.parse(String(v || '[]')); } catch (e) { a = []; }
  return Array.isArray(a) ? JSON.stringify(a.filter(x => x && typeof x === 'object').map(x => { const y = Object.assign({}, x); delete y.note; delete y.by; delete y.at; return y; })) : '';
}
function txsData_(ss, cfg, w, lack, sendRefer) {
  const t = txsCfg_(cfg), td = today_(ss), day = n => Utilities.formatDate(new Date(Date.parse(td + 'T12:00:00Z') + n * 864e5), 'UTC', 'yyyy-MM-dd');
  const cut = day(-t.days), old = day(-t.days - 120), isD = x => /^\d{4}-\d{2}-\d{2}$/.test(String(x || ''));
  const ref = sendRefer || w.scope === 'refer' ? txsReferMap_(ss) : {};
  const ok = hn => !!hnKey_(hn) && (w.scope !== 'refer' || !!ref[hnKey_(hn)]);
  const want = k => lack.indexOf(k) >= 0, hns = {}, out = { refer: sendRefer ? Object.keys(ref).map(k => ref[k]) : [] };
  const pub = txsPubMap_(ss), only = !!w.outer, okPub = key => !only || txsIsPub_(pub, key);   // API 141
  let from = want('cases') || want('bq') ? td : old;
  if (want('cases')) {
    out.cases = readTable_(ss, 'cases', cfg).filter(c => ok(c.hn) && okPub('rt:' + c.id) && isD(c.sim) && String(c.sim) <= td && (c.rt === 'complete' || c.rt === 'cancel' ? !isD(c.rtDate) || String(c.rtDate) >= cut : String(c.sim) >= old))   // API 122: รวม Cancel RT
      .map(c => {
        const r = txsPick_(c, TXS_CASE_KEYS);
        if (c.rt === 'cancel' && c.rtNote) r.rtNote = String(c.rtNote).slice(0, 300);   // สาเหตุที่หยุดฉาย (แสดงในเอกสาร)
        r.name = txsShort_(c.name);
        if (r.fxlog) r.fxlog = txsFxlog_(r.fxlog);
        if (/DIBH/i.test([c.tech, c.note, c.ptags].join(' '))) r.brth = 'DIBH';
        hns[hnKey_(c.hn)] = 1;
        if (String(c.sim) < from) from = String(c.sim);
        return r;
      });
  }
  if (want('bq')) {
    out.bq = readTable_(ss, 'bq').filter(b => ok(b.hn) && okPub(txsBqKey_(b)) && isD(b.date) && String(b.date) >= old)
      .map(b => { const r = txsPick_(b, TXS_BQ_KEYS); r.name = txsShort_(b.name); hns[hnKey_(b.hn)] = 1; if (String(b.date) < from) from = String(b.date); return r; });
  }
  if (want('duty')) out.duty = readTable_(ss, 'duty').filter(x => isD(x.date) && String(x.date) >= from && String(x.date) <= td).map(x => ({ id: x.id, date: x.date, room: x.room, rtt: x.rtt }));
  if (want('reg')) out.reg = readTable_(ss, 'reg').filter(x => hns[hnKey_(x.hn)]).map(x => txsPick_(x, ['hn', 'sex', 'birth', 'icd', 'dx']));
  // API 141: สถานะการเผยแพร่ · หน่วยงานภายนอก = เฉพาะเอกสารที่เผยแพร่ของผู้ป่วยที่ได้รับ (ไม่มีชื่อผู้ตรวจ / หมายเหตุ)
  out.pub = {};
  Object.keys(pub).forEach(k => { const p = pub[k]; if (only) { if (p.st === 'pub' && hns[hnKey_(p.hn)]) out.pub[k] = { st: 'pub' }; } else out.pub[k] = { st: p.st, by: p.by, at: p.at, note: p.note }; });
  return out;
}
// หน้าเว็บแจ้ง: เปิดหน้าเว็บ (เข้าสู่ระบบค้างไว้) · ดูเอกสาร · พิมพ์ (คืนชื่อเต็ม) · ปฏิเสธ
// info = { hn, doc: เลขที่เอกสาร, id: รหัสเคส / นัดใส่แร่, kind: rt / bq, detail }
function txsLog(act, info, token) {
  const ss = ss_(), cfg = readConfig_(ss) || {}, u = who_(token, ss, cfg), w = txsWho_(cfg, u);
  info = info && typeof info === 'object' ? info : {};
  if (['open', 'view', 'print', 'deny'].indexOf(act) < 0) throw new Error('การทำไม่ถูกต้อง');
  const hn = txsHn_(info.hn), doc = txsDoc_(info.doc), detail = String(info.detail || '').replace(/\s+/g, ' ').slice(0, 200);
  if (act === 'open') { if (w.unit) txsAppend_(ss, cfg, u, 'open', '', '', detail); return { ok: true }; }
  if (act === 'deny') { txsAppend_(ss, cfg, u, 'deny', doc, hn, detail); return { ok: true }; }
  const why = !w.ok ? 'หน่วยงาน / ตำแหน่งนี้ไม่มีสิทธิ์ดู Treatment Summary' : !hn ? 'ไม่มี HN'
    : act === 'print' && !w.print ? 'หน่วยงานนี้ดูได้อย่างเดียว พิมพ์ไม่ได้'
    : w.scope === 'refer' && !txsReferMap_(ss)[hn] ? 'ผู้ป่วยไม่อยู่ในรายชื่อผู้ป่วยที่ส่งต่อ' : '';
  if (why) { txsAppend_(ss, cfg, u, 'deny', doc, hn, TXS_ACTS[act] + ': ' + why); throw new Error('TXS_DENY|' + why); }
  if (w.outer) {   // API 141: เอกสารที่ยังไม่เผยแพร่ = หน่วยงานภายนอกเปิดไม่ได้
    const pid = String(info.id || '').slice(0, 80), pb = info.kind === 'bq' && pid ? openRow_(ss, 'bq', cfg, pid).cur : null, pkey = info.kind === 'bq' ? (pb ? txsBqKey_(pb) : '') : 'rt:' + pid;
    if (!txsIsPub_(txsPubMap_(ss), pkey)) { txsAppend_(ss, cfg, u, 'deny', doc, hn, TXS_ACTS[act] + ': เอกสารยังไม่ได้เผยแพร่'); throw new Error('TXS_DENY|เอกสารยังไม่ได้เผยแพร่'); }
  }
  if (act === 'view') { txsAppend_(ss, cfg, u, 'view', doc, hn, detail); return { ok: true }; }
  // พิมพ์: ชื่อเต็มจากรายการเดียว (เคส / นัดใส่แร่) ต้องเป็น HN เดียวกัน
  const id = String(info.id || '').slice(0, 80), table = info.kind === 'bq' ? 'bq' : 'cases';
  const cur = id ? openRow_(ss, table, cfg, id).cur : null;
  if (!cur || hnKey_(cur.hn) !== hn) { txsAppend_(ss, cfg, u, 'deny', doc, hn, 'พิมพ์: ไม่พบรายการ'); throw new Error('TXS_DENY|ไม่พบรายการของ HN นี้ (อาจถูกลบหรือแก้ HN) · โหลดหน้าใหม่แล้วลองอีกครั้ง'); }
  txsAppend_(ss, cfg, u, 'print', doc, hn, detail);
  return { ok: true, name: String(cur.name || '').replace(/\s+/g, ' ').trim() };
}
// แอดมิน: ประวัติการเข้าถึง (ล่าสุดก่อน) · q = { n: จำนวนแถว (สูงสุด 5000), skip: ข้ามแถวล่าสุดกี่แถว }
function txsLogRead(q, token) {
  const ss = ss_(), cfg = readConfig_(ss) || {}, u = who_(token, ss, cfg);
  if (!txsWho_(cfg, u).admin) throw new Error('ดูประวัติการเข้าถึงได้เฉพาะแอดมิน');
  const sh = sheet_(ss, TXS_LOG), last = sh ? sh.getLastRow() : 0;
  q = q && typeof q === 'object' ? q : {};
  const n = Math.min(5000, Math.max(1, Math.floor(+q.n) || 500)), end = last - Math.max(0, Math.floor(+q.skip) || 0);
  if (!sh || end < 2) return { rows: [], total: Math.max(0, last - 1), more: false };
  const start = Math.max(2, end - n + 1);
  const rows = sh.getRange(start, 1, end - start + 1, TXS_LOG_HEAD.length).getValues().reverse().map(r => r.map(v => (v instanceof Date ? v.toISOString() : String(v == null ? '' : v))));
  return { rows: rows, total: last - 1, more: start > 2 };
}
/* ---------- API 141 (25 พ.ย.): Treatment Summary · หัวหน้างานตรวจสอบและเผยแพร่เอกสาร ----------
 * ชีต TxsPub หนึ่งแถวต่อเอกสาร: key = rt:<รหัสเคส> | bq:<HN>|<คอร์สใส่แร่> · สถานะ pub = ตรวจสอบและเผยแพร่ · no = ไม่เผยแพร่ · ไม่มีแถว = รอตรวจสอบ
 * หน่วยงานภายนอกได้เฉพาะเอกสาร pub (กรองใน txsData_ · txsLog · txsPdf) · เผยแพร่แล้วแสดงข้อมูลล่าสุดเสมอ (ไม่ต้องกดใหม่เมื่อฉายเพิ่ม)
 * ผู้กดได้: หัวหน้างาน / รักษาการแทน (config.leave.heads · hAct) ของทีมใน txs.pubTeams (ว่าง = ทุกทีมที่ตั้งหัวหน้างานไว้) · แอดมินกดแทนไม่ได้ */
const TXS_PUB = 'TxsPub', TXS_PUB_HEAD = ['เอกสาร', 'HN', 'ชนิด', 'สถานะ', 'โดย', 'บัญชี', 'เวลา', 'หมายเหตุ'];
const TXS_PUB_RE = /^(rt:[\w.-]{1,80}|bq:[0-9A-Z]{1,20}\|[\w.-]{1,80})$/;
const txsBqKey_ = b => 'bq:' + hnKey_(b.hn) + '|' + String(b.course || b.id);
const txsIsPub_ = (pub, key) => !!key && !!pub[key] && pub[key].st === 'pub';
function txsPubSheet_(ss, make) {
  let sh = sheet_(ss, TXS_PUB);
  if (!sh && make) {
    sh = ss.insertSheet(TXS_PUB);
    sh.getRange(1, 1, Math.max(2, sh.getMaxRows()), TXS_PUB_HEAD.length).setNumberFormat('@');
    sh.getRange(1, 1, 1, TXS_PUB_HEAD.length).setValues([TXS_PUB_HEAD]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return sh;
}
function txsPubMap_(ss) {
  if (REQ_.txsPub) return REQ_.txsPub;
  const sh = txsPubSheet_(ss, false), m = {}, last = sh ? sh.getLastRow() : 0;
  if (last > 1) sh.getRange(2, 1, last - 1, TXS_PUB_HEAD.length).getValues().forEach(r => { const k = String(r[0] || ''); if (k) m[k] = { key: k, hn: String(r[1] || ''), kind: String(r[2] || ''), st: String(r[3] || ''), by: String(r[4] || ''), at: r[6] instanceof Date ? r[6].toISOString() : String(r[6] || ''), note: String(r[7] || '') }; });
  return (REQ_.txsPub = m);
}
// ทีมที่มีหัวหน้างาน / รักษาการแทน (ตั้งค่า → ใบลา) ∩ ทีมที่เลือกให้เผยแพร่ได้
function txsPubTeams_(cfg) {
  const lv = cfg.leave && typeof cfg.leave === 'object' ? cfg.leave : {}, all = {};
  ['heads', 'hAct'].forEach(k => { const m = lv[k] && typeof lv[k] === 'object' ? lv[k] : {}; Object.keys(m).forEach(t => { if (String(m[t] || '').trim()) all[t] = 1; }); });
  const pick = txsCfg_(cfg).pubTeams;
  return Object.keys(all).filter(t => !pick.length || pick.indexOf(t) >= 0);
}
const txsHeadOk_ = (cfg, u) => !!u && txsPubTeams_(cfg).some(t => leaveHeadOk_(cfg, u, t));
function txsPub(key, st, note, token) {
  const ss = ss_(), cfg = readConfig_(ss) || {}, u = who_(token, ss, cfg), w = txsWho_(cfg, u);
  key = String(key == null ? '' : key).trim();
  st = String(st == null ? '' : st);
  note = String(note == null ? '' : note).replace(/\s+/g, ' ').trim().slice(0, 300);
  if (!TXS_PUB_RE.test(key)) throw new Error('เอกสารไม่ถูกต้อง');
  if (st !== 'pub' && st !== 'no') throw new Error('สถานะไม่ถูกต้อง');
  if (!w.ok || w.outer) throw new Error('ไม่มีสิทธิ์ใน Treatment Summary');
  if (!txsHeadOk_(cfg, u)) throw new Error('ตรวจสอบและเผยแพร่ได้เฉพาะหัวหน้างาน หรือผู้รักษาการแทนหัวหน้างาน (ตั้งค่า → ใบลา)');
  const kind = key.slice(0, 2);
  let hn = '';
  if (kind === 'rt') { const c = openRow_(ss, 'cases', cfg, key.slice(3)).cur; if (!c) throw new Error('ไม่พบเคสนี้ (อาจถูกลบไปแล้ว)'); hn = hnKey_(c.hn); }
  else hn = key.slice(3).split('|')[0];
  const by = String(u.name || u.username || u.me || ''), at = new Date().toISOString();
  withLock_(() => {
    const sh = txsPubSheet_(ss, true), last = sh.getLastRow(), vals = [key, hn, kind, st, by, String(u.username || u.me || ''), at, note];
    let row = 0;
    if (last > 1) sh.getRange(2, 1, last - 1, 1).getValues().some((r, i) => { if (String(r[0]) === key) { row = i + 2; return true; } return false; });
    const old = row ? String(sh.getRange(row, 4).getValue() || '') : '';
    sh.getRange(row || last + 1, 1, 1, vals.length).setNumberFormat('@').setValues([vals]);
    audit_('txspub', key, hn, row ? 'edit' : 'add', { 'สถานะ': row ? [old, st] : st, 'หมายเหตุ': note });
    markDirty_(TXS_PUB);
  });
  REQ_.txsPub = null;
  txsAppend_(ss, cfg, u, st === 'pub' ? 'pub' : 'unpub', '', hn, key + (note ? ' · ' + note : ''));
  return { key: key, hn: hn, kind: kind, st: st, by: by, at: at, note: note };
}
// แอดมิน: เพิ่ม (on) / ลบ ผู้ป่วยที่ส่งต่อ (ขอบเขตของหน่วยงานแบบ "ผู้ป่วยที่ส่งต่อ") · คืนรายชื่อทั้งหมด
function txsRefer(hn, on, note, token) {
  const ss = ss_(), cfg = readConfig_(ss) || {}, u = who_(token, ss, cfg);
  if (!txsWho_(cfg, u).admin) throw new Error('จัดการรายชื่อผู้ป่วยที่ส่งต่อได้เฉพาะแอดมิน');
  const k = txsHn_(hn);
  if (!/^[0-9A-Z]{3,15}$/.test(k)) throw new Error('HN ไม่ถูกต้อง');
  note = String(note || '').replace(/\s+/g, ' ').trim().slice(0, 200);
  withLock_(() => {
    const sh = txsReferSheet_(ss, true), last = sh.getLastRow(), rows = [];
    (last > 1 ? sh.getRange(2, 1, last - 1, 1).getValues() : []).forEach((r, i) => { if (hnKey_(r[0]) === k) rows.push(i + 2); });
    if (on) {
      const vals = [note, String(u.name || u.username || u.me || ''), new Date().toISOString()];
      if (rows.length) sh.getRange(rows[0], 2, 1, 3).setNumberFormat('@').setValues([vals]);
      else sh.getRange(last + 1, 1, 1, TXS_REFER_HEAD.length).setNumberFormat('@').setValues([[k].concat(vals)]);
    } else if (rows.length) deleteRowsAt_(sh, rows);
    markDirty_(TXS_REFER);
  });
  REQ_.txsRef = null;
  txsAppend_(ss, cfg, u, on ? 'refer+' : 'refer-', '', k, note);
  const m = txsReferMap_(ss);
  return { list: Object.keys(m).map(x => m[x]) };
}
// แอดมิน: ตารางหน่วยงาน · จำนวนวันที่แสดง Complete course · โฟลเดอร์ PDF ที่จัดเก็บ
function txsSetup(t, token) {
  const ss = ss_(), cfg = readConfig_(ss) || {}, u = who_(token, ss, cfg);
  if (!txsWho_(cfg, u).admin) throw new Error('ตั้งค่าหน่วยงานได้เฉพาะแอดมิน');
  const nw = txsCfg_({ txs: t });
  withLock_(() => {
    const c = readConfig_(ss_()) || {};
    c.txs = nw;
    writeConfig_(ss_(), c);
    audit_('config', '', '', 'edit', { 'หัวข้อที่แก้': 'txs' });
  });
  txsAppend_(ss, cfg, u, 'cfg', '', '', nw.units.map(x => x.role + ' ' + (x.print ? 'ดูและพิมพ์' : 'ดูอย่างเดียว') + (x.scope === 'refer' ? ' ผู้ป่วยที่ส่งต่อ' : '')).join(', ') + ' · ' + nw.days + ' วัน' + ' · เริ่มแสดง ' + (nw.from || 'ทั้งหมด') + (nw.folder ? ' · มีโฟลเดอร์ PDF' : ''));
  return nw;
}
// PDF ที่สร้างไว้แล้วในโฟลเดอร์ (config.txs.folder) ชื่อ RT_summary_<HN>[_vN].pdf / Brachy_summary_<HN>[_vN].pdf · รุ่นสูงสุด (เท่ากัน = แก้ล่าสุด)
// เฉพาะหน่วยงานที่พิมพ์ได้ · opt.meta = ถามว่ามีไหม (ไม่บันทึก) · ไม่ใช่ meta = ส่งไฟล์ (base64) และบันทึกการเปิด
function txsPdf(hn, kind, opt, token) {
  const ss = ss_(), cfg = readConfig_(ss) || {}, u = who_(token, ss, cfg), w = txsWho_(cfg, u), t = txsCfg_(cfg);
  opt = opt && typeof opt === 'object' ? opt : {};
  const k = txsHn_(hn), pre = kind === 'bq' ? 'Brachy' : 'RT', meta = !!opt.meta, doc = txsDoc_(opt.doc);
  const why = !w.ok ? 'หน่วยงาน / ตำแหน่งนี้ไม่มีสิทธิ์ดู Treatment Summary' : !w.print ? 'PDF ที่จัดเก็บไว้เปิดได้เฉพาะหน่วยงานที่พิมพ์ได้' : !k ? 'ไม่มี HN'
    : w.scope === 'refer' && !txsReferMap_(ss)[k] ? 'ผู้ป่วยไม่อยู่ในรายชื่อผู้ป่วยที่ส่งต่อ' : '';
  if (why) { if (!meta) txsAppend_(ss, cfg, u, 'deny', doc, k, 'เปิด PDF: ' + why); throw new Error('TXS_DENY|' + why); }
  if (w.outer) {   // API 141
    const pm = txsPubMap_(ss), kd = kind === 'bq' ? 'bq' : 'rt';
    if (!Object.keys(pm).some(x => pm[x].st === 'pub' && pm[x].kind === kd && hnKey_(pm[x].hn) === k)) { if (!meta) txsAppend_(ss, cfg, u, 'deny', doc, k, 'เปิด PDF: เอกสารยังไม่ได้เผยแพร่'); throw new Error('TXS_DENY|เอกสารยังไม่ได้เผยแพร่'); }
  }
  if (!t.folder) return null;
  const re = new RegExp('^' + pre + '_summary_' + k + '(?:_v(\\d+))?\\.pdf$', 'i');
  let best = null;
  const it = DriveApp.getFolderById(t.folder).searchFiles('title contains "' + pre + '_summary_' + k + '" and trashed = false');
  while (it.hasNext()) {
    const f = it.next(), m = re.exec(f.getName());
    if (!m) continue;
    const v = +(m[1] || 0), up = f.getLastUpdated().getTime();
    if (!best || v > best.v || (v === best.v && up > best.up)) best = { f: f, v: v, up: up };
  }
  if (!best) return null;
  const info = { name: best.f.getName(), v: best.v, updated: new Date(best.up).toISOString(), size: best.f.getSize() };
  if (meta) return info;
  txsAppend_(ss, cfg, u, 'pdf', doc, k, info.name);
  return Object.assign(info, { b64: Utilities.base64Encode(best.f.getBlob().getBytes()) });
}

function lpchLogout(token) {
  if (!token) return true;
  lpchDrop_(token);
  try { lpchCall_({ action: 'logout', token: String(token) }); } catch (e) { /* ปล่อยให้หมดอายุเอง */ }
  return true;
}
function lpchDrop_(token) {
  CacheService.getScriptCache().remove('lpch_' + token);
  CacheService.getScriptCache().remove('lpchOk_' + token);
  if (REQ_.cache) delete REQ_.cache['lpch_' + token];
}

/**
 * รันจากหน้าแก้ไขสคริปต์ (เลือก checkSetup แล้วกดเรียกใช้): ตรวจทุกอย่างที่หน้าเว็บต้องใช้ และขออนุญาตสิทธิ์ที่ยังขาด
 * ดูผลที่ "บันทึกการทำงาน" แล้ว Deploy → จัดการการทำให้ใช้งานได้ → แก้ไข → เวอร์ชันใหม่ ให้ URL เดิมใช้โค้ดนี้
 */
// ฟังก์ชันของไฟล์นี้ที่ถูกไฟล์ .gs อื่นในโปรเจกต์ประกาศทับ (เช่นโค้ดรุ่นเก่าที่ยังค้างอยู่) ไฟล์ที่โหลดทีหลังชนะ
function oldCode_() {
  return [['doGet', doGet, 'page_('], ['getData', getData, 'API_LEVEL'], ['saveRecord', saveRecord, 'saveRecord_('],
    ['addCases', addCases, 'requireEdit_'], ['openApp', openApp, 'page_(']]
    .filter(x => typeof x[1] !== 'function' || String(x[1]).indexOf(x[2]) < 0).map(x => x[0]);
}

function checkSetup(e) {
  ownerRun_(e);   // API 140: ข้อมูลการติดตั้ง (ชื่อ / ลิงก์ชีต · จำนวนเคส) เฉพาะเจ้าของ
  const out = ['Code.gs รุ่น ' + CODE_VERSION + ' (API ' + API_LEVEL + ')'];
  const dup = oldCode_();
  out.push(dup.length
    ? '✗ มีไฟล์ .gs อื่นในโปรเจกต์ที่มี ' + dup.join(', ') + ' ของโค้ดเก่า ทับโค้ดใหม่อยู่: ลบไฟล์ .gs อื่นให้เหลือ Code.gs ไฟล์เดียว'
    : '✓ ไม่มีโค้ดเก่าค้างในไฟล์อื่น');
  out.push(replayUrl_() ? '✓ RT Hub Replay: เปิดบันทึกหน้าจอ' : '• RT Hub Replay: ปิดอยู่ (ไม่ได้ตั้ง REPLAY_URL)');
  const url = pageUrl_();
  if (!url) out.push('• หน้าเว็บ: ใช้ไฟล์ index ในโปรเจกต์ (PAGE_URL = -)');
  else {
    const p = page_(true);
    const v = (/const PAGE_VERSION = '([^']+)'/.exec(p.html) || [])[1] || 'ไม่ทราบ';
    out.push(p.source === 'github' ? '✓ หน้าเว็บ: โหลดจาก GitHub ได้ รุ่น ' + v
      : '✗ หน้าเว็บ: โหลดจาก GitHub ไม่ได้ (' + p.why + ') ' + (p.source === 'file' ? 'ใช้ไฟล์ index ในโปรเจกต์ รุ่น ' + v : 'และไม่มีไฟล์ index'));
  }
  out.push(setupLpch());
  try {
    const ss = ss_();
    const from = { bound: 'ชีตที่ผูกสคริปต์', property: 'Script property SHEET_ID' }[sheetSource_()] || 'ไม่ทราบ';
    out.push('✓ ชีตเก็บข้อมูล: ' + ss.getName() + ' (' + from + ') · เคส ' + readTable_(ss, 'cases').length + ' รายการ');
    out.push('  ' + ss.getUrl());
  } catch (e) { out.push('✗ ชีตเก็บข้อมูล: ' + e.message); }
  out.push('ขั้นต่อไป: Deploy → จัดการการทำให้ใช้งานได้ → แก้ไข (ดินสอ) → เวอร์ชัน: เวอร์ชันใหม่ → ทำให้ใช้งานได้');
  out.push('(อย่ากด "การทำให้ใช้งานได้รายการใหม่" เพราะจะได้ URL ใหม่ ลิงก์เดิมและปุ่มใน LPCH ยังเปิดรุ่นเก่า)');
  out.push('ตรวจลิงก์: เปิด …/exec?ping=1 ต้องเห็น "codeVersion": "' + CODE_VERSION + '" ถ้าเห็นหน้าระบบแทน แปลว่าลิงก์นั้นยังเป็นรุ่นเก่า');
  out.push('ถ้าลิงก์ที่ใช้อยู่ไม่อยู่ในรายการ "จัดการการทำให้ใช้งานได้" ของโปรเจกต์นี้ แปลว่าลิงก์นั้นมาจากโปรเจกต์ Apps Script อื่น');
  out.forEach(l => Logger.log(l));
  return out.join('\n');
}

// รันจากหน้าแก้ไขสคริปต์: ตั้ง LPCH_URL แล้ว เชื่อมต่อได้ และ LPCH รองรับการใช้บัญชีร่วมกันหรือยัง
function setupLpch(e) {
  ownerRun_(e);   // API 140
  const url = lpchUrl_();
  let msg;
  if (!url) msg = '✗ ปิดการเชื่อม LPCH อยู่ (LPCH_URL = -) ใช้บัญชี Google อย่างเดียว';
  else if (!/^https:\/\/script\.google\.com\/(a\/[^\/]+\/)?macros\/s\/[\w-]+\/(exec|dev)$/.test(url)) msg = '✗ LPCH_URL ต้องเป็น https://script.google.com/macros/s/…/exec (ตอนนี้: ' + url + ')';
  else {
    try { lpchCall_({ action: 'ssoRedeem', ticket: 'check' }); msg = '✓ เชื่อมต่อ LPCH RO Workspace ได้'; } catch (e) {
      msg = /หมดอายุ|ถูกใช้ไปแล้ว/.test(e.message) ? '✓ เชื่อมต่อ LPCH RO Workspace ได้ และรองรับการใช้บัญชีร่วมกันแล้ว'
        : /ไม่รู้จักคำสั่ง/.test(e.message) ? '✗ LPCH RO Workspace ยังเป็น Code.gs เวอร์ชันเก่า: วาง Code.gs ใหม่แล้ว Deploy → New version'
        : '✗ ' + e.message;
    }
  }
  Logger.log('LPCH_URL = ' + (url || '(ปิด)'));
  Logger.log(msg);
  Logger.log('Deploy: Execute as "Me" · Who has access "Anyone" · บันทึกได้เฉพาะ ' + LPCH_EDIT_ROLES.join(', ') + ' คนอื่นดูได้อย่างเดียว');
  return 'LPCH: ' + msg;
}

/* ---------- แอดมิน ---------- */

function adminList_(cfg) {
  return ((cfg && cfg.admins) || []).map(x => String(x).toLowerCase().trim()).filter(Boolean);
}

// เจ้าของไฟล์เป็นแอดมินเสมอ และเพิ่มอีเมลแอดมินได้ใน Config (admins)
// ถ้ายังไม่มีรายชื่อแอดมินและหาเจ้าของไฟล์ไม่ได้ (เช่นไฟล์ใน Shared drive) ทุกคนแก้ได้จนกว่าจะตั้งแอดมิน
function adminInfo_(ss, cfg) {
  let me = '', owner = '';
  try { me = String(Session.getActiveUser().getEmail() || '').toLowerCase(); } catch (e) { /* ไม่ทราบอีเมล */ }
  // เจ้าของไฟล์: ถาม Drive ช้า (ทุกคำขอ ทุกการบันทึก) = จำไว้ 6 ชั่วโมง
  try {
    const key = 'ssOwner_' + ss.getId(), hit = reqCacheGet_(key);
    if (hit !== null && hit !== undefined) owner = hit === '-' ? '' : hit;
    else { const o = ss.getOwner(); owner = o ? String(o.getEmail() || '').toLowerCase() : ''; reqCachePut_(key, owner || '-', 21600); }
  } catch (e) { /* ไม่ทราบเจ้าของ */ }
  const admins = adminList_(cfg);
  const isAdmin = (!!me && (me === owner || admins.indexOf(me) >= 0)) || (!admins.length && !owner);
  return { me: me, owner: owner, isAdmin: isAdmin };
}

function requireAdmin_(ss) {
  const info = adminInfo_(ss, readConfig_(ss));
  if (!info.isAdmin) throw new Error('แก้การตั้งค่าได้เฉพาะแอดมิน' + (info.me ? ' (' + info.me + ' ไม่ใช่แอดมิน)' : ''));
}

/* ---------- ตัวช่วย ---------- */

// ส่ง cfg มาด้วยเมื่อต้องการคอลัมน์ของหัวข้อเพิ่มเติม (แท็บ Cases)
function tableDef_(table, cfg) {
  const def = TABLES[table];
  if (!def) throw new Error('ไม่รู้จักตาราง ' + table);
  if (table !== 'cases' || !cfg) return def;
  return { sheet: def.sheet, fields: def.fields.concat(extraFields_(cfg)) };
}

// หัวข้อเพิ่มเติมในฟอร์มแจกเคส (config.fields) → [คีย์ x_<id>, ชื่อคอลัมน์] ชื่อคอลัมน์คือชื่อหัวข้อตอนสร้าง
// ข้ามชื่อที่ซ้ำกับคอลัมน์ของระบบหรือซ้ำกันเอง กันอ่านเขียนผิดคอลัมน์
function extraFields_(cfg) {
  const taken = {};
  TABLES.cases.fields.forEach(f => { taken[f[1].toLowerCase()] = true; });
  return (Array.isArray(cfg && cfg.fields) ? cfg.fields : [])
    .filter(f => f && /^[\w-]{1,40}$/.test(String(f.id || '')))
    .map(f => ['x_' + f.id, String(f.col || f.label || '').trim()])
    .filter(f => {
      const k = f[1].toLowerCase();
      if (!k || taken[k]) return false;
      taken[k] = true;
      return true;
    });
}

function tableSheet_(ss, table, cfg) {
  const def = tableDef_(table, cfg);
  markDirty_(table);   // เปิดชีตเพื่อบันทึก: หน้าเว็บโหลดตารางนี้ใหม่
  let sh = sheet_(ss, def.sheet);
  if (!sh) {
    sh = ss.insertSheet(def.sheet);
    sh.setFrozenRows(1);
  }
  let header = headerOf_(sh), changed = false;
  if (table === 'cases' && header.some(h => RENAMED_COLS[h] && header.indexOf(RENAMED_COLS[h]) < 0)) {
    header = header.map(h => (RENAMED_COLS[h] && header.indexOf(RENAMED_COLS[h]) < 0 ? RENAMED_COLS[h] : h));
    sh.getRange(1, 1, 1, header.length).setValues([header]);
    changed = true;
  }
  const missing = def.fields.map(f => f[1]).filter(h => header.indexOf(h) < 0);
  if (missing.length) { sh.getRange(1, header.length + 1, 1, missing.length).setValues([missing]).setFontWeight('bold'); changed = true; }
  if (changed && LOCKED_) reqMap_('head').set(sh, header.concat(missing));   // หัวคอลัมน์ที่เพิ่งเขียน (ไม่ต้องอ่านซ้ำ)
  return sh;
}

function headerOf_(sh) {
  const m = LOCKED_ ? reqMap_('head') : null;
  if (m && m.has(sh)) return m.get(sh).slice();
  const n = sh.getLastColumn();
  const h = n ? sh.getRange(1, 1, 1, n).getValues()[0].map(v => String(v).trim()) : [];
  if (m) m.set(sh, h);
  return h.slice();
}

function readTable_(ss, table, cfg) {
  const def = tableDef_(table, cfg);
  const sh = sheet_(ss, def.sheet);
  if (!sh || sh.getLastRow() < 2) return [];
  const tz = tz_(ss);
  const values = sh.getRange(1, 1, sh.getLastRow(), sh.getLastColumn()).getValues();
  const cv = rowConv_(def, values.shift().map(v => String(v).trim()), tz);
  if (cv.cols[0] < 0) return [];
  return values.filter(r => String(r[cv.cols[0]]).trim() !== '').map(cv.conv);
}
// แถวเดียวของตาราง (แถวที่เพิ่งเขียน) แบบเดียวกับ readTable_ แต่อ่านแค่แถวนั้น
function rowAt_(ss, table, cfg, sh, header, row) {
  const cv = rowConv_(tableDef_(table, cfg), header, tz_(ss));
  return cv.conv(sh.getRange(row, 1, 1, Math.max(1, header.length)).getValues()[0]);
}
// แถวในชีต → { คีย์: ข้อความ } ตามคอลัมน์ของตาราง (หัวคอลัมน์ชื่อเก่าใน RENAMED_COLS ก็อ่านได้)
function rowConv_(def, header, tz) {
  const oldName = {};
  Object.keys(RENAMED_COLS).forEach(k => { oldName[RENAMED_COLS[k]] = k; });
  const cols = def.fields.map(f => (header.indexOf(f[1]) >= 0 || !oldName[f[1]] ? header.indexOf(f[1]) : header.indexOf(oldName[f[1]])));
  return { cols: cols, conv: r => { const o = {}; def.fields.forEach((f, i) => { o[f[0]] = cols[i] < 0 ? '' : cellText_(r[cols[i]], tz); }); return o; } };
}

function findRow_(sh, col, id) {
  const last = sh.getLastRow();
  if (col < 1 || last < 2 || !id) return 0;
  const ids = sh.getRange(2, col, last - 1, 1).getValues();
  for (let i = 0; i < ids.length; i++) if (String(ids[i][0]) === String(id)) return i + 2;
  return 0;
}

// เขียนเฉพาะคอลัมน์ของระบบ เป็นข้อความล้วน ไม่ทับคอลัมน์ที่ผู้ใช้เพิ่มเอง
// old = ค่าของแถวนั้นที่ผู้เรียกอ่านไว้แล้ว (อาร์เรย์) · null = แถวใหม่ · ไม่ส่ง = อ่านเอง (แบบเดิม)
// คืนค่าของแถวหลังเขียน (อาร์เรย์ตามหัวคอลัมน์) ใช้แทนการอ่านแถวกลับมา
function writeFields_(sh, row, header, fields, rec, old) {
  const cells = fields
    .map(f => ({ col: header.indexOf(f[1]) + 1, value: f[1] === REV_HEAD ? new Date().toISOString() : safeText_(rec[f[0]]) }))   // API 89: เวลาแก้ = ตอนเขียนเสมอ (แถวใหม่เดิมได้ค่าว่าง → หน้าเว็บ / สำเนาในแคชต้องอ่านทั้งตาราง)
    .filter(c => c.col > 0);
  const was = auditWrite_(sh, row, header, cells, old);
  const rv = header.indexOf(REV_HEAD);   // Cases / Logs: เวลาแก้ล่าสุดของแถว (ส่งเฉพาะแถวที่เปลี่ยน)
  if (rv >= 0 && !cells.some(c => c.col === rv + 1)) cells.push({ col: rv + 1, value: new Date().toISOString() });
  cells.sort((a, b) => a.col - b.col);
  let run = [];
  const flush = () => {
    if (!run.length) return;
    sh.getRange(row, run[0].col, 1, run.length).setNumberFormat('@').setValues([run.map(c => c.value)]);
    run = [];
  };
  cells.forEach(c => {
    if (run.length && c.col !== run[run.length - 1].col + 1) flush();
    run.push(c);
  });
  flush();
  const merged = (was || []).slice();
  while (merged.length < header.length) merged.push('');
  cells.forEach(c => { merged[c.col - 1] = c.value; });
  return merged;
}
// แถวตาม id ของตาราง อ่านครั้งเดียว: { sh, header, row (0 = ไม่มี), vals (ค่าดิบของแถว), cv, cur (แบบ readTable_) } · ใช้ระหว่างถือล็อก
function openRow_(ss, table, cfg, id) {
  const pre = table === 'cases' && REQ_.rows && id ? REQ_.rows.at[String(id)] : null;   // casesDo อ่านไว้แล้ว
  if (pre && pre.vals) { const R = REQ_.rows; return { sh: R.sh, header: R.header, row: pre.row, vals: pre.vals, cv: R.cv, cur: R.cv.conv(pre.vals), pre: pre }; }
  const sh = tableSheet_(ss, table, cfg), header = headerOf_(sh);
  const row = id ? findRow_(sh, header.indexOf('id') + 1, id) : 0;
  const vals = row ? sh.getRange(row, 1, 1, Math.max(1, header.length)).getValues()[0] : null;
  const cv = rowConv_(tableDef_(table, cfg), header, tz_(ss));
  return { sh: sh, header: header, row: row, vals: vals, cv: cv, cur: vals ? cv.conv(vals) : null };
}
// แถวของหลาย id: อ่านคอลัมน์ id ครั้งเดียว แล้วอ่านเฉพาะแถวที่ต้องการ (อยู่ใกล้กัน = ช่วงเดียว) · pick(id) = ต้องการแถวนี้
// คืน { sh, header, cv, last, at: { id: { row, vals } } } · ใช้ระหว่างถือล็อก
function openRows_(ss, table, cfg, pick) {
  const sh = tableSheet_(ss, table, cfg), header = headerOf_(sh), idCol = header.indexOf('id') + 1, last = sh.getLastRow();
  const ids = last > 1 && idCol > 0 ? sh.getRange(2, idCol, last - 1, 1).getValues() : [];
  const at = {}, rows = [];
  ids.forEach((r, i) => { const v = String(r[0]); if (v !== '' && !at[v] && pick(v)) { at[v] = { row: i + 2 }; rows.push(i + 2); } });
  if (rows.length) {
    const w = Math.max(1, header.length), lo = Math.min.apply(null, rows), hi = Math.max.apply(null, rows);
    if (hi - lo + 1 <= Math.max(60, rows.length * 4)) { const block = sh.getRange(lo, 1, hi - lo + 1, w).getValues(); Object.keys(at).forEach(k => { at[k].vals = block[at[k].row - lo]; }); }
    else Object.keys(at).forEach(k => { at[k].vals = sh.getRange(at[k].row, 1, 1, w).getValues()[0]; });
  }
  return { sh: sh, header: header, last: last, at: at, cv: rowConv_(tableDef_(table, cfg), header, tz_(ss)) };
}
// เขียนช่องใน set ของแถวที่เปิดไว้ (แถวใหม่ = ต่อท้าย) แล้วคืนรายการหลังเขียน (ไม่อ่านชีตซ้ำ)
function saveRow_(x, fields, set) {
  const at = x.row || x.sh.getLastRow() + 1;
  return x.cv.conv(writeFields_(x.sh, at, x.header, fields.filter(f => f[0] in set), set, x.row ? x.vals : null));
}

// known = id ทั้งหมดของตารางที่ผู้เรียกอ่านไว้แล้วภายใต้ล็อก (ไม่ต้องอ่านคอลัมน์ id ซ้ำ)
function appendNew_(ss, table, records, known) {
  const def = tableDef_(table);
  const sh = tableSheet_(ss, table);
  const header = headerOf_(sh);
  const idCol = header.indexOf('id') + 1;
  const have = {}, last = sh.getLastRow();
  if (known) known.forEach(id => { have[String(id)] = true; });
  else if (last > 1) sh.getRange(2, idCol, last - 1, 1).getValues().forEach(r => { have[String(r[0])] = true; });
  const fresh = records.filter(r => !have[r.id]);
  if (!fresh.length) return 0;
  fresh.forEach(rec => auditAdd_(table, rec, def.fields));
  const stamp = new Date().toISOString();
  const rows = fresh.map(rec => header.map(h => {
    const f = def.fields.find(x => x[1] === h);
    return h === REV_HEAD ? stamp : !f ? '' : f[0] === 'rev' ? stamp : safeText_(rec[f[0]]);   // API 89: แถวใหม่มีเวลาแก้ (หน้าเว็บ / สำเนาในแคชได้เฉพาะแถวที่เพิ่ม ไม่ต้องอ่านทั้งตาราง)
  }));
  sh.getRange(last + 1, 1, rows.length, header.length).setNumberFormat('@').setValues(rows);
  return fresh.length;
}

// ชีต Config อ่านครั้งเดียวต่อคำขอ (ตรวจสิทธิ์แล้วบันทึก = เดิมอ่าน 2–3 ครั้ง) · คืนสำเนาใหม่ทุกครั้ง · writeConfig_ ล้าง
let CFG_MEMO_ = null;
function readConfig_(ss) {
  if (!CFG_MEMO_ || CFG_MEMO_.ss !== ss) {
    const sh = sheet_(ss, CONFIG_SHEET);
    let rows = [];
    if (sh && typeof sh.getDataRange === 'function') rows = sh.getDataRange().getValues().slice(1);   // ทั้งชีต Config ในรอบเดียว (ไม่ต้องนับแถวก่อน)
    else if (sh) { const last = sh.getLastRow(); rows = last < 2 ? [] : sh.getRange(2, 1, last - 1, 2).getValues(); }
    CFG_MEMO_ = { ss: ss, rows: rows };
  }
  if (!CFG_MEMO_.rows.length) return null;
  const out = {};
  CFG_MEMO_.rows.forEach(r => {
    if (!r[0]) return;
    try { out[r[0]] = JSON.parse(r[1]); } catch (e) { /* ข้ามค่าที่อ่านไม่ได้ */ }
  });
  return out;
}

function writeConfig_(ss, config) {
  CFG_MEMO_ = null;
  let old = null;
  try { old = readConfig_(ss); } catch (e) { old = null; }   // API 214 (RS1): ค่าเดิมในชีต (อ่านใหม่) สำหรับประวัติการตั้งค่า · ชีตยังว่าง = ไม่เก็บ
  CFG_MEMO_ = null;
  const sh = sheet_(ss, CONFIG_SHEET) || ss.insertSheet(CONFIG_SHEET);
  const rows = Object.keys(config).map(k => [k, JSON.stringify(config[k])]);
  sh.clearContents();
  sh.getRange(1, 1, 1, 2).setValues([['key', 'value (JSON)']]).setFontWeight('bold');
  if (rows.length) sh.getRange(2, 1, rows.length, 2).setNumberFormat('@').setValues(rows);
  if (old) cfgHistAdd_(ss, old, config);
}

/* ---------- API 214 (RS1): ประวัติการตั้งค่า · ชีต ConfigHistory ----------
 * ทุกครั้งที่เขียน Config (บันทึกการตั้งค่า · อนุมัติคำขอ · ดึง Vac-Lok · แก้ข้อมูลตัวเอง · คืนค่า ฯลฯ) = หนึ่งแถวต่อหัวข้อที่เปลี่ยน
 * เวลา · ครั้งที่แก้ (รหัสเดียวกันทุกหัวข้อของครั้งนั้น) · โดย · บัญชี · วิธี (ฟังก์ชันที่เรียก) · หัวข้อ · ค่าเดิม · ค่าใหม่ (JSON · ว่าง = ยังไม่มีหัวข้อนี้)
 * เก็บล่าสุด CFGH_MAX แถว · แอดมินดูได้ (cfgHist) · แอดมินหลักคืนค่าได้ (cfgRestore)
 */
const CFGH_SHEET = 'ConfigHistory', CFGH_HEAD = ['เวลา', 'ครั้งที่แก้', 'โดย', 'บัญชี', 'วิธี', 'หัวข้อ', 'ค่าเดิม (JSON)', 'ค่าใหม่ (JSON)'];
const CFGH_MAX = 1500, CFGH_CELL = 50000, CFGH_BIG = '#ยาวเกินเก็บ', CFGH_SHOW = 120, CFGH_PEEK = 400;
function cfgHistAdd_(ss, old, nw) {
  try {
    const keys = Object.keys(Object.assign({}, old, nw)).filter(k => k && k !== '__proto__' && JSON.stringify(old[k]) !== JSON.stringify(nw[k]));
    if (!keys.length) return;
    const u = AUDIT_U_ || {}, now = new Date().toISOString(), chg = Utilities.getUuid(), how = String(REQ_.cfgHow || auditFn_() || '');
    const j = v => { if (v === undefined) return ''; const t = JSON.stringify(v); return t.length > CFGH_CELL ? CFGH_BIG : t; };
    const rows = keys.map(k => [now, chg, String(u.name || u.username || u.me || ''), String(u.username || u.me || ''), how, k, j(old[k]), j(nw[k])]);
    const sh = sheet_(ss, CFGH_SHEET) || ss.insertSheet(CFGH_SHEET);
    if (sh.getLastRow() < 1) sh.getRange(1, 1, 1, CFGH_HEAD.length).setValues([CFGH_HEAD]).setFontWeight('bold');
    sh.getRange(sh.getLastRow() + 1, 1, rows.length, CFGH_HEAD.length).setNumberFormat('@').setValues(rows);
    const extra = sh.getLastRow() - 1 - CFGH_MAX;
    if (extra > 0) sh.deleteRows(2, extra);
  } catch (e) { /* ประวัติเขียนไม่ได้ ไม่ขวางการบันทึกการตั้งค่า */ }
}
function cfgHistRows_(ss) {
  const sh = sheet_(ss, CFGH_SHEET);
  if (!sh || sh.getLastRow() < 2) return [];
  const t = v => (Object.prototype.toString.call(v) === '[object Date]' ? (isNaN(v) ? '' : v.toISOString()) : String(v == null ? '' : v));
  return sh.getRange(2, 1, sh.getLastRow() - 1, CFGH_HEAD.length).getValues()
    .map(r => ({ at: t(r[0]), chg: t(r[1]), by: t(r[2]), byUser: t(r[3]), how: t(r[4]), key: t(r[5]), before: t(r[6]), after: t(r[7]) }))
    .filter(r => r.chg && r.key);
}
// ประวัติล่าสุด (ใหม่ก่อน) จัดกลุ่มตามครั้งที่แก้ · ค่าเดิม / ค่าใหม่ ส่งแค่ช่วงต้น (หน้าเว็บแสดงย่อ) · can = ผู้ใช้นี้คืนค่าได้ (แอดมินหลัก)
function cfgHist(token) {
  const ss = ss_(), cfg = readConfig_(ss) || {}, u = who_(token, ss, cfg);
  if (!u.isAdmin) throw new Error('ดูประวัติการตั้งค่าได้เฉพาะแอดมิน');
  const peek = v => (v === CFGH_BIG ? v : v.length > CFGH_PEEK ? v.slice(0, CFGH_PEEK) + '…' : v);
  const by = {}, order = [];
  cfgHistRows_(ss).forEach(r => {
    if (!by[r.chg]) { by[r.chg] = { chg: r.chg, at: r.at, by: r.by, byUser: r.byUser, how: r.how, keys: [] }; order.push(r.chg); }
    by[r.chg].keys.push({ key: r.key, before: peek(r.before), after: peek(r.after), big: r.before === CFGH_BIG });
  });
  return { can: mainAdmin_(u), list: order.slice(-CFGH_SHOW).reverse().map(c => by[c]) };
}
/**
 * แอดมินหลักคืนค่าการตั้งค่า (ใส่ PIN) · chg = ครั้งที่แก้ในประวัติ
 * mode 'one' = เฉพาะหัวข้อของครั้งนั้น กลับเป็นค่าก่อนแก้ · 'since' = ทุกหัวข้อที่แก้ตั้งแต่ครั้งนั้นถึงล่าสุด กลับเป็นค่าก่อนครั้งนั้น
 * การคืนค่าเป็นการแก้ครั้งใหม่ในประวัติ (คืนกลับได้อีก) · คืน { keys, config }
 */
function cfgRestore(chg, mode, pin, token) {
  const ss = ss_(), cfg0 = readConfig_(ss) || {}, u = who_(token, ss, cfg0);
  if (!mainAdmin_(u)) throw new Error('คืนค่าการตั้งค่าได้เฉพาะแอดมินหลัก');
  pinChange_(u, pin, true);
  chg = String(chg || '');
  return withLock_(() => {
    const rows = cfgHistRows_(ss), i = rows.findIndex(r => r.chg === chg);
    if (!chg || i < 0) throw new Error('ไม่พบรายการนี้ในประวัติการตั้งค่า (อาจเก่าเกินที่เก็บไว้)');
    const back = {};
    (mode === 'since' ? rows.slice(i) : rows.filter(r => r.chg === chg)).forEach(r => { if (!(r.key in back)) back[r.key] = r.before; });
    const keys = Object.keys(back).filter(k => k !== '__proto__');
    const big = keys.filter(k => back[k] === CFGH_BIG);
    if (big.length) throw new Error('ค่าเดิมของ ' + big.join(', ') + ' ยาวเกินที่เก็บไว้ คืนค่าไม่ได้');
    CFG_MEMO_ = null;
    const cfg = readConfig_(ss) || {};
    keys.forEach(k => { if (back[k] === '') delete cfg[k]; else cfg[k] = JSON.parse(back[k]); });
    if (keys.indexOf('admins') >= 0 && u.via === 'lpch' && !u.lpchAdmin) {   // กันแอดมินหลักคืนค่าจนตัวเองหลุดจากรายชื่อแอดมิน
      const a = adminList_(cfg), me = [u.username, u.me].map(x => String(x || '').toLowerCase().trim()).filter(Boolean);
      if (!me.some(x => a.indexOf(x) >= 0)) throw new Error('คืนค่านี้จะเอาชื่อของคุณออกจากรายชื่อแอดมินหลัก (คุณจะไม่เป็นแอดมินอีก) · แก้รายชื่อแอดมินในหน้าตั้งค่าแทน');
    }
    REQ_.cfgHow = 'cfgRestore';
    try { writeConfig_(ss, cfg); } finally { REQ_.cfgHow = ''; }
    audit_('config', '', '', 'edit', { 'คืนค่าการตั้งค่า': keys.join(', ') });
    try { CacheService.getScriptCache().remove('appName'); } catch (e) { /* แคชใช้ไม่ได้: ชื่อแท็บเปลี่ยนภายใน 6 ชั่วโมง */ }
    return { keys: keys, config: readConfig_(ss) || {} };
  });
}

function cellText_(v, tz) {
  if (v === null || v === undefined) return '';
  if (Object.prototype.toString.call(v) === '[object Date]') return isNaN(v) ? '' : Utilities.formatDate(v, tz, 'yyyy-MM-dd');
  if (typeof v === 'number') return String(v);
  if (typeof v === 'boolean') return v ? 'TRUE' : '';
  const s = String(v).trim();
  return s.charAt(0) === "'" && s.charAt(1) === '=' ? s.slice(1) : s;
}

// กันข้อความที่ขึ้นต้นด้วย = ไม่ให้กลายเป็นสูตร
function safeText_(v) {
  const s = v === null || v === undefined ? '' : String(v);
  return s.charAt(0) === '=' ? "'" + s : s;
}

// เขียนชีตทีละคน (ล็อกเดียวทั้งสคริปต์ ทุกผู้ใช้ใช้ร่วมกัน) รอคิวได้ไม่เกิน 20 วินาที
// flush ก่อนปล่อยล็อก ให้คนถัดไปอ่านข้อมูลที่เพิ่งเขียนเสมอ (เช่น แจกเคสพร้อมกันจะไม่ได้คนเดียวกัน)
let LOCKED_ = false;
/* ---------- ประวัติการบันทึก (API 73 · แท็บ AuditLog) ----------
 * ทุกการบันทึกผ่าน writeFields_ / appendNew_ / delRow_ = หนึ่งแถว: เวลา ผู้บันทึก ตาราง id HN การทำ (เพิ่ม / แก้ / ลบ) ฟังก์ชัน รายละเอียด (หัวคอลัมน์: [ค่าเดิม, ค่าใหม่])
 * เขียนรวมตอนปล่อยล็อก (นอกล็อก = เขียนทันที) · อ่านผ่าน auditRecent (ทั้งแถบ) / auditFor (รายการ) ตามสิทธิ์ดูแถบนั้น
 */
const AUDIT_SHEET = 'AuditLog';
const AUDIT_HEAD = ['เวลา', 'โดย', 'บัญชี', 'ตาราง', 'id', 'HN', 'การทำ', 'ฟังก์ชัน', 'รายละเอียด'];
const AUDIT_SKIP = ['แก้ไขล่าสุด (ระบบ)', 'Updated', 'Created', 'ประวัติ Doctor Note (JSON)', 'ฉบับ Standing order (JSON)'];   // ประวัติ Doctor Note = ข้อความเดิมที่ประวัติการบันทึกมีอยู่แล้ว
let AUDIT_U_ = null, AUDIT_BUF_ = [];
const auditCut_ = v => { const s = String(v == null ? '' : v); return s.length > 600 ? s.slice(0, 600) + '…' : s; };
// ตารางของชีต (ชื่อแท็บ → คีย์ใน TABLES)
function auditTable_(name) {
  for (const k in TABLES) if (TABLES[k] && TABLES[k].sheet === name) return k;
  return name;
}
// ฟังก์ชันที่ผู้ใช้เรียก (ชื่อแรกใน stack ที่ไม่ลงท้ายด้วย _) เช่น fractionCase, apptSave
function auditFn_() {
  try {
    const st = String(new Error().stack || '').split('\n');
    for (const l of st) { const m = l.match(/at ([A-Za-z0-9]+) \(/); if (m && !/_$/.test(m[1]) && m[1] !== 'Error') return m[1]; }
  } catch (e) { /* ไม่มี stack */ }
  return '';
}
function audit_(table, id, hn, act, what) {
  if (table === AUDIT_SHEET) return;
  const u = AUDIT_U_ || {};
  // ระหว่างถือล็อก: หาแถวสุดท้ายของ AuditLog ก่อนเขียนข้อมูล (อ่านหลังเขียน = ชีตต้องบันทึกค้างก่อน 1 รอบ) · เขียนรวมกับข้อมูลตอนปล่อยล็อก
  if (LOCKED_ && !REQ_.auditAt) { try { const sh = sheet_(ss_(), AUDIT_SHEET); if (sh) REQ_.auditAt = { sh: sh, last: sh.getLastRow() }; } catch (e) { /* หาตอนเขียนแทน */ } }
  const fn = auditFn_();
  AUDIT_BUF_.push([new Date().toISOString(), String(u.name || u.username || u.me || ''), String(u.username || u.me || ''), table, String(id || ''), String(hn || ''), act, fn, auditCut_(JSON.stringify(what || {})).slice(0, 4000)]);
  if (act === 'del') chgDel_(table, hn, fn);   // API 155: ลบผู้ป่วย → กลุ่ม log
  chgAll_(table, hn, act, what);   // API 170: ทุกการบันทึก / แก้ไข / ลบ → กลุ่ม log
  if (!LOCKED_) auditFlushOut_();
}
// 204: ประวัติที่เขียนนอกล็อก (เปิดดู Patient chart · Telegram) = ขอล็อกก่อน · คำขอที่ถือล็อกจองแถวท้ายของ AuditLog ไว้ตั้งแต่ประวัติแรก
// เขียนแทรกระหว่างนั้น = ถูกเขียนทับ (ร่องรอยการเปิดดูข้อมูลผู้ป่วยหาย) · รอล็อกไม่ได้ใน 5 วินาที = เขียนแบบเดิม (ไม่ทิ้งประวัติ)
function auditFlushOut_() {
  let lock = null;
  try { lock = LockService.getScriptLock(); if (!lock.tryLock(5000)) lock = null; } catch (e) { lock = null; }
  try { auditFlush_(); } finally { if (lock) { try { lock.releaseLock(); } catch (e) { /* หมดเวลาเอง */ } } }
}
function auditFlush_() {
  if (!AUDIT_BUF_.length) return;
  const rows = AUDIT_BUF_, at = REQ_.auditAt;
  AUDIT_BUF_ = [];
  REQ_.auditAt = null;
  try {
    const ss = ss_();
    let sh = at ? at.sh : sheet_(ss, AUDIT_SHEET);
    if (!sh) { sh = ss.insertSheet(AUDIT_SHEET); sh.getRange(1, 1, 1, AUDIT_HEAD.length).setValues([AUDIT_HEAD]).setFontWeight('bold'); sh.setFrozenRows(1); }
    sh.getRange((at ? at.last : sh.getLastRow()) + 1, 1, rows.length, AUDIT_HEAD.length).setNumberFormat('@').setValues(rows);
  } catch (e) { console.log('auditFlush_ ' + e); }
  alertDeletes_(rows);   // ประวัติเขียนไม่ได้ ไม่ทำให้การบันทึกล้ม
}
// แก้ / เพิ่มแถว: เทียบค่าเดิมทีละคอลัมน์ที่เขียน (แถวใหม่ = ค่าที่ไม่ว่าง)
function auditWrite_(sh, row, header, cells, known) {
  // known: อาร์เรย์ = ค่าของแถวเดิมที่อ่านไว้แล้ว · null = แถวใหม่ · ไม่ส่ง = อ่านเอง · คืนค่าของแถวเดิม (null = แถวใหม่)
  let isNew = known === null, old = Array.isArray(known) ? known : [];
  if (known === undefined) {
    try { isNew = row > sh.getLastRow(); old = isNew ? [] : sh.getRange(row, 1, 1, Math.max(1, header.length)).getValues()[0]; } catch (e) { console.log('auditWrite_ read ' + e); }
  }
  try {
    const name = sheetName_(sh);
    if (name === AUDIT_SHEET) return isNew ? null : old;
    const what = {};
    cells.forEach(c => {
      const h = header[c.col - 1];
      if (!h || h === 'id' || AUDIT_SKIP.indexOf(h) >= 0) return;
      const was = isNew ? '' : String(old[c.col - 1] == null ? '' : old[c.col - 1]);
      if (old[c.col - 1] instanceof Date) return;   // วันที่ในชีต (เขียนเป็นข้อความเหมือนเดิม) ไม่นับเป็นการเปลี่ยน
      if (was === c.value) return;
      what[h] = isNew ? auditCut_(c.value) : [auditCut_(was), auditCut_(c.value)];
    });
    const idc = header.indexOf('id'), hnc = header.indexOf('HN'), val = i => { const c = cells.filter(x => x.col === i + 1)[0]; return c ? c.value : i >= 0 && !isNew ? old[i] : ''; };
    const tb = auditTable_(name);
    if (Object.keys(what).length) audit_(tb, val(idc), val(hnc), isNew ? 'add' : 'edit', what);
    if (!isNew && DT_COLS_[tb]) chgDate_(tb, header, cells, old);   // API 155: เปลี่ยนวัน CT-Sim / Start RT
    if (!isNew && RM_TABS_[tb]) chgRoom_(tb, header, cells, old);   // API 209: ย้ายห้องฉาย
  } catch (e) { console.log('auditWrite_ ' + e); }
  return isNew ? null : old;
}
function auditAdd_(table, rec, fields) {
  const what = {};
  fields.forEach(f => { if (AUDIT_SKIP.indexOf(f[1]) < 0 && f[0] !== 'id' && rec[f[0]] != null && String(rec[f[0]]) !== '') what[f[1]] = auditCut_(rec[f[0]]); });
  audit_(table, rec.id, rec.hn, 'add', what);
}
// ลบแถว: เก็บค่าที่มีของแถวนั้นไว้ในประวัติ แล้วลบ
function delRow_(sh, row, head, vals) {
  try {
    const header = head || headerOf_(sh), v = vals || sh.getRange(row, 1, 1, Math.max(1, header.length)).getValues()[0], what = {};
    header.forEach((h, i) => { if (h && AUDIT_SKIP.indexOf(h) < 0 && h !== 'id' && String(v[i] == null ? '' : v[i]) !== '') what[h] = auditCut_(v[i] instanceof Date ? Utilities.formatDate(v[i], tz_(ss_()), 'yyyy-MM-dd') : v[i]); });
    audit_(auditTable_(sheetName_(sh)), v[header.indexOf('id')], v[header.indexOf('HN')], 'del', what);
    try { trashAdd_(sh, header, v); } catch (e) { console.log('trashAdd_ ' + e); }   // API 93: ถังขยะ
  } catch (e) { console.log('delRow_ ' + e); }
  sh.deleteRow(row);
}
/* ---------- API 93: ถังขยะ ----------
 * รายการที่ผู้ใช้กดลบ (ฟังก์ชันใน TRASH_FNS) เก็บทั้งแถว (ทุกคอลัมน์ ไม่ตัดข้อความ) ในชีต Trash ก่อนลบ · เก็บ 90 วัน (ล้างทุกคืนตอนสำรองข้อมูล)
 * กู้คืน = ใส่แถวกลับชีตเดิม รหัสเดิม (ไม่ต้องใส่ PIN · ต้องบันทึกในแถบนั้นได้) · ลบถาวร = แอดมิน · การลบอัตโนมัติของระบบ (ย้ายเคส แก้แผน sync) ไม่เข้าถังขยะ */
const TRASH_SHEET = 'Trash';
const TRASH_HEAD = ['tid', 'ลบเมื่อ', 'ลบโดย', 'บัญชี', 'ตาราง', 'ชีต', 'id', 'HN', 'สรุป', 'ฟังก์ชัน', 'ข้อมูล 1', 'ข้อมูล 2', 'ข้อมูล 3', 'ข้อมูล 4'];
const TRASH_DAYS = 90, TRASH_CHUNK = 45000;
// ฟังก์ชันที่ผู้ใช้กดลบ → สิทธิ์ที่ใช้กู้คืน (null = ตามตาราง: เคส กิจกรรม วันลา กิจกรรมแผนก)
const TRASH_FNS = { deleteRecord: null, cxRemove: null, apptBack: null, undoStep: null, courseRemove: 'course', ctRemove: 'ctsim', vacRemove: 'vac', regRemove: 'reg', apptRemove: 'appt', visitRemove: 'visit', dqRemove: 'dq', dqLeaveRemove: 'dqLeave' };
const TRASH_EDIT = { dqLeave: ['dq', 'rojobs'] };
const trashViews_ = (fn, table) => { const k = TRASH_FNS[fn] || table; return TRASH_EDIT[k] || EDIT_VIEWS[k] || []; };
function trashVal_(v, tz) {
  if (Object.prototype.toString.call(v) === '[object Date]') {
    if (isNaN(v)) return '';
    return Utilities.formatDate(v, tz, Utilities.formatDate(v, tz, 'HH:mm:ss') === '00:00:00' ? 'yyyy-MM-dd' : 'yyyy-MM-dd HH:mm:ss');
  }
  return v == null ? '' : v;
}
function trashSum_(header, vals) {
  const out = [];
  header.forEach((h, i) => {
    const t = String(vals[i] == null ? '' : vals[i]).trim();
    if (!h || h === 'id' || h === 'HN' || AUDIT_SKIP.indexOf(h) >= 0 || !t || /^[\[{]/.test(t) || t.length > 60 || out.length >= 6) return;
    out.push(h + ': ' + t);
  });
  return out.join(' · ').slice(0, 400);
}
function trashAdd_(sh, header, v) {
  const fn = auditFn_();
  if (!(fn in TRASH_FNS)) return;
  const ss = ss_(), tz = tz_(ss), vals = header.map((h, i) => trashVal_(v[i], tz)), id = String(vals[header.indexOf('id')] || '');
  if (!id) return;
  const json = JSON.stringify({ h: header, v: vals }), parts = [];
  for (let i = 0; i < json.length; i += TRASH_CHUNK) parts.push(json.slice(i, i + TRASH_CHUNK));
  if (parts.length > 4) { console.log('trashAdd_ ข้อมูลยาวเกิน ' + json.length); return; }   // ยังมีในประวัติการบันทึก
  const u = AUDIT_U_ || {}, hi = header.indexOf('HN'), name = sheetName_(sh);
  let t = sheet_(ss, TRASH_SHEET);
  if (!t) { t = ss.insertSheet(TRASH_SHEET); t.getRange(1, 1, 1, TRASH_HEAD.length).setValues([TRASH_HEAD]); t.setFrozenRows(1); }
  const row = ['T' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8), new Date().toISOString(), String(u.name || u.username || u.me || ''), String(u.username || u.me || ''), auditTable_(name), name, id,
    hi >= 0 ? String(vals[hi]) : '', trashSum_(header, vals), fn, parts[0] || '', parts[1] || '', parts[2] || '', parts[3] || ''];
  t.getRange(t.getLastRow() + 1, 1, 1, row.length).setNumberFormat('@').setValues([row]);
}
// รายการในถังขยะ (ใหม่ก่อน · 90 วัน · สูงสุด 500) ของตารางในแถบที่ผู้ใช้เห็น · view = เฉพาะแถบนั้น · คืน { rows, days, admin }
function trashList(view, token) {
  const ss = ss_(), cfg = readConfig_(ss) || {}, u = who_(token, ss, cfg), all = u.via === 'google' || !!u.isAdmin;
  const tables = {};
  (view ? [String(view)] : Object.keys(AUDIT_VIEWS)).forEach(v => { if (AUDIT_VIEWS[v] && v !== 'pchart' && (all || userAccess_(cfg, v, u))) AUDIT_VIEWS[v].forEach(t => { tables[t] = 1; }); });   // API 139: Patient chart ดูอย่างเดียว ไม่มีถังขยะ
  if (view && !Object.keys(tables).length) throw new Error('ดูถังขยะของแถบนี้ไม่ได้');
  const sh = sheet_(ss, TRASH_SHEET), last = sh ? sh.getLastRow() : 0;
  if (last < 2) return { rows: [], days: TRASH_DAYS, admin: all };
  const vals = sh.getRange(2, 1, last - 1, 10).getValues(), from = new Date(Date.now() - TRASH_DAYS * 864e5).toISOString(), ok = {}, out = [];
  const can = (fn, table) => { const k = fn + '|' + table; if (!(k in ok)) ok[k] = u.via === 'google' || trashViews_(fn, table).some(v => userAccess_(cfg, v, u) === 'edit'); return ok[k]; };
  for (let i = vals.length - 1; i >= 0 && out.length < 500; i--) {
    const r = vals[i], at = String(r[1]), table = String(r[4]);
    if (!tables[table] || at < from) continue;
    out.push({ tid: String(r[0]), at: at, by: String(r[2]), user: String(r[3]), table: table, id: String(r[6]), hn: String(r[7]), sum: String(r[8]), fn: String(r[9]), canRestore: can(String(r[9]), table) });
  }
  return { rows: out, days: TRASH_DAYS, admin: all };
}
// กู้คืน: ใส่แถวกลับชีตเดิม รหัสเดิม (คอลัมน์ตามหัวตารางปัจจุบัน) · มีรหัสนี้อยู่แล้ว / HN ลงทะเบียนใหม่แล้ว = กู้ไม่ได้ · คืน { table, id, hn }
function trashRestore(tid, token) {
  const ss = ss_();
  return withLock_(() => {
    const t = sheet_(ss, TRASH_SHEET), row = t ? findRow_(t, 1, String(tid || '')) : 0;
    if (!row) throw new Error('ไม่พบรายการนี้ในถังขยะ (อาจกู้คืนหรือลบถาวรไปแล้ว)');
    const r = t.getRange(row, 1, 1, TRASH_HEAD.length).getValues()[0], table = String(r[4]), fn = String(r[9]), id = String(r[6]);
    requireEdit_(token, trashViews_(fn, table));
    let data;
    try { data = JSON.parse([r[10], r[11], r[12], r[13]].map(x => String(x == null ? '' : x)).join('')); } catch (e) { throw new Error('ข้อมูลในถังขยะเสียหาย กู้คืนไม่ได้'); }
    const sh = tableSheet_(ss, table), header = headerOf_(sh), at = {};
    (data.h || []).forEach((h, i) => { if (h) at[h] = (data.v || [])[i]; });
    if (findRow_(sh, header.indexOf('id') + 1, id)) throw new Error('มีรายการนี้อยู่แล้ว (กู้คืนไปแล้ว) ไม่ต้องกู้ซ้ำ');
    if (table === 'reg') {
      const hc = header.indexOf('HN') + 1, hn = String(at.HN || '');
      if (hc && hn && regFindHn_(sh, header, hnLoose_(hn), 0)) throw new Error('HN ' + hn + ' ลงทะเบียนใหม่แล้ว กู้คืนไม่ได้ (แก้ไขรายการที่มีอยู่แทน)');
    }
    const stamp = new Date().toISOString(), vals = header.map(h => (h === REV_HEAD ? stamp : h in at ? safeText_(at[h]) : ''));
    sh.getRange(sh.getLastRow() + 1, 1, 1, header.length).setNumberFormat('@').setValues([vals]);
    t.deleteRow(row);
    audit_(table, id, String(r[7]), 'restore', { 'กู้คืนจากถังขยะ': 'ลบเมื่อ ' + String(r[1]).slice(0, 16).replace('T', ' ') + (r[2] ? ' โดย ' + String(r[2]) : '') });
    return { table: table, id: id, hn: String(r[7]) };
  });
}
// ลบถาวร (แอดมิน)
function trashPurge(tid, token) {
  const ss = ss_(), u = who_(token, ss, readConfig_(ss) || {});
  if (u.via !== 'google' && !u.isAdmin) throw new Error('ลบถาวรได้เฉพาะแอดมิน');
  return withLock_(() => {
    const t = sheet_(ss, TRASH_SHEET), row = t ? findRow_(t, 1, String(tid || '')) : 0;
    if (!row) return false;
    const r = t.getRange(row, 1, 1, 10).getValues()[0];
    t.deleteRow(row);
    audit_(String(r[4]), String(r[6]), String(r[7]), 'purge', { 'ลบถาวรจากถังขยะ': String(r[8]).slice(0, 200) });
    return true;
  });
}
// ล้างรายการเกิน 90 วัน (แถวเก่าอยู่บน) · ทุกคืนตอนสำรองข้อมูล
function trashPrune_(ss) {
  const t = sheet_(ss, TRASH_SHEET), last = t ? t.getLastRow() : 0;
  if (last < 2) return 0;
  const from = new Date(Date.now() - TRASH_DAYS * 864e5).toISOString(), at = t.getRange(2, 2, last - 1, 1).getValues().map(x => String(x[0]));
  let k = 0;
  while (k < at.length && at[k] < from) k++;
  if (!k) return 0;
  if (typeof t.deleteRows === 'function') t.deleteRows(2, k); else for (let i = k; i >= 1; i--) t.deleteRow(i + 1);
  return k;
}
// 204 (ข้อ 16): ชีตบันทึกที่โตไม่หยุด (ประวัติการบันทึก · Nurse นัด/แจ้ง · ประกาศ · ข้อความ) = ทุกคืนย้ายแถวเก่าเกินกำหนด (วัน) ไปไฟล์เก็บถาวร
// ในโฟลเดอร์สำรองข้อมูล (ไม่แชร์ให้ใคร · เจ้าของเปิดดูได้ใน Drive) · หน้าเว็บใช้ข้อมูลของ 90 วันล่าสุด · ประวัติในแอปเห็นย้อนหลัง LOG_ARCH.audit วัน
// ย้ายเฉพาะแถวบนสุดที่ต่อเนื่องกัน (แถวเก่าอยู่บน · เจอแถวที่ยังไม่ถึงกำหนดหรือยังรอทำ = หยุด) · คัดลอกก่อนแล้วจึงลบ · ภายใต้ล็อก · คืนละไม่เกิน LOG_ARCH_MAX แถวต่อชีต
const LOG_ARCH = { audit: 730, ncall: 400, notify: 400, inbox: 400 };
const LOG_ARCH_MAX = 5000;
const LOG_ARCH_FILE = 'LOG_ARCHIVE_ID';
function logArchFile_() {
  const p = PropertiesService.getScriptProperties(), id = p.getProperty(LOG_ARCH_FILE);
  if (id) { try { if (!DriveApp.getFileById(id).isTrashed()) return SpreadsheetApp.openById(id); } catch (e) { /* ถูกลบ = สร้างใหม่ */ } }
  const f = SpreadsheetApp.create('เก็บถาวร ' + appTitle_());
  try { DriveApp.getFileById(f.getId()).moveTo(backupFolder_()); } catch (e) { console.log('logArchFile_ ' + e); }
  p.setProperty(LOG_ARCH_FILE, f.getId());
  return f;
}
function logArchive_(ss) {
  const out = {}, now = Date.now();
  let file = null;
  const jobs = [{ k: 'audit', sheet: AUDIT_SHEET, at: 'at' }].concat(['ncall', 'notify', 'inbox'].map(t => ({ k: t, sheet: TABLES[t].sheet, at: (TABLES[t].fields.filter(f => f[0] === 'at')[0] || [])[1] })));
  jobs.forEach(j => {
    if (!j.at || !LOG_ARCH[j.k]) return;
    const from = new Date(now - LOG_ARCH[j.k] * 864e5).toISOString();
    try {
      withLock_(() => {
        const sh = sheet_(ss, j.sheet), last = sh ? sh.getLastRow() : 0;
        if (last < 2) return;
        const w = Math.max(1, sh.getLastColumn()), head = sh.getRange(1, 1, 1, w).getValues()[0].map(String);
        const ac = j.k === 'audit' ? 0 : head.indexOf(j.at), stc = j.k === 'ncall' ? head.indexOf((TABLES.ncall.fields.filter(f => f[0] === 'status')[0] || [])[1]) : -1;
        if (ac < 0) return;
        const n = Math.min(last - 1, LOG_ARCH_MAX), vals = sh.getRange(2, 1, n, w).getValues();
        const kindC = j.k === 'ncall' ? head.indexOf((TABLES.ncall.fields.filter(f => f[0] === 'kind')[0] || [])[1]) : -1;
        let k = 0;
        while (k < n) {
          const r = vals[k], at = r[ac] instanceof Date ? r[ac].toISOString() : String(r[ac] || '');
          if (!at || at >= from) break;
          if (j.k === 'ncall' && kindC >= 0 && String(r[kindC]) === 'mv' && String(stc >= 0 ? r[stc] : '') !== 'told') break;   // เลื่อนนัดที่ยังไม่ได้แจ้งผู้ป่วย = หน้าเว็บยังใช้
          k++;
        }
        if (!k) return;
        file = file || logArchFile_();
        let dst = file.getSheetByName(j.sheet);
        if (!dst) { dst = file.insertSheet(j.sheet); dst.getRange(1, 1, 1, w).setValues([head]).setFontWeight('bold'); dst.setFrozenRows(1); }
        else {
          const dw = Math.max(1, dst.getLastColumn()), dh = dst.getRange(1, 1, 1, dw).getValues()[0].map(String);
          if (dh.slice(0, w).join('\u0001') !== head.join('\u0001')) dst.getRange(dst.getLastRow() + 1, 1, 1, w).setValues([head]).setFontWeight('bold');   // หัวคอลัมน์เปลี่ยน = หัวใหม่ต่อท้าย
        }
        dst.getRange(dst.getLastRow() + 1, 1, k, w).setNumberFormat('@').setValues(vals.slice(0, k));
        SpreadsheetApp.flush();   // ไฟล์เก็บถาวรต้องได้ก่อนลบ
        if (typeof sh.deleteRows === 'function') sh.deleteRows(2, k); else for (let i = k; i >= 1; i--) sh.deleteRow(i + 1);
        out[j.k] = k;
        if (j.k !== 'audit') markDirty_(j.k);
      });
    } catch (e) { console.log('logArchive_ ' + j.k + ' ' + e); }   // ครั้งหน้า
  });
  if (Object.keys(out).length) console.log('logArchive_ ' + JSON.stringify(out));
  return out;
}
// ตารางที่ดูประวัติได้ในแต่ละแถบ (ต้องดูแถบนั้นได้)
const AUDIT_VIEWS = { pchart: ['reg', 'dq', 'appt', 'ctsim', 'cases', 'bq', 'rtd', 'see', 'visit', 'ncall', 'notify', 'txspub', 'txo', 'dnote'],   // API 139: Patient chart (ตาม HN)
  evaluate: ['cases', 'txo'], contour: ['ctsim', 'txo'], nurse: ['appt', 'dq', 'rtd', 'see', 'visit', 'ncall', 'dnote'],   // API 86 · 88: ตารางพบแพทย์
  deptcal: ['events', 'leaves', 'dqLeave'], reg: ['reg'], dq: ['dq', 'dqLeave', 'dqDuty'], mpleave: ['leaves'], rojobs: ['dqLeave', 'roJobs'], consult: ['dq', 'appt', 'rtd', 'visit', 'dnote'], appt: ['appt'], bq: ['bq'], work: ['cases'], pend: ['cases'], queue: ['cases', 'leaves'],
  chartchk: ['cck'],   // API 145
  course: ['cases', 'duty', 'see'], ctsim: ['ctsim', 'vac', 'appt'], dash: ['cases'], logs: ['logs'], p4p: ['logs'], jobs: ['jobs', 'vac'], settings: ['config'] };
function auditTablesFor_(view, token) {
  const ss = ss_(), cfg = readConfig_(ss) || {}, u = who_(token, ss, cfg);
  if (!AUDIT_VIEWS[view]) throw new Error('แถบนี้ไม่มีประวัติการบันทึก');
  if (u.via !== 'google' && !userAccess_(cfg, view, u)) throw new Error('ดูประวัติของแถบนี้ไม่ได้');
  return { ss: ss, tables: AUDIT_VIEWS[view] };
}
const auditRow_ = (r, i) => ({ row: i, at: String(r[0]), by: String(r[1]), user: String(r[2]), table: String(r[3]), id: String(r[4]), hn: String(r[5]), act: String(r[6]), fn: String(r[7]), what: (() => { try { return JSON.parse(String(r[8] || '{}')); } catch (e) { return {}; } })() });
// ประวัติล่าสุดของแถบ (ใหม่ก่อน) · q = คำค้น (HN ผู้บันทึก รายละเอียด) · before = แถวที่อ่านถึงแล้ว (โหลดเพิ่ม) · คืน { rows, before, more }
function auditRecent(view, q, before, token) {
  const a = auditTablesFor_(view, token), sh = sheet_(a.ss, AUDIT_SHEET);
  if (!sh || sh.getLastRow() < 2) return { rows: [], before: 0, more: false };
  const words = String(q || '').toLowerCase().split(/\s+/).filter(Boolean), out = [];
  let end = Math.min(sh.getLastRow(), +before > 1 ? +before - 1 : sh.getLastRow());
  while (end >= 2 && out.length < 150) {
    const start = Math.max(2, end - 1999), vals = sh.getRange(start, 1, end - start + 1, AUDIT_HEAD.length).getValues();
    for (let i = vals.length - 1; i >= 0 && out.length < 150; i--) {
      const r = vals[i];
      if (a.tables.indexOf(String(r[3])) < 0) continue;
      if (words.length) { const t = (r[1] + ' ' + r[2] + ' ' + r[5] + ' ' + r[8]).toLowerCase(); if (!words.every(w => t.indexOf(w) >= 0)) continue; }
      out.push(auditRow_(r, start + i));
    }
    end = start - 1;
    if (!words.length && out.length) break;   // ไม่ค้นหา: ทีละ 2,000 แถว
  }
  const last = out.length ? out[out.length - 1].row : end + 1;
  return { rows: out, before: last, more: last > 2 };
}
// API 128 (24 พ.ย.): ประวัติการบันทึกของแถบ / แถบย่อย · opt = { q (ค้นหา), before (แถวก่อนหน้า · โหลดเพิ่ม), from / to (วันที่ตามเวลาของชีต · ว่าง = ทั้งหมด), tables (ตารางของแถบย่อย ⊂ ตารางของแถบ) }
// แถวใน AuditLog เรียงตามเวลา: อ่านจากท้ายทีละ 2,000 แถว · เจอแถวที่เก่ากว่า from = หยุด · ไม่เกิน 150 รายการ / 40,000 แถวต่อครั้ง (กดโหลดเพิ่มต่อได้)
function auditRange(view, opt, token) {
  opt = opt && typeof opt === 'object' ? opt : {};
  const a = auditTablesFor_(view, token), sh = sheet_(a.ss, AUDIT_SHEET);
  const want = Array.isArray(opt.tables) && opt.tables.length ? a.tables.filter(t => opt.tables.indexOf(t) >= 0) : a.tables;
  const isD = v => /^\d{4}-\d{2}-\d{2}$/.test(String(v || '')), from = isD(opt.from) ? String(opt.from) : '', to = isD(opt.to) ? String(opt.to) : '';
  if (!sh || sh.getLastRow() < 2 || !want.length) return { rows: [], before: 0, more: false };
  const tz = tz_(a.ss), dayOf = v => { const d = v instanceof Date ? v : new Date(String(v)); return isNaN(d) ? '' : Utilities.formatDate(d, tz, 'yyyy-MM-dd'); };
  const words = String(opt.q || '').toLowerCase().split(/\s+/).filter(Boolean), out = [];
  let end = Math.min(sh.getLastRow(), +opt.before > 1 ? +opt.before - 1 : sh.getLastRow()), done = false, scanned = 0;
  while (end >= 2 && out.length < 150 && !done && scanned < 40000) {
    const start = Math.max(2, end - 1999), vals = sh.getRange(start, 1, end - start + 1, AUDIT_HEAD.length).getValues();
    let i = vals.length - 1;
    for (; i >= 0 && out.length < 150; i--) {
      const r = vals[i], d = from || to ? dayOf(r[0]) : '';
      if (from && d && d < from) { done = true; break; }
      if (to && d && d > to) continue;
      if (want.indexOf(String(r[3])) < 0) continue;
      if (words.length) { const t = (r[1] + ' ' + r[2] + ' ' + r[5] + ' ' + r[8]).toLowerCase(); if (!words.every(w => t.indexOf(w) >= 0)) continue; }
      out.push(auditRow_(r, start + i));
    }
    scanned += vals.length;
    end = start + i;   // แถวถัดไปที่ยังไม่ได้ดู (i = −1 = อ่านหมดช่วงนี้แล้ว)
    if (!words.length && !from && !to && out.length) break;   // ไม่กรอง: ทีละ 2,000 แถวเหมือนเดิม
  }
  const last = out.length ? out[out.length - 1].row : end + 1;
  return { rows: out, before: last, more: !done && last > 2 };
}
// ประวัติของรายการ (id ไม่เกิน 30) ใหม่ก่อน
function auditFor(ids, view, token) {
  const a = auditTablesFor_(view, token), sh = sheet_(a.ss, AUDIT_SHEET);
  ids = (Array.isArray(ids) ? ids : [ids]).map(String).filter(Boolean).slice(0, 30);
  if (!sh || sh.getLastRow() < 2 || !ids.length) return [];
  const n = sh.getLastRow() - 1, col = sh.getRange(2, 5, n, 1), rows = {};
  if (typeof col.createTextFinder === 'function') ids.forEach(id => col.createTextFinder(id).matchEntireCell(true).findAll().forEach(c => { rows[c.getRow()] = true; }));
  else col.getValues().forEach((v, i) => { if (ids.indexOf(String(v[0])) >= 0) rows[i + 2] = true; });
  return Object.keys(rows).map(Number).sort((x, y) => y - x).slice(0, 300)
    .map(r => auditRow_(sh.getRange(r, 1, 1, AUDIT_HEAD.length).getValues()[0], r)).filter(x => a.tables.indexOf(x.table) >= 0);
}
// API 139 (25 พ.ย.): Patient chart → ประวัติการบันทึกของผู้ป่วยหนึ่งคน (HN) จากทุกตารางของผู้ป่วย · ใหม่ก่อน ไม่เกิน 300 รายการ
// สิทธิ์ = เปิด Patient chart ได้ (ตั้งค่า → แถบเมนู → Patient chart) · ไม่ส่งค่า QA (Dose check / F0 / Delta4 / SRS MapCheck: ค่า หมายเหตุ ทั้งแผนแรกและแผนอื่น)
const PC_QA_ = /^(Dose check|F0|Delta4|SRS MapCheck) (ค่า|หมายเหตุ)$/;
const pcQaJson_ = v => String(v == null ? '' : v).replace(/"(mu|d0|d4|mc)(Val|Note)":"(?:[^"\\]|\\.)*",?/g, '').replace(/,(\s*[}\]])/g, '$1');
function pcNoQa_(what) {
  const out = {};
  Object.keys(what || {}).forEach(k => {
    if (PC_QA_.test(k)) return;
    const v = what[k];
    out[k] = k === 'ขั้นตอนของ boost' ? (Array.isArray(v) ? v.map(pcQaJson_) : pcQaJson_(v)) : v;
  });
  return out;
}
function auditHn(hn, token) {
  const a = auditTablesFor_('pchart', token), sh = sheet_(a.ss, AUDIT_SHEET);
  const u0 = AUDIT_U_ || {}, tabs = a.tables.concat(u0.isAdmin || u0.via === 'google' ? ['pcview'] : []);   // API 140: แอดมินเห็นการเปิดดู chart ด้วย
  const k = String(hn == null ? '' : hn).trim();
  if (!k || k.length > 20 || !/\d/.test(k)) throw new Error('HN ไม่ถูกต้อง');
  if (!sh || sh.getLastRow() < 2) return { rows: [], more: false };
  const n = sh.getLastRow() - 1, col = sh.getRange(2, 6, n, 1), rows = {};
  if (typeof col.createTextFinder === 'function') col.createTextFinder(k).matchEntireCell(true).findAll().forEach(c => { rows[c.getRow()] = true; });
  else col.getValues().forEach((v, i) => { if (String(v[0]).trim() === k) rows[i + 2] = true; });
  const all = Object.keys(rows).map(Number).sort((x, y) => y - x);
  const out = all.slice(0, 300).map(r => auditRow_(sh.getRange(r, 1, 1, AUDIT_HEAD.length).getValues()[0], r))
    .filter(x => tabs.indexOf(x.table) >= 0).map(x => { x.what = pcNoQa_(x.what); return x; });
  return { rows: out, more: all.length > 300 };
}
// API 140 (25 พ.ย.): เปิด Patient chart = บันทึกการเปิดดู (ตาราง pcview ใน AuditLog · ผู้ใช้ + HN · คนเดิม HN เดิมภายใน 10 นาที = ไม่บันทึกซ้ำ)
// ตามหลักบันทึกการเข้าถึงข้อมูลสุขภาพ (ISO 27799 / PDPA) · แอดมินเห็นในแท็บประวัติการบันทึกของ chart · ผู้ใช้อื่นไม่เห็น
function pcSeen(hn, token) {
  auditTablesFor_('pchart', token);   // ต้องเปิด chart ได้
  const k = String(hn == null ? '' : hn).trim();
  if (!k || k.length > 20 || !/\d/.test(k)) throw new Error('HN ไม่ถูกต้อง');
  const u = AUDIT_U_ || {}, c = CacheService.getScriptCache(), key = 'pcs_' + String(u.username || u.me || u.name || '').slice(0, 80) + '_' + k;
  if (c.get(key)) return { ok: true, dup: true };
  c.put(key, '1', 600);
  audit_('pcview', k, k, 'view', {});
  return { ok: true };
}
function withLock_(fn) {
  if (LOCKED_) return fn();   // ถือล็อกอยู่แล้วในคำขอนี้
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) throw new Error('มีคนกำลังบันทึกข้อมูลอยู่ รอสักครู่แล้วลองใหม่');
  LOCKED_ = true;
  REQ_.head = null;   // หัวคอลัมน์: อ่านใหม่หนึ่งครั้งหลังได้ล็อก
  CFG_MEMO_ = null;   // 204: Config ที่อ่านก่อนได้ล็อก (ตรวจสิทธิ์) อาจเก่า · คนอื่นบันทึกระหว่างรอล็อก = อ่านใหม่ (เดิมเขียนทับค่าที่เพิ่งบันทึก เช่น เบอร์โทร)
  REQ_.auditAt = null;
  CHG_ = { dt: [], del: [], all: [], rm: [] };
  let done = false;
  try {
    const out = fn();
    done = true;
    return out;
  } finally {
    LOCKED_ = false;
    try { auditFlush_(); SpreadsheetApp.flush(); saveDirty_(); } finally { lock.releaseLock(); }
    const chg = CHG_;   // API 155: ลบผู้ป่วย / เปลี่ยนวัน (หลังปล่อยล็อก · บันทึกไม่สำเร็จ = ไม่แจ้ง)
    CHG_ = { dt: [], del: [], all: [], rm: [] };
    if (done && (chg.dt.length || chg.del.length || chg.all.length || chg.rm.length)) chgFlush_(chg);
  }
}

/* ---------- ชีตเก็บข้อมูล ---------- */

// ชีตที่ผูกสคริปต์ → ชีตใน Script property SHEET_ID → สร้างชีตใหม่ครั้งแรกแล้วจำ ID ไว้ใน SHEET_ID
let SS_ = null;
function ss_() {
  if (SS_) return SS_;
  if (PRACTICE_) return (SS_ = practiceSs_());   // API 95: โหมดฝึกใช้
  const bound = SpreadsheetApp.getActive();
  if (bound) return (SS_ = bound);
  const id = sheetIdProp_();
  if (id) return (SS_ = openSheet_(id));
  // สร้างภายใต้ล็อก กันสองคนเปิดครั้งแรกพร้อมกันแล้วได้ชีตคนละไฟล์
  return (SS_ = withLock_(() => {
    const again = sheetIdProp_(true);
    if (again) return openSheet_(again);
    const ss = SpreadsheetApp.create(APP_TITLE + ' (ข้อมูล)');
    ss.setSpreadsheetTimeZone('Asia/Bangkok');
    const first = ss.getSheets()[0];
    first.setName(TABLES.cases.sheet);
    first.setFrozenRows(1);
    propSave_('SHEET_ID', ss.getId());
    return ss;
  }));
}

// ID จาก Script property SHEET_ID (ใส่ได้ทั้ง ID และลิงก์ของชีต) ไม่ได้ตั้ง = ''
function sheetIdProp_(fresh) {
  const raw = String((fresh ? PropertiesService.getScriptProperties().getProperty('SHEET_ID') : propRead_('SHEET_ID')) || '').trim();
  if (!raw) return '';
  const m = /\/d\/([\w-]{20,})/.exec(raw) || /^([\w-]{20,})$/.exec(raw);
  if (!m) throw new Error('Script property SHEET_ID ต้องเป็น ID หรือลิงก์ของ Google Sheet (ตอนนี้: ' + raw + ')');
  return m[1];
}

function openSheet_(id) {
  try { return SpreadsheetApp.openById(id); } catch (e) {
    throw new Error('เปิดชีตใน Script property SHEET_ID ไม่ได้ (' + e.message + ') ตรวจ ID และบัญชีที่ Deploy ต้องแก้ไขชีตนั้นได้');
  }
}

// ใช้ชีตจากไหน (ไม่สร้างชีต) bound | property | none (none = จะสร้างใหม่เมื่อใช้งานครั้งแรก)
function sheetSource_() {
  try {
    if (SpreadsheetApp.getActive()) return 'bound';
    return sheetIdProp_() ? 'property' : 'none';
  } catch (e) { return 'error'; }
}

/* ---------- API 95 (19 พ.ย.): โหมดฝึกใช้ ----------
 * หน้าเว็บในโหมดฝึกเรียกทุกฟังก์ชันผ่าน practiceCall → ss_() = ไฟล์ข้อมูลฝึก (Google Sheet แยก · Script property PRACTICE_SHEET_ID)
 * ไฟล์ฝึกสร้างเองครั้งแรกใน Drive ของบัญชีที่ Deploy · ชีต Config คัดลอกจากระบบจริง (ห้อง แพทย์ สิทธิ์ ฟอร์ม ลิมิต) · แก้ตั้งค่าในโหมดฝึก = แก้ในไฟล์ฝึก
 * รุ่นตาราง / สำเนาตารางในแคช / สถานะที่เก็บถาวร ใช้ชื่อแยก (pk_) · ไม่ส่งอีเมล · ฟังก์ชันที่เชื่อมระบบภายนอก สำรองข้อมูล ตั้ง PIN ใช้ไม่ได้
 * ไฟล์จริงไม่ถูกเปิดเพื่อเขียนเลย (ยกเว้นอ่านชีต Config ตอนสร้าง / ล้างไฟล์ฝึก และตรวจแอดมินตอนล้าง) */
let PRACTICE_ = false;
const PRACTICE_PROP = 'PRACTICE_SHEET_ID', PRACTICE_AT = 'PRACTICE_AT';
// API 96: แอดมินเปิด / ปิดโหมดฝึกใช้ (Script property PRACTICE_ON = '1' · ไม่ได้ตั้ง = ปิด) · ปิด = ทุกการเรียกในโหมดฝึกถูกปฏิเสธ (หน้าเว็บกลับระบบจริง · ไม่ส่งต่อไปบันทึกในระบบจริง)
const PRACTICE_ON = 'PRACTICE_ON', PRACTICE_OFF_MSG = 'PRACTICE_OFF|แอดมินปิดโหมดฝึกใช้อยู่ · ตอนนี้กลับเป็นระบบจริงแล้ว (สิ่งที่เพิ่งกดในโหมดฝึกไม่ได้บันทึก)';
const practiceOn_ = () => String(propRead_(PRACTICE_ON) || '') === '1';
const PRACTICE_NO = ['doGet', 'onOpen', 'openApp', 'practiceCall', 'importLegacy', 'txsPdf', 'bqImportCheck', 'bqImport', 'vacImportCheck', 'vacImport',
  'regDriveCheck', 'regDrivePull', 'regDriveTick', 'tdfxList', 'tdfxSave', 'tdfxRecheck', 'tdfxSavePdf', 'tdfxWithdraw', 'tdfxCheck', 'tdfCheck', 'tdfPull',
  'hdrGet', 'hdrAdd', 'brachyCheck', 'brachyPull', 'brachyTick', 'spqCheck', 'spqPull', 'setPin', 'setupLpch', 'snapWarm', 'snapTick',
  'backupDaily', 'backupInstall', 'backupStatus', 'backupSave', 'backupNow', 'sbkState', 'sbkCreate', 'sbkUpdate', 'sbkDelete', 'sbkSetNext', 'sbkCheck'];
const PRACTICE_MSG = 'ใช้ในโหมดฝึกใช้ไม่ได้ (เชื่อมระบบภายนอก / สำรองข้อมูล / ตั้งรหัส PIN) · ออกจากโหมดฝึกใช้แล้วทำในระบบจริง';
function practiceCall(fn, args) {
  fn = String(fn || '');
  const f = /^[a-z][A-Za-z0-9]{1,60}$/.test(fn) && PRACTICE_NO.indexOf(fn) < 0 ? globalThis[fn] : null;
  if (typeof f !== 'function') throw new Error(PRACTICE_MSG + ' · ' + fn);
  if (fn !== 'practiceSet' && !practiceOn_()) throw new Error(PRACTICE_OFF_MSG);
  PRACTICE_ = true;
  SS_ = null;
  CFG_MEMO_ = null;
  return f.apply(null, Array.isArray(args) ? args.slice(0, 20) : []);
}
// ไฟล์ของระบบจริง (ไม่ใช่โหมดฝึก) · ใช้อ่าน Config / ตรวจแอดมิน
function realSs_() {
  const keep = PRACTICE_, s0 = SS_;
  PRACTICE_ = false;
  SS_ = null;
  try { return ss_(); } finally { PRACTICE_ = keep; SS_ = s0; }
}
const realIds_ = () => {
  const ids = [];
  try { const b = SpreadsheetApp.getActive(); if (b) ids.push(b.getId()); } catch (e) { /* ไม่ได้ผูกชีต */ }
  try { const p = sheetIdProp_(); if (p) ids.push(p); } catch (e) { /* ไม่ได้ตั้ง */ }
  return ids;
};
function practiceSs_() {
  const id = String(propRead_(PRACTICE_PROP) || '');
  if (id && realIds_().indexOf(id) < 0) { try { return SpreadsheetApp.openById(id); } catch (e) { /* ถูกลบ = สร้างใหม่ */ } }
  // API 97: สร้างไฟล์ (หลายวินาที) นอกล็อกบันทึก · สองคนเปิดพร้อมกันครั้งแรก = ใช้ไฟล์ของคนที่ตั้งค่าก่อน อีกไฟล์ไปถังขยะ
  const made = practiceMake_(true);
  return withLock_(() => {
    const again = String(PropertiesService.getScriptProperties().getProperty(PRACTICE_PROP) || '');
    if (again && again !== id && again !== made.getId() && realIds_().indexOf(again) < 0) {
      try { const other = SpreadsheetApp.openById(again); try { DriveApp.getFileById(made.getId()).setTrashed(true); } catch (e) { /* ทิ้งไว้ */ } return other; } catch (e) { /* ใช้ไฟล์ที่สร้าง */ }
    }
    propSave_(PRACTICE_PROP, made.getId());
    propSave_(PRACTICE_AT, new Date().toISOString());
    return made;
  });
}
// ไฟล์ฝึกใหม่: Config จากระบบจริง · ไม่มีข้อมูลผู้ป่วย (หน้าเว็บส่งผู้ป่วยตัวอย่างมาใส่ด้วย practiceReset)
function practiceMake_(hold) {
  const real = realSs_(), ss = SpreadsheetApp.create('ฝึกใช้ (ข้อมูลทดลอง ไม่ใช่ข้อมูลจริง) — ' + real.getName());
  try { ss.setSpreadsheetTimeZone(real.getSpreadsheetTimeZone()); } catch (e) { /* ใช้เขตเวลาเริ่มต้น */ }
  const first = ss.getSheets()[0], cfg = real.getSheetByName(CONFIG_SHEET);
  if (cfg) cfg.copyTo(ss).setName(CONFIG_SHEET);
  if (first && first.getName() !== CONFIG_SHEET) first.setName(TABLES.cases.sheet);
  if (hold) return ss;   // ผู้เรียกตั้ง property เอง (ในล็อก)
  propSave_(PRACTICE_PROP, ss.getId());
  propSave_(PRACTICE_AT, new Date().toISOString());
  return ss;
}
// ตารางที่ผู้ป่วยตัวอย่างใส่ได้ · HN ต้องขึ้นต้น 999 (ผู้ป่วยสมมติ) · ตารางละไม่เกิน 500 แถว
const PRACTICE_SEED = ['cases', 'logs', 'leaves', 'appt', 'duty', 'reg', 'bq', 'spq', 'dq', 'dqLeave'];
const PRACTICE_CORE = ['cases', 'reg', 'appt', 'dq', 'bq', 'ctsim'];
function practiceSeed_(ss, seed) {
  const out = {};
  if (!seed || typeof seed !== 'object') return out;
  const now = new Date().toISOString();
  PRACTICE_SEED.forEach(t => {
    if (!TABLES[t] || !Array.isArray(seed[t])) return;
    const rows = seed[t].filter(r => r && typeof r === 'object' && r.id && (!r.hn || /^999\d{6}$/.test(String(r.hn)))).slice(0, 500);
    if (!rows.length) return;
    const sh = tableSheet_(ss, t), header = headerOf_(sh), def = tableDef_(t), by = {};
    def.fields.forEach(f => { by[f[1]] = f[0]; });
    const vals = rows.map(r => header.map(h => (h === REV_HEAD ? now : h in by ? safeText_(r[by[h]]) : '')));
    sh.getRange(Math.max(2, sh.getLastRow() + 1), 1, vals.length, header.length).setNumberFormat('@').setValues(vals);
    out[t] = vals.length;
  });
  return out;
}
// แอดมิน (ตามการตั้งค่าของระบบจริง): เปิด / ปิดโหมดฝึกใช้ของทุกคน · ข้อมูลฝึกเก็บไว้ (เปิดอีกครั้งใช้ต่อได้) · บันทึกในประวัติของระบบจริง
function practiceSet(on, token) {
  PRACTICE_ = false;
  SS_ = null;
  CFG_MEMO_ = null;
  const real = ss_(), u = who_(token, real, readConfig_(real) || {});
  if (u.via !== 'google' && !u.isAdmin) throw new Error('เปิด / ปิดโหมดฝึกใช้ได้เฉพาะแอดมิน');
  on = on === true;
  return withLock_(() => {
    if (practiceOn_() !== on) {
      propSave_(PRACTICE_ON, on ? '1' : '');
      audit_('config', '', '', 'edit', { 'โหมดฝึกใช้': on ? 'เปิด' : 'ปิด' });
    }
    return { on: on };
  });
}
const practiceEmpty_ = ss => PRACTICE_CORE.every(t => { const sh = sheet_(ss, TABLES[t].sheet); return !sh || sh.getLastRow() < 2; });
// ล้างข้อมูลฝึกเริ่มใหม่ (แอดมินของระบบจริง): ไฟล์ฝึกใหม่ + Config ล่าสุดจากระบบจริง + ผู้ป่วยตัวอย่าง · ไฟล์ฝึกเดิมไปถังขยะของ Drive
// ไฟล์ฝึกยังว่าง (ยังไม่มีผู้ป่วย) = ใครก็ใส่ผู้ป่วยตัวอย่างได้ (ครั้งแรกที่เปิดโหมดฝึก)
function practiceReset(seed, fresh, token) {
  PRACTICE_ = false;   // แอดมิน = ตามการตั้งค่าของระบบจริง (ไม่ใช่ Config ในไฟล์ฝึกที่แก้ได้)
  SS_ = null;
  CFG_MEMO_ = null;
  const real = ss_(), u = who_(token, real, readConfig_(real) || {}), admin = u.via === 'google' || !!u.isAdmin;
  PRACTICE_ = true;
  SS_ = null;
  CFG_MEMO_ = null;
  if (fresh === true) {   // API 97: ไฟล์ใหม่ + ผู้ป่วยตัวอย่าง เตรียมนอกล็อกบันทึก (ยังไม่มีใครใช้ไฟล์นี้) · ล็อกเฉพาะตอนสลับไฟล์
    if (!admin) throw new Error('ล้างข้อมูลฝึกได้เฉพาะแอดมิน');
    const ss = practiceMake_(true);
    SS_ = ss;
    const seeded = practiceSeed_(ss, seed);
    SpreadsheetApp.flush();
    return withLock_(() => {
      const old = String(PropertiesService.getScriptProperties().getProperty(PRACTICE_PROP) || '');
      propSave_(PRACTICE_PROP, ss.getId());
      propSave_(PRACTICE_AT, new Date().toISOString());
      if (old && old !== ss.getId() && realIds_().indexOf(old) < 0) { try { DriveApp.getFileById(old).setTrashed(true); } catch (e) { /* ลบไม่ได้: ไม่เป็นไร */ } }
      Object.keys(TABLES).forEach(t => markDirty_(t));   // รุ่นตารางใหม่ทั้งหมด (สำเนาในแคชของไฟล์เดิมใช้ไม่ได้)
      return { fresh: true, seeded: seeded };
    });
  }
  const ss = ss_();   // ไฟล์ฝึกยังไม่มี = สร้างนอกล็อก
  return withLock_(() => {
    if (!practiceEmpty_(ss)) return { fresh: false, seeded: {}, skipped: true };   // มีข้อมูลฝึกอยู่แล้ว (คนอื่นใส่ไปก่อน)
    return { fresh: false, seeded: practiceSeed_(ss, seed) };
  });
}

/* ---------- สำรองข้อมูล (API 77) · แจ้งเตือนทางอีเมล ---------- */
// สำรองทั้งไฟล์ชีตทุกคืน (ทริกเกอร์ backupDaily) ไปที่โฟลเดอร์ใน Drive ของเจ้าของ · เก็บรายวัน keepDays วัน + ฉบับแรกของแต่ละเดือน keepMonths เดือน (เก่ากว่านั้นย้ายไปถังขยะ)
// ส่งไฟล์ .xlsx ทางอีเมลถึงเจ้าของ (บัญชีที่รัน Apps Script) เท่านั้น ตาม every (day | week = วันจันทร์ | month = วันที่ 1 | off) · ค่าต่าง ๆ เก็บใน Script properties
// แจ้งเตือนเจ้าของ (alerts): สำรองไม่สำเร็จ · รหัส PIN ถูกล็อก · ลบข้อมูลจำนวนมาก · ครั้งแรกเจ้าของต้องกด Run ฟังก์ชัน backupInstall ในหน้า Apps Script เพื่ออนุญาต Drive / Gmail / ทริกเกอร์
const BACKUP_CFG = 'BACKUP_CFG', BACKUP_STATE = 'BACKUP_STATE', BACKUP_FOLDER = 'BACKUP_FOLDER', BACKUP_PREFIX = 'backup ';
const BACKUP_MAIL_MAX = 20 * 1024 * 1024;   // ไฟล์ใหญ่กว่านี้ส่งลิงก์แทนแนบไฟล์ (อีเมลแนบได้ไม่เกิน 25 MB)
const DEL_ALERT_ONCE = 10, DEL_ALERT_DAY = 30;   // ลบในคำขอเดียว ≥ 10 รายการ · หรือคนเดียวลบรวมในวันเดียว ≥ 30 รายการ = แจ้งเตือน
const BACKUP_DEF = { hour: 2, keepDays: 30, keepMonths: 12, every: 'day', alerts: true };
function backupCfg_(v) {
  let c = v;
  if (c === undefined) { try { c = JSON.parse(PropertiesService.getScriptProperties().getProperty(BACKUP_CFG) || '{}'); } catch (e) { c = {}; } }
  c = c && typeof c === 'object' ? c : {};
  const num = (x, lo, hi, d) => (x === '' || x == null || !isFinite(+x) ? d : Math.min(hi, Math.max(lo, Math.floor(+x))));
  return { hour: num(c.hour, 0, 23, BACKUP_DEF.hour), keepDays: num(c.keepDays, 3, 90, BACKUP_DEF.keepDays), keepMonths: num(c.keepMonths, 0, 36, BACKUP_DEF.keepMonths),
    every: ['day', 'week', 'month', 'off'].indexOf(c.every) >= 0 ? c.every : BACKUP_DEF.every, alerts: c.alerts === undefined ? BACKUP_DEF.alerts : !!c.alerts };
}
// ผู้รับอีเมล = เจ้าของ: บัญชีที่รัน Apps Script (ทริกเกอร์ / เว็บแอปที่รันในนามเจ้าของ) · หาไม่ได้ = เจ้าของไฟล์ชีต
function backupTo_() {
  let e = '';
  try { e = String(Session.getEffectiveUser().getEmail() || ''); } catch (x) { e = ''; }
  if (!e) { try { const o = ss_().getOwner(); e = o ? String(o.getEmail() || '') : ''; } catch (x) { e = ''; } }
  return e.trim().toLowerCase();
}
function backupState_() { try { return JSON.parse(PropertiesService.getScriptProperties().getProperty(BACKUP_STATE) || '{}') || {}; } catch (e) { return {}; } }
function backupSetState_(o) { const st = Object.assign(backupState_(), o); PropertiesService.getScriptProperties().setProperty(BACKUP_STATE, JSON.stringify(st)); return st; }
function backupAdmin_(token) {
  const u = who_(token);
  if (u.via !== 'google' && !u.isAdmin) throw new Error('ตั้งค่าสำรองข้อมูลได้เฉพาะแอดมิน');
  return u;
}
// โฟลเดอร์สำรอง (สร้างครั้งแรก · ไม่แชร์ให้ใคร)
function backupFolder_() {
  const p = PropertiesService.getScriptProperties(), id = p.getProperty(BACKUP_FOLDER);
  if (id) { try { const f = DriveApp.getFolderById(id); if (!f.isTrashed()) return f; } catch (e) { /* ถูกลบ = สร้างใหม่ */ } }
  const f = DriveApp.createFolder('สำรองข้อมูล ' + appTitle_());
  p.setProperty(BACKUP_FOLDER, f.getId());
  return f;
}
// สำเนาทั้งไฟล์ → ย้ายฉบับเก่าไปถังขยะ → ส่งอีเมล (ถ้าถึงรอบหรือสั่ง) · คืนสถานะ
function backupRun_(why, mailNow) {
  const ss = ss_(), tz = tz_(ss), now = new Date(), stamp = Utilities.formatDate(now, tz, 'yyyy-MM-dd HHmm');
  let st;
  try {
    SpreadsheetApp.flush();
    const folder = backupFolder_(), file = DriveApp.getFileById(ss.getId()).makeCopy(BACKUP_PREFIX + stamp + ' · ' + ss.getName(), folder);
    const cfg = backupCfg_(), size = backupPrune_(folder, cfg, now, tz);
    st = backupSetState_({ at: now.toISOString(), ok: true, err: '', why: why, file: file.getId(), url: file.getUrl(), name: file.getName(), folder: folder.getUrl(), kept: size.kept, trashed: size.trashed });
    const day = Utilities.formatDate(now, tz, 'u'), date = Utilities.formatDate(now, tz, 'd');
    const due = cfg.every === 'day' || (cfg.every === 'week' && day === '1') || (cfg.every === 'month' && date === '1');
    const to = backupTo_();
    if (to && (mailNow === true || (mailNow !== false && due))) st = backupMail_(file, to, now, tz);
  } catch (e) {
    st = backupSetState_({ at: now.toISOString(), ok: false, err: String(e && e.message || e), why: why });
    alert_('backup', 'สำรองข้อมูลไม่สำเร็จ', 'สำรองข้อมูลเมื่อ ' + Utilities.formatDate(now, tz, 'yyyy-MM-dd HH:mm') + ' ไม่สำเร็จ\nสาเหตุ: ' + st.err + '\n\nเปิดหน้าเว็บ → ตั้งค่า → สำรองข้อมูล เพื่อดูสถานะ หรือกด สำรองตอนนี้');
  }
  return st;
}
// เก็บ: ทุกฉบับใน keepDays วันล่าสุด + ฉบับแรกของแต่ละเดือนใน keepMonths เดือนล่าสุด · ที่เหลือย้ายไปถังขยะ (กู้คืนได้ 30 วัน)
function backupPrune_(folder, cfg, now, tz) {
  const list = [], it = folder.getFiles();
  while (it.hasNext()) {
    const f = it.next(), m = String(f.getName()).match(/^backup (\d{4}-\d{2}-\d{2}) (\d{4})/);
    if (m) list.push({ f: f, d: m[1], k: m[1] + m[2] });
  }
  list.sort((a, b) => (a.k < b.k ? -1 : a.k > b.k ? 1 : 0));
  const today = Utilities.formatDate(now, tz, 'yyyy-MM-dd'), dayMs = 864e5, from = Utilities.formatDate(new Date(now.getTime() - (cfg.keepDays - 1) * dayMs), tz, 'yyyy-MM-dd');
  const ym = today.slice(0, 7), y = +ym.slice(0, 4), mo = +ym.slice(5, 7), first = {};
  const monthOk = d => { const n = (y - +d.slice(0, 4)) * 12 + (mo - +d.slice(5, 7)); return n >= 0 && n < cfg.keepMonths; };
  let kept = 0, trashed = 0;
  list.forEach(x => {
    const m = x.d.slice(0, 7), isFirst = !first[m];
    first[m] = true;
    if (x.d >= from || (isFirst && monthOk(x.d))) { kept++; return; }
    try { x.f.setTrashed(true); trashed++; } catch (e) { console.log('backupPrune_ ' + e); }
  });
  return { kept: kept, trashed: trashed };
}
// ส่งไฟล์ .xlsx ของฉบับที่สำรองถึงเจ้าของ (ใหญ่เกิน = ส่งลิงก์ไฟล์ใน Drive)
function backupMail_(file, to, now, tz) {
  const when = Utilities.formatDate(now, tz, 'yyyy-MM-dd HH:mm'), title = appTitle_();
  try {
    // API 140: ส่งลิงก์ไฟล์สำรองใน Google Drive (เปิดได้เฉพาะบัญชีที่มีสิทธิ์ในไฟล์) แทนแนบไฟล์ · อีเมลไม่มีข้อมูลผู้ป่วย
    const body = 'สำรองข้อมูล ' + title + ' เมื่อ ' + when + '\nเปิดไฟล์สำรอง (Google Drive · เปิดได้เฉพาะบัญชีที่มีสิทธิ์ในไฟล์): ' + file.getUrl()
      + '\n\nไฟล์สำรองมีข้อมูลผู้ป่วย อย่าแชร์ไฟล์หรือโฟลเดอร์ให้ผู้อื่น และอย่าดาวน์โหลดเก็บในเครื่องส่วนตัว (พ.ร.บ.คุ้มครองข้อมูลส่วนบุคคล)';
    MailApp.sendEmail({ to: to, subject: 'สำรองข้อมูล ' + title + ' · ' + when, body: body, name: title });
    return backupSetState_({ mailAt: now.toISOString(), mailTo: to, mailErr: '', mailSize: 0, mailLink: true });
  } catch (e) {
    const st = backupSetState_({ mailAt: now.toISOString(), mailErr: String(e && e.message || e) });
    alert_('backupmail', 'ส่งไฟล์สำรองทางอีเมลไม่สำเร็จ', 'สำรองข้อมูลใน Drive แล้ว แต่ส่งอีเมลไม่สำเร็จ: ' + st.mailErr);
    return st;
  }
}
// ทริกเกอร์สำรองทุกวันตามเวลาที่ตั้ง (ลบของเดิมแล้วสร้างใหม่) · คืน true เมื่อมีทริกเกอร์
function backupTrigger_(cfg) {
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'backupDaily').forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('backupDaily').timeBased().everyDays(1).atHour(cfg.hour).inTimezone(tz_(ss_())).create();
  try { snapTrigger_(); } catch (e) { console.log('snapTrigger_ ' + e); }   // API 89: อุ่นแคช (ตั้งไม่ได้ = ไม่กระทบการสำรอง)
  return true;
}
// API 89: อุ่นสำเนาตารางในแคชทุกชั่วโมง (06–20 น.) · ผู้ใช้ที่เข้าระบบ / โหลดข้อมูลไม่ต้องรออ่านชีตเต็ม · ตั้งพร้อมสำรองข้อมูลอัตโนมัติ
function snapTrigger_() {
  const ts = ScriptApp.getProjectTriggers();
  if (ts.some(t => t.getHandlerFunction() === 'snapWarm')) return false;
  ScriptApp.newTrigger('snapWarm').timeBased().everyHours(1).create();
  return true;
}
function snapWarm(e) {
  ownerRun_(e);   // API 140
  try { ntfDueRun_(); } catch (x) { console.log('snapWarm ntfDueRun_ ' + x); }   // API 150: สำรองของตัวตั้งเวลา ntfDue
  try { const s0 = ss_(); dmpEnsure_(s0, readConfig_(s0) || {}, 'warm'); } catch (x) { console.log('snapWarm dmpEnsure_ ' + x); }   // API 219: สำรองของตัวตั้งเวลาเวร MP
  const ss = ss_(), h = +Utilities.formatDate(new Date(), tz_(ss), 'H');
  if (h < 6 || h > 20) return 'night';
  const config = readConfig_(ss), user = { via: 'google', isAdmin: true, name: 'snapWarm', username: '', role: '' };
  REQ_.snapAge = 40 * 60000;   // สำเนาที่อายุเกิน 40 นาที = อ่านชีตใหม่ (ผู้ใช้ใช้ได้ถึง 1 ชั่วโมง จึงไม่เจอสำเนาเก่า)
  const out = tablesFor_(ss, config, user, guestNeeds_(user, config), { pack: 1 });
  return JSON.stringify(out.src || {});
}
// ทริกเกอร์รายวัน (เรียกจากหน้าเว็บได้ด้วย จึงไม่ทำซ้ำถ้าสำรองอัตโนมัติไปแล้วภายใน 12 ชั่วโมง)
function backupDaily(e) {
  ownerRun_(e);   // API 140: หน้าเว็บสั่งสำรองเองไม่ได้ (แอดมินใช้ปุ่ม สำรองตอนนี้ ในตั้งค่า)
  try { regArchive_(ss_(), readConfig_(ss_()) || {}, false); } catch (e) { console.log('backupDaily regArchive_ ' + e); }   // API 89: ย้ายผู้ป่วยเก่าตอนกลางคืน
  try { withLock_(() => trashPrune_(ss_())); } catch (e) { console.log('backupDaily trashPrune_ ' + e); }   // API 93: ถังขยะเกิน 90 วัน · 204: ลบแถวภายใต้ล็อก (กู้คืนพร้อมกัน = แถวไม่เลื่อน)
  try { logArchive_(ss_()); } catch (e) { console.log('backupDaily logArchive_ ' + e); }   // 204: บันทึกเก่า → ไฟล์เก็บถาวร
  const last = backupState_();
  if (last.why === 'auto' && last.ok && Date.now() - Date.parse(last.at) < 12 * 36e5) return 'skip';
  backupRun_('auto');
  return 'ok';
}
// ครั้งแรก: เจ้าของกด Run ฟังก์ชันนี้ในหน้า Apps Script เพื่ออนุญาต Drive / Gmail / ทริกเกอร์ · ตั้งทริกเกอร์และสำรองหนึ่งครั้ง (ไม่ส่งอีเมล · ไม่เกินทุก 10 นาที)
function backupInstall(e) {
  ownerRun_(e);   // API 140
  const cache = CacheService.getScriptCache();
  if (cache.get('backupInstall')) return 'ทำไปแล้วเมื่อสักครู่';
  cache.put('backupInstall', '1', 600);
  const cfg = backupCfg_();
  backupTrigger_(cfg);
  const st = backupRun_('install', false);
  return st.ok ? 'ตั้งสำรองอัตโนมัติทุกวัน ' + cfg.hour + ':00 น. แล้ว · สำรองครั้งแรก: ' + st.url : 'สำรองไม่สำเร็จ: ' + st.err;
}
// หน้าตั้งค่า (แอดมิน)
function backupStatus(token) {
  backupAdmin_(token);
  let trigger = null, auth = true;
  try { trigger = ScriptApp.getProjectTriggers().some(t => t.getHandlerFunction() === 'backupDaily'); } catch (e) { auth = false; }
  if (trigger) { try { snapTrigger_(); } catch (e) { /* ครั้งหน้า */ } }   // API 89: ระบบที่ตั้งสำรองไว้ก่อน = ตั้งอุ่นแคชให้เมื่อแอดมินเปิดหน้าตั้งค่า
  return { cfg: backupCfg_(), state: backupState_(), trigger: trigger, auth: auth, to: backupTo_() };
}
function backupSave(cfg, token) {
  backupAdmin_(token);
  const c = backupCfg_(cfg);
  PropertiesService.getScriptProperties().setProperty(BACKUP_CFG, JSON.stringify(c));
  try { backupTrigger_(c); } catch (e) { throw new Error('บันทึกแล้ว แต่ตั้งสำรองอัตโนมัติไม่ได้ · เจ้าของต้องเปิด Apps Script แล้วกด Run ฟังก์ชัน backupInstall หนึ่งครั้งเพื่ออนุญาต (' + (e && e.message || e) + ')'); }
  return backupStatus(token);
}
function backupNow(mail, token) {
  backupAdmin_(token);
  const cache = CacheService.getScriptCache();
  if (cache.get('backupNow')) throw new Error('เพิ่งสำรองไปเมื่อไม่ถึง 1 นาทีที่แล้ว');
  cache.put('backupNow', '1', 60);
  backupRun_('manual', mail === true);
  return backupStatus(token);
}
// แจ้งเตือนทางอีเมลถึงเจ้าของ (เรื่องเดียวกันไม่เกินชั่วโมงละครั้ง) · ส่งไม่ได้ไม่ทำให้งานหลักล้ม
function alert_(kind, subject, text) {
  if (PRACTICE_) return false;   // API 95: โหมดฝึกใช้ไม่ส่งอีเมล
  try {
    const cfg = backupCfg_(), to = backupTo_();
    if (!cfg.alerts || !to) return false;
    const cache = CacheService.getScriptCache(), key = 'alert_' + String(kind).slice(0, 200);
    if (cache.get(key)) return false;
    cache.put(key, '1', 3600);
    const title = appTitle_();
    MailApp.sendEmail({ to: to, subject: '[แจ้งเตือน] ' + title + ' · ' + subject, body: text + '\n\nปิดการแจ้งเตือนได้ที่ หน้าเว็บ → ตั้งค่า → สำรองข้อมูล', name: title });
    return true;
  } catch (e) { console.log('alert_ ' + e); return false; }
}
// ลบข้อมูลจำนวนมาก (นับจากประวัติการบันทึกของคำขอนี้)
function alertDeletes_(rows) {
  if (PRACTICE_) return;
  const del = rows.filter(r => r[6] === 'del');
  if (!del.length) return;
  const who = String(del[0][1] || del[0][2] || 'ไม่ทราบชื่อ'), acct = String(del[0][2] || who), cache = CacheService.getScriptCache();
  const dk = 'delday_' + acct + '_' + String(del[0][0]).slice(0, 10), n = +(cache.get(dk) || 0) + del.length;
  cache.put(dk, String(n), 86400);
  if (del.length >= DEL_ALERT_ONCE || (n >= DEL_ALERT_DAY && n - del.length < DEL_ALERT_DAY)) {
    const tables = {};
    del.forEach(r => { tables[r[3]] = (tables[r[3]] || 0) + 1; });
    alert_('del_' + acct, 'ลบข้อมูลจำนวนมาก', who + ' (' + acct + ') ลบ ' + del.length + ' รายการในครั้งเดียว · วันนี้รวม ' + n + ' รายการ\nตาราง: ' + Object.keys(tables).map(k => k + ' ' + tables[k]).join(', ') + '\n\nดูรายละเอียดที่ชีต ' + AUDIT_SHEET + ' หรือ ประวัติการบันทึก ในแต่ละแถบ · กู้คืนจากไฟล์สำรองได้');
  }
}

/* ---------- RT-STORE (คลังวัสดุ RTT): แจ้งการเบิกวัสดุ → ข้อความส่วนตัว + Telegram ส่วนตัวของแอดมินคลัง ----------
 * RT-STORE เป็นโปรเจกต์ Apps Script อีกตัว (เจ้าของเดียวกัน) · ทุกการเบิก / ยกเลิกใบเบิก RT-STORE เขียนหนึ่งแถวลงชีต RTStoreQueue ในไฟล์ข้อมูลนี้
 * แล้วเรียก …/exec ของระบบนี้ (POST a=store) ให้ส่งทันที · ไม่มีรหัสลับ: หัวข้อ ข้อความ และผู้รับ มาจากชีตในไฟล์ข้อมูลนี้เท่านั้น
 * (เขียนได้เฉพาะคนที่แก้ไฟล์นี้ได้) คำขอจากภายนอกทำได้แค่ให้ส่งแถวที่ค้างอยู่เร็วขึ้น
 * แถว: id · เวลา · ถึง (ชื่อผู้ใช้ LPCH=ชื่อที่แสดง คั่นด้วย ,) · หัวข้อ · ข้อความ · ผล (ระบบนี้เขียน: ส่งแล้ว · ข้อความส่วนตัว n คน · Telegram n คน)
 * ข้อความส่วนตัว = กล่องข้อความของ RT Hub (ไม่ส่งสำเนาอีเมล) · Telegram = สำเนาเข้า Telegram ส่วนตัวที่ผู้รับเชื่อมไว้ใน RT Hub (tgDm_ · ปิดได้ที่ ตั้งค่า เหมือนข้อความอื่น)
 * ส่งครั้งละไม่เกิน 20 แถว · เก็บแถวล่าสุด STQ_KEEP แถว
 */
const STQ_SHEET = 'RTStoreQueue', STQ_KEEP = 300, STQ_FROM = 'RT-STORE คลังวัสดุ';
function doPost(e) {
  let out = { ok: false };
  try {
    const p = (e && e.parameter) || {};
    if (String(p.a || '') === 'store') out = storeDrain_();
  } catch (err) { out = { ok: false, err: String((err && err.message) || err).slice(0, 200) }; }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}
// ผู้รับ: "somchai=สมชาย ใจดี, manee=มานี" → [{ acc, name }] (ชื่อผู้ใช้ตัวเล็ก · ไม่ซ้ำ · ไม่เกิน MSG_MAX_TO คน)
function storeTo_(v) {
  const seen = {};
  return String(v == null ? '' : v).split(',').map(s => {
    const i = s.indexOf('='), acc = (i >= 0 ? s.slice(0, i) : s).trim().toLowerCase().slice(0, 120), name = (i >= 0 ? s.slice(i + 1) : '').trim().slice(0, 120);
    return { acc: acc, name: name || acc };
  }).filter(x => x.acc && /^[a-z0-9._@+-]+$/.test(x.acc) && !seen[x.acc] && (seen[x.acc] = true)).slice(0, MSG_MAX_TO);
}
/** ส่งแถวที่ยังไม่ส่ง · คืน { ok, sent } */
function storeDrain_() {
  if (PRACTICE_) return { ok: false, err: 'practice' };
  const ss = ss_(), sh = ss.getSheetByName(STQ_SHEET);
  if (!sh || sh.getLastRow() < 2) return { ok: true, sent: 0 };
  const now = new Date(), stamp = now.toISOString();
  // จองแถวภายใต้ล็อก (กันสองคำขอส่งซ้ำ) · "กำลังส่ง" ค้างเกิน 10 นาที (คำขอก่อนหน้าหยุดกลางทาง) = ส่งใหม่
  const items = withLock_(() => {
    const n = sh.getLastRow() - 1;
    if (n < 1) return [];
    const vals = sh.getRange(2, 1, n, 6).getValues(), out = [];
    vals.forEach((r, i) => {
      const id = String(r[0]).trim(), st = String(r[5]).trim();
      if (!id || out.length >= 20) return;
      if (st && !(st.indexOf('กำลังส่ง ') === 0 && now - Date.parse(st.slice(9)) > 600000)) return;
      out.push({ id: id, row: i + 2, to: storeTo_(r[2]), title: String(r[3]).trim().slice(0, 120), text: String(r[4]).trim().slice(0, 1000) });
    });
    out.forEach(x => sh.getRange(x.row, 6).setValue('กำลังส่ง ' + stamp));
    return out;
  });
  if (!items.length) return { ok: true, sent: 0 };
  const cfg = readConfig_(ss) || {}, tgOff = (cfg.msg || {}).tg === false, res = {};
  items.forEach(x => {
    try {
      if (!x.to.length) { res[x.id] = 'ไม่ส่ง: ไม่มีผู้รับ'; return; }
      if (!x.title && !x.text) { res[x.id] = 'ไม่ส่ง: ไม่มีข้อความ'; return; }
      const rows = inboxPost_(cfg, { acc: '', name: STQ_FROM }, x.to, 'msg', x.title, x.text, 'store|' + x.id.slice(0, 80), false, []);
      const tg = +rows.tg || 0, none = x.to.filter(t => !tgUserOf_(t.acc)).map(t => t.name);
      res[x.id] = 'ส่งแล้ว ' + stamp + ' · ข้อความส่วนตัว ' + rows.length + ' คน · Telegram ' + tg + ' คน' +
        (tgOff ? ' (RT Hub ปิดสำเนา Telegram)' : none.length ? ' · ยังไม่เชื่อม Telegram: ' + none.join(', ') : '');
    } catch (e) { res[x.id] = 'ผิดพลาด ' + stamp + ': ' + String((e && e.message) || e).slice(0, 150); }
  });
  // เขียนผล (หาแถวจาก id ใหม่ · ระหว่างส่งอาจมีแถวถูกลบ) แล้วลบแถวเก่าที่ส่งแล้วให้เหลือ STQ_KEEP แถว
  withLock_(() => {
    const n = sh.getLastRow() - 1;
    if (n < 1) return;
    const vals = sh.getRange(2, 1, n, 6).getValues();
    vals.forEach((r, i) => { const v = res[String(r[0]).trim()]; if (v) { sh.getRange(i + 2, 6).setValue(v); vals[i][5] = v; } });
    let old = 0;
    while (old < vals.length - STQ_KEEP && String(vals[old][5]).trim() && String(vals[old][5]).indexOf('กำลังส่ง ') !== 0) old++;
    if (old > 0) sh.deleteRows(2, old);
  });
  return { ok: true, sent: items.length };
}
