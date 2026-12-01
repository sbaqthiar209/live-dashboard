# Sovereign Real-Time Supervision & Telemetry Console

A live operations console for an operator who has to trust what is on screen: current health,
the trend of a key metric, the latest events, and whether the feed is actually working.

Built with React 19, TypeScript and Vite.

**Live demo:** <https://sovereign-live-dashboard.netlify.app>

## Run it

Requires Node.js 22.12 or newer (Node 24 is used in CI, see `.nvmrc`).

```bash
npm install
npm run dev
```

Open <http://localhost:5173>. A simulated stream starts automatically; no server or keys are needed.

| Command            | What it does                                                              |
| ------------------ | ------------------------------------------------------------------------- |
| `npm run dev`      | Development server                                                        |
| `npm run build`    | Type check and production build into `dist/`                              |
| `npm run preview`  | Serve the production build with the production security headers           |
| `npm run check`    | Types, lint, format, tests with coverage, build                           |
| `npm run test:e2e` | Browser tests against the production build (uses installed Google Chrome) |
| `npm run measure`  | Load measurements; start `npm run preview` first                          |

## Using the console

The console **opens filtered to critical events**, the most urgent level. Select the Critical card
again, or **Clear filters**, to see every level.

| Task                        | How                                                                              |
| --------------------------- | -------------------------------------------------------------------------------- |
| Check current health        | Open the page                                                                    |
| Freeze the view             | **Pause**, or the Space key                                                      |
| Change severity             | Select a summary card                                                            |
| Narrow the view             | Category, source and time window controls                                        |
| Share the view              | **Copy link**; filters live in the address                                       |
| Inspect an event            | Select its row                                                                   |
| Take the data away          | **Export CSV**                                                                   |
| Return to the newest events | Select the "new events" button above the list                                    |
| Test failures and load      | **Settings and diagnostics**: outage, silent feed, invalid records, bursts, rate |

## Configuration

| Setting                     | Where                                  | Default          |
| --------------------------- | -------------------------------------- | ---------------- |
| Stream address              | `VITE_STREAM_URL` (see `.env.example`) | Empty: simulator |
| Rows kept in the event list | Settings panel: 200, 1,000 or 5,000    | 1,000            |
| Screen update interval      | Settings panel: 100 to 1,000 ms        | 250 ms           |
| All limits and timings      | `src/config.ts`                        |                  |

### Wire format

One JSON object per WebSocket text message:

```json
{
  "type": "event",
  "id": "evt-1",
  "timestamp": 1796119200000,
  "category": "security",
  "severity": "warning",
  "status": "open",
  "source": "perimeter-gateway",
  "entityId": "sec-101",
  "value": 142,
  "message": "Badge used outside permitted hours"
}
```

`{"type":"heartbeat"}` keeps a quiet feed marked as healthy. Send something at least every
5 seconds. `category` is one of `security`, `fraud`, `infrastructure`, `sensor`, `service`;
`severity` is one of `critical`, `error`, `warning`, `info`; `status` is one of `open`,
`acknowledged`, `resolved`. `value` is a response time in milliseconds. These levels and
categories are assumptions made for this prototype.

## REST resource

`GET /api/sources.json` returns reference data about the reporting systems. It is a static file in
this prototype, standing in for a registry API, and its contents are sample data.

- `services/httpClient.ts`: a generic typed GET with timeout, cancellation, error codes and an
  optional bearer token kept in memory.
- `utils/validate.ts`: the response is schema checked like stream data.
- `Resource<T>`: a discriminated union of `loading`, `ready`, `empty` and `error`. If the request
  fails, source identifiers are shown and a retry is offered.

GraphQL is not used: there is no GraphQL server to talk to.

## State management

| Kind of state                              | Where                           | Why                                           |
| ------------------------------------------ | ------------------------------- | --------------------------------------------- |
| Stream data, filters, settings, connection | Zustand store                   | Changes often; components subscribe to slices |
| Stream controls and source catalogue       | Context                         | Changes rarely and is read in several places  |
| Open panel, table toggle, selected row     | `useState`                      | Local to one component                        |
| Totals, series, visible events             | Derived with memoised selectors | Never stored twice                            |

