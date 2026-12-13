# Dispatch Desk: Simple Plan

This is the only file you need to follow. Each step is small, and you can see and test it in the browser before moving on.
Tick a box `[x]` when a step is done.

---

## 1. Where the project is right now

| Part | State |
|---|---|
| **Module 1: Load Booking Assistant** (the call form, rate calculator, truck profiles, saved loads) | ✅ **Done and working.** Committed in git. 13 tests pass. |
| Backend code left by the previous AI agent (`src/app/api/`, `src/lib/server/`, `src/lib/dispatch/`, `src/types/dispatch.ts`) | ⚠️ **About 4,800 lines, not committed, with no screens at all.** It includes login with 6 user roles, 29 load statuses and an 1,800-line sample-data file. It compiles, but you cannot open or use any of it in the browser. |
| Dispatch Desk screens (carriers, loads, tracking, invoices…) | ❌ **Not started.** |
| "Save to Load" button in Module 1 | ❌ **Not started.** `ARCHITECTURE_AND_MAPPING.md` says it exists, but it does not. |

**Why it felt confusing:** the previous agent built a large "enterprise" backend first (logins, roles, permissions, servers) and never built anything you could click.
**The new approach:** build **one screen at a time**, keep the rules simple, and make sure you can use each step before starting the next one.

---

## 2. Simple rules for the build

1. **Module 1 stays exactly as it is.** We only add a "Save to Load" button to it.
2. **One user for now (you).** Logins and roles come at the end (Step 15).
3. **Data is saved on your computer** in one file (`.data/db.json`) through the app, not in browser storage, because W-9s, COIs and voided checks are sensitive.
4. **Unknown means Unknown.** The app never guesses a rate, weight, time or document status.
5. **The app never books, signs or approves anything by itself.** It reminds and blocks. You and the carrier decide.

---

## 3. The life of one load (what the app will follow)

These are the 12 simple stages. Every load always shows **one stage** and **its next action**.

| # | Stage | What must happen before moving on |
|---|---|---|
| 1 | **Found** (broker call) | Load details captured in Module 1 → "Save to Load" |
| 2 | **Waiting for carrier OK** | Driver/carrier approves this exact load and rate (recorded with name and time) |
| 3 | **Broker setup** | Carrier packet sent (MC, DOT, COI, W-9, NOA or voided check) and approved by the broker |
| 4 | **Rate confirmation check** | RC received, and every detail compared (rate, stops, times, weight, equipment, references) |
| 5 | **Booked** | ✅ Only allowed if a carrier and truck are assigned + carrier OK + RC checked |
| 6 | **Driver sheet sent** | Pickup/delivery addresses, times, references and rules sent to the driver |
| 7 | **Going to pickup** | Check calls / ETA |
| 8 | **Loaded** | BOL received and **checked against what is actually in the truck** (count, weight, seal) |
| 9 | **In transit** | Location updates, broker kept informed |
| 10 | **Delivered** | Signed POD received (with any shortage or damage written on it) |
| 11 | **Invoiced** | Invoice + POD/BOL/RC sent to the **factoring company** (if NOA) or the **broker** (voided check, usually ~30 days) |
| 12 | **Paid → Closed** | Payment received; short pay is flagged |

**Side stages:** Cancelled · Carrier rejected · TONU · Problem open (see Step 11).

---

## 4. Build steps, in order

### Step 0: Clean up (do this first)
- [x] Old backend saved on branch `archive/old-dispatch-backend` and removed from this branch
- [x] Removed the incorrect `ARCHITECTURE_AND_MAPPING.md` (still on the archive branch)
- [x] Committed a clean, working Module 1

### Step 1: App shell (menu + pages)
- [x] Left menu: Dashboard · Call Desk (Module 1) · Loads · Carriers · Drivers & Trucks · Brokers · Problems · Invoices
- [x] Move Module 1 to the **Call Desk** page, unchanged
- [x] Each other page shows "Coming soon" for now
- **Test:** every menu item opens, and Module 1 still works exactly as before

