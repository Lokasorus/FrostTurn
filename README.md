# FrostTurn

Schedule a shared irrigation pump around crop deadlines. Create daily plans, set operating hours, edit requests, and report outages. FrostTurn recalculates which turns fit before their deadlines and shows each grower their own schedule in Hindi or English.

The demo uses fictional plots in Bharatpur, Rajasthan. The operator supplies crop deadlines and pumping durations. Each grower can open an individual read-only link in Hindi or English. See the [product brief](PRODUCT.md) and [design decisions](DESIGN.md).

[Open FrostTurn on AWS](https://n0zvqtkqk6.execute-api.ap-south-1.amazonaws.com/)

Choose **Operator sign in** to create an account and verify your email. Pick a schedule date, enter the pump details and hours, then add plot requests. Upcoming schedules appear above the workspace. A grower can reopen their link for changes without needing an account.

## Run it locally

Use Node.js 22 or later.

```bash
npm ci
npm run dev
```

Open the address Vite prints. Select **Report outage**, keep the supplied 17:15–18:30 window, and apply it. The 12-plot example drops from 12 on-time turns to 11. Booking order gets 9 on-time turns with the same outage. Open **Station Edge** under **Needs attention**, create its grower link, and switch to **हिन्दी**. The grower sees the missed turn and the estimated outage window. The **Activity log** records the changes.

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
