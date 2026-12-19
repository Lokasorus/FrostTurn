# Continue FrostTurn

Open the existing project folder in Codex. Start with this file, `PRODUCT.md`, and `docs/release.md`. The live release is on `main`. To use the portable archive on another computer, extract `FrostTurn-handoff.zip` and run the following from the extracted directory.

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
| Build and AWS | Production build and CDK synthesis passed. The production build rejects an enabled bypass flag. CloudFormation completed the `FrostTurnDemo` update in Mumbai on December 19, 2026. The change set reported no replacement of the DynamoDB table, Cognito user pool, or Cognito app client. |
| Live | Health and the Hindi grower UI responded. The participant confirmed receipt of a real Cognito email code and exercised Hindi intake, approval, outage, deferral, and ticket audio. An airplane-mode reload showed the deferred date and the offline badge. |

[Open the live Mumbai site](https://n0zvqtkqk6.execute-api.ap-south-1.amazonaws.com/)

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

## Continue after release

1. Use `docs/demo.md` to record the under-three-minute walkthrough and `docs/submission.md` for the writeup. Get approval before uploading or submitting. The participant's target is **Dec 20, 2026 at 3:00 PM IST**.
2. For a future approved deployment, update the existing `FrostTurnDemo` stack with the change-set procedure in `docs/release.md`. Keep the previous template and assets, and repeat the five-minute device check after the update.

Refresh the portable archive after a clean commit with `pwsh -File scripts/export-handoff.ps1`. The output is `FrostTurn-handoff.zip` beside the repository. The bundle carries committed source and history.
