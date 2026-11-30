// Lapisan di atas kanvas: pil petunjuk, toast, dan dialog pilih misi.
import { useEffect, useState } from 'react';
import { CATALOG } from '../lab/catalog';
import { MISSIONS } from '../lab/missions';
import { getActiveMission, useLab } from '../lab/store';
import { IcClose } from './icons';

export function HintPill() {
  const running = useLab((s) => s.running);
  const pending = useLab((s) => s.pending);
  const guiding = useLab((s) => s.guide.length > 0);
  const total = useLab((s) => s.stepsDone.length);
  const missionId = useLab((s) => s.missionId);
  const customMission = useLab((s) => s.customMission);
  const m = getActiveMission({ missionId, customMission });
  let text: string;
  let tone = '';
  if (pending) {
    text = 'Sekarang klik pin tujuan  ·  Esc untuk batal';
    tone = 'go';
  } else if (running) {
    text = m.runHint;
    tone = 'run';
  } else if (guiding) {
    text = 'Klik pin yang menyala, lalu pin pasangannya.';
    tone = 'guide';
  } else if (total > 0) {
    text = 'Rangkaian lengkap — tekan Jalankan.';
    tone = 'go';
  } else {
    text = 'Klik pin lalu pin lain untuk memasang kabel  ·  seret komponen untuk memindahkannya';
  }
  return (
    <div className={`hint ${tone}`} role="status" key={text}>
      <span className="hint-dot" />
      {text}
    </div>
  );
}

export function Toast() {
  const toast = useLab((s) => s.toast);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => {
      if (useLab.getState().toast?.id === toast.id) useLab.getState().dismissToast();
    }, toast.kind === 'err' ? 9000 : 6000);
    return () => clearTimeout(t);
  }, [toast]);
  if (!toast) return null;
  return (
    <div className={`toast toast-${toast.kind}`} role="alert" key={toast.id}>
      <b>{toast.kind === 'err' ? 'Galat' : toast.kind === 'warn' ? 'Perhatian' : 'Info'}</b>
      <span>{toast.text}</span>
      <button className="x" onClick={() => useLab.getState().dismissToast()} aria-label="Tutup">
        <IcClose size={13} />
      </button>
    </div>
  );
}

const LEVEL_CLASS: Record<string, string> = { Pemula: 'lv-1', Menengah: 'lv-2', Lanjut: 'lv-3', Bebas: 'lv-0' };
type BoardFilter = 'all' | 'uno' | 'esp32';

