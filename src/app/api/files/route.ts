import { createRecord, getRecord, updateRecord, type CollectionName } from '@/lib/db';
import { ALLOWED_FILE_TYPES, DOC_TYPE_LABELS, MAX_FILE_BYTES } from '@/lib/documents';
import { saveFile } from '@/lib/fileStore';
import { errorResponse, handleStorageError } from '@/lib/http';
import { withCarrierDefaults } from '@/lib/carrierReadiness';
import type { Carrier, CarrierDocumentType } from '@/types/carrier';
import type { DocOwnerType, DocType, DocumentFields } from '@/types/document';

const OWNER_COLLECTION: Record<DocOwnerType, CollectionName> = { carrier: 'carriers', driver: 'drivers', truck: 'trucks', broker: 'brokers', load: 'loads' };

/** A new file moves the carrier's document list from Missing/Requested to Received (a person still has to check it). */
async function markCarrierDocumentReceived(carrierId: string, type: DocType, expiresOn: string | null, by: string) {
  const carrier = withCarrierDefaults((await getRecord('carriers', carrierId)) as Carrier);
  const doc = carrier.documents[type as CarrierDocumentType];
  if (!doc) return;
  const documents = { ...carrier.documents, [type]: { ...doc, status: 'received', expiresOn: expiresOn ?? (doc.status === 'needs_replacement' ? null : doc.expiresOn) } };
  await updateRecord('carriers', carrierId, { documents }, `File received (by ${by})`);
}

/**
 * POST /api/files (multipart form): file, ownerType, ownerId, type, note?, expiresOn?, uploadedBy
 * Saves the file in the private .data/files folder and creates a document record (status "Received").
 */
export async function POST(request: Request) {
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return errorResponse(400, 'Send the file as a form upload.');
  }
  const file = form.get('file');
  const ownerType = String(form.get('ownerType') ?? '') as DocOwnerType;
  const ownerId = String(form.get('ownerId') ?? '');
  const type = String(form.get('type') ?? '') as DocType;
  const uploadedBy = String(form.get('uploadedBy') ?? '').trim();

  if (!(file instanceof File) || file.size === 0) return errorResponse(400, 'Pick a file to upload.');
  if (!(ownerType in OWNER_COLLECTION) || !ownerId) return errorResponse(400, 'Say who the file belongs to (carrier, driver, truck, broker or load).');
  if (!(type in DOC_TYPE_LABELS)) return errorResponse(400, 'Pick the document type.');
  if (!uploadedBy) return errorResponse(400, 'Enter your name first.');
  const extension = ALLOWED_FILE_TYPES[file.type];
  if (!extension) return errorResponse(415, 'Only PDF, photos (JPG, PNG, WEBP, HEIC, GIF) and Word files can be uploaded.');
  if (file.size > MAX_FILE_BYTES) return errorResponse(413, 'The file is bigger than 20 MB. Send a smaller copy.');

  try {
    await getRecord(OWNER_COLLECTION[ownerType], ownerId); // the owner must exist
    const storedAs = await saveFile(new Uint8Array(await file.arrayBuffer()), extension);
    const expires = String(form.get('expiresOn') ?? '');
    const fields: DocumentFields = {
      ownerType,
      ownerId,
      loadId: ownerType === 'load' ? ownerId : null,
      type,
      status: 'received',
      fileName: file.name.slice(0, 200),
      storedAs,
      mimeType: file.type,
      sizeBytes: file.size,
      uploadedBy,
      uploadedAt: new Date().toISOString(),
      expiresOn: /^\d{4}-\d{2}-\d{2}$/.test(expires) ? expires : null,
      note: String(form.get('note') ?? '').slice(0, 500),
    };
    const record = await createRecord('documents', { ...fields, title: `${DOC_TYPE_LABELS[type]}: ${fields.fileName}` }, `File uploaded: ${DOC_TYPE_LABELS[type]} (by ${uploadedBy})`);
    if (ownerType === 'carrier') await markCarrierDocumentReceived(ownerId, type, fields.expiresOn, uploadedBy);
    return Response.json({ record }, { status: 201 });
  } catch (error) {
    return handleStorageError(error);
  }
}
