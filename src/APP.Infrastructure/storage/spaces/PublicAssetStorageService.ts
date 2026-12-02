import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  S3Client,
  PutObjectCommand,
  HeadObjectCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

const DEFAULT_UPLOAD_URL_EXPIRES_IN = 900;

export interface PublicAssetHead {
  contentType: string | null;
  size: number;
}

/** Build a cache-busted public Spaces CDN URL for an asset object. */
export function publicAssetFileUrl(
  publicBaseUrl: string,
  key: string,
  version: number,
): string {
  const path = key.split('/').map((part) => encodeURIComponent(part)).join('/');
  return `${publicBaseUrl.replace(/\/+$/, '')}/${path}?v=${version}`;
}

/**
 * Presign and head objects in the DigitalOcean Spaces university-image bucket.
 * Separate from CloudinaryStorageService (private scol-data).
 *
 * Browser PUT requires Spaces CORS to allow the admin origins, Content-Type and
 * x-amz-acl headers. The returned public URL uses the Spaces CDN hostname.
 */
@Injectable()
export class PublicAssetStorageService {
  private readonly client: S3Client | null;
  private readonly bucket: string;
  private readonly publicBaseUrl: string;

  constructor(private readonly config: ConfigService) {
    const assets = this.config.get<{
      endpoint?: string;
      region?: string;
      bucketName?: string;
      accessKeyId?: string;
      secretAccessKey?: string;
      publicBaseUrl?: string;
    }>('assets');

    this.bucket = assets?.bucketName?.trim() ?? '';
    this.publicBaseUrl = assets?.publicBaseUrl?.trim() ?? '';
    const keyId = assets?.accessKeyId?.trim() ?? '';
    const secretAccessKey = assets?.secretAccessKey?.trim() ?? '';
    const endpoint = assets?.endpoint?.trim();
    const region = assets?.region?.trim();

    if (keyId && secretAccessKey && endpoint && region && this.bucket) {
      this.client = new S3Client({
        endpoint,
        region,
        credentials: { accessKeyId: keyId, secretAccessKey },
        forcePathStyle: false,
      });
    } else {
      this.client = null;
    }
  }

  async generateUploadUrl(
    key: string,
    mimeType: string,
    expiresInSeconds: number = DEFAULT_UPLOAD_URL_EXPIRES_IN,
  ): Promise<string> {
    const command = new PutObjectCommand({
      Bucket: this.requireBucket(),
      Key: key,
      ContentType: mimeType,
      ACL: 'public-read',
    });
    return getSignedUrl(this.requireClient(), command, {
      expiresIn: expiresInSeconds,
      unhoistableHeaders: new Set(['x-amz-acl']),
    });
  }

  async head(key: string): Promise<PublicAssetHead | null> {
    try {
      const res = await this.requireClient().send(
        new HeadObjectCommand({ Bucket: this.requireBucket(), Key: key }),
      );
      return {
        contentType: res.ContentType ?? null,
        size: res.ContentLength ?? 0,
      };
    } catch (err: unknown) {
      const code = (err as { name?: string; $metadata?: { httpStatusCode?: number } });
      if (code?.name === 'NotFound' || code?.name === 'NoSuchKey' || code?.$metadata?.httpStatusCode === 404) {
        return null;
      }
      throw err;
    }
  }

  fileUrl(key: string, version: number): string {
    if (!this.publicBaseUrl) {
      throw new ServiceUnavailableException(
        'Public asset storage is not configured. Set ASSETS_PUBLIC_BASE_URL.',
      );
    }
    return publicAssetFileUrl(this.publicBaseUrl, key, version);
  }

  private requireClient(): S3Client {
    if (!this.client) {
      throw new ServiceUnavailableException(
        'Public asset storage is not configured. Set ASSETS_S3_ENDPOINT, ASSETS_S3_REGION, ASSETS_S3_ACCESS_KEY_ID, ASSETS_S3_SECRET_ACCESS_KEY, and ASSETS_S3_BUCKET_NAME.',
      );
    }
    return this.client;
  }

  private requireBucket(): string {
    if (!this.bucket) {
      throw new ServiceUnavailableException(
        'Public asset storage is not configured. Set ASSETS_S3_BUCKET_NAME.',
      );
    }
    return this.bucket;
  }
}
