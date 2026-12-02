import { useEffect, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { apiFetch } from '../lib/api';

const PATH = '/data-entry/settings/export-all-rows';

/**
 * Emergency toggle (was DATA_ENTRY_EXPORT_ALL_ROWS in .env): when ON, Export CSV
 * includes invalid rows as well as valid. Changing it needs two confirmations:
 * a confirm dialog, then typing a phrase, so it is never flipped by a stray click.
 */
export function ExportAllRowsToggle() {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [pending, setPending] = useState<boolean | null>(null);
  const [typed, setTyped] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<{ exportAllRows: boolean }>(PATH)
      .then((r) => setEnabled(r.exportAllRows))
      .catch((e) => setError(e instanceof Error ? e.message : String(e)));
  }, []);

  const phrase = pending ? 'EXPORT ALL' : 'VALID ONLY';

  function requestChange() {
    if (enabled == null) return;
    const next = !enabled;
    const ok = window.confirm(
      next
        ? 'Turn ON emergency export? Export CSV will include INVALID rows as well as valid ones.'
        : 'Turn OFF emergency export? Export CSV will include valid rows only.',
    );
    if (!ok) return;
    setTyped('');
    setError(null);
    setPending(next);
  }

  async function save() {
    if (pending == null || typed.trim() !== phrase) return;
    setSaving(true);
    setError(null);
    try {
      const r = await apiFetch<{ exportAllRows: boolean }>(PATH, {
        method: 'PATCH',
        body: JSON.stringify({ exportAllRows: pending }),
      });
      setEnabled(r.exportAllRows);
      setPending(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <section
      className={`mb-6 rounded border p-3 ${
        enabled ? 'border-red-400 bg-red-50' : 'border-slate-200 bg-white'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          {enabled && (
            <AlertTriangle className="h-4 w-4 text-red-700" aria-hidden />
          )}
          <span
            className={`text-sm font-bold ${enabled ? 'text-red-700' : 'text-slate-700'}`}
          >
            Emergency: Export CSV includes valid + invalid rows
          </span>
          <span
            className={`rounded px-2 py-0.5 text-xs font-bold ${
              enabled ? 'bg-red-700 text-white' : 'bg-slate-200 text-slate-700'
            }`}
          >
            {enabled == null ? '…' : enabled ? 'ON' : 'OFF'}
          </span>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={!!enabled}
          disabled={enabled == null || saving || pending != null}
          onClick={requestChange}
          className={`relative h-6 w-11 rounded-full transition-colors disabled:opacity-50 ${
            enabled ? 'bg-red-600' : 'bg-slate-300'
          }`}
        >
          <span
            className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${
              enabled ? 'left-[22px]' : 'left-0.5'
            }`}
          />
        </button>
      </div>

      {pending != null && (
        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-200 pt-3">
          <label className="text-sm text-slate-700">
            Type <b className="font-mono">{phrase}</b> to confirm:
          </label>
          <input
            autoFocus
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void save();
              if (e.key === 'Escape') setPending(null);
            }}
            className="rounded border border-slate-300 px-2 py-1 font-mono text-sm"
          />
          <button
            type="button"
            disabled={saving || typed.trim() !== phrase}
            onClick={() => void save()}
            className="rounded bg-slate-900 px-3 py-1 text-sm font-bold text-white disabled:opacity-40"
          >
            {saving ? 'Saving…' : pending ? 'Turn ON' : 'Turn OFF'}
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => setPending(null)}
            className="rounded border border-slate-300 px-3 py-1 text-sm font-bold text-slate-700"
          >
            Cancel
          </button>
        </div>
      )}
      {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
    </section>
  );
}
