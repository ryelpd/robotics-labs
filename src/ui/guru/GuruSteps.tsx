// Kotak "Perangkat kelas" di tab Langkah: buka LKPD dan kuis misi yang sedang dikerjakan.
import { useGuru } from '../../lab/guru-store';
import { useLab } from '../../lab/store';
import { SchoolBadges } from './Badges';
import { useCurriculum } from './common';

export function GuruSteps({ missionId }: { missionId: string }) {
  const cur = useCurriculum();
  const embed = useLab((s) => s.embed.active);
  const best = useGuru((s) => s.quizBest[missionId]);
  const inTugas = useGuru((s) => s.tugas?.item.some((it) => it.id === missionId && it.k !== 'c') ?? false);
  if (missionId === 'bebas') return null;
  const info = cur?.[missionId];
  const nQuiz = info?.kuis?.length ?? 0;
  if (embed && nQuiz === 0) return null;
  return (
    <section className="g-steps" aria-label="Perangkat kelas">
      <div className="sec-head">
        <span>Perangkat kelas</span>
        {inTugas && !embed && <span className="g-steps-tugas">bagian dari tugas</span>}
      </div>
      {info && <SchoolBadges info={info} full />}
      <div className="g-steps-row">
        {nQuiz > 0 && (
          <button className="btn btn-run" onClick={() => useGuru.getState().open({ kind: 'kuis', missionId })}>
            <span>Kerjakan kuis · {nQuiz} soal</span>
          </button>
        )}
        {!embed && (
          <button className="btn" onClick={() => useGuru.getState().open({ kind: 'lkpd', missionId })}>
            <span>LKPD</span>
          </button>
        )}
      </div>
      {best !== undefined && <p className="g-steps-best">Skor kuis terbaik: <b>{best}%</b></p>}
      {!cur && <p className="g-steps-best">Memuat data kurikulum…</p>}
    </section>
  );
}
