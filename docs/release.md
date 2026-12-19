# Flagship release review

The flagship branch updates the existing `FrostTurnDemo` stack in Mumbai. The primary endpoint stays on API Gateway. AWS deployment, the video upload and the Winter Hacks submission each require explicit participant approval.

## Feature status

| Phase | Feature | Status |
| --- | --- | --- |
| 1 | Landing, bilingual sample preview, empty workspace, three-step shed and pump onboarding, CSV starter plots, and production build gate | Real & Verified locally. The sample has no API traffic. |
| 1 | Cognito SRP, signup, confirmation and resend, recovery, new-password challenge, profile settings, change password, sign-out and GlobalSignOut | Implemented (Pending Live AWS Deploy). Browser confirmation and recovery used a mocked transport. The in-memory Vite operator is Test-Harness Only. |
| 1 | API Gateway scope check and independent signature, issuer, client, token-use, expiry and subject verification | Real & Verified with signed test fixtures. New AWS client settings are pending deploy. |
| 2 | Multiple pumps, archive and restore, directory CRUD and search, CSV preview/import, day lookup, earlier-date copy, lifecycle, and publish snapshots | Real & Verified locally. Operator browser check and DynamoDB Local passed. |
| 2 | Exact subset solver, stable tie-breaking, structured reasons, simulation, same-pump fairness, and outage history | Real & Verified locally. The exhaustive check and 14-plot test ran. |
| 2 | Optimistic writes, ETags, conflicts, idempotent replay and mismatches, and transactional audits | Real & Verified locally using DynamoDB Local for competing writes. |
| 3 | What-if UI, publish, conflict reapply, QR and WhatsApp, run sheet, formula-safe CSV and JSON | Real & Verified locally. |
| 3 | Individual grower link, encrypted re-reveal, rotate, revoke, 2-day IST expiry, bilingual ticket, contacts, calendar and offline cache | Real & Verified locally. Production key generation and decryption are Implemented (Pending Live AWS Deploy). |
| 3 | Polly neural Kajal for Hindi and Indian English, private S3 cache and presigned audio | Implemented (Pending Live AWS Deploy). Cache hits and language selection used test adapters. Browser Web Speech fallback was exercised. |
| 3 | Live direct SMS | Explicit External Blocker / Stub. India DLT registration and approved sender and template configuration are required. |
| 4 | Private AWS resources, least-privilege IAM, backups, alarms, dashboard, X-Ray spans, and redacted structured logs | Implemented (Pending Live AWS Deploy). CDK synthesis and the log redaction test passed. |
| 4 | Benchmark, release runbook, portable handoff, and submission draft | Real & Verified locally. Live flagship load, demo recording and submission are Deferred until release approval and live checks. |

### Remaining release checks

- Real Cognito email delivery, the temporary-password challenge, password change, and GlobalSignOut across two devices still need live testing. Cognito revokes refresh tokens. Previously issued access JWTs can verify for up to five minutes. A full reload needs sign-in again, and the selected date is preserved.
- Real KMS encryption and reveal, Kajal playback in Mumbai, alarm and metric filter ingestion, and a backup recovery drill need a deployed environment. The existing Mumbai health URL still returned HTTP 200 during review.
- A cached offline grower ticket can show the last published copy until its TTL or reconnection. A successful online check of a revoked token deletes that copy.
- The directory searches by plot label prefix. The operator application uses English and the grower ticket supports Hindi and English. Review Hindi wording with a Bharatpur operator before pilot use.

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

Review the change set for any replacement or removal of the Cognito pool, app client, DynamoDB table, API Gateway API or private frontend bucket. Any identity or persistence replacement blocks execution. The legacy sample write routes are expected to be removed. The new sample uses `/sample`.

```powershell
aws cloudformation execute-change-set --stack-name FrostTurnDemo --change-set-name $releaseName --region ap-south-1 --profile frostturn
aws cloudformation wait stack-update-complete --stack-name FrostTurnDemo --region ap-south-1 --profile frostturn
```

Review [CloudFormation change set behavior](https://docs.aws.amazon.com/cli/latest/reference/cloudformation/create-change-set.html). Keep the previous template and asset versions for rollback. If a smoke test fails after an otherwise successful update, use the prior template as an update to the same stack. DynamoDB restore creates a new table. Review how to repoint the app and reapply TTL, indexes, access policies and alarms before using a restored table. [DynamoDB restore documentation](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/pointintimerecovery_restores.html)

### Environment and permissions

- CDK injects the DynamoDB table, frontend bucket, Cognito pool ID, client ID and login URL. Existing Cognito users retain their verified subject and data. The client uses SRP and refresh without adding a public client secret. No secrets need to be placed into the frontend or chat.
- CDK injects the capability KMS ARN, enables audio through `AUDIO_ENABLED=true`, and supplies the audio bucket and origin. Disabling audio leaves the client fallback available. Keep CloudFront disabled until the account can provision it.
- The application IAM additions are `dynamodb:BatchGetItem` on the existing table, `kms:GenerateDataKey` and `kms:Decrypt` on the new key restricted to the FrostTurn encryption context, `s3:GetObject` and `s3:PutObject` on the private audio prefix, `s3:ListBucket` on that audio bucket with a prefix condition, and `polly:SynthesizeSpeech` restricted to Mumbai. Existing DynamoDB Get/Put, exact-index Query, frontend S3 Get, logging and X-Ray permissions remain in use.
- AWS Budgets can email actual and forecast spend alerts using the existing optional `BudgetEmail` parameter. Review credits and plan status in Billing. DynamoDB point-in-time recovery is enabled by default and can be controlled with `-c enablePitr=false`.
