/** Signed Cloudinary upload ticket returned by the API. */
export type PrivateObjectUpload = {
  uploadUrl: string;
  storageKey: string;
  fields: Record<string, string>;
};

export async function uploadPrivateObject(
  file: File,
  ticket: PrivateObjectUpload,
): Promise<void> {
  if (!ticket.uploadUrl) {
    throw new Error('The server did not return an upload URL.');
  }
  const body = new FormData();
  for (const [name, value] of Object.entries(ticket.fields ?? {})) {
    body.append(name, value);
  }
  body.append('file', file);
  const res = await fetch(ticket.uploadUrl, { method: 'POST', body });
  if (!res.ok) {
    let detail = '';
    try {
      const json = (await res.json()) as { error?: { message?: string } };
      detail = json?.error?.message ?? '';
    } catch {
      /* non-JSON error body */
    }
    throw new Error(
      `Upload failed (${res.status})${detail ? `: ${detail}` : ''}. Please try again.`,
    );
  }
}
