# FrostTurn

<!-- impeccable:product-schema 1 -->

FrostTurn helps a village pump operator allocate a shared irrigation pump before locally supplied crop deadlines on a cold night. If power is interrupted, the operator can update the plan and identify growers who need an alternative. Each grower sees their own schedule, status, and the recorded outage windows.

The prototype covers a single pump per plan with 15-minute slots, shortest useful pump times selected by the operator, and one evening's work. All sample plots and weather context are fictional. The scheduling engine works with operator-supplied deadlines and does not generate agricultural guidance.

The demo succeeds when a viewer can start with a full schedule, log an outage, see the changes and compare the outcome against booking order. An operator can then share a grower's individual status from a mobile phone.

## Platform

Mobile and desktop web. The operator workspace uses English.

## Participant decisions

- Design for a Bharatpur pilot with both Hindi and English in the grower view.
- Build on AWS and keep the operator workflow interactive and easy to use.
- Show the outage when a grower loses a turn. Leave the choice of what to do next with the grower.

The pilot assumes the pump operator records the outage start and estimated restoration time. Growers can refresh the same link to see changes. The crop deadlines, pumping durations, and outage shown in the demo are sample inputs.

## Stack

React and TypeScript share the same scheduler and validation across the browser-facing app and the AWS API. The local development server exercises the same routes against an in-memory repository.
