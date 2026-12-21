import { connection } from 'next/server';
import { weatherUsage } from '@/lib/weather/providers';

/** GET /api/weather/status → which weather providers are connected and how much of their limits is used. Never sends a key. */
export async function GET() {
  await connection();
  return Response.json({ usage: weatherUsage() });
}
