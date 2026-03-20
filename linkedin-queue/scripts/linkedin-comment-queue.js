#!/usr/bin/env node

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

loadDotEnv();

const FROM_EMAIL = (process.env.LINKEDIN_QUEUE_FROM_EMAIL || '').toLowerCase();
const TZ = process.env.LINKEDIN_QUEUE_TIMEZONE || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
const EXCLUDED_EMAIL_DOMAIN = (process.env.LINKEDIN_QUEUE_EXCLUDED_EMAIL_DOMAIN || '').toLowerCase();
const MAX_PAGES_TO_SCAN = Number(process.env.LINKEDIN_QUEUE_MAX_PAGES || 6);
const OUTPUT_DIR = path.resolve(
  process.env.LINKEDIN_QUEUE_OUTPUT_DIR || path.join(process.cwd(), 'reports', 'linkedin-comment-queue')
);
const SOURCES = parseSources();

function loadDotEnv() {
  const envPath = path.join(process.cwd(), '.env');
  if (!fs.existsSync(envPath)) return;

  const content = fs.readFileSync(envPath, 'utf8');
  content.split(/\r?\n/).forEach((line) => {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) return;
    const idx = trimmed.indexOf('=');
    if (idx <= 0) return;
    const key = trimmed.slice(0, idx).trim();
    if (!key || process.env[key] !== undefined) return;
    const rawValue = trimmed.slice(idx + 1).trim();
    process.env[key] = rawValue.replace(/^"(.*)"$/, '$1').replace(/^'(.*)'$/, '$1');
  });
}

