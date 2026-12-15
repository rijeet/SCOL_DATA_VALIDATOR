import { ApiProperty } from '@nestjs/swagger';

export class DuplicateFixSkipDto {
  @ApiProperty()
  rowId!: string;

  @ApiProperty()
  reason!: string;
}

export class DuplicateFixResultDto {
  @ApiProperty()
  updated!: number;

  @ApiProperty()
  deleted!: number;

  @ApiProperty({ type: [DuplicateFixSkipDto] })
  skipped!: DuplicateFixSkipDto[];

  @ApiProperty()
  batchesTouched!: number;
}
