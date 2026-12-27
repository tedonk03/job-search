// ---------- Settings that can stay public ----------
const SITE = 'https://tedonk03.github.io/job-search/';
const TZ = 'Asia/Jakarta';
const NEW_PER_DAY = { siap: 10, cek: 10, seek: 15 };   // new cards added each morning, at most
const MAX_WAITING = { siap: 40, cek: 30, seek: 40 };   // stop adding when this many are still waiting
const SAME_ADDRESS_DAYS = 90;                // never email one address twice within this time
const COLS = ['id', 'daftar', 'negara', 'posisi', 'perusahaan', 'lokasi', 'link', 'sumber', 'alasan', 'agen', 'jenis', 'email',
  'subjek', 'isi', 'status', 'ditambahkan', 'dikirim', 'cv', 'catatan', 'kunci'];
const COUNTRY = { nz: 'Selandia Baru', au: 'Australia', nl: 'Belanda', ae: 'Uni Emirat Arab', qa: 'Qatar', sa: 'Arab Saudi', my: 'Malaysia', sg: 'Singapura', jp: 'Jepang' };
const GONE = 'Tidak ada lagi di daftar';
const HIDDEN = ['Dilewati', 'Tutup'];
const WAITING = ['Siap', 'Gagal'];
const AFTER = ['Terkirim', 'Dibalas', 'Wawancara', 'Diterima', 'Ditolak'];

// ---------- One-time setup: run this once from the editor ----------
function siapkan() {
  const p = PropertiesService.getScriptProperties();
  if (!p.getProperty('SHEET')) {
    const ss = SpreadsheetApp.create('Lamaran Chef (pribadi)');
    const s = ss.getSheets()[0].setName('Lamaran');
    s.appendRow(COLS); s.setFrozenRows(1);
    const c = ss.insertSheet('Pengaturan');
    c.getRange(1, 1, 8, 3).setValues([
      ['Isian', 'Nilai', 'Keterangan'],
      ['Nama lengkap', '', 'Sama seperti di paspor. Wajib.'],
      ['WhatsApp', '', "Dengan kode negara, contoh: '+62 812 0000 0000"],
      ['Pengalaman', '', 'Satu paragraf bahasa Inggris. Harus sama dengan CV. Wajib.'],
      ['Gmail untuk melamar', '', 'Email ke restoran hanya bisa dikirim dari akun ini.'],
      ['Mode uji coba', 'YA', 'YA = email hanya dikirim ke diri sendiri. TIDAK = dikirim ke restoran.'],
      ['Negara utama', 'nz', 'Lowongan negara ini masuk lebih dulu setiap pagi. Kode: nz, nl, au, ae, qa, sa, my. Kosong = semua sama.'],
      ['Maksimal kirim per hari', 15, '']]);
    c.setColumnWidth(2, 420);
    p.setProperty('SHEET', ss.getId());
  }
  if (!p.getProperty('FOLDER')) p.setProperty('FOLDER', DriveApp.createFolder('CV Lamaran Chef').getId());
  ScriptApp.getProjectTriggers().forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('setiapPagi').timeBased().everyDays(1).atHour(7).inTimezone(TZ).create();
  const n = ambilLowongan();
  console.log('Selesai. %s lowongan masuk.%s\nSheet: %s\nFolder CV: %s', n.siap + n.cek + n.seek, seekOn_() ? '\nSEEK: ' + seekStatus_() : '',
    SpreadsheetApp.openById(p.getProperty('SHEET')).getUrl(), DriveApp.getFolderById(p.getProperty('FOLDER')).getUrl());
}

