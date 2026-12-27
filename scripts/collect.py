"""Collect dimsum / Chinese chef jobs from Adzuna, keep a rolling list, and send new ones to WhatsApp.

Environment variables (set as GitHub Actions secrets). At least one job source is needed:
  CAREERJET_API_KEY               free Careerjet publisher key
  JOOBLE_KEY_NZ, JOOBLE_KEY_AU, JOOBLE_KEY_NL  free Jooble keys, one per country (nz.jooble.org/api/about etc.)
  ADZUNA_APP_ID, ADZUNA_APP_KEY   optional; Adzuna's free plan only allows 25 test calls
  CALLMEBOT_PHONE, CALLMEBOT_APIKEY  optional; when both are set, a WhatsApp summary is sent
  DASHBOARD_URL                   optional; link included in the WhatsApp message
"""
import base64
import hashlib
import json
import os
import re
import sys
import time
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "docs" / "jobs.json"
MAX_AGE_DAYS = 45      # drop ads posted longer ago than this
MAX_MISSED_DAYS = 3    # drop ads that Jooble has not returned for this many days: most are closed
PAGES = 2              # result pages per search; Jooble allows 100 calls a day per country key

# Searches per Adzuna country code. Each entry is a "what" phrase.
SEARCHES = {
    "nz": ["dim sum", "dimsum", "yum cha", "dumpling chef", "chinese chef", "cantonese chef", "asian chef",
           "chef de partie", "sous chef", "chef visa sponsorship", "chef accredited employer"],
    "au": ["dim sum", "dimsum", "yum cha", "dumpling chef", "chinese chef", "cantonese chef", "chef de partie"],
    "nl": ["dim sum", "chinese kok", "aziatische kok", "wok kok", "chinese chef"],
    "gb": ["dim sum chef"],
    "sg": ["dim sum chef", "chinese chef", "dim sum"],
    "ca": ["dim sum chef"],
    "ae": ["dim sum chef", "chinese chef"],
    "qa": ["dim sum chef", "chinese chef", "chef de partie"],
    "sa": ["dim sum chef", "chinese chef"],
    "hk": ["dim sum chef"],
    "my": ["dim sum chef", "chinese chef", "dim sum"],
    "jp": ["点心", "中華 調理師", "中華料理 コック", "技能ビザ 調理"],
}
COUNTRY = {"nz": "Selandia Baru", "au": "Australia", "nl": "Belanda", "gb": "Inggris",
           "sg": "Singapura", "ca": "Kanada", "ae": "Uni Emirat Arab", "qa": "Qatar", "sa": "Arab Saudi",
           "hk": "Hong Kong", "my": "Malaysia", "jp": "Jepang"}
PRIORITY = {"nz": 1, "au": 2, "nl": 3, "jp": 3}

# A job must look like a kitchen role to be kept.
CHEF_WORDS = re.compile(r"(\b(chef|cook|kok|keuken|dim ?sum|dumpling|yum cha|kitchen|commis|sous|de partie|wok)\b|"
                        r"調理|料理人|コック|シェフ|点心|厨師)", re.I)
DIMSUM_WORDS = re.compile(r"(\b(dim ?sum|yum ?cha|dumpling|cantonese|har gow|siu mai|xiao long)\b|点心|飲茶|餃子|小籠包)", re.I)
SPONSOR_WORDS = re.compile(
    r"(visa sponsor|sponsorship|sponsor visa|will sponsor|can sponsor|accredited employer|\baewv\b|\b482\b|\btss\b|"
    r"skills in demand|work visa|work permit|werkvergunning|kennismigrant|\btwv\b|\bgvva\b|overseas applicants|"
    r"ビザ|在留資格|技能|外国人)", re.I)
NO_SPONSOR = re.compile(r"(no sponsorship|not sponsor|cannot sponsor|unable to sponsor|must have (full )?(working )?rights|"
                        r"citizens? (or|and) (permanent )?residents? only|nz residents only|pr only)", re.I)
ASIAN_WORDS = re.compile(r"(\b(chinese|asian|cantonese|dim ?sum|yum ?cha|dumpling|wok|szechuan|sichuan|hong kong|"
                         r"oriental|pan.?asian|noodle|bao)\b|中華|中国料理|広東|四川)", re.I)
EXCLUDE = re.compile(r"\b(pastry|baker|bakery|ice cream|patissier|barista|nationality only|nationals only|"
                     r"saudi national|emirati only|uae national)\b", re.I)
