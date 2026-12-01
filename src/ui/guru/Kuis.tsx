// Kuis pilihan ganda setelah misi: satu soal per layar, umpan balik + alasan, skor akhir,
// skor terbaik disimpan lokal. Bisa dipakai penuh dengan keyboard (Tab, panah, Spasi/Enter).
import { useEffect, useRef, useState } from 'react';
import { useGuru } from '../../lab/guru-store';
import { missionById } from '../../lab/missions';
import { useLab } from '../../lab/store';
import { useCurriculum } from './common';
import { GuruDialog } from './GuruDialog';
import './kuis.css';

const LETTER = ['A', 'B', 'C', 'D', 'E', 'F'];

export default function Kuis({ missionId }: { missionId: string }) {
  const cur = useCurriculum();
  const m = missionById(missionId);
  const items = cur?.[missionId]?.kuis ?? [];
  const close = () => useGuru.getState().close();
  const best = useGuru((s) => s.quizBest[missionId]);
  const embed = useLab((s) => s.embed.active);
  const inTugas = useGuru((s) => s.tugas?.item.some((it) => it.k === 'q' && it.id === missionId) ?? false) && !embed;

  const [idx, setIdx] = useState(0);
  const [pick, setPick] = useState<number | null>(null);
  const [checked, setChecked] = useState(false);
  const [answers, setAnswers] = useState<boolean[]>([]);
  const [finished, setFinished] = useState(false);
  const nextRef = useRef<HTMLButtonElement>(null);
  const headRef = useRef<HTMLHeadingElement>(null);

  const q = items[idx];
  const score = answers.filter(Boolean).length;
  const percent = items.length ? Math.round((score / items.length) * 100) : 0;

  useEffect(() => {
    if (checked) nextRef.current?.focus();
  }, [checked]);
  useEffect(() => {
    headRef.current?.focus();
  }, [idx, finished]);

  const check = () => {
    if (pick === null || checked || !q) return;
    setChecked(true);
    setAnswers((a) => [...a, pick === q.benar]);
  };
  const next = () => {
    if (idx + 1 < items.length) {
      setIdx(idx + 1);
      setPick(null);
      setChecked(false);
    } else {
      setFinished(true);
      useGuru.getState().recordQuiz(missionId, percent);
    }
  };
  const restart = () => {
    setIdx(0);
    setPick(null);
    setChecked(false);
    setAnswers([]);
    setFinished(false);
  };

  return (
    <GuruDialog title={`Kuis: ${m.title}`} kicker={`Misi ${m.no}`} onClose={close}>
      {!cur && <p className="g-muted" role="status">Memuat soal…</p>}
      {cur && items.length === 0 && (
        <p className="g-muted">Misi ini belum punya kuis. Coba misi lain atau minta guru membuat soal sendiri.</p>
      )}
      {cur && items.length > 0 && !finished && q && (
        <div className="g-quiz">
          <div className="g-quiz-progress" aria-hidden>
            {items.map((_, i) => (
              <i key={i} className={i < answers.length ? (answers[i] ? 'ok' : 'no') : i === idx ? 'cur' : ''} />
            ))}
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (checked) next();
              else check();
            }}
          >
            <fieldset className="g-quiz-q" disabled={checked}>
              <legend>
                <span className="g-quiz-no">
                  Soal {idx + 1} dari {items.length}
                </span>
                <span ref={headRef} tabIndex={-1} className="g-quiz-text" data-autofocus>
                  {q.q}
                </span>
              </legend>
              <div className="g-quiz-opts">
                {q.pilihan.map((p, i) => {
                  const state = checked ? (i === q.benar ? 'right' : i === pick ? 'wrong' : '') : '';
                  return (
                    <label key={i} className={`g-opt ${pick === i ? 'sel' : ''} ${state}`}>
                      <input
                        type="radio"
                        name={`kuis-${idx}`}
                        value={i}
                        checked={pick === i}
                        onChange={() => setPick(i)}
                      />
                      <span className="g-opt-l" aria-hidden>
                        {LETTER[i]}
                      </span>
                      <span className="g-opt-t">{p}</span>
                      {state === 'right' && <span className="g-sr"> (jawaban benar)</span>}
                      {state === 'wrong' && <span className="g-sr"> (pilihanmu, belum tepat)</span>}
                    </label>
                  );
                })}
              </div>
            </fieldset>
            <div className="g-quiz-feedback" role="status" aria-live="polite">
              {checked && (
                <div className={`g-fb ${answers[idx] ? 'ok' : 'no'}`}>
                  <b>{answers[idx] ? 'Benar!' : `Belum tepat. Jawaban yang benar: ${LETTER[q.benar]}. ${q.pilihan[q.benar]}`}</b>
                  {q.alasan && <p>{q.alasan}</p>}
                </div>
              )}
            </div>
            <div className="g-quiz-actions">
              <span className="g-muted">Skor sementara: {score}/{answers.length}</span>
              {checked ? (
                <button ref={nextRef} type="submit" className="btn btn-run">
                  <span>{idx + 1 < items.length ? 'Soal berikutnya →' : 'Lihat skor'}</span>
                </button>
              ) : (
                <button type="submit" className="btn btn-run" disabled={pick === null}>
                  <span>Periksa jawaban</span>
                </button>
              )}
            </div>
          </form>
        </div>
      )}
      {cur && finished && (
        <div className="g-quiz-done">
          <h3 ref={headRef} tabIndex={-1}>
            Skor kamu: {score}/{items.length} ({percent}%)
          </h3>
          <p className="g-quiz-msg">
            {percent === 100
              ? 'Sempurna! Semua jawaban benar.'
              : percent >= 70
                ? 'Bagus! Baca lagi alasan soal yang terlewat.'
                : 'Coba ulangi misinya, perhatikan bagian “Yang kamu pelajari”, lalu kerjakan kuis lagi.'}
          </p>
          <ol className="g-quiz-review">
            {items.map((it, i) => (
              <li key={i} className={answers[i] ? 'ok' : 'no'}>
                <span className="g-sr">{answers[i] ? 'Benar: ' : 'Salah: '}</span>
                {it.q} <em>— {it.pilihan[it.benar]}</em>
              </li>
            ))}
          </ol>
          <p className="g-muted">
            Skor terbaik di perangkat ini: <b>{Math.max(best ?? 0, percent)}%</b>
            {inTugas && ' · skor tercatat di tugas kelas'}
          </p>
          <div className="g-quiz-actions">
            <button type="button" className="btn" onClick={restart}>
              <span>Ulangi kuis</span>
            </button>
            <button type="button" className="btn btn-run" onClick={close}>
              <span>Selesai</span>
            </button>
          </div>
        </div>
      )}
    </GuruDialog>
  );
}
