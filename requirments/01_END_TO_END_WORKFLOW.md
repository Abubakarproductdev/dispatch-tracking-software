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
