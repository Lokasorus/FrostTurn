# FrostTurn

FrostTurn schedules shared irrigation pumps around crop deadlines. Operators manage pumps, daily plans, and a reusable plot directory. Growers can request a turn in Hindi or English without creating an account. Operators preview the schedule impact before publishing changes from the inbox.

[Open FrostTurn on AWS](https://n0zvqtkqk6.execute-api.ap-south-1.amazonaws.com/)

The public AWS site runs the previous release. On `feat/flagship-v1`, growers open their pump's intake link or QR to send a request. Their private receipt updates when the operator replies. After approval, the grower can open a private turn ticket, confirm the slot, or request a deferral, swap, or callback. The ticket includes outage and restoration details, a calendar reminder, audio, and a saved offline copy. These changes will appear on the public URL after the approved Mumbai update. [Release review](docs/release.md)

## Run it locally

Use Node.js 22 or later.

```bash
npm ci
npm run dev
```

Open the address Vite prints. The read-only `/sample` route uses fictional Bharatpur data and illustrates 11 on-time turns with FrostTurn versus 9 by booking order after a 75-minute outage. For the full workflow, sign in as an operator, set up a pump, then enable **Intake link**. Open that link in a separate browser window to submit as a grower.

The local API runs against an in-memory repository and provides a local test operator. Restarting the server clears local state. AWS uses Cognito for operator sign-in and DynamoDB for persistent plans and grower links.

## Verify and deploy

```bash
npm test
npm run build
npm run infra -- synth --quiet
```

Use the [product brief](PRODUCT.md) and [design system](DESIGN.md) for workflow details. See the [AWS runbook](docs/aws.md), [verification log](docs/development.md), [recording outline](docs/demo.md), and [handoff guide](HANDOFF.md).

## Credits

FrostTurn is a submission project for [WeMakeDevs Winter Hacks](https://www.wemakedevs.org/aws/winter). [DESIGN.md](DESIGN.md) credits the photo, and `public/fonts` includes the font licenses.

AI tools used — Codex with Impeccable, UI UX Pro Max, and Frontend Design.
