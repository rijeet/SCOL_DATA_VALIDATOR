/**
 * Object-storage configuration loader.
 * Private scol-data lives in Cloudinary; public scol-assets in DigitalOcean Spaces.
 * Loaded via ConfigModule.forRoot({ load: [storageConfig] }).
 */
export default () => ({
  storage: {
    provider: 'cloudinary',
    cloudName: process.env.CLOUDINARY_CLOUD_NAME,
    apiKey: process.env.CLOUDINARY_API_KEY,
    apiSecret: process.env.CLOUDINARY_API_SECRET,
  },
  assets: {
    endpoint: process.env.ASSETS_S3_ENDPOINT,
    region: process.env.ASSETS_S3_REGION,
    bucketName: process.env.ASSETS_S3_BUCKET_NAME,
    accessKeyId: process.env.ASSETS_S3_ACCESS_KEY_ID,
    secretAccessKey: process.env.ASSETS_S3_SECRET_ACCESS_KEY,
    publicBaseUrl: process.env.ASSETS_PUBLIC_BASE_URL,
  },
});
