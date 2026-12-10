# Dispatch Operations Software — Specification Package

**Prepared:** 10 December 2026  
**Purpose:** A build-ready product and workflow specification for a small U.S. trucking dispatch service.  
**Existing asset:** The first module, the Load Booking Assistant, already exists as a front-end prototype. This package defines the wider software around it.

## Read these files in order

1. `00_PRODUCT_REQUIREMENTS.md` — product vision, users, modules and core rules.
2. `01_END_TO_END_WORKFLOW.md` — the complete journey from carrier onboarding to payment and load closure.
3. `02_RECORDS_AND_DOCUMENTS.md` — carrier, driver, truck, broker and load information; document definitions; driver dispatch sheet.
4. `03_EXCEPTIONS_AND_EDGE_CASES.md` — what the system should do when normal operations fail or change.
5. `04_SCREENS_AND_USER_EXPERIENCE.md` — navigation, dashboards, load workspace and checklists.
6. `05_DATA_MODEL_AND_TECHNICAL_REQUIREMENTS.md` — records, relationships, security, integrations and technical behaviour.
7. `06_COMPLIANCE_GUARDRAILS.md` — regulatory topics the product must track carefully without pretending to replace the carrier's compliance programme.
8. `07_BUILD_ROADMAP_AND_ACCEPTANCE_TESTS.md` — development stages, priorities and test cases.
9. `08_RESEARCH_REFERENCES.md` — external sources reviewed for this specification.

## Instructions for Gemini / the developer

- Read every file before proposing architecture or writing code.
- Treat the existing Load Booking Assistant as **Module 1**. Inspect its actual source code and current fields before changing anything. Preserve its working behaviour and visual design unless a change is explicitly approved.
- Do not build a brand-new load form that duplicates Module 1. Integrate its data into the Load Operations workflow.
- Build a workflow and record system, not just a collection of forms. Every load must have one visible status, a task checklist, a chronological activity timeline and a document area.
- Use the carrier's legal entity and authority details for every load. A load must be assigned to a specific carrier and truck before it can be booked.
- Never invent a missing field, rate, mileage, ETA, legal requirement or document status. Missing data must be displayed as `Unknown`, `Not provided` or `Needs review`.
- Use conditional checklists. Do not demand hazmat, tanker, reefer, liftgate, lumper or other documents/features if they do not apply to that carrier and load.
- A dispatcher can prepare, recommend and coordinate. The carrier/authorized person makes carrier-side decisions and approvals. The software must not autonomously accept loads, sign agreements, sign rate confirmations, change banking details or make legal/compliance decisions.
- Store all timestamps in UTC and show the local time at the stop's location. Keep the original time zone with every appointment.
- Log every important change: who changed it, what changed, when, and why.
- Do not use browser `localStorage` for W-9s, bank details, insurance documents, driver IDs, or other sensitive records.
- Do not scrape DAT, Truckstop, Amazon Relay or other paid/closed systems. Use a permitted API or manual entry unless the account owner has approved a supported integration.
- Implement in small stages. Demonstrate each stage, run the acceptance tests, and wait for owner approval before moving to live data, external integrations or production deployment.

## Product boundary

The product is a dispatch operations management system for a dispatch team representing U.S. motor carriers. It is not automatically a freight broker system, carrier safety management system, ELD, accounting ledger, legal compliance service or load board. It may store references, evidence and reminders for those areas, but the carrier remains responsible for the regulated operation.

## Scope note

No software specification can safely list every possible event in U.S. trucking. This package covers common workflows and high-impact exceptions and requires a configurable exception system so new cases can be added without rebuilding the product.


---

# Prompt to Give Gemini — Build the Dispatch Operations Software

You are the lead product engineer for a U.S. trucking dispatch operations application.

I have already built the first front-end module: a Load Booking Assistant. It is used while calling brokers to capture load details and calculate rates. Do not replace it or rebuild it from scratch. Your job is to inspect the existing code, preserve its current working behaviour, and expand it into a complete dispatch operations system.

## Read the specifications first

Read every Markdown file in this folder. Start with `README.md`, then `00_PRODUCT_REQUIREMENTS.md` through `08_RESEARCH_REFERENCES.md`. Treat `MASTER_SPEC_COMBINED.md` as the combined reference.

## Required working method

1. Inspect the entire existing repository before editing.
2. Identify the current framework, pages, components, styling, data structures and Load Booking Assistant fields/calculations.
3. Create a separate feature branch or safe copy. Never modify the only working version.
4. Produce a short architecture and implementation plan, including how the current Load Booking Assistant will create a new load record.
5. Map every existing Module 1 field to the data model. Do not ask the user to re-enter the same information.
6. Implement one phase at a time, following `07_BUILD_ROADMAP_AND_ACCEPTANCE_TESTS.md`.
7. After each phase, run the relevant tests and report: files changed, features completed, tests passed/failed, known limitations and next phase.
8. Do not proceed to external APIs, live carrier files, email/SMS, load-board automation or production deployment without explicit approval.

## Product requirements that must not be ignored

- Every load has one workspace, one status, a task checklist, an event timeline, communications and documents.
- A load must be assigned to a specific carrier and truck before it can be booked.
- The carrier's approval must be recorded for the exact load version and rate.
- Material changes to the rate, stops, time, cargo or equipment must create a new version and trigger re-approval.
- The broker's rate confirmation must be reviewed and stored before the load is marked booked, unless an authorized and documented exception is approved.
- Generate a versioned Driver Dispatch Sheet from the booked load.
- Track pickup, loading, transit, delivery, POD, invoice and payment.
- Support multiple pickups/deliveries and stop-level appointments.
- Include exception workflows such as delays, breakdowns, facility closed, refused freight, cargo damage, lumper, detention, layover, TONU, missing POD, tracking failure and short payment.
- Keep lumper reimbursements separate from carrier freight revenue unless the broker explicitly confirms it as additional carrier pay.
- Store appointment timestamps with the facility's local time zone.
- Every important change must have an audit record.
- Use role-based access and private secure file storage for W-9, bank/voided-check, insurance and driver records.
- The software is an operations tool, not an ELD, legal compliance service or official carrier safety-management system.
- Do not present tanker endorsement as a carrier permit; it is a driver CDL endorsement where applicable. Do not call the DOT drug/alcohol programme a universal "drug permit".
- Do not automate load booking, signing, carrier approval or payment-detail changes.
- Do not scrape paid load boards or store load-board passwords. Use official permitted APIs only after access is verified.

## First implementation milestone

Build only the foundation around the existing module:

- Authentication and user roles.
- Carrier records.
- Truck/trailer records.
- Driver records.
- Broker records.
- Secure document metadata/storage.
- Load creation from Module 1.
- Load list and a basic Load Workspace.
- Status checklist and audit timeline.

Do not try to build every feature in one pass. Make the first milestone stable and demonstrate it before moving to dispatch tracking and billing.

## Design direction

Keep the product simple and operational. It should help a dispatcher avoid missing a step during a live shift. Prefer a clear next-action panel, concise checklists, quick status buttons, strong search, a load timeline and document readiness indicators. Avoid overdesigned dashboards, unnecessary animation, dense forms and complicated navigation.

## Communication format

Before coding, provide:
- Existing app summary.
- Existing Module 1 fields and calculations found.
- Proposed data mapping.
- Proposed build phases.
- Any requirements that cannot be implemented without missing information.

Do not invent unsupported requirements. Record uncertainties as open questions, but continue with safe defaults where possible.


---

# 00 — Product Requirements

## 1. Product vision

Build a simple, reliable dispatch operations workspace that guides the team through every load from first broker conversation to final payment. It should make the next action obvious, prevent avoidable missed steps, keep documents together, and create a reliable record of what happened.

**Working product name:** Dispatch Desk (rename later).

