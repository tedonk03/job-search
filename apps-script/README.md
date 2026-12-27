# Lamaran Chef: approve and send applications from a phone

A private page in the applicant's own Google account. Each morning at about 07:00 WIB it picks suitable jobs from the public dashboard, writes a draft for each, and emails him a link. He checks the job, the email and the CV, then taps **Setujui & kirim**. A private Google Sheet records what was sent, when, and with which CV.

It costs nothing. Only the Google account that installs it can open the page, so there is no extra password.

## Install (about 10 minutes, on a computer)

Do this once in the **test account** for dummy runs, then again in the **applicant's account** for real use. Each install has its own Sheet, so test data never mixes with real applications.

1. Sign in to the right Google account (a private browser window avoids mixing accounts). Open https://script.new and name the project `Lamaran Chef`.
2. Delete what is in the editor, paste all of [`lamaran-chef.gs`](https://raw.githubusercontent.com/tedonk03/job-search/main/apps-script/lamaran-chef.gs), and save.
3. Choose **siapkan** in the function list at the top and press **Run**. Google asks for permission. It will say the app isn't verified, because it is your own private script: choose **Advanced**, then **Go to Lamaran Chef**, then **Allow**.
4. The log at the bottom shows a link to the CV folder. Upload the CV files there: `CV NZ.pdf`, `CV NL.pdf`, `CV AU.pdf`, `CV GULF.pdf`, `CV MY.pdf`, `CV UMUM.pdf` (used for any other country).
5. **Deploy → New deployment → Web app**. Set **Execute as: Me** and **Who has access: Only myself**, then **Deploy**, and copy the link ending in `/exec`.
6. Open the link on the phone in Chrome, signed in to the same account. Use **⋮ → Add to Home screen**.
7. In **Atur**, fill in the name, a paragraph on experience (in English, matching the CV), the WhatsApp number and **Gmail untuk melamar** (always the applicant's Gmail), then save.

## Test mode

Test mode is on after installing: every email goes only to the account that installed it, with `[UJI COBA]` in the subject, and the application stays in the list. It can only be switched off when the page runs in the account named in **Gmail untuk melamar**, so a test install in another account can never email a restaurant.

## What lands where

- **Siap**: restaurants with a published email address (`docs/employers.json`), ads that state visa sponsorship, and jobs he adds himself. A restaurant in this list has not necessarily agreed to sponsor; the email asks.
- **Cek dulu**: any full-time chef job whose ad is unclear about visas.
- **Hidden**: ads that need local work rights, part-time work, general chef jobs in the Netherlands (Asian kitchens there are kept), wrong or too senior roles, ads older than 45 days, and Singapore and Australia unless sponsorship is stated.

The job feed only has a short extract of each ad and no email addresses. For those jobs he opens the ad, applies there with the copied text and the CV, and taps **Sudah saya lamar**. If the ad shows an address, he can paste it in and send from the page.

It refuses to send twice to one address within 90 days, and stops at 15 emails a day (change it in the Sheet's **Pengaturan** tab).

The buttons at the top of each list filter by country, and the page remembers the choice. **Negara utama** in **Atur** (New Zealand at first) decides which country's jobs come in first each morning; the others fill what is left of the 10 new jobs per list.

Each morning, waiting cards whose ad has left the job list are closed by themselves. Some closed ads still slip through because Jooble keeps listing them; he can tap **Sudah tutup** on those.

## Optional: SEEK job alerts

SEEK does not allow its site to be collected automatically, but it can email new matches every day. With this extra, the page reads those emails and turns chef jobs into cards under **Cek dulu**. He still applies on SEEK itself.

It needs one more Google permission: **view your email messages and settings**. Google cannot limit that to one sender, so the limit is in the code: it only searches for mail from `jobmail@s.seek.co.nz`. It cannot change, delete or send mail with this permission. Without these steps the page never asks for Gmail access.

1. On SEEK, save a search such as `chef visa sponsorship` in **All New Zealand** with daily emails, sent to the same Gmail account that runs the page.
2. In the script editor: **Project Settings** (gear) → tick **Show "appsscript.json" manifest file in editor**.
3. Back in the editor, replace all of `appsscript.json` with [`appsscript-seek.json`](https://raw.githubusercontent.com/tedonk03/job-search/main/apps-script/appsscript-seek.json).
4. **Files → + → Script**, name it `seek-alert`, and replace its content with [`seek-alert.gs`](https://raw.githubusercontent.com/tedonk03/job-search/main/apps-script/seek-alert.gs). Save all files.
5. Run **siapkan** and allow the new permission. The log shows how many SEEK emails and jobs it found.
6. **Deploy → Manage deployments → Edit → New version → Deploy**.

**Atur** shows the result of the last read and has an **Ambil sekarang** button. To turn it off, delete the `seek-alert` file, remove the `gmail.readonly` line and the Gmail service from `appsscript.json`, and deploy a new version.

## Changing it

Edit `src/`, run `python3 apps-script/build.py`, then `node --test apps-script/test/test.js`. To update an install, paste the new file, save, and use **Deploy → Manage deployments → Edit → New version**. The Sheet and the page link stay the same.
