<p align="center">
  <img src="public/frostturn-icon.svg" width="84" alt="FrostTurn logo">
</p>

<h1 align="center">FrostTurn</h1>

<p align="center">
  <strong>Every turn counts, even when the power doesn't stay on.</strong><br>
  Shared irrigation pump turns, planned around power cuts and crop deadlines.<br>
  Built for a Bharatpur pilot. Hindi and English. Live on AWS in Mumbai.
</p>

<p align="center">
  <a href="https://n0zvqtkqk6.execute-api.ap-south-1.amazonaws.com/"><img src="https://img.shields.io/badge/Live_app-AWS_Mumbai-2d5d48?style=for-the-badge" alt="Live app on AWS Mumbai"></a>
  <a href="https://youtu.be/0MbrE3nzgJc"><img src="https://img.shields.io/badge/Demo_video-2%3A45-c4302b?style=for-the-badge&logo=youtube&logoColor=white" alt="Watch the 2:45 demo video on YouTube"></a>
  <img src="https://img.shields.io/badge/Growers-Hindi_%2B_English-9c431f?style=for-the-badge" alt="Hindi and English">
  <a href="https://www.wemakedevs.org/aws/winter"><img src="https://img.shields.io/badge/WeMakeDevs-Winter_Hacks-52645b?style=for-the-badge" alt="WeMakeDevs Winter Hacks"></a>
</p>

<p align="center">
  <a href="https://n0zvqtkqk6.execute-api.ap-south-1.amazonaws.com/"><strong>Open the live app</strong></a> ·
  <a href="https://youtu.be/0MbrE3nzgJc"><strong>▶ Watch the demo</strong></a> ·
  <a href="https://n0zvqtkqk6.execute-api.ap-south-1.amazonaws.com/sample"><strong>Try the sample day</strong></a> ·
  <a href="docs/demo-transcript.md">Read the transcript</a>
</p>

<a href="https://youtu.be/0MbrE3nzgJc"><img src="docs/media/screens/demo-thumbnail.jpg" alt="Watch the 2:45 FrostTurn demo on YouTube: the operator workspace on a laptop and a grower's Hindi turn ticket on a phone"></a>

<p align="center"><sub>▶ Click the image to watch the 2:45 demo on YouTube</sub></p>

---

## At a glance

| 🌾 **One pump, many plots** | ⚡ **Power cuts happen** | 📱 **Any grower, any phone** | ☁️ **Live on AWS** |
| :-- | :-- | :-- | :-- |
| A village pump waters one plot at a time, and every crop has a deadline. | FrostTurn re-plans the day in 15-minute slots around the outage the operator records. | Scan the pump's QR code and ask for a turn in Hindi or English. No account needed. | Running in Mumbai on API Gateway, Lambda, Cognito, DynamoDB, KMS, Polly and S3. |

## The problem

Several growers depend on one irrigation pump. It can water only one plot at a time, and each crop has to be watered before its deadline.

Then the power cuts out. Planned turns disappear. The operator has to rebuild the whole day in their head, then phone every grower to say what changed. Someone always misses their water.

## Why winter makes it urgent

In normal months, losing a pump turn by a couple of hours is an annoyance. In a North Indian winter, for rabi crops like **mustard (sarson), wheat and peas** around Bharatpur, timing can decide whether a crop is protected or takes cold damage.

![A frost night: damp soil keeps the crop warmer, but a turn that slips to morning leaves it unprotected](docs/media/screens/winter-night.jpg)

