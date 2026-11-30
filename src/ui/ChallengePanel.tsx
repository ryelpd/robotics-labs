// Kartu tantangan di panel Langkah: soal, kriteria, tombol "Periksa jawaban", dan hasil nilai.
import { gradeCurrent } from '../lab/grader';
import { challengeById, useLab } from '../lab/store';
import { IcCheck, IcPlay } from './icons';

const LEVEL_CLASS: Record<string, string> = { Pemula: 'lv-1', Menengah: 'lv-2', Lanjut: 'lv-3', Bebas: 'lv-0' };

export function ChallengePanel() {
  const challengeId = useLab((s) => s.challengeId);
  const grading = useLab((s) => s.grading);
  const result = useLab((s) => (s.gradeResult?.challengeId === s.challengeId ? s.gradeResult : null));
  const best = useLab((s) => (s.challengeId ? s.bestScores[s.challengeId] : undefined));
  const c = challengeById(challengeId);
  if (!c) return null;
  const byId = new Map(result?.results.map((r) => [r.id, r]) ?? []);
  const max = c.criteria.reduce((a, x) => a + x.points, 0);

  return (
    <section className="challenge" aria-label={`Tantangan ${c.no}`}>
      <div className="meta">
        <span className="lv lv-ch">Tantangan {c.no}</span>
        <span className={`lv ${LEVEL_CLASS[c.level]}`}>{c.level}</span>
        {c.minutes > 0 && <span>{c.minutes} menit</span>}
        {best !== undefined && <span className={`best ${best === 100 ? 'full' : ''}`}>Terbaik {best}%</span>}
      </div>
      <h2>{c.title}</h2>
      <p className="intro">{c.brief}</p>

      <div className="sec-head">
        <span>Kriteria penilaian</span>
        <span className="sec-count">{max} poin</span>
      </div>
      <ul className="criteria">
        {c.criteria.map((k) => {
          const r = byId.get(k.id);
          const st = r ? (r.pass ? 'ok' : 'no') : '';
          return (
            <li key={k.id} className={st}>
              <span className="crit-mark" aria-label={r ? (r.pass ? 'lulus' : 'belum') : 'belum dinilai'}>
                {r ? (r.pass ? <IcCheck size={12} /> : '✕') : '•'}
              </span>
              <div className="crit-body">
                <div className="crit-line">
                  <span>{k.label}</span>
                  <em>{k.points} poin</em>
                </div>
                {r && r.detail && <p>{r.detail}</p>}
                {r && !r.pass && r.detail !== k.hint && <p className="crit-hint">Petunjuk: {k.hint}</p>}
              </div>
            </li>
          );
        })}
      </ul>

      {result && (
        <div className={`grade-box ${result.percent === 100 ? 'full' : result.percent >= 60 ? 'mid' : 'low'}`} role="status">
          <div className="grade-top">
            <b>Nilai {result.score}/{result.max}</b>
            <span>{result.percent}%</span>
          </div>
          <span className="bar"><i style={{ width: `${result.percent}%` }} /></span>
          {result.percent === 100 && <p>Sempurna! Semua kriteria terpenuhi.</p>}
          {result.error && <p className="err">{result.error}</p>}
          {result.notes.slice(0, 3).map((n, i) => (
            <p key={i} className="note-line">{n}</p>
          ))}
        </div>
      )}

      <div className="challenge-actions">
        <button className="btn btn-run" onClick={() => void gradeCurrent().catch(() => undefined)} disabled={grading}>
          <IcPlay size={14} />
          <span>{grading ? 'Menilai…' : result ? 'Periksa lagi' : 'Periksa jawaban'}</span>
        </button>
        <span className="challenge-note">
          Penilai menjalankan kodemu di simulasi terpisah dengan skenario uji — tidak mengubah meja kerjamu.
        </span>
      </div>
    </section>
  );
}
