/** Small helpers shared by the API routes in src/app/api. */
import { InvalidRecordError, RecordNotFoundError, isCollectionName, type CollectionName } from '@/lib/db';

export function errorResponse(status: number, message: string): Response {
  return Response.json({ error: message }, { status });
}

/** Checks the collection name in the URL, e.g. /api/carriers. */
export function parseCollection(
  name: string
): { collection: CollectionName } | { error: Response } {
  if (isCollectionName(name)) return { collection: name };
  return {
    error: errorResponse(
      404,
      `"${name}" is not a record type. Use one of: carriers, drivers, trucks, brokers, loads, problems, invoices, documents, calls.`
    ),
  };
}

/**
 * Reads a request body shaped like `{ "fields": { ... }, "reason": "optional text" }`.
 */
export async function readFieldsBody(
  request: Request
): Promise<{ fields: Record<string, unknown>; reason: string | null } | { error: Response }> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return { error: errorResponse(400, 'Send the data as JSON, for example {"fields": {"name": "ABC Trucking"}}.') };
  }

  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return { error: errorResponse(400, 'Send an object like {"fields": {...}, "reason": "..."}.') };
  }
  const { fields, reason } = body as { fields?: unknown; reason?: unknown };
  if (typeof fields !== 'object' || fields === null || Array.isArray(fields)) {
    return { error: errorResponse(400, 'Put the record data inside "fields", for example {"fields": {"name": "ABC Trucking"}}.') };
  }
  if (reason !== undefined && reason !== null && typeof reason !== 'string') {
    return { error: errorResponse(400, '"reason" must be text.') };
  }
  return { fields: fields as Record<string, unknown>, reason: (reason as string | null | undefined) ?? null };
}

/** Turns storage errors into clear API responses. */
export function handleStorageError(error: unknown): Response {
  if (error instanceof RecordNotFoundError) return errorResponse(404, error.message);
  if (error instanceof InvalidRecordError) return errorResponse(400, error.message);
  console.error(error);
  const message = error instanceof Error ? error.message : 'Unknown error';
  return errorResponse(500, `Could not save or read data: ${message}`);
}
