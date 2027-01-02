# 05-administration phase 2

Development Administrator saw idle jobs, counts checkpoint 20004 and endpoint checkpoint 20000. Two consecutive reads left last poll unchanged. ReadWith uses SELECT only and no notifier. A live repair showed Notification and completion. Exercised scanning, indexing, ready, paused and failed rendering via controlled Chrome view data. Prior phase also exercised real Ready. Worker tests checked bounded completion list and restart. Component tests checked stale heartbeat and unavailable response. Last poll and last 20 completions are process-local.
