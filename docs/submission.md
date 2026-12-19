# FrostTurn

When several growers depend on one irrigation pump, a short power cut can erase turns that need to finish before crop deadlines. The operator then has to rebuild the schedule and tell each affected grower what changed.

FrostTurn gives the operator a workspace for each pump and date. They enter deadlines, preview how an outage would move turns, and publish the changes. Growers open a private Hindi or English ticket to see their turn or the missed deadline and recorded outage. They can call or message the operator to decide what to do next.

In the fictional Bharatpur exercise, eleven of twelve turns fit after the 75-minute outage using FrostTurn. Nine fit in booking order with the same input.

The AWS deployment uses API Gateway and Lambda in Mumbai, Cognito for operator accounts, DynamoDB for versioned schedules and audit history, KMS for recoverable grower links, and private S3 and Amazon Polly for bilingual playback. CloudWatch, X-Ray and CloudFormation support operations and repeatable deployment.

AI tools used — Codex with Impeccable, UI UX Pro Max, and Frontend Design.
