---
name: FrostTurn
description: A shared pump schedule for Bharatpur operators and growers.
colors:
  ink: "#172923"
  muted-ink: "#52645b"
  pine: "#18362b"
  action-green: "#2d5d48"
  action-hover: "#214733"
  paper: "#eff2ef"
  white: "#ffffff"
  border: "#dce4de"
  mint: "#e8f1e9"
  rust: "#9c431f"
  rust-wash: "#f9eade"
  deadline: "#a06a29"
  focus-green: "#297950"
typography:
  body:
    fontFamily: "Manrope, 'Noto Sans Devanagari', 'Segoe UI', sans-serif"
    fontWeight: 500
    lineHeight: 1.55
  field-heading:
    fontFamily: "Baskervville, Georgia, serif"
    fontSize: "clamp(32px, 4vw, 53px)"
    fontWeight: 400
    lineHeight: 1.03
    letterSpacing: "-.035em"
  page-heading:
    fontSize: "clamp(27px, 3.1vw, 43px)"
    fontWeight: 800
    lineHeight: 1.08
    letterSpacing: "-.04em"
  panel-heading:
    fontSize: "19px"
    fontWeight: 800
    lineHeight: 1.22
  button-label:
    fontSize: "13px"
    fontWeight: 800
    lineHeight: 1.25
  grower-time:
    fontSize: "clamp(31px, 8vw, 47px)"
    fontWeight: 800
    lineHeight: 1.1
    letterSpacing: "-.04em"
  landing-heading:
    fontFamily: "Baskervville, Georgia, serif"
    fontSize: "clamp(46px, 6.4vw, 92px)"
    fontWeight: 400
rounded:
  control: "6px"
  button: "7px"
  nav-item: "8px"
  panel: "12px"
  dialog: "15px"
components:
  button-primary:
    backgroundColor: "{colors.action-green}"
    textColor: "{colors.white}"
    typography: "{typography.button-label}"
    rounded: "{rounded.button}"
    padding: "7px 13px"
    height: "44px"
  button-primary-hover:
    backgroundColor: "{colors.action-hover}"
  button-secondary:
    backgroundColor: "{colors.white}"
    textColor: "#294b3a"
    typography: "{typography.button-label}"
    rounded: "{rounded.button}"
    padding: "7px 13px"
    height: "44px"
  input:
    backgroundColor: "#fafcf9"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "7px 9px"
    height: "44px"
  panel:
    backgroundColor: "{colors.white}"
    rounded: "{rounded.panel}"
  grower-ticket:
    backgroundColor: "{colors.white}"
    rounded: "{rounded.panel}"
    padding: "18px"
  grower-ticket-wait:
    backgroundColor: "#fff8f3"
---

# Design System: FrostTurn

## Overview

**Creative North Star** — Community pump schedule

The operator workspace is an everyday scheduling tool. A pine rail anchors the cool paper workspace, and white panels keep the timeline, exceptions, and comparison easy to scan. A compact mustard field photograph grounds the interface in the crop and season. The schedule gets the most room, with **Report outage** as the primary action.

The grower page carries the same colors and typography into a single schedule ticket. It gives the grower their status and turn time first, with a Hindi and English selector, an explicit time zone, and a refresh action.

The signed-in workspace puts the pump switcher and schedule date above the timeline. Upcoming dates provide quick access to saved plans. Empty dates offer **Create schedule** and **Copy from previous date**. Grower tickets show the date alongside the plot name so a forwarded link makes sense on its own.

The landing page puts operator sign-in, account creation, the language switch, and the read-only sample above the fold. It directs growers to their operator's link or QR. A labeled bilingual comparison uses the fictional outage. `/sample` keeps its read-only ribbon visible and offers comparison, the outage toggle, and plot details.

**Key characteristics**

- Visible turn times and plot names.
- Rust signals exceptions, paired with plain-language status.
- Compact brand imagery and quiet operational panels.

