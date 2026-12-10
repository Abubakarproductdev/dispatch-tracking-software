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
