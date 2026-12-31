import { createRecord, listRecords } from '@/lib/db';
import { handleStorageError, parseCollection, readFieldsBody } from '@/lib/http';

/** GET /api/records/carriers → all carriers */
export async function GET(_request: Request, ctx: RouteContext<'/api/records/[collection]'>) {
  const parsed = parseCollection((await ctx.params).collection);
  if ('error' in parsed) return parsed.error;
  try {
    return Response.json({ records: await listRecords(parsed.collection) });
  } catch (error) {
    return handleStorageError(error);
  }
}

/** POST /api/records/carriers  body: {"fields": {...}, "reason": "optional"} → new carrier */
export async function POST(request: Request, ctx: RouteContext<'/api/records/[collection]'>) {
  const parsed = parseCollection((await ctx.params).collection);
  if ('error' in parsed) return parsed.error;
  const body = await readFieldsBody(request);
  if ('error' in body) return body.error;
  try {
    const record = await createRecord(parsed.collection, body.fields, body.reason);
    return Response.json({ record }, { status: 201 });
  } catch (error) {
    return handleStorageError(error);
  }
}
