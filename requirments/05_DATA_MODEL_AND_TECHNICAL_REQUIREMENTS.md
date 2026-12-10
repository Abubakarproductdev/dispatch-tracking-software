# 05 — Data Model and Technical Requirements

## 1. Architecture recommendation

Build a real multi-user web application, not a browser-only calculator, because the team needs shared records, secure document storage, audit history and updates from multiple dispatchers.

Suggested shape (technology can be selected by the developer after inspecting the existing repository):
- Front end: React / Next.js or the existing established framework.
- Backend: authenticated API or server actions with a clearly defined service layer.
- Database: relational database such as PostgreSQL.
- File storage: private object storage with encryption and short-lived signed URLs.
- Authentication: secure session-based authentication; MFA for owner/admin and users with sensitive document access.
- Notifications: in-app first; email/SMS integrations later.
- Hosting: managed hosting with backups, logs and a staging environment.

Do not change the current technology stack simply because another stack is fashionable. Inspect the current app and choose the smallest reliable upgrade path.

## 2. Main entities

### Organization / Dispatch Company
Owns the workspace, users, settings, invoice templates and dispatch agreements.

### User
Fields: name, email, role, active state, MFA state, assigned carriers, last login. A user can only see records permitted by role and assignment.

### Carrier
Legal company information, USDOT/MC, authority state, insurance records, factoring details, agreements, readiness status and contacts.

### CarrierDocument
Carrier ID, type, secure object key, filename, issue/expiry date, status, verification notes, uploader, verified-by and version.

### Driver
Carrier ID, name, contacts, availability, assigned truck, carrier-confirmed document statuses and expiry dates.

### DriverCredential / DriverComplianceReference
Credential type, state/class/endorsement, number only if needed, expiry, carrier verification date and status. Restrict access. Do not store drug test results as routine dispatch data.

### Vehicle / Truck
Carrier ID, unit, vehicle type, registration identifiers, GVWR, payload, dimensions, features, status and maintenance/inspection reminders.

### Trailer / Equipment
Carrier ID, unit, type, dimensions, special features, capability limits and status.

### Broker
Company details, identifiers, authority verification reference/date, contacts, payment terms, setup status and notes.

### BrokerCarrierSetup
Broker ID + Carrier ID, packet checklist, submitted documents, agreement version, submission date, approval status and payment setup notes.

### Load
Internal ID, broker ID, carrier ID, truck ID, driver ID, dispatcher ID, status, version, source, freight details, rate details, miles, appointments, tracking configuration and timestamps.

### LoadStop
Load ID, sequence, type, address, contact, appointment window, timezone, references, instructions and event timestamps.

### RateComponent
Load ID, type, amount, currency, confirmed status, approved-by, written-evidence reference and billable notes.

### CarrierApproval
Load ID + version, approver, decision, amount/terms approved, time, method and evidence.

### RateConfirmation
Load ID, document version, received date, signed/approved by, reviewed-by, discrepancy status and superseded reference.

### DriverDispatchSheet
Load ID, version, generated time, file reference, sent time, acknowledgement time and change summary.

### LoadEvent
Load ID, event type, timestamp, timezone, location, source, created-by, note and attachment. Append-only for critical events.

### Document
Owner type + owner ID, document category, file pointer, dates, status, version, access classification, audit metadata.

### Communication
Load ID / Carrier ID / Broker ID, channel, direction, participants, timestamp, summary, attachment and follow-up task. Do not store call recordings unless lawful and consented.

### Exception
Load ID, category, severity, description, owner, status, next action, due time, notifications, evidence and resolution.

### Invoice
Carrier ID, Load ID(s) if multiple allowed, invoice number, line items, totals, due-date rule, payment recipient, status and attachments.

### Payment / Remittance
Invoice ID, paid amount, date, reference, payer, bank/remittance source, deductions and remaining balance.

### Task / Reminder
Entity link, type, due time, assigned user, state, completion evidence and escalation rule.

### AuditLog
Actor, timestamp, object type/id, action, before/after values, reason and source session. Do not allow ordinary users to edit audit history.

## 3. Relationships / data rules

- A carrier can have multiple drivers and multiple pieces of equipment.
- A driver belongs to one active carrier at a time, subject to controlled history if they change carriers.
- A truck or trailer cannot be assigned to incompatible simultaneous loads.
- Every booked load must have one specific carrier and one operational truck assigned. A second driver/truck may be added only for a valid team or swap workflow with history.
- A load can have multiple stops and multiple versions.
- A load has many documents, events, communications, tasks and exceptions.
- An invoice belongs to a carrier and one or more loads only if the carrier/broker billing practice permits consolidated invoices.
- Document owner and permissions must be explicit. A load document may be visible to its assigned carrier/driver only when allowed.

## 4. Status state machine

### Carrier status
`Lead` → `Information needed` → `Verification pending` → `Ready` → `Active`.
Alternate states: `Blocked`, `Inactive`, `Suspended`, `Archived`.

