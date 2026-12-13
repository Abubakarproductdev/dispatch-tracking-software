/** Server-side invoice rules: no duplicate invoice number for the same carrier. */
import { getRecord, listRecords } from '@/lib/db';
import { isDuplicateNumber } from '@/lib/invoices';
import type { Invoice } from '@/types/invoice';

export async function checkInvoiceSave(fields: Record<string, unknown>, selfId: string | null): Promise<string | null> {
  if (!('invoiceNumber' in fields) && !('carrierId' in fields)) return null;
  const current = selfId ? ((await getRecord('invoices', selfId)) as Invoice) : null;
  const invoiceNumber = String(fields.invoiceNumber ?? current?.invoiceNumber ?? '');
  const carrierId = ('carrierId' in fields ? fields.carrierId : current?.carrierId) as string | null;
  const all = (await listRecords('invoices', { carrierId: carrierId ?? null })) as Invoice[];
  return isDuplicateNumber(all, carrierId ?? null, invoiceNumber, selfId)
    ? `Invoice number ${invoiceNumber.trim()} is already used for this carrier. Use a different number.`
    : null;
}
