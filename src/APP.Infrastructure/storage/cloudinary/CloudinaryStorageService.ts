import {
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { v2 as cloudinary } from 'cloudinary';
import type {
  IStorageService,
  StorageUploadTicket,
} from '@shared/interfaces/IStorageService.interface';

/** Raw (non-image) files, delivered only through signed URLs. */
const RESOURCE_TYPE = 'raw';
const DELIVERY_TYPE = 'authenticated';

type CloudinaryResource = { public_id: string; version?: number };

type CloudinaryApiError = {
  error?: { message?: string; http_code?: number };
  http_code?: number;
  message?: string;
};

function httpCodeOf(err: unknown): number | undefined {
  const e = err as CloudinaryApiError;
  return e?.error?.http_code ?? e?.http_code;
}

function messageOf(err: unknown): string {
  const e = err as CloudinaryApiError;
  return (
    e?.error?.message ??
    (typeof e?.message === 'string' ? e.message : undefined) ??
    'Unknown Cloudinary error'
  );
}

/**
 * Private scol-data storage (CSV and helper markdown) on Cloudinary.
 *
 * The storage key is used as the full raw public_id, extension included
 * (e.g. data-entry/gb/uni/file.csv). Files are uploaded as `authenticated`,
 * so they can only be read through signed URLs.
 */
@Injectable()
export class CloudinaryStorageService implements IStorageService {
  private readonly configured: boolean;
  private readonly cloudName: string;
  private readonly apiKey: string;
  private readonly apiSecret: string;

  constructor(private readonly config: ConfigService) {
    const storage = this.config.get<{
      cloudName?: string;
      apiKey?: string;
      apiSecret?: string;
    }>('storage');
    this.cloudName = storage?.cloudName?.trim() ?? '';
    this.apiKey = storage?.apiKey?.trim() ?? '';
    this.apiSecret = storage?.apiSecret?.trim() ?? '';
    this.configured = Boolean(this.cloudName && this.apiKey && this.apiSecret);
    if (this.configured) {
      cloudinary.config({
        cloud_name: this.cloudName,
        api_key: this.apiKey,
        api_secret: this.apiSecret,
        secure: true,
      });
    }
  }

  private assertConfigured(): void {
    if (!this.configured) {
      throw new ServiceUnavailableException(
        'Private storage is not configured. Set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET.',
      );
    }
  }

  private unavailable(err: unknown, action: string): ServiceUnavailableException {
    if (httpCodeOf(err) === 420) {
      return new ServiceUnavailableException(
        `Cloudinary API rate limit reached (resets hourly). ${messageOf(err)}`,
      );
    }
    return new ServiceUnavailableException(
      `Cloudinary could not ${action}: ${messageOf(err)}`,
    );
  }

  async createUploadTicket(key: string): Promise<StorageUploadTicket> {
    this.assertConfigured();
    const timestamp = String(Math.round(Date.now() / 1000));
    const signed: Record<string, string> = {
      public_id: key,
      type: DELIVERY_TYPE,
      overwrite: 'true',
      invalidate: 'true',
      timestamp,
    };
    const signature = cloudinary.utils.api_sign_request(signed, this.apiSecret);
    return {
      uploadUrl: `https://api.cloudinary.com/v1_1/${this.cloudName}/${RESOURCE_TYPE}/upload`,
      storageKey: key,
      fields: { ...signed, api_key: this.apiKey, signature },
    };
  }

  /** Resource metadata, or null when the key does not exist. */
  private async findResource(key: string): Promise<CloudinaryResource | null> {
    this.assertConfigured();
    try {
      return (await cloudinary.api.resource(key, {
        resource_type: RESOURCE_TYPE,
        type: DELIVERY_TYPE,
      })) as CloudinaryResource;
    } catch (err: unknown) {
      if (httpCodeOf(err) === 404) {
        return null;
      }
      throw this.unavailable(err, `look up "${key}"`);
    }
  }

  private signedUrl(key: string, version?: number): string {
    return cloudinary.url(key, {
      resource_type: RESOURCE_TYPE,
      type: DELIVERY_TYPE,
      sign_url: true,
      secure: true,
      ...(version ? { version } : {}),
    });
  }

  async generateDownloadUrl(key: string): Promise<string> {
    const resource = await this.findResource(key);
    if (!resource) {
      throw new NotFoundException(`File not found: ${key}`);
    }
    return this.signedUrl(key, resource.version);
  }

  async objectExists(key: string): Promise<boolean> {
    return (await this.findResource(key)) !== null;
  }

  async deleteObject(key: string): Promise<void> {
    this.assertConfigured();
    try {
      await cloudinary.uploader.destroy(key, {
        resource_type: RESOURCE_TYPE,
        type: DELIVERY_TYPE,
        invalidate: true,
      });
    } catch (err: unknown) {
      throw this.unavailable(err, `delete "${key}"`);
    }
  }

  /** Every raw authenticated public_id under `prefix` (recursive, paginated). */
  private async listAll(prefix: string): Promise<string[]> {
    this.assertConfigured();
    const out: string[] = [];
    let nextCursor: string | undefined;
    try {
      do {
        const res = await cloudinary.api.resources({
          resource_type: RESOURCE_TYPE,
          type: DELIVERY_TYPE,
          prefix,
          max_results: 500,
          ...(nextCursor ? { next_cursor: nextCursor } : {}),
        });
        for (const r of (res.resources ?? []) as CloudinaryResource[]) {
          out.push(r.public_id);
        }
        nextCursor = res.next_cursor as string | undefined;
      } while (nextCursor);
    } catch (err: unknown) {
      throw this.unavailable(err, `list "${prefix}"`);
    }
    return out;
  }

  async listCommonPrefixes(prefix: string): Promise<string[]> {
    const normalized = prefix.endsWith('/') ? prefix : `${prefix}/`;
    const prefixes = new Set<string>();
    for (const id of await this.listAll(normalized)) {
      const rest = id.slice(normalized.length);
      const slash = rest.indexOf('/');
      if (slash > 0) {
        prefixes.add(`${normalized}${rest.slice(0, slash + 1)}`);
      }
    }
    return [...prefixes].sort((a, b) => a.localeCompare(b));
  }

  async listObjectKeys(prefix: string): Promise<string[]> {
    const normalized = prefix.endsWith('/') ? prefix : `${prefix}/`;
    return (await this.listAll(normalized)).filter((id) => {
      const rest = id.slice(normalized.length);
      return rest.length > 0 && !rest.includes('/');
    });
  }

  async getObjectAsText(key: string): Promise<string> {
    const url = await this.generateDownloadUrl(key);
    const res = await fetch(url);
    if (!res.ok) {
      throw new NotFoundException(
        `Could not download "${key}" from Cloudinary (${res.status}).`,
      );
    }
    return res.text();
  }
}