## Architecture

```text
Source (simulator or WebSocket)     raw strings, untrusted
  -> StreamClient                   connecting, live, reconnecting, error
  -> bounded queue                  oldest discarded and counted
  -> flush every 250 ms             validate, then update aggregates and ring buffer
  -> Zustand store                  one immutable view per update
  -> widgets                        subscribe to the slice they need
```

The rate at which data arrives is separate from the rate at which the screen changes.

```text
src/
  components/   presentation only (lint blocks imports from services)
  hooks/        useLiveStream wires everything; selectors for widgets
  services/     streamClient, WebSocket transport, simulator
  store/        queue, batching, pause, diagnostics
  types/        event contract
  utils/        validation, aggregation, ring buffer, backoff, formatting
```

This follows the structure suggested in the assessment, with `store/` added so state logic can be
tested without React.

## Behaviour that matters to an operator

- **Cards, chart and list agree.** Totals and the chart come from per-second aggregates, so they
  stay complete when the list is capped. The list says when it shows only the latest matches.
- **A broken feed is never shown as zero.** The last known figures stay, dimmed and stamped with
  their time; the rate shows `--`; missing periods are gaps in the chart.
- **Pause freezes everything together.** Data keeps arriving into capped buffers, and filters apply
  to the frozen data.
- **Silence is detected.** No message for 5 seconds triggers a reconnect.
- **Reconnection is controlled.** Exponential backoff with jitter from 500 ms to 30 s, 8 attempts,
  then a manual retry. The counter resets only after 10 stable seconds, so a flapping source cannot
  cause a tight loop.
- **Overload is visible.** If events are discarded, the console says that totals are incomplete.

## Performance

Techniques: batched publishing, a bounded queue, a ring buffer, per-second aggregates, shared
memoised selectors, memoised cards and rows, a canvas chart updated in place, a virtualised list,
and code splitting for the chart, settings panel and event detail.

Measured on 1 December 2026 with `npm run measure -- 30 120`: production build served locally,
headless Google Chrome, Apple silicon Mac, no throttling, all severities, 30 seconds per rate.

| Events per second | Screen updates per second | Tasks over 50 ms | Discarded | Rows in DOM | JS heap |
| ----------------- | ------------------------- | ---------------- | --------- | ----------- | ------- |
| 25                | 4                         | 0                | 0         | 18          | 5.3 MB  |
| 100               | 4                         | 0                | 0         | 18          | 5.6 MB  |
| 1,000             | 4                         | 0                | 0         | 18          | 5.8 MB  |
| 5,000             | 4                         | 0                | 0         | 18          | 6.3 MB  |

| Web vital (local, lab measurement) | Result |
| ---------------------------------- | ------ |
| Largest Contentful Paint           | 228 ms |
| Cumulative Layout Shift            | 0.008  |
| Slowest measured interaction       | 48 ms  |

**Render isolation.** `tests/component/rendering.test.tsx` uses the React Profiler: over ten data
updates the summary cards commit ten times and the filter controls not once. To explore it, run
`npm run dev` and record in the React DevTools Profiler.

**Code splitting, before and after:** initial JavaScript went from 126 KB to 103 KB gzipped.

Two minutes at 1,000 events per second moved the heap from 6.2 MB to 6.4 MB. Aggregates are kept
for 15 minutes, so shorter runs are still filling them; a test replaying an hour of data checks the
limits. A multi-hour browser soak has not been run. Slower devices will perform differently.

## Security

