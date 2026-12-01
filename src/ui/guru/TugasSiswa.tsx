// Tampilan siswa untuk tugas Mode Kelas: daftar butir, nama, dan "kode hasil" untuk dikirim ke guru.
import { useState } from 'react';
import { encodeHasil, hasilFromProgress, ITEM_KIND_LABEL, itemKey, lewatTenggat, TUGAS_LIMIT, type TugasItem } from '../../lab/guru';
import { useGuru } from '../../lab/guru-store';
import { useLab } from '../../lab/store';
import { itemTitle } from './common';
import { GuruDialog } from './GuruDialog';
import { HonestNote } from './HonestNote';
import './kelas.css';

function clearHash() {
  if (window.location.hash) history.replaceState(null, '', window.location.pathname + window.location.search);
}

function kerjakan(it: TugasItem) {
  const g = useGuru.getState();
  if (it.k === 'q') {
    g.open({ kind: 'kuis', missionId: it.id, back: 'tugas' });
    return;
  }
  useGuru.setState({ view: null });
  if (it.k === 'c') useLab.getState().loadChallenge(it.id);
  else useLab.getState().enterLab(it.id);
}

export default function TugasSiswa() {
  const tugas = useGuru((s) => s.tugas);
  const siswa = useGuru((s) => s.siswa);
  const progres = useGuru((s) => s.progres);
  const [nama, setNama] = useState(siswa);
  const [code, setCode] = useState<string | null>(null);
  const close = () => useGuru.getState().close();
  if (!tugas) return null;

  const done = tugas.item.filter((it) => progres[itemKey(it)] !== undefined).length;
  const telat = lewatTenggat(tugas.tenggat);
  const namaOk = nama.trim().length > 0;

  const makeCode = () => {
    if (!namaOk) return;
    useGuru.getState().setSiswa(nama.trim().slice(0, TUGAS_LIMIT.nama));
    setCode(encodeHasil(hasilFromProgress(tugas, nama, useGuru.getState().progres)));
  };

  return (
    <GuruDialog title={tugas.judul} kicker={`Tugas kelas${tugas.kelas ? ` · ${tugas.kelas}` : ''}`} onClose={close}>
      <div className="g-tugas">
        <p className="g-tugas-meta">
          <span>
            {done}/{tugas.item.length} butir selesai
          </span>
          {tugas.tenggat && <span className={telat ? 'g-late' : ''}>Tenggat {tugas.tenggat}{telat ? ' (sudah lewat)' : ''}</span>}
        </p>

        <label className="g-field">
          <span>Nama lengkap *</span>
          <input
            data-autofocus
            value={nama}
            maxLength={TUGAS_LIMIT.nama}
            onChange={(e) => {
              setNama(e.target.value);
              setCode(null);
            }}
            onBlur={() => nama.trim() && useGuru.getState().setSiswa(nama.trim())}
            placeholder="Tulis namamu seperti di absen"
            autoComplete="name"
          />
        </label>

        <ol className="g-checklist">
          {tugas.item.map((it) => {
            const v = progres[itemKey(it)];
            const ok = v !== undefined;
            return (
              <li key={itemKey(it)} className={ok ? 'ok' : ''}>
                <span className="g-tick" aria-hidden>{ok ? '✓' : ''}</span>
                <span className={`g-kind g-kind-${it.k}`}>{ITEM_KIND_LABEL[it.k]}</span>
                <span className="g-chosen-t">{itemTitle(it)}</span>
                <span className="g-status">{!ok ? 'Belum' : it.k === 'm' ? 'Selesai' : `${v}%`}</span>
                <button type="button" className="btn" onClick={() => kerjakan(it)}>
                  <span>{ok && it.k !== 'm' ? 'Ulangi' : 'Kerjakan'}</span>
                </button>
              </li>
            );
          })}
        </ol>
        <p className="g-muted">
          Misi tercatat selesai setelah semua kabel terpasang dan simulasi dijalankan. Kuis dan tantangan mencatat skor
          terbaikmu selama tugas ini aktif.
        </p>

        <div className="g-hasil">
          <div className="g-sub">Kode hasil</div>
          <p className="g-muted">
            Kode berisi namamu, id tugas, nilai tiap butir, dan waktu pembuatan. Salin lalu kirim ke gurumu (chat kelas,
            LMS, atau formulir). Boleh dibuat ulang kapan saja — guru memakai kode terbaru.
          </p>
          <div className="g-row">
            <button type="button" className="btn btn-run" disabled={!namaOk} onClick={makeCode}>
              <span>Buat kode hasil</span>
            </button>
            {!namaOk && <span className="g-muted">Isi nama dulu.</span>}
          </div>
          {code && (
            <div className="g-copy" role="status">
              <textarea readOnly value={code} rows={2} aria-label="Kode hasil" onFocus={(e) => e.currentTarget.select()} />
              <button
                type="button"
                className="btn"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(code);
                    useLab.getState().showToast('ok', 'Kode hasil disalin. Kirim ke gurumu.');
                  } catch {
                    useLab.getState().showToast('warn', 'Gagal menyalin — pilih kodenya lalu salin manual.');
                  }
                }}
              >
                <span>Salin kode</span>
              </button>
            </div>
          )}
        </div>

        <HonestNote />

        <div className="g-row g-tugas-foot">
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => {
              if (window.confirm('Mulai ulang tugas ini untuk siswa lain di perangkat ini? Nama dan progres akan dihapus.')) {
                useGuru.getState().resetProgres();
                setNama('');
                setCode(null);
              }
            }}
          >
            <span>Ganti siswa</span>
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => {
              if (window.confirm('Keluar dari tugas ini? Progres di perangkat ini akan dihapus.')) {
                clearHash();
                useGuru.getState().leaveTugas();
              }
            }}
          >
            <span>Keluar dari tugas</span>
          </button>
          <button type="button" className="btn btn-run" onClick={close}>
            <span>Tutup</span>
          </button>
        </div>
      </div>
    </GuruDialog>
  );
}