The mustard field photo was resized and encoded to WebP. Its precise location is unspecified. [Gkm563 on Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Blooming_mustard_(Brassica_juncea,_Sarso)_field_along_a_village_path_in_winter_morning_mist,_India.jpg), [CC0](https://creativecommons.org/publicdomain/zero/1.0/).

## Colors

### Primary

- **Pine** (`#18362b`) anchors navigation, the selected grower language, and the large grower time.
- **Action green** (`#2d5d48`) fills primary controls and labels scheduled grower status. Primary hover deepens to `#214733`. **Mint** (`#e8f1e9`) tints detail status and icon hover surfaces.

### Secondary

- **Rust** (`#9c431f`) marks backup needs and destructive controls. **Rust wash** (`#f9eade`) supports warnings. Outage hatching uses `#f6e6d9` and `#edcdb9`, with `#e6b494` vertical edges across the time tracks.
- **Deadline** (`#a06a29`) marks the end constraint with a vertical line and diamond. Scheduled turns use a `#89b69a` fill and `#53836a` border. Completed turns deepen to `#4a795f` with a `#2c583f` border.

### Neutral

- **Paper** (`#eff2ef`) surrounds the white working surfaces. A soft green-gray border (`#dce4de`) defines panels.
- **Ink** (`#172923`) carries primary content. **Muted ink** (`#52645b`) supports labels and secondary details. The shared keyboard focus ring is `#297950`, with pale green `#d8eccc` on the pine rail.

**The Schedule Status Rule.** Pair every status color or pattern with a text label. Keep the outage legend labeled and the turn summaries visible in the text column.

## Typography

Manrope carries controls, schedules, and body text. The stack includes Segoe UI and Nirmala UI as system fallbacks on the Hindi grower surface. Baskervville is reserved for the field-band heading and falls back to Georgia.

- **Field heading** uses regular Baskervville at `clamp(32px, 4vw, 53px)` on desktop and `clamp(28px, 7vw, 40px)` at widths of 650px or less.
- **Operator page heading** uses 800 weight, a 1.08 line height, and `clamp(27px, 3.1vw, 43px)`.
- **Panel heading** uses 19px at 800 weight. Standard action labels use 13px at 800 weight. Desktop timeline metadata is 12px. Hindi grower text uses 14px and supporting labels use at least 13px with a 1.55 line height. The bundled variable Noto Sans Devanagari supports the weights used by the UI.
- **Time and counts** use tabular numerals in timeline rows, metrics, comparison counts, and the grower time. The grower range uses `clamp(31px, 8vw, 47px)` at 800 weight with the time zone directly below.

## Layout

The desktop shell divides into a sticky 216px rail and a fluid workspace. The content is capped at 1540px with 32px side gutters. The top bar is 62px high. Four metrics sit above the plan, with a 16px gap between the timeline and a status column that starts at 236px wide. The field band is at least 180px high, with the image cropped into the right side behind a left-to-right pine gradient.

- At **1200px** and below, the rail becomes 182px, the workspace gutters 23px, and the status column 217px.
- At **1020px** and below, the rail becomes a 66px icon rail with accessible names.
- At **860px** and below, the timeline takes the full width and the status cards sit in two columns beneath it.
- At **650px** and below, labeled navigation moves to the top, the metrics form a two-by-two grid, and the workspace uses 12px gutters. The field band is at least 158px high.
- At **490px** and below, the timeline shows the plot and textual turn columns with an IST label. Buttons, inputs, strategy controls, and language switches have a 44px minimum height across layouts.

The grower view uses 19px side padding, a 720px maximum header width, and a 555px maximum content width.

## Elevation & Depth

White panels sit directly on paper with 1px borders. The field-band gradient holds text contrast over the image. A modal uses the only box shadow (`0 20px 55px #162e2670`) and a toned backdrop (`#12292088`).

Motion cues a visible change. Buttons update their background and border over 150ms, timeline bars settle over 260ms, comparison meters update over 230ms, and modals enter over 180ms. The reduced-motion preference makes these changes immediate.

## Shapes

Use 6–8px radii for controls and compact labels. Panels and the grower ticket use 12px, the field band uses 13px, and dialogs use 15px. The schedule uses 3px turn bars and an angular deadline diamond so those timing marks remain distinguishable at small sizes.

## Components

- **Buttons** use a labeled shape with a 44px minimum height, 7px corners, and 7px by 13px padding. Primary uses action green and secondary uses a white fill and border. Keyboard focus is a 3px outline with a 4px offset.
- **Navigation** keeps **Pump plan**, **Plot requests**, **Inbox**, **Plot directory**, and **Activity log** discoverable on desktop and mobile. Inbox has a pending count and a polite announcement. The pump switcher scopes the workspace and the directory has its own full-width view for search, editing, and CSV preview.
- **Inputs and dialogs** pair above-field labels with 44px minimum-height controls. The header and action footer stay in view while the dialog body scrolls. The native modal traps focus, closes with Escape, and restores focus to its trigger.
- **Count and status** use compact badges with numbers and nearby context. **Needs attention** links to plots that require backup, with the deadline and plot name in each row.
- **Timeline and comparison** share the same labels for **Smart plan** and **Booking order**. The segmented control marks the active timeline preview with a white fill and pressed state. Both counts stay visible in the comparison panel. Plot details and grower links use the Smart plan's published schedule. Rows put plot name and crop on the left and explicit IST turn ranges, completion, or backup status in the turn column. The selected preview orders rows by scheduled time and places waiting plots last.
- **Auth and onboarding** put sign-up, email verification with a resend timer, sign-in, and recovery in the same form system. The blank first-run flow asks for shed details, pump hours, and optional starting plots.
- **Intake and receipt** use a phone-first form at `/r/:code` and a private state card at `/request-status/:token`. The receipt shows the timestamp, the operator's decision, and a withdrawal or ticket action when available.
- **Grower ticket** puts the turn and time zone first. For an affected turn the outage and restoration notice precedes confirm, deferral, swap, and help controls. The pending action card shows status, time, reply, and withdrawal as applicable. Expired links show a short bilingual recovery message. The operator timeline marks confirmations with an icon and text.
- **Live status and conflict** show when the workspace last checked, whether polling is reconnecting or offline, and a manual refresh. A 409 notice preserves the attempted edit for review and reapply against the latest version.
- **A4 run sheet** prints the published schedule, outages, grower QR codes, missed turns, and blank notes and signature lines. Print CSS suppresses navigation and keeps QR rows together.

## Do's and Don'ts

### Do

- **Do** keep `#18362b` navigation and `#eff2ef` paper around the working surfaces.
- **Do** keep plot name, turn range or backup status, and time-zone context together on narrow screens.
- **Do** keep the mustard photograph credit with the implementation and preserve the Hindi and English grower switch.

### Don't

- **Don't** make green, rust, or hatching the only way to identify a scheduling state.
- **Don't** add shadows to standard 12px panels. Reserve the structural shadow for dialogs.
- **Don't** use Baskervville for controls or schedule data.
