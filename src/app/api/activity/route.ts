import { isCollectionName, listActivity } from '@/lib/db';
import { errorResponse, handleStorageError } from '@/lib/http';

/** GET /api/activity?collection=loads&recordId=<id>&limit=50 → newest changes first */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const collection = params.get('collection');
  if (collection && !isCollectionName(collection)) {
    return errorResponse(404, `"${collection}" is not a record type.`);
  }
  const limitText = params.get('limit');
  const limit = limitText ? Number(limitText) : undefined;
  if (limit !== undefined && (!Number.isInteger(limit) || limit < 1)) {
    return errorResponse(400, '"limit" must be a whole number above 0.');
  }
  try {
    const entries = await listActivity({
      collection: collection && isCollectionName(collection) ? collection : undefined,
      recordId: params.get('recordId') ?? undefined,
      limit,
    });
    return Response.json({ activity: entries });
  } catch (error) {
    return handleStorageError(error);
  }
}
