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

## Remaining challenge checkpoints

The participant wants the project ready by **3:00 PM IST on Dec 20**. On Dec 19, aim to deploy to the authorized AWS account, verify the operator and grower workflows against the live URL, and resolve any defects on a real phone. On Dec 20, finish the AWS demo recording, writeup, and repository checks. The official event deadline is later on Dec 20. Use actual Git timestamps and commit substantive changes.
