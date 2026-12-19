# FrostTurn

Schedule a shared irrigation pump around crop deadlines. Create daily plans, set operating hours, edit requests, and report outages. FrostTurn recalculates which turns fit before their deadlines and shows each grower their own schedule in Hindi or English.

The demo uses fictional plots in Bharatpur, Rajasthan. The operator supplies crop deadlines and pumping durations. Each grower can open an individual read-only link in Hindi or English. See the [product brief](PRODUCT.md) and [design decisions](DESIGN.md).

[Open FrostTurn on AWS](https://n0zvqtkqk6.execute-api.ap-south-1.amazonaws.com/)

On the flagship branch, choose **Create operator account**, verify your email, and set up your shed and first pump. Add your own plots, preview a CSV, or start with an empty schedule. Upcoming schedules appear above the workspace. Growers can reopen individual links for changes without an account. The public AWS site runs the previously verified release while the flagship changes await deployment approval.

## Run it locally

Use Node.js 22 or later.

```bash
npm ci
npm run dev
```

Open the address Vite prints. The read-only **Try interactive sample** link shows the fictional 17:15–18:30 outage and the comparison of 11 on-time turns with FrostTurn versus 9 by booking order. To test onboarding and writes, sign in through Vite and enter your own test records.

The local API runs against an in-memory repository and provides a local test operator. Restarting the server clears local state. AWS uses Cognito for operator sign-in and DynamoDB for persistent plans and grower links.

## Verify and deploy

```bash
npm test
npm run build
npm run infra -- synth --quiet
```

See [AWS deployment and operations](docs/aws.md) for account setup, services, costs, and checks. The [demo outline](docs/demo.md) records the sequence to show judges. The [development log](docs/development.md) records measured results. The [handoff guide](HANDOFF.md) describes how to continue in a new session.

## Credits

FrostTurn is a submission project for [WeMakeDevs Winter Hacks](https://www.wemakedevs.org/aws/winter). [DESIGN.md](DESIGN.md) credits the photo, and `public/fonts` includes the font licenses.

AI tools used — Codex with Impeccable, UI UX Pro Max, and Frontend Design.
