# Development log

## December 18, 2026

- Built the exact single-pump scheduler, first-come comparison, outage handling, and optimistic concurrency control. Verified the default 75-minute outage yields 11 on-time turns against 9 in booking order.
- Implemented the operator dashboard, searchable requests, audit history, and read-only Hindi and English grower views. Verified the desktop and mobile workflows in Chromium, including keyboard focus restoration and writing a Hindi crop name.
- Ran the scheduler and API tests for overlapping intervals, fixed completed turns, tie-breaking, an independent exhaustive checker, simultaneous saves, link isolation, invalid data, and updating an existing grower link after a turn is lost.
- Verified the production repository adapter with DynamoDB Local 3.3.2. The integration test checked versioned writes, concurrent updates, and live grower reads through the real DynamoDB SDK. All nine tests passed with the local database running.
- Built the React production bundle and synthesized AWS CDK locally. An AWS CloudFormation deployment and an AWS load test remain to be verified against an authorized account.
- The local read benchmark returned 1,200 successful responses at concurrency 16 in 0.379 seconds, with p95 of 9.24 ms on the same machine. It uses the in-memory adapter and is a regression check, not an AWS performance result.

Reproduce the local checks with `npm test`, `node scripts/browser-check.mjs`, and `node scripts/load-check.mjs` while Vite is running on port 4173. Set `FROSTTURN_SCREENSHOTS` to a scratch directory if you need visual captures.

To include the DynamoDB integration test, [run DynamoDB Local](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/DynamoDBLocal.DownloadingAndRunning.html), set `FROSTTURN_DYNAMODB_LOCAL` to its loopback address, and rerun `npm test`. The test creates and removes an isolated table inside that local process.

## Remaining challenge checkpoints

On Dec 19, verify the operator and grower workflows and resolve any defects on a real phone. On Dec 20, verify the AWS stack, record the demo using the live AWS services, and prepare the public repository and submission. Use the actual commit dates in Git and make a commit only when something changed.