**Primary outcome:** At any moment, the owner should be able to open a load and answer:
- What stage is this load at?
- What must happen next?
- Who owns the next action?
- What is late or missing?
- Where is the driver and what is the latest confirmed status?
- Are all required documents present?
- Has the carrier been paid?

## 2. Product principles

1. **One load = one workspace.** All details, stops, documents, calls, messages, approvals, exceptions and payment records live under one load ID.
2. **Next action first.** Show the next required task prominently instead of forcing users to remember the process.
3. **Conditional, not universal.** Show only the questions and documents relevant to the equipment, commodity, route and carrier.
4. **No silent assumptions.** Use `Unknown`, `Not confirmed`, `Not applicable` and `Needs review` rather than treating blank fields as complete.
5. **Carrier approval is a gate.** No booking or commitment without a recorded carrier approval for that exact load and rate.
6. **Every change leaves a trace.** Never silently overwrite a confirmed rate, address, appointment or instruction.
7. **Fast during a live call.** The existing Load Booking Assistant remains the quick data-entry surface. The wider application handles the lifecycle after the call.
8. **Desktop-first, mobile-friendly.** Dispatchers mainly work on desktop; drivers may use a mobile link or future driver view.
9. **Human-controlled.** The system can remind, calculate, draft and flag. It must not automatically book freight, sign documents or send unapproved commitments.
10. **Plain language.** Prefer `Pickup time` over obscure labels. Add a short tooltip for industry terms.

## 3. Main users and permissions

### Owner / Admin
- Manage users, carriers, trucks, drivers, broker profiles, settings and templates.
- See all loads, money, documents and performance.
- Approve overrides, reopen loads and manage permissions.

### Dispatcher
- Access assigned carriers and loads.
- Enter load details, speak with brokers, prepare carrier packets, create driver sheets, update statuses and upload documents.
- Cannot alter banking instructions, approve their own high-risk overrides, or change company-wide legal details without permission.

### Operations Supervisor (optional at first)
- Review loads, exceptions, rate confirmations and missing documents.
- Assign work and approve defined overrides.

### Billing / Accounts role (optional)
- Access invoice packages, payment terms, invoices and payment status.
- Does not need access to all driver identity files or bank records.

### Carrier contact / Owner-operator (future portal)
- Review a proposed load, approve or reject it, view assigned loads and upload documents.
- Cannot see another carrier's information.

### Driver (future lightweight mobile view)
- See only their assigned trip sheet, stop details, broker/facility contact information and required updates.
- Submit arrival/departure events, photos, BOL/POD and receipts.
- Cannot view other drivers, carrier financials or dispatch company records.

## 4. Main navigation

1. **Dashboard** — today's work, urgent tasks, delays, upcoming appointments and invoices.
2. **Loads** — all loads, saved searches, statuses and load workspace.
3. **Dispatch Board** — active trucks and loads in a visual workflow board.
4. **Carriers** — company records, authority checks, documents and agreements.
5. **Drivers** — driver contacts, assigned trucks and carrier-confirmed document status.
6. **Trucks & Trailers** — equipment profiles, capacities, features and availability.
7. **Brokers** — broker contacts, onboarding status, packet history and notes.
8. **Documents** — searchable document library with links back to the relevant carrier, driver, truck, broker or load.
9. **Invoices & Payments** — invoice generation, submission, due dates, short-pay and payment reconciliation.
10. **Exceptions** — active problems needing action.
11. **Reports** — load counts, gross carrier revenue, RPM, empty miles, on-time performance, unpaid invoices and accessorial recovery.
12. **Settings** — users, permissions, templates, alert rules, invoice numbering and integrations.

## 5. Core modules

### Module 1 — Load Booking Assistant (existing)
The existing front-end call form captures broker and load facts, handling needs, stops, offered rate, mileage and target-rate calculations. Inspect the actual existing implementation before changing it.

**Integration requirement:** When the dispatcher selects `Save to Load Operations`, create a draft load record and transfer all entered data into the Load Workspace. Keep the quick-call interface usable without requiring the dispatcher to complete every downstream field while speaking to the broker.

### Module 2 — Carrier onboarding and readiness
- Carrier company profile.
- Authority and insurance verification status.
- W-9, COI, broker agreements and payment/factoring details.
- Carrier-dispatch agreement and dispatch-agent appointment.
- Review and expiration reminders.
- Status: Lead → Information Needed → Verification Pending → Ready → Active / Blocked / Inactive.

### Module 3 — Drivers and equipment
- Driver records, contacts, assigned truck and carrier-confirmed readiness.
- Truck and trailer profiles with actual dimensions, GVWR, payload, equipment and restrictions.
- Availability and out-of-service status.
- Document due dates and renewal reminders.

### Module 4 — Broker onboarding
- Broker profile and contacts.
- Broker authority verification reference and date.
- Carrier packet requirements by broker.
- Packet submission and approval state.
- Payment terms, quick-pay rules, factoring instructions and preferred document-submission method.

### Module 5 — Load workspace and workflow
- Status and next-action checklist.
- Stops and appointment calendar.
- Driver dispatch sheet.
- Rate confirmation review and approval.
- Communication log and event timeline.
- Tracking and exception handling.

### Module 6 — Documents
- Upload, tag, preview and download documents.
- Required/optional/not-applicable status per document type.
- Version history; never delete a confirmed original silently.
- Each document belongs to a carrier, driver, truck, broker, load or invoice.

### Module 7 — Delivery, invoicing and payment
- POD and BOL completeness checks.
- Invoice number and invoice package creation.
- Broker or factoring submission record.
- Due date and payment status.
- Short payment, deduction and collection follow-up.

### Module 8 — Exceptions and alerts
- Late pickup/delivery, breakdown, accident, refused freight, damage, detention, lumper, rate change, broker cancellation, tracking failure, paperwork failure and other incidents.
- Each exception has owner, severity, next action, due time, communication history and close reason.

## 6. Dashboard requirements

Dashboard must show:
- Loads needing carrier approval.
- Loads waiting for broker packet approval.
- Rate confirmations waiting for review.
- Pickups due in the next 2, 4 and 12 hours.
- Loads with no recent driver update.
- Drivers at pickup / delivery.
- Loads delayed or at risk.
- Loads delivered but missing POD/BOL.
- Invoice packages not submitted.
- Invoices due soon or overdue.
- Carrier, driver or equipment records approaching expiry.

Use clear urgency levels: `Critical`, `Action needed`, `Waiting for someone else`, `On track`, `Complete`. Avoid color alone; include text and icons.

## 7. Search and filters

Global search should find by:
- Load number / broker load ID.
- Carrier name, MC or USDOT number.
- Driver name or phone.
- Truck number / plate.
- Broker name or contact.
- Invoice number.
- Pickup/delivery city, state or ZIP.

Load filters: carrier, truck, dispatcher, equipment, status, pickup date, delivery date, broker, origin, destination, exception state and invoice state.

## 8. What the product must not do in its first release

- It must not be an ELD or calculate legal HOS compliance as an authoritative source.
- It must not replace carrier driver qualification, drug/alcohol testing, maintenance or safety programmes.
- It must not claim that a carrier is legally compliant solely because an uploaded PDF exists.
- It must not scrape paid load boards or store their passwords.
- It must not automatically accept loads, sign rate confirmations or commit the carrier to a load.
- It must not make dispatch services function as an unlicensed broker through unallocated freight or load allocation among carriers.
- It must not move carrier revenue into the dispatch company's bank account as part of load settlement unless a separate lawful and contractually reviewed arrangement exists.


---

# 01 — End-to-End Dispatch Workflow

This is the normal workflow for a brokered truckload handled for a specific carrier. Some brokers change the order of onboarding and confirmation steps. The software must allow controlled variations while preserving the required checks.

## A. Carrier onboarding (once per carrier; update when details change)

