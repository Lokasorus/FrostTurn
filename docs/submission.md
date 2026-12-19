# FrostTurn

When several growers depend on one irrigation pump, a short power cut can erase turns that need to finish before crop deadlines. The operator then has to rebuild the schedule and tell each affected grower what changed.

FrostTurn gives operators a workspace for each pump and date. A grower scans the pump's QR code, sends a request in Hindi or English, and follows its private receipt. Operators preview which turns fit before they publish. After an outage, the grower sees the new turn and can confirm, request tomorrow, request a swap, or ask for help. Approving a deferral opens the freed time for another plot and adds the deferred plot to tomorrow's draft.

In the fictional Bharatpur exercise, eleven of twelve turns fit after the 75-minute outage using FrostTurn. Nine fit in booking order with the same input.

The release uses API Gateway and Lambda in Mumbai, Cognito for operators, and DynamoDB transactions for the schedule, inbox decision, private ticket, and audit. KMS protects recoverable links. Private S3 serves the application and caches bilingual Kajal playback from Amazon Polly. CloudWatch, X-Ray, and CloudFormation support operations and release review.

AI tools used — Codex with Impeccable, UI UX Pro Max, and Frontend Design.
