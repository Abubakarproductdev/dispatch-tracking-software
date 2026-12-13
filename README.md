# LoadCall Desk — Freight Dispatcher Load Booking Assistant

**LoadCall Desk** is a fast, front-end-only Next.js web application built for U.S. freight dispatchers to use during live phone calls with freight brokers.

> **Important:** LoadCall Desk is a decision aid only. **Carrier approval is required before booking.** The app never automatically books loads, signs rate confirmations, scrapes load boards, or contacts brokers.

## Features

- **4-Section Live Dispatch Console** (tabbed without losing entered data):
  1. **Broker & Load** — Broker details, manual FMCSA lookup link, first-questions checklist, load basics, and equipment-specific fields (e.g. reefer temperature ranges).
  2. **Freight & Stops** — Commodity, weight, pallets/pieces, multi-item dimensions, multi-stop route builder (with dates, windows, local time zones, appointment/FCFS status), and route mileage breakdown (deadhead + loaded + post-delivery).
  3. **Requirements & Extra Charges** — Equipment-aware loading/unloading checklist (box truck liftgate/pallet jack vs. dry van vs. reefer vs. flatbed tarps/chains), dedicated **Lumper Fee** panel (kept separate from carrier revenue), accessorial terms (`Confirmed in writing` tracking), and tracking app requirements.
  4. **Rate Calculator & Booking Check** — Real-time calculation of loaded-mile rate, effective all-mile rate, carrier target floor, optional cost + margin floor, manual DAT/Truckstop benchmark display, suggested opening ask, and the 13-point **Before booking — all must be checked** checklist.
- **Live Broker Call Script Companion** — Auto-generates an opening script, filters unanswered questions into a copyable **Missing Questions Only** list, and provides one-click copy for **Negotiation Ask** and **Load Summary**.
- **Truck Profiles & Compatibility Warnings** — Pre-loaded with sample trucks (24ft Box Truck, 53ft Dry Van, 53ft Reefer, 53ft Flatbed) and editable locally. Warns on equipment, length, payload weight, interior dimension, hazmat, reefer temp, or accessory mismatches.
- **Local Browser Persistence, Export & Print** — Auto-saves drafts to `localStorage`, supports **Saved Loads**, exports **CSV** or **JSON**, and prints a clean load sheet.

## Running Locally

```bash
npm install
npm run dev
```

Open `http://localhost:3000` in your browser.

### Running Tests, Lint, and Production Build

```bash
npm test
npm run lint
npm run build
```

## Deploying to Vercel

Vercel cannot keep files in the app's folder, so the online version saves everything in MongoDB:

1. In MongoDB Atlas, open **Network Access** and allow access from anywhere (`0.0.0.0/0`). Vercel has no fixed address.
2. In the Vercel project, open **Settings → Environment Variables** and add `MONGODB_URI` and `APP_PASSWORD` (a long password).
3. Redeploy. The browser asks for the password; any user name works.

The collections are made on first use, in the database `dispatch_desk`. Vercel does not accept uploads over about 4.5 MB.

## How to Change Carrier Target Rates

1. **Per Truck Profile (Default for future loads):** Click **Truck Profiles** in the top bar (or **Edit Profile** in the active truck strip), click **Edit** on a truck, update **Carrier Min Target ($/Total Mi)** and optional **Operating Cost ($/Mi)**, and click **Save Truck Profile**.
2. **Per Individual Load:** Go to **4. Rate Calculator & Booking Check** and edit **Carrier Min Target ($/Total Mile)**, **Operating Cost ($/Mile)**, **Fixed Expenses ($)**, **Desired Margin (%)**, or **Negotiation Buffer (%)** — all outputs update immediately.
3. **In Code Defaults:** Initial sample truck profiles live in `src/lib/defaults.ts` (`DEFAULT_TRUCK_PROFILES`).

## Data & Privacy Notice

All drafts, saved loads, and truck profiles are stored locally in your browser's `localStorage` on your device. Do not enter bank account numbers, passwords, MC portal credentials, or sensitive documents.
