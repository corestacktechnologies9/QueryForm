# Corestack Technologies — Enquiry & Support Form (3 Dec 2026)

Two files, deployed together as one Google Apps Script web app that saves every query to a Google Sheet.

- `Index.html` — the form page (watermark "CORESTACK TECHNOLOGIES" tiled over the page, also when printed). Redesigned 3 Dec 2026 as a 4-step flow. Step 1 asks "New requirement" (prospective customers: quotes, projects, purchases, installations) or "Support for an issue", then the area (Software Development, Software, Hardware, Networking) and an option list that fits both choices. Support asks priority; New requirement asks budget (INR ranges) and timeline instead, both optional. Then details → contact → review → ticket screen.
- `Index.backup-2026-12-03.html` / `Code.backup-2026-12-03.gs` — the earlier support-only versions, kept as backups.

## Look
- Style is set by `data-look` on the `<html>` tag: `aurora` (chosen 3 Dec 2026), `ocean`, `midnight` or `classic` (the first design).

## Added 3 Dec 2026 (enquiries)
- New fields sent by the form: `requestType` (New Enquiry / Support), `budget`, `timeline`. Category list now includes Software Development.
- Sheet gets three new columns at the END: R Request Type, S Budget, T Timeline. On an existing sheet they are added automatically on the next submission (or run `setup` once); existing rows and columns are never moved. Enquiries leave Priority blank.
- An older copy of the form that doesn't send `requestType` still works and is saved as Support.
- Email alerts say NEW ENQUIRY in the subject for enquiries.
- To go live: paste the new Code.gs and Index.html into Apps Script, run `setup` once, then Deploy → Manage deployments → Edit → New version.
- `Code.gs` — the Apps Script backend (`doGet` serves the form, `submitQuery` / `doPost` save to the sheet).

## Form fields
Full name*, Company (optional), Email*, Phone* (10–15 digits), Category* (Software / Hardware / Networking), Issue type* (list changes with the category), Product / device / version (optional), Priority* (Low / Medium / High / Critical, default Medium), Subject* (min 4 chars), Details* (15–2000 chars), Contact me by (Phone / Email / WhatsApp, default Email), Consent checkbox*. Hidden honeypot field `website` drops bot submissions.

Issue types:
- Software: Installation or setup, Licence or activation, Error crash or bug, Update or upgrade, Slow performance, Email or Office apps, Virus or malware, Data backup or recovery, Other
- Hardware: Desktop or laptop, Printer or scanner, Server or storage, Monitor or display, Keyboard mouse or peripherals, UPS or power, Repair or replacement, New purchase or quotation, Other
- Networking: Internet down or slow, Wi-Fi or wireless, Router or switch, LAN cabling, Firewall or security, VPN or remote access, IP address or DNS, CCTV or IP camera, Other

After submit: ticket ID `CST-YYMMDD-0001` (running number in Script Properties `TICKET_SEQ`) + printable summary.

## Sheet ("Customer Queries" tab, created by `setup()`)
Ticket ID | Submitted On | Full Name | Company / Organisation | Email | Phone | Category | Issue Type | Priority | Product / Device / Version | Subject | Description | Preferred Contact | Status | Assigned To | Remarks | Source
- Status dropdown: Open, In Progress, On Hold, Resolved, Closed (new rows = Open).
- Colour-coded Priority / Status / Category; phone kept as text (+91 stays); text starting with = + - @ saved as text.
- Validated again on the server; LockService so two submissions never get the same ticket ID.

## Settings at the top of Code.gs (plain constants)
- `SHEET_ID` — blank when the script is opened from the Sheet (Extensions → Apps Script).
- `NOTIFY_EMAIL` — team alert for every query (blank = off).
- Since 4 Dec 2026 `SHEET_ID`, `NOTIFY_EMAIL` and `SEND_CUSTOMER_ACK` can also be set in Apps Script → Project Settings → Script Properties (same names). Use that for real email addresses and Sheet IDs: this repository is public and its Code.gs is copied over the Apps Script one on every deploy.
- `SEND_CUSTOMER_ACK` — email the customer their ticket ID (false = off; Gmail ≈ 100 mails/day).
- `SCRIPT_URL` at the top of the script in Index.html — only when the page is hosted outside Apps Script (own website); paste the `/exec` URL.

## Setup
1. Google Sheet → Extensions → Apps Script.
2. Paste Code.gs into `Code.gs`.
3. + → HTML, name it exactly `Index`, paste Index.html.
4. Run `setup` once, allow permissions (creates the tab).
5. Deploy → New deployment → Web app; Execute as: Me; Who has access: Anyone → copy the `/exec` URL = live form.
6. After any code change: Deploy → Manage deployments → Edit → New version.

Website: embed the `/exec` URL in an `<iframe>`, or host Index.html and set `SCRIPT_URL`.

## Checked (3 Dec)
Both scripts pass a syntax check; page rendered on computer (light + dark) and phone with no errors; a full submission sends all fields and shows the ticket screen.

## Automatic deploy (GitHub → Apps Script)
`.github/workflows/deploy-apps-script.yml` runs on every change to `Code.gs` or `index.html` on `main` (or by hand: Actions → Deploy to Apps Script → Run workflow). It uses clasp to fetch the Apps Script project, replaces `Code.gs` and `Index` with the repository's files (other files and `appsscript.json` settings are kept), pushes, then updates the existing web app deployment, so the `/exec` link stays the same.

One-time setup:
1. Turn on the Apps Script API: https://script.google.com/home/usersettings → Google Apps Script API → On.
2. Sign clasp in to Google: open https://shell.cloud.google.com, run `npx @google/clasp@3.4.1 login --no-localhost`, open the link, allow access, then copy the address of the page that fails to load (starts with `http://localhost:8888`) and paste it into the shell. Run `cat ~/.clasprc.json` and copy all of it.
3. GitHub repo → Settings → Secrets and variables → Actions → New repository secret:
   - `CLASPRC_JSON` = the text from step 2
   - `SCRIPT_ID` = Apps Script → Project Settings → IDs → Script ID
   - `DEPLOYMENT_ID` = Apps Script → Deploy → Manage deployments → the web app's Deployment ID
4. Move any real `NOTIFY_EMAIL` / `SHEET_ID` from Code.gs in Apps Script into Script Properties before the first run.

Each deploy adds one Apps Script version (Google allows 200; old ones can be deleted under Project history).
