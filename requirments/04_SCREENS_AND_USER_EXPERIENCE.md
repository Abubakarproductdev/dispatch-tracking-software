# 04 — Screens and User Experience

## 1. Overall interface

The system should feel like a focused operations desk, not a complicated enterprise TMS. Use a clean desktop-first layout, compact tables, clear status pills, strong search and a right-side `Next action` panel. On mobile, prioritize the driver sheet, stop details, call buttons, event updates and document upload.

### Persistent layout
- Left navigation: Dashboard, Loads, Dispatch Board, Carriers, Drivers, Equipment, Brokers, Documents, Invoices, Exceptions, Reports, Settings.
- Top bar: global search, `New Load`, notifications, current user.
- Each page: one primary action, filters and a clear empty state.
- Every load view: status, assigned carrier/truck/driver, next action, timeline and documents.

## 2. Dashboard

### Top KPI cards
- Active loads.
- Pickups today.
- Deliveries today.
- Loads at risk.
- PODs missing.
- Invoices overdue.

### Work queues
- `Needs my action` — approval, broker packet, RC correction, driver acknowledgement, missing documents.
- `Waiting on broker` — packet approval, written rate confirmation, revised RC, detention approval.
- `Waiting on driver` — location update, pickup confirmation, POD, receipt.
- `At risk` — appointment/ETA conflict, breakdown, tracking missed, driver/HOS not confirmed.
- `Billing` — delivered but not invoiced, invoice submitted, unpaid, short-paid.

Every row should show carrier, driver, load ID, route, current stage, next deadline and assigned dispatcher.

## 3. Loads list

Columns:
- Internal load ID / broker ID.
- Carrier.
- Truck / driver.
- Origin → destination.
- Pickup appointment.
- Delivery appointment.
- Status.
- Gross rate.
- Total truck miles / effective RPM if available.
- Next task / due time.
- Exception indicator.

Allow saved filters such as `My active loads`, `Pickup today`, `POD missing`, `Invoice overdue`, `Anmol - box truck`, `Billa - semi`.

## 4. Load Workspace (most important screen)

Use one workspace with tabs or anchored sections, not many separate pages.

### Header strip
- Load ID and broker ID.
- Large status label.
- Carrier, truck and driver.
- Current stage and progress.
- Next action with owner and due time.
- Actions: `Add update`, `Open driver sheet`, `Upload document`, `Create exception`.

### Suggested layout

**Left / main column**
1. Route and stops timeline.
2. Load and freight details.
3. Rate summary.
4. Pickup/delivery status.
5. Exceptions.
6. Documents.
7. Communications / activity history.

**Right / side panel**
- Next required checklist.
- Key contacts with one-click call/email/copy.
- Appointment countdowns.
- Driver last update and ETA.
- Missing documents and warnings.

### Load checklist behaviour
- Show `Required now`, `Required later`, `Waiting on external party`, `Not applicable`.
- Checkboxes should be tied to a user and timestamp.
- A task can be auto-completed only by a clear event, e.g. upload document, but should not be considered `Verified` until someone reviews it if review is required.
- Do not auto-complete carrier approval merely because a dispatcher clicked a box.
- A supervisor can override a gate only with permission and a required reason.

## 5. Dispatch Board

A board grouped by load status:
- Draft / evaluating.
- Waiting for carrier approval.
- Broker setup / RC pending.
- Booked / pre-pickup.
- En route pickup.
- At pickup / loading.
- In transit.
- At delivery / unloading.
- Delivered / documents pending.
- Invoiced / payment pending.
- Closed.

Cards show truck, driver, carrier, route, next appointment, last update and exception marker. Dragging between columns must not bypass required workflow gates. A drag can request a transition; the server validates and asks for missing information.

## 6. Carrier profile

Tabs:
- Overview.
- Authority & insurance.
- Documents.
- Trucks & trailers.
- Drivers.
- Broker relationships.
- Dispatch agreement.
- Loads and performance.
- Activity log.

Overview should show a clear operational readiness state, not a broad legal-compliance badge. Example: `Dispatch setup: Ready` with separate unresolved items listed.

## 7. Driver profile

- Contact details and preferred update method.
- Assigned carrier and truck.
- Availability status.
- Next assignment.
- Carrier-confirmed credential statuses/expiry dates.
- Recent trip and exception history.
- Secure document area with limited access.

Never show one driver's personal documents to other drivers or unrelated carriers.

## 8. Truck and trailer profile

- Equipment summary and compatibility data.
- Payload, dimensions and equipment.
- Availability calendar.
- Current load and next available time.
- Maintenance/out-of-service flag.
- Relevant document reminders.
- Load history.

When evaluating a load, show a compatibility panel:
- Weight: Pass / Fail / Unknown.
- Dimensions: Pass / Fail / Unknown.
- Equipment: Pass / Fail / Unknown.
- Special tools: Pass / Fail / Unknown.
- Temperature/hazmat/tanker: Pass / Fail / Unknown / Not applicable.

The app must not label a load safe/legal just because dimensions fit. Physical and legal suitability remains for carrier/driver confirmation.

## 9. Broker profile

- Broker contact information.
- Authority verification date/source.
- Setup status.
- Packet checklist and documents submitted.
- Payment terms/quick pay.
- Factoring/payment notes.
- Rate confirmation history.
- Broker-specific instructions.

## 10. Driver Dispatch Sheet screen

Buttons:
- Preview.
- Print / Export PDF.
- Send to driver (email/text integration later, manual copy/link in MVP).
- Mark acknowledged.
- Create revised version.

Display a warning if the sheet is older than the current rate confirmation/stop information. Revisions should have version number, generated time and change summary.

## 11. Tracking screen

For MVP, manual tracking is enough:
- Add check call.
- Driver status quick buttons.
- Current location (typed or map link).
- ETA and its source.
- Last check-call time.
- Next check-call due time.
- Tracking app name/status.

Future version may connect official tracking APIs with carrier consent. Never display a fabricated live location. Show `Manual driver update`, `Tracking provider`, `ELD`, or `Not updated` as the source.

## 12. Document center

- Filter by document type, carrier, driver, truck, broker, load, invoice and expiry.
- Preview PDF/images.
- Upload a new version.
- Mark reviewed/verified with user/date.
- Download or share through expiring links with role checks.
- Display missing/expired/superseded warnings.

## 13. Invoices and payments

Invoice board columns:
- Draft.
- Missing documents.
- Ready to submit.
- Submitted.
- Received / under review.
- Approved.
- Partial / disputed.
- Paid.
- Overdue.

Invoice detail shows expected amount vs paid amount, itemized accessorials, document package, submitted date, due-date basis and follow-up timeline.

## 14. Exceptions center

Show priority, load, type, assigned owner, next action, opened time and time since last update. Provide filters by active, critical, waiting on carrier, waiting on broker and closed.

## 15. Forms and interaction rules

- Use autosave for draft data with visible saved indicator.
- Use keyboard shortcuts for live calls (e.g. Tab through fields, Enter saves only where safe).
- Keep number inputs numeric and units visible (`lb`, `in`, `mi`, `$`).
- Provide dropdown values with `Unknown` and `Not applicable` where meaningful.
- Confirm destructive actions.
- Do not make a red/green indicator the only communication of status.
- Avoid long unstructured notes for key data. Add structured fields plus an optional notes box.
