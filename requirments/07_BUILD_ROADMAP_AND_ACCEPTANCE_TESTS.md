# 07 — Build Roadmap and Acceptance Tests

## 1. Build approach

Build in small, testable increments. Do not try to implement every feature at once. The goal of the first useful release is that a dispatcher can onboard a carrier, create a load using Module 1, dispatch the driver, track pickup/delivery, collect the documents and monitor invoice payment.

## 2. Phase 0 — Inspect and preserve existing Module 1

Tasks:
- Inspect existing repository and identify its framework, routes, components, styles and current calculator logic.
- Identify all current fields in the Load Booking Assistant.
- Document current formulas and limitations.
- Create a separate development branch.
- Back up the current working version.
- Do not redesign or replace Module 1 before documenting it.
- Create an integration adapter/data-transfer mapping from its fields to the Load entity.

Deliverable: architecture note + field mapping + before/after screenshot + confirmation the original module still works.

## 3. Phase 1 — Foundation

Build:
- Authentication.
- Organization and user roles.
- Carrier profiles.
- Trucks/trailers.
- Drivers.
- Broker profiles.
- Secure document storage.
- Audit log.

Acceptance criteria:
- User can create a carrier, truck, driver and broker.
- A truck belongs to one carrier and has its own capacity/specifications.
- Carrier-specific documents are not visible to unrelated users.
- Sensitive documents cannot be opened by a user without permission.
- Authority/insurance checks can be marked with source/date/reviewer and are not auto-certified.

## 4. Phase 2 — Load workflow using existing Module 1

Build:
- New load from Module 1.
- Load list and Load Workspace.
- Stops and route miles.
- Carrier approval record.
- Broker setup checklist.
- Rate confirmation upload/review/versioning.
- Booked status gate.
- Driver dispatch sheet generation and acknowledgement.

Acceptance criteria:
- Data entered in Module 1 becomes a load without retyping.
- A load cannot be marked `Booked` unless assigned to a carrier/truck, carrier approval is recorded and rate confirmation is reviewed (or an approved documented exception exists).
- A changed rate or stop creates a new load version and triggers reapproval.
- Driver sheet contains the latest approved stops and timing.

## 5. Phase 3 — Active dispatch and tracking

Build:
- Driver status updates.
- Stop arrival/departure event timeline.
- Check-call reminders.
- ETA and source tracking.
- Delay and breakdown exceptions.
- Driver sheet mobile view.
- POD/BOL/photo upload.

Acceptance criteria:
- Dispatcher can update a load from en route pickup to delivered.
- Each event records who reported it, when, source and location if available.
- Missed check-call and appointment alerts show on dashboard.
- Tracking outage does not invent a location; dispatcher can switch to manual check calls.
- Driver can upload a document to the assigned load only (future driver portal).

## 6. Phase 4 — Billing and payment

Build:
- Invoice number generator.
- Invoice creation from load rate components.
- Required paperwork checklist.
- Invoice package export.
- Submission log.
- Due date and payment status.
- Short-pay/deduction exception.

Acceptance criteria:
- Invoice number unique per carrier.
- Invoice calculations separate linehaul, confirmed accessorials and reimbursements.
- Lumper reimbursement is not counted as linehaul revenue.
- Invoice cannot be `Ready to submit` if required POD/BOL or broker-specific documents are missing, unless authorized override with reason.
- Partial payment shows remaining balance.

## 7. Phase 5 — Operational intelligence and integrations

Possible work:
- Official FMCSA data verification support.
- Email parsing for broker RC/POD messages.
- Route/mileage/ETA provider.
- Email/SMS notifications.
- Official load-board APIs if available and licensed.
- Tracking/ELD integration where supported and authorized by carrier.
- Accounting/factoring integration.
- Analytics by truck, carrier, dispatcher, broker and lane.

Do not start this phase until core manual workflows are stable and the relevant API access is confirmed.

## 8. Required test scenarios

### Carrier and setup
1. Carrier has all required setup information: can move to Ready after human verification.
2. MC/authority not active or unknown: carrier remains blocked/needs review.
3. COI expired: show warning and block only where the relevant requirement calls for valid coverage.
4. Broker requires a different insurance limit or additional insured wording: broker-specific checklist catches the gap.
5. Carrier uses factoring: payment recipient and NOA are stored and visible only to authorized users.
6. Bank/pay-to change arrives by email: system requires independent verification and approval.

### Booking
7. Load is unavailable: cannot book.
8. Wrong trailer/equipment: compatibility warning.
9. Weight exceeds carrier-confirmed payload: block or require authorized carrier/safety review; never mark pass.
10. Dimensions missing: show Unknown and require broker confirmation where needed.
11. Pickup time conflicts with driver availability: show scheduling warning.
12. Carrier rejects load: status becomes Carrier Rejected and no booking occurs.
13. Rate changes after approval: new version and reapproval required.
14. Broker sends incorrect RC: mark discrepancy and request correction.
15. Broker packet is incomplete: keep broker setup pending.
16. Same truck is already assigned to overlapping loads: prevent double assignment.

### Pickup and transit
17. Driver late to pickup: open delay exception and log ETA/notifications.
18. Facility closed: capture arrival and contact attempts; create external-response task.
19. Unexpected lumper: require approval, amount and receipt workflow.
20. Freight weight/dimensions differ: open exception; do not continue on assumptions.
21. Freight damaged or short at pickup: capture evidence and notify.
22. Driver reports insufficient HOS: stop assignment continuation and require carrier-confirmed plan.
23. Breakdown: mark load at risk, driver/truck status updates and notification task.
24. Tracking API fails: switch to manual status and show source.
25. Broker changes delivery: new load version, approval and driver-sheet revision.

### Delivery and billing
26. Receiver refuses delivery: exception state; no normal closeout.
27. POD not received: `Delivered / POD pending` remains visible.
28. POD image unreadable: document `Needs replacement`.
29. Damage at delivery: preserve receiver notation/photos and alert carrier.
30. Detention approved: capture timestamps, written approval and revised rate confirmation.
31. Detention requested but not approved: do not include as confirmed revenue.
32. Lumper receipt missing: reimbursement not marked verified.
33. Invoice submitted: record sent time and submission channel.
34. Payment short: create dispute and calculate remaining balance.
35. Payment arrives to factor: mark according to remittance proof, not just driver verbal confirmation.
36. Duplicate invoice number: block duplicate.
37. Load closed: no silent edits; reopening requires reason and audit log.

## 9. Definition of done for first production release

- One load can be followed from broker call to payment reconciliation.
- One load page contains every important detail, task, event, communication and document.
- No critical stage can be skipped without an authorized override.
- The system handles multiple carriers, drivers and trucks without mixing their records.
- All key times have correct local timezone display.
- Sensitive records are access-controlled.
- All high-priority exception types have a defined workflow.
- Load and invoice records can be exported.
- Backups and recovery have been tested.
- A dispatcher can use the product during a live shift without needing a separate spreadsheet for normal process tracking.