GULF = {"ae", "qa", "sa"}
# Ads that Jooble files under the wrong country, e.g. Warrington in England as Warrington in Otago.
WRONG_PLACE = {"nz": re.compile(r"£|\bwarrington\b", re.I)}
SENIOR = re.compile(r"\b(sous|de partie|cdp|head chef|senior|lead|section)\b", re.I)


def adzuna(country, what, app_id, app_key):
    params = {
        "app_id": app_id, "app_key": app_key, "what_phrase": what, "results_per_page": 50,
        "max_days_old": 30, "sort_by": "date", "content-type": "application/json",
    }
    url = f"https://api.adzuna.com/v1/api/jobs/{country}/search/1?" + urllib.parse.urlencode(params)
    req = urllib.request.Request(url, headers={"User-Agent": "dimsum-chef-jobs/1.0"})
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.load(r).get("results", [])


CJ_LOCALE = {"nz": "en_NZ", "au": "en_AU", "nl": "nl_NL", "gb": "en_GB", "sg": "en_SG", "ca": "en_CA"}


def careerjet(country, what, key):
    """Return Careerjet results converted to the Adzuna-like shape used by to_job."""
    params = {"locale_code": CJ_LOCALE[country], "keywords": what, "sort": "date", "page_size": 50,
              "user_ip": os.environ.get("RUNNER_IP", "1.1.1.1"), "user_agent": "Mozilla/5.0 (dimsum-chef-jobs)"}
    url = "https://search.api.careerjet.net/v4/query?" + urllib.parse.urlencode(params)
    auth = base64.b64encode(f"{key}:".encode()).decode()
    req = urllib.request.Request(url, headers={"Authorization": f"Basic {auth}", "User-Agent": "dimsum-chef-jobs/1.0"})
    with urllib.request.urlopen(req, timeout=30) as r:
        data = json.load(r)
    out = []
    for j in data.get("jobs", []) if data.get("type") == "JOBS" else []:
        u = j.get("url") or ""
        out.append({"id": "cj" + hashlib.md5(u.encode()).hexdigest()[:16], "title": j.get("title"),
                    "description": j.get("description"), "company": {"display_name": j.get("company")},
                    "location": {"display_name": j.get("locations")}, "created": _cj_date(j.get("date")),
                    "redirect_url": u, "salary_min": j.get("salary_min"), "salary_max": j.get("salary_max")})
    return out


def _cj_date(d):
    if not d:
        return ""
    for fmt in ("%a, %d %b %Y %H:%M:%S %Z", "%Y-%m-%dT%H:%M:%SZ", "%Y-%m-%d"):
        try:
            return datetime.strptime(d, fmt).date().isoformat()
        except ValueError:
            pass
    return str(d)[:10]


JOOBLE_LOCATION = {"nz": "New Zealand", "au": "Australia", "nl": "Nederland", "gb": "United Kingdom",
                   "sg": "Singapore", "ca": "Canada", "ae": "United Arab Emirates", "qa": "Qatar",
                   "sa": "Saudi Arabia", "hk": "Hong Kong", "my": "Malaysia", "jp": "日本"}


def secret(name):
    """Read a secret from its own env var, or from SECRETS_JSON (all repo secrets passed by the workflow)."""
    if os.environ.get(name):
        return os.environ[name]
    try:
        return json.loads(os.environ.get("SECRETS_JSON") or "{}").get(name)
    except ValueError:
        return None


JOOBLE_ALT_LOCATIONS = {"jp": ["日本", "Japan", "東京都", ""]}


def jooble(country, what, key):
    for loc in JOOBLE_ALT_LOCATIONS.get(country, [JOOBLE_LOCATION[country]]):
        res = _jooble(country, what, key, loc)
        page = res
        for n in range(2, PAGES + 1):
            if len(page) < 50:
                break
            page = _jooble(country, what, key, loc, n)
            res = res + page
        if res:
            return res
    return []


def _jooble(country, what, key, location, page=1):
    body = json.dumps({"keywords": what, "location": location, "ResultOnPage": 50, "page": page}).encode()
    last = None
    for host in (f"https://{country}.jooble.org", "https://jooble.org"):
        req = urllib.request.Request(f"{host}/api/{key}", data=body, method="POST",
                                     headers={"Content-Type": "application/json", "User-Agent": "dimsum-chef-jobs/1.0"})
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                data = json.load(r)
            print(f"  jooble {host} '{what}' @ '{location}' p{page}: {len(data.get('jobs', []))} jobs")
            break
        except Exception as e:
            print(f"  jooble {host} '{what}' @ '{location}': {e}")
            last = e
    else:
        raise last
    return [{"id": "jb" + str(j.get("id")), "title": j.get("title"), "description": j.get("snippet"),
             "company": {"display_name": j.get("company")}, "location": {"display_name": j.get("location")},
             "created": (j.get("updated") or "")[:10], "redirect_url": j.get("link"), "source": j.get("source")}
            for j in data.get("jobs", [])]


