// node --test apps-script/test/test.js
const test = require('node:test'), assert = require('node:assert'), start = require('./fake-google.js');
const today = new Date().toISOString().slice(0, 10);
const job = (o) => Object.assign({ id: 'nz-1', cc: 'nz', title: 'Chef de Partie', company: 'Cafe', location: 'Auckland', url: 'https://x.org/1', posted: today, snippet: 'Visa sponsorship available', source: 's' }, o);
const emp = { employers: [
  { id: 'emp-a', cc: 'nz', company: 'A', email: 'a@a.co.nz', url: 'https://a.co.nz', vacancy: false },
  { id: 'emp-b', cc: 'nz', company: 'B', email: 'A@a.co.nz', url: 'https://b.co.nz', vacancy: false }] };
const ready = (o) => { const w = start(Object.assign({ employers: emp, jobs: { jobs: [] } }, o)); w.app.siapkan(); return w; };
const live = (w) => w.app.simpan({ name: 'Test Chef', experience: 'I cook.', phone: '+62 1', account: w.me, test: false });
const q = (w, id, x) => { const i = w.state().items.find(r => r.id === id); return Object.assign({ id, to: i.to, subject: i.subject, body: i.body, cvId: i.cv && i.cv.id }, x); };

test('filter keeps only jobs open to someone abroad', () => {
  const c = start().app.classify, list = o => (c(job(o)) || {}).list;
  assert.equal(list({}), 'siap');
  assert.equal(list({ snippet: 'Busy kitchen' }), 'cek');
  assert.equal(list({ company: 'Employer Sponsored Jobs', snippet: 'Employer Sponsored Jobs is hiring' }), 'cek');
  for (const s of ['No visa sponsorship', 'We are not able to offer sponsorship', 'You must have the right to work in NZ. Accredited employer', 'NZ citizens or residents only', 'valid New Zealand work visa required', 'Visa sponsorship is not available'])
    assert.equal(list({ snippet: s }), undefined, s);
  assert.equal(list({ cc: 'sa', title: 'Chinese Chef', snippet: 'Transferable Iqama' }), undefined);
  assert.equal(list({ cc: 'sg', title: 'Dim Sum Chef', snippet: '' }), undefined);
  assert.equal(list({ title: 'Pastry Chef' }), undefined);
  assert.equal(list({ title: 'Chef', snippet: 'Busy bistro' }), 'cek');
  assert.equal(list({ title: 'Italian Chef' }), 'siap');
  assert.equal(list({ title: 'Italian Chef', snippet: 'Busy bistro' }), undefined);
  assert.equal(list({ snippet: 'Part-time. Visa sponsorship available' }), undefined);
  assert.equal(list({ cc: 'ae', company: 'Hilton', snippet: 'Hotel kitchen' }), 'cek');
  assert.equal(list({ cc: 'nl', title: 'Kok', snippet: 'Bistro' }), undefined);
  assert.equal(list({ posted: '2020-01-01' }), undefined);
});
test('the Indonesian chef visa is only mentioned for Indonesian kitchens', () => {
  const w = ready({ jobs: { jobs: [job({ title: 'Indonesian Chef', snippet: 'Busy kitchen' })] } }), body = id => w.state().items.find(i => i.id === id).body;
  assert.match(body('nz-1'), /Indonesia Special Work Visa/);
  assert.doesNotMatch(body('emp-a'), /Special Work Visa/);
});
test('the page always gets its data, before and after sending', () => {
  const w = ready(); live(w);
  assert.equal(w.state().items.length, 2);
  assert.ok(w.call('kirim', q(w, 'emp-a')).sent);
  assert.equal(w.state().items.find(i => i.id === 'emp-a').status, 'Terkirim');
  assert.equal(w.call('tandai', 'emp-a', 'Dibalas'), true);
});
test('test mode sends only to the account owner and changes nothing', () => {
  const w = ready(); w.app.simpan({ name: 'Test Chef', experience: 'I cook.', phone: '', account: 'other@gmail.com', test: true });
  w.app.kirim(q(w, 'emp-a'));
  assert.deepEqual(w.sent.map(m => m.to), ['me@gmail.com']);
  assert.equal(w.state().items.find(i => i.id === 'emp-a').status, 'Siap');
});
test('real sending is locked to the applicant account', () => {
  const w = ready();
  assert.throws(() => w.app.simpan({ name: 'T', experience: 'I cook.', account: 'other@gmail.com', test: false }), /Mode uji coba/);
  live(w); w.me = 'someone@gmail.com';
  assert.throws(() => w.app.kirim(q(w, 'emp-a')), /akun Google yang berbeda/);
  assert.equal(w.sent.length, 0);
});
test('sends what was shown, with the CV, once', () => {
  const w = ready(); live(w);
  w.app.kirim(q(w, 'emp-a', { subject: 'Edited' }));
  assert.equal(w.sent[0].to, 'a@a.co.nz'); assert.equal(w.sent[0].subject, 'Edited');
  assert.equal(w.sent[0].attachments[0].name, 'CV Test Chef.pdf'); assert.equal(w.sent[0].attachments[0].id, 'f0');
  assert.throws(() => w.app.kirim(q(w, 'emp-a')), /sudah diproses/);
  assert.throws(() => w.app.kirim(q(w, 'emp-b')), /sudah pernah/);
  assert.equal(w.sent.length, 1);
});
test('refuses a changed or missing CV and bad addresses', () => {
  const w = ready(); live(w); const old = q(w, 'emp-a');
  assert.throws(() => w.app.kirim({ ...old, to: 'a@a.nz,b@b.nz' }), /tidak benar/);
  w.files.splice(0, 1, w.file('new', 'CV NZ.pdf')); assert.throws(() => w.app.kirim(old), /diganti/);
  w.files.length = 0; assert.throws(() => w.app.kirim(old), /belum ada/);
  assert.equal(w.sent.length, 0);
});
test('a failed send can be retried; import is idempotent and formula-safe', () => {
  const w = ready({ jobs: { jobs: [job({ title: '=IMPORTXML("x") Chef de Partie' }), job({ id: 'nz-2', title: '=IMPORTXML("x") Chef de Partie' })] } }); live(w);
  assert.equal(w.sheets.Lamaran.d.length, 4);
  w.app.siapkan(); assert.equal(w.sheets.Lamaran.d.length, 4); assert.equal(w.triggers.length, 1);
  w.failMail = true; assert.throws(() => w.app.kirim(q(w, 'emp-a')), /gagal/);
  w.failMail = false; w.app.kirim(q(w, 'emp-a')); assert.equal(w.sent.length, 1);
});
test('drafts: interest, then experience, visa last; old drafts are refreshed, hand-typed ones kept', () => {
  const w = ready({ jobs: { jobs: [job({ title: 'Sous Chef | Visa Sponsorship', company: 'Unknown employer' })] } }); live(w);
  const get = id => w.state().items.find(i => i.id === id), at = (b, t) => { const i = b.indexOf(t); assert.ok(i >= 0, t); return i; };
  const b = get('nz-1').body;
  assert.ok(at(b, 'very interested') < at(b, 'I cook.') && at(b, 'I cook.') < at(b, 'AEWV'));
  assert.match(b, /^Dear Hiring Manager,\n\nI am writing to apply for the Sous Chef position you advertised\./);
  assert.match(b, /advertisement mentions visa sponsorship/);
  assert.match(get('emp-a').body, /^Dear A team,/);
  const d = w.sheets.Lamaran.d, col = d[0].indexOf('isi'), row = id => d.find(r => r[0] === id);
  row('emp-a')[col] = 'Dear Hiring Manager,\n\nI would need an employer who can support X. Could you please tell me if this is possible?';
  row('emp-b')[col] = 'My own text';
  assert.match(get('emp-a').body, /^Dear A team,/); assert.equal(get('emp-b').body, 'My own text');
});
test('the main country comes in first and is not blocked by others; the filter is remembered', () => {
  const nl = Array.from({ length: 30 }, (_, i) => job({ id: 'nl-' + i, cc: 'nl', title: 'Dim Sum Chef ' + i, snippet: 'Restaurant' }));
  const nz = Array.from({ length: 12 }, (_, i) => job({ id: 'nz-' + i, title: 'Chef ' + i, snippet: 'Restaurant' }));
  const w = ready({ jobs: { jobs: nl.concat(nz) } }), cek = () => w.state().items.filter(i => i.list === 'cek');
  assert.equal(cek().length, 10); assert.ok(cek().every(i => i.cc === 'nz'));
  assert.equal(w.state().filter, 'nz');
  w.app.pilihNegara(''); assert.equal(w.state().filter, '');
  w.app.pilihNegara('nl'); assert.equal(w.state().filter, 'nl');
  const p = w.sheets.Pengaturan.d; p.splice(p.findIndex(r => r[0] === 'Negara utama'), 1); // install made before this setting
  assert.equal(w.state().first, 'nz');
  w.app.simpan({ name: 'T', experience: 'x', account: '', test: true, first: 'nl' }); assert.equal(w.state().first, 'nl');
});
test('cards close when their ad leaves the list, reopen if it returns, and never on an empty feed', () => {
  const a = job({ id: 'nz-jb1', title: 'Chef A' }), b = job({ id: 'nz-jb2', title: 'Chef B' }), feed = { jobs: [a, b] };
  const w = ready({ jobs: feed }), ids = () => w.state().items.map(i => i.id).filter(i => /jb/.test(i)).join();
  assert.equal(ids(), 'nz-jb1,nz-jb2');
  feed.jobs = [b]; w.app.ambilLowongan(); assert.equal(ids(), 'nz-jb2');
  feed.jobs = [a, b]; w.app.ambilLowongan(); assert.equal(ids(), 'nz-jb1,nz-jb2');
  feed.jobs = []; w.app.ambilLowongan(); assert.equal(ids(), 'nz-jb1,nz-jb2');
  w.app.tandai('nz-jb1', 'Tutup'); feed.jobs = [a, b]; w.app.ambilLowongan(); assert.equal(ids(), 'nz-jb2');
  w.app.tandai('nz-jb1', 'Siap'); assert.equal(ids(), 'nz-jb1,nz-jb2');
});

