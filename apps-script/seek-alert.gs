// OPTIONAL. Add this as a second file to turn SEEK job alert emails into cards. See apps-script/README.md.
// It needs permission to read Gmail. Google has no permission for one sender only, so the limit is here in the code:
// it searches for mail from SEEK_SENDER and opens nothing else. It cannot change, delete or send mail.
const SEEK_SENDER = 'jobmail@s.seek.co.nz';
const SEEK_REGION = /(^|, )(Auckland|Bay of Plenty|Canterbury|Gisborne|Hawke'?s Bay|Manawat[uū]|Marlborough|Nelson|Northland|Otago|Southland|Taranaki|Tasman|Waikato|Wairarapa|Wh?anganui|Wellington|West Coast|New Zealand)$/i;

function bacaSeek_() {
  const list = Gmail.Users.Messages.list('me', { q: 'from:' + SEEK_SENDER + ' newer_than:7d', maxResults: 20 }).messages || [];
  const jobs = {}; let mails = 0, unread = 0;
  list.forEach(m => {
    const mail = Gmail.Users.Messages.get('me', m.id, { format: 'full' });
    const from = (mail.payload.headers || []).filter(h => /^from$/i.test(h.name)).map(h => h.value).join();
    if (from.toLowerCase().indexOf('<' + SEEK_SENDER + '>') < 0) return;
    mails++;
    const cards = seekCards_(seekHtml_(mail.payload));
    if (!cards.length) unread++;
    cards.forEach(c => { const j = seekJob_(c); if (j && !jobs[j.id]) jobs[j.id] = j; });
  });
  return { mails, unread, jobs: Object.keys(jobs).map(k => jobs[k]) };
}
function seekHtml_(part) {
  if (part.mimeType === 'text/html' && part.body && part.body.data) {
    const d = part.body.data;
    return Utilities.newBlob(typeof d === 'string' ? Utilities.base64DecodeWebSafe(d) : d).getDataAsString('UTF-8');
  }
  return (part.parts || []).map(seekHtml_).filter(Boolean)[0] || '';
}
// Reads the visible lines and the link each one belongs to, so it does not depend on SEEK's table layout.
// A card is a link with a title, a company and a New Zealand place; menus and footers have no place line.
function seekCards_(html) {
  const text = s => s.replace(/<[^>]*>/g, '').replace(/&nbsp;|&#160;|&#xa0;/gi, ' ').replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&ndash;/g, '–').replace(/&mdash;/g, '—').replace(/&rsquo;|&apos;/g, "'").replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/[\s\u200b\u200c\u034f\ufeff]+/g, ' ').trim();
  const parts = html.replace(/<!--[\s\S]*?-->|<(style|script|head|title)\b[\s\S]*?<\/\1>/gi, '')
    .split(/(<a\b[^>]*>|<\/a>|<br\s*\/?>|<\/?(?:p|div|td|tr|table|h[1-6]|li|ul|span)\b[^>]*>)/i);
  const groups = []; let href = '', buffer = '';
  const flush = () => {
    const line = text(buffer), last = groups[groups.length - 1]; buffer = '';
    if (!line) return;
    if (href && (!last || last.href !== href)) groups.push({ href, inside: [line], after: [] });
    else if (href) last.inside.push(line);
    else if (last) last.after.push(line);
  };
  parts.forEach(p => {
    const a = /^<a\b/i.test(p), end = /^<\/a>/i.test(p);
    // A span only ends a line when it is styled as a block; words inside one line stay together.
    if (a || end || /^<(br|\/?(p|div|td|tr|table|h[1-6]|li|ul)\b)/i.test(p) || /^<span\b[^>]*display:\s*block/i.test(p)) flush();
    else if (!/^<\/?span\b/i.test(p)) buffer += p;
    if (a) { const m = p.match(/href\s*=\s*["']([^"']+)["']/i); href = m ? text(m[1]) : ''; }
    if (end) href = '';
  });
  flush();
  return groups.map(g => {
    if (!/^https:\/\/([a-z0-9-]+\.)*seek\.(co\.nz|com)\//i.test(g.href)) return null;
    const lines = (g.inside.length >= 3 ? g.inside : g.inside.concat(g.after.slice(0, 5)));
    const posted = lines.filter(l => /^Posted on /i.test(l))[0] || '', rest = lines.filter(l => !/^Posted on /i.test(l));
    if (!rest[2] || !SEEK_REGION.test(rest[2])) return null;
    const pay = rest[3] && /\d|rate|salary|wage/i.test(rest[3]) ? rest[3] : '';
    return { url: g.href, title: rest[0], company: rest[1], location: rest[2], pay, posted: posted.replace(/^Posted on /i, '') };
  }).filter(Boolean);
}
function seekJob_(c) {
  if (!/\b(chefs?|cooks?|sous|commis|cdp|dim ?sum)\b/i.test(c.title)) return null;
  const at = c.posted ? new Date(c.posted + ' 12:00 UTC') : new Date();
  const f = classify({ cc: 'nz', title: c.title, company: c.company, snippet: c.pay, posted: isNaN(at) ? '' : at.toISOString().slice(0, 10) });
  if (!f) return null;
  const pay = c.pay ? 'Gaji: ' + c.pay + '. ' : '';
  return { id: 'seek-' + key_('nz', c.title, c.company).slice(0, 120), cc: 'nz', title: c.title, company: c.company, location: c.location, url: c.url, source: 'SEEK', email: '',
    list: f.list, agent: f.agent, score: f.score,
    why: f.list === 'siap' ? f.why + ' ' + pay : 'Dari email SEEK. ' + pay + 'Belum tentu memberi sponsor, jadi baca iklannya dulu.' };
}
