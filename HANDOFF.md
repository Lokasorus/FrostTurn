# Continue FrostTurn in a new Codex session

## Start here

On the same computer, open the existing `FrostTurn` project folder in Codex and point the new agent to this file. That folder contains the latest local work. If transferring to another computer, extract `FrostTurn-handoff.zip` and restore the source and commit history with Git.

```sh
git clone FrostTurn.bundle FrostTurn
cd FrostTurn
git status --short --branch
git log -6 --oneline
```

If the original Codex session still has scheduled checkpoints enabled, pause them before a new session edits the same working copy. The portable archive is a snapshot. Compare its latest commit with the existing folder if both are available.

Paste this into the new session:

> Continue the existing FrostTurn Winter Hacks project. Read `HANDOFF.md`, `PRODUCT.md`, and `docs/development.md` first. Check the actual Git state and follow the next unchecked milestone. Keep the Bharatpur pilot, the Hindi and English grower views, and the decision to show the outage and let the grower decide. Ask me for an authorized AWS console or CLI session if deployment is blocked. Keep the AI disclosure to one line and preserve real commit timestamps. Commit and push verified changes to the existing GitHub repository. Update this handoff and the export after significant progress. Confirm my authorization before uploading the demo or submitting the entry.

## Product and user decisions

The current development branch is `feat/flagship-v1`. The flagship brief requires explicit participant approval before any AWS deployment, live template update, video upload, or challenge submission. The existing public API Gateway site is the previous release. Scheduled check-ins can verify and prepare changes while that approval is pending.

Flagship Phase 1 adds the read-only `/sample`, a Cognito SRP browser client, server JWT verification, onboarding, and profile settings. Browser onboarding is verified with the Vite test operator. Browser email verification and password recovery are verified against mocked Cognito transport. Production Cognito delivery and SRP sign-in need the approved deployment.

Flagship Phase 2 adds pump switching and archive/restore, a paginated plot directory, dry-run CSV import, per-pump date history, explicit publishing, versioned draft edits, and an immutable activity feed. Prior single-pump schedules are the primary pump's history. There are 21 passing tests with DynamoDB Local, including a concurrent transactional write. Playwright verified using a second pump and copying its earlier day.

Flagship Phase 3 adds the outage preview and atomic publish, stable grower links with rotation and revocation, printable QR codes, calendar and data exports, a shipped Hindi font, an offline ticket, and the Amazon Polly audio path. New capabilities expire at midnight IST two calendar days after their schedule date. Legacy capabilities remain valid under their original expiry unless replaced or revoked. Start from `docs/development.md` for the tests and `docs/aws.md` for the release steps.

Flagship Phase 4 adds AWS backups, dashboard and alarms, safe request logs, X-Ray tracing, and the mixed local benchmark. All 26 tests, three browser flows, production build, gate check and CDK synthesis passed. See `docs/release.md` for feature status, exact commands, environment, IAM changes and rollback. Wait for explicit approval before touching the live stack. The recording outline and submission draft are in `docs/demo.md` and `docs/submission.md`.

FrostTurn gives each signed-in operator a persistent workspace for creating and reopening daily shared-pump schedules. Operators set pump hours, edit requests, and report outages. A grower opens a read-only link for their own plot and date in Hindi or English. The link shows the missed turn and the recorded outage with estimated restoration. The grower decides what to do next.

The home page names the operator sign-in and links growers to the read-only guide and example at `/sample?view=grower`. Real growers open the individual link or QR code sent by their pump operator. They do not need an operator account or shed profile.

- Use operator-supplied deadlines and pump durations. Each schedule covers one pump and date, with 15-minute slots and at most 14 requests. The public sample workspace uses fictional data. Treat local operating assumptions as unverified until a local operator confirms them.
- Keep the UI usable on phones and visually consistent with `DESIGN.md`. The participant asked to use Impeccable, UI UX Pro Max, and Frontend Design. `DESIGN.md` records the resulting design decisions so they carry over if those skills are unavailable to the new session.
- Keep the user’s actual product decisions in `PRODUCT.md` and the required AI credit as a single line in the README and submission writeup. Keep real authorship and dated Git history. Scheduled checkpoints are for substantive work and verification.
- Use AWS services that support the product and respect the available credits. The intended Region is `ap-south-1`. Review billing and obtain an authorized temporary AWS session before deploying. Use AWS sign-in directly. Keep passwords, access keys, and codes out of chat and this repository.

