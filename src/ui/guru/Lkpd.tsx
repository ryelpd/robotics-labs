// LKPD (Lembar Kerja Peserta Didik) per misi: tampil di layar dan siap dicetak A4
// lewat window.print() ("Cetak / Simpan PDF"). Saat mencetak, seluruh tampilan aplikasi disembunyikan.
import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { CATALOG, LED_COLORS } from '../../lab/catalog';
import { endLabel } from '../../lab/labels';
import { useGuru } from '../../lab/guru-store';
import { missionById, type Mission } from '../../lab/missions';
import type { PartInst } from '../../lab/store';
import { SchoolBadges } from './Badges';
import { useCurriculum } from './common';
import './lkpd.css';

const PRINT_CLASS = 'g-lkpd-open';

function partsRecord(m: Mission): Record<string, PartInst> {
  const rec: Record<string, PartInst> = {};
  for (const p of m.parts) rec[p.id] = { id: p.id, type: p.type, x: p.x, z: p.z, rot: p.rot ?? 0, props: p.props ?? {} };
  return rec;
}

/** daftar alat & bahan: nama katalog + jumlah (+ warna LED) */
function alatBahan(m: Mission): { name: string; n: number }[] {
  const map = new Map<string, number>();
  for (const p of m.parts) {
    let name = CATALOG[p.type]?.name ?? p.type;
    if (p.type === 'led' && p.props?.color) name += ` (${(LED_COLORS[p.props.color]?.name ?? p.props.color).toLowerCase()})`;
    map.set(name, (map.get(name) ?? 0) + 1);
  }
  return [...map].map(([name, n]) => ({ name, n }));
}

const GENERIC_TABEL = { kolom: ['Percobaan', 'Yang diubah', 'Yang diamati', 'Catatan'], baris: 5 };
const GENERIC_PERTANYAAN = [
  'Apa yang terjadi saat simulasi dijalankan? Jelaskan dengan kata-katamu sendiri.',
  'Bagian kode mana yang paling menentukan perilaku rangkaian? Mengapa?',
  'Di mana alat seperti ini bisa dipakai dalam kehidupan sehari-hari?',
];

