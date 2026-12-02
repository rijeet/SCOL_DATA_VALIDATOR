/**
 * Upload ticket for a browser-direct upload to private storage.
 * The browser POSTs multipart form data: `file` plus every entry in `fields`.
 */
export interface StorageUploadTicket {
  uploadUrl: string;
  storageKey: string;
  fields: Record<string, string>;
}

/**
 * Storage Service Interface
 *
 * Abstraction for private object storage (Cloudinary authenticated raw assets).
 * Files are uploaded directly from the browser; the API only signs requests.
 */
export interface IStorageService {
  createUploadTicket(key: string): Promise<StorageUploadTicket>;
  generateDownloadUrl(key: string): Promise<string>;
  objectExists(key: string): Promise<boolean>;
  deleteObject(key: string): Promise<void>;
  /** List immediate child "folders" under `prefix`. */
  listCommonPrefixes(prefix: string): Promise<string[]>;
  /** List object keys directly under `prefix` (non-recursive). */
  listObjectKeys(prefix: string): Promise<string[]>;
  getObjectAsText(key: string): Promise<string>;
}
