// Editor Mode Blok (Google Blockly). Dimuat terpisah — tidak menambah bundel utama.
// Blok adalah sumber kebenaran: setiap perubahan blok membuat ulang kode Arduino C++ di store.
import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useLab } from '../lab/store';
import { Blockly } from '../blocks/blockly';
import { COLORS, registerBlocks } from '../blocks/defs';
import { generateSketch } from '../blocks/generator';
import { setBlockBoard, type BlockBoard } from '../blocks/pins';
import { buildToolbox } from '../blocks/toolbox';
import { B, workspace as wsJson } from '../blocks/build';

const MEDIA = `${import.meta.env.BASE_URL}blockly-media/`;

let theme: any = null;
function devioTheme() {
  if (theme) return theme;
  const st = (c: string) => ({ colourPrimary: c });
  theme = Blockly.Theme.defineTheme('devio', {
    name: 'devio',
    base: Blockly.Themes.Classic,
    blockStyles: {
      logic_blocks: st(COLORS.logika),
      loop_blocks: st(COLORS.ulang),
      math_blocks: st(COLORS.matematika),
      text_blocks: st(COLORS.teks),
      variable_blocks: st(COLORS.variabel),
      procedure_blocks: st(COLORS.fungsi),
    },
    categoryStyles: {},
    componentStyles: {
      workspaceBackgroundColour: '#fffaf0',
      toolboxBackgroundColour: '#f5eedd',
      toolboxForegroundColour: '#1d2350',
      flyoutBackgroundColour: '#ebe2cc',
      flyoutForegroundColour: '#1d2350',
      flyoutOpacity: 0.96,
      scrollbarColour: '#b9ae93',
      scrollbarOpacity: 0.7,
      insertionMarkerColour: '#1d2350',
      insertionMarkerOpacity: 0.25,
    },
    fontStyle: { family: "'Lexend Variable', 'Lexend', system-ui, sans-serif", weight: '600', size: 11 },
    startHats: true,
  });
  return theme;
}

const boardOf = (parts: Record<string, { type: string }>): BlockBoard =>
  Object.values(parts).some((p) => p.type === 'esp32') ? 'esp32' : 'uno';

const EMPTY = wsJson([B.mulai([], [])]);

export default function BlockEditor({ expanded, onCollapse }: { expanded: boolean; onCollapse: () => void }) {
  const host = useRef<HTMLDivElement>(null);
  const readonly = useLab((s) => s.embed.active && s.embed.readonly);
  const board = useLab((s) => boardOf(s.parts));
  const boardRef = useRef(board);
  boardRef.current = board;
  const regenRef = useRef<() => void>(() => {});
  const wsRef = useRef<ReturnType<typeof Blockly.inject> | null>(null);

  // suntik Blockly (ulang saat ganti antara panel ↔ layar penuh, karena wadahnya pindah)
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    registerBlocks();
    setBlockBoard(boardRef.current);
    const narrow = el.clientWidth < 340 && !expanded;
    const ws = Blockly.inject(el, {
      toolbox: buildToolbox() as any,
      theme: devioTheme(),
      renderer: 'zelos',
      media: MEDIA,
      sounds: false,
      trashcan: !readonly,
      readOnly: readonly,
      horizontalLayout: narrow,
      toolboxPosition: 'start',
      maxInstances: { dv_mulai: 1 },
      move: { scrollbars: true, drag: true, wheel: true },
      zoom: { controls: true, wheel: false, pinch: true, startScale: expanded ? 0.85 : 0.68, maxScale: 2, minScale: 0.35, scaleSpeed: 1.15 },
      grid: { spacing: 24, length: 2, colour: '#e3d9c2', snap: true },
    });

    wsRef.current = ws;
    let lastJson: string | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let loading = false;

    const regen = () => {
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      if (loading || readonly) return;
      const json = JSON.stringify(Blockly.serialization.workspaces.save(ws));
      const { code } = generateSketch(ws, boardRef.current);
      lastJson = json;
      useLab.getState().setBlocks(json, code);
    };
    regenRef.current = regen;

    const load = (json: string | null) => {
      loading = true;
      Blockly.Events.disable();
      try {
        ws.clear();
        Blockly.serialization.workspaces.load(JSON.parse(json ?? EMPTY), ws);
      } catch {
        ws.clear();
        Blockly.serialization.workspaces.load(JSON.parse(EMPTY), ws);
        useLab.getState().showToast('warn', 'Blok tersimpan rusak — dimulai dari blok kosong.');
      } finally {
        Blockly.Events.enable();
        loading = false;
      }
      // blok lepas tampil pudar: tidak ikut dijalankan
      for (const b of ws.getTopBlocks(false)) {
        if (b.type !== 'dv_mulai' && b.type !== 'procedures_defnoreturn' && !b.outputConnection) b.setDisabledReason(true, 'ORPHANED_BLOCK');
      }
      lastJson = json;
      regen();
    };

    ws.addChangeListener(Blockly.Events.disableOrphans);
    ws.addChangeListener((e: any) => {
      if (loading || e.isUiEvent) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(regen, 160);
    });

    load(useLab.getState().blocks);

    // perubahan dari luar (atur ulang, impor, ganti misi): muat ulang blok
    const unsub = useLab.subscribe((s, prev) => {
      if (s.blocks !== prev.blocks && s.blocks !== lastJson && s.codeMode === 'blok') load(s.blocks);
    });

    const ro = new ResizeObserver(() => Blockly.svgResize(ws));
    ro.observe(el);

    return () => {
      if (timer) regen();
      unsub();
      ro.disconnect();
      wsRef.current = null;
      ws.dispose();
    };
  }, [expanded, readonly]);

  // papan berganti (Uno ↔ ESP32): menu pin & baud Serial ikut berubah
  useEffect(() => {
    setBlockBoard(board);
    regenRef.current();
  }, [board]);

  useEffect(() => {
    if (!expanded) return;
    // fase capture: Blockly menahan Esc untuk menutup menu/flyout — Esc pertama menutup itu dulu
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const flyout = wsRef.current?.getToolbox()?.getFlyout();
      if (Blockly.WidgetDiv.isVisible() || Blockly.DropDownDiv.isVisible() || flyout?.isVisible()) return;
      onCollapse();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [expanded, onCollapse]);

  const area = <div className="dvb-ws" ref={host} aria-label="Ruang kerja blok" />;
  if (!expanded) return area;
  return createPortal(
    <div className="dvb-full" role="dialog" aria-modal="true" aria-label="Mode Blok layar penuh">
      <div className="dvb-full-bar">
        <b>🧩 Mode Blok</b>
        <span className="dvb-hint">Kode C++ dibuat otomatis dari blok · Esc untuk kembali</span>
        <button className="dvb-btn" onClick={onCollapse}>
          Kembali ke panel
        </button>
      </div>
      {area}
    </div>,
    document.body,
  );
}