| Winter reality | Why it matters |
| :-- | :-- |
| ❄️ **Cold nights have hard deadlines** | Before a cold snap or frost (*pala*), farmers lightly irrigate because damp soil holds more heat and releases it slowly overnight. That warmth has to arrive **before** the coldest hours. Miss the turn until morning, and the crop has already faced the coldest night unprotected. |
| ⚡ **One outage squeezes the whole pump** | Winter evenings leave little slack between requests. With first-come, first-served, one long or late-deadline plot can use up the remaining hours and push several urgent plots past their deadlines. FrostTurn re-packs 15-minute slots around the recorded outage so as many plots as possible still finish on time. |
| 🌫️ **Cold, fog and dark make checking hard** | Without a live tool, a power trip on a freezing night means walking to the pump shed in the dark, calling the operator again and again, or arguing over who got bumped. With FrostTurn, each grower checks a private link from home, listens to the ticket, and keeps an offline copy when the signal drops. |
| 🧑‍🌾 **Farmers keep the judgment** | FrostTurn does not predict frost or override farmers with opaque automation. Growers and operators supply the real crop deadlines and pumping times. When an outage costs someone a turn, the app shows the facts and the grower decides what happens next. |

![Four reasons FrostTurn matters in winter](docs/media/screens/winter-reasons.jpg)

## How it works

```mermaid
flowchart TD
  A([Grower scans the pump QR]):::grower --> B["Request in Hindi or English"]:::grower
  B --> C["Operator previews before and after"]:::operator
  E["Power cut recorded"]:::outage --> F["Operator previews the outage"]:::operator
  C -->|Publish| D([Private turn ticket updates live]):::ticket
  F -->|Publish with restoration time| D
  D --> G("Grower chooses: confirm, swap,<br/>ask for help or move to tomorrow"):::grower
  G -->|Move to tomorrow, approved| L["Freed slot goes to a waiting plot,<br/>deferred plot joins tomorrow's draft"]:::operator
  classDef grower fill:#e8f1e9,stroke:#2d5d48,color:#172923
  classDef operator fill:#18362b,stroke:#18362b,color:#ffffff
  classDef ticket fill:#d7e9ca,stroke:#2d5d48,color:#172923
  classDef outage fill:#f9eade,stroke:#9c431f,color:#9c431f
```

**1. Set up the pump.** The operator signs in, names the pump shed and sets the pump hours. Each pump gets a dated plan with 15-minute slots and up to 14 requests.

**2. Growers ask for a turn.** A grower scans the pump's QR code and sends a request in Hindi or English: name, plot, crop, pumping time and finish-by time. No account, no app to install. Requests can be for today or any of the next 14 days.

**3. Preview, then publish.** The request lands in the operator's inbox right away. Before approving, the operator sees the schedule before and after. Drafts stay private until the operator publishes. The grower's receipt then opens a private turn ticket.

![A grower's Hindi request arriving live in the operator's inbox](docs/media/screens/grower-request.jpg)

**4. When the power cuts out.** The operator previews the outage first: which turns still fit, and which plot gets pushed out. Then they publish it with an estimated restoration time. Every affected grower's ticket updates within seconds, in their own language.