def sources():
    """Yield (name, fetch function) for every job source that has a key."""
    if secret("CAREERJET_API_KEY"):
        k = secret("CAREERJET_API_KEY")
        yield "careerjet", lambda cc, w: careerjet(cc, w, k) if cc in CJ_LOCALE else []
    jk = {cc: secret(f"JOOBLE_KEY_{cc.upper()}") for cc in SEARCHES if secret(f"JOOBLE_KEY_{cc.upper()}")}
    if jk:
        yield "jooble", lambda cc, w: jooble(cc, w, jk[cc]) if cc in jk else []
    if secret("ADZUNA_APP_ID") and secret("ADZUNA_APP_KEY"):
        a, b = secret("ADZUNA_APP_ID"), secret("ADZUNA_APP_KEY")
        yield "adzuna", lambda cc, w: adzuna(cc, w, a, b) if cc in ("nz", "au", "nl", "gb", "sg", "ca") else []


def clean(text):
    return re.sub(r"<[^>]+>", " ", text or "").replace("…", "...").strip()


def to_job(country, raw):
    title = clean(raw.get("title"))
    desc = clean(raw.get("description"))
    blob = f"{title} {desc}"
    sponsor = "no" if NO_SPONSOR.search(blob) else ("yes" if SPONSOR_WORDS.search(blob) else "unknown")
    if country in GULF and sponsor == "unknown":
        sponsor = "yes"  # Gulf employers normally provide the employment visa
    return {
        "id": f"{country}-{raw.get('id')}",
        "country": COUNTRY[country],
        "cc": country,
        "title": title,
        "company": clean((raw.get("company") or {}).get("display_name")) or "Unknown employer",
        "location": clean((raw.get("location") or {}).get("display_name")),
        "salary_min": raw.get("salary_min"),
        "salary_max": raw.get("salary_max"),
        "posted": (raw.get("created") or "")[:10],
        "url": raw.get("redirect_url"),
        "snippet": desc[:400],
        "source": clean(raw.get("source")) or "",
        "sponsor": sponsor,
        "dimsum": bool(DIMSUM_WORDS.search(blob)),
        "asian": bool(ASIAN_WORDS.search(blob)),
        "level2_title": bool(SENIOR.search(title)),
    }


def score(j):
    s = 0
    s += {"yes": 40, "unknown": 10, "no": -50}[j["sponsor"]]
    s += 25 if j["dimsum"] else 0
    s += 20 if j.get("asian") else 0
    s += {1: 20, 2: 12, 3: 10}.get(PRIORITY.get(j["cc"], 9), 0)
    s -= 15 if j["cc"] in GULF else 0  # stepping stone, below priority countries at equal fit
    s += 8 if j["cc"] == "nz" and j["level2_title"] else 0
    return s


def wrong_place(j):
    rx = WRONG_PLACE.get(j["cc"])
    return bool(rx and rx.search(f"{j['title']} {j['company']} {j.get('snippet', '')}"))


def drop_stale(jobs, seen, ok, today):
    """Split jobs into (still listed, gone). A day only counts as missed when that country's searches all worked."""
    keep, gone = [], []
    oldest = (datetime.fromisoformat(today) - timedelta(days=MAX_AGE_DAYS)).date().isoformat()
    for j in jobs:
        if j["id"] in seen:
            j["last_seen"], j["missed"] = today, 0
        elif j["cc"] in ok:
            if "last_seen" not in j:  # stored before this check existed
                old = j.get("first_seen", today) < (datetime.fromisoformat(today) - timedelta(days=2)).date().isoformat()
                j["last_seen"], j["missed"] = j.get("first_seen", today), MAX_MISSED_DAYS if old else 0
            elif j["last_seen"] != today and j.get("missed_day") != today:
                j["missed"], j["missed_day"] = j.get("missed", 0) + 1, today
        closed = j.get("missed", 0) >= MAX_MISSED_DAYS or (j.get("posted") or today) < oldest
        (gone if closed else keep).append(j)
    return keep, gone


def load():
    if DATA.exists():
        return json.loads(DATA.read_text(encoding="utf-8"))
    return {"updated": None, "jobs": []}


