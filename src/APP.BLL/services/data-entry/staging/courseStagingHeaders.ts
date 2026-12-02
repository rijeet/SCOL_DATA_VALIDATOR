import type { CsvRow } from '../common/abstractions/CsvImportProcessor';
import { normalizeCommissionType } from '@shared/constants/amountTypes.constants';
import { canonicalEntryDegreeName } from '@shared/constants/degreeSeeds.constants';
import { CourseImportSchema } from '../course/CourseImportSchema';
import {
  formatIntakeInfoList,
  parseIntakeInfoList,
} from '../course/parsers/courseIntakeInfoParser';
import {
  DATA_ENTRY_HELPER_CLOUD_PATHS,
  type DataEntryHelperKey,
} from '@shared/constants/dataEntryCloud.constants';

export { DATA_ENTRY_HELPER_CLOUD_PATHS, type DataEntryHelperKey };

/** Extra CSV columns kept in staging (not part of catalog publish schema). */
export const STAGING_ONLY_HEADERS = ['errorReason'] as const;

export const COURSE_STAGING_FIELD_KEYS = [
  ...CourseImportSchema.inputHeaders,
  ...STAGING_ONLY_HEADERS,
] as const;

export type CourseStagingFieldKey = (typeof COURSE_STAGING_FIELD_KEYS)[number];

/**
 * Rewrites intakeInfo in the bulk-intake format (`Jan-27, Sep-27`), sorted and
 * de-duplicated, so `January 2027` and `Jan 27` become one `Jan-27`.
 * If any part cannot be parsed, the raw text is kept so validation can flag it.
 */
export function canonicalIntakeInfo(raw: string | undefined): string {
  const text = (raw ?? '').trim();
  if (!text) return '';
  const parts = text.split(',').map((p) => p.trim()).filter(Boolean);
  const parsed = parseIntakeInfoList(text);
  if (parsed.length !== parts.length) return text;
  return formatIntakeInfoList(parsed);
}

export function normalizeStagingCourseRow(row: CsvRow): Record<string, string> {
  const out: Record<string, string> = {};
  for (const key of COURSE_STAGING_FIELD_KEYS) {
    const v = row[key];
    out[key] = typeof v === 'string' ? v.trim() : v == null ? '' : String(v);
  }
  const scholarshipType = normalizeCommissionType(out.scholarshipType);
  if (scholarshipType) out.scholarshipType = scholarshipType;
  const minDeg = canonicalEntryDegreeName(out.minDegreeName);
  if (minDeg) out.minDegreeName = minDeg;
  const highDeg = canonicalEntryDegreeName(out.higherDegreeName);
  if (highDeg) out.higherDegreeName = highDeg;
  out.intakeInfo = canonicalIntakeInfo(out.intakeInfo);
  // Deadline disabled: the column is kept but its value is always stored empty.
  out.applicationDeadline = '';
  return out;
}