function ensureDirectory(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function parseArgs(argv) {
  const args = new Set(argv.slice(2));
  return {
    openAfterWrite: args.has('--open'),
    showHelp: args.has('--help') || args.has('-h')
  };
}

function printUsage() {
  console.log(
    [
      'Usage:',
      '  node skills/linkedin-queue/scripts/linkedin-comment-queue.js [--open] [--help]',
      '',
      'Required environment variables:',
      '  LINKEDIN_QUEUE_GOOGLE_OAUTH_CLIENT_ID',
      '  LINKEDIN_QUEUE_GOOGLE_OAUTH_CLIENT_SECRET',
      '  LINKEDIN_QUEUE_GOOGLE_OAUTH_REFRESH_TOKEN',
      '  LINKEDIN_QUEUE_FROM_EMAIL',
      '',
      'Source configuration (choose one):',
      '  1) LINKEDIN_QUEUE_SOURCES_FILE=./path/to/sources.json',
      '  2) LINKEDIN_QUEUE_SOURCES_JSON=\'[{"sourceName":"..."}]\'',
      '  3) LINKEDIN_QUEUE_SHEET_ID + LINKEDIN_QUEUE_SHEET_TAB + LINKEDIN_QUEUE_SHEET_RANGE + column vars',
      '',
      'See setup docs:',
      '  skills/linkedin-queue/references/setup.md'
    ].join('\n')
  );
}

function parseSources() {
  const jsonSources = process.env.LINKEDIN_QUEUE_SOURCES_JSON;
  if (jsonSources && String(jsonSources).trim()) {
    return validateSources(parseJsonSources(String(jsonSources), 'LINKEDIN_QUEUE_SOURCES_JSON'));
  }

  const fileSourcesPath = process.env.LINKEDIN_QUEUE_SOURCES_FILE;
  if (fileSourcesPath && String(fileSourcesPath).trim()) {
    const resolvedPath = path.resolve(String(fileSourcesPath).trim());
    if (!fs.existsSync(resolvedPath)) {
      throw new Error(`LINKEDIN_QUEUE_SOURCES_FILE does not exist: ${resolvedPath}`);
    }
    const content = fs.readFileSync(resolvedPath, 'utf8');
    return validateSources(parseJsonSources(content, `LINKEDIN_QUEUE_SOURCES_FILE (${resolvedPath})`));
  }

  const single = singleSourceFromEnv();
  if (single) {
    return validateSources([single]);
  }

  return [];
}

function parseJsonSources(raw, sourceLabel) {
  try {
    return JSON.parse(raw);
  } catch (error) {
    throw new Error(`Invalid JSON in ${sourceLabel}: ${error.message}`);
  }
}

function singleSourceFromEnv() {
  const spreadsheetId = String(process.env.LINKEDIN_QUEUE_SHEET_ID || '').trim();
  const tab = String(process.env.LINKEDIN_QUEUE_SHEET_TAB || '').trim();
  const range = String(process.env.LINKEDIN_QUEUE_SHEET_RANGE || '').trim();
  const firstNameCol = String(process.env.LINKEDIN_QUEUE_FIRST_NAME_COL || '').trim().toUpperCase();
  const lastNameCol = String(process.env.LINKEDIN_QUEUE_LAST_NAME_COL || '').trim().toUpperCase();
  const emailCol = String(process.env.LINKEDIN_QUEUE_EMAIL_COL || '').trim().toUpperCase();
  const linkedinCol = String(process.env.LINKEDIN_QUEUE_LINKEDIN_COL || '').trim().toUpperCase();

  const hasAnySingleSourceValue =
    spreadsheetId || tab || range || firstNameCol || lastNameCol || emailCol || linkedinCol;
  if (!hasAnySingleSourceValue) return null;

  return {
    sourceName: String(process.env.LINKEDIN_QUEUE_SOURCE_NAME || 'Default Source').trim(),
    spreadsheetId,
    tab,
    range,
    firstNameCol,
    lastNameCol,
    emailCol,
    linkedinCol
  };
}

function validateSources(input) {
  if (!Array.isArray(input)) {
    throw new Error('LinkedIn queue sources must be an array of source objects.');
  }

  const requiredFields = ['sourceName', 'spreadsheetId', 'tab', 'range', 'firstNameCol', 'lastNameCol', 'emailCol', 'linkedinCol'];
  const colPattern = /^[A-Z]+$/;
  const normalized = input.map((source, index) => {
    if (!source || typeof source !== 'object') {
      throw new Error(`Invalid source at index ${index}: expected an object.`);
    }

    const clean = {};
    for (const field of requiredFields) {
      const raw = source[field];
      const value = String(raw || '').trim();
      if (!value) {
        throw new Error(`Invalid source at index ${index}: missing "${field}".`);
      }
      clean[field] = field.endsWith('Col') ? value.toUpperCase() : value;
    }

    const rangeParts = clean.range.split(':');
    if (rangeParts.length !== 2 || !colPattern.test(rangeParts[0]) || !colPattern.test(rangeParts[1])) {
      throw new Error(`Invalid source at index ${index}: "range" must look like "B:K".`);
    }

    ['firstNameCol', 'lastNameCol', 'emailCol', 'linkedinCol'].forEach((key) => {
      if (!colPattern.test(clean[key])) {
        throw new Error(`Invalid source at index ${index}: "${key}" must be a column letter (for example "F").`);
      }
    });

    return clean;
  });

  return normalized;
}

function colToIndex(col) {
  let total = 0;
  for (let i = 0; i < col.length; i += 1) {
    total = total * 26 + (col.charCodeAt(i) - 64);
  }
  return total - 1;
}

function datePartsForTimezone(date, timeZone) {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  });
  const parts = formatter.formatToParts(date);
  const map = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return {
    year: Number(map.year),
    month: Number(map.month),
    day: Number(map.day)
  };
}