// Invented jobs in the order SEEK shows them: title, company, posted date (older ones only), place, pay (not always).
const ads = [['Chef de Partie', 'Contoh Eats Limited', '', 'Orewa, Auckland', '$26 – $28 per hour'], ['Kitchen Staff', 'Ramen Contoh', '', 'Albany, Auckland', ''],
  ['Chefs – Senior & Junior | New Opening', 'Buka Baru Ltd', '', 'Queenstown, Otago', 'Hourly rate + weekend allowance'], ['Head Chef', 'Hotel Contoh', '', 'Auckland CBD, Auckland', '$100k'],
  ['Senior Chinese Chef', 'Contoh Recruitment Ltd', 'Posted on ' + new Date(Date.now() - 5 * 864e5).toUTCString().slice(5, 16), 'Auckland', '']];
const esc = t => t.replace(/&/g, '&amp;').replace(/–/g, '&ndash;');
const url = i => 'https://url.s.seek.co.nz/uni/ss/c/u001.x' + i + '?a=1&amp;b=2';
const foot = '<table><tr><td><p>Take your next career step</p><p>Your destination for advice</p><a href="https://url.s.seek.co.nz/ss/c/y">Explore now</a></td></tr></table><p>Jobs you may have missed</p><a href="https://url.s.seek.co.nz/z">Unsubscribe</a><p>SEEK Limited</p><p>Cremorne</p>';
const wrapped = '<style>p{a:b}</style><p>Hi,</p>' + ads.map((a, i) => `<a href="${url(i)}" style="x"><table><tr><td><h2><b>${esc(a[0])}</b></h2></td></tr>` + a.slice(1).filter(Boolean).map(l => `<tr><td>${esc(l)}</td></tr>`).join('') + '</table></a>').join('') + foot;
const titled = '<p>Hi,</p>' + ads.map((a, i) => `<div><a href='${url(i)}'><span>${esc(a[0])}</span></a>` + a.slice(1).filter(Boolean).map(l => `<p>${esc(l)}</p>`).join('') + '</div>').join('') + foot;
const from = 'SEEK Job Alerts <jobmail@s.seek.co.nz>';

