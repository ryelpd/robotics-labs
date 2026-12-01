// Data kurikulum (tujuan, LKPD, kuis) cukup besar; dimuat terpisah agar bundel utama tetap ramping.
import type { CurriculumInfo } from './curriculum';

let cache: Record<string, CurriculumInfo> | null = null;
let pending: Promise<Record<string, CurriculumInfo>> | null = null;

export function loadCurriculum(): Promise<Record<string, CurriculumInfo>> {
  if (!pending) {
    pending = import('./curriculum').then((m) => (cache = m.CURRICULUM));
    pending.catch(() => {
      pending = null;
    });
  }
  return pending;
}

export const curriculumCache = () => cache;
