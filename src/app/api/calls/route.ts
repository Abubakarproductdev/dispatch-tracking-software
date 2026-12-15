import { CallError, startCall, type StartCall } from '@/lib/calls/server';
import { errorResponse, handleStorageError } from '@/lib/http';

/** POST /api/calls  body: {kind, carrierId?, truckId?, followUpOf?, draftId?, dispatcher?} → starts (or continues) a call */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as StartCall | null;
  if (!body || !['cold_call', 'new_carrier', 'old_carrier', 'broker'].includes(body.kind)) return errorResponse(400, 'Say what kind of call this is.');
  try {
    return Response.json({ call: await startCall(body) }, { status: 201 });
  } catch (error) {
    return error instanceof CallError ? errorResponse(409, error.message) : handleStorageError(error);
  }
}
