# Dispatch Desk

A web app for a US truck dispatcher. It follows one load from the first check until the driver is on the way.

Nothing is mandatory. Every page opens at any time, and a missing value is shown as "Unknown", never as zero.

## The menu

1. **Carrier Assignment**: carrier, truck, driver wishes, documents and cost per mile. Typed once, used everywhere.
2. **My workflow**
   1. Cost Per Mile: a calculator, or type your own number
   2. Market Analysis: the rate where the truck is, and better places nearby
   3. Find Loads: three filters (Fit, Profit, Market) and one answer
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

The filters are clear rules in `src/lib/filters`. Each one has the same answer shape (`LoadFilter` in `types.ts`), so an AI filter can be added later.

## Run it

```bash
npm install
npm run dev
```

Open `http://localhost:3000`. The keys go in `.env` and stay on the server: `HERE_API_KEY`, `Tomorrow_api`, `xWeather_api` and `MONGODB_URI`. Without `MONGODB_URI`, records are kept in the `.data` folder.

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

## Privacy

Do not type bank account numbers, passwords or licence numbers in the app.
