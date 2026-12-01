// Mode Blok: sakelar "Blok | Teks" di tab Kode + area blok (Blockly dimuat terpisah saat dibutuhkan).
import { Component, lazy, Suspense, useState, type ReactNode } from 'react';
import { getActiveMission, useLab } from '../lab/store';
import './blocks.css';

const BlockEditor = lazy(() => import('./BlockEditor'));

/** apakah kode teks masih sama dengan hasil blok terakhir (beralih ke blok tidak menghilangkan apa pun) */
function textMatchesBlocks(): boolean {
  const s = useLab.getState();
  if (!s.blocks) return false;
  if (s.blockGen !== null) return s.code === s.blockGen;
  const m = getActiveMission(s);
  return !s.challengeId && m.blocks === s.blocks && s.code === m.code;
}

export function BlockModeBar({ showCode, onToggleCode, onExpand }: { showCode: boolean; onToggleCode: () => void; onExpand: () => void }) {
  const mode = useLab((s) => s.codeMode);
  const hasBlocks = useLab((s) => !!s.blocks);
  const readonly = useLab((s) => s.embed.active && s.embed.readonly);
  const [ask, setAsk] = useState(false);

  const toBlocks = () => {
    if (mode === 'blok') return;
    if (textMatchesBlocks()) useLab.getState().setCodeMode('blok');
    else setAsk(true);
  };

  return (
    <div className="dvb-bar">
      <div className="dvb-seg" role="radiogroup" aria-label="Cara menulis program">
        <button role="radio" aria-checked={mode === 'blok'} className={mode === 'blok' ? 'is-on' : ''} onClick={toBlocks} disabled={readonly && mode !== 'blok'}>
          <span aria-hidden>🧩</span> Blok
        </button>
        <button role="radio" aria-checked={mode === 'teks'} className={mode === 'teks' ? 'is-on' : ''} onClick={() => useLab.getState().setCodeMode('teks')} disabled={readonly && mode !== 'teks'}>
          <span aria-hidden>⌨</span> Teks
        </button>
      </div>
      {mode === 'blok' ? (
        <div className="dvb-bar-actions">
          <button className="dvb-mini" onClick={onToggleCode} aria-pressed={showCode} title="Tampilkan/sembunyikan kode C++ hasil blok">
            {showCode ? 'Sembunyikan C++' : 'Lihat C++'}
          </button>
          <button className="dvb-mini" onClick={onExpand} title="Perbesar area blok (layar penuh)" aria-label="Perbesar area blok">
            ⛶ Perbesar
          </button>
        </div>
      ) : (
        <span className="dvb-hint">{hasBlocks ? 'teks bebas disunting — blok tidak ikut berubah' : 'tulis Arduino C++ langsung'}</span>
      )}
      {ask && (
        <div className="dvb-ask" role="alertdialog" aria-modal="true" aria-labelledby="dvb-ask-t">
          <div className="dvb-ask-card">
            <b id="dvb-ask-t">{hasBlocks ? 'Perubahan teks akan hilang' : 'Mulai dari blok?'}</b>
            <p>
              {hasBlocks
                ? 'Kode teks sudah diubah sejak dibuat dari blok. Di Mode Blok, kode selalu dibuat ulang dari blok — perubahan teks tadi akan dibuang.'
                : 'Sketsa ini belum punya blok. Mode Blok dimulai dari blok kosong dan kode teks yang sekarang akan diganti.'}
            </p>
            <div className="dvb-ask-row">
              <button
                className="dvb-btn is-warn"
                onClick={() => {
                  setAsk(false);
                  useLab.getState().setCodeMode('blok');
                }}
              >
                {hasBlocks ? 'Pakai blok, buang perubahan teks' : 'Mulai dengan blok'}
              </button>
              <button className="dvb-btn" autoFocus onClick={() => setAsk(false)}>
                Tetap di mode teks
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/** galat di editor blok tidak boleh merusak seluruh aplikasi: tampilkan pesan & tawarkan mode teks */
class BlockBoundary extends Component<{ children: ReactNode }, { err: string | null }> {
  state = { err: null as string | null };
  static getDerivedStateFromError(e: unknown) {
    return { err: e instanceof Error ? e.message : String(e) };
  }
  componentDidCatch(e: unknown) {
    console.error('[DEV-IO] Mode Blok gagal dimuat:', e);
  }
  render() {
    if (!this.state.err) return this.props.children;
    return (
      <div className="dvb-loading dvb-error" role="alert">
        <span>Mode Blok gagal dimuat.</span>
        <button className="dvb-btn" onClick={() => useLab.getState().setCodeMode('teks')}>
          Pakai mode teks
        </button>
      </div>
    );
  }
}

/** area blok (Blockly) — hanya dirender saat Mode Blok aktif */
export function BlockArea({ expanded, onCollapse }: { expanded: boolean; onCollapse: () => void }) {
  return (
    <BlockBoundary>
      <Suspense fallback={<div className="dvb-loading">Memuat blok…</div>}>
        <BlockEditor expanded={expanded} onCollapse={onCollapse} />
      </Suspense>
    </BlockBoundary>
  );
}
