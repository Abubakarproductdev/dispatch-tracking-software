# Dispatch Desk

A web app for a US truck dispatcher. It follows one load from the first check until the driver is on the way.

Nothing is mandatory. Every page opens at any time, and a missing value is shown as "Unknown", never as zero.

## The menu

1. **Carrier Assignment**: carrier, truck, driver wishes, documents and cost per mile. Typed once, used everywhere.
2. **My workflow**
   1. Cost Per Mile: a calculator, or type your own number
   2. Market Analysis: the rate where the truck is, and better places nearby
   3. Find Loads: three filters (Fit, Profit, Market) with an AI check, and one answer
   4. Call Broker: what to say, what to ask, does the truck fit, which rate to ask for
   5. Driver Confirmation: accepted or rejected
   6. Carrier Setup: the packet, papers and details for the broker
   7. Rate Confirmation: compare the paper with what was agreed
   8. Dispatch the Load: checklist and the message for the driver
3. **Research tools**: Market Check, Live Traffic & ETA, Route Weather

## Where the numbers come from

- Miles, driving time, tolls, hills, truck limits and traffic: HERE
- Weather: Xweather and Tomorrow.io
- Market rates, loads and trucks: typed by you, with the source and the day. No rate service is connected.
- US cost averages: ATRI, only to compare
- What an area is usually like (loads in and out, slow cities, tight streets, theft, tolls, mile taxes, mountain roads): public reports in `src/lib/knowledge/usa.ts`, each with its source and date. Update this file about once a year.

The filters are clear rules in `src/lib/filters`. They work without the AI.

## The AI check

"Check with AI" works out the truck route, then sends one question for all three filters to Google Gemini (free models only, `src/lib/ai`).

- The AI only gets numbered facts, and every sentence must name its facts. A sentence with a number or town that is not in the facts is left out.
- The rules stay the boss. The AI can turn a Pass into a Caution, never a Fail into a Pass.
- It has no live market data. Without typed rates it only knows what is usual.
- When a free model is busy, used up or slow, the next one is asked. When all are used up, the app says when they come back.
- On the free plan Google may read what is sent. So only towns, numbers and the truck type are sent: no names, phones, street addresses, load numbers or notes.

## Run it

```bash
npm install
npm run dev
```

Open `http://localhost:3000`. The keys go in `.env` and stay on the server: `HERE_API_KEY`, `Tomorrow_api`, `xWeather_api`, `Gemini_API_KEY` and `MONGODB_URI`. Without `MONGODB_URI`, records are kept in the `.data` folder.

```bash
npm test
npm run lint
npm run build
```

## Deploying to Vercel

Vercel cannot keep files in the app's folder, so the online version saves everything in MongoDB:

1. In MongoDB Atlas, open **Network Access** and allow access from anywhere (`0.0.0.0/0`). Vercel has no fixed address.
2. In the Vercel project, open **Settings → Environment Variables** and add `MONGODB_URI`, `APP_PASSWORD` (a long password) and the other keys from your `.env`, like `HERE_API_KEY` and `Gemini_API_KEY`.
3. Redeploy. The browser asks for the password; any user name works.

The collections are made on first use, in the database `dispatch_desk`. Vercel does not accept uploads over about 4.5 MB.

## Privacy

Do not type bank account numbers, passwords or licence numbers in the app.
