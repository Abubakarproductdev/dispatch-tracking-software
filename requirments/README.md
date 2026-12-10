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
