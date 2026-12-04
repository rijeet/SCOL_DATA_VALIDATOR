import { useEffect, useState, type ReactNode } from 'react';
import { apiFetch } from './api';
import { setCourseNameBannedWords } from './courseRowFieldValidation';

/** From backend env: EXIST_PROGRAM, EXIST_DEGREE, COURSE_NAME_BANNED_WORDS. */
export interface KnownTaxonomy {
  programs: string[];
  degrees: string[];
  courseNameBannedWords: string[];
}

export interface KnownTaxonomyCheck {
  loaded: boolean;
  /** True when the programme is not in EXIST_PROGRAM (only once loaded and the list is non-empty). */
  isNewProgram: (name: string | null | undefined) => boolean;
  /** True when the degree is not in EXIST_DEGREE (only once loaded and the list is non-empty). */
  isNewDegree: (name: string | null | undefined) => boolean;
}

const norm = (s: string) => s.trim().toLowerCase();

let cache: Promise<KnownTaxonomy> | null = null;

export function loadKnownTaxonomy(): Promise<KnownTaxonomy> {
  if (cache == null) {
    cache = apiFetch<KnownTaxonomy>('/data-entry/known-taxonomy')
      .then((t) => {
        setCourseNameBannedWords(t.courseNameBannedWords);
        return t;
      })
      .catch((err) => {
        cache = null;
        throw err;
      });
  }
  return cache;
}

function checker(list: string[] | undefined) {
  const set = new Set((list ?? []).map(norm));
  return (name: string | null | undefined) => {
    const n = norm(name ?? '');
    if (!n || set.size === 0) return false;
    return !set.has(n);
  };
}

export function useKnownTaxonomy(): KnownTaxonomyCheck {
  const [data, setData] = useState<KnownTaxonomy | null>(null);
  useEffect(() => {
    let alive = true;
    loadKnownTaxonomy()
      .then((t) => alive && setData(t))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);
  return {
    loaded: data != null,
    isNewProgram: checker(data?.programs),
    isNewDegree: checker(data?.degrees),
  };
}

/** Orange badge for a programme/degree not yet in the known list. */
export function NewTag({
  isNew,
  kind,
  children,
}: {
  isNew: boolean;
  kind: 'program' | 'degree';
  children: ReactNode;
}) {
  if (!isNew) return <>{children}</>;
  return (
    <span
      title={`New ${kind}: not in EXIST_${kind === 'program' ? 'PROGRAM' : 'DEGREE'}`}
      className="rounded border border-orange-300 bg-orange-100 px-1 font-bold text-orange-700"
    >
      {children}
    </span>
  );
}
