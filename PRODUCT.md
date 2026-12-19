# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
One person: the owner of a 1997 Volvo 945 who built VolvoSmart for their own car. No other users are planned.
They open it on their iPhone as an installed web app (PWA) in three situations:
- **Winter mornings:** preheating the car before driving, often from bed or the kitchen.
- **Quick checks:** is everything OK with the battery, temperature and connection?
- **Away from home:** the car is parked somewhere else, for example overnight at their parents'.

## Product Purpose
Give a car with no factory connectivity a modern connected-car app. Today that means starting and stopping the
fuel-fired heater (Volvo Flygmotor 091-B) remotely and seeing whether it really runs, plus battery voltage,
interior temperature, ignition and connection. Success is that the car is warm when the owner gets in, and that the
app never claims something the car did not report.

## Positioning
A home-built gateway (LilyGO T-A7670E on LTE) in a 1990s car, fed only by real sensor feedback, behind a self-hosted
server the owner controls. It is not a manufacturer app and has no cloud account.

## Operating Context
- iPhone PWA, served from a Raspberry Pi at home, reached only through Tailscale.
- The car talks to the server through an MQTT broker. Telemetry arrives every 30 s when active and every 2 min when parked.
- After 3 days without ignition, or below 12.2 V, the gateway sleeps. It wakes on ignition and checks in every 12 h, so the app must show "Asleep" honestly rather than as an error.
- Commands go pending → sent → acknowledged → completed. Completed needs real feedback.

## Capabilities and Constraints
- Heater start and stop. There is no run-time setting: the heater's own timer decides when it stops.
- The heater start is refused below 12.2 V with the ignition off.
- One command per domain at a time.
- Planned, not built: locks and doors (keyless), remote engine start, GPS position, temperature sensor, schedules. The app is structured so these plug in as features (docs/extending.md).
- Dev mode runs a simulated car; its values are not real data.
- UI copy is in English.

## Brand Commitments
- No Volvo branding: no Volvo logo, wordmark, fonts or trade dress.
- Feel of a premium, real car-maker app, without "AI fluff" (no decorative glow, gradients-for-their-own-sake or invented features).
- The rotatable 3D car on Home is liked and stays; a static top-down car was rejected.

## Evidence on Hand
None to show: no testimonials, users or metrics. Do not invent any.

## Product Principles
1. The car is the source of truth: show what it reports, never what was merely sent.
2. Glanceable first: the one thing that matters right now, in one sentence.
3. Calm and honest about limits: offline, asleep and refused commands are stated plainly with the reason.
4. The original car keeps working: the app adds to it and never replaces its own controls.
5. Built to grow: new capabilities slot in without redesigning screens.
