import { AlertTriangle, ChevronRight } from 'lucide-react';
import { setWorkSession } from '../lib/workSession';

export type CourseDuplicateRow = {
  batchId: string;
  rowIndex: number;
  rowCount: number;
  universityKey: string;
  programmeName: string | null;
  intakeInfo: string | null;
};

export type CourseDuplicateGroup = {
  batchId: string;
  uniName: string;
  degreeName: string;
  courseName: string;
  rows: CourseDuplicateRow[];
};

/** Lists rows that share university + degree + course name; each row opens in the editor. */
export function DuplicateCoursesPanel({ groups }: { groups: CourseDuplicateGroup[] | undefined }) {
  if (!groups || groups.length === 0) return null;
  return (
    <section className="mb-6 rounded-xl border border-red-200 bg-red-50 p-4 shadow-sm">
      <h2 className="mb-1 flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-red-700">
        <AlertTriangle className="h-4 w-4" aria-hidden />
        Duplicate courses ({groups.length})
      </h2>
      <p className="mb-3 text-xs font-bold text-red-700">
        Same university, degree and course name appear on more than one row. Fix or remove one.
      </p>
      <ul className="max-h-80 space-y-3 overflow-y-auto text-sm">
        {groups.map((g) => (
          <li
            key={`${g.batchId}:${g.degreeName}:${g.courseName}`}
            className="rounded-lg border border-red-200 bg-white p-2"
          >
            <p className="font-bold text-slate-900">{g.courseName}</p>
            <p className="text-xs font-bold text-slate-500">
              {g.uniName} · {g.degreeName}
            </p>
            <ul className="mt-1">
              {g.rows.map((r) => (
                <li key={r.rowIndex}>
                  <button
                    type="button"
                    className="flex w-full items-center justify-between gap-3 border-t border-slate-100 py-1.5 text-left font-bold text-slate-800 hover:text-red-700"
                    onClick={() => {
                      setWorkSession({
                        batchId: r.batchId,
                        rowIndex: r.rowIndex,
                        universityKey: r.universityKey,
                        rowCount: r.rowCount,
                      });
                      window.open(`/work/${r.batchId}/rows/${r.rowIndex}`, '_blank', 'noopener');
                    }}
                  >
                    <span className="min-w-0 truncate">
                      Row {r.rowIndex}
                      <span className="text-xs text-slate-500">
                        {r.programmeName ? ` · ${r.programmeName}` : ''}
                        {r.intakeInfo ? ` · ${r.intakeInfo}` : ''}
                      </span>
                    </span>
                    <ChevronRight className="h-4 w-4 shrink-0" aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
    </section>
  );
}
