# AWS deployment and operations

## Deploy

The flagship branch needs explicit deployment approval. The existing `FrostTurnDemo` stack serves the live Mumbai site. Update that stack in place using the console path below. A separate CloudFormation stack creates a different endpoint, user pool, and table.

Use temporary credentials for an AWS Management Console account with permissions to bootstrap CDK and deploy a stack. AWS Builder ID is for Builder Center and is a separate identity. This deployment is configured for Mumbai (`ap-south-1`) by default.

1. Install Node.js 22 or later and AWS CLI v2. Use an existing named AWS profile or sign in with the console via `aws login --profile frostturn`. An existing IAM Identity Center profile can use `aws sso login --profile frostturn` instead. In AWS CloudShell, the console session already supplies temporary credentials.
2. Confirm the intended account with `aws sts get-caller-identity --profile frostturn`. Set `aws configure set region ap-south-1 --profile frostturn`. Omit `--profile frostturn` throughout when using the CloudShell session.
3. From the project directory, install the locked dependencies and build the frontend.

   ```bash
   npm ci
   npm run build
   ```

4. Bootstrap the account and Region once, review the changes, then deploy.

   ```bash
   npm run infra -- bootstrap aws://ACCOUNT_ID/ap-south-1 --profile frostturn
   npm run infra -- diff --profile frostturn
   npm run infra -- deploy --profile frostturn
   ```

   To opt into an account-wide AWS Budgets email alert, add `--parameters BudgetEmail=YOUR_EMAIL` to the deploy command. Review the AWS plan and remaining credits in Billing first. AWS Budgets sends alerts. The API has its own request throttles.
5. Open `WebsiteUrl` from the CloudFormation outputs. `HealthUrl` should return `{"status":"ok"}`. Follow the full demo workflow and check the Lambda and DynamoDB metrics in CloudWatch. For browser smoke checks, set `FROSTTURN_URL` to the HTTPS origin reported by `WebsiteUrl`. Use `CHROME_PATH` for a locally installed Chrome, or run `npx playwright install chromium` first.

   ```bash
   node scripts/browser-check.mjs
   ```

### Deploy through the AWS Console

If S3 and CloudFormation are enabled while CloudShell is still starting, use a private S3 staging bucket in the stack’s Region and upload the packaged CDK assets through the S3 console. Keep S3 Block Public Access and S3-managed encryption enabled. This route uses CloudFormation directly and skips creating the standard CDK bootstrap stack.

Run `npm ci` and `npm run build`. Set `AWS_REGION` and `AWS_DEFAULT_REGION` to the destination Region before synthesis. Replace `ASSET_BUCKET` in both commands with the staging bucket name. Use a fresh upload directory on subsequent builds.

```bash
npm run infra -- synth --quiet -c consoleAssetBucket=ASSET_BUCKET
python scripts/prepare-console-assets.py cdk.out cdk.out/console-upload ASSET_BUCKET ap-south-1
```

Upload all files from `cdk.out/console-upload` at the staging bucket’s root. In CloudFormation, create the stack in that Region using the S3 URL for `FrostTurn.template.json`. Keep `BudgetEmail` blank unless an email alert has been requested. Review the application IAM roles, acknowledge creation, and wait for `CREATE_COMPLETE` before checking the outputs. Keep the staging assets while the stack is active so CloudFormation can use them for updates or rollback.

### Serve the site through API Gateway

API Gateway is the default delivery mode. Explicit routes serve the site and assets from private S3 via Lambda. Hashed JavaScript and CSS use immutable cache headers. After AWS confirms CloudFront provisioning, an approved stack update may add `-c enableCloudFront=true`. API Gateway remains the primary URL in either mode.

### Cognito migration and rollback

Keep the existing Cognito user pool, public app client, hosted login prefix and DynamoDB table in place. Review the change set and stop if it replaces the pool, client, API, or table. The app client adds `ALLOW_USER_SRP_AUTH` and `ALLOW_REFRESH_TOKEN_AUTH` with five-minute access tokens. Existing email addresses and verified subjects continue to own their original schedules. Operators sign in again after the update. New users receive a Cognito verification code and then complete FrostTurn onboarding.