// ---------- Sheet helpers ----------
function book_() {
  const id = PropertiesService.getScriptProperties().getProperty('SHEET');
  if (!id) throw new Error('Belum disiapkan. Jalankan fungsi "siapkan" dulu di editor.');
  return SpreadsheetApp.openById(id);
}
function settings_() {
  const v = book_().getSheetByName('Pengaturan').getDataRange().getValues(), o = {};
  v.slice(1).forEach(r => { o[String(r[0]).trim()] = String(r[1]).trim(); });
  return { name: o['Nama lengkap'] || '', phone: o['WhatsApp'] || '', experience: o['Pengalaman'] || '', account: mail_(o['Gmail untuk melamar']),
    test: (o['Mode uji coba'] || 'YA').toUpperCase() !== 'TIDAK', first: (o['Negara utama'] === undefined ? 'nz' : o['Negara utama']).toLowerCase(), max: Number(o['Maksimal kirim per hari']) || 15 };
}
// The leading apostrophe stores plain text, so an ad's title can never become a formula or a date.
const text_ = v => (v === '' || v == null ? '' : "'" + v);
function rows_(sheet) {
  return sheet.getDataRange().getValues().slice(1).map((r, i) => {
    const o = { row: i + 2 }; COLS.forEach((c, k) => { o[c] = r[k] instanceof Date ? stamp_(r[k]) : String(r[k]); }); return o;
  }).filter(o => o.id);
}
function save_(sheet, row, changes) {
  Object.keys(changes).forEach(k => sheet.getRange(row, COLS.indexOf(k) + 1).setValue(text_(changes[k])));
}
function stamp_(d) { return Utilities.formatDate(d || new Date(), TZ, 'yyyy-MM-dd HH:mm'); }
function daysSince_(s) { return s ? (Date.now() - new Date(s.replace(' ', 'T') + ':00+07:00').getTime()) / 864e5 : Infinity; }
// Agents post many different restaurants under one name, so their ads are also told apart by town.
const key_ = (cc, title, company, town) => [cc, title, String(company).replace(/careers at | international\b/gi, ''), town || ''].join('|').toLowerCase().replace(/[^\p{L}\p{N}|]+/gu, ' ').trim();
const mail_ = s => String(s || '').trim().toLowerCase();
function locked_(fn) {
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try { return fn(); } finally { SpreadsheetApp.flush(); lock.releaseLock(); }
}

// ---------- CV versions: files in the Drive folder named "CV NZ", "CV NL", "CV GULF", "CV UMUM" ----------
function cvs_() {
  const it = DriveApp.getFolderById(PropertiesService.getScriptProperties().getProperty('FOLDER')).getFiles(), out = {};
  while (it.hasNext()) {
    const f = it.next(), m = f.getName().toUpperCase().match(/\b(NZ|AU|NL|JP|GULF|MY|SG|UMUM)\b/);
    if (!m) continue;
    const at = f.getLastUpdated().getTime();
    if (!out[m[1]] || at > out[m[1]].at) out[m[1]] = { id: f.getId(), name: f.getName(), url: 'https://drive.google.com/file/d/' + f.getId() + '/view', at };
  }
  return out;
}
const cvCode_ = cc => (GULF_CC.indexOf(cc) >= 0 ? 'GULF' : String(cc).toUpperCase());
const cvFor_ = (all, cc) => all[cvCode_(cc)] || all.UMUM || null;

