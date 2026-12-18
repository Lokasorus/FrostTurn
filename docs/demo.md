# Winter Hacks demo outline

Record the deployed build once AWS access is available. Aim for 2 minutes and 30 seconds.

| Time | On screen | What to explain |
| --- | --- | --- |
| 0:00–0:22 | Pump workspace with twelve sample plots | A community pump serves multiple plots. Each request has a required run time and a locally supplied deadline. |
| 0:22–0:52 | Smart plan, then booking order | At the start, the scheduler places all 12 turns, compared with 10 in booking order. |
| 0:52–1:30 | Report outage, apply 17:15–18:30, inspect Needs attention | A power cut removes 75 minutes of capacity. The smart plan gives 11 plots a turn in time. Booking order gives 9. Station Edge needs a backup. |
| 1:30–1:53 | Open Station Edge's grower link on a phone and switch to हिन्दी | The grower sees that their turn no longer fits before the deadline, plus the recorded outage and estimated restoration. They decide what to do next. |
| 1:53–2:25 | Live AWS URL, Lambda logs or traces, and DynamoDB table | API Gateway provides HTTPS. Lambda reads the site assets from private S3 and handles the outage update. DynamoDB stores the new version and rejects competing stale updates. |
| 2:25–2:35 | Show the problem and measured result in the writeup | Cite IMD and shared-pump research. Label the scenario as a demonstration and credit all AI tools and assets. |

Sources for the problem include the [IMD Jaipur district cold-wave advisory](https://mausam.imd.gov.in/Forecast/mcmarq/mcmarq_data/Impact_Based_Forecast_27.01.2026.pdf#page=4) and this [study on irrigation pump sharing and water markets in India](https://www.frontiersin.org/journals/environmental-science/articles/10.3389/fenvs.2024.1398822/full). The demo results describe scheduled turns in a constructed example. They do not measure farm outcomes.
