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