### Step A1 — Create carrier profile
Capture:
- Legal company name and DBA, if any.
- Company address, operations email and phone.
- USDOT number and MC/docket number, where applicable.
- Type of authority/operation and states served.
- Factoring company and notice of assignment (NOA), if used.
- Main owner/operations contact and after-hours emergency contact.
- Dispatch agreement and the specific services the dispatch company is authorized to perform.

### Step A2 — Collect documents / references
- W-9.
- Certificate of Insurance (COI) and coverage details/expiry.
- Authority information and verification record.
- BOC-3 status/reference where applicable; it is an FMCSA process-agent filing, not a substitute for active authority.
- Carrier's own payment instructions or factoring/NOA details, handled securely.
- Carrier-dispatch agreement.
- State permits or registrations if required for the carrier's operation.

Not every document is universally required by every broker or for every carrier. The application should mark each item as `Required by this broker`, `Required for this operation`, `Optional`, `Expired`, `Missing` or `Not applicable`.

### Step A3 — Verify authority and insurance
- Check official FMCSA Licensing & Insurance records where applicable.
- Record source, date/time checked, result and person who checked it.
- Confirm legal name/DBA/MC details match the submitted W-9 and insurance records.
- Do not rely only on an image or paper copy of an authority certificate. FMCSA identifies its Licensing & Insurance system as the authoritative source for whether interstate operating authority has been issued.
- Do not change carrier state to `Ready` when authority or insurance is unresolved.

### Step A4 — Set carrier readiness
Required outcome:
- `Ready to dispatch` — required checks completed for the carrier's operation.
- `Needs information` — missing information.
- `Blocked` — authority, insurance, carrier contract or another required item is unresolved.

The system records a review result; it does not provide a legal compliance certification.

## B. Driver and truck readiness (per driver / truck / trailer)

### Step B1 — Driver profile
Capture driver's name, phone, email if used, home/base area, carrier, assigned truck, preferred communication method and emergency contact if the carrier chooses to store it.

Track carrier-confirmed status and expiry dates for applicable credentials:
- Driver licence / CDL class and state.
- Endorsements (hazmat, tanker, doubles/triples) only when relevant.
- Medical qualification status / medical examiner certificate expiry where applicable.
- Driver qualification file status (carrier confirms; do not treat dispatch software as the official DQF).
- Clearinghouse and drug/alcohol programme status for applicable CDL operations (store a minimum status/reference rather than sensitive test details).
- Orientation/site requirements where needed.

### Step B2 — Equipment profile
Separate power unit and trailer/straight truck records where applicable.

Capture:
- Truck/tractor type, year, make, model, unit number, plate/state and VIN only if required.
- Trailer type, length, inside dimensions, door dimensions, GVWR/registered weight and actual payload capacity as confirmed by carrier.
- Reefer capability and temperature range if applicable.
- Box truck liftgate type/capacity, pallet jack, E-track, straps, ramp, dock height and interior measurements.
- Flatbed dimensions, tarps, straps, chains, edge protectors and securement equipment.
- Tanker type/specification and applicable cleaning/certification needs if relevant.
- Truck/trailer restrictions, commodity exclusions and home-time requirements.
- Annual inspection/registration/insurance/maintenance reminder dates as carrier-provided records.

### Step B3 — Availability status
Use: `Available`, `Assigned to load`, `En route`, `At pickup`, `Loaded`, `At delivery`, `Unavailable`, `Maintenance`, `Out of service`.
Do not assign a second active load to an unavailable truck unless the owner/supervisor explicitly permits it and the operation is feasible.

## C. Load sourcing and broker call (Module 1)

### Step C1 — Start new load
- Select carrier and exact truck before treating an offer as actionable.
- Select load board/source (DAT, Truckstop, direct broker email/phone, other).
- Enter posting ID/load ID, broker name and contact.
- Record when the posting was seen and when availability was reconfirmed.

### Step C2 — Broker call / initial details
Capture the fields already defined in the Load Booking Assistant:
- Load still available.
- Origin, destination and every known stop.
- Pickup and delivery dates/times and time zone.
- Equipment and length.
- Commodity, weight, pieces/pallets and dimensions.
- Temperature, hazmat, high-value or special handling where applicable.
- Live load/unload, drop, driver assist, liftgate, pallet jack, straps/tarps, seal and pallet exchange requirements.
- Accessorial terms: detention, layover, TONU, extra stop, lumper, driver unload, redelivery, tarp/securement and other fees.
- Tracking/check-call expectations.
- Offered linehaul, fuel surcharge, total rate, pay terms and rate type (all-in or itemized).

### Step C3 — Evaluate load
- Confirm equipment and payload/dimension compatibility with selected truck.
- Calculate deadhead to pickup, loaded miles and empty/reposition miles after delivery.
- Compare effective rate across total truck miles and rate per loaded mile.
- Compare market benchmark only when the dispatcher has a current, comparable source and records the source/time.
- Confirm driver availability, home-time needs and carrier's available HOS from the carrier/driver's current ELD or authoritative records.
- Check destination suitability and likely repositioning, if known.
- Mark each fact `Confirmed`, `Unconfirmed` or `Not applicable`.

### Step C4 — Present load to carrier
Send carrier the load summary:
- Broker and load ID.
- Full route and stops.
- Equipment, commodity, weight and dimensions.
- Pickup/delivery schedule.
- Total miles / deadhead / loaded miles.
- Offered rate and effective RPM.
- Extra fees and conditions.
- Known risks or unknown details.

Record `Approved`, `Rejected` or `Needs clarification`, who approved it, time, method, and the exact approved rate and key conditions. Carrier approval applies only to that load version. If a material term changes, approval is required again.

## D. Broker setup and load booking

### Step D1 — Broker/carrier onboarding
If this carrier has not worked with this broker before:
- Request the broker's carrier setup packet and instructions.
- Confirm which documents are required.
- Check broker-carrier agreement and any terms that require carrier review.
- Submit W-9, COI, authority details and other broker-required documents using the broker's approved channel.
- Record submission date, recipient, portal/email and response.
- Do not send bank details by ordinary email if a secure portal or verified process is available.
- Record whether broker setup was approved, rejected or still pending.

A broker's packet may include a broker-carrier agreement, W-9, insurance proof, operating authority details, carrier profile and payment/factoring information. Requirements differ by brokerage.

### Step D2 — Agree rate and obtain rate confirmation
- Confirm load still available and rate has not changed.
- Confirm the broker is dealing with the correct carrier legal entity and authority.
- Obtain the rate confirmation (RC) or equivalent written tender.
- Review every page and attachment.
- Compare the RC against the carrier-approved load: rate, stops, addresses, dates, appointment times, equipment, weight/commodity, special instructions, accessorials, tracking, cancellation terms and payment terms.
- If something is wrong, request correction before signing/accepting.
- If broker changes any material detail after approval, update the load version and obtain carrier approval again.
- Record who approved/signs the RC. Do not let a dispatcher sign beyond authority granted in writing.

### Step D3 — Mark as booked
Load can move to `Booked` only when:
- A specific carrier and truck are assigned.
- Carrier approval is recorded.
- Broker has accepted/confirmed the carrier and load.
- Written RC/tender is saved and reviewed.
- Critical contradictions are resolved.

If a broker has a documented alternative process, record why the normal item is absent and require supervisor approval.

## E. Create and send driver dispatch sheet

Generate the driver sheet from the booked load. It is an operational instruction sheet, not a standard government form.

