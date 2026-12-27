# Dimsum chef jobs abroad

A free daily list of dimsum and Chinese chef jobs in New Zealand, Australia, the Netherlands and a few other countries. Jobs that mention visa sponsorship come first. The dashboard also covers visa routes and costs for an Indonesian chef.

Every day at 06:00 Jakarta time, GitHub Actions:
1. collects new jobs from the Careerjet job search API (Adzuna optional) (`scripts/collect.py`),
2. saves them to `docs/jobs.json`, dropping ads that Jooble has not returned for 3 days or that are older than 45 days,
3. publishes the dashboard in `docs/` to GitHub Pages,
4. sends the new jobs to WhatsApp through CallMeBot (optional).

## One-time setup

1. **Pages:** Settings → Pages → Build and deployment → Source: **Deploy from a branch**, Branch: **main**, folder **/docs**, Save.
2. **Careerjet key (free):** create a publisher account at https://www.careerjet.com/partners/ (use the dashboard URL below as your website), then get the API key from the publisher area. Go to Settings → Secrets and variables → Actions → New repository secret and add `CAREERJET_API_KEY`.
   - Or use **Jooble** (free, 100 searches a day): request a key at https://nz.jooble.org/api/about, https://au.jooble.org/api/about and https://nl.jooble.org/api/about, and add them as `JOOBLE_KEY_NZ`, `JOOBLE_KEY_AU`, `JOOBLE_KEY_NL`. Any one of them is enough to start. Other countries work the same way: `JOOBLE_KEY_AE` (UAE, ae.jooble.org), `JOOBLE_KEY_QA`, `JOOBLE_KEY_SA`, `JOOBLE_KEY_GB`, `JOOBLE_KEY_CA`, `JOOBLE_KEY_SG`, `JOOBLE_KEY_HK`, `JOOBLE_KEY_MY`, `JOOBLE_KEY_JP`.
   - Optional: `ADZUNA_APP_ID` and `ADZUNA_APP_KEY` (Adzuna's free plan only allows 25 test calls, so it is not used by default).
3. **WhatsApp (optional, add later):**
   - Get the current bot number from https://www.callmebot.com/blog/free-api-whatsapp-messages/ and save it in your phone contacts. (In December 2026 the page said the bot was full; check again later.)
   - Send it this WhatsApp message: `I allow callmebot to send me messages`
   - It replies with your API key. Add two more secrets:
     - `CALLMEBOT_PHONE`: your number with country code, for example `+628123456789`
     - `CALLMEBOT_APIKEY`: the key it sent you
4. **First run:** Actions → Daily job collection → Run workflow.

The dashboard will be at `https://<your-account>.github.io/job-search/`.

## Changing what it searches

Edit `SEARCHES` at the top of `scripts/collect.py`. Country codes are Adzuna's (`nz`, `au`, `nl`, `gb`, `sg`, `ca`, ...).

## Applying from a phone

`apps-script/` holds a private approval page that runs inside the applicant's own Google account. See [apps-script/README.md](apps-script/README.md). Never commit a CV, contact details or application history here: this repository is public.
