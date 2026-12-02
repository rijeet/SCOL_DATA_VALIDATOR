import { ApiProperty } from '@nestjs/swagger';

export class ConfirmUniversityImageUploadResponseDto {
  @ApiProperty({
    example:
      'https://scol-assets.sgp1.cdn.digitaloceanspaces.com/universities/anglia-ruskin-university-aru/logo?v=1',
  })
  fileUrl!: string;
}
