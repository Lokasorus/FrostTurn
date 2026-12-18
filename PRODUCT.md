# FrostTurn

<!-- impeccable:product-schema 1 -->

FrostTurn helps a village pump operator allocate a shared irrigation pump before locally supplied crop deadlines on a cold night. If power is interrupted, the operator can update the plan and identify growers who need an alternative. A grower only needs their own schedule and its current status.

The prototype covers a single pump per plan with 15-minute slots, shortest useful pump times selected by the operator, and one evening's work. All sample plots and weather context are fictional. The scheduling engine works with operator-supplied deadlines and does not generate agricultural guidance.

The demo succeeds when a viewer can start with a full schedule, log an outage, see the changes and compare the outcome against booking order. An operator can then share a grower's individual status from a mobile phone.

## Platform

Mobile and desktop web. The operator workspace uses English.

## Participant decisions

- Design for a Bharatpur pilot with both Hindi and English in the grower view.
- Build on AWS and keep the operator workflow interactive and easy to use.

The crop deadlines, pumping durations, and outage shown in the demo are sample inputs. Confirm how growers receive their turns and arrange backups with a local pump operator before using this workflow in the field.

## Stack

React and TypeScript share the same scheduler and validation across the browser-facing app and the AWS API. The local development server exercises the same routes against an in-memory repository.
