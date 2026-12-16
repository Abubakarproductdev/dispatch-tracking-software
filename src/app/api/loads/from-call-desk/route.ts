import { errorResponse, handleStorageError } from '@/lib/http';
import { LoadClosedError, isLoadDraft, saveLoadFromCallDesk } from '@/lib/saveFromCallDesk';

/**
 * POST /api/loads/from-call-desk  body: {"draft": <Call Desk draft>, "from"?: "loads"}
 * Creates a load (or updates the one made from this same call) and finds or creates the broker.
 */
export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return errorResponse(400, 'Send the Call Desk draft as JSON: {"draft": {...}}.');
  }
  const { draft, from } = (body ?? {}) as { draft?: unknown; from?: unknown };
  if (!isLoadDraft(draft)) {
    return errorResponse(400, 'This does not look like a Call Desk draft. Reload the Call Desk and try again.');
  }
  try {
    const result = await saveLoadFromCallDesk(draft, from === 'loads' ? 'the Loads page' : 'Call Desk');
    return Response.json(result, { status: result.updatedExisting ? 200 : 201 });
  } catch (error) {
    if (error instanceof LoadClosedError) return errorResponse(409, error.message);
    return handleStorageError(error);
  }
}