It should include:
- Carrier company and dispatcher contact.
- Driver name and phone.
- Truck/unit and trailer details.
- Broker name, contact, phone, email and load ID.
- Pickup and delivery addresses, map links and stop sequence.
- Appointment date/time and time zone for each stop.
- Shipper/receiver contact and check-in instructions.
- Commodity, pieces/pallets, weight and dimensions if known.
- Equipment/handling requirements: liftgate, pallet jack, driver assist, straps, tarps, seal, temperature, PPE, etc.
- Pickup numbers, PO numbers, BOL numbers, delivery references and seal instructions.
- Rate confirmation copy or reference (do not expose carrier-only financial terms to driver unless carrier wants them shown).
- Tracking app / ELD / check-call instructions.
- Required status updates and photo requirements.
- Detention free time and who to call before the driver leaves a facility.
- Lumper or other approved expense instructions.
- Emergency/after-hours dispatcher and carrier contact.
- Reminder to call dispatch immediately if the facility details, freight, time, weight, condition or instructions differ.

Dispatcher must confirm the driver received and understood the sheet. Record sent/acknowledged timestamp.

## F. Pre-pickup readiness

Checklist before driver departs for pickup:
- Driver and truck confirmed available.
- Current location and ETA known.
- Driver/carrier confirms legal HOS and driving availability; use actual ELD/records and do not rely on a guessed number.
- Truck/equipment matches load requirements.
- Driver knows exact pickup and appointment details.
- Broker/facility contact information is available.
- Broker has supplied pickup number/reference.
- Special equipment, PPE, temperature, seal or securement requirements are known.
- Tracking/check-call method is agreed.
- RC and dispatch sheet have been sent.
- No unresolved rate, equipment or stop discrepancy.

If driver cannot meet the appointment or HOS, stop and contact the carrier/broker to agree a new plan. Do not encourage a driver to violate driving/rest rules.

## G. Pickup

### Step G1 — En route to pickup
Record departure/ETA updates and any delay.

### Step G2 — Arrived at pickup
Capture:
- Arrival time (facility local time).
- GPS/location or driver-reported location (source must be labelled).
- Check-in completed.
- Appointment/reference used.

Start detention timer only using the agreed RC/broker terms. Preserve arrival proof.

### Step G3 — Loading
Capture:
- Loading start/end time.
- Actual pieces/pallets/weight if supplied.
- BOL received and photo/upload.
- Seal number if applicable.
- Actual freight condition and any shortage/damage/discrepancy.
- Scale ticket / weight ticket if applicable.
- Driver confirms cargo and securement checks were completed as required.

The software records evidence; the carrier/driver is responsible for physical inspection and securement.

### Step G4 — Depart pickup
Record departure time, loaded status, BOL attachment, seal and next stop. Recalculate ETA using a route source or driver/dispatcher estimate and label it correctly.

## H. In-transit tracking

Track each leg and stop. A load may have multiple delivery stops and intermediate pickups.

Standard updates:
- Departed pickup.
- In transit / check call.
- Delay / exception.
- Arrived next stop.
- Departed stop.
- Arrived final delivery.

For every update record time, location, reported by, method (driver call, tracking app, ELD, manual), note and attachment if relevant.

Dispatcher actions:
- Monitor required tracking app when one is specified.
- Follow check-call frequency in the RC.
- Compare ETA with appointment and HOS.
- Notify broker/carrier early if a delay may affect an appointment.
- Keep a record of broker instructions and approvals.

## I. Delivery

### Step I1 — Arrival at receiver
Record arrival, location and time; start detention clock per agreed terms.

### Step I2 — Unloading
Record unloading start/end, lumper requirement/payment if any, pallet exchange, damage/shortage/overage, rejected freight or receiver notes.

### Step I3 — Obtain POD
- Get the receiver-signed POD or signed BOL/delivery receipt.
- Check signature/name, date/time, stop details and legibility.
- If there is a shortage, damage, rejected freight or other exception, record it truthfully on the delivery paperwork and notify carrier/broker immediately.
- Upload photos and supporting documents.
- Do not edit, fabricate or backdate a delivery record.

### Step I4 — Mark delivered
Only mark `Delivered` after driver confirms unloading/delivery is complete. Use `POD missing` as a separate status or task when the physical delivery is complete but proof has not been received.

## J. Documents and billing package

Create a document checklist for the broker/factor's required submission method. Typical package:
- Carrier invoice (with unique invoice number).
- Rate confirmation / agreed rate document.
- Signed POD or BOL/delivery receipt.
- Lumper receipt and proof of payment, if applicable.
- Scale ticket, pallet receipt, washout receipt or other agreed evidence, if applicable.
- Detention/layover/TONU/extra-stop approval and revised RC/email, if applicable.
- Other broker-specific forms.

Record invoice recipient, submission channel, date/time, confirmation/portal number and next follow-up date.

## K. Payment and load closure

- Record invoice number, gross linehaul, approved additional pay, deductions and reimbursable expenses separately.
- Record whether payment is owed to carrier directly or assigned to factoring company under a valid notice/arrangement.
- Record payment terms from the broker agreement/RC (do not assume standard net days).
- Calculate due date from the agreed terms and the correct trigger (e.g., receipt of complete paperwork) where stated.
- Track submitted, received, under review, approved, partial, disputed, paid or overdue.
- Match received amount and remittance reference to invoice.
- If short-paid, open a payment exception and attach deduction/remittance details.
- Close load only when delivery documentation and invoice/payment process are complete or an approved close reason is recorded.

## L. Final closeout summary
Show:
- Total gross carrier pay.
- Confirmed accessorials paid.
- Reimbursements separately.
- All truck miles and loaded miles.
- Deadhead miles.
- Effective rate per total mile and loaded-mile rate.
- Actual transit/pickup/delivery timestamps.
- On-time performance.
- Documents complete/missing.
- Invoice and payment status.
- Exceptions and their resolution.


---

# 02 — Records, Fields and Documents

## 1. Keep document categories separate

The product must not put every PDF into one generic `Carrier Documents` folder. Use these categories:

1. Carrier/company records.
2. Driver records.
3. Truck/trailer/equipment records.
4. Broker profile and broker-specific carrier setup packet.
5. Load/shipment documents.
6. Invoice and payment records.
7. Exception evidence.

Every uploaded item must have an owner record, document type, issue date if known, expiry date if relevant, uploaded-by user, upload timestamp, verification status and notes.

## 2. Carrier/company profile

### Core fields
- Legal company name.
- DBA/trade name.
- Business entity type and state of registration.
- Business address.
- Main email and telephone.
- Owner/authorized contact.
- USDOT number.
- MC/docket number, if applicable.
- Authority type and status.
- Interstate/intrastate operating scope.
- Factoring company and factoring contact, if applicable.
- Notice of Assignment (NOA) record, if applicable.
- Preferred payment method reference.
- Dispatch agreement start/end/status.
- Dispatch agent authorization scope.

### Company documents and verification
| Item | How software should treat it |
|---|---|
| USDOT number | Identifier to verify; not simply a file-upload checkbox. Store verification source and date. |
| MC/docket number | Identifier/authority reference where applicable; verify current status using authoritative FMCSA records. |
| Certificate of Insurance (COI) | Upload/record coverages, named insured, policy/expiry and broker-specific requirements. COI alone does not prove every filing/status. |
| W-9 | Sensitive tax document. Restrict access. May be required by broker/factor. |
| BOC-3 | Track status/reference where applicable. It designates process agents; it is not the MC authority itself. |
| Carrier-dispatch agreement | Signed contract defining appointment, scope, approval and fee. |
| Voided check / ACH form | Optional and highly sensitive; collect only where required for payment setup and store in secure restricted storage, not ordinary app fields. |
| Factoring NOA | Payment-direction document; must be matched to broker payment profile and confirmed with carrier/factor. |
| State permits/registrations | Conditional by state, operation and vehicle. Track only those relevant to carrier. |
| Broker-carrier agreement | Store separately under each broker relationship, not as a generic carrier document. |

Do not label the four identifiers/documents (`MC`, `USDOT`, COI, W-9) as a complete universal legal checklist. Broker requirements and regulatory requirements vary by authority type, vehicle, cargo and state. A voided check is not a universal federal requirement.

## 3. Driver profile

