# linkedin-queue

Generate a daily LinkedIn comment queue from yesterday's sent Gmail recipients by matching them against LinkedIn URLs in Google Sheets.

## Install

Install this skill from your repository using your Codex skill installer flow with:

- Skill path: `skills/linkedin-queue`

## Configure

Read setup details in:

- `references/setup.md`

At minimum, set:

- `LINKEDIN_QUEUE_GOOGLE_OAUTH_CLIENT_ID`
- `LINKEDIN_QUEUE_GOOGLE_OAUTH_CLIENT_SECRET`
- `LINKEDIN_QUEUE_GOOGLE_OAUTH_REFRESH_TOKEN`
- `LINKEDIN_QUEUE_FROM_EMAIL`
- One source config method (`LINKEDIN_QUEUE_SOURCES_FILE` is easiest)

## Run

```bash
node skills/linkedin-queue/scripts/linkedin-comment-queue.js --open
```

Output files:

- `reports/linkedin-comment-queue/YYYY-MM-DD.html`
- `reports/linkedin-comment-queue/latest.html`
