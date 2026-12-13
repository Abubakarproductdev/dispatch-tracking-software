import { connection } from 'next/server';
import { hereKey } from '@/lib/routing/here';
import { connectedStates } from '@/lib/routing/stateRoads';

/** GET /api/route/status → which map services are connected. Never sends a key. */
export async function GET() {
  await connection();
  return Response.json({ truckRouting: hereKey() !== null, states: connectedStates() });
}