// ---------- Email drafts: interest first, then experience, visa last ----------
// Drafts are written when the page loads, so better wording or new details reach every unsent one.
// The Sheet holds an email's text only once it was sent, failed, or was typed there by hand.
const PLACE = { nz: 'New Zealand', nl: 'the Netherlands', au: 'Australia', ae: 'the UAE', qa: 'Qatar', sa: 'Saudi Arabia', my: 'Malaysia', sg: 'Singapore', jp: 'Japan' };
const VISA = {
  nz: 'an Accredited Employer Work Visa (AEWV)', nl: 'a combined residence and work permit (GVVA)',
  au: 'a Skills in Demand visa (subclass 482)', my: 'a foreign worker permit', sg: 'an S Pass',
};
function draft_(j, s) {
  const role = String(j.title || 'Chef').split(/\s+\|\s+/)[0].trim(), company = String(j.company).replace(/^careers at |^.* T\/A /i, '');
  const named = !j.agent && !/^unknown employer$/i.test(company), open = j.vacancy !== false;
  const asian = /^emp-/.test(j.id) || ASIAN.test(role + ' ' + company);
  const visa = (j.cc === 'nz' && INDONESIAN.test(role + ' ' + company) ? 'the Indonesia Special Work Visa (Indonesian chef) or ' : '') + (VISA[j.cc] || 'an employment visa');
  const interest = open
    ? `I am writing to apply for the ${role} position${named ? ' at ' + company : ' you advertised'}. I am very interested in this role, and I would love to `
      + (asian ? 'bring my dim sum and Chinese cuisine experience to your kitchen.' : 'bring my kitchen experience to your team.')
    : `I am a dim sum chef from Indonesia, and I am very interested in working at ${company}. I would love to bring my experience to your kitchen, and I would like to ask if you have an opening now or in the near future. I am open to any full-time chef position.`;
  return {
    subject: (open ? `Application for ${role}` : 'Dim sum chef interested in joining your team') + (s.name ? ` - ${s.name}` : ''),
    body: [named ? `Dear ${company} team,` : 'Dear Hiring Manager,', interest, s.experience,
      asian || !open ? '' : 'My background is in dim sum and Chinese cuisine, and I am keen to learn your menu and your way of working.',
      'I have attached my CV with more details. I would welcome the chance to talk with you by video call or WhatsApp.',
      `I currently live in Indonesia and I am willing to relocate to ${PLACE[j.cc]}. To work there, I would need ${visa} supported by the employer. `
        + (/^Iklan menyebut sponsor/.test(j.why || '') ? 'I saw that your advertisement mentions visa sponsorship, and I would be happy to send any documents you need.' : 'If this is something you can support, I would be very happy to hear from you.'),
      'Thank you for your time and consideration.', ['Kind regards,', s.name, s.phone && `WhatsApp: ${s.phone}`].filter(Boolean).join('\n')].filter(Boolean).join('\n\n'),
  };
}
const OLD_DRAFT = /I would need an employer who can support .* Could you please tell me if this is possible\?/; // saved by the first version
function textOf_(r, s) {
  if (r.isi && !(r.status === 'Siap' && OLD_DRAFT.test(r.isi))) return { subject: r.subjek, body: r.isi };
  return draft_({ id: r.id, cc: r.negara, title: r.posisi, company: r.perusahaan, agent: r.agen === 'YA', vacancy: r.jenis !== 'tanya', why: r.alasan }, s);
}

