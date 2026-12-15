import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { In } from 'typeorm';
import { AppDbContext } from '@infra/db/typeorm/AppDbContext';
import type { IStorageService as StorageClient } from '@shared/interfaces/IStorageService.interface';
import { IStorageService } from '@shared/tokens/injection.tokens';
import { DataEntryCourseRows } from '@entity/entities/DataEntryCourseRows.entity';
import { DATA_ENTRY_MAX_FILE_BYTES } from '@shared/constants/dataEntryCloud.constants';
import { GenerateApplyFilledUploadUrlRequestDto } from '@shared/dtos/data-entry/GenerateApplyFilledUploadUrlRequestDto';
import { DuplicateFixResultDto } from '@shared/dtos/data-entry/DuplicateFixResultDto';
import { courseCommissionAmount } from '@shared/validation/courseCommissionAmount';
import { isCourseRowFieldBlocking } from '@shared/validation/courseRowFieldValidation';
import { parseCsv } from '../common/engine/CsvParser';
import type { CsvRow } from '../common/abstractions/CsvImportProcessor';
import { CourseRowValidator } from '../course/validators/CourseRowValidator';
import { normalizeCourseCsvRow } from '../course/dto/CourseImportRowTypes';
import { normalizeStagingCourseRow } from './courseStagingHeaders';
import { findCourseDuplicates } from './courseDuplicates';
import { DataEntryStorageKeyBuilder } from './DataEntryStorageKeyBuilder';
import type { PrivateObjectUpload } from './DataEntryUploadService';
import { DataEntryDashboardService } from './DataEntryDashboardService';
import { DataEntryStagingService } from './DataEntryStagingService';
import { DataEntryUnpublishedCourseService } from './DataEntryUnpublishedCourseService';

/** Columns of the duplicate-fix CSV. rowId matches; groupNo and uniName are reference only. */
export const DUPLICATE_FIX_CSV_HEADERS = [
  'rowId',
  'groupNo',
  'uniName',
  'degreeName',
  'courseName',
  'programmeName',
  'intakeInfo',
  'tuitionFee',
  'courseUrlExternal',
] as const;

const EDITABLE_FIELDS = [
  'degreeName',
  'courseName',
  'programmeName',
  'intakeInfo',
  'tuitionFee',
  'courseUrlExternal',
] as const;

const CHUNK_SIZE = 200;

