// Status perangkat guru: tampilan yang terbuka (LKPD, kuis, Mode Kelas), skor kuis terbaik,
// dan tugas Mode Kelas yang sedang dikerjakan siswa. Disimpan di localStorage (bukan server).
import { create } from 'zustand';
import { itemKey, type Tugas } from './guru';
import { useLab } from './store';

export type GuruView =
  | { kind: 'lkpd'; missionId: string }
  | { kind: 'kuis'; missionId: string; back?: 'tugas' }
  | { kind: 'kelas'; tab: 'buat' | 'rekap' }
  | { kind: 'tugas' };

const QUIZ_KEY = 'devio:skor-kuis';
const ACTIVE_KEY = 'devio:tugas-aktif';
const GURU_LIST_KEY = 'devio:tugas-guru';

function load<T>(key: string, fallback: T): T {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;
    const v = raw ? JSON.parse(raw) : null;
    return v && typeof v === 'object' ? (v as T) : fallback;
  } catch {
    return fallback;
  }
}
function save(key: string, v: unknown) {
  if (useLab.getState().embed.active) return;
  try {
    if (v === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(v));
  } catch {
    /* mode privat / storage penuh */
  }
}

interface ActiveSnap {
  tugas: Tugas | null;
  siswa: string;
  progres: Record<string, number>;
}

interface GuruState extends ActiveSnap {
  view: GuruView | null;
  /** skor kuis terbaik (%) per misi */
  quizBest: Record<string, number>;
  open(view: GuruView): void;
  close(): void;
  recordQuiz(missionId: string, percent: number): void;
  /** catat nilai satu butir tugas (hanya bila tugas aktif memuat butir itu) */
  recordItem(key: string, percent: number): boolean;
  startTugas(t: Tugas): void;
  setSiswa(nama: string): void;
  resetProgres(): void;
  leaveTugas(): void;
}

const active = load<ActiveSnap>(ACTIVE_KEY, { tugas: null, siswa: '', progres: {} });

export const useGuru = create<GuruState>((set, get) => ({
  view: null,
  quizBest: load<Record<string, number>>(QUIZ_KEY, {}),
  tugas: active.tugas && Array.isArray(active.tugas.item) ? active.tugas : null,
  siswa: typeof active.siswa === 'string' ? active.siswa : '',
  progres: active.progres && typeof active.progres === 'object' ? active.progres : {},

  open(view) {
    set({ view });
  },
  close() {
    const v = get().view;
    set({ view: v?.kind === 'kuis' && v.back === 'tugas' && get().tugas ? { kind: 'tugas' } : null });
  },

  recordQuiz(missionId, percent) {
    const best = Math.max(get().quizBest[missionId] ?? 0, percent);
    if (best !== get().quizBest[missionId]) {
      const quizBest = { ...get().quizBest, [missionId]: best };
      save(QUIZ_KEY, quizBest);
      set({ quizBest });
    }
    get().recordItem(`q:${missionId}`, percent);
  },

  recordItem(key, percent) {
    const { tugas, progres } = get();
    // Di dalam iframe embed, tugas Mode Kelas tidak aktif (host yang mengatur alurnya).
    if (useLab.getState().embed.active) return false;
    if (!tugas || !tugas.item.some((it) => itemKey(it) === key)) return false;
    const prev = progres[key];
    const v = Math.max(prev ?? 0, Math.round(percent));
    if (prev !== undefined && v === prev) return true;
    const next = { ...progres, [key]: v };
    set({ progres: next });
    persistActive();
    return true;
  },

  startTugas(t) {
    const cur = get().tugas;
    if (cur && cur.id === t.id) set({ tugas: t });
    else set({ tugas: t, siswa: '', progres: {} });
    persistActive();
  },
  setSiswa(siswa) {
    set({ siswa });
    persistActive();
  },
  resetProgres() {
    set({ siswa: '', progres: {} });
    persistActive();
  },
  leaveTugas() {
    set({ tugas: null, siswa: '', progres: {}, view: null });
    save(ACTIVE_KEY, null);
  },
}));

function persistActive() {
  const { tugas, siswa, progres } = useGuru.getState();
  save(ACTIVE_KEY, tugas ? { tugas, siswa, progres } : null);
}

// ───────── daftar tugas buatan guru (untuk label kolom rekap) ─────────

export function loadGuruTugas(): Tugas[] {
  const v = load<unknown>(GURU_LIST_KEY, []);
  return Array.isArray(v) ? (v.filter((t) => t && typeof t === 'object' && Array.isArray((t as Tugas).item)) as Tugas[]) : [];
}
export function saveGuruTugas(list: Tugas[]) {
  save(GURU_LIST_KEY, list.slice(0, 50));
}

// ───────── pencatat otomatis: misi selesai & nilai tantangan ─────────

let lastMissionMark = '';
useLab.subscribe((s, prev) => {
  if (!useGuru.getState().tugas) return;
  // Misi dianggap selesai bila semua kabel terpasang DAN simulasi dijalankan.
  if (s.running && (!prev.running || s.stepsDone !== prev.stepsDone) && !s.challengeId && !s.customMission) {
    if (s.stepsDone.length > 0 && s.stepsDone.every(Boolean)) {
      const key = `m:${s.missionId}`;
      const had = useGuru.getState().progres[key] !== undefined;
      if (useGuru.getState().recordItem(key, 100) && !had && lastMissionMark !== key) {
        lastMissionMark = key;
        s.showToast('ok', 'Misi tercatat selesai di tugas kelas.');
      }
    }
  }
  if (s.gradeResult && s.gradeResult !== prev.gradeResult && !s.gradeResult.error) {
    if (useGuru.getState().recordItem(`c:${s.gradeResult.challengeId}`, s.gradeResult.percent)) {
      s.showToast('ok', `Nilai tantangan ${s.gradeResult.percent}% tercatat di tugas kelas.`);
    }
  }
});
