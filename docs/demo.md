# Winter Hacks demo outline

Record the deployed operator workflow. Use real product interactions and fictional plot data. Aim for 2 minutes and 30 seconds.

| Time | On screen | What to explain |
| --- | --- | --- |
| 0:00–0:22 | Signed-in operator workspace | A community pump serves plots with different deadlines. Operators can create schedules across dates and set the pump's hours for each day. |
| 0:22–0:52 | Create a second dated schedule, then open the prepared schedule | Opening another date keeps its requests and outages distinct. Add or edit a plot on the prepared date and show the smart plan. |
| 0:52–1:30 | Report a power outage and compare the result | Show the previously scheduled turns move. Compare the on-time count with Booking order and find the grower whose request no longer fits. |
| 1:30–1:53 | Open that grower's link on a phone and switch to हिन्दी | The grower sees the schedule date, missed turn, and estimated restoration. They decide what to do next. |
| 1:53–2:25 | Live AWS URL, CloudWatch logs, and DynamoDB table | Cognito authenticates the operator. API Gateway provides HTTPS and validates tokens. Lambda reads site assets from private S3 and saves the new schedule version to DynamoDB. |
| 2:25–2:35 | Show the problem and measured result in the writeup | Cite IMD and shared-pump research. Label the scenario as a demonstration and credit all AI tools and assets. |

Sources for the problem include the [IMD Jaipur district cold-wave advisory](https://mausam.imd.gov.in/Forecast/mcmarq/mcmarq_data/Impact_Based_Forecast_27.01.2026.pdf#page=4) and this [study on irrigation pump sharing and water markets in India](https://www.frontiersin.org/journals/environmental-science/articles/10.3389/fenvs.2024.1398822/full). The demo results describe scheduled turns in a constructed example. They do not measure farm outcomes.
