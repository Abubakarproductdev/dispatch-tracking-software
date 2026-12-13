import { deleteRecord, getRecord } from '@/lib/db';
import { ALLOWED_FILE_TYPES } from '@/lib/documents';
import { deleteFile, readFile } from '@/lib/fileStore';
import { errorResponse, handleStorageError } from '@/lib/http';
import type { DocumentRecord } from '@/types/document';

/** GET /api/files/:documentId → the file (opened in the browser; downloads with ?download=1). */
export async function GET(request: Request, ctx: RouteContext<'/api/files/[id]'>) {
  const { id } = await ctx.params;
  try {
    const doc = (await getRecord('documents', id)) as DocumentRecord;
    const bytes = await readFile(doc.storedAs);
    const type = doc.mimeType in ALLOWED_FILE_TYPES ? doc.mimeType : 'application/octet-stream';
    const download = new URL(request.url).searchParams.get('download') === '1';
    const safeName = doc.fileName.replace(/[^\w.\- ]+/g, '_') || 'file';
    return new Response(new Uint8Array(bytes), {
      headers: {
        'Content-Type': type,
        'Content-Disposition': `${download ? 'attachment' : 'inline'}; filename="${safeName}"`,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'private, no-store',
      },
    });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return errorResponse(404, 'The file is missing from the server folder.');
    return handleStorageError(error);
  }
}

/** DELETE /api/files/:documentId?reason=… → removes the record and the file. */
export async function DELETE(request: Request, ctx: RouteContext<'/api/files/[id]'>) {
  const { id } = await ctx.params;
  const reason = new URL(request.url).searchParams.get('reason');
  if (!reason?.trim()) return errorResponse(400, 'Say why the file is being deleted.');
  try {
    const doc = (await getRecord('documents', id)) as DocumentRecord;
    await deleteRecord('documents', id, reason);
    await deleteFile(doc.storedAs);
    return Response.json({ ok: true });
  } catch (error) {
    return handleStorageError(error);
  }
}
