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

> Continue the existing FrostTurn Winter Hacks project. Read `HANDOFF.md`, `PRODUCT.md`, and `docs/development.md` first. Check the actual Git state and follow the next unchecked milestone. Keep the Bharatpur pilot, the Hindi and English grower views, and the decision to show the outage and let the grower decide. Ask me for an authorized AWS console or CLI session if deployment is blocked. Keep the AI disclosure to the existing single line and keep genuine commit timestamps. Update this handoff and the export after significant progress. Before publishing the source or submitting the entry, confirm the intended destination and my authorization.

## Product and user decisions

FrostTurn helps a Bharatpur shared-pump operator allocate one evening of irrigation around crop deadlines. When the power goes out, it recalculates feasible turns and flags plots that no longer fit. A grower opens a read-only link for their own plot in Hindi or English. The link shows the missed turn and the recorded outage with estimated restoration. The grower decides what to do next.

- Use operator-supplied deadlines and pump durations. The prototype has one pump, 15-minute slots, at most 14 plots, and synthetic sample data. Treat local operating assumptions as unverified until a local operator confirms them.
- Keep the UI usable on phones and visually consistent with `DESIGN.md`. The participant asked to use Impeccable, UI UX Pro Max, and Frontend Design. `DESIGN.md` records the resulting design decisions so they carry over if those skills are unavailable to the new session.
- Keep the user’s actual product decisions in `PRODUCT.md` and the required AI credit as a single line in the README and submission writeup. Keep real authorship and dated Git history. Scheduled checkpoints are for substantive work and verification.
- Use AWS services that support the product and respect the available credits. The intended Region is `ap-south-1`. Review billing and obtain an authorized temporary AWS session before deploying. Use AWS sign-in directly. Keep passwords, access keys, and codes out of chat and this repository.

## Verified as of Dec 18, 2026

| Area | Evidence |
| --- | --- |
| Core workflow | All 12 sample plots fit at first. On the 17:15–18:30 outage, the Smart plan fits 11 and Booking order fits 9. Station Edge is the missed plot. |
| Browser | Verified desktop and mobile, outage entry, strategy comparison, request search and addition, activity log, keyboard focus, and the bilingual grower link. |
| Tests | Eight scheduler and API tests pass without additional services. The ninth passes against AWS DynamoDB Local 3.3.2, exercising the production adapter, concurrent writes, and grower reads. |
| Infrastructure | Vite build and CDK synthesis passed. The stack defines CloudFront, private S3, HTTP API Gateway, Lambda, DynamoDB, CloudWatch, X-Ray, and an optional AWS Budget. The participant signed into Console Home. S3 and CloudShell redirected to the AWS account setup screen, so provisioning remains blocked. |
| Performance | A local in-memory read test returned 1,200 HTTP 200 responses at concurrency 16. The live AWS stage defaults to 40 requests/sec with tighter limits on session creation and sharing. Record live results separately. |
| Repository | Local Git history starts Dec 18. No Git remote, public repository, final recording, or submission was created by the existing session. Verify the latest state before acting. |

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

- [ ] Recheck the participant's signed-in AWS account after activation. Confirm S3 and CloudShell open without redirecting to account setup, and use the account's authorized Region. Follow `docs/aws.md` to bootstrap, review, and deploy.
- [ ] Open the resulting CloudFront URL and check `/api/health`. Point the browser smoke test at the live site and repeat the 75-minute outage, plan comparison, and Hindi grower view. Check the CloudWatch logs and capture live performance evidence within the configured rate limits.
- [ ] On a phone, review the bilingual grower flow and apply any genuine operator or grower feedback supplied by the participant. Keep the sample results distinct from farm outcomes.
- [ ] Prepare a public repository, a YouTube demo under three minutes showing AWS in use, and the short problem/build/AWS writeup. Ask the participant to authorize publishing and submission, then follow the [Winter Hacks event page](https://www.wemakedevs.org/aws/winter) and [tour rules](https://www.wemakedevs.org/aws/rules). The stated deadline is midnight IST at the end of Dec 20, 2026.

For a quick local check, use Node.js 22 or later and run `npm ci`, `npm test`, `npm run build`, and `npm run infra -- synth --quiet`. For the full browser flow, start `npm run dev -- --port 4173`, then run `node scripts/browser-check.mjs` with Playwright Chromium installed or `CHROME_PATH` set to Chrome. See `docs/development.md` to run DynamoDB Local.

## Refresh the portable archive

After recording new state here and committing it, run `pwsh -File scripts/export-handoff.ps1`. The archive defaults to `FrostTurn-handoff.zip` beside the project folder. It contains this guide and a Git bundle of the committed branch and history. To publish later, set a new Git remote with the participant's authorization.