def send_whatsapp(new_jobs, total):
    phone, key = secret("CALLMEBOT_PHONE"), secret("CALLMEBOT_APIKEY")
    if not (phone and key):
        print("WhatsApp not configured; skipping message.")
        return False
    top = sorted(new_jobs, key=score, reverse=True)[:8]
    lines = [f"Lowongan chef: {len(new_jobs)} baru hari ini ({total} di daftar)."]
    for j in top:
        tag = "SPONSOR" if j["sponsor"] == "yes" else ("tanpa sponsor" if j["sponsor"] == "no" else "tanya visa")
        lines.append(f"- [{tag}] {j['title']} | {j['company']} | {j['country']}\n  {j['url']}")
    if not new_jobs:
        lines = [f"Lowongan chef: tidak ada yang baru hari ini ({total} masih di daftar)."]
    if os.environ.get("DASHBOARD_URL"):
        lines.append(f"Lihat semua: {os.environ['DASHBOARD_URL']}")
    text = "\n".join(lines)[:3500]
    url = "https://api.callmebot.com/whatsapp.php?" + urllib.parse.urlencode(
        {"phone": phone, "text": text, "apikey": key})
    try:
        with urllib.request.urlopen(url, timeout=30) as r:
            print("WhatsApp sent:", r.status)
            return True
    except Exception as e:  # never fail the run because of the message
        print("WhatsApp failed:", e)
        return False


def main():
    srcs = list(sources())
    if not srcs:
        print("No job source key set yet (CAREERJET_API_KEY or JOOBLE_KEY_NZ/AU/NL). Publishing the dashboard without collecting.")
        return
    store = load()
    known = {j["id"]: j for j in store["jobs"]}
    gone_before = store.get("gone", {})  # id -> first_seen, so a returning ad is not shown as new
    seen, worked, failed = set(), set(), set()
    today = datetime.now(timezone(timedelta(hours=7))).date().isoformat()  # date in WIB
    new = []
    combos = [(n, f, cc, w) for n, f in srcs for cc, ph in SEARCHES.items() for w in ph]
    for name, fetch, cc, what in combos:
        try:
            results = fetch(cc, what)
        except Exception as e:
            print(f"{name} {cc} '{what}': {e}")
            failed.add(cc)
            continue
        if results:
            worked.add(cc)
        for raw in results:
            j = to_job(cc, raw)
            if not CHEF_WORDS.search(j["title"]):
                continue
            seen.add(j["id"])
            if j["id"] in known:
                known[j["id"]].update({k: v for k, v in j.items() if k != "first_seen"})
                continue
            j["first_seen"] = gone_before.get(j["id"], today)
            known[j["id"]] = j
            if j["first_seen"] == today:
                new.append(j)
        time.sleep(1)
    jobs = [j for j in known.values() if not EXCLUDE.search(j["title"]) and not wrong_place(j)]
    jobs, closed = drop_stale(jobs, seen, worked - failed, today)
    remember = (datetime.now(timezone.utc) - timedelta(days=90)).date().isoformat()
    gone = {i: d for i, d in {**gone_before, **{j["id"]: j.get("first_seen", today) for j in closed}}.items() if d >= remember}
    for j in jobs:
        gone.pop(j["id"], None)
    print(f"{len(closed)} no longer listed or too old, removed")
    for j in jobs:
        j["country"] = COUNTRY.get(j["cc"], j["country"])
        blob = f"{j['title']} {j.get('snippet', '')}"
        j["asian"] = bool(ASIAN_WORDS.search(blob))
        if j["cc"] in GULF and j["sponsor"] == "unknown":
            j["sponsor"] = "yes"
    for j in jobs:
        j["score"] = score(j)
    jobs.sort(key=lambda j: j.get("posted", ""), reverse=True)
    jobs.sort(key=lambda j: j["score"], reverse=True)
    wib = datetime.now(timezone(timedelta(hours=7)))
    bln = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"][wib.month - 1]
    prev_run = store.get("run_date")
    new_today = len(new) + (store.get("new_count", 0) if prev_run == today else 0)
    store = {"updated": f"{wib.day} {bln} {wib.year} {wib:%H.%M} WIB", "run_date": today, "new_count": new_today,
             "whatsapp_date": store.get("whatsapp_date"), "gone": gone, "jobs": jobs}
    print(f"{len(new)} new, {len(jobs)} total")
    if store.get("whatsapp_date") != today:
        today_new = [j for j in jobs if j.get("first_seen") == today]
        if send_whatsapp(today_new, len(jobs)):
            store["whatsapp_date"] = today
    else:
        print("WhatsApp already sent today; skipping.")
    DATA.write_text(json.dumps(store, ensure_ascii=False, indent=1), encoding="utf-8")


if __name__ == "__main__":
    main()
