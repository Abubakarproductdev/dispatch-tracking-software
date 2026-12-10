# Load Booking Assistant — Front-End App Specification

## 1. Product goal

Build a fast, simple, front-end-only web app that a truck dispatcher can use while speaking to a U.S. freight broker.

The dispatcher should not need to remember every question. The app should show a fixed checklist, allow fast checkbox/toggle entry, and provide small text or number fields only where the broker's answer is specific (weight, dimensions, rate, dates, miles, addresses, etc.).

The app must support different truck types, including box/straight trucks and semi-trucks (dry van, reefer, flatbed, etc.). The selected truck profile should control which equipment questions are shown.

**Primary use:** desktop browser during a live broker phone call.

**Secondary use:** responsive mobile/tablet layout.

## 2. Important product rules

1. Do not claim that the app knows the true current market rate from city names alone.
2. The first version is front-end only. No server, user accounts, broker login, DAT login, Truckstop login, or automatic load-board scraping.
3. Market rates must be entered manually from the user's licensed DAT/Truckstop tools, unless a future official, permitted API integration is added.
4. Mileage must be entered from DAT, a route tool, or another trusted source. Do not guess mileage from city names.
5. Keep the carrier's operating target separate from the market-rate benchmark.
6. Lumper payments and other reimbursements are not carrier revenue. Display them separately and do not count them toward the basic linehaul rate unless the broker confirms they are additional payment to the carrier.
7. The calculator is a decision aid, not automatic approval. It must always show: **Carrier approval required before booking**.
8. Never automatically book a load, sign a rate confirmation, send a broker email, or contact a broker.
9. Do not store sensitive documents, bank details, passwords, MC portal credentials, or insurance files in browser storage.
10. Use clear English and familiar labels. Show a short explanation beside technical terms when needed.

## 3. Main screen layout

### Header
- App name: `LoadCall Desk` (working name; easy to change).
- Current date/time display optional.
- Button: `New Load`.
- Button: `Saved Loads`.
- Button: `Truck Profiles`.
- Button: `Export`.

### Top strip: select the carrier/truck
- Carrier/client dropdown.
- Truck dropdown.
- Show saved truck summary: equipment, length, max payload, home/base city, liftgate, pallet jack, straps/tarps, reefer temperature range if relevant.
- Show a clear warning if the selected load's equipment, weight, dimensions, or required accessories do not match the saved truck profile.

### Main work area
Use four numbered sections or tabs, all accessible without losing entered data:
1. Broker & Load
2. Freight & Stops
3. Requirements & Extra Charges
4. Rate Calculator & Booking Check

Use large tap targets, keyboard-friendly controls, and minimal scrolling. Keep the most-used fields visible first; put rare/conditional details under `More details` accordions.

## 4. Section 1 — Broker & Load

### Broker details
- Broker company name (text; required before booking).
- Broker contact name (text).
- Broker phone number (text).
- Broker email (text).
- Broker MC number / broker ID (text; if provided).
- Load ID / reference number (text).
- Broker company verified? (checkbox).
- Verification source/date (small text/date field).
- Button/link placeholder: `Open FMCSA company search` (open official FMCSA/Motus company lookup in a new tab; do not claim this performs automatic verification).

### First questions to ask
Display as checklist:
- Is the load still available?
- Is the posted pickup date/time still correct?
- Is the posted delivery date/time still correct?
- Is this the correct equipment for our truck?
- Is the posted rate still available?

### Load basics
- Load type: Full / Partial / LTL / Not sure.
- Equipment required: Box/Straight Truck / Dry Van / Reefer / Flatbed / Step Deck / Power Only / Sprinter/Cargo Van / Other.
- Required length (feet).
- Temperature range (only show for reefer).
- Hazmat? Yes / No / Unknown.
- High-value or special cargo? Yes / No / Unknown.

## 5. Section 2 — Freight & Stops

### Freight details
- Commodity/product (text).
- Total weight (numeric, pounds).
- Number of pallets (numeric).
- Number of pieces (numeric).
- Freight dimensions: length, width, height (inches; allow adding multiple item dimensions or select `dimensions not provided`).
- Stackable? Yes / No / Unknown.
- Palletized? Yes / No / Unknown.
- Shrink-wrapped/secured? Yes / No / Unknown.
- Any special handling/instructions? (notes).
- Freight photo/document received? (checkbox only; no file storage required in v1).

### Route and stop details
Allow one pickup and one delivery by default, with an `Add stop` control for additional pickups/deliveries.

