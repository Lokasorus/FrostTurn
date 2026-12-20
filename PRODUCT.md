# FrostTurn

<!-- impeccable:product-schema 1 -->

FrostTurn helps Bharatpur pump operators and growers coordinate time-sensitive winter irrigation. When growers choose to water ahead of the overnight cold, a power cut can consume much of the usable window. The operator needs to know which turns can still finish. Growers need to know whether to head out to the pump, keep their revised time, or make another plan.

## A cold evening in Bharatpur

For some cold-wave and frost conditions, IMD has advised light evening irrigation for standing crops in Rajasthan. Moist soil can store and transfer more heat than dry soil under suitable conditions. Growers and operators use local crop advice and field conditions to choose the irrigation window, then provide their actual finish deadlines and pumping durations. FrostTurn handles the scheduling and communication. [IMD agricultural advisory](https://mausam.imd.gov.in/Forecast/marquee_data/Press%20Release%2005-01-2026..pdf#page=9) · [FAO frost protection guide](https://www.fao.org/4/y7223e/y7223e0c.htm)

In the evening walkthrough, a 30-minute mustard turn and a 15-minute turn are both due at **5:30 PM**. A **4–5 PM** outage leaves only half an hour. After the mustard grower asks to move to tomorrow and the operator approves, the waiting plot takes **5:00–5:15 PM**. The mustard request moves into tomorrow's draft, and its private ticket shows the decision. In the separate fictional 12-plot sample, FrostTurn fits **11** on-time turns after a 75-minute outage, while booking order fits **9** with the same inputs.

## Operator and grower workflows

An operator can manage multiple pumps, keep a reusable grower and plot directory, and preview a CSV import before saving it. Each pump has dated schedules with 15-minute slots and a 14-request limit. A new schedule starts empty or copies an earlier day's requests. Draft changes stay private until the operator publishes.

Growers use the pump's intake link or QR to request a turn in Hindi or English. The same private receipt shows the operator's decision and links to the published turn after approval. The grower can confirm the turn, ask to move to tomorrow, request a time-window swap, or ask for help. A grower can withdraw their pending submission. Inbox decisions provide a before-and-after schedule preview where they affect the allocation.

When power is interrupted, the operator previews and publishes the outage and estimated restoration. A grower can check their private ticket from home before heading out in the cold, fog, or dark. They can listen to the ticket in Hindi or Indian English using the Kajal readout when cloud audio is enabled. If the connection drops, the last synced ticket stays available as a labeled offline copy. The ticket includes an IST calendar reminder.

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
