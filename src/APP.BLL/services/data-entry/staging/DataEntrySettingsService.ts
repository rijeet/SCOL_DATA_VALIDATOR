import { Injectable, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AppDbContext } from '@infra/db/typeorm/AppDbContext';
import { DataEntryAppSettings } from '@entity/entities/DataEntryAppSettings.entity';
import {
  DEFAULT_COURSE_NAME_BANNED_WORDS,
  getCourseNameBannedWords,
  setCourseNameBannedWords,
} from '@shared/validation/courseRowFieldValidation';

const EXPORT_ALL_ROWS_KEY = 'exportAllRows';

/** Parses a JSON string array env value; returns null when unset or invalid. */
function parseJsonStringArray(raw: string | undefined): string[] | null {
  const text = (raw ?? '').trim();
  if (!text) return null;
  try {
    const parsed: unknown = JSON.parse(text);
    if (!Array.isArray(parsed)) return null;
    return parsed.map((v) => String(v).trim()).filter(Boolean);
  } catch {
    return null;
  }
}

export interface KnownTaxonomy {
  /** Programme names already known (EXIST_PROGRAM). Others show orange in the UI. */
  programs: string[];
  /** Degree names already known (EXIST_DEGREE). Others show orange in the UI. */
  degrees: string[];
  /** Words not allowed in course/degree names (COURSE_NAME_BANNED_WORDS). */
  courseNameBannedWords: string[];
}

@Injectable()
export class DataEntrySettingsService implements OnModuleInit {
  constructor(
    private readonly db: AppDbContext,
    private readonly config: ConfigService,
  ) {}

  onModuleInit(): void {
    const banned = parseJsonStringArray(
      this.config.get<string>('COURSE_NAME_BANNED_WORDS'),
    );
    setCourseNameBannedWords(banned ?? DEFAULT_COURSE_NAME_BANNED_WORDS);
  }

  getKnownTaxonomy(): KnownTaxonomy {
    return {
      programs:
        parseJsonStringArray(this.config.get<string>('EXIST_PROGRAM')) ?? [],
      degrees:
        parseJsonStringArray(this.config.get<string>('EXIST_DEGREE')) ?? [],
      courseNameBannedWords: getCourseNameBannedWords(),
    };
  }

  /** Emergency toggle: Export CSV includes invalid rows as well as valid. Defaults off. */
  async getExportAllRows(): Promise<boolean> {
    const row = await this.db
      .Set(DataEntryAppSettings)
      .findOne({ where: { key: EXPORT_ALL_ROWS_KEY } });
    return row?.value === 'true';
  }

  async setExportAllRows(
    enabled: boolean,
    userId?: string,
  ): Promise<{ exportAllRows: boolean }> {
    const repo = this.db.Set(DataEntryAppSettings);
    const existing = await repo.findOne({ where: { key: EXPORT_ALL_ROWS_KEY } });
    const value = enabled ? 'true' : 'false';
    if (existing) {
      existing.value = value;
      existing.updatedByUserId = userId ?? null;
      await repo.save(existing);
    } else {
      await repo.save(
        repo.create({
          key: EXPORT_ALL_ROWS_KEY,
          value,
          updatedByUserId: userId ?? null,
        }),
      );
    }
    return { exportAllRows: enabled };
  }
}
