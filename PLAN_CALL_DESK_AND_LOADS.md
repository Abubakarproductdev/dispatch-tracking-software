# Plan: Call Desk and Loads

This plan covers only two modules: **Call Desk** (carrier calls, broker calls, route map) and **Loads** (full step-by-step workflow).
Written after checking the existing code and researching the calls, the FMCSA rules and the map services (December 2026).

**Status (December 12, 2026): all five phases are built and tested.** The truck route, tolls and traffic part is written but **not tested against the real service yet**: it needs your HERE key (section 4).

---

## 1. What exists, what changes, what is new

| Part | Already there | Changes | New |
|---|---|---|---|
| Left menu | 8 items | Dashboard, Call Desk and Loads on top. The other pages stay, in a smaller "Records" group, until you say to remove them | |
| Call Desk first screen | Opened straight into the broker form | | Two buttons only: Calling Carriers / Calling Brokers |
| New carrier call | Nothing | | Guided script with answers, branches, objections, onboarding, document request, call outcome |
| Old carrier call | Nothing | | Guided script that uses the saved profile and updates location, hours and availability |
| Broker call | Full form (4 tabs), rate calculator, Save to Loads | Kept as "All details" | "Call script" view with branches, payment terms, negotiation. Both views fill the same load |
| Route map | Nothing (miles typed by hand) | | Truck route, tolls, restrictions, weather at arrival time, road reports |
| Carriers / trucks | Good records, document statuses, Ready / Not ready | New fields (operating type, authority age, lanes, how they like to be contacted, equipment list, live availability). New document status "Requested" | |
| Loads | 12 stages, booking lock, carrier OK, RC check, driver sheet, tracking, BOL check, POD, invoice, problems | All of it is kept and now feeds the step list | 9 steps with more than 80 small tasks: status, person, due time, notes, files, messages, next action, hours-of-service helper |

Nothing that works today is removed.

## 2. How the data connects

```
Call (new carrier) ── carrier agrees ──► Carrier + Truck ──► Documents requested / received / checked
Call (old carrier) ── opens the saved Carrier + Truck, updates availability
Call (broker) ── uses the Carrier + Truck ──► Broker + Load (one click, nothing typed twice)
Load ──► Tasks, Messages, Documents, Problems, Invoice
```

A new record type, `calls`, keeps every call: who, answers, path through the script, outcome, notes, follow-up time.
Calls are saved on the server while you talk, so a refresh or closing the browser does not lose them.
A caller who does not agree stays a call record (not a carrier), so the carrier list stays clean.

## 3. Rules the scripts and workflow follow

| Rule | Why |
|---|---|
| Pick the carrier and truck **before** calling a broker | FMCSA guidance (June 2023): taking a load with no truck and then looking for one points to needing broker authority |
| A signed dispatch agreement with the carrier is required | The same guidance: a dispatcher acts as the carrier's agent under a written contract |
| Always say which carrier we are calling for | Same guidance, and brokers ask anyway |
| The dispatcher is paid by the carrier, never by the broker | Same guidance |
| Your fee is **your own setting**. If it is blank the script shows `[your fee]` | No reliable "standard" fee was found, so none is suggested |
| Hours-of-service numbers are what the **driver reports** (or reads from the ELD) | GPS location does not prove legal hours |
| The app never tells a driver to keep driving. If the hours do not fit, it says to move the appointment | FMCSA limits: 11 h driving, 14 h window, 30-min break after 8 h driving, 60/70 h, 10 h off |
| Black ice is only ever shown as "possible" | Only an official road report can confirm it |

## 4. Map services compared

| Need | Choice | Cost | Key? | Other options looked at |
|---|---|---|---|---|
| **Truck route, low bridges, weight limits, alternatives** | **HERE Routing v8** | 5,000 free a month, then about €2.33 per 1,000 | **Yes: `HERE_API_KEY`** | Trimble PC*MILER (industry standard, price on request only), TomTom (about $0.75 per 1,000). Google's large-vehicle routing could not be confirmed |
| **Tolls** | **HERE** (same request) | 2,500 free a month, then about €4.66 per 1,000 | Same key | TollGuru, from $80 a month. Useful later as a cross-check |
| **Traffic incidents and closures** | **HERE Traffic v7** | 5,000 free a month, then about €2.33 per 1,000 | Same key | TomTom Traffic |
| **Forecast by area and hour** | **National Weather Service** | Free | No | HERE Weather, commercial services |
| **Severe weather alerts** | **National Weather Service** | Free | No | |
| **Snow / road surface, state DOT** | **State 511 services** (one per state) | Free | One free key per state (AK, AZ, CT, FL, GA, ID, LA, ME, NC, NH, NV, PA, VT) | No single national feed exists. States without a feed get a link to their official road site |
| **Address to map point** | **US Census** | Free | No | HERE Geocoding (used when the key is set) |
| **Map picture** | **USGS National Map** | Free, public domain | No | |

