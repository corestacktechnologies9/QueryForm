/**
 * ==================================================================
 *  Corestack Technologies — Enquiry & Support Form (Backend)
 *  Google Apps Script → saves every query to Google Sheets
 * ==================================================================
 *  Apps Script project files:
 *    Code.gs     ← this file
 *    Index.html  ← the form page (name the file exactly "Index")
 *
 *  First-time setup: select the function "setup" in the toolbar and
 *  click Run once. It creates the sheet tab with headers/formatting
 *  and asks for permissions.
 * ==================================================================
 */

var CONFIG = {
  // Leave blank if you opened Apps Script from the Google Sheet itself
  // (Extensions → Apps Script). Otherwise paste the Sheet ID from its URL:
  // https://docs.google.com/spreadsheets/d/THIS_PART_IS_THE_ID/edit
  SHEET_ID: '',

  SHEET_NAME: 'Customer Queries',
  TICKET_PREFIX: 'CST',
  COMPANY_NAME: 'Corestack Technologies',

  // Optional: alert your support team on every new query.
  // One or more addresses, comma-separated. Leave blank to turn off.
  NOTIFY_EMAIL: '',

  // Optional: email the customer an acknowledgement with their ticket ID.
  SEND_CUSTOMER_ACK: false
};

/*
 * Private settings: this code is published on GitHub and copied into Apps
 * Script automatically, so don't type email addresses or Sheet IDs above.
 * Put them in Apps Script → Project Settings (gear icon) → Script Properties
 * instead, using the same names: NOTIFY_EMAIL, SHEET_ID, SEND_CUSTOMER_ACK
 * (true/false). A Script Property always wins over the value above.
 */
(function applyScriptProperties_() {
  try {
    var p = PropertiesService.getScriptProperties();
    ['SHEET_ID', 'NOTIFY_EMAIL', 'SEND_CUSTOMER_ACK'].forEach(function (key) {
      var v = p.getProperty(key);
      if (v === null || v === '') return;
      v = String(v).trim();
      CONFIG[key] = (key === 'SEND_CUSTOMER_ACK') ? /^(true|yes|1)$/i.test(v) : v;
    });
  } catch (e) { /* properties unavailable (e.g. no authorisation yet): keep defaults */ }
})();

var REQUEST_TYPES = ['New Enquiry', 'Support'];
var CATEGORIES    = ['Software Development', 'Software', 'Hardware', 'Networking'];
var PRIORITIES    = ['Low', 'Medium', 'High', 'Critical'];
var CONTACT_PREFS = ['Phone', 'Email', 'WhatsApp'];
var STATUSES      = ['Open', 'In Progress', 'On Hold', 'Resolved', 'Closed'];
var BUDGETS       = ['Under ₹25,000', '₹25,000 – ₹1 lakh', '₹1 – 5 lakh', '₹5 – 20 lakh', 'Above ₹20 lakh', 'Not sure yet'];
var TIMELINES     = ['As soon as possible', 'Within 1 month', '1 – 3 months', '3 months or more', 'Just exploring'];

var HEADERS = [
  'Ticket ID', 'Submitted On', 'Full Name', 'Company / Organisation', 'Email', 'Phone',
  'Category', 'Issue Type', 'Priority', 'Product / Device / Version', 'Subject',
  'Description', 'Preferred Contact', 'Status', 'Assigned To', 'Remarks', 'Source',
  // Added Dec 2026 for new-customer enquiries. Always appended at the END so
  // existing rows and columns never move.
  'Request Type', 'Budget', 'Timeline'
];

// 1-based column positions (keep in sync with HEADERS)
var COL = { DATE: 2, PHONE: 6, PRIORITY: 9, DESCRIPTION: 12, STATUS: 14, REQUEST_TYPE: 18 };


/* ------------------------------------------------------------------
 *  Web app entry points
 * ------------------------------------------------------------------ */

/** Serves the form when someone opens the Web App URL. */
function doGet() {
  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle('Enquiry & Support Form | ' + CONFIG.COMPANY_NAME)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL); // allows embedding in your website via <iframe>
}

/** Called by the form page through google.script.run (page served by this web app). */
function submitQuery(data) {
  try {
    return saveQuery_(data || {}, 'Web App');
  } catch (err) {
    return { ok: false, message: err.message };
  }
}

/** Called when the same Index.html is hosted on another website and POSTs here. */
function doPost(e) {
  var result;
  try {
    result = saveQuery_((e && e.parameter) ? e.parameter : {}, 'Website');
  } catch (err) {
    result = { ok: false, message: err.message };
  }
  return ContentService.createTextOutput(JSON.stringify(result))
    .setMimeType(ContentService.MimeType.JSON);
}