export function MissionsDialog() {
  const open = useLab((s) => s.missionsOpen);
  const current = useLab((s) => s.missionId);
  const [board, setBoard] = useState<BoardFilter>('all');
  const [query, setQuery] = useState('');
  if (!open) return null;
  const close = () => useLab.getState().setMissionsOpen(false);
  const espCount = MISSIONS.filter((m) => m.parts.some((p) => p.type === 'esp32')).length;
  const unoCount = MISSIONS.length - espCount;
  const q = query.trim().toLowerCase();
  const list = MISSIONS.filter((m) => {
    const isEsp = m.parts.some((p) => p.type === 'esp32');
    if (board === 'esp32' && !isEsp) return false;
    if (board === 'uno' && isEsp) return false;
    if (!q) return true;
    const partNames = m.parts.map((p) => `${CATALOG[p.type].name} ${CATALOG[p.type].short}`).join(' ').toLowerCase();
    return (
      m.id.toLowerCase().includes(q) ||
      m.title.toLowerCase().includes(q) ||
      m.tagline.toLowerCase().includes(q) ||
      m.no.toLowerCase().includes(q) ||
      partNames.includes(q)
    );
  });
  return (
    <div className="modal" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label="Pilih misi">
        <header>
          <div>
            <span className="idx">MISI</span>
            <h3>Pilih apa yang ingin kamu bangun</h3>
          </div>
          <button className="x" onClick={close} aria-label="Tutup"><IcClose size={16} /></button>
        </header>
        <div className="sheet-filters" role="group" aria-label="Filter papan mikrokontroler">
          <button className={`chip ${board === 'all' ? 'on' : ''}`} onClick={() => setBoard('all')}>
            Semua ({MISSIONS.length})
          </button>
          <button className={`chip ${board === 'uno' ? 'on' : ''}`} onClick={() => setBoard('uno')}>
            Arduino Uno ({unoCount})
          </button>
          <button className={`chip ${board === 'esp32' ? 'on' : ''}`} onClick={() => setBoard('esp32')}>
            ESP32 ({espCount})
          </button>
          <input
            className="sheet-search"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari misi atau modul…"
            aria-label="Cari misi atau modul"
          />
        </div>
        <div className="cards scroll">
          {list.map((m) => {
            const isEsp = m.parts.some((p) => p.type === 'esp32');
            const kinds = [...new Set(m.parts.filter((p) => p.type !== 'uno' && p.type !== 'esp32').map((p) => CATALOG[p.type].short))];
            return (
              <button
                key={m.id}
                className={`card ${m.id === current ? 'on' : ''} ${m.level === 'Bebas' ? 'free' : ''}`}
                onClick={() => useLab.getState().loadMission(m.id)}
              >
                <span className="card-no">{m.no}</span>
                <span className="card-meta">
                  <span className={`lv ${LEVEL_CLASS[m.level]}`}>{m.level}</span>
                  <span className={`mcu-tag ${isEsp ? 'esp' : 'uno'}`}>{isEsp ? 'ESP32' : 'Uno'}</span>
                  {m.minutes > 0 && <span>{m.minutes} mnt</span>}
                  {m.wires.length > 0 && <span>{m.wires.length} kabel</span>}
                </span>
                <b>{m.title}</b>
                <p>{m.tagline}</p>
                <span className="card-parts">{kinds.length ? kinds.join(' · ') : 'Semua komponen'}</span>
              </button>
            );
          })}
          {list.length === 0 && (
            <div className="landing-empty">
              Tidak ada misi yang cocok dengan kata kunci <b>“{query}”</b>.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

const SHORTCUTS: [string, string][] = [
  ['Ctrl / ⌘ + Enter', 'Jalankan atau hentikan simulasi'],
  ['Ctrl / ⌘ + Z', 'Urungkan (Undo) aksi komponen & kabel'],
  ['Ctrl / ⌘ + Y / Shift+Z', 'Ulangi (Redo) aksi komponen & kabel'],
  ['R', 'Putar komponen terpilih 90°'],
  ['Delete / Backspace', 'Hapus komponen atau kabel terpilih'],
  ['Esc', 'Batal pasang kabel / tutup dialog / keluar mode'],
  ['?', 'Tampilkan atau tutup panduan pintasan ini'],
];

export function ShortcutsDialog() {
  const open = useLab((s) => s.shortcutsOpen);
  if (!open) return null;
  const close = () => useLab.getState().setShortcutsOpen(false);
  return (
    <div className="modal" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div className="sheet sheet-sm" role="dialog" aria-modal="true" aria-label="Pintasan keyboard">
        <header>
          <div>
            <span className="idx">BANTUAN</span>
            <h3>Pintasan Keyboard &amp; Kontrol</h3>
          </div>
          <button className="x" onClick={close} aria-label="Tutup"><IcClose size={16} /></button>
        </header>
        <div className="shortcuts-body scroll">
          <ul className="shortcuts-list">
            {SHORTCUTS.map(([k, desc]) => (
              <li key={k}>
                <kbd>{k}</kbd>
                <span>{desc}</span>
              </li>
            ))}
          </ul>
          <p className="shortcuts-note">
            Di meja 3D: seret kiri untuk memutar kamera, klik kanan untuk menggeser, gulir untuk zoom, dan klik pin ke pin untuk memasang kabel.
          </p>
        </div>
      </div>
    </div>
  );
}
