import type { EntityManager } from 'typeorm';
import { DataEntryBatches } from '@entity/entities/DataEntryBatches.entity';
import { DataEntryCourseRows } from '@entity/entities/DataEntryCourseRows.entity';
import { isCourseRowFieldBlocking } from '@shared/validation/courseRowFieldValidation';
import type {
  CourseDuplicateGroup,
  CourseDuplicateRow,
} from '@shared/dtos/data-entry/CourseDuplicateDto';

/** Marks the courseName error this module owns, so it can be cleared on revalidation. */
export const DUPLICATE_COURSE_ERROR_PREFIX = 'Duplicate:';

type RowLike = Pick<DataEntryCourseRows, 'rowIndex' | 'fields'>;

function norm(value: string | undefined): string {
  return (value ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
}

/** uni + degree + course, case and spacing ignored. Null when any part is empty. */
export function courseDuplicateKey(
  fields: Record<string, string | undefined>,
): string | null {
  const uni = norm(fields.uniName);
  const degree = norm(fields.degreeName);
  const course = norm(fields.courseName);
  if (!uni || !degree || !course) return null;
  return `${uni}\0${degree}\0${course}`;
}

/** Rows grouped by duplicate key; only groups with two or more rows. */
export function findCourseDuplicates<T extends RowLike>(rows: T[]): T[][] {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const key = courseDuplicateKey(row.fields ?? {});
    if (!key) continue;
    const list = groups.get(key) ?? [];
    list.push(row);
    groups.set(key, list);
  }
  return [...groups.values()].filter((g) => g.length > 1);
}

/**
 * Clears stale duplicate errors, then flags every row that shares
 * uni + degree + course with another row. Returns the rows that changed.
 */
export function applyCourseDuplicateErrors(
  rows: DataEntryCourseRows[],
): DataEntryCourseRows[] {
  const before = new Map(rows.map((r) => [r, JSON.stringify(r.fieldErrors ?? {}) + r.isValid]));
  for (const row of rows) {
    const errors = { ...(row.fieldErrors ?? {}) };
    if ((errors.courseName ?? '').startsWith(DUPLICATE_COURSE_ERROR_PREFIX)) {
      delete errors.courseName;
    }
    row.fieldErrors = errors;
  }
  for (const group of findCourseDuplicates(rows)) {
    for (const row of group) {
      if (row.fieldErrors.courseName) continue;
      const others = group
        .filter((r) => r !== row)
        .map((r) => r.rowIndex)
        .join(', ');
      row.fieldErrors = {
        ...row.fieldErrors,
        courseName: `${DUPLICATE_COURSE_ERROR_PREFIX} same university, degree and course as row ${others}`,
      };
    }
  }
  const changed: DataEntryCourseRows[] = [];
  for (const row of rows) {
    row.isValid = !Object.keys(row.fieldErrors).some(isCourseRowFieldBlocking);
    if (before.get(row) !== JSON.stringify(row.fieldErrors) + row.isValid) {
      changed.push(row);
    }
  }
  return changed;
}

/** Re-applies duplicate errors across one course batch and saves the rows that changed. */
export async function markCourseDuplicatesInBatch(
  manager: EntityManager,
  batchId: string,
): Promise<void> {
  const rows = await manager.find(DataEntryCourseRows, { where: { batchId } });
  const changed = applyCourseDuplicateErrors(rows);
  if (changed.length) await manager.save(DataEntryCourseRows, changed);
}

/** Duplicate groups for the dashboard / unpublished snapshot. */
export function courseDuplicateGroups(
  loaded: { batch: DataEntryBatches; uniName: string; rows: RowLike[] }[],
): CourseDuplicateGroup[] {
  const out: CourseDuplicateGroup[] = [];
  for (const { batch, uniName, rows } of loaded) {
    for (const group of findCourseDuplicates(rows)) {
      const first = group[0].fields ?? {};
      out.push({
        batchId: batch.id,
        uniName,
        degreeName: (first.degreeName ?? '').trim(),
        courseName: (first.courseName ?? '').trim(),
        rows: group.map(
          (r): CourseDuplicateRow => ({
            batchId: batch.id,
            rowIndex: r.rowIndex,
            rowCount: batch.rowCount,
            universityKey: batch.universityKey || uniName,
            programmeName: (r.fields?.programmeName ?? '').trim() || null,
            intakeInfo: (r.fields?.intakeInfo ?? '').trim() || null,
          }),
        ),
      });
    }
  }
  return out.sort(
    (a, b) =>
      a.uniName.localeCompare(b.uniName) ||
      a.degreeName.localeCompare(b.degreeName) ||
      a.courseName.localeCompare(b.courseName),
  );
}
