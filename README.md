# FrostTurn

Plan one shared irrigation pump around local crop deadlines. When an outage removes capacity, FrostTurn recalculates the queue and shows which growers need a backup.

The demo uses fictional plots in Bharatpur, Rajasthan. The operator supplies crop deadlines and pumping durations. Each grower can open an individual read-only link in Hindi or English. See the [product brief](PRODUCT.md) and [design decisions](DESIGN.md).

[Open the live AWS demo](https://n0zvqtkqk6.execute-api.ap-south-1.amazonaws.com/)

## Run it locally

Use Node.js 22 or later.

```bash
npm ci
npm run dev
```

Open the address Vite prints. Select **Report outage**, keep the supplied 17:15–18:30 window, and apply it. The 12-plot example drops from 12 on-time turns to 11. Booking order gets 9 on-time turns with the same outage. Open **Station Edge** under **Needs attention**, create its grower link, and switch to **हिन्दी**. The grower sees the missed turn and the estimated outage window. The **Activity log** records the changes.

The local API runs against an in-memory repository. Restarting the server clears its state. The AWS stack uses DynamoDB for persistent plans and grower links.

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
