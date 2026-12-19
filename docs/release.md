# Flagship release review

The flagship branch updates the existing `FrostTurnDemo` stack in Mumbai. The primary endpoint stays on API Gateway. AWS deployment, the video upload and the Winter Hacks submission each require explicit participant approval.

## Migration verdict

Local synthesis and comparison against the archived Mumbai deployment package passed. Live replacement status remains pending until AWS returns the update change set. The AWS CLI and a temporary deployment profile were unavailable during local review.

| Resource | Comparison against prior package |
| --- | --- |
| DynamoDB `Plans9BAA8338` | Same logical ID, key schema, index and TTL. Enables deletion protection and point-in-time recovery. |
| Cognito `Operators93109ECD` | Same pool ID in the template and the same sign-in attributes. Enables deletion protection. |
| Cognito `OperatorsOperatorWebD904A4D6` | Same client logical ID. Updates explicit SRP and refresh flows and token validity. Operators sign in again after the update. |
| Cognito domain, API Gateway, private frontend bucket | Same logical IDs and resource properties. The API adds routes and throttles through separate resources. |
| KMS, audio and observability | Adds the retained capability key, private S3 audio cache with 30-day expiry, dashboard, alarms and metric filters. |

Review the AWS change set for `Replacement: True`, `Replacement: Conditional`, removal, or any required resource recreation before executing it. Stop for any destructive change to identity, persistence, frontend storage, keys, or the API. The explicitly planned retirements are the old sample API write and read routes, and the old `GET /api/grower` route becomes `ANY /api/grower` while keeping GET behavior. [AWS replacement semantics](https://docs.aws.amazon.com/AWSCloudFormation/latest/APIReference/API_ResourceChange.html)

## Review and deploy in place

Run the following from the repository in PowerShell. The build and packaging commands are local. AWS commands after the first block are provided for review and require deployment authorization.

```powershell
npm ci
npm run build
$releaseSuffix = Get-Date -Format 'yyyyMMdd-HHmmss'
$releaseAssembly = "../../work/frostturn-flagship-assembly-$releaseSuffix"
$releaseFiles = "../../work/frostturn-flagship-assets-$releaseSuffix"
$stagingBucket = 'frostturn-deploy-assets-20261218-a833d2'
npm run infra -- synth --quiet --output $releaseAssembly -c consoleAssetBucket=$stagingBucket -c enableCloudFront=false -c enableAudio=true -c enablePitr=true
python scripts/prepare-console-assets.py $releaseAssembly $releaseFiles $stagingBucket ap-south-1
```

Use a named AWS CLI profile with temporary credentials for the same account that owns the existing stack. The same workflow can be done in the console by uploading the prepared assets to the staging bucket and creating an update change set using the uploaded template URL.

```powershell
aws sts get-caller-identity --profile frostturn
aws cloudformation describe-stacks --stack-name FrostTurnDemo --region ap-south-1 --profile frostturn
$releaseName = "flagship-v1-$(git rev-parse --short HEAD)"
aws s3 cp $releaseFiles "s3://$stagingBucket/" --recursive --exclude 'FrostTurn.template.json' --region ap-south-1 --profile frostturn
aws s3 cp "$releaseFiles/FrostTurn.template.json" "s3://$stagingBucket/templates/$releaseName.json" --region ap-south-1 --profile frostturn
$templateUrl = "https://$stagingBucket.s3.ap-south-1.amazonaws.com/templates/$releaseName.json"
$preservedParameters = @('ParameterKey=OperatorLoginPrefix,UsePreviousValue=true', 'ParameterKey=BudgetEmail,UsePreviousValue=true')
aws cloudformation create-change-set --stack-name FrostTurnDemo --change-set-name $releaseName --change-set-type UPDATE --template-url $templateUrl --parameters $preservedParameters --capabilities CAPABILITY_IAM --region ap-south-1 --profile frostturn
aws cloudformation wait change-set-create-complete --stack-name FrostTurnDemo --change-set-name $releaseName --region ap-south-1 --profile frostturn
aws cloudformation describe-change-set --stack-name FrostTurnDemo --change-set-name $releaseName --region ap-south-1 --profile frostturn
```

Execute only after checking the returned changes against the table above and confirming approval.

```powershell
aws cloudformation execute-change-set --stack-name FrostTurnDemo --change-set-name $releaseName --region ap-south-1 --profile frostturn
aws cloudformation wait stack-update-complete --stack-name FrostTurnDemo --region ap-south-1 --profile frostturn
```

Review [CloudFormation change set behavior](https://docs.aws.amazon.com/cli/latest/reference/cloudformation/create-change-set.html). Keep the previous template and asset versions for rollback. If a smoke test fails after an otherwise successful update, use the prior template as an update to the same stack. DynamoDB restore creates a new table. Review how to repoint the app and reapply TTL, indexes, access policies and alarms before using a restored table. [DynamoDB restore documentation](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/pointintimerecovery_restores.html)

### Environment and permissions

- CDK injects the DynamoDB table, frontend bucket, Cognito pool ID, client ID and login URL. Existing Cognito users retain their verified subject and data. The client uses SRP and refresh without adding a public client secret. No secrets need to be placed into the frontend or chat.
- CDK injects the capability KMS ARN, enables audio through `AUDIO_ENABLED=true`, and supplies the audio bucket and origin. Disabling audio leaves the client fallback available. Keep CloudFront disabled until the account can provision it.
- The application IAM additions are `dynamodb:BatchGetItem` and `dynamodb:ConditionCheckItem` scoped to the existing table, `kms:GenerateDataKey` and `kms:Decrypt` on the new key with the FrostTurn encryption context, S3 object reads/writes under `audio/*`, prefix-limited `s3:ListBucket`, and Mumbai-only `polly:SynthesizeSpeech`. Existing DynamoDB Get/Put and index Query, frontend S3 Get, logging, and X-Ray permissions remain in use. [Route throttle table](aws.md)
- AWS Budgets can email actual and forecast spend alerts using the existing optional `BudgetEmail` parameter. Review credits and plan status in Billing. DynamoDB point-in-time recovery is enabled by default and can be controlled with `-c enablePitr=false`.

## Five-minute device check after deploy

Use the live URL, a laptop, a Hindi phone browser, a fresh test email account, and two synthetic plots. Keep credentials and private QR codes outside the recording.

| Window | Verify |
| --- | --- |
| 0:00–1:00 | Confirm `/api/health`. Sign up, receive the real six-digit verification code, sign in, and confirm blank onboarding. If delivery takes longer, wait and use the built-in resend timer and spam-folder hint. |
| 1:00–2:00 | Create a shed and a 10:00–15:00 pump. Add a 15-minute plot due by 11:30 IST. Publish and enable intake. |
| 2:00–3:00 | Scan intake with the phone. Send a Hindi 30-minute request due by 11:30. Verify the laptop inbox updates without reload, approve and publish, and open the ticket from the phone receipt. |
| 3:00–4:00 | Preview and publish a 10:00–11:00 outage. Confirm the Hindi notice and restoration estimate. Request tomorrow from the phone. Approve on the laptop and verify the original receipt-linked ticket, the freed 11:00 turn, and tomorrow's draft. |
| 4:00–5:00 | Use the second plot's ticket to play Kajal, switch to airplane mode, and reload for the saved copy. Reconnect and verify an existing operator can open their earlier schedule. |

Before recording, verify real password recovery, password change and GlobalSignOut, KMS-backed reveal, and CloudWatch metric ingestion. Previously issued Cognito access tokens can verify for up to five minutes. The backup recovery drill and deployed load test are separate operational checks.
