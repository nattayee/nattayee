/*
 * จำลอง Google Apps Script (SpreadsheetApp, CacheService, ฯลฯ) แบบเก็บในหน่วยความจำ
 * ใช้ทดสอบ Code.gs ใน Node และทำหน้าเดโมในเบราว์เซอร์ (google.script.run)
 */
(function (root) {
  'use strict';

  function isBlank(v) { return v === '' || v === null || v === undefined; }

  function colNum(letters) {
    var n = 0;
    for (var i = 0; i < letters.length; i++) n = n * 26 + (letters.charCodeAt(i) - 64);
    return n;
  }

  function Sheet(name) { this.name = name; this.data = []; this.formats = {}; this.notes = {}; this.maxCols = 26; }
  Sheet.prototype.getMaxColumns = function () { return this.maxCols; };
  Sheet.prototype.insertColumnsAfter = function (after, n) { this.maxCols += n; };
  Sheet.prototype.getMaxRows = function () { return Math.max(1000, this.data.length); };
  Sheet.prototype.insertRowsAfter = function () {};
  Sheet.prototype.getName = function () { return this.name; };
  Sheet.prototype.getLastRow = function () {
    for (var i = this.data.length - 1; i >= 0; i--) {
      var r = this.data[i];
      if (r && r.some(function (v) { return !isBlank(v); })) return i + 1;
    }
    return 0;
  };
  Sheet.prototype.getLastColumn = function () {
    var m = 0;
    this.data.forEach(function (r) {
      if (!r) return;
      for (var i = r.length - 1; i >= 0; i--) if (!isBlank(r[i])) { m = Math.max(m, i + 1); break; }
    });
    return m;
  };
  Sheet.prototype.getRange = function (a, b, c, d) {
    if (typeof a === 'string') {
      var m = /^([A-Z]+)(\d+)?(?::([A-Z]+)(\d+)?)?$/.exec(a);
      if (!m) throw new Error('mock: unsupported A1 ' + a);
      var r1 = Number(m[2] || 1), c1 = colNum(m[1]);
      var c2 = m[3] ? colNum(m[3]) : c1;
      var r2 = m[4] ? Number(m[4]) : (m[3] ? Math.max(this.getLastRow(), r1) : r1);
      return new Range(this, r1, c1, r2 - r1 + 1, c2 - c1 + 1);
    }
    return new Range(this, a, b, c || 1, d || 1);
  };
  Sheet.prototype.deleteRow = function (r) {
    this.data.splice(r - 1, 1);
    var moved = {}, notes = this.notes;
    Object.keys(notes).forEach(function (k) { var p = k.split(','), rr = Number(p[0]); if (rr === r) return; moved[(rr > r ? rr - 1 : rr) + ',' + p[1]] = notes[k]; });
    this.notes = moved;
  };
  Sheet.prototype.setFrozenRows = function () {};
  Sheet.prototype.setFrozenColumns = function () {};
  Sheet.prototype.clear = function () { this.data = []; };
  Sheet.prototype.cell = function (r, c) { var row = this.data[r - 1]; return row && !isBlank(row[c - 1]) ? row[c - 1] : ''; };
  Sheet.prototype.put = function (r, c, v) {
    while (this.data.length < r) this.data.push([]);
    var row = this.data[r - 1];
    while (row.length < c) row.push('');
    row[c - 1] = v;
  };

  function Range(sh, r, c, nr, nc) { this.sh = sh; this.r = r; this.c = c; this.nr = nr; this.nc = nc; }
  Range.prototype.getValues = function () {
    if (this.c + this.nc - 1 > this.sh.maxCols) throw new Error('mock: range is outside the sheet (' + this.sh.maxCols + ' columns)');
    var out = [];
    for (var i = 0; i < this.nr; i++) {
      var row = [];
      for (var j = 0; j < this.nc; j++) row.push(this.sh.cell(this.r + i, this.c + j));
      out.push(row);
    }
    return out;
  };
  Range.prototype.getValue = function () { return this.sh.cell(this.r, this.c); };
  Range.prototype.setValue = function (v) {
    if (this.c > this.sh.maxCols) throw new Error('mock: column ' + this.c + ' is outside the sheet (' + this.sh.maxCols + ' columns)');
    this.sh.put(this.r, this.c, v); return this;
  };
  Range.prototype.setValues = function (v) {
    if (v.length !== this.nr || v.some(function (row) { return row.length !== this.nc; }, this)) {
      throw new Error('mock: setValues size mismatch ' + v.length + 'x' + (v[0] || []).length + ' vs ' + this.nr + 'x' + this.nc);
    }
    if (this.c + this.nc - 1 > this.sh.maxCols) throw new Error('mock: range is outside the sheet (' + this.sh.maxCols + ' columns)');
    for (var i = 0; i < this.nr; i++) for (var j = 0; j < this.nc; j++) this.sh.put(this.r + i, this.c + j, v[i][j]);
    return this;
  };
  Range.prototype.setFormulas = Range.prototype.setValues;
  Range.prototype.setFormula = Range.prototype.setValue;
  Range.prototype.getFormula = function () { var v = this.getValue(); return typeof v === 'string' && v.charAt(0) === '=' ? v : ''; };
  Range.prototype.getNotes = function () {
    var out = [];
    for (var i = 0; i < this.nr; i++) { var row = []; for (var j = 0; j < this.nc; j++) row.push(this.sh.notes[(this.r + i) + ',' + (this.c + j)] || ''); out.push(row); }
    return out;
  };
  Range.prototype.getNote = function () { return this.sh.notes[this.r + ',' + this.c] || ''; };
  Range.prototype.setNote = function (v) { if (v) this.sh.notes[this.r + ',' + this.c] = String(v); else delete this.sh.notes[this.r + ',' + this.c]; return this; };
  Range.prototype.setNumberFormat = function () { return this; };
  Range.prototype.merge = function () { return this; };

  function Spreadsheet() { this.sheets = []; }
  Spreadsheet.prototype.getId = function () { return 'mock-spreadsheet'; };
  Spreadsheet.prototype.getSheetByName = function (n) { return this.sheets.filter(function (s) { return s.name === n; })[0] || null; };
  Spreadsheet.prototype.insertSheet = function (n) { var s = new Sheet(n); this.sheets.push(s); return s; };

  var ss = new Spreadsheet();
  /* ไฟล์ข้อมูลของ RT Hub จำลอง (ชีต Config: rooms, ct) · openById(hub.id) */
  var hub = { id: '1HubDemoSheetIdForRTHubConfig000', ss: new Spreadsheet() };
  (function () {
    var c = hub.ss.insertSheet('Config');
    c.getRange(1, 1, 3, 2).setValues([['key', 'value'], ['rooms', JSON.stringify(['Infinity-6023', 'Precise-3461', 'VersaHD-4406'])],
      ['ct', JSON.stringify({ rooms: [{ id: 'ct1', label: 'CT-1 (30)' }, { id: 'ct2', label: 'CT-2 (32)' }], masks: ['S'] })]]);
  })();
  /* หน้าเว็บ RT Hub จำลอง (…/exec POST a=store): ส่งแถวในชีต RTStoreQueue ของไฟล์ข้อมูล RT Hub เข้ากล่องข้อความ + Telegram ที่เชื่อมไว้
   * เหมือน storeDrain_ ใน Code.gs ของ RT Hub · hub.down = RT Hub รุ่นที่ยังไม่มี doPost */
  hub.url = 'https://script.google.com/macros/s/AKfycbDemoRTHubWebAppForRTStore0000/exec';
  hub.inbox = []; hub.tgLinked = { admin: 1 }; hub.down = false;
  function hubExec(url, payload) {
    if (String(url) !== hub.url) return null;
    if (hub.down) return { code: 200, text: '<!DOCTYPE html><html><body>Script function not found: doPost</body></html>' };
    var a = payload && typeof payload === 'object' ? payload.a : '';
    if (a !== 'store') return { code: 200, text: JSON.stringify({ ok: false }) };
    var sh = hub.ss.getSheetByName('RTStoreQueue'), sent = 0, now = new Date().toISOString();
    for (var r = 2; sh && r <= sh.getLastRow(); r++) {
      if (!sh.cell(r, 1) || sh.cell(r, 6)) continue;
      var to = String(sh.cell(r, 3)).split(',').map(function (x) { var i = x.indexOf('='); return { acc: x.slice(0, i).trim(), name: x.slice(i + 1).trim() }; }).filter(function (x) { return x.acc; });
      to.forEach(function (x) { hub.inbox.push({ to: x.acc, title: sh.cell(r, 4), text: sh.cell(r, 5), tg: !!hub.tgLinked[x.acc] }); });
      var linked = to.filter(function (x) { return hub.tgLinked[x.acc]; }), none = to.filter(function (x) { return !hub.tgLinked[x.acc]; }).map(function (x) { return x.name; });
      sh.put(r, 6, 'ส่งแล้ว ' + now + ' · ข้อความส่วนตัว ' + to.length + ' คน · Telegram ' + linked.length + ' คน' + (none.length ? ' · ยังไม่เชื่อม Telegram: ' + none.join(', ') : ''));
      sent++;
    }
    return { code: 200, text: JSON.stringify({ ok: true, sent: sent }) };
  }
  var cache = {};
  var props = {};
  var sentMail = [];
  var clock = { offset: 0 };
  var webUrl = { url: 'https://script.google.com/macros/s/DEMO/exec' };

  /* LPCH RO Workspace จำลอง (API doPost ของระบบบัญชีกลาง) */
  var lpch = {
    users: [
      { username: 'admin', password: '1234', fullName: 'ผู้ดูแลระบบ (ตัวอย่าง)', role: 'MP', email: 'admin@example.com', status: 'active', isAdmin: true },
      { username: 'somchai', password: '1234', fullName: 'สมชาย ใจดี', role: 'RTT', email: 'somchai@example.com', status: 'active', isAdmin: false },
      { username: 'manee', password: '1234', fullName: 'มานี มีนา', role: 'Nurse', email: '', status: 'active', isAdmin: false },
      { username: 'piti', password: '1234', fullName: 'ปิติ พอใจ', role: 'RTT', email: '', status: 'suspended', isAdmin: false }
    ],
    sessions: {}, tickets: {}, calls: []
  };
  function rnd32() { var h = ''; for (var i = 0; i < 32; i++) h += (Math.random() * 16 | 0).toString(16); return h; }
  function lpchApi(req) {
    lpch.calls.push(req.action);
    var find = function (login) { login = String(login || '').toLowerCase(); return lpch.users.filter(function (u) { return u.username === login || (u.email && u.email.toLowerCase() === login); })[0]; };
    var pub = function (u) { return { username: u.username, fullName: u.fullName, role: u.role, email: u.email, status: u.status, isAdmin: u.isAdmin }; };
    var need = function (t) { var u = find(lpch.sessions[t]); if (!u || u.status !== 'active') throw new Error('session_expired'); return u; };
    var session = function (u) { var t = 'tok' + rnd32(); lpch.sessions[t] = u.username; return t; };
    var u;
    switch (req.action) {
      case 'login':
        u = find(req.username);
        if (!u || u.password !== req.password) throw new Error('ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง');
        if (u.status !== 'active') throw new Error('บัญชีของคุณถูกระงับการใช้งาน');
        return { token: session(u), user: pub(u) };
      case 'me': return { user: pub(need(req.token)) };
      case 'logout': delete lpch.sessions[req.token]; return {};
      case 'directory':
        need(req.token);
        return { users: lpch.users.filter(function (x) { return x.status === 'active'; }).map(function (x) { return { username: x.username, fullName: x.fullName, role: x.role }; }) };
      case 'ssoTicket': u = need(req.token); var tk = rnd32() + rnd32(); lpch.tickets[tk] = u.username; return { ticket: tk };
      case 'ssoRedeem':
        var who = lpch.tickets[String(req.ticket || '')];
        if (!who) throw new Error('ลิงก์เข้าสู่ระบบหมดอายุหรือถูกใช้ไปแล้ว กรุณาเข้าสู่ระบบอีกครั้ง');
        delete lpch.tickets[req.ticket];
        return { token: session(find(who)), user: pub(find(who)) };
      default: throw new Error('ไม่รู้จักคำสั่ง ' + req.action);
    }
  }

  function htmlOut(html) {
    var o = {
      getContent: function () { return html; },
      setTitle: function () { return o; }, addMetaTag: function () { return o; }
    };
    return o;
  }

  var G = {
    SpreadsheetApp: {
      getActiveSpreadsheet: function () { return ss; },
      openById: function (id) { if (id === hub.id) return hub.ss; if (/^1Missing/.test(id)) throw new Error('ไม่มีสิทธิ์เข้าถึงไฟล์ ' + id); return ss; },
      getUi: function () {
        var menu = { addItem: function () { return menu; }, addSeparator: function () { return menu; }, addToUi: function () {} };
        return { createMenu: function () { return menu; }, alert: function () {}, showModalDialog: function () {} };
      }
    },
    LockService: { getScriptLock: function () { return { waitLock: function () {}, tryLock: function () { return true; }, releaseLock: function () {} }; } },
    CacheService: {
      getScriptCache: function () {
        return {
          get: function (k) { var e = cache[k]; return e && e.exp > Date.now() + clock.offset ? e.v : null; },
          put: function (k, v, ttl) { cache[k] = { v: String(v), exp: Date.now() + clock.offset + (ttl || 600) * 1000 }; },
          remove: function (k) { delete cache[k]; },
          putAll: function (o, ttl) { var self = this; Object.keys(o).forEach(function (k) { self.put(k, o[k], ttl); }); },
          getAll: function (keys) { var self = this, out = {}; keys.forEach(function (k) { var v = self.get(k); if (v !== null) out[k] = v; }); return out; }
        };
      }
    },
    PropertiesService: {
      getScriptProperties: function () {
        return { getProperty: function (k) { return props[k] || null; }, setProperty: function (k, v) { props[k] = String(v); },
          deleteProperty: function (k) { delete props[k]; }, getProperties: function () { return Object.assign({}, props); } };
      }
    },
    Utilities: {
      base64Decode: function (b64) { return { b64: b64 }; },
      newBlob: function (bytes, type, name) { return { dataUrl: 'data:' + type + ';base64,' + bytes.b64, type: type, name: name }; },
      getUuid: function () {
        return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
          var r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16);
        });
      }
    },
    DriveApp: (function () {
      var trashed = [], created = [];
      var seq = 0;
      function driveId() { seq++; return ('1QrFile' + seq + 'xxxxxxxxxxxxxxxxxxxxxxxx').slice(0, 28); }
      function folder(id) { return { getId: function () { return id; }, getUrl: function () { return 'https://drive.google.com/drive/folders/' + encodeURIComponent(id); }, createFolder: function (n) { return folder('folder-' + n); },
        createFile: function (blob) { var f = file(/QR/.test(id) ? driveId() : blob.dataUrl); created.push({ id: f.getId(), name: blob.name, folder: id }); return f; } }; }
      function file(id) { return { getId: function () { return id; }, setSharing: function () {}, setTrashed: function () { trashed.push(id); }, getParents: function () { return { next: function () { return folder('parent'); } }; } }; }
      return {
        Access: { ANYONE_WITH_LINK: 'ANYONE_WITH_LINK' }, Permission: { VIEW: 'VIEW' }, trashed: trashed, created: created,
        getFolderById: function (id) { return folder(id); }, createFolder: function (n) { return folder('folder-' + n); },
        getFileById: function (id) { return file(id); }
      };
    })(),
    MailApp: { sendEmail: function (to, subject, body) { sentMail.push({ to: to, subject: subject, body: body }); } },
    ScriptApp: { getService: function () { return { getUrl: function () { return webUrl.url; } }; } },
    HtmlService: {
      createHtmlOutputFromFile: function (name) { return htmlOut('<!DOCTYPE html><html><head><title>' + name + '</title></head><body></body></html>'); },
      createHtmlOutput: function (html) { return htmlOut(String(html)); }
    },
    UrlFetchApp: {
      fetchAll: function (reqs) { var self = this; return reqs.map(function (r) { return self.fetch(r.url, r); }); },
      fetch: function (url, opts) {
        var h = hubExec(url, opts && opts.payload);
        if (h) return { getContentText: function () { return h.text; }, getResponseCode: function () { return h.code; } };
        var req = {}, out;
        try { req = JSON.parse((opts && opts.payload) || '{}'); } catch (e) {}
        try { out = Object.assign({ ok: true }, lpchApi(req)); } catch (e) { out = { ok: false, error: e.message }; }
        var text = JSON.stringify(out);
        return { getContentText: function () { return text; }, getResponseCode: function () { return 200; } };
      }
    }
  };

  /** ใส่ข้อมูลตัวอย่าง: data = { items:[{code,name,cat,unit,loc,min}], log:[[...10 cols]], staff:[], rooms:[], settings:[[k,v]] } */
  function seed(data, codeApi) {
    ss.sheets = [];
    var items = ss.insertSheet('วัสดุ');
    items.getRange(1, 1, 1, 9).setValues([['รหัส', 'ชื่อวัสดุ', 'หมวด', 'หน่วย', 'ที่เก็บ', 'จุดสั่งซื้อ', 'คงเหลือ', 'สถานะ', 'หมายเหตุ']]);
    if (data.items.length) {
      items.getRange(2, 1, data.items.length, 6).setValues(data.items.map(function (it) {
        return [it.code, it.name, it.cat, it.unit, it.loc || '', it.min === null || it.min === undefined ? '' : it.min];
      }));
    }
    var log = ss.insertSheet('บันทึก');
    log.getRange(1, 1, 1, 10).setValues([['วันเวลา', 'เลขที่', 'ประเภท', 'รหัส', 'ชื่อวัสดุ', 'จำนวน', 'หน่วย', 'ห้อง', 'ผู้เบิก/ผู้บันทึก', 'หมายเหตุ']]);
    if (data.log.length) {
      log.getRange(2, 1, data.log.length, 10).setValues(data.log.map(function (r) {
        var x = r.slice();
        if (typeof x[0] === 'string') x[0] = new Date(x[0].replace(' ', 'T'));
        return x;
      }));
    }
    var st = ss.insertSheet('ตั้งค่า');
    var n = Math.max(data.staff.length, data.rooms.length, (data.settings || []).length) + 1;
    for (var i = 0; i < n; i++) {
      if (i === 0) { st.getRange(1, 1, 1, 6).setValues([['ผู้เบิก', '', 'ห้อง', '', 'หัวข้อ', 'ค่า']]); continue; }
      if (data.staff[i - 1]) st.put(i + 1, 1, data.staff[i - 1]);
      if (data.rooms[i - 1]) st.put(i + 1, 3, data.rooms[i - 1]);
      var kv = (data.settings || [])[i - 1];
      if (kv) { st.put(i + 1, 5, kv[0]); st.put(i + 1, 6, kv[1]); }
    }
    if (codeApi && codeApi.itemFormulaRows_) {
      items.getRange(2, 7, 250, 2).setFormulas(codeApi.itemFormulaRows_(250));
    }
  }

  function hasDate(v) {
    if (v instanceof Date) return true;
    if (v && typeof v === 'object') return Object.keys(v).some(function (k) { return hasDate(v[k]); });
    return false;
  }

  /** google.script.run / google.script.url สำหรับหน้าเดโม (เรียกฟังก์ชันใน Code.gs ที่โหลดไว้เป็น global) */
  function installClient(win, opts) {
    opts = opts || {};
    var delay = opts.delay === undefined ? 350 : opts.delay;
    function runner(ok, fail) {
      var target = {};
      return new Proxy(target, {
        get: function (_, name) {
          if (name === 'withSuccessHandler') return function (f) { return runner(f, fail); };
          if (name === 'withFailureHandler') return function (f) { return runner(ok, f); };
          return function () {
            var args = JSON.parse(JSON.stringify(Array.prototype.slice.call(arguments)));
            setTimeout(function () {
              try {
                var fn = win[name];
                if (typeof fn !== 'function') throw new Error('mock: no server function ' + String(name));
                var res = fn.apply(null, args);
                if (hasDate(res)) throw new Error('mock: server function ' + String(name) + ' returned a Date (Apps Script would return null)');
                res = res === undefined ? null : JSON.parse(JSON.stringify(res));
                if (opts.persistKey) save(opts.persistKey);
                if (ok) ok(res);
              } catch (e) {
                if (fail) fail({ message: e.message || String(e) }); else console.error(e);
              }
            }, delay);
          };
        }
      });
    }
    win.google = {
      script: {
        run: runner(null, null),
        url: {
          getLocation: function (cb) {
            var q = {};
            (opts.query || win.location.search || '').replace(/^\?/, '').split('&').forEach(function (kv) {
              if (!kv) return;
              var p = kv.split('=');
              q[decodeURIComponent(p[0])] = decodeURIComponent(p[1] || '');
            });
            setTimeout(function () { cb({ parameter: q, hash: '' }); }, 0);
          }
        }
      }
    };
  }

  /* เก็บสถานะเดโมไว้ใน sessionStorage เพื่อให้รีโหลดหน้า (สแกนชิ้นถัดไป) แล้วข้อมูลไม่หาย */
  function save(key) {
    try {
      var dump = {
        sheets: ss.sheets.map(function (s) {
          return { name: s.name, notes: s.notes, maxCols: s.maxCols, data: s.data.map(function (r) { return (r || []).map(function (v) { return v instanceof Date ? { $d: v.toISOString() } : v; }); }) };
        }),
        cache: cache, props: props, lpch: { sessions: lpch.sessions, tickets: lpch.tickets },
        hub: { inbox: hub.inbox, q: (function (q) { return q ? q.data : null; })(hub.ss.getSheetByName('RTStoreQueue')) }
      };
      sessionStorage.setItem(key, JSON.stringify(dump));
    } catch (e) {}
  }
  function restore(key) {
    try {
      var raw = sessionStorage.getItem(key);
      if (!raw) return false;
      var dump = JSON.parse(raw);
      ss.sheets = dump.sheets.map(function (x) {
        var s = new Sheet(x.name);
        s.data = x.data.map(function (r) { return r.map(function (v) { return v && v.$d ? new Date(v.$d) : v; }); });
        s.notes = x.notes || {}; if (x.maxCols) s.maxCols = x.maxCols;
        return s;
      });
      Object.keys(dump.cache || {}).forEach(function (k) { cache[k] = dump.cache[k]; });
      Object.keys(dump.props || {}).forEach(function (k) { props[k] = dump.props[k]; });
      if (dump.lpch) { Object.assign(lpch.sessions, dump.lpch.sessions || {}); Object.assign(lpch.tickets, dump.lpch.tickets || {}); }
      if (dump.hub) {
        hub.inbox = dump.hub.inbox || [];
        if (dump.hub.q) { var q = hub.ss.getSheetByName('RTStoreQueue') || hub.ss.insertSheet('RTStoreQueue'); q.data = dump.hub.q; }
      }
      return true;
    } catch (e) { return false; }
  }

  var api = {
    globals: G, seed: seed, ss: ss, sentMail: sentMail, clock: clock, webUrl: webUrl,
    installClient: installClient, Sheet: Sheet, save: save, restore: restore, lpch: lpch, lpchApi: lpchApi, props: props, hub: hub
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else {
    Object.keys(G).forEach(function (k) { root[k] = G[k]; });
    root.GasMock = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