![The operator publishes an outage and the grower's Hindi ticket updates at once](docs/media/screens/power-cut.jpg)

**5. The grower decides.** Confirm the turn, ask to move to tomorrow, request a swap, or ask for help. When the operator approves a move to tomorrow, FrostTurn re-plans today, gives the freed slot to a waiting plot, and adds the deferred plot to tomorrow's draft.

## Features

<table>
<tr>
<th width="50%">🧑‍💼 For pump operators</th>
<th width="50%">🧑‍🌾 For growers</th>
</tr>
<tr>
<td valign="top">

- **Multiple pumps**, each with its own dated schedules
- **15-minute slots** with up to 14 requests per schedule
- **Smart plan vs booking order** comparison, side by side
- **Inbox with before-and-after previews** for every decision
- **Outage preview and publish** with an estimated restoration time
- **Add requests by hand**, or copy an earlier day's requests
- **Reusable grower and plot directory**, with a CSV import preview
- **One-page A4 run sheet** with QR codes, plus CSV and JSON downloads

</td>
<td valign="top">

- **No account needed**: scan the pump QR or open the intake link
- **Hindi or English**, switchable at any time
- **Private receipt and turn ticket** that update live
- **Confirm, move to tomorrow, swap, or ask for help**, and withdraw a pending request
- **सुनें (Listen)**: the ticket read aloud by Kajal in Hindi or Indian English, voiced by Amazon Polly
- **Offline copy** of the last published turn, clearly labelled
- **Calendar reminder** in Indian Standard Time

</td>
</tr>
</table>

![Manage pumps: one operator, several pumps](docs/media/screens/operator-pumps.jpg)

## Results

![After a 75-minute outage, 11 of 12 turns finish on time with FrostTurn, compared with 9 by booking order](docs/media/screens/results.jpg)

| After a 75-minute outage | On-time turns |
| :-- | :-: |
| ✅ **FrostTurn smart plan** | **11 of 12** |
| Booking order (first-come, first-served) | 9 of 12 |

<sub>Fictional Bharatpur sample with the same 12 plots and the same input for both plans. Explore it yourself in the read-only <a href="https://n0zvqtkqk6.execute-api.ap-south-1.amazonaws.com/sample">sample day</a>, which never writes to the API.</sub>

## Built on AWS

Everything runs in **Mumbai (`ap-south-1`)**.

![FrostTurn architecture on AWS](docs/media/screens/aws-architecture.jpg)

| Service | What it does for FrostTurn |
| :-- | :-- |
| **Amazon API Gateway + AWS Lambda** | Serves the app and the API. One scheduler is shared by the browser and the server. |
| **Amazon Cognito** | Operator sign-in. Tokens are verified by API Gateway and checked again in Lambda. |
| **Amazon DynamoDB** | Transactions keep the schedule, the inbox decision, the private ticket and the audit trail in step. |
| **AWS KMS** | Protects recoverable grower links with envelope encryption. |
| **Amazon Polly + Amazon S3** | Kajal's Hindi and Indian English playback, cached privately. S3 also serves the app. |
| **Amazon CloudWatch + AWS X-Ray** | Dashboard, alarms and traces for every request. |
| **AWS CloudFormation (CDK)** | Reproducible infrastructure and reviewed stack updates. |

## Designed for trust

- 🔒 **Private by default.** Grower links are private, KMS-protected and looked up by hash. Tickets expire shortly after the turn's date.
- 📝 **Nothing changes by surprise.** Drafts and outage previews stay private until the operator publishes.
- 🙋 **Humans make the call.** No frost prediction and no black box. The grower always chooses what happens after a lost turn.
- 🧪 **Verified.** 35 automated tests across 12 files, including transactions, expiry, withdrawal, deferral and swaps. Browser checks covered five layout sizes, the dual-window Hindi flow and an offline reload.

## Try it

![Scan the QR code to open FrostTurn live on AWS](docs/media/screens/live-link.jpg)

| What | Where |
| :-- | :-- |
| 🌐 **Live app** | [n0zvqtkqk6.execute-api.ap-south-1.amazonaws.com](https://n0zvqtkqk6.execute-api.ap-south-1.amazonaws.com/) |
| 🎬 **Demo video (2:45)** | [Watch on YouTube](https://youtu.be/0MbrE3nzgJc) |
| 🌾 **Sample day** | [Read-only fictional plan](https://n0zvqtkqk6.execute-api.ap-south-1.amazonaws.com/sample) |
| 📚 **Project docs** | [Product brief](PRODUCT.md) · [Design](DESIGN.md) · [AWS](docs/aws.md) · [Development](docs/development.md) · [Release](docs/release.md) · [Demo outline](docs/demo.md) |
| 💻 **Run it locally** | Node.js 22 or later, then the commands below |

```bash
npm ci
npm run dev
```

Open the address Vite prints, sign in as the local test operator, set up a pump, then turn on **Intake link** and open it in a second window to act as a grower.

---

<p align="center">
  <sub>
    Made for <a href="https://www.wemakedevs.org/aws/winter">WeMakeDevs Winter Hacks</a> ·
    Mustard field photo by <a href="https://commons.wikimedia.org/wiki/File:Blooming_mustard_(Brassica_juncea,_Sarso)_field_along_a_village_path_in_winter_morning_mist,_India.jpg">Gkm563</a>, <a href="https://creativecommons.org/publicdomain/zero/1.0/">CC0</a><br>
    AI tools used: Codex with Impeccable, UI UX Pro Max and Frontend Design; Claude for the demo video and this page.
  </sub>
</p>
