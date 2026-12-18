# AWS deployment and operations

## Deploy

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

When AWS account verification blocks new CloudFront distributions, add `-c delivery=gateway` to synthesis or deployment. Explicit API Gateway routes for the site and assets read files from private S3 via Lambda. The application keeps one HTTPS origin, and hashed JavaScript and CSS get immutable cache headers. The API routes and DynamoDB storage work the same way in both deployment modes. After AWS clears CloudFront provisioning, a stack update can turn on the default `delivery=cloudfront` mode.

## Services

| Service | What it does |
| --- | --- |
| Amazon CloudFront | In edge delivery mode, serves the app over HTTPS and forwards `/api/*` without caching responses. |
| Amazon S3 | Stores the static build in a private bucket. The delivery mode grants access to CloudFront or the application’s Lambda function. |
| Amazon API Gateway | Defines the five API paths and applies route-level throttles. In gateway delivery mode, also provides the HTTPS origin for the website. |
| AWS Lambda | Validates, schedules, and serves requests. Stateless between invocations. |
| Amazon Cognito | Provides managed operator sign-in and verified email registration. API Gateway validates access tokens on operator routes. |
| Amazon DynamoDB | Stores versioned plans, looks up upcoming dates through an index, and expires grower links and sample sessions automatically. |
| Amazon CloudWatch and Logs | Record request status and function failures. Logs expire after one week. |
| AWS X-Ray | Collects sampled Lambda traces. |
| AWS CloudFormation | Recreates the stack from the AWS CDK source. |
| AWS Budgets | Optionally emails actual and forecast account-spend alerts against a $15 monthly budget. |

See [AWS account and Free Tier plan details](https://docs.aws.amazon.com/awsaccountbilling/latest/aboutv2/free-tier-plans.html), [AWS CLI sign-in](https://docs.aws.amazon.com/cli/latest/userguide/cli-configure-sign-in.html), and [DynamoDB conditional writes](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/BestPractices_OptimisticLocking.html).

## Data model and performance

Each plan stores its plot requests, outages, completed slots, latest algorithm results, and up to 20 recent activity entries. Reading a schedule uses the stored results. Each change validates input, recalculates the schedule, and conditionally publishes exactly one new version. A stale writer receives HTTP 409 and the browser reloads the current schedule. There are no application-level locks or table scans.

Authenticated plans use the verified Cognito subject and schedule date. Their records have no demo expiry. An index keyed by the operator's hashed subject lists upcoming dates without scanning the table. Separate sample sessions expire after seven days. Grower links use a random token hashed in storage. A link reads one plot and its pump outage information, with no operator access. Share URLs put the token in the browser fragment and send it to the API in the Authorization header. A production-workspace grower link expires seven days after the later of its creation or the schedule date.

The scheduler uses a subset table. For each subset of pending requests, it remembers the earliest time that the pump can finish those requests. A later finish for the same set cannot make more future turns feasible. It chooses the largest feasible set, breaking ties in favor of older requests. Slots use 15-minute granularity. One plan holds at most 14 requests and 10 recorded outages. Completed turns and outage windows block scheduling capacity. The booking-order baseline processes requests in entry order with the same windows and deadlines.

The AWS API uses a stage default of 40 requests per second with a burst of 80. Session creation and link creation have lower route limits. Independent plans can scale across DynamoDB partitions and Lambda invocations. A single plan serializes writes through its version. Before raising quotas, test independent plans and mixed reads and writes in the deployed region. For a first deployed read check, point `FROSTTURN_URL` at the site and set `FROSTTURN_RPS=20` with `FROSTTURN_REQUESTS=400` before running `node scripts/load-check.mjs`. The script reports response counts and latency for one plan.

## End of demo

Use the CloudFormation stack and Billing consoles to check resource and credit usage. The frontend and compute resources belong to the FrostTurn stack. The DynamoDB table is retained by default when the stack is deleted and will continue to expire demo records. Delete that retained table manually only after confirming you no longer need its data. The shared CDK bootstrap stack may be used by other deployments.
