// Klien penilai tantangan: kirim rangkaian + kode di meja ke Web Worker, terima nilai.
import type { GradeResult, Submission } from '../core/grade';
import { useLab } from './store';

const TIMEOUT_MS = 20_000;
let worker: Worker | null = null;
let seq = 0;

function getWorker(): Worker | null {
  if (worker) return worker;
  if (typeof Worker === 'undefined') return null;
  try {
    worker = new Worker(new URL('./grade.worker.ts', import.meta.url), { type: 'module' });
    return worker;
  } catch {
    return null;
  }
}

/** rangkaian & kode yang sedang ada di meja */
export function currentSubmission(): Submission {
  const s = useLab.getState();
  return {
    parts: s.order
      .map((id) => s.parts[id])
      .filter(Boolean)
      .map((p) => ({ id: p.id, type: p.type, x: p.x, z: p.z, rot: p.rot, props: { ...p.props } })),
    wires: s.wires.map((w) => ({ a: w.a, b: w.b })),
    code: s.code,
  };
}

function runInWorker(w: Worker, challengeId: string, sub: Submission): Promise<GradeResult> {
  const id = ++seq;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      cleanup();
      // worker yang macet dibuang agar penilaian berikutnya mulai bersih
      w.terminate();
      if (worker === w) worker = null;
      reject(new Error('Penilaian melewati batas waktu.'));
    }, TIMEOUT_MS);
    const onMsg = (e: MessageEvent) => {
      if (e.data?.id !== id) return;
      cleanup();
      if (e.data.ok) resolve(e.data.result as GradeResult);
      else reject(new Error(e.data.error));
    };
    const onErr = (e: ErrorEvent) => {
      cleanup();
      reject(new Error(e.message || 'Worker penilai gagal.'));
    };
    const cleanup = () => {
      clearTimeout(timer);
      w.removeEventListener('message', onMsg);
      w.removeEventListener('error', onErr);
    };
    w.addEventListener('message', onMsg);
    w.addEventListener('error', onErr);
    w.postMessage({ id, challengeId, sub });
  });
}

/** nilai tantangan aktif dengan isi meja sekarang; hasil disimpan di store */
export async function gradeCurrent(): Promise<GradeResult> {
  const st = useLab.getState();
  const challengeId = st.challengeId;
  if (!challengeId) throw new Error('Tidak ada tantangan yang sedang dikerjakan.');
  if (st.grading) throw new Error('Penilaian sedang berjalan.');
  st.setGrading(true);
  const sub = currentSubmission();
  try {
    const w = getWorker();
    const result = w
      ? await runInWorker(w, challengeId, sub)
      : (await import('../core/grade')).gradeChallenge(challengeId, sub);
    // abaikan hasil bila siswa sudah pindah tantangan selama penilaian
    if (useLab.getState().challengeId === challengeId) useLab.getState().setGradeResult(result);
    else useLab.getState().setGrading(false);
    return result;
  } catch (err) {
    useLab.getState().setGrading(false);
    useLab.getState().showToast('err', err instanceof Error ? err.message : String(err));
    throw err;
  }
}