### Core operational fields
- Driver full name.
- Driver phone.
- Optional email.
- Carrier.
- Assigned truck/unit.
- Current availability.
- Preferred contact method.
- Emergency contact (optional and restricted).
- Dispatch notes and preferred home-time, if voluntarily provided.

### Driver credential/status tracker
Track only applicable items and expiry/review dates:
- Licence/CDL class, issuing state and expiry.
- Endorsements (Hazmat, Tanker, Doubles/Triples) where applicable.
- Medical qualification/certificate expiry where applicable.
- Driver Qualification File (DQF) checklist status as confirmed by carrier.
- Motor Vehicle Record (MVR) review date/status as confirmed by carrier.
- Drug/alcohol programme and Clearinghouse status for applicable CDL roles; do not store private test data unless a properly authorized compliance system requires it.
- Site-specific training/orientation status if required by the customer.

**Important distinction:** The tanker endorsement is a driver CDL endorsement, not a general carrier permit. Hazmat documents and driver endorsement/training are conditional on the specific hazardous-material operation. A dispatch app should not decide qualification from a simple checkbox.

## 4. Truck and trailer records

### Vehicle fields
- Unit number.
- Vehicle type (straight/box truck, tractor, van, etc.).
- Make, model, year.
- Plate/state; VIN optional and access controlled.
- GVWR/registered weight.
- Actual payload capacity confirmed by carrier.
- Dimensions and equipment details.
- Availability and maintenance/out-of-service state.
- Annual inspection and registration expiry/review dates.

### Trailer fields
- Trailer unit number.
- Type (dry van, reefer, flatbed, step deck, tanker, box truck cargo body, etc.).
- Length/inside dimensions/door dimensions.
- Reefer temperature capability, if applicable.
- Liftgate, pallet jack, ramps, straps, E-track, load bars, tarps, chains, edge protectors, seal, etc.
- Special capabilities/restrictions.

For box trucks, explicitly record whether `24 ft` or `26 ft` refers to the cargo box length or full vehicle length. Store inside height/width/length separately.

## 5. Broker profile

- Broker legal/business name.
- Broker MC/USDOT/authority reference where applicable.
- Main phone, email, portal URL and after-hours contact.
- Contacts and roles.
- Verification source/date/result.
- Payment terms and quick-pay options.
- Carrier packet requirements and submission channel.
- Broker-carrier agreement version/date.
- Tracking/check-call requirements.
- Notes about known onboarding restrictions or operational preferences.
- Internal warning notes supported by evidence; never create unsupported accusations or public blacklist claims.

## 6. Broker carrier packet

A broker may ask the carrier to complete its own setup packet. The packet may request:
- Signed broker-carrier agreement.
- W-9.
- Insurance proof/COI and specified endorsements.
- Authority/registration details.
- Carrier profile and contacts.
- Factoring company/NOA/payment details.
- Safety and equipment information.
- Broker-specific forms and portal acknowledgements.

The software should support a checklist per broker, not assume all brokers ask for the same documents. Record who completed and submitted it, when, and the approval response.

## 7. Load record — complete field set

### Identity and ownership
- Internal load ID.
- Broker load ID.
- Carrier.
- Assigned truck/trailer.
- Assigned driver.
- Assigned dispatcher.
- Load source (DAT, Truckstop, email, phone, direct tender, other).
- Created time and last-updated time.
- Status and priority.

### Freight
- Commodity description.
- Handling units, pallet count, piece count.
- Gross weight and unit.
- Dimensions per piece or overall dimensions, with unit.
- Stackable / non-stackable.
- Hazmat yes/no/unknown; UN/NA, class, packing group and shipping-paper reference only when applicable and entered from authoritative shipment documents.
- Temperature set point/range for reefer loads.
- High-value, seal, fragile, food-grade, odor-sensitive or special handling flags, when applicable.
- Loading/unloading equipment and driver-assist requirements.

### Stops
Allow multiple stops with sequence numbers. Each stop stores:
- Stop type: pickup, delivery, stop-off, cross-dock, scale, washout, other.
- Facility name.
- Full address, city, state, ZIP and country.
- Contact and phone.
- Appointment date/time, window and time zone.
- Appointment confirmation state.
- Reference / PO / pickup number / delivery number.
- Live load, live unload, drop, driver unload or other.
- Arrival, check-in, dock, loading/unloading start/end, departure events.
- Stop instructions and attachments.

### Rate and expenses
Store separate components rather than one ambiguous number:
- Linehaul.
- Fuel surcharge.
- Confirmed additional carrier pay.
- Stop-off / extra stop pay.
- Detention, layover, TONU or other approved accessorials.
- Reimbursable lumper, toll, scale or other expense (separate from linehaul revenue).
- Potential/unapproved charges (not counted as confirmed revenue).
- Broker payment terms.
- Carrier's minimum target and operating cost references.
- Loaded miles, deadhead to pickup, empty miles after delivery and reposition miles.
- Mileage source and timestamp.
- Market rate source and timestamp if entered manually.

## 8. Driver Sheet / Dispatch Sheet

`Driver sheet` usually means a dispatch instruction sheet created by the carrier or dispatcher. It is not one universal government document with a fixed federal template. Call it `Driver Dispatch Sheet` in the software.

Generate a PDF/print view with:

### Header
- Carrier name and dispatcher phone.
- Driver name and phone.
- Truck/unit and trailer.
- Load ID and broker load ID.
- Date generated and version.

### Load details
- Commodity, pieces/pallets, weight and dimensions.
- Equipment and temperature/seal instructions if relevant.
- Pickup and delivery stop order.
- Each stop's exact address, appointment date/time and time zone.
- Facility phone, contact and reference numbers.
- Broker contact details.

### Driver instructions
- Check-in instructions.
- Required app/tracking method and check-call schedule.
- Required photos and documents.
- Liftgate/pallet jack/driver-assist/securement/PPE instructions.
- Lumper and accessorial approval instructions.
- What to do if load details differ, the facility is closed, waiting time starts, freight is damaged, or the driver is delayed.
- After-hours carrier and dispatcher contact.

### Document links
- Rate confirmation reference/copy, if carrier authorizes it to be included.
- Pickup number, PO, BOL reference.
- Required document checklist.

The driver sheet must show the version and be regenerated if a stop, appointment, rate-related instruction or other material operating detail changes. Notify the driver of the new version and record acknowledgement.

## 9. Load documents

| Document | Source | Purpose / rule |
|---|---|---|
| Rate confirmation (RC) | Broker | Written load terms and compensation. Review against carrier-approved terms; store original and revisions. |
| Broker-carrier agreement | Broker + carrier | Sets ongoing commercial/legal terms; store by broker relationship. |
| Carrier packet | Broker's setup process | Carrier onboarding package; checklist varies by broker. |
| Driver dispatch sheet | Dispatch system | Operational instructions for the driver; version-controlled. |
| Bill of Lading (BOL) | Shipper / pickup facility | Shipment document; capture received copy and any exceptions recorded at pickup. |
| Pickup receipt / interchange receipt | Facility, when applicable | Evidence of pickup or equipment exchange. |
| Scale ticket | Scale, when applicable | Weight evidence; associate with load/stop. |
| Seal record | Shipper/driver, when applicable | Seal number and changes. |
| Proof of Delivery (POD) / signed BOL | Receiver | Evidence of delivery. Check legibility and exceptions. |
| Lumper receipt | Warehouse / unloading service | Evidence of unloading fee; store receipt and proof of payment/approval. |
| Detention / layover / TONU evidence | Facility, driver, broker | Time stamps, messages, authorization and revised RC where available. |
| Photos | Driver/facility | Evidence of freight condition, seal, loading, damage or exception. |
| Carrier invoice / freight bill | Carrier | Requests payment from broker/factor; unique invoice number. |
| Payment remittance | Broker/factor | Reconcile the amount received with invoice and deductions. |

