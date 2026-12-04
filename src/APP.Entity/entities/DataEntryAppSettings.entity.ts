import { Entity, Column, Index } from 'typeorm';
import { AutoMap } from '@automapper/classes';
import { BaseEntity } from './BaseEntity.template';

/** Admin-controlled runtime toggles (e.g. emergency export of all rows). */
@Entity('DataEntryAppSettings')
export class DataEntryAppSettings extends BaseEntity {
  @Index({ unique: true })
  @Column({ name: 'key', type: 'varchar', length: 100 })
  @AutoMap()
  key!: string;

  @Column({ name: 'value', type: 'text' })
  @AutoMap()
  value!: string;

  @Column({ name: 'updatedByUserId', type: 'uuid', nullable: true })
  @AutoMap()
  updatedByUserId?: string | null;
}
