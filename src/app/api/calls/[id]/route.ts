import { CallError, autosaveCall } from '@/lib/calls/server';
import { errorResponse, handleStorageError, readFieldsBody } from '@/lib/http';

/** PATCH /api/calls/<id>  body: {"fields": {...}} → saves the call while it is going on */
export async function PATCH(request: Request, ctx: RouteContext<'/api/calls/[id]'>) {
  const { id } = await ctx.params;
  const body = await readFieldsBody(request);
  if ('error' in body) return body.error;
  try {
    return Response.json({ call: await autosaveCall(id, body.fields) });
  } catch (error) {
    return error instanceof CallError ? errorResponse(409, error.message) : handleStorageError(error);
  }
}