| Control                                                                      | Where                                       |
| ---------------------------------------------------------------------------- | ------------------------------------------- |
| Every message validated against a schema; unknown and prototype keys dropped | `utils/validate.ts`                         |
| Size limit before parsing; binary messages refused                           | `utils/validate.ts`, `store/streamStore.ts` |
| Control and text-direction characters removed                                | `utils/validate.ts`                         |
| Text-only rendering; lint rejects `dangerouslySetInnerHTML` and `innerHTML`  | `eslint.config.js`                          |
| Capped queue, queued characters, list, aggregates and source list            | `config.ts`                                 |
| Strict Content Security Policy with Trusted Types, plus other headers        | `security-headers.ts`                       |
| No third-party requests; fonts and libraries are bundled                     | Checked by the browser tests                |
| `wss://` required off the local machine; credentials in the address refused  | `services/webSocketTransport.ts`            |
| Fixed log codes only; no payloads, addresses or tokens                       | `utils/logger.ts`                           |
| URL filter values validated                                                  | `utils/filters.ts`                          |
| CSV cells that a spreadsheet could run as formulas are neutralised           | `utils/csv.ts`                              |
| REST tokens sent only as a header, over HTTPS or the same origin             | `services/httpClient.ts`                    |

**Authentication.** `createWebSocketTransport` accepts a `getToken` function. The token stays in
memory and is sent as the first message, never in the address. This prototype has no identity
provider, so nothing supplies a token. Never put one in a `VITE_` variable: those are public.

**The server must still do:** authentication and authorisation, an `Origin` allow list, message size
and rate limits, session expiry and audit logging. A browser application cannot enforce these.

## Library choices

| Library                 | Reason                                            | Alternative considered                          |
| ----------------------- | ------------------------------------------------- | ----------------------------------------------- |
| Zustand                 | Selector subscriptions with little code           | Redux Toolkit; Context re-renders all consumers |
| Zod (mini)              | One definition for the runtime check and its type | Hand-written guards                             |
| uPlot                   | Small canvas chart built for time series          | SVG chart libraries cost more per update        |
| TanStack Virtual        | Renders only visible rows                         | react-window                                    |
| react-error-boundary    | Error boundaries without writing a class          | A class component                               |
| Lucide                  | One consistent icon set                           |                                                 |
| IBM Plex Sans (bundled) | Clear figures, no external font request           | System font                                     |

Native `<dialog>` and `<select>` are used instead of a UI kit: they are accessible and work under
a strict style policy.

## Testing

- Unit tests: validation with hostile input, reconnection with fake timers, store limits, pause,
  consistency between summaries and the list, transports and simulator.
- Component tests: states, filtering, pause, inert rendering of markup.
- Browser tests on desktop and phone sizes: security headers, recovery, silent feed, bursts, scroll
  position, keyboard use, no horizontal overflow from 320 to 1920 px, automated accessibility checks
  in both themes, and no console messages or external requests.

## Problems found and fixed

Each was found by a test or by inspecting the running console, then verified after the fix.

| Evidence                                      | Cause                                        | Fix                                          |
| --------------------------------------------- | -------------------------------------------- | -------------------------------------------- |
| Browser test: Retry button detached mid-click | Automatic reconnect had already succeeded    | Test now asserts recovery without a click    |
| Phone screenshot: "15 min" cut off            | Time window shared a row with another button | Own row on narrow screens                    |
| Review: overload warning never cleared        | It used a running total                      | Shown only while the window covers a discard |
| Review: a long outage could erase old data    | Retention followed the wall clock            | Retention follows the data clock             |
| Browser test: opening view often empty        | Critical events were rare in the simulator   | Higher simulated share of urgent events      |

## Deploy to Netlify

`netlify.toml` holds the build settings. If `VITE_STREAM_URL` is set at build time, that host is
added to the policy automatically.

Deploy with `netlify deploy --prod`. To run the browser tests against a deployed site:
`BASE_URL=https://sovereign-live-dashboard.netlify.app npm run test:e2e`.

## Known limitations

- On the Netlify free plan, the host injects a badge script. The security policy blocks it, which
  logs two Trusted Types messages on the hosted site. Local runs are clean, and the policy is not
  relaxed to accommodate it.
- The data source is simulated unless a WebSocket address is configured.
- No history or replay: events sent while disconnected are not recovered.
- No sign-in or roles.
- Rare events can leave the capped list while still being counted; the console says so.
- Parsing runs on the main thread. A Web Worker is the next step for much higher rates.
- Automated accessibility checks do not replace testing with assistive technology.

More detail: [decisions](docs/decisions.md) and [runbook](docs/runbook.md).
