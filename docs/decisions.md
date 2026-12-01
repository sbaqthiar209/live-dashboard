# Decisions

## 1. Publish in batches from a store outside React

Messages arrive in separate tasks, so setting state per message would render at the message rate.
Messages are queued and published on a timer. A timer is preferred to `requestAnimationFrame`:
people cannot read 60 updates a second. Cost: up to one interval of delay.

## 2. Keep aggregates and a capped list

Counting only the capped list would give wrong totals under load. Per-second aggregates by severity,
category and source feed the cards and chart; the ring buffer feeds the list. Cost: two structures
that must follow the same filter rule, enforced by shared functions and a consistency test.

## 3. Discard the oldest messages under overload

On a supervision screen, recent data matters most. Discards are counted and shown. A billing or
audit feed would need the opposite: back pressure or durable storage.

## 4. Hold the clock when the feed is down

If the time window kept sliding, figures would fall to zero and look like calm. The view keeps the
last time data could arrive.

## 5. Keep pause separate from connection state

A paused feed can also be reconnecting. Pause is an operator choice shown over the connection state.

## 6. Strict security policy shapes library choice

No inline scripts or styles, Trusted Types enforced. Schema compilation is disabled and UI kits that
inject style elements were left out.

## 7. Simulator behind the same interface as the real transport

The public demo needs no server, and failures can be triggered on purpose. Data passes through the
same validation as real input.
