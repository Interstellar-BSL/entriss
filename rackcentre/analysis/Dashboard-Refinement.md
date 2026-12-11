# Dashboard refinement

Date: 11 December 2026

The Command Centre now answers what needs attention: four live KPIs, one seven-day activity chart, the five soonest requests, recent activity, and four action cards.

## Screens changed

- Command Centre overview, the Rack Centre home page
- Access Requests was not redesigned. Sync history, abandoned runs, outbound mode, and retry remain on that page. Reports remain at Reports & Analytics.

## Components removed

- Odoo status card, removed from the Command Centre and deleted
- The previous quick-action strip

## Components added

- Visitor Activity Trend, a smooth area chart
- Activity trend calculation for the last seven days in the Africa/Lagos calendar

## Final dashboard structure

1. Heading: What requires attention right now
2. KPI row, equal cards, existing counts:
   - Active Requests
   - Visitors Onsite
   - Pending Pre-Check-In
   - Pending Check-Out
3. Visitor Activity Trend, last 7 days:
   - Access Requests: requests whose access window opens that day, or the day the request was recorded when no window is stored
   - Check-Ins
   - Check-Outs
   - Days with no events stay at zero. No sample series is drawn.
4. Two columns:
   - Active requests: reference, visitor count, access window, status. Five rows at most.
   - Recent activity, newest first: invitation sent, invitation resent, visitor added, check-in, check-out
5. Quick actions as cards: Access Requests, Batch Registration, Reception, Reports

On a wide screen the four KPIs share one row, the chart spans the page, and the two columns sit side by side at the same height. Below 760px the KPIs, columns, and action cards stack. The page does not scroll sideways.

Checked while signed in. The live trend showed one access request on 9 December and one check-in and one check-out on 10 December, with the other days at zero. Sync history and retry were visible on Access Requests and were not on the Command Centre.