### Load status
Suggested normal path:
1. `Draft / broker call`
2. `Details captured`
3. `Evaluating`
4. `Waiting for carrier approval`
5. `Carrier approved`
6. `Broker setup pending` (only when needed)
7. `Waiting for rate confirmation`
8. `Rate confirmation review`
9. `Booked`
10. `Driver sheet sent`
11. `Pre-pickup confirmed`
12. `En route to pickup`
13. `At pickup`
14. `Loading`
15. `Loaded / departed`
16. `In transit`
17. `At delivery`
18. `Unloading`
19. `Delivered / POD pending`
20. `Documents complete`
21. `Invoice ready`
22. `Invoice submitted`
23. `Payment pending`
24. `Paid`
25. `Closed`

Exceptional states: `On hold`, `Cancelled`, `Broker cancelled`, `Carrier rejected`, `Exception open`, `Disputed`, `Written off`.

A status transition should be validated by the backend. UI drag-and-drop must never bypass server-side gates.

## 5. Versioning rules

Create a new load version when a material item changes:
- Carrier/truck assignment.
- Rate or pay structure.
- Pickup/delivery location or time.
- Number/order of stops.
- Weight/commodity/equipment or special requirements.
- Driver instructions that affect safe or successful execution.

Retain prior versions of the broker RC and driver sheet. Show a concise `What changed` summary. Reapproval must be requested if the change affects the carrier's decision.

## 6. Event and time rules

- Store event timestamps in UTC.
- Save local timezone per stop using IANA zone identifiers where possible.
- Display appointment times in the facility's local timezone and also allow the user to reveal UTC.
- Preserve the original time reported by driver/tracking provider and record its source.
- Do not replace an earlier ETA; keep ETA history.
- Use event types such as `Driver dispatched`, `Departed for pickup`, `Arrived pickup`, `Checked in`, `Loading started`, `Loaded`, `Departed pickup`, `Check call`, `Delay reported`, `Arrived delivery`, `Unloading started`, `Delivered`, `POD uploaded`, `Invoice submitted`, `Payment received`.

## 7. Notifications and reminders

Configurable rules:
- Carrier or broker packet still incomplete after a chosen number of hours/days.
- Rate confirmation not received after verbal agreement.
- Pickup appointment approaching and driver not en route.
- Driver has not checked in by appointment time.
- Check call overdue.
- ETA predicts missed appointment.
- Driver reports breakdown or other critical event.
- Delivery complete but POD missing.
- Lumper/accessorial receipt missing.
- Invoice not submitted after delivery.
- Invoice due soon or overdue.
- COI, licence, registration, annual inspection or state permit approaching expiry.

For MVP, notifications can be in-app. Email/SMS should be optional and configurable; do not spam drivers or brokers.

## 8. Security and privacy

- Enforce role-based access and carrier-level data separation.
- Encrypt in transit and at rest.
- Store files in private storage; use expiring signed URLs.
- Use MFA for privileged accounts.
- Do not expose public document URLs.
- Do not store bank-account numbers, full voided checks or W-9 tax ID values in plain text or local browser storage.
- Restrict W-9, voided check/ACH and driver identity files to owner/admin or approved billing/operations users.
- Log views/downloads of highly sensitive documents where feasible.
- Use virus/malware scanning for uploads.
- Back up database and files and test recovery.
- Define retention and deletion rules with legal/accounting advice.
- Never store load-board or email passwords in this system. Use official OAuth/API flows only where supported.

## 9. Integration policy

### MVP manual mode
- Dispatcher enters information from DAT/Truckstop or broker calls.
- Mileage, market-rate benchmark, tracking updates and authority checks record source/time.
- User uploads broker documents and driver photos/POD.

### Future integrations (only through permitted official APIs/agreements)
- DAT / Truckstop load board data or rate data.
- FMCSA public data / Licensing & Insurance verification.
- Email inbox parsing for rate confirmations and broker messages.
- E-signature if carrier authorizes and legally appropriate.
- SMS/voice/WhatsApp notifications where the carrier and driver agree.
- Mapping / route miles / ETA provider.
- Telematics, ELD or tracking platforms with carrier consent.
- Accounting/factoring integrations.

Do not automate login or scrape a paid third-party website in a way that violates its terms. Never claim an integration is real until credentials, permissions and API tests work.

## 10. Reliability and usability

- Autosave drafts and show saved state.
- Handle network loss without losing unsaved updates; queue retry safely.
- Prevent duplicate load creation from double clicks.
- Use unique internal IDs and unique invoice numbers per carrier.
- Validate amounts, units, dates and phone numbers.
- Support PDFs, JPG/PNG and common office formats with a configurable upload limit.
- Keep searchable audit history.
- Add export of load summary, driver sheet, invoice package and reports.
- Provide accessible keyboard operation and readable contrast.
