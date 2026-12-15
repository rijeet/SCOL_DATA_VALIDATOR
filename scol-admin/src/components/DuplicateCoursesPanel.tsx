import { useRef, useState } from 'react';
import { AlertTriangle, ChevronRight, Download, Upload } from 'lucide-react';
import {
  applyDuplicatesCsv,
  exportDuplicatesCsv,
  type DuplicateFixResult,
} from '../lib/duplicateFixCsv';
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
export function DuplicateCoursesPanel({
  groups,
  onFixed,
}: {
  groups: CourseDuplicateGroup[] | undefined;
  /** When given (Unpublished page), shows batch export / import of a fix CSV. */
  onFixed?: () => Promise<void> | void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [fixError, setFixError] = useState<string | null>(null);
  const [result, setResult] = useState<DuplicateFixResult | null>(null);

  async function onFile(file: File) {
    setBusy(true);
    setFixError(null);
    setResult(null);
    try {
      setResult(await applyDuplicatesCsv(file));
      await onFixed?.();
    } catch (e) {
      setFixError(e instanceof Error ? e.message : 'Import failed');
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  const summary = (result || fixError) && (
    <div className="mb-3 text-xs font-bold">
      {fixError && <p className="text-rose-700">{fixError}</p>}
      {result && (
        <>
          <p className="text-emerald-700">
            Updated {result.updated} · Deleted {result.deleted} · Batches {result.batchesTouched}
          </p>
          {result.skipped.length > 0 && (
            <ul className="mt-1 max-h-32 overflow-y-auto text-slate-600">
              {result.skipped.map((s, i) => (
                <li key={i}>
                  {s.rowId ? `${s.rowId}: ` : ''}
                  {s.reason}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );

  if (!groups || groups.length === 0) {
    return summary ? <section className="mb-6">{summary}</section> : null;
  }
  return (
    <section className="mb-6 rounded-xl border border-red-200 bg-red-50 p-4 shadow-sm">
      <h2 className="mb-1 flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-red-700">
        <AlertTriangle className="h-4 w-4" aria-hidden />
        Duplicate courses ({groups.length})
      </h2>
      <p className="mb-3 text-xs font-bold text-red-700">
        Same university, degree and course name appear on more than one row. Fix or remove one.
      </p>
      {onFixed && (
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => void exportDuplicatesCsv().catch((e) => setFixError(String(e?.message ?? e)))}
            className="inline-flex items-center gap-1 rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-bold text-red-700 hover:bg-red-100 disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" aria-hidden />
            Export duplicates CSV
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => fileRef.current?.click()}
            className="inline-flex items-center gap-1 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-red-700 disabled:opacity-50"
          >
            <Upload className="h-3.5 w-3.5" aria-hidden />
            {busy ? 'Applying…' : 'Import fixed CSV'}
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".csv,text/csv"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void onFile(f);
            }}
          />
          <span className="text-xs text-slate-600">
            Edit values, or delete a line to remove that row. Keep the rowId column.
          </span>
        </div>
      )}
      {summary}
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
