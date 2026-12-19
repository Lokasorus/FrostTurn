# Development log

## December 18, 2026

- Built the exact single-pump scheduler, first-come comparison, outage handling, and optimistic concurrency control. Verified the default 75-minute outage yields 11 on-time turns against 9 in booking order.
- Implemented the operator dashboard, searchable requests, audit history, and read-only Hindi and English grower views. Verified the desktop and mobile workflows in Chromium, including keyboard focus restoration and writing a Hindi crop name.
- Ran the scheduler and API tests for overlapping intervals, fixed completed turns, tie-breaking, an independent exhaustive checker, simultaneous saves, link isolation, invalid data, and updating an existing grower link after a turn is lost.
- Verified the production repository adapter with DynamoDB Local 3.3.2. The integration test checked versioned writes, concurrent updates, and live grower reads through the real DynamoDB SDK. All nine tests passed with the local database running.
- Built the React production bundle and synthesized AWS CDK locally. An AWS CloudFormation deployment and an AWS load test remain to be verified against an authorized account.
- Confirmed access to AWS Console Home on the Free Plan. AWS redirected the S3 console in Mumbai and Stockholm and the Mumbai CloudShell page to **Complete your account setup**. No FrostTurn resources were created. Recheck after account activation before provisioning or troubleshooting the stack itself.
- After customer verification, S3 accepted uploads in Mumbai. CloudShell continued to report AWS verification in progress. Packaged the CDK assembly for console deployment, uploaded the template and five assets to a private staging bucket, and started the `FrostTurn` stack in CloudFormation.
- CloudFront returned HTTP 403 with an account verification requirement. Added API Gateway HTTPS delivery from private S3 while keeping CloudFront as a supported deployment mode. Corrected the stage template’s route-throttle property names after a CloudFormation validation error and resubmitted the stack as `FrostTurnDemo`.
- Deployed `FrostTurnDemo` in Mumbai. Explicit frontend routes resolved the default-route invocation error. Verified HTTP 200 for the site, health API, and S3-backed photograph. The complete desktop and mobile browser scenario passed on the AWS URL, including the Hindi grower view. A paced live check returned 120 HTTP 200 plan reads at 12 requests/sec with p95 of 113.46 ms. AWS Support accepted the CloudFront verification case.
- Pushed the Dec 18 commits to [Lokasorus/FrostTurn](https://github.com/Lokasorus/FrostTurn) with their original timestamps. Future checkpoints can push substantive, verified improvements to the same remote.
- Expanded the product to durable, dated schedules with configurable hours, editable requests, upcoming dates, and Cognito sign-in. Fourteen tests passed with DynamoDB Local. Verified the AWS update using a temporary operator: signed in, created schedules for two dates, recorded an outage, refreshed the same Hindi grower link, reloaded the plan, and signed out. Disabled the temporary test operator afterward.
- The local read benchmark returned 1,200 successful responses at concurrency 16 in 0.379 seconds, with p95 of 9.24 ms on the same machine. It uses the in-memory adapter and is a regression check, not an AWS performance result.

Reproduce the local checks with `npm test`, `node scripts/browser-check.mjs`, and `node scripts/load-check.mjs` while Vite is running on port 4173. Set `FROSTTURN_SCREENSHOTS` to a scratch directory if you need visual captures.

To include the DynamoDB integration test, [run DynamoDB Local](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/DynamoDBLocal.DownloadingAndRunning.html), set `FROSTTURN_DYNAMODB_LOCAL` to its loopback address, and rerun `npm test`. The test creates and removes an isolated table inside that local process.

## Flagship Phase 1

- Added a standalone `/sample` preview with fictional data and zero API requests. Kept real operator onboarding empty unless the operator enters or imports starter plots.
- Replaced the hosted operator entry with Cognito SRP. The browser keeps tokens in memory and renews before expiry. The server checks the signature and Cognito claims independently of API Gateway. An operator signs in again after a full page reload, which preserves the selected date.
- Verified 17 tests with DynamoDB Local, the production build, the auth-bypass rejection, and CDK synthesis. Playwright checked the read-only sample at 360 px and 1440 px, including the bundled Hindi font. The operator browser flow checked CSV onboarding, account settings, durable plans, and the Hindi grower link. Separate mocked Cognito calls exercised signup, email confirmation, and recovery.
- Phase 1 is staged on `feat/flagship-v1`. Cognito delivery, production traffic, and an AWS update for this branch remain pending.

## Flagship Phase 2

- Verified reusable pumps, directory search and import, copy from the previous schedule, and the same-pump fairness lookback. The solver breaks ties by minutes served, deadline slack, then stable ID. The sample outage still yields 11 of 12 turns versus 9 of 12 by booking order.
- New schedules are drafts. A publish stores the snapshot a grower can read. Draft edits and the pure outage simulation leave that snapshot intact. Old operator data remains available under the primary pump.
- Added DynamoDB transactions for compare-and-set, immutable audit records, and 24-hour idempotency receipts for structured operator mutations. Secure link re-reveal is carried into Phase 3.
- Verified 21 tests with DynamoDB Local and passed the build, synthesis, and both Playwright scripts. The operator flow exercised onboarded data, directory selection, two pumps, copying a previous date, publishing, an individual Hindi grower link, and the audit view.

## Flagship Phase 3

- Shipped an outage preview with plan comparisons, localized reasons, and an explicit publish action. The grower ticket keeps the published version until that action succeeds.
- Added scoped link issuance, reveal, rotation and revocation, with auditable encrypted storage. QR, WhatsApp sharing, print, CSV, JSON and calendar downloads work in the browser.
- Added the offline grower ticket and Polly integration. Chromium verified offline reload and cache purge on revocation. The Polly cache hit and language selection have automated tests. Mumbai Polly synthesis and KMS verification remain part of the pending AWS release check.
- Playwright verified the unpersisted preview, publish, mobile Hindi ticket, QR, WhatsApp URL, print, rotation, revocation, calendar reminder and transparent fallback when cloud audio is disabled.

## Flagship Phase 4

- Added API p50/p95/p99 and error metrics, schedule conflict and Polly cache counters, DynamoDB capacity and throttle tracking, Lambda alarms, redacted structured logs, and X-Ray subsegments. Point-in-time recovery and deletion protection are enabled in the flagship template.
- `npm test` passed all 26 tests with DynamoDB Local. `npm run build` and `npm run infra -- synth --quiet` passed. Setting `VITE_FROSTTURN_ENABLE_AUTH_BYPASS=true` failed the production build as expected. Browser verification passed the sample, operator and built grower checks.
- `node --import tsx scripts/load-check.mjs` returned 300 HTTP 200 reads across eight schedules using loopback HTTP and DynamoDB Local. The target was 30 requests per second and the observed average was 28.85. Grower p50/p95/p99 were 37.05/53.42/64.95 ms. Operator p50/p95/p99 were 7.35/50.56/52.20 ms. Eight writes against one version yielded one success and seven conflicts, with the final plan at the expected version and plot count. This did not measure AWS traffic.
- Packaged the console deployment locally. The previously deployed Mumbai API health endpoint still returned HTTP 200. This release awaits approval and real AWS smoke checks.

## Two-way workflow release

- The isolated dual-window browser check followed Hindi intake, a pending receipt, an inbox approval, a ticket confirmation, outage publication, and in-app deferral. The waiting plot took the freed 11:00 IST turn and the deferral updated the phone without a reload.
- `npm test` passed 35 tests across 12 files with DynamoDB Local enabled. `npm run build` and `npm run infra -- synth --quiet` passed. The build with `VITE_FROSTTURN_ENABLE_AUTH_BYPASS=true` failed at the production gate as expected.
- Playwright covered five landing and sample sizes, mocked Cognito sign-up, verification and recovery, operator onboarding and account settings, and compiled Hindi/English ticket signed audio renewal, offline reload and revocation cache purge. The browser capture run checked zero viewport overflow and rendered a single A4 page with 14 plots and QR codes. To reproduce the captures, set `FROSTTURN_SCREENSHOTS` to a scratch directory and run `node scripts/inbox-check.mjs`, `node scripts/browser-check.mjs`, and `node --import tsx scripts/grower-check.mjs`.
- Compared the packaged candidate to the archived Mumbai deployment template. The Cognito pool and client, DynamoDB table, API Gateway and private frontend bucket retained their logical IDs. The next AWS step is the live change-set review. [Release review](release.md)
- The local DynamoDB benchmark gave 300 HTTP 200 responses across eight plans at 27.83 requests per second. Grower p95 was 52.81 ms and operator p95 was 52.15 ms. Eight writes against one version yielded one success and seven conflicts. These were loopback measurements.

## Remaining challenge checkpoints

The participant wants the project ready by **3:00 PM IST on Dec 20**. Follow the [release review](release.md) after deployment approval. Complete the signed-in live smoke and Mumbai Polly check before recording. The official event deadline is later on Dec 20. Request approval before uploading the video and submitting the entry.