CDK sets `OPERATOR_POOL_ID`, `OPERATOR_CLIENT_ID`, `OPERATOR_LOGIN`, `TABLE_NAME`, and `FRONTEND_BUCKET` for Lambda. AWS supplies `AWS_REGION`. The app client has no client secret. The browser sends Cognito credentials and codes directly to Cognito over HTTPS. It keeps tokens in memory and refreshes before expiry, with a single retry when a private API returns 401. Full page reloads require signing in again. Cognito global sign-out revokes refresh tokens. Self-contained access JWTs may continue to verify until their five-minute expiry. See [Amazon Cognito GlobalSignOut behavior](https://docs.aws.amazon.com/cognito-user-identity-pools/latest/APIReference/API_GlobalSignOut.html).

Verify email sign-up, resend, password reset, temporary password sign-in, global sign-out, and an existing operator schedule after updating. Roll back with CloudFormation if login or persistence checks fail. Keep the previous asset ZIPs for rollback. Phase 1 adds no Lambda IAM actions. Both API Gateway and Lambda verify access-token claims. The Lambda verifier fetches public JWKS from Cognito.

### Link encryption and audio

The stack sets `CAPABILITY_KEY_ARN` to its retained KMS key. The Lambda role can generate and decrypt data keys with the FrostTurn encryption context. Link tokens use AES-256-GCM envelope encryption for authorized re-reveal. The public read uses a SHA-256 lookup plus the current link version. Rotate or revoke changes that version immediately for online readers.

New grower links expire at midnight IST two calendar days after their schedule date. The service worker may display an older labeled copy while offline, up to the recorded expiry. The next online read purges a revoked link from the browser cache.

Audio is enabled by default and can be disabled with `-c enableAudio=false`. CDK supplies `AUDIO_ENABLED`, `AUDIO_BUCKET` and `AUDIO_ORIGIN`. The Lambda role can list and read or write the `audio/` prefix and request neural synthesis in Mumbai. It generates Hindi and Indian English playback with Kajal, caches the MP3 in private S3, and returns a presigned URL valid for up to five minutes. The S3 lifecycle expires audio objects after 30 days. See [Polly neural voices and Regions](https://docs.aws.amazon.com/polly/latest/dg/neural-voices.html).

The app opens WhatsApp with a prepared message. Direct SMS is disabled pending India DLT registration and the sender, provider and template configuration.

## Services

| Service | What it does |
| --- | --- |
| Amazon CloudFront | In edge delivery mode, serves the app over HTTPS and forwards `/api/*` without caching responses. |
| Amazon S3 | Stores the static build in a private bucket. The delivery mode grants access to CloudFront or the application’s Lambda function. |
| Amazon API Gateway | Routes public and operator API requests, applies route-level throttles, and provides the primary HTTPS origin. |
| AWS Lambda | Validates, schedules, and serves requests. Stateless between invocations. |
| Amazon Cognito | Provides managed operator sign-in and verified email registration. API Gateway validates access tokens on operator routes. |
| Amazon DynamoDB | Stores versioned plans, looks up upcoming dates through an index, and expires grower links and sample sessions automatically. |
| Amazon CloudWatch and Logs | Record request status and function failures. Logs expire after one week. |
| AWS X-Ray | Collects sampled Lambda traces. |
| AWS CloudFormation | Recreates the stack from the AWS CDK source. |
| AWS Budgets | Optionally emails actual and forecast account-spend alerts against a $15 monthly budget. |

See [AWS account and Free Tier plan details](https://docs.aws.amazon.com/awsaccountbilling/latest/aboutv2/free-tier-plans.html), [AWS CLI sign-in](https://docs.aws.amazon.com/cli/latest/userguide/cli-configure-sign-in.html), and [DynamoDB conditional writes](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/BestPractices_OptimisticLocking.html).

## Data model and performance

The flagship branch keys each schedule by operator, pump and date. The primary pump keeps the live release's daily-plan keys. The existing index also lists the operator's pumps, plot directory and audit history. DynamoDB transactions commit each conditional write and its audit item with any applicable 24-hour idempotency receipt. The Lambda role adds `dynamodb:BatchGetItem` on the existing table for indexed list pages. See [AWS IAM permissions for DynamoDB transactions](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/transaction-apis-iam.html).

Each plan stores its plot requests, outages, completed slots, latest algorithm results, and up to 20 recent activity entries. Reading a schedule uses the stored results. Each change validates input, recalculates the schedule, and conditionally publishes exactly one new version. A stale writer receives HTTP 409 and the browser reloads the current schedule. There are no application-level locks or table scans.

Authenticated plans use the verified Cognito subject and schedule date. Their records have no expiry. An index keyed by the operator's hashed subject lists upcoming dates without scanning the table. The `/sample` route uses static data in the browser. Grower links use a random token hashed in storage. A link reads one plot and its pump outage information. Share URLs put the token in the browser fragment and send it to the API in the Authorization header. A grower link expires seven days after the later of its creation or the schedule date.

The scheduler uses a subset table. For each subset of pending requests, it remembers the earliest time that the pump can finish those requests. A later finish for the same set cannot make more future turns feasible. It chooses the largest feasible set, then prioritizes minutes served, lower deadline slack, and stable plot ID. Slots use 15-minute granularity. One plan holds at most 14 requests and 10 recorded outages. Completed turns and the union of outage windows block scheduling capacity. The booking-order baseline processes requests in entry order with the same windows and deadlines.

The AWS API uses a stage default of 40 requests per second with a burst of 80. Session creation and link creation have lower route limits. Independent plans can scale across DynamoDB partitions and Lambda invocations. A single plan serializes writes through its version. Before raising quotas, test independent plans and mixed reads and writes in the deployed region. For a first deployed read check, point `FROSTTURN_URL` at the site and set `FROSTTURN_RPS=20` with `FROSTTURN_REQUESTS=400` before running `node scripts/load-check.mjs`. The script reports response counts and latency for one plan.

## End of demo

Use the CloudFormation stack and Billing consoles to check resource and credit usage. The frontend and compute resources belong to the FrostTurn stack. The DynamoDB table is retained by default when the stack is deleted and will continue to expire demo records. Delete that retained table manually only after confirming you no longer need its data. The shared CDK bootstrap stack may be used by other deployments.
