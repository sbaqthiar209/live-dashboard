# Runbook

Open **Settings and diagnostics** first. It shows the counters named below.

| Symptom                      | Likely cause                                      | Check                                                                   |
| ---------------------------- | ------------------------------------------------- | ----------------------------------------------------------------------- |
| Stays on "Connecting"        | Source unreachable                                | Stream address, network, browser console in development                 |
| Repeated "Reconnecting"      | Source closes the socket or sends nothing for 5 s | "Reconnect attempts"; server heartbeats                                 |
| "Error"                      | 8 attempts failed                                 | Fix the source, then **Retry now**                                      |
| Live, but no events          | Records rejected                                  | "Invalid messages rejected"; compare with the wire format in the README |
| Totals lower than the source | Overload, duplicates or old records               | "Discarded under load", "Duplicates ignored", "Too old to show"         |
| Policy error in the console  | Stream host missing from the policy               | Set `VITE_STREAM_URL` at build time                                     |
| Slow screen                  | Weak device or very high rate                     | Longer update interval, fewer rows                                      |

## Reproduce a fault

Use the simulator controls for outage, silence, invalid records, bursts and drops. In a test,
`createSimulator(seed)` repeats the same categories, severities and messages for the same seed.
Timestamps and measured values still follow the clock.

## Log codes

Written in development only: `STREAM_RECONNECT`, `STREAM_FAILED`, `STREAM_URL_REJECTED`,
`WIDGET_CRASHED`.
