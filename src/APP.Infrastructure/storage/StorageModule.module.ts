import { Module } from '@nestjs/common';
import { CloudinaryStorageService } from './cloudinary/CloudinaryStorageService';
import { PublicAssetStorageService } from './spaces/PublicAssetStorageService';
import { IStorageService } from '@shared/tokens/injection.tokens';

/**
 * Storage Module (Infrastructure)
 *
 * Private scol-data (Cloudinary) via IStorageService; public scol-assets
 * (DigitalOcean Spaces) via PublicAssetStorageService (university logo/cover).
 */
@Module({
  providers: [
    {
      provide: IStorageService,
      useClass: CloudinaryStorageService,
    },
    PublicAssetStorageService,
  ],
  exports: [IStorageService, PublicAssetStorageService],
})
export class StorageModule {}
