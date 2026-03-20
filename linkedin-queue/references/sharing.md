# Public Sharing Guide

## Publish

1. Commit the `skills/linkedin-queue` folder to a public GitHub repository.
2. Tag a release (for example `v1.0.0`) when stable.

Example:

```bash
git add skills/linkedin-queue
git commit -m "Make linkedin-queue skill share-ready"
git tag v1.0.0
git push origin main --tags
```

## Install For Other Codex Users

Users can install from your GitHub repository with the `skill-installer` workflow by pointing it at this skill path:

- Repository: `<owner>/<repo>`
- Skill path: `skills/linkedin-queue`

## Before Public Release

- Confirm there are no organization-specific defaults in code.
- Keep secrets out of git (`.env` should never be committed).
- Verify the skill on a clean machine/account.
- Verify setup docs are accurate (`references/setup.md` and `README.md`).
