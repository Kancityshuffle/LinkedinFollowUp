# LinkedIn Queue Setup

## Runtime Requirements

- Node.js 18+
- Google API access to Gmail and Google Sheets

## Required OAuth Environment Variables

Set either the `LINKEDIN_QUEUE_...` variables (preferred) or fallback `GOOGLE_OAUTH_...` variables.

- `LINKEDIN_QUEUE_GOOGLE_OAUTH_CLIENT_ID`
- `LINKEDIN_QUEUE_GOOGLE_OAUTH_CLIENT_SECRET`
- `LINKEDIN_QUEUE_GOOGLE_OAUTH_REFRESH_TOKEN`

Fallback variable names supported by the script:

- `GOOGLE_OAUTH_CLIENT_ID`
- `GOOGLE_OAUTH_CLIENT_SECRET`
- `GOOGLE_OAUTH_REFRESH_TOKEN`

## Optional Queue Variables

- `LINKEDIN_QUEUE_FROM_EMAIL` (required, e.g. `you@company.com`)
- `LINKEDIN_QUEUE_TIMEZONE` (default: your system timezone, fallback `UTC`)
- `LINKEDIN_QUEUE_EXCLUDED_EMAIL_DOMAIN` (optional, defaults to your sender domain)
- `LINKEDIN_QUEUE_MAX_PAGES` (default: `6`)
- `LINKEDIN_QUEUE_OUTPUT_DIR` (default: `./reports/linkedin-comment-queue`)

## Source Configuration

Use one of these:

1. Multi-source JSON string:
- `LINKEDIN_QUEUE_SOURCES_JSON` (JSON array of source objects)

2. Multi-source JSON file:
- `LINKEDIN_QUEUE_SOURCES_FILE` (path to a JSON file; see `references/sources.example.json`)

3. Single-source env vars:
- `LINKEDIN_QUEUE_SOURCE_NAME` (optional, default `Default Source`)
- `LINKEDIN_QUEUE_SHEET_ID`
- `LINKEDIN_QUEUE_SHEET_TAB`
- `LINKEDIN_QUEUE_SHEET_RANGE` (example: `B:K`)
- `LINKEDIN_QUEUE_FIRST_NAME_COL` (example: `B`)
- `LINKEDIN_QUEUE_LAST_NAME_COL` (example: `C`)
- `LINKEDIN_QUEUE_EMAIL_COL` (example: `F`)
- `LINKEDIN_QUEUE_LINKEDIN_COL` (example: `K`)

## Required OAuth Scopes

The refresh token must include:

- `https://www.googleapis.com/auth/gmail.metadata` (preferred; least-privilege for this workflow)
- `https://www.googleapis.com/auth/gmail.readonly` (fallback only when metadata scope is not available)
- `https://www.googleapis.com/auth/spreadsheets.readonly`

## Example Local Run

```bash
export LINKEDIN_QUEUE_GOOGLE_OAUTH_CLIENT_ID="your-client-id.apps.googleusercontent.com"
export LINKEDIN_QUEUE_GOOGLE_OAUTH_CLIENT_SECRET="your-client-secret"
export LINKEDIN_QUEUE_GOOGLE_OAUTH_REFRESH_TOKEN="1//your-refresh-token"
export LINKEDIN_QUEUE_FROM_EMAIL="you@company.com"
export LINKEDIN_QUEUE_SOURCES_FILE="./skills/linkedin-queue/references/sources.example.json"

node skills/linkedin-queue/scripts/linkedin-comment-queue.js --open
```