export default function Lkpd({ missionId }: { missionId: string }) {
  const cur = useCurriculum();
  const m = missionById(missionId);
  const info = cur?.[missionId];
  const close = () => useGuru.getState().close();
  const toolbarRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    document.documentElement.classList.add(PRINT_CLASS);
    const prevTitle = document.title;
    document.title = `LKPD ${m.no} – ${m.title}`;
    const prevFocus = document.activeElement as HTMLElement | null;
    toolbarRef.current?.querySelector<HTMLElement>('[data-autofocus]')?.focus();
    return () => {
      document.documentElement.classList.remove(PRINT_CLASS);
      document.title = prevTitle;
      if (prevFocus && document.contains(prevFocus)) prevFocus.focus();
    };
  }, [m.no, m.title]);

  const parts = partsRecord(m);
  const tabel = info?.tabel ?? GENERIC_TABEL;
  const pertanyaan = info?.pertanyaan?.length ? info.pertanyaan : GENERIC_PERTANYAAN;
  const tujuan = info?.tujuan ?? [];

  return createPortal(
    <div
      className="g-lkpd-root"
      role="dialog"
      aria-modal="true"
      aria-label={`LKPD misi ${m.no}: ${m.title}`}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Escape') close();
      }}
    >
      <div className="g-lkpd-toolbar" ref={toolbarRef}>
        <button type="button" className="btn" onClick={close} data-autofocus>
          <span>← Kembali</span>
        </button>
        <span className="g-lkpd-tool-t">LKPD · Misi {m.no}</span>
        <button type="button" className="btn btn-run" onClick={() => window.print()}>
          <span>Cetak / Simpan PDF</span>
        </button>
      </div>
      <article className="g-lkpd-sheet">
        <header className="g-lkpd-head">
          <div>
            <span className="g-lkpd-kicker">Lembar Kerja Peserta Didik · DEV-IO</span>
            <h1>
              Misi {m.no}: {m.title}
            </h1>
            <p className="g-lkpd-tag">{m.tagline}</p>
          </div>
          <div className="g-lkpd-meta">
            {info ? <SchoolBadges info={info} full /> : <span className="g-mp">Lainnya</span>}
            <span>± {m.minutes} menit</span>
          </div>
        </header>

        <section className="g-lkpd-id" aria-label="Identitas">
          <div><span>Nama</span><i /></div>
          <div><span>Kelas</span><i /></div>
          <div><span>Tanggal</span><i /></div>
          <div><span>Kelompok</span><i /></div>
        </section>

        <section className="g-lkpd-sec">
          <h2>A. Tujuan pembelajaran</h2>
          {tujuan.length > 0 ? (
            <ol>
              {tujuan.map((t, i) => <li key={i}>{t}</li>)}
            </ol>
          ) : (
            <div className="g-lkpd-lines" aria-label="Diisi guru"><i /><i /></div>
          )}
        </section>

        <section className="g-lkpd-sec">
          <h2>B. Dasar singkat</h2>
          <p>{m.intro}</p>
        </section>

        <section className="g-lkpd-sec">
          <h2>C. Alat &amp; bahan</h2>
          <ul className="g-lkpd-cols">
            <li>Komputer/laptop/tablet dengan peramban (simulator DEV-IO)</li>
            {alatBahan(m).map((a) => (
              <li key={a.name}>
                {a.n > 1 ? `${a.n} × ` : ''}
                {a.name}
              </li>
            ))}
            {m.wires.length > 0 && <li>{m.wires.length} kabel jumper (virtual)</li>}
          </ul>
        </section>

        <section className="g-lkpd-sec">
          <h2>D. Langkah kerja</h2>
          <ol className="g-lkpd-steps">
            <li>Buka DEV-IO, pilih misi <b>#{m.no} {m.title}</b>, lalu tekan <b>Mulai Skenario</b>.</li>
            <li>
              Pasang kabel berikut satu per satu (centang setelah terpasang):
              <ol className="g-lkpd-wires">
                {m.wires.map((w, i) => {
                  const a = endLabel(parts, w.a);
                  const b = endLabel(parts, w.b);
                  return (
                    <li key={i}>
                      <span className="g-box" aria-hidden />
                      <span>
                        {a.part} <code>{a.pin}</code> → {b.part} <code>{b.pin}</code>
                      </span>
                    </li>
                  );
                })}
              </ol>
            </li>
            <li>Buka tab <b>Kode</b>, baca sketsanya, lalu tekan <b>Jalankan</b>.</li>
            <li>Amati: {m.runHint}</li>
            {m.tryIt.map((t, i) => (
              <li key={i}>Percobaan: {t}</li>
            ))}
            <li>Catat hasil pengamatanmu di tabel di bawah.</li>
          </ol>
        </section>

        <section className="g-lkpd-sec g-lkpd-keep">
          <h2>E. Tabel pengamatan</h2>
          <div className="g-lkpd-table-wrap">
          <table className="g-lkpd-table">
            <thead>
              <tr>
                <th scope="col" className="g-no">No</th>
                {tabel.kolom.map((k) => (
                  <th scope="col" key={k}>{k}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: tabel.baris }, (_, i) => (
                <tr key={i}>
                  <td className="g-no">{i + 1}</td>
                  {tabel.kolom.map((k) => (
                    <td key={k} />
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </section>

        <section className="g-lkpd-sec">
          <h2>F. Pertanyaan</h2>
          <ol className="g-lkpd-qs">
            {pertanyaan.map((p, i) => (
              <li key={i} className="g-lkpd-keep">
                <p>{p}</p>
                <div className="g-lkpd-lines" aria-hidden><i /><i /><i /></div>
              </li>
            ))}
          </ol>
        </section>

        <section className="g-lkpd-sec g-lkpd-keep">
          <h2>G. Kesimpulan</h2>
          <div className="g-lkpd-concl" aria-label="Kotak kesimpulan" />
        </section>

        <footer className="g-lkpd-foot">
          <span>Paraf guru: ____________</span>
          <span>Nilai: ______</span>
          <span>DEV-IO · Misi {m.no} · {m.id}</span>
        </footer>
      </article>
    </div>,
    document.body,
  );
}