/** Run once from the editor: creates/formats the sheet and triggers authorisation. */
function setup() {
  var sheet = getSheet_();
  Logger.log('Ready → tab "' + sheet.getName() + '" in ' + sheet.getParent().getUrl());
}


/* ------------------------------------------------------------------
 *  Core logic
 * ------------------------------------------------------------------ */

function saveQuery_(raw, source) {
  var d = {
    fullName:    clean_(raw.fullName, 100),
    company:     clean_(raw.company, 150),
    email:       clean_(raw.email, 150).toLowerCase(),
    phone:       clean_(raw.phone, 20).replace(/[^\d+\-\s()]/g, ''),
    requestType: clean_(raw.requestType, 20),
    category:    clean_(raw.category, 30),
    issueType:   clean_(raw.issueType, 80),
    priority:    clean_(raw.priority, 20),
    product:     clean_(raw.product, 150),
    subject:     clean_(raw.subject, 150),
    description: clean_(raw.description, 2000, true),
    contactPref: clean_(raw.contactPref, 20),
    budget:      clean_(raw.budget, 40),
    timeline:    clean_(raw.timeline, 40),
    consent:     clean_(raw.consent, 5),
    website:     clean_(raw.website, 200) // honeypot: real visitors never fill this
  };

  // Bots fill the hidden field — pretend success, save nothing.
  if (d.website) return { ok: true, ticketId: '' };

  // Older copies of the form don't send requestType: treat them as support.
  if (REQUEST_TYPES.indexOf(d.requestType) === -1) d.requestType = 'Support';
  var isEnquiry = d.requestType === 'New Enquiry';
  if (isEnquiry) d.priority = '';                       // enquiries have no urgency level
  else { d.budget = ''; d.timeline = ''; }              // budget/timeline only for enquiries
  if (BUDGETS.indexOf(d.budget) === -1) d.budget = '';
  if (TIMELINES.indexOf(d.timeline) === -1) d.timeline = '';

  var problems = [];
  if (d.fullName.length < 2) problems.push('Full name is required.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(d.email)) problems.push('A valid email address is required.');
  var digits = d.phone.replace(/\D/g, '');
  if (digits.length < 10 || digits.length > 15) problems.push('A valid phone number (10–15 digits) is required.');
  if (CATEGORIES.indexOf(d.category) === -1) problems.push('Category must be Software Development, Software, Hardware or Networking.');
  if (!d.issueType) problems.push('Please pick what the request is about.');
  if (!isEnquiry && PRIORITIES.indexOf(d.priority) === -1) problems.push('Priority is required.');
  if (d.subject.length < 4) problems.push('Subject is required.');
  if (d.description.length < 15) problems.push('Description must be at least 15 characters.');
  if (d.consent !== 'Yes') problems.push('Consent to be contacted is required.');
  if (CONTACT_PREFS.indexOf(d.contactPref) === -1) d.contactPref = 'Email';
  if (problems.length) throw new Error(problems.join(' '));

  var now = new Date();
  var ticketId;
  var lock = LockService.getScriptLock();
  lock.waitLock(30000); // one write at a time → no duplicate ticket IDs

  try {
    var sheet = getSheet_();
    ticketId = nextTicketId_(now);

    sheet.appendRow([
      ticketId,
      now,
      safe_(d.fullName),
      safe_(d.company),
      safe_(d.email),
      "'" + d.phone,            // keep +91 / leading zeros as text
      d.category,
      safe_(d.issueType),
      d.priority,
      safe_(d.product),
      safe_(d.subject),
      safe_(d.description),
      d.contactPref,
      'Open',
      '',
      '',
      source,
      d.requestType,
      d.budget,
      d.timeline
    ]);

    var row = sheet.getLastRow();
    sheet.getRange(row, COL.DATE).setNumberFormat('dd-mmm-yyyy hh:mm AM/PM');
    sheet.getRange(row, COL.DESCRIPTION).setWrap(true);
    sheet.getRange(row, COL.STATUS).setDataValidation(statusRule_());
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }

  sendEmails_(d, ticketId, now); // failures here never block the submission
  return { ok: true, ticketId: ticketId };
}

function getSheet_() {
  var ss = CONFIG.SHEET_ID
    ? SpreadsheetApp.openById(CONFIG.SHEET_ID)
    : SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error('Spreadsheet not found. Set CONFIG.SHEET_ID in Code.gs.');

  var sheet = ss.getSheetByName(CONFIG.SHEET_NAME) || ss.insertSheet(CONFIG.SHEET_NAME);
  if (sheet.getLastRow() === 0) formatSheet_(sheet);
  else ensureNewColumns_(sheet);
  return sheet;
}

function formatSheet_(sheet) {
  sheet.getRange(1, 1, 1, HEADERS.length)
    .setValues([HEADERS])
    .setFontWeight('bold')
    .setFontColor('#FFFFFF')
    .setBackground('#14213D')
    .setVerticalAlignment('middle')
    .setWrap(true);
  sheet.setFrozenRows(1);
  sheet.setRowHeight(1, 38);

  var widths = [150, 160, 170, 190, 210, 130, 150, 200, 90, 200, 230, 400, 120, 110, 140, 220, 100, 130, 150, 150];
  widths.forEach(function (w, i) { sheet.setColumnWidth(i + 1, w); });

  var rules = [
    cfRule_(sheet, 'I2:I', 'Critical',    '#FDE2E1', '#B42318'),
    cfRule_(sheet, 'I2:I', 'High',        '#FEF0C7', '#B54708'),
    cfRule_(sheet, 'N2:N', 'Open',        '#E0E7FF', '#3538CD'),
    cfRule_(sheet, 'N2:N', 'In Progress', '#FEF0C7', '#B54708'),
    cfRule_(sheet, 'N2:N', 'On Hold',     '#F2F4F7', '#475467'),
    cfRule_(sheet, 'N2:N', 'Resolved',    '#DCFAE6', '#067647'),
    cfRule_(sheet, 'N2:N', 'Closed',      '#DCFAE6', '#067647'),
    cfRule_(sheet, 'G2:G', 'Software',    '#ECEEFC', '#3B47B8'),
    cfRule_(sheet, 'G2:G', 'Hardware',    '#FCF1E1', '#94590B'),
    cfRule_(sheet, 'G2:G', 'Networking',  '#E0F4F1', '#0B6E64'),
    cfRule_(sheet, 'G2:G', 'Software Development', '#FBE7F2', '#8E2463'),
    cfRule_(sheet, 'R2:R', 'New Enquiry', '#DCFAE6', '#067647'),
    cfRule_(sheet, 'R2:R', 'Support',     '#E0E7FF', '#3538CD')
  ];
  sheet.setConditionalFormatRules(rules);
}

/**
 * Upgrades a sheet made by the older form: adds the new header cells
 * (Request Type, Budget, Timeline) after the existing columns. Nothing
 * that is already in the sheet is moved or overwritten.
 */
function ensureNewColumns_(sheet) {
  var lastCol = sheet.getLastColumn();
  if (lastCol >= HEADERS.length && sheet.getRange(1, HEADERS.length).getValue()) return; // already up to date

  var start = 18; // first new column (R)
  for (var c = start; c <= HEADERS.length; c++) {
    var cell = sheet.getRange(1, c);
    if (!cell.getValue()) {
      cell.setValue(HEADERS[c - 1])
        .setFontWeight('bold')
        .setFontColor('#FFFFFF')
        .setBackground('#14213D')
        .setVerticalAlignment('middle')
        .setWrap(true);
      sheet.setColumnWidth(c, c === start ? 130 : 150);
    }
  }
  var rules = sheet.getConditionalFormatRules();
  rules.push(cfRule_(sheet, 'G2:G', 'Software Development', '#FBE7F2', '#8E2463'));
  rules.push(cfRule_(sheet, 'R2:R', 'New Enquiry', '#DCFAE6', '#067647'));
  rules.push(cfRule_(sheet, 'R2:R', 'Support', '#E0E7FF', '#3538CD'));
  sheet.setConditionalFormatRules(rules);
}

function cfRule_(sheet, a1, text, bg, fg) {
  return SpreadsheetApp.newConditionalFormatRule()
    .whenTextEqualTo(text)
    .setBackground(bg)
    .setFontColor(fg)
    .setBold(true)
    .setRanges([sheet.getRange(a1)])
    .build();
}

function statusRule_() {
  return SpreadsheetApp.newDataValidation()
    .requireValueInList(STATUSES, true)
    .setAllowInvalid(false)
    .build();
}

/** CST-YYMMDD-0001 — running number stored in Script Properties. */
function nextTicketId_(date) {
  var props = PropertiesService.getScriptProperties();
  var seq = Number(props.getProperty('TICKET_SEQ') || 0) + 1;
  props.setProperty('TICKET_SEQ', String(seq));
  var stamp = Utilities.formatDate(date, Session.getScriptTimeZone(), 'yyMMdd');
  return CONFIG.TICKET_PREFIX + '-' + stamp + '-' + String(seq).padStart(4, '0');
}


/* ------------------------------------------------------------------
 *  Emails (optional — controlled by CONFIG)
 * ------------------------------------------------------------------ */

function sendEmails_(d, ticketId, now) {
  var when = Utilities.formatDate(now, Session.getScriptTimeZone(), 'dd MMM yyyy, hh:mm a');
  var isEnquiry = d.requestType === 'New Enquiry';
  var word = isEnquiry ? 'enquiry' : 'query';
  var rows = [
    ['Ticket ID', ticketId],
    ['Submitted on', when],
    ['Request type', isEnquiry ? 'New requirement' : 'Support'],
    ['Name', d.fullName],
    ['Company', d.company || '—'],
    ['Email', d.email],
    ['Phone', d.phone],
    ['Category', d.category],
    ['About', d.issueType]
  ];
  if (isEnquiry) {
    rows.push(['Budget', d.budget || '—'], ['Timeline', d.timeline || '—']);
  } else {
    rows.push(['Priority', d.priority]);
  }
  rows.push(
    [isEnquiry ? 'Existing setup' : 'Product / device', d.product || '—'],
    ['Preferred contact', d.contactPref],
    ['Subject', d.subject],
    ['Description', d.description]
  );

  // What the customer sees: no personal details repeated back.
  var hidden = { 'Name': 1, 'Company': 1, 'Email': 1, 'Phone': 1, 'Submitted on': 1, 'Preferred contact': 1, 'Description': 1 };
  var ackRows = rows.filter(function (r) { return !hidden[r[0]]; });

  if (CONFIG.NOTIFY_EMAIL) {
    try {
      MailApp.sendEmail({
        to: CONFIG.NOTIFY_EMAIL,
        replyTo: d.email,
        subject: '[' + ticketId + '] ' + (isEnquiry ? 'NEW ENQUIRY' : d.priority) + ' | ' + d.category + ' | ' + d.subject,
        htmlBody: emailShell_(isEnquiry ? 'New customer enquiry' : 'New customer query', tableHtml_(rows))
      });
    } catch (err) {
      console.error('Team alert failed: ' + err);
    }
  }

  if (CONFIG.SEND_CUSTOMER_ACK) {
    try {
      var body =
        '<p style="margin:0 0 12px">Dear ' + esc_(d.fullName) + ',</p>' +
        '<p style="margin:0 0 12px">We have received your ' + word + '. Please quote the reference below whenever you follow up with us.</p>' +
        '<p style="font-size:22px;font-weight:700;letter-spacing:1px;margin:16px 0">' + esc_(ticketId) + '</p>' +
        tableHtml_(ackRows) +
        '<p style="margin:16px 0 0">Our team will contact you by ' + esc_(d.contactPref.toLowerCase()) + '.</p>' +
        '<p style="margin:12px 0 0">Regards,<br>' + esc_(CONFIG.COMPANY_NAME) + (isEnquiry ? '' : ' Support') + '</p>';
      MailApp.sendEmail({
        to: d.email,
        subject: (isEnquiry ? 'Enquiry received: ' : 'Query received: ') + ticketId + ' | ' + CONFIG.COMPANY_NAME,
        htmlBody: emailShell_(isEnquiry ? 'Enquiry received' : 'Query received', body),
        name: CONFIG.COMPANY_NAME
      });
    } catch (err) {
      console.error('Customer acknowledgement failed: ' + err);
    }
  }
}

function emailShell_(title, inner) {
  return '<div style="font-family:Arial,Helvetica,sans-serif;color:#14213D;max-width:640px">' +
    '<div style="background:#14213D;color:#fff;padding:14px 18px;border-radius:8px 8px 0 0">' +
    '<strong style="font-size:16px">' + esc_(CONFIG.COMPANY_NAME) + '</strong><br>' +
    '<span style="font-size:13px;opacity:.8">' + esc_(title) + '</span></div>' +
    '<div style="border:1px solid #CDD5DF;border-top:0;padding:18px;border-radius:0 0 8px 8px">' + inner + '</div></div>';
}

function tableHtml_(rows) {
  return '<table cellpadding="8" cellspacing="0" style="border-collapse:collapse;width:100%;font-size:14px">' +
    rows.map(function (r) {
      return '<tr><td style="border:1px solid #CDD5DF;background:#F5F7F9;width:34%;font-weight:bold;vertical-align:top">' +
        esc_(r[0]) + '</td><td style="border:1px solid #CDD5DF;white-space:pre-wrap">' + esc_(r[1]) + '</td></tr>';
    }).join('') + '</table>';
}


/* ------------------------------------------------------------------
 *  Helpers
 * ------------------------------------------------------------------ */

function clean_(v, max, multiline) {
  v = (v === undefined || v === null) ? '' : String(v);
  v = v.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
  v = multiline ? v.replace(/\r\n?/g, '\n') : v.replace(/\s+/g, ' ');
  v = v.trim();
  return v.length > max ? v.slice(0, max) : v;
}

/** Stops text like "=IMPORTXML(...)" or "+91..." being treated as a formula. */
function safe_(v) {
  return /^[=+\-@]/.test(v) ? "'" + v : v;
}

function esc_(v) {
  return String(v == null ? '' : v)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