**What works without any key:** address lookup, map, weather now, forecast at arrival time, weather alerts, links to the state road sites.
**What waits for the HERE key:** truck route, distance, drive time, tolls, bridge and weight limits, traffic incidents. Until then the screen says "Truck route not connected". It never shows a car route or a made-up one.

### Getting the HERE key
1. Create an account at https://platform.here.com (Base plan; it asks for a payment card for use above the free amounts).
2. Create an app, then an API key.
3. Put it in a file named `.env.local` in the project folder: `HERE_API_KEY=your-key`, then restart the app.

The key stays on the server and is never sent to the browser. State 511 keys go in the same file; names are listed in `.env.example`.

## 5. Build order

1. Foundations: calls storage, new carrier and truck fields, menu
2. New carrier call → old carrier call → broker call
3. Route map
4. Load workflow
5. Full test: new carrier → agrees → documents requested → broker call → negotiated → load saved → pickup → transit → delivery → POD → completed

## 6. Decisions made where the request left room

| Question | Decision |
|---|---|
| Database | Keep the current private file store (`.data/`). Moving to an online database belongs with login and deployment (Step 15) |
| Login | Not part of this request. **The app has no login yet, so only run it on your own computer** |
| Documents "always" needed | COI, W-9, dispatch agreement, plus MC authority if interstate |
| Documents that "depend" | NOA (if factoring), voided check (if not), DOT registration, BOC-3, hazmat and liquor permits, and driver's licence only when a broker or insurer really asks |
| Wind and ice warnings | Based on the official forecast, using planning limits set in this app. Labelled "Estimated risk", not official |
| Typical truck size | Never assumed. The button that fills a common 53 ft size says to check it against the real truck |
| Rest stops | The plan shows **where** the 30-minute and 10-hour breaks are expected. With the HERE key it can look up truck stops near that place. It never promises free parking |

| When a load is closed | Stops, rate and stage are locked. Tasks and notes can still be added (for example "bill your own dispatch fee") |
| Sending messages | The app writes the message and you send it yourself, then press "I sent it". Nothing is sent by the app |
| Reminders | Shown on the load and on the Dashboard while the app is open. There are no phone or email alerts yet |

## 7. Sources

- FMCSA broker / dispatch guidance: https://regulations.justia.com/regulations/fedreg/2023/06/16/2023-13080.html
- FMCSA hours of service: https://www.fmcsa.dot.gov/regulations/hours-service/summary-hours-service-regulations
- FMCSA insurance filing: https://www.fmcsa.dot.gov/registration/insurance-filing-requirements
- Carrier calls: https://www.idispatchhub.com/cold-calling-success/ , https://trusinvatechsolutions.com/blogs/how-to-get-your-first-truck-dispatching-client-usa , https://otrucking.com/resources/guides/dispatch-services-new-trucking-companies/
- Broker questions: https://lane-math.pages.dev/learn/broker-questions-to-ask-before-booking-freight/
- Rate confirmation and double brokering: https://www.freightwaves.com/news/5-red-flags-on-a-rate-confirmation-sheet-you-should-never-ignore , https://truckdispatchexperts.com/resources/double-brokering-protection/
- Load steps: https://www.freightwaves.com/news/building-a-load-review-checklist-that-prevents-mistakes , https://support.trucklogics.com/art/13655/how-to-add-check-calls-for-a-dispatch-in-trucklogics
- HERE: https://www.here.com/get-started/pricing , https://docs.here.com/routing/docs/routing-v8-truck-routing , https://docs.here.com/traffic-api/docs/how-to-request-incident-data
- Weather: https://www.weather.gov/documentation/services-web-api
- State 511 formats: https://511.alaska.gov/help/endpoint/event , https://511.idaho.gov/help/endpoint/winterroads