// ---------- Daily import ----------
function fetch_(file) {
  const r = UrlFetchApp.fetch(SITE + file + '?t=' + Date.now(), { muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) throw new Error(file + ': HTTP ' + r.getResponseCode());
  return JSON.parse(r.getContentText('UTF-8'));
}
function candidates_() {
  const out = [];
  fetch_('employers.json').employers.forEach(e => out.push({
    id: e.id, cc: e.cc, title: e.title || 'Dim Sum Chef', company: e.company, location: e.location, url: e.url, source: 'Situs restoran', email: e.email, vacancy: e.vacancy,
    list: 'siap', agent: false, score: e.vacancy ? 200 : 60,
    why: (e.vacancy ? 'Lowongan di situs restoran.' : 'Restoran dimsum, tidak ada lowongan terbuka.') + ' Belum tentu memberi sponsor; email ini menanyakannya.',
  }));
  fetch_('jobs.json').jobs.forEach(j => {
    const c = classify(j);
    if (c) out.push(Object.assign({ id: j.id, cc: j.cc, title: j.title, company: j.company, location: j.location, url: j.url, source: j.source, email: '' }, c));
  });
  return out.sort((a, b) => b.score - a.score);
}
// SEEK alerts are read only when the optional file seek-alert.gs has been added to this project.
const seekOn_ = () => typeof bacaSeek_ === 'function';
const seekStatus_ = () => PropertiesService.getScriptProperties().getProperty('SEEK') || 'belum pernah dibaca';
function seekJobs_() {
  if (!seekOn_()) return [];
  let jobs = [], status;
  try {
    const r = bacaSeek_(); jobs = r.jobs;
    status = `${r.mails} email SEEK dibaca, ${jobs.length} lowongan chef ditemukan` + (r.unread ? `. ${r.unread} email tidak bisa dibaca` : '');
  } catch (e) { status = 'Gagal membaca email SEEK: ' + e.message; }
  PropertiesService.getScriptProperties().setProperty('SEEK', status + ' (' + stamp_() + ')');
  return jobs;
}
const box_ = (source, list) => (source === 'SEEK' ? 'seek' : list); // SEEK has its own daily limit
function ambilLowongan() {
  const found = candidates_().concat(seekJobs_());
  return locked_(() => {
    const sheet = book_().getSheetByName('Lamaran'), rows = rows_(sheet), first = settings_().first;
    found.sort((a, b) => (b.cc === first) - (a.cc === first)); // stable: best match first within each group
    closeGone_(sheet, rows, found);
    const ids = new Set(rows.map(r => r.id)), keys = new Set(rows.map(r => r.kunci)), today = stamp_().slice(0, 10);
    const zero = () => ({ siap: 0, cek: 0, seek: 0 }), added = zero(), waiting = zero(), waitingFirst = zero(), already = zero(), add = [];
    rows.forEach(r => { const b = box_(r.sumber, r.daftar); if (WAITING.indexOf(r.status) >= 0) { waiting[b]++; if (r.negara === first) waitingFirst[b]++; } if (r.status !== 'Tutup' && r.ditambahkan.slice(0, 10) === today && r.sumber !== 'Ditambah sendiri') already[b]++; });
    found.forEach(j => {
      const b = box_(j.source, j.list), k = key_(j.cc, j.title, j.company, j.agent && String(j.location || '').split(',')[0]);
      if (ids.has(j.id) || keys.has(k) || already[b] + added[b] >= NEW_PER_DAY[b] 
        || (j.cc === first ? waitingFirst : waiting)[b] + added[b] >= MAX_WAITING[b]) return; // other countries never block the main one
      ids.add(j.id); keys.add(k); added[b]++; add.push(line_(j, k));
    });
    if (add.length) sheet.getRange(sheet.getLastRow() + 1, 1, add.length, COLS.length).setValues(add);
    return added;
  });
}
// Waiting cards whose ad has left the public list are closed, and reopened if the ad comes back.
function closeGone_(sheet, rows, found) {
  const listed = new Set(found.map(j => j.id)), alive = new Set(found.filter(j => /^[a-z]{2}-jb/.test(j.id)).map(j => j.cc));
  rows.forEach(r => {
    if (r.sumber === 'SEEK' && r.status === 'Siap' && daysSince_(r.ditambahkan) > 30) { r.status = 'Tutup'; save_(sheet, r.row, { status: 'Tutup', catatan: 'Lebih dari 30 hari' }); return; }
    if (!/^[a-z]{2}-jb/.test(r.id) || !alive.has(r.negara)) return; // only feed jobs, and never when a country's feed is empty
    const here = listed.has(r.id);
    if (r.status === 'Siap' && !here) r.status = 'Tutup';
    else if (r.status === 'Tutup' && r.catatan === GONE && here) r.status = 'Siap';
    else return;
    r.catatan = r.status === 'Tutup' ? GONE : '';
    save_(sheet, r.row, { status: r.status, catatan: r.catatan });
  });
}
function line_(j, key) {
  const o = { id: j.id, daftar: j.list, negara: j.cc, posisi: j.title, perusahaan: j.company, lokasi: j.location, link: j.url, sumber: j.source, alasan: j.why,
    agen: j.agent ? 'YA' : '', jenis: j.vacancy === false ? 'tanya' : 'lamar', email: j.email, status: 'Siap', ditambahkan: stamp_(), kunci: key };
  return COLS.map(c => text_(o[c]));
}
function setiapPagi() {
  const n = ambilLowongan(), url = PropertiesService.getScriptProperties().getProperty('URL');
  const w = rows_(book_().getSheetByName('Lamaran')).filter(r => WAITING.indexOf(r.status) >= 0 && r.daftar === 'siap').length;
  if (n.siap + n.cek + n.seek === 0) return;
  MailApp.sendEmail({ to: Session.getEffectiveUser().getEmail(), subject: `${w} lamaran siap diperiksa`,
    body: `Pagi ini ada ${n.siap} lamaran baru dan ${n.cek + n.seek} lowongan untuk dicek.\n\nBuka halaman lamaran:\n${url || '(buka halaman sekali dari HP, lalu tautan muncul di sini)'}` });
}

// ---------- Web page (only the owner can open it) ----------
function doGet() {
  try { PropertiesService.getScriptProperties().setProperty('URL', ScriptApp.getService().getUrl()); } catch (e) { /* only used for the link in the morning email */ }
  return HtmlService.createHtmlOutput(PAGE).setTitle('Lamaran Chef').addMetaTag('viewport', 'width=device-width, initial-scale=1');
}
// Returned as text: google.script.run hands the page null if any value (such as Infinity) cannot be passed on.
function muat() {
  const filter = PropertiesService.getUserProperties().getProperty('FILTER');
  const s = settings_(), all = cvs_(), rows = rows_(book_().getSheetByName('Lamaran'));
  return JSON.stringify({
    seek: seekOn_() ? seekStatus_() : '', first: s.first, filter: filter === 'semua' ? '' : filter || s.first, countries: COUNTRY, test: s.test, ready: !!(s.name && s.experience), experience: s.experience, name: s.name, phone: s.phone, account: s.account, me: Session.getEffectiveUser().getEmail(), max: s.max, sentToday: sentToday_(rows),
    sheet: book_().getUrl(), folder: DriveApp.getFolderById(PropertiesService.getScriptProperties().getProperty('FOLDER')).getUrl(),
    items: rows.filter(r => HIDDEN.indexOf(r.status) < 0).map(r => {
      const cv = cvFor_(all, r.negara), d = textOf_(r, s);
      return { id: r.id, list: r.daftar, cc: r.negara, country: COUNTRY[r.negara] || r.negara, title: r.posisi, company: r.perusahaan, location: r.lokasi, url: r.link, source: r.sumber,
        why: r.alasan, agent: r.agen === 'YA', kind: r.jenis, to: r.email, subject: d.subject, body: d.body, status: r.status, sent: r.dikirim, days: r.dikirim ? Math.floor(daysSince_(r.dikirim)) : 0, usedCv: r.cv, note: r.catatan,
        cv: cv && { id: cv.id, name: cv.name, url: cv.url } };
    }),
  });
}
function pilihNegara(cc) {
  PropertiesService.getUserProperties().setProperty('FILTER', COUNTRY[cc] ? cc : 'semua');
  return true;
}
function sentToday_(rows) {
  const t = stamp_().slice(0, 10);
  return rows.filter(r => r.email && r.dikirim.slice(0, 10) === t && AFTER.indexOf(r.status) >= 0).length;
}
function find_(sheet, id) {
  const all = rows_(sheet), r = all.filter(x => x.id === id)[0];
  if (!r) throw new Error('Lamaran tidak ditemukan. Muat ulang halaman.');
  return { all, r };
}
// Sends exactly what is on the screen: address, subject, text and the CV version that was shown.
function kirim(q) {
  return locked_(() => {
    const sheet = book_().getSheetByName('Lamaran'), { all, r } = find_(sheet, q.id), s = settings_(), to = mail_(q.to);
    if (WAITING.indexOf(r.status) < 0) throw new Error('Lamaran ini sudah diproses: ' + r.status + '.');
    if (!s.name || !s.experience) throw new Error('Isi nama lengkap dan pengalaman dulu di tab Atur.');
    if (!/^[a-z0-9._%+'-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(to)) throw new Error('Alamat email tidak benar.');
    if (!String(q.subject || '').trim() || !String(q.body || '').trim()) throw new Error('Judul dan isi email tidak boleh kosong.');
    const cv = cvFor_(cvs_(), r.negara);
    if (!cv) throw new Error('CV untuk negara ini belum ada di folder CV.');
    if (cv.id !== q.cvId) throw new Error('CV baru saja diganti. Muat ulang halaman dan periksa CV lagi.');
    const before = all.filter(x => x.id !== r.id && mail_(x.email) === to && (x.status === 'Mengirim' || (AFTER.indexOf(x.status) >= 0 && daysSince_(x.dikirim) < SAME_ADDRESS_DAYS)))[0];
    if (before) throw new Error('Alamat ini sudah pernah dikirimi email (' + (before.dikirim || before.perusahaan) + ').');
    if (sentToday_(all) >= s.max) throw new Error('Batas ' + s.max + ' email hari ini sudah tercapai. Lanjutkan besok.');
    const file = DriveApp.getFileById(cv.id);
    const pdf = file.getMimeType() === 'application/vnd.google-apps.document' ? file.getAs('application/pdf') : file.getBlob();
    const ext = pdf.getContentType() === 'application/pdf' ? '.pdf' : (file.getName().match(/\.\w+$/) || [''])[0];
    const msg = { to: s.test ? Session.getEffectiveUser().getEmail() : to, subject: (s.test ? '[UJI COBA] ' : '') + q.subject.trim(), body: q.body, name: s.name,
      attachments: [pdf.setName('CV ' + s.name + ext)] };
    if (!s.test && mail_(Session.getEffectiveUser().getEmail()) !== s.account) throw new Error('Halaman ini berjalan di akun Google yang berbeda dari "Gmail untuk melamar". Tidak ada yang dikirim.');
    if (s.test) { MailApp.sendEmail(msg); return { test: true }; }
    // Marked before sending: if anything breaks midway it stays "Mengirim" and is never sent twice.
    save_(sheet, r.row, { email: to, subjek: q.subject.trim(), isi: q.body, status: 'Mengirim', cv: cv.name });
    SpreadsheetApp.flush();
    try { MailApp.sendEmail(msg); } catch (e) {
      save_(sheet, r.row, { status: 'Gagal', catatan: 'Gagal kirim: ' + e.message });
      throw new Error('Email gagal dikirim: ' + e.message);
    }
    const at = stamp_();
    save_(sheet, r.row, { status: 'Terkirim', dikirim: at, catatan: '' });
    return { sent: at };
  });
}
function tandai(id, status) {
  if (['Dilewati', 'Tutup', 'Siap', 'Terkirim', 'Dibalas', 'Wawancara', 'Diterima', 'Ditolak'].indexOf(status) < 0) throw new Error('Status tidak dikenal.');
  return locked_(() => {
    const sheet = book_().getSheetByName('Lamaran'), { all, r } = find_(sheet, id), c = { status };
    if (status === 'Siap' && HIDDEN.indexOf(r.status) < 0) throw new Error('Lamaran ini sudah diproses.');
    if (HIDDEN.indexOf(status) >= 0 && WAITING.indexOf(r.status) < 0) throw new Error('Lamaran ini sudah diproses.');
    if (status === 'Terkirim' && WAITING.indexOf(r.status) >= 0) { // applied on the employer's own website
      const cv = cvFor_(cvs_(), r.negara); c.dikirim = stamp_(); c.catatan = 'Lewat situs'; c.cv = cv ? cv.name : ''; c.email = '';
    }
    save_(sheet, r.row, c); return true;
  });
}
function tambah(q) {
  const cc = String(q.cc), title = String(q.title || '').trim(), company = String(q.company || '').trim(), url = String(q.url || '').trim();
  if (!COUNTRY[cc] || !title || !company) throw new Error('Isi negara, posisi dan perusahaan.');
  if (url && !/^https?:\/\//i.test(url)) throw new Error('Tautan harus diawali https://');
  return locked_(() => {
    const sheet = book_().getSheetByName('Lamaran'), k = key_(cc, title, company);
    if (rows_(sheet).some(r => r.kunci === k)) throw new Error('Lowongan ini sudah ada di daftar.');
    const j = { id: 'own-' + Utilities.getUuid(), cc, title, company, location: '', url, source: 'Ditambah sendiri', email: mail_(q.email), list: 'siap', agent: false, why: 'Ditambah sendiri. Pastikan iklan menerima pelamar dari luar negeri.' };
    sheet.getRange(sheet.getLastRow() + 1, 1, 1, COLS.length).setValues([line_(j, k)]);
    return true;
  });
}
function simpan(q) {
  const name = String(q.name || '').trim(), phone = String(q.phone || '').trim();
  const account = mail_(q.account), me = mail_(Session.getEffectiveUser().getEmail());
  const experience = String(q.experience || '').trim();
  if (!name || !experience) throw new Error('Nama lengkap dan pengalaman wajib diisi.');
  if (!q.test && account !== me) throw new Error('Mode uji coba hanya bisa dimatikan di akun ' + (account || 'Gmail untuk melamar') + '. Halaman ini berjalan di ' + me + '.');
  return locked_(() => {
    const c = book_().getSheetByName('Pengaturan'), v = c.getDataRange().getValues();
    const set = { 'Nama lengkap': name, WhatsApp: phone, Pengalaman: experience, 'Gmail untuk melamar': account, 'Mode uji coba': q.test ? 'YA' : 'TIDAK', 'Negara utama': COUNTRY[q.first] ? q.first : '' };
    Object.keys(set).forEach(k => {
      const i = v.findIndex(r => r[0] === k);
      if (i >= 0) c.getRange(i + 1, 2).setValue(text_(set[k])); else c.appendRow([k, text_(set[k]), '']); // setting added after this install
    });
    return true;
  });
}
