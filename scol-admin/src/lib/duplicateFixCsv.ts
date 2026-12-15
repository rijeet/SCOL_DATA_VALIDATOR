import { apiDownload, apiFetch } from './api';
import {
  uploadPrivateObject,
  type PrivateObjectUpload,
} from './privateObjectUpload';

export type DuplicateFixResult = {
  updated: number;
  deleted: number;
  skipped: { rowId: string; reason: string }[];
  batchesTouched: number;
};

/** Downloads one CSV with every duplicate row across all unpublished course batches. */
export async function exportDuplicatesCsv(): Promise<void> {
  const date = new Date().toISOString().slice(0, 10);
  await apiDownload(
    '/data-entry/unpublished/duplicates/export.csv',
    `unpublished_duplicates_${date}.csv`,
  );
}

/**
 * Uploads the edited duplicates CSV, then applies it: rows are patched by rowId,
 * exported rows removed from the file are deleted.
 */
export async function applyDuplicatesCsv(file: File): Promise<DuplicateFixResult> {
  const signed = await apiFetch<{ csv: PrivateObjectUpload }>(
    '/data-entry/unpublished/duplicates/apply-upload-url',
    {
      method: 'POST',
      body: JSON.stringify({ fileName: file.name, fileSizeBytes: file.size }),
    },
  );
  await uploadPrivateObject(file, signed.csv);
  return apiFetch<DuplicateFixResult>(
    '/data-entry/unpublished/duplicates/apply-confirm',
    { method: 'POST', body: JSON.stringify({}) },
  );
}
