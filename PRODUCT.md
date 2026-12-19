# FrostTurn

<!-- impeccable:product-schema 1 -->

FrostTurn helps a village pump operator allocate a shared irrigation pump before locally supplied crop deadlines on a cold night. If power is interrupted, the operator can update the plan and identify growers who need an alternative. Each grower sees their own schedule, status, and the recorded outage windows.

An operator can sign in, create a schedule for any date, set that day's operating hours, and return to upcoming schedules. Each plan covers one shared pump, 15-minute slots, and up to 14 plot requests. The scheduling engine uses operator-supplied deadlines and durations. All walkthrough data is fictional.

The product workflow succeeds when an operator can create and reopen a dated schedule, update a request or log an outage, compare the outcome against booking order, and share the changed turn with a grower. The recording will demonstrate that workflow on the deployed service.

## Platform

web

## Participant decisions

- Design for a Bharatpur pilot with both Hindi and English in the grower view.
- Start new accounts with a blank workspace. Operators define their shed and pump and optionally enter or import their own starter plots. The fictional preview lives at `/sample` and never writes to the API.
- Build on AWS and keep the operator workflow interactive and easy to use.
- Show the outage when a grower loses a turn. Leave the choice of what to do next with the grower.

The pilot assumes the pump operator records the outage start and estimated restoration time. Growers can refresh the same link to see changes. The crop deadlines, pumping durations, and outage shown in the demo are sample inputs.

## Stack

React and TypeScript share the same scheduler and validation across the browser-facing app and the AWS API. The local development server exercises the same routes against an in-memory repository.