### Step 2: Saving data
- [x] One small storage file (`src/lib/db.ts`) that reads and writes `.data/db.json`
- [x] Simple API routes: list, create, update, delete for each record type
- [x] Every change is written to an **activity log** (what changed, when, why)
- **Test:** add a record, restart the app, and the record is still there

### Step 3: Carriers (company documents)
- [x] Carrier fields: company name, owner, phone, email, **MC number**, **DOT number**, interstate/intrastate, factoring yes/no
- [x] Document checklist with status and expiry date: **MC certificate, COI, W-9, voided check *or* NOA (if factoring)**
- [x] Optional permits only when they apply: **hazmat, liquor** (tanker is a *driver* CDL endorsement, so it goes on the driver)
- [x] Carrier status: **Not ready / Ready / Blocked**, with the reason shown
- [x] Warning when the COI is expired or expires within 30 days
- [x] Link to the FMCSA lookup page for the MC/DOT check (manual; you record who checked and when)
- **Test:** a carrier missing a COI shows "Not ready: COI missing"

### Step 4: Drivers & trucks
- [x] Driver: name, phone, CDL, endorsements (tanker, hazmat), assigned truck, available / on load / off
- [x] Truck types from your notes, with defaults you can edit:
  - **Reefer**: 48–53 ft, temperature range
  - **Dry van**: 48–53 ft
  - **Flatbed**: 48–53 ft, tarps/chains
  - **Power only**: no trailer
  - **Box truck**: 18 / 22 / 24 / 26 ft, payload about 7,400–10,000 lbs, liftgate / pallet jack
- [x] Each truck belongs to one carrier
- [x] Connect Module 1's existing truck profiles to these trucks
- **Test:** a 26 ft box truck with a 10,000 lb payload warns on a 12,000 lb load

### Step 5: Brokers
- [x] Broker: company, MC, contacts, phone/email, payment terms, quick-pay, where to send invoices
- [x] Carrier packet status **per carrier**: Not sent / Sent / Approved / Rejected
- [x] Notes (for example "slow payer" or "always asks for COI with additional insured")
- **Test:** the same broker shows "Approved" for Carrier A and "Not sent" for Carrier B

### Step 6: "Save to Load" button in Module 1
- [x] Add one button to Module 1
- [x] It creates a load with **everything** already typed (broker, stops, freight, miles, rate, lumper, accessorials, notes), so nothing is typed twice
- [x] It matches or creates the broker, and links the selected truck to its carrier
- **Test:** fill in a call, click the button, and the load appears in Loads with all the same details

### Step 7: Loads list + Load page (the most important screen)
- [x] Loads list: search by load #, broker, carrier, driver, city; filter by stage
- [x] Load page shows:
  - stage bar (the 12 stages above)
  - a big **"Next action"** box
  - checklist for the current stage
  - stops with local times and time zones
  - rate summary (linehaul, fuel, accessorials, **lumper kept separate**)
  - activity timeline (every call, note and change)
  - documents for this load
- **Test:** open a load and answer "what is next, and what is missing?" in 5 seconds

### Step 8: Booking safety checks
- [x] "Carrier OK" button: records who approved, the rate approved and the time
- [x] Rate-confirmation checklist: tick each item that matches the RC (rate, pickup/delivery addresses and times, weight, equipment, commodity, reference numbers, detention/lumper/TONU terms); any mismatch → "Ask broker to correct RC"
- [x] **Cannot press "Booked"** until: carrier + truck assigned, carrier OK, broker packet approved, RC checked
- [x] If the rate or stops change after approval → the carrier must approve again
- [x] The same truck cannot be booked on two loads at overlapping times
- **Test:** acceptance tests 7, 12, 13, 14, 16 in `requirments/07_…md`

### Step 9: Driver dispatch sheet
- [x] One-click printable/shareable sheet: load #, pickup and delivery addresses, times, references, contacts, commodity, weight, special rules (reefer temp, lumper, driver assist), and a **reminder to check the freight against the BOL before signing**
- [x] "Driver received it" tick
- [x] If the load changes → new sheet version
- **Test:** the sheet always shows the latest booked details

