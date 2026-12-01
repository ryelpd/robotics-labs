// Helper bersama perangkat guru (hook kurikulum, label butir tugas, id yang dikenal).
import { useEffect, useState } from 'react';
import { CHALLENGES } from '../../lab/challenges';
import type { CurriculumInfo } from '../../lab/curriculum';
import { curriculumCache, loadCurriculum } from '../../lab/curriculum-lazy';
import { ITEM_KIND_LABEL, type KnownIds, type TugasItem } from '../../lab/guru';
import { MISSIONS } from '../../lab/missions';

/** peta kurikulum; null selama chunk data belum termuat */
export function useCurriculum(): Record<string, CurriculumInfo> | null {
  const [cur, setCur] = useState(curriculumCache);
  useEffect(() => {
    if (cur) return;
    let alive = true;
    loadCurriculum().then((c) => alive && setCur(c), () => {});
    return () => {
      alive = false;
    };
  }, [cur]);
  return cur;
}

export function knownIds(cur: Record<string, CurriculumInfo>): KnownIds {
  return {
    missions: new Set(MISSIONS.filter((m) => m.wires.length > 0).map((m) => m.id)),
    quizzes: new Set(Object.keys(cur).filter((id) => (cur[id].kuis?.length ?? 0) > 0)),
    challenges: new Set(CHALLENGES.map((c) => c.id)),
  };
}

export function itemTitle(it: TugasItem): string {
  if (it.k === 'c') {
    const c = CHALLENGES.find((x) => x.id === it.id);
    return c ? `${c.no} ${c.title}` : it.id;
  }
  const m = MISSIONS.find((x) => x.id === it.id);
  return m ? `#${m.no} ${m.title}` : it.id;
}

/** label kolom pendek, mis. "Kuis #07" */
export function itemShort(it: TugasItem): string {
  if (it.k === 'c') return `Tantangan ${CHALLENGES.find((x) => x.id === it.id)?.no ?? it.id}`;
  return `${ITEM_KIND_LABEL[it.k]} #${MISSIONS.find((x) => x.id === it.id)?.no ?? it.id}`;
}

export const JENJANG_CLASS: Record<string, string> = { SD: 'g-jj-sd', SMP: 'g-jj-smp', SMA: 'g-jj-sma' };
