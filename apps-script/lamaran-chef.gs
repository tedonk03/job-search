// Lamaran Chef. Made by apps-script/build.py from apps-script/src; edit those files, not this one.
// ---------- Strict filter: which public listings are worth his time ----------
const ASIAN = /\b(chinese|asian|cantonese|dim ?sum|yum ?cha|dumplings?|wok|szechuan|sichuan|hong kong|oriental|indonesian|noodles?|bao|chinese kok|aziatisch\w*|chinees\w*)\b/i;
// Only wording where the employer offers or discusses sponsorship. "Employer Sponsored Jobs" is a recruiter's name, not an offer.
const OFFERS = /(visa sponsor\w*|sponsorship (is )?(available|offered|provided|for|on offer)|potential sponsorship|(will|can|able to|happy to|willing to) sponsor|need visa sponsorship|accredited\s+employer|aewv|skills in demand|overseas applicants (are )?(welcome|accepted)|visa (is )?(provided|supplied)|assist [^.]{0,40}sponsorship)/i;
// Any of these means a person still living in Indonesia cannot get the job.
const BLOCKS = /(no (visa )?sponsorship|sponsorship (is )?not|not (able to |currently )?(offer\w* |provid\w* )?sponsor|cannot sponsor|unable to (offer |provide )?sponsor|right to work|rights to work|work(ing)? rights|work eligibility|eligible to work|already (have|hold|in)\b[^.]{0,40}\bvisa|valid (\w+ ){0,3}(work|working) (visa|permit)|working holiday|citizens?\b|permanent residen|residents only|locals? only|based in new zealand|currently (living |based |residing )?in (new zealand|australia|the netherlands|uae|dubai|qatar|saudi)|iqama|transferable|\bnoc\b|nationals only|eu passport|geldige werkvergunning)/i;
const WRONG_ROLE = /\b(pastry|baker\w*|patiss\w*|barista|kitchen ?(hand|porter|steward|assistant)|steward|dishwasher|afwas\w*|manager|trainee|apprentice|intern\w*|stage|stagiair\w*|leerling|butcher|teacher|sales|waiter|waitress)\b/i;
// Kitchens that normally ask for their own cuisine's experience: shown only when the ad offers sponsorship.
const OTHER_CUISINE = /\b(sushi|pizza\w*|teppan\w*|indian|tandoor\w*|thai|japanese|korean|arabic|lebanese|mexican|italian)\b/i;
const NOT_FULL_TIME = /\b(part[ -]?time|parttime|casual (position|role|basis|contract|work|chef|cook)|bijbaan|oproep\w*)\b/i;
const TOO_SENIOR = /\b(head chef|executive|chef de cuisine|cdc|director|chef-?kok)\b/i;
const NZ_NO_TEST = /\b(chef de partie|cdp|sous[ -]?chef)\b/i;
const HOTELS = /\b(accor\w*|marriott|hilton|ihg|intercontinental|rosewood\w*|hyatt|four ?seasons|mandarin oriental|shangri.?la|rotana|jumeirah|fairmont|raffles|kempinski|atlantis|kerzner)\b/i;
const MAX_AGE_DAYS = 45;
const AGENT = /(employer sponsored jobs|resourcing|red migration|recruit\w*|talent|staffing|migration|randstad|manpower)/i;
// New Zealand has a separate visa for up to 100 Indonesian chefs. The job itself must be as an "Indonesian chef",
// so it is only raised for Indonesian kitchens: https://www.immigration.govt.nz/visas/indonesia-special-work-visa
const INDONESIAN = /\bindonesian?\b/i;
const GULF_CC = ['ae', 'qa', 'sa'];