For every stop capture:
- Stop type: Pickup / Delivery.
- Facility/company name.
- Full street address.
- City, state, ZIP.
- Contact name and phone (optional).
- Date.
- Start time and end time.
- Time zone (default to stop's local time zone, but user can edit).
- Appointment required? Yes / No.
- Appointment confirmed? Yes / No / Pending.
- First come, first served (FCFS)? Yes / No.
- Live load/unload / Drop trailer / Driver unload / Other.
- Reference / PO / pickup number (text).
- Facility notes (text).

### Route miles
- Current truck location (city/state/ZIP).
- Deadhead to pickup (empty miles).
- Loaded miles (sum of loaded route legs; enter from DAT or trusted route source).
- Empty miles after final delivery (to home/base/next planned location).
- Optional extra repositioning miles.
- Mileage source: DAT / Maps / Broker / Other.
- Mileage checked date/time.

Show calculated:
- Total truck miles = deadhead to pickup + loaded miles + empty/reposition miles.
- Loaded miles separately.
- Deadhead miles separately.

Do not call these exact until the dispatcher has entered or confirmed the route mileage.

## 6. Section 3 — Requirements & Extra Charges

### Loading/unloading checklist
- Loading dock available? Yes / No / Unknown.
- Unloading dock available? Yes / No / Unknown.
- Liftgate required? Yes / No / Unknown.
- Pallet jack required? Yes / No / Unknown.
- Driver assist required? Yes / No / Unknown.
- Driver must load or unload? Yes / No / Unknown.
- Straps/load bars required? Yes / No / Unknown.
- Tarps/chains/edge protectors required? Show only for relevant equipment, especially flatbed.
- Seal required? Yes / No / Unknown.
- Pallet exchange required? Yes / No / Unknown.
- Washout/clean trailer required? Yes / No / Unknown.
- Special PPE/site rules? (notes).

### Lumper fee
Show a dedicated panel:
- Lumper fee expected? Yes / No / Unknown.
- Estimated amount ($).
- Who pays first? Carrier/Driver / Broker / Shipper/Receiver / Other / Unknown.
- Will broker reimburse the full amount? Yes / No / Partial / Unknown.
- Is broker approval/code needed before paying? Yes / No / Unknown.
- Is receipt required? Yes / No / Unknown.
- Reimbursement process / limits (notes).

Display a warning: `Do not assume a lumper fee is included in the load rate. Confirm who pays, the amount/limit, approval method, and receipt requirement. Keep reimbursement separate from linehaul revenue.`

### Accessorials / extra charges
For each item use: Applies? Yes / No / Unknown; amount/rate; condition/notes.
- Detention: free time, payment per hour, when clock starts, proof required.
- Layover: amount and qualifying condition.
- TONU (truck ordered, not used): amount and qualifying condition.
- Extra stop / stop-off: amount per stop.
- Driver assist / driver unload: amount.
- Redelivery / re-delivery: amount and approval.
- Sorting / restacking / pallet exchange: amount or terms.
- Tarping / securement / chains: amount where applicable.
- Other agreed charge: name and amount.

Important: mark an accessorial as `Confirmed in writing` only after it appears in the broker's written rate confirmation or other written agreement.

### Tracking and communications
- Tracking app required? Yes / No / Unknown.
- Name of app (e.g. MacroPoint, FourKites, Trucker Tools, other).
- ELD connection required? Yes / No / Unknown.
- Check-call frequency (pickup / en route / delivery / every X hours / other).
- Arrival/departure updates required? Yes / No / Unknown.
- Photo POD / BOL required? Yes / No / Unknown.
- Other instructions (notes).

## 7. Section 4 — Rate Calculator

### Input fields
- Broker's offered base rate ($).
- Is the rate all-in? Yes / No / Unknown.
- Linehaul ($) (optional if broken out).
- Fuel surcharge ($) (optional if broken out).
- Confirmed additional carrier pay ($) (only charges guaranteed to be paid to carrier; exclude pass-through reimbursements).
- Lumper reimbursement ($) displayed separately; do not add it to carrier revenue by default.
- Market low rate per loaded mile ($/mile), manual input.
- Market average rate per loaded mile ($/mile), manual input.
- Market high rate per loaded mile ($/mile), manual input.
- Market source: DAT / Truckstop / Other.
- Market data checked date/time.
- Carrier's minimum target revenue per total truck mile ($/mile), saved in truck profile and editable per load.
- Optional operating cost per mile ($/mile), saved in truck profile.
- Optional fixed trip expenses ($): tolls, parking, etc.
- Optional desired operating margin (%).
- Negotiation buffer (%), editable setting; default may be 5% but must be clearly marked as a user setting, not a market rule.

### Calculations
Definitions:
- `total_miles = deadhead_to_pickup + loaded_miles + empty_after_delivery + extra_reposition_miles`
- `carrier_revenue = broker_base_rate + confirmed_additional_carrier_pay`
- Do not include conditional detention/layover/TONU, unapproved charges, or lumper reimbursements in carrier_revenue.
- `effective_rate_all_miles = carrier_revenue / total_miles` (if total_miles > 0)
- `rate_per_loaded_mile = carrier_revenue / loaded_miles` (if loaded_miles > 0)
- `carrier_target_floor = total_miles * carrier_minimum_target_revenue_per_total_mile`
- If cost and margin are entered: `cost_based_floor = (total_miles * operating_cost_per_mile + fixed_trip_expenses) / (1 - desired_margin_percent)` where margin is entered as a decimal less than 1.
- `minimum_rate_to_accept = max(carrier_target_floor, cost_based_floor when available)`.
- `market_reference_total = market_average_rate_per_loaded_mile * loaded_miles` when market average is entered.
- `recommended_opening_ask = max(minimum_rate_to_accept, market_reference_total when available) * (1 + negotiation_buffer_percent)`.
- `offer_gap = carrier_revenue - minimum_rate_to_accept`.

### Results to display prominently
1. Broker offer (confirmed base + guaranteed pay).
2. Total truck miles.
3. Rate per loaded mile.
4. Effective rate per all truck miles, including deadhead.
5. Carrier target floor / estimated cost floor.
6. Market low / average / high reference (when entered).
7. Suggested opening ask.
8. Minimum target amount (do not go below without carrier approval).
9. Difference between offer and floor.
10. Result label:
   - `Below target — negotiate or reject`
   - `Meets target — review other conditions`
   - `Above target — still complete all checks`

Add an explanation beside the output: `Market reference is a guide, not a guaranteed rate. The carrier's actual costs, equipment, timing, deadhead and route requirements matter.`

### Pricing logic safeguards
- Never auto-fill a universal rate per mile for all truck types.
- Store a separate carrier target for each truck profile.
- Compare market rates only for the same or genuinely comparable equipment type and lane.
- Clearly label market rate data as manually entered and show its source and timestamp.
- If market rate is blank, say `No market benchmark entered`; do not invent one.
- If total miles or carrier target is missing, do not show a suggested minimum as if reliable.
- Use USD currency and allow cents.
- Exclude lumper pass-through/reimbursement from the main rate calculation unless the user deliberately records a confirmed additional carrier payment.

## 8. Booking approval checklist

A final panel titled `Before booking — all must be checked`:
- Load is still available.
- Truck/equipment matches load.
- Weight and dimensions fit the truck's stated capacity.
- Commodity is allowed and compatible.
- Pickup and delivery addresses, dates, appointment times and time zones are confirmed.
- All stops are entered.
- Loading/unloading and special equipment requirements are confirmed.
- Lumper and accessorial payment terms are clear.
- Broker identity and authority have been checked using a trusted source.
- Broker-carrier setup/packet is complete if required.
- Carrier/owner has approved this exact load and rate.
- Rate confirmation has been received.
- Rate confirmation matches agreed rate, carrier legal name, MC, load ID, stops, times, equipment, weight, accessorials and payment terms.

Show a strong status:
- `NOT READY — missing information` if critical fields/checks are missing.
- `READY FOR CARRIER APPROVAL` if all broker details have been entered but carrier approval is not checked.
- `APPROVED BY CARRIER — verify signed rate confirmation` only when approval is checked.

Do not show a `Booked` status automatically. The dispatcher manually marks the load booked only after the authorized carrier accepts and the required confirmation process is complete.

## 9. Dynamic broker call script

Generate a call script from the entered details. Example:

"Hi, this is [dispatcher name], calling on behalf of [carrier name]. I'm calling about load [load ID] from [origin] to [destination]. Is it still available? I have a few questions about the freight, pickup and delivery times, equipment, and payment."

Buttons:
- Copy opening script.
- Copy missing questions only.
- Copy load summary.
- Copy negotiation ask.

The `missing questions` button should use unanswered required fields and produce a short list the dispatcher can read to the broker. Do not make the dispatcher read questions whose answers are already filled.

## 10. Truck Profiles

Allow saving multiple truck profiles locally:
- Client/carrier name (short label).
- Equipment category.
- Truck/trailer length.
- Interior length, width, height (where relevant).
- Maximum payload as supplied by carrier.
- GVWR (where supplied).
- Liftgate and liftgate capacity.
- Pallet jack.
- Number of pallets / floor space if known.
- Straps/load bars/tarps/chains/securement tools.
- Reefer temperature range, if relevant.
- Hazmat capability, if relevant and verified.
- Base/home location.
- Maximum work radius / preferred lanes.
- Return-home requirement and deadline, if any.
- Carrier minimum gross revenue per total truck mile.
- Operating cost per mile (optional).

Show compatibility warnings only. Do not claim to certify legal weight, axle, route, or regulatory compliance.

## 11. Saved loads and local data

Front-end-only storage using browser LocalStorage or IndexedDB:
- Save/load drafts.
- Save truck profiles.
- Save recent load-call notes.
- Export a load summary as CSV or JSON.
- Print a clean load sheet.
- Clear all local data option.

Show a visible note: `Data is saved in this browser on this device. It is not backed up to an online account.`

Do not store bank account numbers, passwords, full insurance documents, W-9 attachments, or private carrier portal credentials.

## 12. Visual and interaction design

- Professional, restrained dispatch-console design.
- Light/dark mode optional.
- Neutral background, high contrast text, one accent color.
- Large readable numbers in the rate calculator.
- Green/amber/red statuses, but never color alone; always show text labels.
- Use cards and collapsible sections, not a long unbroken form.
- Keyboard navigation: Tab moves in logical call order; Enter should not accidentally submit or book anything.
- Numeric fields should open numeric keypad on mobile.
- Inline validation; no modal for every field.
- Auto-save draft after changes.
- Responsive desktop-first layout with a compact mobile view.

## 13. Technical constraints

- Front-end only.
- Use the integrator's existing stack if a project exists; inspect before changing it.
- No backend or database in v1.
- No API keys/secrets in client code.
- No scraping of DAT, Truckstop, broker portals, or restricted websites.
- Do not claim live rates, geocoded mileage, broker authority status, or truck eligibility unless a permitted verified API integration is added later.
- Keep calculation logic in pure, testable functions.
- Add tests for all rate formulas and edge cases (zero miles, missing target, lumper reimbursement exclusion, multi-stop miles, negative/invalid inputs, margin >= 100%).

## 14. Acceptance tests

The app is complete only when these tests pass:
1. Dispatcher can select a saved 24-foot box truck and see its profile details.
2. Dispatcher can select a 53-foot dry van and see different relevant equipment questions.
3. Dispatcher can record a load with one pickup and one delivery.
4. Dispatcher can add multiple stops and enter each stop's address/date/time/time zone.
5. Dispatcher can enter weight, dimensions, commodity, pallet count and special requirements.
6. Dispatcher can record lumper amount, who pays, reimbursement and receipt requirements.
7. Dispatcher can record detention, layover, TONU and extra-stop terms.
8. Dispatcher can enter deadhead-to-pickup, loaded and post-delivery miles and see total miles.
9. Dispatcher can enter a broker offer and see both loaded-mile and all-mile rates.
10. Dispatcher can enter a DAT/Truckstop benchmark manually and see it clearly labeled with source/date.
11. Calculator excludes lumper pass-through and unconfirmed charges from carrier revenue.
12. Suggested ask and minimum floor update immediately when inputs change.
13. Missing critical information is identified before booking.
14. Dynamic call script and load summary copy correctly.
15. Drafts and truck profiles persist after refresh in the same browser.
16. Export/print works.
17. No control books a load, sends an email, signs a document, or contacts a broker.

## 15. Recommended build order

1. Inspect the existing code/project and report its stack before editing.
2. Build the main load-call form and local draft saving.
3. Build truck profiles and equipment-specific warnings.
4. Build the rate calculator with tested formulas.
5. Build dynamic call script, missing-question prompts and copy buttons.
6. Build the final booking checklist and status rules.
7. Test all acceptance tests.
8. Provide a short README explaining how to run the app and how to change target rates.

## 16. Reference material used for the workflow

These references support the field names and workflow. They are not a substitute for the carrier's broker agreement or professional compliance advice.

- DAT One — Understanding load details: https://one.support.dat.com/6-search-loads-4ef778b5/understanding-load-details-5a156463
- DAT One — Load details overview: https://one.support.dat.com/1-dat-one-mobile-fe2c6d65/search-loads-0ee63fa3/load-details-overview-5123903c
- DAT One — Rate Calculator and deadhead miles: https://one.support.dat.com/6-search-loads-4ef778b5/use-the-rate-calculator-in-dat-one-web-1f1f0f0e
- DAT One — Rate negotiation and average lane rate: https://one.support.dat.com/9-resources-52e74931/how-to-negotiate-the-best-price-for-a-load-6dea2fce
- Truckstop — Rate Insights: https://truckstop.com/product/rate-insights/
- Truckstop — Rate Insights API description: https://developer.truckstop.com/reference/rate-insights-v3
- FMCSA — Licensing and Insurance / company lookup: https://li-public.fmcsa.dot.gov/LIVIEW/pkg_menu.prc_menu
- FMCSA — Company authority search guidance: https://www.fmcsa.dot.gov/registration/ask-fmcsa?topic=23021
- Rate confirmation checklist: https://www.actiontms.com/resources/guides/rate-confirmation-checklist

