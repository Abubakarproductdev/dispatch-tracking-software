import { CallError, finishCall } from '@/lib/calls/server';
import { errorResponse, handleStorageError, readFieldsBody } from '@/lib/http';
import { LoadClosedError } from '@/lib/saveFromCallDesk';

/** POST /api/calls/<id>/finish  body: {"fields": {...}, "today": "YYYY-MM-DD"} → saves the result and everything that was captured */
export async function POST(request: Request, ctx: RouteContext<'/api/calls/[id]/finish'>) {
  const { id } = await ctx.params;
  const today = String(((await request.clone().json().catch(() => ({}))) as { today?: unknown }).today ?? '');
  const body = await readFieldsBody(request);
  if ('error' in body) return body.error;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(today)) return errorResponse(400, 'The date is missing. Refresh the page and try again.');
  try {
    return Response.json(await finishCall(id, body.fields, today));
  } catch (error) {
    if (error instanceof CallError || error instanceof LoadClosedError) return errorResponse(409, error.message);
    return handleStorageError(error);
  }
}