function yyyymmdd(dateParts) {
  const year = String(dateParts.year);
  const month = String(dateParts.month).padStart(2, '0');
  const day = String(dateParts.day).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function yyyymmddSlash(dateParts) {
  const year = String(dateParts.year);
  const month = String(dateParts.month).padStart(2, '0');
  const day = String(dateParts.day).padStart(2, '0');
  return `${year}/${month}/${day}`;
}

function localYmd(date, timeZone) {
  return yyyymmdd(datePartsForTimezone(date, timeZone));
}

function getDateWindow(timeZone) {
  const now = new Date();
  const today = datePartsForTimezone(now, timeZone);
  const utcMidnightToday = Date.UTC(today.year, today.month - 1, today.day);
  const utcMidnightYesterday = utcMidnightToday - 24 * 60 * 60 * 1000;

  const yesterdayDate = new Date(utcMidnightYesterday);
  const yesterday = {
    year: yesterdayDate.getUTCFullYear(),
    month: yesterdayDate.getUTCMonth() + 1,
    day: yesterdayDate.getUTCDate()
  };

  return {
    today,
    yesterday,
    afterDate: yyyymmddSlash(yesterday),
    beforeDate: yyyymmddSlash(today),
    labelDate: yyyymmdd(today),
    labelYesterday: yyyymmdd(yesterday)
  };
}

async function fetchAccessToken() {
  const clientId = process.env.LINKEDIN_QUEUE_GOOGLE_OAUTH_CLIENT_ID || process.env.GOOGLE_OAUTH_CLIENT_ID;
  const clientSecret =
    process.env.LINKEDIN_QUEUE_GOOGLE_OAUTH_CLIENT_SECRET || process.env.GOOGLE_OAUTH_CLIENT_SECRET;
  const refreshToken =
    process.env.LINKEDIN_QUEUE_GOOGLE_OAUTH_REFRESH_TOKEN || process.env.GOOGLE_OAUTH_REFRESH_TOKEN;

  if (!clientId || !String(clientId).trim()) {
    throw new Error(
      'Missing OAuth client id. Set LINKEDIN_QUEUE_GOOGLE_OAUTH_CLIENT_ID (preferred) or GOOGLE_OAUTH_CLIENT_ID.'
    );
  }
  if (!clientSecret || !String(clientSecret).trim()) {
    throw new Error(
      'Missing OAuth client secret. Set LINKEDIN_QUEUE_GOOGLE_OAUTH_CLIENT_SECRET (preferred) or GOOGLE_OAUTH_CLIENT_SECRET.'
    );
  }
  if (!refreshToken || !String(refreshToken).trim()) {
    throw new Error(
      'Missing OAuth refresh token. Set LINKEDIN_QUEUE_GOOGLE_OAUTH_REFRESH_TOKEN (preferred) or GOOGLE_OAUTH_REFRESH_TOKEN.'
    );
  }

  const body = new URLSearchParams({
    client_id: String(clientId).trim(),
    client_secret: String(clientSecret).trim(),
    refresh_token: String(refreshToken).trim(),
    grant_type: 'refresh_token'
  });

  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Failed to get OAuth token (${response.status}): ${text}`);
  }

  const payload = await response.json();
  if (!payload.access_token) {
    throw new Error('OAuth token response did not include access_token');
  }
  return payload.access_token;
}

async function googleGetJson(url, accessToken) {
  const response = await fetch(url, {
    headers: {
      authorization: `Bearer ${accessToken}`,
      accept: 'application/json'
    }
  });
  if (!response.ok) {
    const text = await response.text();
    if (
      response.status === 403 &&
      (text.includes('ACCESS_TOKEN_SCOPE_INSUFFICIENT') || text.includes('insufficientPermissions'))
    ) {
      throw new Error(
        'Google token is missing required scopes. Re-create GOOGLE_OAUTH_REFRESH_TOKEN with: ' +
          'https://www.googleapis.com/auth/gmail.metadata (preferred; use gmail.readonly only as fallback) and ' +
          'https://www.googleapis.com/auth/spreadsheets.readonly'
      );
    }
    throw new Error(`Google API request failed (${response.status}): ${text}`);
  }
  return response.json();
}

function extractEmails(input) {
  if (!input) return [];
  const matches = String(input).match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi);
  if (!matches) return [];
  return matches.map((value) => value.toLowerCase());
}

function readHeader(headers, targetName) {
  if (!Array.isArray(headers)) return '';
  const found = headers.find((header) => String(header.name || '').toLowerCase() === targetName.toLowerCase());
  return found ? String(found.value || '') : '';
}

async function fetchSentRecipientEmails(accessToken, fromEmail, excludedDomain, dateWindow) {
  const allRecipients = new Set();
  const recipients = new Set();
  const query = `in:sent from:${fromEmail} after:${dateWindow.afterDate} before:${dateWindow.beforeDate}`;
  let pageToken = null;
  let pagesScanned = 0;
  let messagesScanned = 0;

  do {
    const url = new URL('https://gmail.googleapis.com/gmail/v1/users/me/messages');
    url.searchParams.append('labelIds', 'SENT');
    url.searchParams.set('q', query);
    url.searchParams.set('maxResults', '500');
    if (pageToken) url.searchParams.set('pageToken', pageToken);

    const listPayload = await googleGetJson(url.toString(), accessToken);
    const messages = Array.isArray(listPayload.messages) ? listPayload.messages : [];
    pagesScanned += 1;

    for (const message of messages) {
      const msgUrl = new URL(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${message.id}`);
      msgUrl.searchParams.set('format', 'metadata');
      msgUrl.searchParams.append('metadataHeaders', 'From');
      msgUrl.searchParams.append('metadataHeaders', 'To');
      msgUrl.searchParams.append('metadataHeaders', 'Cc');
      msgUrl.searchParams.append('metadataHeaders', 'Bcc');
      msgUrl.searchParams.append('metadataHeaders', 'Date');

      const detail = await googleGetJson(msgUrl.toString(), accessToken);
      messagesScanned += 1;
      if (messagesScanned % 100 === 0) {
        console.log(`Scanned ${messagesScanned} sent messages so far...`);
      }
      const headers = detail?.payload?.headers || [];
      const dateHeader = readHeader(headers, 'Date');
      const dateValue = dateHeader ? new Date(dateHeader) : null;
      if (!(dateValue instanceof Date) || Number.isNaN(dateValue.getTime())) {
        continue;
      }
      const messageDate = localYmd(dateValue, TZ);
      if (messageDate !== dateWindow.labelYesterday) {
        continue;
      }

      const fromHeader = readHeader(headers, 'From');
      const fromEmails = extractEmails(fromHeader);
      if (!fromEmails.includes(fromEmail)) {
        continue;
      }

      const allRecipientText = [readHeader(headers, 'To'), readHeader(headers, 'Cc'), readHeader(headers, 'Bcc')]
        .filter(Boolean)
        .join(', ');

      extractEmails(allRecipientText).forEach((email) => {
        if (email === fromEmail) return;
        allRecipients.add(email);
        const domain = email.split('@')[1] || '';
        if (excludedDomain && domain === excludedDomain) return;
        recipients.add(email);
      });
    }

    pageToken = listPayload.nextPageToken || null;

    if (pagesScanned >= MAX_PAGES_TO_SCAN) {
      break;
    }
  } while (pageToken);

  return {
    recipients: Array.from(recipients).sort(),
    stats: {
      messagesScanned,
      recipientsScanned: recipients.size,
      recipientsExcludedByDomain: excludedDomain ? allRecipients.size - recipients.size : 0,
      excludedDomain
    }
  };
}

