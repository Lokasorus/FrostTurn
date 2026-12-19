# FrostTurn

<!-- impeccable:product-schema 1 -->

FrostTurn helps Bharatpur pump operators allocate shared irrigation time before crop deadlines. An operator can manage multiple pumps, keep a reusable grower and plot directory, and preview a CSV import before saving it. Each pump has dated schedules with 15-minute slots and a 14-request limit. A new schedule starts empty or copies an earlier day's requests. Draft changes stay private until the operator publishes.

Growers use the pump's intake link or QR to request a turn in Hindi or English. The same private receipt shows the operator's decision and links to the published turn after approval. The grower can confirm the turn, ask to move to tomorrow, request a time-window swap, or ask for help. A grower can withdraw their pending submission. Inbox decisions provide a before-and-after schedule preview where they affect the allocation.

When power is interrupted, the operator previews and publishes the outage with its estimated restoration. The grower sees their own schedule impact and chooses how to respond. Approving deferral re-runs today's schedule and adds the plot to tomorrow's draft. A ticket includes an IST calendar reminder, a Hindi or Indian English Kajal readout when cloud audio is enabled, and a labeled offline copy of the last published turn.

## Platform

web

## Participant decisions

- Design for a Bharatpur pilot with both Hindi and English in the grower view.
- Start new accounts with a blank workspace. Operators define their shed and pump and optionally enter or import their own starter plots. The fictional preview lives at `/sample` and never writes to the API.
- Build on AWS and keep the operator workflow interactive and easy to use.
- Show the outage when a grower loses a turn. Leave the choice of what to do next with the grower.

The pilot assumes the operator records outage times and the grower or operator supplies each crop deadline and pumping duration. Open operator, receipt, and ticket views sync while they are visible and online. The public intake accepts requests for today or the next 14 days. The operator can manage schedules beyond that intake window.

## Stack

React and TypeScript share the same scheduler and validation across the browser-facing app and the AWS API. The local development server exercises the same routes against an in-memory repository.
