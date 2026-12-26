// Runs lamaran-chef.gs in Node with in-memory stand-ins for the Google services.
const vm = require('vm'), fs = require('fs'), path = require('path');
const repo = path.join(__dirname, '..', '..');
module.exports = function start({ me = 'me@gmail.com', jobs, employers, cvs = ['CV NZ.pdf', 'CV NL.pdf', 'CV UMUM.pdf'], seek } = {}) {
  const props = {}, sent = [], sheets = {}, triggers = [], w = { me, sent, sheets, triggers, failMail: false };
  const file = (id, name) => ({ getId: () => id, getName: () => name, getLastUpdated: () => new Date(0), getMimeType: () => 'application/pdf',
    getBlob: () => ({ getContentType: () => 'application/pdf', setName(n) { this.name = n; this.id = id; return this; } }) });
  w.files = cvs.map((n, i) => file('f' + i, n)); w.file = file;
  const folder = { getId: () => 'folder', getUrl: () => 'https://drive.google.com/folder', getFiles: () => { let i = 0; const l = w.files.slice(); return { hasNext: () => i < l.length, next: () => l[i++] }; } };
  const sheet = name => { const d = []; const store = v => {
    if (typeof v === 'string' && v[0] === "'") return v.slice(1);
    if (typeof v === 'string' && /^[=+]/.test(v)) throw new Error('would become a formula: ' + v);
    return v; };
  const s = { d, setName(n) { sheets[n] = s; return s; }, appendRow(r) { d.push(r.map(store)); }, setFrozenRows() {}, setColumnWidth() {}, getLastRow: () => d.length,
    getDataRange: () => ({ getValues: () => d.map(r => r.slice()) }),
    getRange: (r, c) => ({ setValue(v) { d[r - 1][c - 1] = store(v); }, setValues(v) { v.forEach((x, i) => { d[r - 1 + i] = d[r - 1 + i] || []; x.forEach((y, k) => { d[r - 1 + i][c - 1 + k] = store(y); }); }); } }) };
  sheets[name] = s; return s; };
  const book = { getId: () => 'book', getUrl: () => 'https://docs.google.com/sheet', getSheets: () => [sheet('first')], insertSheet: sheet, getSheetByName: n => sheets[n] };
  const ctx = vm.createContext({
    console: { log() {} },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k] || null, setProperty: (k, v) => { props[k] = v; } }), getUserProperties: () => ({ getProperty: k => props[k] || null, setProperty: (k, v) => { props[k] = v; } }) },
    SpreadsheetApp: { create: () => book, openById: () => book, flush() {} },
    DriveApp: { createFolder: () => folder, getFolderById: () => folder, getFileById: id => w.files.find(f => f.getId() === id) },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    ScriptApp: { getProjectTriggers: () => triggers.slice(), deleteTrigger: t => triggers.splice(triggers.indexOf(t), 1), getService: () => ({ getUrl: () => 'https://script.google.com/x/exec' }),
      newTrigger: f => { const b = { timeBased: () => b, everyDays: () => b, atHour: () => b, inTimezone: () => b, create: () => triggers.push(f) }; return b; } },
    Session: { getEffectiveUser: () => ({ getEmail: () => w.me }) },
    Gmail: { Users: { Messages: {
      list: (u, o) => { if (w.failGmail) throw new Error('no permission'); w.query = o.q; return { messages: seek.map((m, i) => ({ id: String(i) })) }; },
      get: (u, id) => ({ payload: { headers: [{ name: 'From', value: seek[id].from }], mimeType: 'multipart/alternative', parts: [
        { mimeType: 'text/plain', body: { data: [...Buffer.from('plain')] } }, { mimeType: 'text/html', body: { data: [...Buffer.from(seek[id].html)] } }] } }),
    } } },
    MailApp: { sendEmail: m => { if (w.failMail) throw new Error('quota'); sent.push(m); } },
    Utilities: { newBlob: b => ({ getDataAsString: () => Buffer.from(b).toString('utf8') }), getUuid: () => String(Math.random()), formatDate: d => new Date(d.getTime() + 7 * 36e5).toISOString().slice(0, 16).replace('T', ' ') },
    UrlFetchApp: { fetch: u => ({ getResponseCode: () => 200, getContentText: () => (/employers/.test(u) ? employers && JSON.stringify(employers) : jobs && JSON.stringify(jobs))
      || fs.readFileSync(path.join(repo, 'docs', /employers/.test(u) ? 'employers.json' : 'jobs.json'), 'utf8') }) },
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'lamaran-chef.gs'), 'utf8') + (seek ? '\n' + fs.readFileSync(path.join(__dirname, '..', 'seek-alert.gs'), 'utf8') : '') + '\n;Object.assign(this,{classify,PAGE})', ctx);
  w.app = ctx;
  // Like google.script.run: the page gets null for the whole answer when any value in it cannot be passed on.
  w.call = (f, ...a) => {
    const bad = v => v === undefined ? false : typeof v === 'number' ? !Number.isFinite(v) : typeof v === 'function' || Object.prototype.toString.call(v) === '[object Date]'
      || (v !== null && typeof v === 'object' && Object.values(v).some(bad));
    const r = ctx[f](...a); return bad(r) ? null : r === undefined ? null : JSON.parse(JSON.stringify(r));
  };
  w.state = () => JSON.parse(w.call('muat'));
  return w;
};
