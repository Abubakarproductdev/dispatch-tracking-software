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