## Verified as of Dec 18, 2026

| Area | Evidence |
| --- | --- |
| Core workflow | Verified live Cognito sign-in, separate plans on two dates, custom pump hours, a plot update after an outage, a Hindi grower link, and persistence across reload. In the sample workspace, 11 of 12 plots fit after the 17:15–18:30 outage, compared with 9 in booking order. |
| Browser | Verified desktop and mobile, outage entry, strategy comparison, request search and addition, activity log, keyboard focus, and the bilingual grower link. |
| Tests | 14 tests passed with DynamoDB Local, covering schedule calculations, operator isolation, dates, the DynamoDB index, conditional writes, and scoped grower links. Both browser workflows passed locally, and the signed-in product workflow passed in AWS. |
| Infrastructure | `FrostTurnDemo` runs in Mumbai through API Gateway, Lambda, private S3, DynamoDB, and Cognito, with CloudWatch and X-Ray configured. CloudFront verification is pending with AWS Support. |
| Performance | The live read check returned 120 HTTP 200 responses at 12 requests/sec with p95 of 113.46 ms. It measured one plan. The stage defaults to 40 requests/sec with tighter limits on session creation and sharing. |
| Repository | The genuine Dec 18 history is on the public [Lokasorus/FrostTurn](https://github.com/Lokasorus/FrostTurn) repository. The final recording and submission are pending. Verify both the local and remote tips before acting. |

## Where to work

| File | Purpose |
| --- | --- |
| `src/domain/schedule.ts` | Exact subset scheduling and booking-order baseline. |
| `src/domain/plan.ts`, `src/domain/validation.ts` | Sample plans, available operations, and input rules. |
| `server/api.ts`, `server/dynamo.ts`, `server/lambda.ts` | Private capabilities, conditional persistence, and API Gateway adapter. Vite uses the same API against a local memory store. |
| `src/App.tsx`, `src/Timeline.tsx`, `src/Grower.tsx` | Operator workspace, scheduling visualization, and grower ticket. |
| `infra/stack.ts`, `docs/aws.md` | AWS resources, temporary credentials, deploy steps, and verification. |
| `scripts/browser-check.mjs`, `scripts/load-check.mjs` | Desktop and mobile regression flow, and paced read testing. |
| `docs/development.md`, `docs/demo.md` | Evidence log and the proposed walkthrough. |

## Next milestones

The participant's completion target is **Dec 20, 2026 at 3:00 PM IST**, ahead of the official submission deadline. Try to deploy and verify on Dec 19 so Dec 20 can focus on the recording, writeup, and final checks.

- [x] Deploy `FrostTurnDemo` in Mumbai and verify the HTTPS URL, `/api/health`, desktop and mobile workflow, and live read check.
- [x] Deploy Cognito operator accounts, dated persistence, editable requests, custom hours, and the upcoming-schedule index. Verify sign-in and sign-out against the live stack.
- [ ] Check AWS Support for CloudFront verification. Preserve the live gateway URL until a CloudFront update has been tested. Use `docs/aws.md` for the console deployment path.
- [ ] On a phone, review the bilingual grower flow and apply any genuine operator or grower feedback supplied by the participant. Keep the sample results distinct from farm outcomes.
- [x] Push the actual project history to the participant’s public GitHub repository.
- [ ] Prepare a YouTube demo under three minutes showing AWS in use and the short problem/build/AWS writeup. Confirm authorization to upload and submit, then follow the [Winter Hacks event page](https://www.wemakedevs.org/aws/winter) and [tour rules](https://www.wemakedevs.org/aws/rules). The stated deadline is midnight IST at the end of Dec 20, 2026.

For a quick local check, use Node.js 22 or later and run `npm ci`, `npm test`, `npm run build`, and `npm run infra -- synth --quiet`. For the full browser flow, start `npm run dev -- --port 4173`, then run `node scripts/browser-check.mjs` with Playwright Chromium installed or `CHROME_PATH` set to Chrome. See `docs/development.md` to run DynamoDB Local.

## Refresh the portable archive

After recording new state here and committing it, run `pwsh -File scripts/export-handoff.ps1`. The archive defaults to `FrostTurn-handoff.zip` beside the project folder. It contains this guide and a Git bundle of the committed branch and history. If you cloned from the bundle and plan to push, set `origin` to `https://github.com/Lokasorus/FrostTurn.git` and fetch before updating the branch.
