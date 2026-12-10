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