function normalizeLinkedinUrl(rawValue) {
  const value = String(rawValue || '').trim();
  if (!value) return '';

  let url = value;
  if (!/^https?:\/\//i.test(url)) {
    url = `https://${url}`;
  }

  try {
    const parsed = new URL(url);
    parsed.hash = '';
    parsed.search = '';
    const noTrailingSlash = parsed.toString().replace(/\/+$/, '');
    return noTrailingSlash;
  } catch {
    return '';
  }
}

async function fetchSheetRows(accessToken, source) {
  const encodedRange = encodeURIComponent(`${source.tab}!${source.range}`);
  const url =
    `https://sheets.googleapis.com/v4/spreadsheets/${source.spreadsheetId}/values/${encodedRange}` +
    '?majorDimension=ROWS';
  const payload = await googleGetJson(url, accessToken);
  return Array.isArray(payload.values) ? payload.values : [];
}

async function buildContactIndex(accessToken) {
  const byEmail = new Map();

  for (const source of SOURCES) {
    const rows = await fetchSheetRows(accessToken, source);

    const rangeStartCol = source.range.split(':')[0];
    const offset = colToIndex(rangeStartCol);
    const firstNameIdx = colToIndex(source.firstNameCol) - offset;
    const lastNameIdx = colToIndex(source.lastNameCol) - offset;
    const emailIdx = colToIndex(source.emailCol) - offset;
    const linkedinIdx = colToIndex(source.linkedinCol) - offset;

    rows.forEach((row, idx) => {
      const email = String(row[emailIdx] || '').trim().toLowerCase();
      if (!email) return;

      const firstName = String(row[firstNameIdx] || '').trim();
      const lastName = String(row[lastNameIdx] || '').trim();
      const fullName = [firstName, lastName].filter(Boolean).join(' ').trim() || email;
      const linkedinRaw = row[linkedinIdx] || '';
      const linkedinUrl = normalizeLinkedinUrl(linkedinRaw);

      const existing = byEmail.get(email) || {
        email,
        name: fullName,
        linkedinUrl: '',
        sources: []
      };

      if (!existing.name || existing.name === existing.email) {
        existing.name = fullName;
      }
      if (!existing.linkedinUrl && linkedinUrl) {
        existing.linkedinUrl = linkedinUrl;
      }
      existing.sources.push({
        sourceName: source.sourceName,
        tab: source.tab,
        rowNumber: idx + 1
      });

      byEmail.set(email, existing);
    });
  }

  return byEmail;
}