## 10. Invoice and payment fields

- Carrier invoice number (unique per carrier/entity).
- Internal load ID and broker load ID.
- Invoice date.
- Bill-to legal entity and remittance address.
- Payment recipient: carrier or factoring company (based on valid agreement/NOA).
- Linehaul, confirmed accessorials, approved reimbursements and deductions as separate lines.
- Invoice total.
- Required attachments checklist.
- Submission method and timestamp.
- Broker portal/email confirmation.
- Payment terms, due-date rule and due date.
- Invoice status: Draft, Ready, Submitted, Received, Under Review, Approved, Partial, Disputed, Paid, Overdue, Written Off/Closed.
- Payment date, amount, payment reference and short-pay balance.

Do not assume that the invoice due date always begins on delivery. The relevant broker agreement or rate confirmation may make complete paperwork receipt the trigger. Store the exact terms.

## 11. Document status values

Use these values consistently:
- Not requested.
- Requested.
- Received.
- Needs review.
- Verified (with verifier and date).
- Rejected / unreadable.
- Expired.
- Superseded (keep previous version).
- Not applicable.

Never use a single checkbox called `Documents complete` without showing which documents were checked and by whom.


---

# 03 — Exceptions and Edge Cases

## 1. Exception-handling design

Every exception should create a record with:
- Exception ID and linked load/carrier/driver/stop.
- Category and severity.
- Time detected and who reported it.
- Current location / stop.
- What happened (plain-language description).
- Immediate safety/customer impact.
- Next action and assigned person.
- Who must be notified (carrier, driver, broker, shipper/receiver, safety contact, insurer as directed by carrier).
- Evidence required (photos, timestamps, messages, receipts, reports).
- Written approval/reference if the plan or rate changes.
- Resolution, cost/revenue impact and close time.

Do not let users close a critical exception without recording the resolution or an explicit `Escalated to carrier` / `Pending external response` state. The app is not an emergency response service. Safety emergencies must be handled through emergency services and the carrier's safety procedures.

## 2. Exception library

### A. Broker / booking exceptions

| Situation | Required software response |
|---|---|
| Load no longer available | Mark offer `Unavailable`; retain call notes; do not mark booked. Search another offer. |
| Broker changes rate after verbal agreement | Save new offer version; recalculate; obtain carrier approval again; require written RC reflecting final agreed terms. |
| Broker changes pickup/delivery, stops, dates or weight | Create a material-change alert; notify carrier; re-check truck/HOS/route fit; obtain carrier approval; store revised RC. |
| Broker packet rejected / setup pending | Keep load in `Broker setup pending`; show missing item/reason; no booking until broker accepts carrier under its process. |
| Broker refuses new authority | Record exact reason, source, date and required age/coverage; do not mark carrier illegal merely because this broker declined. Identify other eligible brokers only after checking their rules. |
| Broker identity/payment details suspicious | Pause. Verify broker and contact through independently obtained official contact details. Do not change payment instructions based only on an email. Escalate to owner. |
| Broker requests payment to an unfamiliar factoring/bank account | Pause and verify with carrier and factoring company through known contacts. Preserve old and new instructions with approval. |
| Broker asks dispatcher to sign or accept without carrier approval | Block action unless written authority and carrier approval exist; log the event. |
| Double-broker / re-broker warning | Stop and escalate to carrier/owner. Do not accept a load for a carrier then pass it to another carrier. |
| No written rate confirmation | Keep `Awaiting written confirmation`; do not move to `Booked` unless supervisor documents an approved alternative and policy permits it. |

### B. Pickup exceptions

| Situation | Required response |
|---|---|
| Driver running late to pickup | Capture reason, current location, revised ETA and appointment; notify carrier and broker before appointment is missed where possible; request written reschedule/approval. |
| Facility closed / no one available | Record arrival time, photos/call evidence and contact attempts; contact broker; wait for instructions; record TONU/layover terms if applicable. |
| Wrong pickup address or reference | Stop before loading; verify with broker; update stop and driver sheet version; carrier approval if material. |
| Load not ready | Start/record waiting time according to RC terms; capture check-in and release timestamps; request detention/layover approval as required. |
| Weight exceeds truck/payload/axle limits or differs from booking | Do not proceed on assumptions. Notify carrier and broker; request corrected load details or rework. Record scale ticket if available. Carrier/driver must determine safe/legal capability. |
| Dimensions do not fit cargo space | Stop loading/booking decision; record actual dimensions; request suitable equipment or revised freight. |
| Commodity differs from description | Pause loading; obtain accurate commodity information and carrier approval. For suspected hazmat or prohibited cargo, do not move until carrier confirms legal and equipment requirements. |
| Loading method/equipment differs | Record dock/liftgate/pallet-jack/driver-assist requirement; clarify responsibility and agreed pay before proceeding. |
| Freight damaged at pickup | Photograph and describe condition; notify broker/carrier before departure; obtain written instructions; record BOL notation accurately. |
| Shortage / overage at pickup | Count/record where possible; note on shipping documents; notify broker; attach evidence. |
| Lumper required unexpectedly | Record request, amount, facility, payer, approval, receipt requirement and reimbursement terms. Ask for authorization before payment where feasible. |
| Seal number missing or changed | Record original/new seal and reason; notify broker/carrier per instructions; preserve photos and timestamps. |
| Driver refuses load | Record reason (unsafe, incompatible, overweight, damaged, prohibited or other); escalate to carrier; do not pressure driver; record any cancellation/TONU terms. |

### C. In-transit exceptions

| Situation | Required response |
|---|---|
| Traffic/weather/road closure | Record report source, location, ETA impact and next update time; notify broker/carrier if appointment at risk. Do not make unsafe routing instructions. |
| Driver out of legal driving time / HOS risk | Stop dispatch pressure. Ask driver/carrier for confirmed available hours and safe/legal plan; notify broker of likely delay; update ETA only after carrier confirms. |
| Mechanical breakdown | Record exact location, time, issue, safety condition and repair/tow status; notify carrier and broker; open critical exception; obtain new ETA; preserve repair/tow receipts if chargeable. |
| Accident / injury / theft / fire | Safety first: driver follows emergency services and carrier safety instructions. Record only verified facts after immediate safety is addressed. Notify carrier safety contact and broker as directed. Preserve photos, reports and communications. Do not have dispatcher investigate or assign fault. |
| Roadside inspection / vehicle placed out of service | Record inspection location/time and notice/report; notify carrier; mark truck `Out of service` until carrier confirms it may operate; do not advise driver to continue contrary to official order. |
| Cargo shifts / securement issue | Driver stops safely and informs carrier; carrier directs safe resolution. Record evidence. Do not tell driver to continue with an unsafe load. |
| Tracking app/ELD integration offline | Mark tracking `Unavailable`; switch to approved manual check calls; capture the source of each update; notify supervisor if check-call deadline missed. |
| Driver unreachable | Start escalation timer based on carrier policy; call driver, then carrier contact; do not infer location or status. Record all attempts. |
| Reefer temperature alarm / temperature excursion | Record set point, actual reading, alarm time, location and reefer unit status; notify carrier/broker immediately and follow shipment-specific instructions; preserve temperature logs. |
| Broker changes delivery while in transit | Require written instructions; check route, hours and carrier approval; issue updated driver sheet and obtain acknowledgement. |
| Multiple stop sequence changes | Update stop order, appointments and ETA; obtain approval and revised RC/accessorial terms where required. |

### D. Delivery exceptions