// Returns null (hide it) or {list: 'siap' | 'cek', why, agent, score}.
// "siap" is only for ads that themselves state sponsorship. Everything uncertain goes to "cek".
function classify(j) {
  const title = String(j.title || ''), text = title + ' ' + String(j.snippet || '').replace(/&nbsp;|\u00a0/g, ' ');
  if (WRONG_ROLE.test(title) || /^word\b/i.test(title) || BLOCKS.test(text)) return null;
  if (NOT_FULL_TIME.test(text) && !/full[ -]?time|fulltime/i.test(text)) return null;
  if (j.posted && (Date.now() - Date.parse(j.posted)) / 864e5 > MAX_AGE_DAYS) return null;
  const asian = ASIAN.test(text), dimsum = /dim ?sum|yum ?cha|dumpling/i.test(text);
  const offers = OFFERS.test(text), senior = TOO_SENIOR.test(title) && !dimsum;
  if (senior && !(offers && asian)) return null;
  const agent = AGENT.test(j.company || '');
  const score = (dimsum ? 40 : asian ? 25 : 0) + ({ nz: 20, nl: 12 }[j.cc] || 0) + (NZ_NO_TEST.test(title) ? 10 : 0) - (agent ? 5 : 0);
  if (offers) {
    if (/construction|building|plumbing/i.test(text)) return { list: 'cek', agent: true, score: 0, why: 'Hati-hati: iklan menyebut perusahaan yang bukan restoran. Jangan kirim uang atau foto dokumen.' };
    if (senior) return { list: 'cek', agent, score, why: 'Iklan menyebut sponsor, tapi posisinya Head Chef. Mungkin terlalu tinggi.' };
    if (j.cc === 'au') return { list: 'cek', agent, score, why: 'Iklan menyebut sponsor, tapi visa Australia butuh IELTS 5.0.' };
    if (j.cc === 'nz' && !NZ_NO_TEST.test(title)) return { list: 'siap', agent, score: score + 30, why: 'Iklan menyebut sponsor visa. Judul selain Chef de Partie / Sous Chef mungkin butuh IELTS 4.0.' };
    return { list: 'siap', agent, score: score + 40, why: 'Iklan menyebut sponsor visa.' };
  }
  if (OTHER_CUISINE.test(title) && !asian) return null;
  const hotel = HOTELS.test((j.company || '') + ' ' + (j.source || ''));
  if (GULF_CC.indexOf(j.cc) >= 0) {
    if (!asian && !hotel) return null;
    return { list: 'cek', agent, score: score + (hotel ? 10 : 0), why: hotel ? 'Jaringan hotel besar. Visa biasanya diurus perusahaan, tapi iklan tidak menyebutnya.' : 'Iklan tidak menyebut visa. Tanyakan dulu.' };
  }
  if (j.cc === 'nz' && INDONESIAN.test(text + ' ' + j.company)) return { list: 'cek', agent, score: score + 30, why: 'Dapur Indonesia: Indonesia Special Work Visa mungkin bisa dipakai. Kontrak harus menyebut "Indonesian chef".' };
  if (j.cc === 'nz') return { list: 'cek', agent, score, why: 'Iklan tidak menyebut sponsor. Cek apakah perusahaan terakreditasi.' };
  // A Dutch permit for a general chef is unlikely while EU chefs are available, so only Asian kitchens there.
  if ((j.cc === 'nl' && asian) || (j.cc === 'my' && (asian || hotel))) return { list: 'cek', agent, score, why: 'Iklan tidak menyebut izin kerja. Tanyakan dulu.' };
  return null; // Singapore and Australia without stated sponsorship: closed for him in practice.
}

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

