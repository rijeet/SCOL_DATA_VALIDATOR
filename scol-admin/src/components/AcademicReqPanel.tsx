import { useEffect, useRef, useState } from 'react';
import { Upload, X } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { HELPER_TABS, type HelperKey } from '../lib/helpers';
import { MarkdownView } from './MarkdownView';

type Props = {
  batchId: string;
  open: boolean;
  onClose: () => void;
};

export function AcademicReqPanel({ batchId, open, onClose }: Props) {
  const [tab, setTab] = useState<HelperKey>(HELPER_TABS[0].key);
  const [markdown, setMarkdown] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  async function uploadHelper(file: File) {
    setSaving(true);
    setError(null);
    try {
      const text = await file.text();
      const res = await apiFetch<{ markdown: string }>(
        `/data-entry/batches/${batchId}/guide/${tab}`,
        { method: 'PUT', body: JSON.stringify({ markdown: text }) },
      );
      setMarkdown(res.markdown);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Upload failed');
    } finally {
      setSaving(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  useEffect(() => {
    if (!open || !batchId) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    apiFetch<{ markdown: string }>(
      `/data-entry/batches/${batchId}/guide/${tab}`,
    )
      .then((res) => {
        if (cancelled) return;
        setMarkdown(res.markdown);
        setLoading(false);
      })
      .catch((e) => {
        if (cancelled) return;
        setMarkdown('');
        setError(e instanceof Error ? e.message : 'Could not load helper');
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, batchId, tab]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-y-0 right-0 z-50 flex w-full max-w-md flex-col border-l border-slate-200 bg-white shadow-xl"
      role="dialog"
      aria-label="Academic requirements"
    >
      <header className="flex items-center justify-between border-b border-slate-100 px-3 py-2">
        <p className="text-sm font-bold text-slate-900">Academic Req</p>
        <button
          type="button"
          onClick={onClose}
          className="rounded p-1 text-slate-600 hover:bg-slate-100"
          aria-label="Close"
        >
          <X className="h-4 w-4" />
        </button>
      </header>
      <div className="flex flex-wrap gap-1 border-b border-slate-100 px-2 py-1.5">
        {HELPER_TABS.map((h) => (
          <button
            key={h.key}
            type="button"
            onClick={() => setTab(h.key)}
            className={`rounded px-2 py-0.5 text-xs font-bold ${
              tab === h.key
                ? 'bg-slate-900 text-white'
                : 'bg-slate-100 text-slate-700'
            }`}
          >
            {h.label}
          </button>
        ))}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-3">
        <div className="mb-3 flex items-center justify-between gap-2">
          <p className="text-xs font-bold text-slate-500">
            Upload a .md to add or replace this helper. The course CSV stays as it is.
          </p>
          <button
            type="button"
            disabled={saving}
            onClick={() => fileRef.current?.click()}
            className="flex shrink-0 items-center gap-1 rounded bg-emerald-700 px-2 py-1 text-xs font-bold text-white disabled:opacity-40"
          >
            <Upload className="h-3.5 w-3.5" />
            {saving ? 'Uploading…' : markdown ? 'Replace .md' : 'Upload .md'}
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".md,text/markdown,text/plain"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void uploadHelper(f);
            }}
          />
        </div>
        {loading && (
          <p className="text-sm font-bold text-slate-500">Loading…</p>
        )}
        {error && <p className="text-sm font-bold text-red-600">{error}</p>}
        {!loading && !error && (
          <MarkdownView markdown={markdown || 'No content for this helper.'} />
        )}
      </div>
    </div>
  );
}