| Situation | Required response |
|---|---|
| Receiver appointment missed | Record cause, ETA, communication and reschedule request; notify broker/carrier. |
| Receiver closed / refuses delivery | Capture arrival, contact attempts and reason; notify broker/carrier; wait for written disposition; record layover/redelivery/storage terms. |
| Receiver rejects freight | Record exact reason, quantity, condition, photos and paperwork notations; notify carrier/broker immediately; do not dispose, return or move freight without authorized instructions. |
| Damage discovered at delivery | Photograph, capture quantity/condition and receiver notation, notify carrier/broker; preserve BOL/POD and records. Do not alter documents. |
| Shortage / overage at delivery | Record counts and receiver notes, photograph, notify broker/carrier. |
| POD missing or illegible | Keep `POD pending`; contact driver/facility for a legible copy; do not mark paperwork complete until received or approved exception recorded. |
| Lumper receipt missing | Keep reimbursement item incomplete; ask driver/facility for receipt/proof; do not mark reimbursable amount verified without evidence. |
| Driver leaves without required seal/check-out | Escalate; record facts and obtain carrier/broker instructions. |

### E. Billing / payment exceptions

| Situation | Required response |
|---|---|
| Invoice package incomplete | Show exact missing item; do not mark submitted. |
| Broker rejects invoice | Capture reason and deadline; create task; correct and resubmit; preserve both versions. |
| Payment late | Calculate overdue only from recorded contract terms; send follow-up reminder; log contact and promise date. |
| Short pay / deduction | Record expected, paid and difference; request deduction detail; link evidence; open dispute task. |
| Factoring company not paid / NOA mismatch | Pause assumptions; verify pay-to instructions with carrier/factor using known contacts. |
| Detention / lumper / TONU denied | Capture contract term, event timestamps, approval messages and receipt; create dispute; do not count unapproved amount as revenue. |
| Duplicate invoice number | Block duplicate within carrier legal entity; allow controlled correction with audit log. |
| Payment sent to wrong party | Escalate to carrier owner/accounting immediately; preserve all messages and payment records. |

## 3. Accessorial evidence workflow

For detention, layover, TONU, lumper, extra stop, driver assist, redelivery or other charges, store:
- Type of charge.
- Contract basis / RC clause.
- Free time / trigger if relevant.
- Start/end timestamps and source.
- Rate, cap, unit and calculation.
- Who requested it and who approved it.
- Approval message/email and revised RC if issued.
- Receipt and proof of payment for expenses.
- Invoice line and collection status.

A charge is `Confirmed payable` only when supported by written agreement or broker approval under the relevant contract. An operational record that waiting happened does not automatically mean a broker owes detention.

## 4. Severity levels and escalation

- **Critical:** accident, injury, theft, fire, unsafe vehicle/cargo, out-of-service order, suspected fraud, cargo temperature threat, legal authority/insurance problem. Immediate escalation to carrier/owner; no automated continue instruction.
- **High:** missed appointment likely, receiver refusal, breakdown, damage/shortage, major rate/route change, driver cannot continue.
- **Medium:** waiting time, missing pickup number, delayed paperwork, tracking failure, unexpected facility fee.
- **Low:** routine ETA update, minor contact correction, non-urgent document follow-up.

Severity can be raised by any dispatcher; only an authorized supervisor may lower a critical exception after documenting why.

## 5. General exception rules

- Every exception needs an owner and next-action due time.
- A load may be `On hold` without losing its previous status.
- Keep a chronological timeline; never overwrite earlier messages or RC versions.
- If a change affects rate, route, appointment, cargo, equipment or delivery terms, require the carrier's re-approval and written broker confirmation.
- Support custom exception categories and required fields so the system can grow as the team encounters new situations.


---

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


---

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


---

# 06 — Compliance Guardrails and Product Boundaries

**Important:** This is a software design checklist, not legal advice and not a complete statement of every U.S. federal or state rule. Carrier operations differ by vehicle, weight, cargo, route, authority, driver and state. A qualified transportation compliance professional or attorney should validate the carrier's actual requirements.

## 1. Carrier authority and insurance

Software should:
- Store USDOT and MC/docket identifiers where applicable.
- Record whether the carrier operates interstate or intrastate and under whose authority.
- Record verification source, date, result and reviewer.
- Link to FMCSA Licensing & Insurance records.
- Flag authority/insurance as `Needs recheck` when a new load is considered after a defined period or when evidence suggests a change.
- Track COI coverages and expiry as supplied by insurer/carrier.

FMCSA says the Licensing & Insurance system is the authoritative record for whether operating authority has been issued for non-exempt for-hire interstate operations. A saved paper certificate alone should not be treated as proof that authority is active.

Insurance obligations vary with authority type, vehicle and cargo. Never hard-code one insurance limit as universally correct. Broker contract requirements may be higher than a legal minimum.

BOC-3 is a process-agent designation filed by a process agent on behalf of the applicant in applicable cases. Do not treat it as the same thing as an active MC authority or COI.

## 2. Dispatch service vs broker boundary

The software should be designed around a specific carrier-client relationship:
- A written dispatch agreement appoints the dispatch company/agent and describes its role.
- Each load is handled for a specific identified carrier.
- Carrier control and approval are recorded.
- The broker pays the carrier/factoring party, not the dispatcher, for freight charges (subject to counsel review of the business model).
- The dispatcher fee is governed by the separate dispatch agreement.
- Do not accept a shipment without an identified carrier and then search for a carrier.
- Do not accept a load that could go to multiple carriers and allocate it among them.
- Do not act as the named transportation contracting party where the dispatch business lacks the required broker authority.

FMCSA's 2023 final guidance makes the broker vs bona fide agent analysis fact-specific. The product must not claim that a dispatch company is exempt simply because it calls itself a dispatch service or has a contract. Get legal review of actual services and business model before scaling to multiple carriers.

## 3. Hours of Service (HOS) and ELD

For property-carrying drivers subject to the federal general rule, FMCSA's summary includes:
- 11-hour driving limit after 10 consecutive hours off duty.
- 14-hour driving window after coming on duty following 10 consecutive hours off.
- A 30-minute break after 8 cumulative hours of driving without a qualifying interruption.
- 60/70-hour limits over 7/8 consecutive days, depending on carrier operation.
- Specific sleeper-berth and other exceptions exist.

Most drivers required to prepare records of duty status must use an ELD, but limited exceptions exist (including qualifying short-haul operations and other defined cases).

Software requirements:
- Add fields for `Driver/carrier confirms HOS available`, `Available driving time`, `14-hour window / shift end`, `Cycle hours`, `Last qualifying break`, `ELD/tracking source`, `Checked at` and `Checked by`.
- Make values optional/conditional based on carrier operation and applicable rules.
- Do not calculate or certify legality from a simple dispatcher estimate.
- Do not tell or pressure a driver to drive beyond applicable limits.
- Show a warning when the dispatcher has not received a current driver/carrier confirmation.
- Route specific questions to carrier's ELD/compliance person.

## 4. Driver qualification and drug/alcohol programme

FMCSA requires motor carriers to maintain a Driver Qualification File for each driver subject to the applicable rules. A file can include license/qualification, medical, MVR and annual review records; detailed contents and retention periods are defined in the regulations and FMCSA guidance.

The Drug & Alcohol Clearinghouse is used by employers to query whether CDL drivers are prohibited from safety-sensitive functions due to unresolved violations. Queries are required pre-employment and at least annually for current employees; owner-operators must also comply and designate a C/TPA as applicable.

Software requirements:
- Track `Carrier confirms DQ file complete` rather than claiming the app itself constitutes a complete DQF.
- Track applicable credential expiry/review dates.
- Track Clearinghouse/drug programme status as `Carrier/authorized C/TPA confirms current` or `Needs review`.
- Do not store detailed test results, medical history or unnecessary sensitive personal information in ordinary dispatch records.
- Limit access to driver personal records.

## 5. Vehicle inspection and maintenance

Carrier must systematically inspect, repair and maintain vehicles under its control. The system may store annual inspection date, inspection report reference, maintenance due date and out-of-service status.

Do not turn the dispatch app into a substitute maintenance programme. If a truck is marked `Out of service`, block new load assignment until an authorized carrier representative confirms it is cleared.