for (const [name, html] of [['a whole card is the link', wrapped], ['only the title is the link', titled]]) test('SEEK alert, when ' + name, () => {
  const w = ready({ jobs: { jobs: [job({ id: 'nz-jb1', title: 'Chef A', snippet: '' })] }, seek: [{ from, html }, { from, html }, { from: 'Fake <jobmail@evil.com>', html }] });
  const got = w.state().items.filter(i => i.source === 'SEEK');
  assert.equal(w.query, 'from:jobmail@s.seek.co.nz newer_than:7d');
  assert.deepEqual(got.map(i => i.title).sort(), ['Chef de Partie', 'Chefs – Senior & Junior | New Opening', 'Senior Chinese Chef']);
  const c = got.find(i => i.title === 'Chef de Partie');
  assert.equal(c.company, 'Contoh Eats Limited'); assert.equal(c.location, 'Orewa, Auckland'); assert.equal(c.url, 'https://url.s.seek.co.nz/uni/ss/c/u001.x0?a=1&b=2');
  assert.equal(c.list, 'cek'); assert.match(c.why, /\$26 – \$28 per hour/); assert.doesNotMatch(c.body, /mentions visa sponsorship/);
  assert.ok(got.find(i => i.title === 'Senior Chinese Chef').agent);
  assert.match(w.state().seek, /^2 email SEEK dibaca, 3 lowongan chef/);
  w.app.ambilLowongan(); assert.equal(w.state().items.filter(i => i.source === 'SEEK').length, 3);
});
test('SEEK stays off without its file, and a Gmail problem never stops the rest', () => {
  assert.equal(ready().state().seek, '');
  const w = start({ employers: emp, jobs: { jobs: [] }, seek: [] }); w.failGmail = true; w.app.siapkan();
  assert.equal(w.state().items.length, 2); assert.match(w.state().seek, /no permission/);
  assert.match(ready({ seek: [{ from, html: '<p>New layout</p>' }] }).state().seek, /1 email tidak bisa dibaca/);
  assert.doesNotMatch(require('fs').readFileSync(__dirname + '/../lamaran-chef.gs', 'utf8'), /Gmail(App)?\./); // or Google would ask every install for Gmail access
});