function toRecentActivityUrl(linkedinUrl) {
  if (!linkedinUrl) return '';
  const normalized = linkedinUrl.replace(/\/+$/, '');
  return `${normalized}/recent-activity/all/`;
}

function escapeHtml(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildHtmlReport(payload) {
  const rowsHtml = payload.matched
    .map((item) => {
      const linkedIn = item.linkedinUrl
        ? `<a href="${escapeHtml(item.linkedinUrl)}" target="_blank" rel="noreferrer">Profile</a>`
        : 'Missing';
      const recent = item.recentActivityUrl
        ? `<a href="${escapeHtml(item.recentActivityUrl)}" target="_blank" rel="noreferrer">Recent Posts</a>`
        : 'Missing';
      return `
        <tr>
          <td>${escapeHtml(item.name)}</td>
          <td>${escapeHtml(item.email)}</td>
          <td>${linkedIn}</td>
          <td>${recent}</td>
          <td><input type="checkbox" aria-label="commented-${escapeHtml(item.email)}" /></td>
          <td><input type="checkbox" aria-label="skip-${escapeHtml(item.email)}" /></td>
        </tr>
      `;
    })
    .join('\n');

  const missingHtml = payload.missing
    .map((item) => `<li><code>${escapeHtml(item)}</code></li>`)
    .join('\n');

  const openLinks = payload.matched
    .map((item) => item.recentActivityUrl)
    .filter(Boolean);

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>LinkedIn Comment Queue - ${escapeHtml(payload.dateLabel)}</title>
  <style>
    :root {
      --bg: #f7f5ee;
      --card: #ffffff;
      --text: #1f2933;
      --muted: #5c6773;
      --accent: #0b66c2;
      --line: #dde3ea;
    }
    body {
      margin: 0;
      font-family: "Avenir Next", "Segoe UI", sans-serif;
      color: var(--text);
      background: radial-gradient(circle at top right, #fdf8d8 0%, var(--bg) 48%);
    }
    .wrap {
      max-width: 1100px;
      margin: 28px auto;
      padding: 0 20px 40px;
    }
    .card {
      background: var(--card);
      border: 1px solid var(--line);
      border-radius: 14px;
      padding: 16px;
      box-shadow: 0 8px 20px rgba(0, 0, 0, 0.04);
      margin-bottom: 16px;
    }
    h1 {
      margin: 0 0 8px;
      font-size: 28px;
    }
    .meta {
      color: var(--muted);
      margin: 0 0 12px;
    }
    .actions {
      display: flex;
      gap: 10px;
      flex-wrap: wrap;
      margin-top: 12px;
    }
    button {
      cursor: pointer;
      border: none;
      border-radius: 10px;
      background: var(--accent);
      color: #fff;
      padding: 10px 14px;
      font-size: 14px;
      font-weight: 600;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 14px;
    }
    th, td {
      text-align: left;
      padding: 10px 8px;
      border-bottom: 1px solid var(--line);
      vertical-align: middle;
    }
    th {
      font-size: 12px;
      letter-spacing: 0.06em;
      color: var(--muted);
      text-transform: uppercase;
    }
    a {
      color: var(--accent);
      text-decoration: none;
      font-weight: 600;
    }
    a:hover {
      text-decoration: underline;
    }
    code {
      font-family: "SF Mono", "Menlo", monospace;
      font-size: 12px;
    }
    .attribution {
      text-align: center;
      color: var(--muted);
      font-size: 13px;
      margin-top: 12px;
    }
    .attribution a {
      color: var(--accent);
      font-weight: 700;
    }
  </style>
</head>
<body>
  <div class="wrap">
    <section class="card">
      <h1>LinkedIn Comment Queue</h1>
      <p class="meta">
        Built for ${escapeHtml(payload.dateLabel)} from emails sent on ${escapeHtml(payload.fromDateLabel)}<br />
        Sender filter: <code>${escapeHtml(payload.fromEmail)}</code> (${escapeHtml(payload.timeZone)})
      </p>
      <p class="meta">
        Sent emails scanned: <strong>${payload.counts.messagesScanned}</strong> | Recipient emails scanned:
        <strong>${payload.counts.recipientsScanned}</strong> | LinkedIn URLs found:
        <strong>${payload.counts.linkedinFound}</strong> | Excluded by domain
        (<code>@${escapeHtml(payload.counts.excludedDomain)}</code>): <strong>${payload.counts.excludedByDomain}</strong>
      </p>
      <div class="actions">
        <button id="open-all">Open All Recent Posts (${openLinks.length})</button>
      </div>
    </section>

    <section class="card">
      <table>
        <thead>
          <tr>
            <th>Name</th>
            <th>Email</th>
            <th>LinkedIn</th>
            <th>Recent Posts</th>
            <th>Commented</th>
            <th>Skip</th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml || '<tr><td colspan="6">No matches found.</td></tr>'}
        </tbody>
      </table>
    </section>

    <section class="card">
      <h2 style="margin-top:0;">Missing LinkedIn Match (${payload.missing.length})</h2>
      <ul>
        ${missingHtml || '<li>None</li>'}
      </ul>
    </section>
    <p class="attribution">Brought to you by <a href="https://arkweaver.com" target="_blank" rel="noreferrer">Arkweaver</a></p>
  </div>

  <script>
    (function() {
      const links = ${JSON.stringify(openLinks)};
      const button = document.getElementById('open-all');
      button.addEventListener('click', function () {
        links.forEach((href, index) => {
          setTimeout(() => window.open(href, '_blank', 'noopener'), index * 120);
        });
      });
    })();
  </script>
</body>
</html>`;
}

function maybeOpenFile(filePath, enabled) {
  if (!enabled) return;
  const platform = process.platform;
  if (platform === 'darwin') {
    execFileSync('open', [filePath], { stdio: 'ignore' });
    return;
  }
  if (platform === 'win32') {
    execFileSync('cmd', ['/c', 'start', '', filePath], { stdio: 'ignore' });
    return;
  }
  execFileSync('xdg-open', [filePath], { stdio: 'ignore' });
}

function resolvedExcludedDomain() {
  if (EXCLUDED_EMAIL_DOMAIN) return EXCLUDED_EMAIL_DOMAIN;
  const inferred = FROM_EMAIL.split('@')[1] || '';
  return inferred.toLowerCase();
}

function validateRuntimeConfig() {
  if (!FROM_EMAIL) {
    throw new Error('Missing LINKEDIN_QUEUE_FROM_EMAIL (for example "you@yourcompany.com").');
  }
  if (!FROM_EMAIL.includes('@')) {
    throw new Error(`Invalid LINKEDIN_QUEUE_FROM_EMAIL: "${FROM_EMAIL}"`);
  }
  if (!Number.isFinite(MAX_PAGES_TO_SCAN) || MAX_PAGES_TO_SCAN < 1) {
    throw new Error('Invalid LINKEDIN_QUEUE_MAX_PAGES. Use an integer >= 1.');
  }
  if (!Array.isArray(SOURCES) || SOURCES.length === 0) {
    throw new Error(
      'No queue sources configured. Set LINKEDIN_QUEUE_SOURCES_JSON, LINKEDIN_QUEUE_SOURCES_FILE, ' +
        'or the single-source LINKEDIN_QUEUE_SHEET_* variables.'
    );
  }
}

async function main() {
  const args = parseArgs(process.argv);
  if (args.showHelp) {
    printUsage();
    return;
  }
  validateRuntimeConfig();
  const excludedDomain = resolvedExcludedDomain();
  const dateWindow = getDateWindow(TZ);
  const accessToken = await fetchAccessToken();
  const recipientResult = await fetchSentRecipientEmails(accessToken, FROM_EMAIL, excludedDomain, dateWindow);
  const recipients = recipientResult.recipients;
  const contactIndex = await buildContactIndex(accessToken);

  const matched = [];
  const missing = [];

  recipients.forEach((email) => {
    const contact = contactIndex.get(email);
    if (!contact || !contact.linkedinUrl) {
      missing.push(email);
      return;
    }
    matched.push({
      name: contact.name || email,
      email,
      linkedinUrl: contact.linkedinUrl,
      recentActivityUrl: toRecentActivityUrl(contact.linkedinUrl)
    });
  });

  ensureDirectory(OUTPUT_DIR);

  const dateSlug = dateWindow.labelDate;
  const datedPath = path.join(OUTPUT_DIR, `${dateSlug}.html`);
  const latestPath = path.join(OUTPUT_DIR, 'latest.html');

  const html = buildHtmlReport({
    dateLabel: dateWindow.labelDate,
    fromDateLabel: dateWindow.labelYesterday,
    fromEmail: FROM_EMAIL,
    timeZone: TZ,
    counts: {
      messagesScanned: recipientResult.stats.messagesScanned,
      recipientsScanned: recipientResult.stats.recipientsScanned,
      linkedinFound: matched.length,
      excludedByDomain: recipientResult.stats.recipientsExcludedByDomain,
      excludedDomain: excludedDomain
    },
    matched,
    missing
  });

  fs.writeFileSync(datedPath, html, 'utf8');
  fs.writeFileSync(latestPath, html, 'utf8');

  console.log(`Queue written: ${datedPath}`);
  console.log(`Latest queue: ${latestPath}`);
  console.log(`Messages scanned: ${recipientResult.stats.messagesScanned}`);
  console.log(`Recipients scanned (after domain exclusion): ${recipients.length}`);
  console.log(`Recipients excluded by domain (@${excludedDomain}): ${recipientResult.stats.recipientsExcludedByDomain}`);
  console.log(`Matched with LinkedIn URL: ${matched.length}`);
  console.log(`Missing match/URL: ${missing.length}`);

  maybeOpenFile(latestPath, args.openAfterWrite);
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
