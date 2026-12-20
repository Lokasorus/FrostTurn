# FrostTurn

FrostTurn helps growers and pump operators in Bharatpur, Rajasthan, make the most of a short irrigation window on a cold winter evening. When a power cut takes an hour out of a shared pump schedule, the operator can see which fields still have time to finish and publish new turns. Growers get the update on their phones and can decide what to do next.

[Open FrostTurn on AWS](https://n0zvqtkqk6.execute-api.ap-south-1.amazonaws.com/)

## Why winter makes timing matter

During some cold waves and frost conditions in Rajasthan, IMD has advised light evening irrigation for standing crops. Where that advice applies, growers may need to finish during a short window ahead of overnight cold or frost (*pala*). Moderately moist soil can store and conduct more heat than dry soil, and the suitable timing depends on the crop, soil, and local advice. Growers and operators set their own deadlines and pumping durations in FrostTurn. [IMD agricultural advisory](https://mausam.imd.gov.in/Forecast/marquee_data/Press%20Release%2005-01-2026..pdf#page=9) · [FAO frost protection guide](https://www.fao.org/4/y7223e/y7223e0c.htm)

Suppose two fields need 45 minutes combined before **5:30 PM**. A **4–5 PM** outage leaves only 30 minutes. FrostTurn rebuilds the plan in 15-minute slots and previews what can still finish before each deadline. If one grower can defer, the operator can give the freed slot to a waiting field. In the separate fictional `/sample` scenario, **11 of 12** plots finish on time after a 75-minute outage, compared with **9 of 12** in booking order.

Growers can request a turn through a pump QR and check their private ticket from home on a cold or foggy evening. It shows the outage and estimated restoration in Hindi or English, offers a Kajal audio readout, and keeps a labeled copy for offline use. Growers can confirm the turn, request tomorrow, ask for a swap, or request help. FrostTurn runs on AWS in Mumbai (`ap-south-1`). [Release runbook](docs/release.md)

## Run it locally

Use Node.js 22 or later.

```bash
npm ci
npm run dev
```

Open the address Vite prints. Choose **Try interactive sample** to see the read-only outage comparison. For the full workflow, sign in as an operator, set up a pump, then enable **Intake link**. Open that link in a separate browser window to submit as a grower.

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
