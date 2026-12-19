# AWS architecture and operations

The live stack is `FrostTurnDemo` in Mumbai (`ap-south-1`). Its HTTPS origin is an API Gateway HTTP API. Use an in-place CloudFormation `UPDATE` change set after deployment approval. Keep the prior template and its original S3 asset versions so the stack can roll back. [Exact release commands and review gates](release.md)

## Services

| Service | Responsibility |
| --- | --- |
| API Gateway and Lambda | Serve the React application from private S3, validate HTTP requests, authorize operator routes, compute schedules, and return lightweight revision checks. |
| Cognito | Verify operators' email and manage credentials. API Gateway verifies access tokens and Lambda independently checks the signature and required claims. |
| DynamoDB | Store pumps, directory, dated plans, published snapshots, inbox, revision counters, audit, dedupe records, and hashed capability lookups. |
| KMS | Protect recoverable capability material using envelope encryption and a FrostTurn encryption context. |
| Polly and private S3 | Generate neural Kajal playback in Hindi and Indian English. Cache objects under `audio/` with a 30-day lifecycle and provide short-lived presigned playback. |
| CloudWatch Logs and X-Ray | Redacted route metrics and logs, alarms, sampled traces, and a dashboard for latency, failures, conflicts, and DynamoDB capacity. |
| CloudFormation and CDK | Reproduce infrastructure and review the existing stack update. |
| Budgets | Optional budget alert routing through the existing `BudgetEmail` parameter. |
| CloudFront | Optional edge delivery. Disabled by default and omitted from the current release template. |

## Data and migrations

- Existing verified Cognito subjects and primary-pump plan keys are preserved. Additional pump keys include the pump ID. A plan stores the exact solver result and published snapshot. Draft updates and outage previews leave public ticket content unchanged until publication.
- The existing `operator`/`scheduledDate` index also supports directory, inbox history, and audit access. Public capability lookups are SHA-256-derived table keys. Pending IDs and counts for 25 submissions per pump/date are read consistently from the pump state record. This release needs no new index or table backfill.
- Intake and ticket writes are guarded by the current capability and item version. Approval, minting, receipt status, schedule changes, and audit use one transaction. Deferral updates today and tomorrow in the same transaction. Operator write conflicts return 409. DynamoDB TTL removes temporary records, while reads enforce expiry immediately.
- Ticket access ends at midnight IST two calendar days after the scheduled date. Older tickets can expire sooner under their original TTL. Requests and receipt lookup records expire at midnight IST three calendar days after the requested date. Bookmarked receipt URLs are saved on the submitting device. Revocation purges an offline ticket on the next successful online check.
- App URLs carry capabilities in paths. The browser uses Authorization headers when calling the API. Route-template aliases also support path-based API calls. Logs use route templates, and the app sets `Referrer-Policy: no-referrer`. Operator API data is excluded from service worker caching. The ticket cache stores only the scoped grower view under a hashed key.

## Routes and request limits

The stage defaults to 40 requests per second with an 80-request burst. Throttles below are rate/burst values, shared across callers of a route.

| Route | Rate / burst |
| --- | --- |
| `POST /api/intake` and `/api/intake/{code}` | 4 / 12 per route |
| `POST /api/grower/action` and `/api/grower/{token}/action` | 4 / 12 per route |
| `GET /api/grower/poll` and `/api/grower/{token}/poll` | 25 / 55 per route |
| `GET /api/request-status` and `/api/request-status/{token}/poll` | 25 / 55 per route |
| `GET /api/operator/sync` | 20 / 40 |
| `POST /api/operator/share` | 4 / 8 |
| `ANY /api/grower/audio` and `/api/grower/{token}/audio` | 3 / 6 and 2 / 4 respectively |

Operator intake controls and inbox actions are JWT-protected. A successful unchanged poll returns `{ changed: false, revision }`. Visible online views poll every three seconds and back off on failures. Authenticated reads and writes remain tenant-scoped. Independent plans can scale across DynamoDB partitions. A single pump's decisions serialize through conditional writes. Measure the deployed release and review CloudWatch before increasing the stage limits or sizing a larger pilot. [DynamoDB transaction permissions](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/transaction-apis-iam.html)

## Production checks

Use an authorized AWS CLI profile or CloudShell session for the account owning `FrostTurnDemo`. The AWS Builder ID is the challenge identity. Use the provisioned AWS account session for the stack. Verify status, billing, IAM, logging, the previous operator schedule, the real Cognito email flow, and Kajal playback. CloudFront provisioning is optional for this release. [Migration checklist](release.md)
