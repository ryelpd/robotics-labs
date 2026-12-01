// Lapisan perangkat guru di atas beranda & meja kerja: membuka LKPD, kuis, Mode Kelas, dan tugas siswa.
// Komponen berat dimuat terpisah (lazy) agar bundel utama tetap ramping.
import { lazy, Suspense, useEffect } from 'react';
import { loadCurriculum } from '../../lab/curriculum-lazy';
import { decodeTugas, readTugasHash } from '../../lab/guru';
import { useGuru } from '../../lab/guru-store';
import { useLab } from '../../lab/store';
import { knownIds } from './common';
import './guru.css';

const Lkpd = lazy(() => import('./Lkpd'));
const Kuis = lazy(() => import('./Kuis'));
const Kelas = lazy(() => import('./Kelas'));
const TugasSiswa = lazy(() => import('./TugasSiswa'));

/** kode tugas terakhir yang sudah dibaca di sesi halaman ini (GuruLayer bisa dipasang ulang) */
let lastImported: string | null = null;

async function importFromHash() {
  if (useLab.getState().embed.active) return;
  const code = readTugasHash(window.location.hash);
  if (!code || code === lastImported) return;
  lastImported = code;
  const cur = await loadCurriculum().catch(() => null);
  const res = cur ? await decodeTugas(code, knownIds(cur)) : null;
  const lab = useLab.getState();
  if (!res) {
    lab.showToast('err', 'Link tugas rusak atau terpotong. Minta guru mengirim ulang link-nya.');
    return;
  }
  useGuru.getState().startTugas(res.tugas);
  useGuru.getState().open({ kind: 'tugas' });
  if (res.dropped > 0) lab.showToast('warn', `${res.dropped} butir tugas tidak dikenal versi DEV-IO ini dan dilewati.`);
}

export function GuruLayer() {
  const view = useGuru((s) => s.view);
  const tugas = useGuru((s) => s.tugas);
  const progres = useGuru((s) => s.progres);
  const embed = useLab((s) => s.embed.active);
  const inLab = useLab((s) => s.screen === 'lab');

  useEffect(() => {
    void importFromHash();
    const on = () => void importFromHash();
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);

  const teacherView = view && (view.kind === 'lkpd' || view.kind === 'kelas' || view.kind === 'tugas');
  if (embed && teacherView) return null;
  const done = tugas ? tugas.item.filter((it) => progres[`${it.k}:${it.id}`] !== undefined).length : 0;

  return (
    <>
      {tugas && !embed && !view && (
        <button
          type="button"
          className={`g-tugas-pill ${inLab ? 'g-in-lab' : ''}`}
          onClick={() => useGuru.getState().open({ kind: 'tugas' })}
          title="Buka daftar tugas kelas"
        >
          <span className="g-tugas-pill-k">Tugas</span>
          <span className="g-tugas-pill-t">{tugas.judul}</span>
          <b>
            {done}/{tugas.item.length}
          </b>
        </button>
      )}
      {view && (
        <Suspense fallback={<div className="g-loading" role="status">Memuat…</div>}>
          {view.kind === 'lkpd' && <Lkpd missionId={view.missionId} />}
          {view.kind === 'kuis' && <Kuis missionId={view.missionId} />}
          {view.kind === 'kelas' && <Kelas tab={view.tab} />}
          {view.kind === 'tugas' && <TugasSiswa />}
        </Suspense>
      )}
    </>
  );
}
