import { deleteRecord, getRecord, updateRecord } from '@/lib/db';
import { checkLoadUpdate } from '@/lib/bookingGuard';
import { checkInvoiceSave } from '@/lib/invoiceGuard';
import { DOC_STATUS_LABELS } from '@/lib/documents';
import { handleStorageError, parseCollection, readFieldsBody } from '@/lib/http';

type Ctx = RouteContext<'/api/records/[collection]/[id]'>;

/** GET /api/records/carriers/<id> → one carrier */
export async function GET(_request: Request, ctx: Ctx) {
  const { collection, id } = await ctx.params;
  const parsed = parseCollection(collection);
  if ('error' in parsed) return parsed.error;
  try {
    return Response.json({ record: await getRecord(parsed.collection, id) });
  } catch (error) {
    return handleStorageError(error);
  }
}

/** PATCH /api/records/carriers/<id>  body: {"fields": {changed fields only}, "reason": "optional"} */
export async function PATCH(request: Request, ctx: Ctx) {
  const { collection, id } = await ctx.params;
  const parsed = parseCollection(collection);
  if ('error' in parsed) return parsed.error;
  const body = await readFieldsBody(request);
  if ('error' in body) return body.error;
  try {
    if (parsed.collection === 'loads') {
      const refused = await checkLoadUpdate(id, body.fields, body.reason);
      if (refused) {
        return Response.json({ error: `${refused.title}: ${refused.reasons.join('; ')}.`, blockers: refused.reasons }, { status: 409 });
      }
    }
    if (parsed.collection === 'documents' && 'status' in body.fields && !Object.hasOwn(DOC_STATUS_LABELS, String(body.fields.status))) {
      return Response.json({ error: `Unknown document status "${String(body.fields.status)}".` }, { status: 400 });
    }
    if (parsed.collection === 'invoices') {
      const duplicate = await checkInvoiceSave(body.fields, id);
      if (duplicate) return Response.json({ error: duplicate }, { status: 409 });
    }
    return Response.json({ record: await updateRecord(parsed.collection, id, body.fields, body.reason) });
  } catch (error) {
    return handleStorageError(error);
  }
}

/** DELETE /api/records/carriers/<id>?reason=Duplicate → removes it (the activity log keeps a copy) */
export async function DELETE(request: Request, ctx: Ctx) {
  const { collection, id } = await ctx.params;
  const parsed = parseCollection(collection);
  if ('error' in parsed) return parsed.error;
  const reason = new URL(request.url).searchParams.get('reason');
  try {
    return Response.json({ record: await deleteRecord(parsed.collection, id, reason) });
  } catch (error) {
    return handleStorageError(error);
  }
}
