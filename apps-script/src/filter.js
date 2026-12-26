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
