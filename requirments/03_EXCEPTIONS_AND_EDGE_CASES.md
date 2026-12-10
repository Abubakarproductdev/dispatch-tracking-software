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
