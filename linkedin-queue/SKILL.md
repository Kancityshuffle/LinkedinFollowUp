---
name: linkedin-queue
description: Build a daily LinkedIn comment queue by matching yesterday's sent Gmail recipients against LinkedIn profile URLs from Google Sheets and generate an HTML queue for manual commenting. Use when asked to create, open, rerun, or troubleshoot the LinkedIn comment queue workflow.
---

# LinkedIn Queue

Generate and open the daily HTML queue used for manual LinkedIn commenting.

## Workflow

1. Confirm prerequisites:
- Node.js 18+.
- Google OAuth environment variables are set (see `references/setup.md`).
- Queue source configuration is set via environment variables (`LINKEDIN_QUEUE_SOURCES_JSON`, `LINKEDIN_QUEUE_SOURCES_FILE`, or single-source `LINKEDIN_QUEUE_SHEET_*`).
- Sender email is set via `LINKEDIN_QUEUE_FROM_EMAIL`.

2. Build queue HTML:

```bash
node skills/linkedin-queue/scripts/linkedin-comment-queue.js
```

3. Build and open queue HTML in your default browser:

```bash
node skills/linkedin-queue/scripts/linkedin-comment-queue.js --open
```

4. Check outputs:
- `reports/linkedin-comment-queue/YYYY-MM-DD.html`
- `reports/linkedin-comment-queue/latest.html`

## Troubleshooting

- If you see `fetch failed`, rerun with network access outside a restricted sandbox.
- If Google APIs return permission errors, refresh OAuth scopes listed in `references/setup.md`.
- If matches are unexpectedly low, verify source sheet tab names/columns in `scripts/linkedin-comment-queue.js`.

## Resources

### scripts/
- `linkedin-comment-queue.js`: fetches Gmail recipients from yesterday, matches LinkedIn URLs from configured Google Sheets, and writes queue HTML.

### references/
- `setup.md`: required env vars, OAuth scopes, and configuration notes.
- `sharing.md`: how to publish and distribute this skill publicly.
- `sources.example.json`: template for multi-sheet source configuration.