function csvCell(value: unknown): string {
  let s = String(value ?? '');
  if (/^[=+\-@]/.test(s)) s = `\t${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

type DuplicateEntry = {
  row: DataEntryCourseRows;
  groupNo: number;
  uniName: string;
};

/**
 * Export every duplicate row from all unpublished course batches as one CSV,
 * then apply the edited file: rows present are patched, exported rows missing
 * from the file are deleted (a whole group is never deleted).
 */
@Injectable()
export class DataEntryDuplicateFixService {
  constructor(
    private readonly db: AppDbContext,
    @Inject(IStorageService) private readonly storage: StorageClient,
    private readonly keys: DataEntryStorageKeyBuilder,
    private readonly courseValidator: CourseRowValidator,
    private readonly dashboard: DataEntryDashboardService,
    private readonly staging: DataEntryStagingService,
    private readonly unpublished: DataEntryUnpublishedCourseService,
  ) {}

  private async collect(): Promise<DuplicateEntry[]> {
    const loaded = await this.unpublished.loadLatest();
    const out: DuplicateEntry[] = [];
    let groupNo = 0;
    for (const { batch, rows } of loaded) {
      for (const group of findCourseDuplicates(rows)) {
        groupNo += 1;
        for (const row of group) {
          out.push({
            row,
            groupNo,
            uniName: (row.fields.uniName ?? '').trim() || batch.universityKey,
          });
        }
      }
    }
    return out;
  }

  async exportCsv(): Promise<{ csv: string; filename: string }> {
    const entries = await this.collect();
    const lines = [DUPLICATE_FIX_CSV_HEADERS.join(',')];
    for (const { row, groupNo, uniName } of entries) {
      lines.push(
        [
          row.id,
          groupNo,
          uniName,
          ...EDITABLE_FIELDS.map((f) => row.fields[f] ?? ''),
        ]
          .map(csvCell)
          .join(','),
      );
    }
    const date = new Date().toISOString().slice(0, 10);
    return {
      csv: `﻿${lines.join('\r\n')}\r\n`,
      filename: `unpublished_duplicates_${date}.csv`,
    };
  }

  async generateUploadUrl(dto: GenerateApplyFilledUploadUrlRequestDto) {
    if (!dto.fileName.toLowerCase().endsWith('.csv')) {
      throw new BadRequestException('Only .csv files are accepted');
    }
    if (dto.fileSizeBytes < 1 || dto.fileSizeBytes > DATA_ENTRY_MAX_FILE_BYTES) {
      throw new BadRequestException(
        `File size must be between 1 byte and ${DATA_ENTRY_MAX_FILE_BYTES} bytes`,
      );
    }
    const csv: PrivateObjectUpload = await this.storage.createUploadTicket(
      this.keys.duplicateFixCsvPublicId(),
    );
    return { csv };
  }

  async confirmAndApply(): Promise<DuplicateFixResultDto> {
    const key = this.keys.duplicateFixCsvPublicId();
    if (!(await this.storage.objectExists(key))) {
      throw new BadRequestException('Duplicate fix CSV not found. Upload it first.');
    }
    return this.applyCsvText(await this.storage.getObjectAsText(key));
  }

  async applyCsvText(csvText: string): Promise<DuplicateFixResultDto> {
    const parsed = parseCsv(csvText.replace(/^﻿/, ''));
    if (parsed.length > 0 && !Object.keys(parsed[0]).includes('rowId')) {
      throw new BadRequestException('Duplicate fix CSV must include a rowId column');
    }

    const result: DuplicateFixResultDto = {
      updated: 0,
      deleted: 0,
      skipped: [],
      batchesTouched: 0,
    };

    const entries = await this.collect();
    const byId = new Map(entries.map((e) => [e.row.id, e]));
    const incoming = new Map<string, CsvRow>();
    for (const raw of parsed) {
      const id = String(raw.rowId ?? '').trim();
      if (!id) {
        result.skipped.push({ rowId: '', reason: 'rowId is required' });
      } else if (incoming.has(id)) {
        result.skipped.push({ rowId: id, reason: 'rowId repeated in file' });
      } else if (!byId.has(id)) {
        result.skipped.push({
          rowId: id,
          reason: 'not a current duplicate row (already fixed or unknown)',
        });
      } else {
        incoming.set(id, raw);
      }
    }

    // Deletions: rows of the duplicate set left out of the file, unless the whole group was removed.
    const keptPerGroup = new Map<number, number>();
    for (const e of entries) {
      if (incoming.has(e.row.id)) {
        keptPerGroup.set(e.groupNo, (keptPerGroup.get(e.groupNo) ?? 0) + 1);
      }
    }
    const toDelete: DuplicateEntry[] = [];
    const refusedGroups = new Set<number>();
    for (const e of entries) {
      if (incoming.has(e.row.id)) continue;
      if (!keptPerGroup.get(e.groupNo)) {
        if (!refusedGroups.has(e.groupNo)) {
          refusedGroups.add(e.groupNo);
          result.skipped.push({
            rowId: e.row.id,
            reason: `group ${e.groupNo}: every row was removed; keep at least one, nothing deleted`,
          });
        }
        continue;
      }
      toDelete.push(e);
    }

    // Group work by batch: one transaction per batch.
    let refreshUser: string | null = null;
    const batchIds = new Set<string>();
    const patchByBatch = new Map<string, DuplicateEntry[]>();
    for (const [id] of incoming) {
      const e = byId.get(id)!;
      const list = patchByBatch.get(e.row.batchId) ?? [];
      list.push(e);
      patchByBatch.set(e.row.batchId, list);
      batchIds.add(e.row.batchId);
    }
    const deleteByBatch = new Map<string, string[]>();
    for (const e of toDelete) {
      const list = deleteByBatch.get(e.row.batchId) ?? [];
      list.push(e.row.id);
      deleteByBatch.set(e.row.batchId, list);
      batchIds.add(e.row.batchId);
    }

    for (const batchId of batchIds) {
      try {
        const { updated, deleted } = await this.applyToBatch(
          batchId,
          patchByBatch.get(batchId) ?? [],
          deleteByBatch.get(batchId) ?? [],
          incoming,
        );
        result.updated += updated;
        result.deleted += deleted;
        if (updated || deleted) {
          result.batchesTouched += 1;
          const b = await this.staging.getBatch(batchId);
          refreshUser ??= b.createdByUserId ?? b.id;
          await this.staging.recomputeBatchCounts(batchId);
        }
      } catch (err) {
        result.skipped.push({
          rowId: '',
          reason: `batch ${batchId} failed: ${(err as Error).message}`,
        });
      }
    }

    if (refreshUser) {
      await this.dashboard.refresh(refreshUser);
    }
    return result;
  }

  private async applyToBatch(
    batchId: string,
    patches: DuplicateEntry[],
    deleteIds: string[],
    incoming: Map<string, CsvRow>,
  ): Promise<{ updated: number; deleted: number }> {
    const batch = await this.staging.getBatch(batchId);
    const uniCommission = await this.staging.getUniversityCommissionForBatch(batch);
    let updated = 0;
    let deleted = 0;

    await this.db.transaction(async (manager) => {
      for (let i = 0; i < patches.length; i += CHUNK_SIZE) {
        const changed: DataEntryCourseRows[] = [];
        for (const { row } of patches.slice(i, i + CHUNK_SIZE)) {
          const raw = incoming.get(row.id)!;
          const next: Record<string, string> = {};
          for (const f of EDITABLE_FIELDS) {
            if (!(f in raw)) continue;
            const value = String(raw[f] ?? '').trim();
            if (value !== (row.fields[f] ?? '').trim()) next[f] = value;
          }
          if (Object.keys(next).length === 0) continue;
          const merged = { ...row.fields, ...next };
          if (uniCommission) {
            merged.commission = courseCommissionAmount({
              commissionType: uniCommission.commissionType,
              commission: uniCommission.commission,
              tuitionFee: merged.tuitionFee ?? '',
            });
          }
          const normalized = normalizeStagingCourseRow(merged as CsvRow);
          if (row.fields.courseKey) normalized.courseKey = row.fields.courseKey;
          const fieldErrors = this.courseValidator.validateRowFieldErrors(
            normalizeCourseCsvRow(normalized as CsvRow),
          );
          row.fields = normalized;
          row.fieldErrors = fieldErrors;
          row.isValid = !Object.keys(fieldErrors).some(isCourseRowFieldBlocking);
          changed.push(row);
        }
        if (changed.length) await manager.save(DataEntryCourseRows, changed);
        updated += changed.length;
      }

      if (deleteIds.length === 0) return;
      for (let i = 0; i < deleteIds.length; i += CHUNK_SIZE) {
        const res = await manager.delete(DataEntryCourseRows, {
          id: In(deleteIds.slice(i, i + CHUNK_SIZE)),
          batchId,
        });
        deleted += res.affected ?? 0;
      }

      // Keep rowIndex contiguous (1..n) so the row editor can step through the batch.
      // Two passes avoid clashing with the unique (batchId, rowIndex) index.
      await manager.query(
        `UPDATE "DataEntryCourseRows" SET "rowIndex" = -"rowIndex" WHERE "batchId" = $1`,
        [batchId],
      );
      await manager.query(
        `UPDATE "DataEntryCourseRows" r SET "rowIndex" = s.n
           FROM (SELECT id, ROW_NUMBER() OVER (ORDER BY -"rowIndex") AS n
                   FROM "DataEntryCourseRows" WHERE "batchId" = $1) s
          WHERE r.id = s.id`,
        [batchId],
      );
    });

    return { updated, deleted };
  }
}
