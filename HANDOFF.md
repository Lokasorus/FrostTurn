# Continue FrostTurn

Open the existing project folder in Codex. Start with this file, `PRODUCT.md`, and `docs/release.md`. The working branch is `feat/flagship-v1`. To use the portable archive on another computer, extract `FrostTurn-handoff.zip` and run the following from the extracted directory.

```sh
git clone FrostTurn.bundle FrostTurn
cd FrostTurn
git status --short --branch
git log -6 --oneline
npm ci
```

If you plan to push from the bundle clone, repoint `origin` to the project repository and fetch first. Compare the branch commit against the original working folder if both are accessible. [GitHub repository](https://github.com/Lokasorus/FrostTurn)

## Product decisions

- Design for a Bharatpur pilot. A grower uses a pump intake QR, private receipt, and private ticket in Hindi or English. Only the operator needs a shed and Cognito account.
- The operator records the outage and restoration estimate. Growers choose whether to keep the turn, request tomorrow, request a swap, or ask for help. Operator-approved deferral re-packs today and creates or updates tomorrow's draft.
- Operators manage pumps, dates, draft publishing, and a reusable plot directory. One schedule contains at most 14 requests. The independent `/sample` uses fictional plots and has zero API writes.
- Keep the AI disclosure to one line. Commit verified work with actual timestamps. Obtain explicit approval before any live stack update, `main` changes, video upload, or challenge submission.

## Verification

| Area | Result |
| --- | --- |
| Test suite | 35 tests across 12 files with DynamoDB Local enabled, including atomic approve and mint, queue cap, expiry, isolation, withdrawal, deferral rollback, and swap constraints. |
| Browser | Five layout sizes and a mocked Cognito transport. Verified isolated operator, compiled offline ticket, and dual-window Hindi intake, live approval, outage, and deferral. A waiting plot took the freed 11:00 IST turn. |
| Print | One A4 page with 14 Hindi plots, 14 QR codes, an active outage, and notes and signature lines. |
| Build and AWS | Production build and CDK synthesis passed. The production build rejects an enabled bypass flag. The local console asset package and resource comparison are ready for the actual Mumbai change set. |
| Live | The public AWS URL serves the previous release. Real email verification, Kajal playback, KMS behavior, and post-release AWS metrics need the approved update. |

## Where to work

| Files | Purpose |
| --- | --- |
| `src/domain/schedule.ts`, `src/domain/plan.ts` | Exact solver, booking-order baseline, and plan commands. |
| `server/workflow.ts`, `server/links.ts` | Intake, receipts, inbox decisions, capability scope and expiry. |
| `server/operator.ts`, `server/dynamo.ts`, `server/lambda.ts` | Tenant scope, conditional transactions, data access, and Lambda wiring. |
| `src/App.tsx`, `src/Inbox.tsx`, `src/FieldTools.tsx` | Operator navigation, inbox and intake link, directory and activity. |
| `src/GrowerRequests.tsx`, `src/Grower.tsx`, `src/GrowerAudio.tsx` | Public intake, private receipt and ticket, audio and PWA states. |
| `src/hooks/useLiveSync.ts`, `public/sw.js` | Visibility-gated revision polling and isolated grower offline cache. |
| `infra/stack.ts`, `docs/aws.md`, `docs/release.md` | AWS resources, operations, exact update command and smoke checklist. |
| `scripts/inbox-check.mjs`, `scripts/grower-check.mjs`, `scripts/browser-check.mjs` | Dual-window workflow, offline bundle, responsive layout and auth checks. |

## Go live

1. With explicit AWS approval, use the existing console session or temporary `frostturn` CLI profile for Mumbai. Follow the exact packaging, S3 upload, and `UPDATE` change-set commands in `docs/release.md`. Keep the previous template and assets. Stop before executing a change set with a destructive resource change.
2. Execute the reviewed change set and complete the five-minute device checklist in `docs/release.md`. Verify the existing operator can still open a saved schedule. Exercise real Cognito, KMS-backed ticket reveal, live Hindi deferral, Kajal, and offline reload on the updated URL.
3. Record the under-three-minute walkthrough from `docs/demo.md`, prepare the submission text from `docs/submission.md`, and get approval before uploading or submitting. The participant's target is **Dec 20, 2026 at 3:00 PM IST**.

Refresh the portable archive after a clean commit with `pwsh -File scripts/export-handoff.ps1`. The output is `FrostTurn-handoff.zip` beside the repository. The bundle carries committed source and history.