### Step 10: Tracking
- [x] Quick status buttons: Going to pickup → At pickup → Loaded → In transit → At delivery → Delivered
- [x] Each update records the time, the source (driver call, ELD/app, broker) and the location
- [x] **BOL check** at "Loaded": pieces/pallets/weight on the BOL vs. what is loaded, plus the seal number
- [x] Check-call reminder (for example every 4 hours) + "broker updated" tick
- [x] Arrival/departure times at each stop (needed later for detention)
- **Test:** a load moves from pickup to delivered with a timeline of every update

### Step 11: Problems (exceptions)
Each problem opens with a **ready-made step list** and a **sample message to the broker**, taken from your notes:
- [x] **At shipper/receiver:** Lumper fee · Detention · Layover · Driver assist · TONU · Facility closed · Long loading
- [x] **On the road:** Breakdown (tire, engine, transmission, reefer) · Accident · Theft/robbery (driver safety first, 911, police report, insurance) · Running late · Missed appointment · Reefer temperature issue · Overweight
- [x] **Booking:** Driver cancels before pickup (ask for cancellation without TONU, offer a substitute truck) · Broker cancels · Broker stops responding · Wrong address
- [x] **Delivery:** Shortage (BOL count vs. received count; **don't sign a clean POD**) · Damage · Receiver refuses
- [x] Each problem has an owner, a severity (Critical / Action needed / Waiting), a due time, notes and a close reason
- [x] Money from problems (detention, layover, lumper, TONU, driver assist) only counts once the **broker confirms it in writing**
- **Test:** acceptance tests 17–32 in `requirments/07_…md`

### Step 12: Documents
- [x] Upload files to a carrier, driver, truck, broker or load
- [x] Types: MC cert, COI, W-9, voided check, NOA, permits, carrier packet, rate confirmation, driver sheet, BOL, POD, lumper receipt, invoice
- [x] Status: Missing / Received / Checked / Needs replacement (for example an unreadable POD)
- [x] Files are stored in the private `.data/files/` folder, never in the browser
- **Test:** upload a POD to a load, and it shows on the Load page and in the invoice checklist

### Step 13: Invoices & payment
- [x] Invoice number (unique per carrier, no duplicates)
- [x] Lines: linehaul, fuel, confirmed accessorials; **lumper reimbursement on its own line**
- [x] **Pay to:** factoring company (if NOA) **or** carrier bank details from the voided check
- [x] "Ready to send" only when RC + BOL + POD (+ lumper receipt if needed) are present
- [x] Record: sent date, sent to (broker/factoring), due date
- [x] Payment: paid / partly paid (show balance) / short paid → opens a Problem
- [x] Print/PDF invoice package
- **Test:** acceptance tests 33–37 in `requirments/07_…md`

### Step 14: Dashboard (today's work)
- [x] Loads waiting for carrier OK · RCs to check · pickups in the next 2/4/12 hours
- [x] Loads with no update in 4+ hours · open problems
- [x] Delivered but no POD · invoices not sent · invoices overdue
- [x] COIs and documents expiring soon
- [x] Simple numbers: loads this week, gross revenue, average rate per mile

### Call Desk scripts, route map and load steps
- [x] See `PLAN_CALL_DESK_AND_LOADS.md`
- [ ] Add the HERE key and check truck routes and tolls against real trips

### Step 15: Later (only after everything above works)
- [ ] Login + user roles (owner, dispatcher, billing)
- [ ] Real online database + deploy
- [ ] Optional: carrier/driver portal, email/SMS, maps/mileage, ELD tracking, official load-board APIs (never scraping)

---

## 5. What the app must never do
- Book a load, sign an RC or approve for the carrier by itself
- Store W-9s, bank details, COIs or driver IDs in browser `localStorage`
- Scrape DAT, Truckstop or other paid load boards
- Claim a carrier is "legal" or "compliant" just because a file was uploaded
- Act as an ELD or the official hours-of-service record (it can remind: 11 h driving / 14 h duty window, 10 h off, 30-min break after 8 h)