const PAGE = [
"<!DOCTYPE html>",
"<html lang=\"id\"><head><meta charset=\"utf-8\"><title>Lamaran Chef</title>",
"<style>",
":root{color-scheme:light dark;--bg:light-dark(#f4efe4,#16140f);--ink:light-dark(#1d1a14,#f1ece1);--mute:light-dark(#62594b,#b0a796);--line:light-dark(#d9cfbb,#3a352b);--card:light-dark(#fffaf0,#201d17);--red:#c22d24;--ok:light-dark(#1f7044,#6fd39b);--warn:light-dark(#8a5a00,#f0b63c)}",
"*{box-sizing:border-box;min-width:0}body{margin:0;overflow-anchor:none;background:var(--bg);color:var(--ink);font:16px/1.5 system-ui,sans-serif;padding-bottom:90px}",
"main,header>div{max-width:680px;margin:0 auto;padding:0 14px}header{position:sticky;top:0;background:var(--bg);border-bottom:1px solid var(--line);z-index:2}",
"h1{font-size:20px;margin:0;padding:12px 0 0}h2{font-size:19px;line-height:1.25;margin:0}p{margin:6px 0}a{color:inherit;text-decoration-color:var(--red);text-underline-offset:3px}",
"nav{display:flex}nav button{flex:1;background:none;border:0;border-bottom:3px solid transparent;color:var(--mute);padding:10px 2px;min-height:48px;font-size:15px;white-space:nowrap}nav button[aria-selected=true]{color:var(--ink);border-color:var(--red);font-weight:700}",
"button,input,textarea,select{font:inherit;color:inherit}button{cursor:pointer}",
".card{background:var(--card);border:1px solid var(--line);border-radius:8px;padding:16px;margin:14px 0}",
".meta,.small{color:var(--mute);font-size:14px}.why{font-size:14px;padding-left:10px;border-left:3px solid var(--warn)}.why.good{border-color:var(--ok)}",
".btn{display:inline-flex;align-items:center;justify-content:center;min-height:48px;padding:10px 14px;border-radius:6px;border:1px solid var(--line);background:none;font-weight:600;text-decoration:none;text-align:center}",
".btn.main{background:var(--red);border-color:var(--red);color:#fff}.btn:disabled{opacity:.45;cursor:default}.row{display:flex;gap:8px;margin-top:10px}.row>*{flex:1}.row>.wide{flex:2}",
"label{display:block;font-size:14px;color:var(--mute);margin-top:10px}input,textarea,select{display:block;width:100%;padding:10px;border:1px solid var(--line);border-radius:6px;background:var(--bg);font-size:16px;color:var(--ink)}textarea{min-height:300px;field-sizing:content;line-height:1.45}",
"input[type=checkbox]{display:inline-block;width:22px;height:22px;vertical-align:middle;margin-right:8px}",
"details{margin-top:10px}summary{cursor:pointer;min-height:44px;display:flex;align-items:center;font-weight:600;text-decoration:underline;text-decoration-color:var(--red);text-underline-offset:3px}",
".note{padding:12px 14px;border-radius:8px;border:1px solid var(--warn);margin:14px 0;font-size:15px}",
".cc{display:inline-block;color:#fff;border:1px solid light-dark(transparent,#ffffff66);border-radius:4px;font-size:14px;font-weight:700;line-height:1;padding:5px 7px;margin-right:8px;vertical-align:2px}",
".chips{display:flex;flex-wrap:wrap;gap:8px;margin-top:14px}.chips button{min-height:44px;padding:8px 14px;border-radius:22px;border:2px solid var(--line);background:none;font-weight:700;font-size:15px}.chips button[aria-pressed=true]{background:var(--c);border-color:light-dark(var(--c),#ffffff99);color:#fff}",
"#tm{max-width:none;background:#f0b63c;color:#1d1a14;font-size:14px;font-weight:600;padding:8px 14px;text-align:center;overflow-wrap:anywhere}#tm[hidden]{display:none}",
"#toast{position:fixed;left:14px;right:14px;bottom:14px;max-width:652px;margin:auto;background:#1f1d19;color:#fff;border-radius:8px;padding:12px 14px;display:flex;gap:12px;align-items:center;justify-content:space-between;z-index:5}#toast[hidden]{display:none}#toast button{background:#fff;color:#111;border:0;border-radius:6px;min-height:44px;padding:8px 16px;font-weight:700}",
":focus-visible{outline:3px solid var(--red);outline-offset:2px}",
"</style></head><body>",
"<header><div><h1>Lamaran Chef</h1><nav role=\"tablist\">",
"<button role=\"tab\" data-t=\"siap\" aria-selected=\"true\">Siap</button><button role=\"tab\" data-t=\"cek\" aria-selected=\"false\">Cek dulu</button><button role=\"tab\" data-t=\"riwayat\" aria-selected=\"false\">Riwayat</button><button role=\"tab\" data-t=\"atur\" aria-selected=\"false\">Atur</button>",
"</nav></div><div id=\"tm\" role=\"status\" hidden></div></header><main id=\"m\"><p class=\"meta\">Memuat…</p></main><div id=\"toast\" role=\"status\" hidden></div>",
"<script>",
"const E={};let D=null,tab='siap',pending=null;const $=s=>document.querySelector(s),m=$('#m');",
"const esc=s=>String(s==null?'':s).replace(/[&<>\"']/g,c=>'&#'+c.charCodeAt(0)+';'),link=u=>/^https?:\\/\\//i.test(u||'')?esc(u):'';",
"const call=(f,...a)=>new Promise((ok,no)=>google.script.run.withSuccessHandler(ok).withFailureHandler(no)[f](...a));",
"let tt;function toast(t,btn,fn){clearTimeout(tt);const e=$('#toast');e.hidden=false;e.innerHTML='<span></span>';e.firstChild.textContent=t;if(btn){const b=document.createElement('button');b.textContent=btn;b.onclick=fn;e.append(b)}else tt=setTimeout(()=>e.hidden=true,6000)}",
"const fail=e=>toast((e&&e.message||'Ada masalah. Coba lagi.').replace(/^(Exception|Error): /,''));",
"async function load(){D=JSON.parse(await call('muat'));D.items.forEach(x=>{x.mail=!!x.to;if(open_(x))Object.assign(x,E[x.id])});draw()}",
"const open_=x=>['Siap','Gagal'].includes(x.status);",
"function draw(){",
" document.querySelectorAll('nav button').forEach(b=>{const t=b.dataset.t;b.setAttribute('aria-selected',t===tab);const n=D.items.filter(x=>open_(x)&&x.list===t&&inC(x)).length;if(t==='siap')b.textContent='Siap ('+n+')';if(t==='cek')b.textContent='Cek dulu ('+n+')'});",
" const tm=$('#tm');tm.hidden=!D.test;tm.textContent='MODE UJI COBA: email hanya ke '+D.me;",
" let h='';",
" if(!D.ready)h+='<div class=\"note\"><b>Isi nama lengkap dan pengalaman dulu</b> di tab Atur. Keduanya dipakai di semua email.</div>';",
" if(tab==='atur')h+=settings();",
" else if(tab==='riwayat')h+=history_();",
" else{const A=D.items.filter(x=>open_(x)&&x.list===tab),L=A.filter(inC).sort((a,b)=>b.mail-a.mail||seek(b)-seek(a));",
"  h+=chips(A)+'<p class=\"meta\">'+(tab==='siap'?'Terkirim lewat email hari ini: '+D.sentToday+' dari '+D.max+'.':'Iklan ini belum jelas memberi sponsor visa. Baca iklannya dulu sebelum melamar.')+'</p>';",
"  h+=L.length?L.map(card).join(''):'<p>'+(A.length?'Tidak ada untuk negara ini. Pilih Semua untuk melihat yang lain.':'Tidak ada yang menunggu. Lowongan baru masuk setiap pagi.')+'</p>'}",
" m.innerHTML=h}",
"const COLOR={nz:'#1b1b1b',nl:'#b84300',au:'#00693e',ae:'#6b3fa0',qa:'#8a1538',sa:'#0b6b75',my:'#1d4fa8',sg:'#b3246b',jp:'#7a5200'};",
"const seek=x=>x.source==='SEEK'||/^https?:\\/\\/([\\w-]+\\.)*seek\\.(co\\.nz|com|com\\.au)([\\/?#]|$)/i.test(x.url||'');",
"const code=x=>'<span class=\"cc\" title=\"'+esc(x.country)+'\" style=\"background:'+(COLOR[x.cc]||'#555')+'\">'+esc(x.cc.toUpperCase())+'</span>'+(seek(x)?'<span class=\"cc\" style=\"background:#d6006c\">SEEK</span>':'');",
"const options=v=>Object.keys(D.countries).map(c=>'<option value=\"'+c+'\"'+(c===v?' selected':'')+'>'+esc(D.countries[c])+'</option>').join('');",
"const inC=x=>!D.filter||x.cc===D.filter;",
"function chips(L){const n={};L.forEach(x=>n[x.cc]=(n[x.cc]||0)+1);if(D.filter&&!n[D.filter])n[D.filter]=0;const b=(c,t)=>'<button data-c=\"'+c+'\" aria-pressed=\"'+(D.filter===c)+'\" style=\"--c:'+(COLOR[c]||'#555')+'\">'+t+'</button>';",
" return '<div class=\"chips\" role=\"group\" aria-label=\"Pilih negara\">'+b('','Semua '+L.length)+Object.keys(COLOR).filter(c=>c in n).map(c=>b(c,c.toUpperCase()+' '+n[c])).join('')+'</div>'}",
"function card(x){const byMail=!!x.to&&!(E[x.id]&&'to' in E[x.id]&&!x.mail);",
" const cv=x.cv?'<a class=\"btn\" target=\"_blank\" rel=\"noopener\" href=\"'+link(x.cv.url)+'\">Lihat '+esc(x.cv.name.replace(/\\.\\w+$/,''))+'</a>':'<span class=\"why\">CV untuk '+esc(x.country)+' belum ada. Taruh file di folder CV.</span>';",
" const ad=link(x.url)?'<a class=\"btn\" target=\"_blank\" rel=\"noopener\" href=\"'+link(x.url)+'\">'+(x.kind==='tanya'?'Lihat situs restoran':seek(x)?'Lihat di SEEK':'Lihat lowongan')+'</a>':'';",
" return '<article class=\"card\" data-id=\"'+esc(x.id)+'\"><h2>'+code(x)+esc(x.title)+'</h2><p>'+esc(x.company)+'</p><p class=\"meta\">'+esc([x.location,x.country].filter(Boolean).join(', '))+(byMail?'':' · lamar di situs')+'</p>'+",
" '<p class=\"why'+(/^Iklan menyebut sponsor visa/.test(x.why)?' good':'')+'\">'+esc(x.why)+'</p>'+(x.agent?'<p class=\"why\">Ini agen, bukan restorannya. Tanya nama restorannya dan jangan pernah membayar.</p>':'')+",
" (x.note?'<p class=\"why\">'+esc(x.note)+'</p>':'')+'<div class=\"row\">'+ad+cv+'</div>'+",
" (x.cc==='nz'?'<p class=\"small\"><a target=\"_blank\" rel=\"noopener\" href=\"https://immigration.govt.nz/work/requirements-for-work-visas/approved-employers/accredited-employer-list\">Cek akreditasi perusahaan di Immigration NZ</a></p>':'')+",
" '<details class=\"mail\"><summary>'+(byMail?'Email yang akan dikirim':'Teks lamaran, atau kirim lewat email')+'</summary>'+",
" '<label>Kepada<input class=\"to\" type=\"email\" autocapitalize=\"off\" placeholder=\"email dari iklan, kalau ada\" value=\"'+esc(x.to)+'\"></label><label>Judul<input class=\"su\" value=\"'+esc(x.subject)+'\"></label><label>Isi email<textarea class=\"bo\">'+esc(x.body)+'</textarea></label>'+",
" '<details><summary>Arti email ini</summary><p class=\"small\">'+(x.kind==='tanya'?'Saya chef dimsum dari Indonesia dan sangat tertarik bekerja di restoran ini. Apakah ada lowongan sekarang atau nanti? Saya terbuka untuk posisi chef penuh waktu apa pun.':'Saya melamar posisi ini dan sangat tertarik.')+' Lalu pengalaman kerja Anda. CV terlampir, dan saya siap bicara lewat video atau WhatsApp. Terakhir soal visa: saya tinggal di Indonesia, bersedia pindah, dan perlu visa kerja yang didukung perusahaan.</p></details>'+",
" (byMail?'':'<div class=\"row\"><button class=\"btn\" data-a=\"copy\">Salin teks</button><button class=\"btn\" data-a=\"send\"'+(x.cv&&D.ready?'':' disabled')+'>'+(D.test?'Kirim uji coba':'Kirim email')+'</button></div>')+'</details>'+",
" '<div class=\"row\"><button class=\"btn\" data-a=\"skip\">Lewati</button>'+(byMail?'':'<button class=\"btn\" data-a=\"shut\">Sudah tutup</button></div><div class=\"row\">')+(byMail?'<button class=\"btn main wide\" data-a=\"send\"'+(x.cv&&D.ready?'':' disabled')+'>'+(D.test?'Kirim uji coba':'Setujui &amp; kirim')+'</button>':'<button class=\"btn main wide\" data-a=\"done\">Sudah saya lamar</button>')+'</div></article>'}",
"function history_(){const A=D.items.filter(x=>!open_(x)),L=A.filter(inC).sort((a,b)=>b.sent.localeCompare(a.sent));",
" return chips(A)+'<p class=\"meta\">'+L.length+' lamaran. <a target=\"_blank\" rel=\"noopener\" href=\"'+link(D.sheet)+'\">Buka Google Sheet</a></p>'+(L.length?L.map(x=>'<article class=\"card\" data-id=\"'+esc(x.id)+'\"><h2>'+code(x)+esc(x.title)+'</h2><p>'+esc(x.company)+', '+esc(x.country)+'</p><p class=\"meta\">'+",
" (x.status==='Mengirim'?'Belum pasti terkirim. Cek folder Terkirim di Gmail, lalu ubah statusnya.':esc(x.sent)+' · '+(x.to?esc(x.to):'lewat situs')+(x.usedCv?' · '+esc(x.usedCv):''))+'</p>'+(x.status==='Terkirim'&&x.days>=14?'<p class=\"why\">Sudah '+x.days+' hari belum ada balasan.</p>':'')+",
" (link(x.url)?'<p class=\"small\"><a target=\"_blank\" rel=\"noopener\" href=\"'+link(x.url)+'\">Lihat lowongan</a></p>':'')+'<label>Status<select data-s>'+(x.status==='Mengirim'?'<option>Mengirim</option>':'')+['Terkirim','Dibalas','Wawancara','Diterima','Ditolak'].map(s=>'<option'+(s===x.status?' selected':'')+'>'+s+'</option>').join('')+'</select></label></article>').join(''):'<p>'+(A.length?'Belum ada untuk negara ini.':'Belum ada lamaran terkirim.')+'</p>')}",
"function settings(){return '<form class=\"card\" id=\"f1\"><h2>Data untuk email</h2><label>Nama lengkap (sesuai paspor)<input name=\"name\" value=\"'+esc(D.name)+'\" required></label><label>Pengalaman, satu paragraf bahasa Inggris (sesuai CV)<textarea name=\"experience\" style=\"min-height:190px\" required>'+esc(D.experience)+'</textarea></label><label>WhatsApp dengan kode negara<input name=\"phone\" type=\"tel\" placeholder=\"+62 812 …\" value=\"'+esc(D.phone)+'\"></label><label>Gmail untuk melamar<input name=\"account\" type=\"email\" value=\"'+esc(D.account)+'\"></label><p class=\"small\">Halaman ini berjalan di '+esc(D.me)+'. Email ke restoran hanya bisa dikirim kalau keduanya sama.</p><label>Negara utama (lowongannya masuk lebih dulu setiap pagi)<select name=\"first\"><option value=\"\">Semua sama</option>'+options(D.first)+'</select></label><label><input type=\"checkbox\" name=\"test\"'+(D.test?' checked':'')+'>Mode uji coba (email hanya ke diri sendiri)</label><p class=\"small\">Semua draf yang belum dikirim ikut diperbarui, kecuali yang sudah Anda ubah.</p><div class=\"row\"><button class=\"btn main\">Simpan</button></div></form>'+",
" '<form class=\"card\" id=\"f2\"><h2>Tambah lowongan sendiri</h2><p class=\"small\">Untuk lowongan dari SEEK, Facebook atau teman.</p><label>Negara<select name=\"cc\">'+options('nz')+'</select></label><label>Posisi<input name=\"title\" required></label><label>Perusahaan<input name=\"company\" required></label><label>Tautan iklan<input name=\"url\" type=\"url\"></label><label>Email untuk melamar, kalau ada<input name=\"email\" type=\"email\"></label><div class=\"row\"><button class=\"btn main\">Tambah</button></div></form>'+",
" '<div class=\"card\"><h2>Lowongan baru</h2><p class=\"small\">Masuk sendiri setiap pagi, maksimal 10 per daftar.'+(D.seek?'<br>SEEK: '+esc(D.seek):'')+'</p><div class=\"row\"><button class=\"btn\" data-a=\"fetch\">Ambil sekarang</button></div></div>'+",
" '<div class=\"card\"><h2>File</h2><div class=\"row\"><a class=\"btn\" target=\"_blank\" rel=\"noopener\" href=\"'+link(D.folder)+'\">Folder CV</a><a class=\"btn\" target=\"_blank\" rel=\"noopener\" href=\"'+link(D.sheet)+'\">Google Sheet</a></div></div>'}",
"document.querySelector('nav').onclick=e=>{const b=e.target.closest('button');if(b&&D){tab=b.dataset.t;draw();scrollTo(0,0)}};",
"const only=d=>{const top=()=>d.getBoundingClientRect().top,y=top();m.querySelectorAll('.mail[open]').forEach(o=>{if(o!==d)o.open=false});scrollBy(0,top()-y)};",
"m.onclick=async e=>{const su=e.target.closest('.mail>summary');if(su)return only(su.parentNode);const cb=e.target.closest('[data-c]');if(cb){if(pending)return toast('Tunggu email sebelumnya selesai dulu.');D.filter=cb.dataset.c;draw();call('pilihNegara',D.filter).catch(()=>{});return}const b=e.target.closest('[data-a]');if(!b)return;if(b.dataset.a==='fetch'){b.disabled=true;toast('Mengambil lowongan, tunggu sebentar…');try{const n=await call('ambilLowongan');toast((n.siap+n.cek+n.seek)+' lowongan baru masuk.');await load()}catch(e){b.disabled=false;fail(e)}return}const c=b.closest('.card'),x=D.items.find(i=>i.id===c.dataset.id),a=b.dataset.a;",
" if(a==='copy'){const t=c.querySelector('.bo');t.select();let ok=false;try{ok=document.execCommand('copy')}catch(_){}toast(ok?'Teks disalin.':'Tekan lama pada teks, lalu pilih Salin.');return}",
" if(pending){toast('Tunggu email sebelumnya selesai dulu.');return}",
" if(a==='send'){const q={id:x.id,to:c.querySelector('.to').value,subject:c.querySelector('.su').value,body:c.querySelector('.bo').value,cvId:x.cv.id};",
"  if(!q.to.trim()){toast('Isi alamat email dulu.');only(c.querySelector('.mail'));c.querySelector('.mail').open=true;c.querySelector('.to').focus();return}",
"  c.querySelectorAll('button,input,textarea').forEach(i=>i.disabled=true);",
"  const undo=()=>{clearTimeout(pending);pending=null;c.querySelectorAll('button,input,textarea').forEach(i=>i.disabled=false);$('#toast').hidden=true};",
"  toast('Mengirim ke '+(D.test?'email Anda sendiri':q.to)+' dalam 5 detik…','Batal',undo);",
"  pending=setTimeout(async()=>{toast('Mengirim…');try{const r=await call('kirim',q);pending=null;if(r.test){undo();toast('Uji coba terkirim ke email Anda. Periksa isinya dan CV-nya.')}else{toast('Terkirim ke '+q.to+'.');await load()}}catch(err){undo();fail(err)}},5000);return}",
" b.disabled=true;const st={skip:'Dilewati',shut:'Tutup',done:'Terkirim'}[a],hide=a!=='done';",
" try{await call('tandai',x.id,st);if(hide){toast(a==='shut'?'Ditandai sudah tutup.':'Dilewati.','Batal',async()=>{$('#toast').hidden=true;try{await call('tandai',x.id,'Siap');await load()}catch(e){fail(e)}});const el=$('#toast');tt=setTimeout(()=>el.hidden=true,6000);D.items=D.items.filter(i=>i!==x);draw()}else{toast('Dicatat di Riwayat.');await load()}}catch(err){b.disabled=false;fail(err)}};",
"const F={to:'to',su:'subject',bo:'body'};m.addEventListener('input',e=>{const k=F[e.target.className],c=e.target.closest('.card');if(!k||!c)return;const x=D.items.find(i=>i.id===c.dataset.id);x[k]=e.target.value;(E[x.id]=E[x.id]||{})[k]=e.target.value});",
"m.onchange=async e=>{if(!e.target.matches('[data-s]'))return;try{await call('tandai',e.target.closest('.card').dataset.id,e.target.value);toast('Status disimpan.');await load()}catch(err){fail(err);load()}};",
"m.onsubmit=async e=>{e.preventDefault();const f=e.target,o=Object.fromEntries(new FormData(f)),b=f.querySelector('button');b.disabled=true;try{if(f.id==='f1'){o.test=f.test.checked;await call('simpan',o);toast('Disimpan.')}else{await call('tambah',o);tab='siap';toast('Ditambahkan ke tab Siap.')}await load()}catch(err){b.disabled=false;fail(err)}};",
"load().catch(e=>{m.innerHTML='<div class=\"note\"><b>Halaman belum bisa dimuat.</b> Muat ulang halaman. Kalau tetap gagal, kirim tangkapan layar pesan ini:<br>'+esc(e&&e.message||e)+'</div>'});",
"</script></body></html>"
].join('\n');
