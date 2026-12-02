import { ApiProperty } from '@nestjs/swagger';

export class DownloadUrlResponseDto {
  @ApiProperty({
    description: 'Presigned URL for direct download from storage',
    example: 'https://res.cloudinary.com/<cloud>/raw/authenticated/s--sig--/documents/...',
  })
  url!: string;
}