A carrier should retain periodic inspection records as required. The software should support reminders and document retention configuration but should not claim a stored file alone satisfies every recordkeeping rule.

## 6. Cargo securement

Federal cargo-securement rules apply to covered commercial motor vehicles and cargo. The app may record commodity type, equipment needs, securement instructions and driver confirmation. It must not claim to determine that a load is properly secured from a checkbox.

If driver reports load shift, insecure freight, damaged equipment or unsafe loading, the system must open a critical/high exception and require carrier instruction before the load continues.

## 7. Hazmat and tanker

Hazardous materials trigger additional requirements for the carrier, driver, training, shipping papers, emergency response information, vehicle/equipment and sometimes registration/permits. The exact requirements depend on the material and operation.

Software must:
- Ask `Hazmat? Yes / No / Unknown` during load capture.
- If `Yes`, require supervisor/carrier confirmation of material details, proper shipping description/papers, emergency response information, driver endorsement/training and applicable registrations/permits before proceeding.
- Do not let a dispatcher decide hazmat eligibility from commodity wording alone.
- Treat tanker endorsement as a driver credential where required, not a generic company permit.
- Allow an operation-specific compliance checklist to be attached.

## 8. Document and payment security

W-9, voided checks, ACH details, insurance documents and driver records contain sensitive information.

Software must:
- Use private encrypted storage.
- Apply least-privilege access.
- Use expiring links.
- Record who accessed/downloaded highly sensitive files if feasible.
- Avoid ordinary email for banking changes where a secure portal/verified channel exists.
- Require independent callback verification before changing carrier pay-to instructions or factoring party.

## 9. State and local rules

The first release may support U.S. interstate work and configurable state checklists. Do not hard-code California MCP/CA Number or another state's permit requirements as universal requirements for every carrier. Add state/operation-specific checklists and have each carrier's compliance professional confirm applicability.

## 10. Required in-product disclaimer

Show in Settings and onboarding:

`This application organizes dispatch work, documents, reminders and carrier-provided status information. It does not provide legal advice, certify carrier or driver compliance, replace an ELD, driver qualification file, safety programme, insurance verification or official regulatory record. The motor carrier remains responsible for its drivers, vehicles, cargo, authority and applicable laws.`


---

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


---

# 08 — Research References

Reviewed on **10 December 2026**. Primary sources are preferred for legal/regulatory points. Industry sources are used for common commercial paperwork and workflow examples; they are not statutes or universal rules.

## FMCSA / U.S. DOT primary sources

1. **Hours of Service summary** — property-carrying driver limits and common exceptions.  
   https://www.fmcsa.dot.gov/regulations/hours-service/summary-hours-service-regulations

2. **FMCSA Hours of Service page** — general HOS guidance and short-haul/adverse conditions overview.  
   https://www.fmcsa.dot.gov/hours-service

3. **Electronic Logging Device rule overview** — applicability and exceptions.  
   https://www.fmcsa.dot.gov/hours-service/elds/general-information-about-eld-rule

4. **FMCSA final guidance: broker vs bona fide agent / dispatch services (16 June 2023)** — fact-specific analysis of whether a dispatch service acts as a bona fide agent or broker.  
   https://www.fmcsa.dot.gov/newsroom/fmcsa-issues-final-guidance-clarifying-broker-and-bona-fide-agents-definitions

5. **Federal Register final dispatch services guidance (16 June 2023)** — full text.  
   https://www.govinfo.gov/content/pkg/FR-2023-06-16/pdf/2023-13080.pdf

6. **FMCSA Licensing & Insurance / Registration Alerts** — official source for issued operating authority status.  
   https://www.fmcsa.dot.gov/registration/registration-alerts

7. **FMCSA insurance filing requirements** — financial responsibility requirements vary by authority type, vehicle and cargo.  
   https://www.fmcsa.dot.gov/registration/insurance-filing-requirements

8. **FMCSA registration forms** — BOC-3, insurance forms and other registration filings.  
   https://www.fmcsa.dot.gov/registration/registration-forms

9. **BOC-3 explanation** — process-agent designation and filing details.  
   https://www.fmcsa.dot.gov/registration/form-boc-3-designation-agents-service-process

10. **FMCSA Driver Qualification File Checklist** — carrier driver qualification record overview.  
    https://csa.fmcsa.dot.gov/safetyplanner/GetFile.aspx?d=44

11. **FMCSA Drug & Alcohol Clearinghouse employer FAQ** — pre-employment and annual queries; owner-operator/C/TPA requirements.  
    https://clearinghouse.fmcsa.dot.gov/FAQ/Topics/Employer

12. **FMCSA inspection, repair and maintenance regulation (49 CFR Part 396)** — carrier maintenance/inspection duties and records.  
    https://www.ecfr.gov/current/title-49/subtitle-B/chapter-III/subchapter-B/part-396

13. **FMCSA cargo securement (49 CFR Part 393, Subpart I)** — load securement requirements.  
    https://www.ecfr.gov/current/title-49/subtitle-B/chapter-III/subchapter-B/part-393/subpart-I

14. **FMCSA hazmat compliance guide** — shipping papers, emergency response information and driver/training considerations.  
    https://www.fmcsa.dot.gov/regulations/hazardous-materials/how-comply-federal-hazardous-materials-regulations

15. **Hazardous Materials emergency response information** — PHMSA overview.  
    https://www.phmsa.dot.gov/regulatory-compliance/phmsa-guidance/hazardous-materials-emergency-response-information

## Industry workflow / document sources

16. **Truckstop: Carrier onboarding and monitoring** — common broker onboarding steps and documents (broker-carrier agreement, W-9, insurance proof and authority checks).  
    https://truckstop.com/blog/carrier-onboarding-monitoring/

17. **Truckstop: Broker-carrier packets** — common packet contents and setup process.  
    https://truckstop.com/blog/broker-carrier-packets/

18. **Truckstop: Freight billing process for brokers** — typical sequence of rate confirmation, delivery proof, invoice and payment.  
    https://truckstop.com/blog/freight-billing-process-for-brokers/

19. **DAT: Choosing a trucking factoring company** — paperwork commonly requested by factors (rate confirmation, POD, scale ticket, lumper receipt, invoice).  
    https://www.dat.com/resources/choose-the-right-trucking-factoring-company

20. **DAT One Help Center: DAT Assurance documentation FAQ** — sample collection documents for freight-payment recovery.  
    https://one.support.dat.com/9-dat-directory-182bd3a4/dat-assurance-1d0fa73b/dat-assurance-faq-bba8ca33

21. **CTAC: Documenting detention, layover, TONU and lumper charges** — recent industry guidance on approvals, receipts and revised rate confirmations.  
    https://ctaca.org/en/content-hub/detention-layover-tonu-lumper-charges

## How to interpret these sources

- FMCSA/eCFR sources describe rules and official requirements. They should govern regulatory language in the app, subject to current counsel/compliance review.
- Truckstop and DAT sources describe common broker/carrier commercial workflows. They do not prove that every broker requires the same packet or the same invoice documents.
- A `Driver Dispatch Sheet` is specified here as an internal operational document generated by the dispatch team. The sources do not establish a single government-mandated dispatch-sheet template.
- The software should keep company policy and broker-specific instructions configurable rather than treating these common practices as universal law.

22. **49 CFR 383.93 — CDL endorsements** — tanker, hazmat and other endorsements are issued to drivers' CDLs where the vehicle/operation requires them.  
    https://www.govinfo.gov/content/pkg/CFR-2025-title49-vol5/xhtml/CFR-2025-title49-vol5-sec383-93.html

23. **FMCSA: What are Consortium/Third-Party Administrators?** — DOT drug/alcohol programme service-agent role.  
    https://www.fmcsa.dot.gov/regulations/drug-alcohol-testing/what-are-consortiumthird-party-administrators


---
