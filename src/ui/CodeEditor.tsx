// Editor sketsa (CodeMirror 6) dengan tema gelap + sorotan fungsi Arduino.
import { useCallback, useEffect, useRef, useState } from 'react';
import { closeBrackets, closeBracketsKeymap } from '@codemirror/autocomplete';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { cpp } from '@codemirror/lang-cpp';
import { bracketMatching, HighlightStyle, indentOnInput, indentUnit, syntaxHighlighting } from '@codemirror/language';
import {
  ChangeSet, Compartment, EditorState, MapMode, RangeSet, StateEffect, StateField, Transaction, type Text,
} from '@codemirror/state';
import {
  Decoration, drawSelection, EditorView, gutter, GutterMarker, highlightActiveLine, highlightActiveLineGutter, keymap,
  lineNumbers, MatchDecorator, ViewPlugin, type DecorationSet, type ViewUpdate,
} from '@codemirror/view';
import { tags as t } from '@lezer/highlight';
import { useLab } from '../lab/store';
import { sim } from '../sim/sim';
import { DebugPanel } from './DebugPanel';

const theme = EditorView.theme(
  {
    '&': { height: '100%', fontSize: '12.5px', backgroundColor: 'transparent', color: '#1d2350' },
    '.cm-scroller': { fontFamily: "'JetBrains Mono', ui-monospace, monospace", lineHeight: '1.62', overflow: 'auto' },
    '.cm-content': { padding: '12px 0 40px', caretColor: '#ff7a1a' },
    '.cm-gutters': { backgroundColor: 'rgba(29, 35, 80, 0.035)', color: '#7a81a8', borderRight: '1px solid rgba(29, 35, 80, 0.12)', paddingLeft: '4px' },
    '.cm-lineNumbers .cm-gutterElement': { padding: '0 10px 0 6px', minWidth: '28px' },
    '.cm-activeLine': { backgroundColor: 'rgba(29, 35, 80, 0.045)' },
    '.cm-activeLineGutter': { backgroundColor: 'rgba(255, 201, 60, 0.25)', color: '#1d2350', fontWeight: '700' },
    '.cm-cursor, .cm-dropCursor': { borderLeftColor: '#ff7a1a', borderLeftWidth: '2px' },
    '&.cm-focused': { outline: 'none' },
    '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground, ::selection':
      { backgroundColor: 'rgba(255, 201, 60, 0.42)' },
    '.cm-matchingBracket': { backgroundColor: 'rgba(43, 155, 224, 0.2)', outline: '1px solid rgba(43, 155, 224, 0.5)' },
    '.cm-errline': { backgroundColor: 'rgba(239, 75, 75, 0.14)', boxShadow: 'inset 3px 0 0 #ef4b4b' },
    '.cm-dbgline': { backgroundColor: 'rgba(255, 201, 60, 0.38)', boxShadow: 'inset 3px 0 0 #e69500' },
    '.cm-bp-gutter .cm-gutterElement': { width: '18px', padding: '0 0 0 3px', cursor: 'pointer', display: 'flex', alignItems: 'center' },
    '.cm-lineNumbers .cm-gutterElement:hover': { color: '#1d2350', cursor: 'pointer' },
    '.cm-bp-dot': {
      display: 'block', width: '10px', height: '10px', borderRadius: '50%', background: '#ef4b4b',
      boxShadow: '0 0 0 1.5px #7f1d1d', boxSizing: 'border-box',
    },
    '.cm-bp-dot.is-off': { background: '#fff', boxShadow: 'inset 0 0 0 2px #ef4b4b' },
    '.cm-bp-arrow': {
      display: 'block', width: 0, height: 0, borderTop: '5px solid transparent', borderBottom: '5px solid transparent',
      borderLeft: '9px solid #e69500', marginLeft: '1px',
    },
    '.cm-bp-dot + .cm-bp-arrow': { marginLeft: '-9px' },
    '.cm-ardu-fn': { color: '#0b74b8', fontWeight: '600' },
    '.cm-ardu-const': { color: '#b45309', fontWeight: '600' },
  },
  { dark: false },
);

const highlight = HighlightStyle.define([
  { tag: [t.comment, t.lineComment, t.blockComment], color: '#7a81a8', fontStyle: 'italic' },
  { tag: [t.keyword, t.controlKeyword, t.modifier, t.definitionKeyword], color: '#c2410c', fontWeight: '600' },
  { tag: [t.typeName, t.standard(t.typeName)], color: '#0f766e', fontWeight: '600' },
  { tag: [t.number, t.bool, t.null], color: '#b45309' },
  { tag: [t.string, t.special(t.string), t.character], color: '#15803d' },
  { tag: [t.processingInstruction, t.meta], color: '#7e22ce' },
  { tag: [t.operator, t.punctuation, t.bracket], color: '#4c5484' },
  { tag: t.function(t.variableName), color: '#1d2350' },
  { tag: t.definition(t.variableName), color: '#1d2350' },
]);

const ARDU_FN =
  /\b(pinMode|digitalWrite|digitalRead|analogWrite|analogRead|delay|delayMicroseconds|millis|micros|tone|noTone|pulseIn|map|constrain|random|randomSeed|Serial|WiFi|HTTPClient|Wire|Adafruit_SSD1306|Adafruit_NeoPixel|Keypad|Stepper|WebServer|PubSubClient|WiFiClient|StaticJsonDocument|JsonDocument|deserializeJson|serializeJson|setup|loop|attach|write|read|print|println|begin|available|parseInt|readTemperature|readHumidity|init|backlight|noBacklight|clear|home|setCursor|setBrightness|showNumberDec|showNumberDecEx|setSegments|encodeDigit|LiquidCrystal_I2C|TM1637Display|status|localIP|RSSI|SSID|disconnect|mode|POST|GET|getString|end|addHeader|clearDisplay|display|setTextSize|setTextColor|drawPixel|drawLine|drawRect|fillRect|drawCircle|fillCircle|invertDisplay|setPixelColor|Color|numPixels|fill|show|makeKeymap|getKey|setSpeed|step|on|send|handleClient|arg|hasArg|setServer|setCallback|publish|subscribe|connected|connect)\b/g;
const ARDU_CONST =
  /\b(HIGH|LOW|INPUT|OUTPUT|INPUT_PULLUP|LED_BUILTIN|A[0-5]|D[0-9]+|VP|VN|DHT11|DHT22|PI|WL_CONNECTED|WL_DISCONNECTED|WL_IDLE_STATUS|WL_NO_SSID_AVAIL|WIFI_STA|WIFI_AP|WIFI_AP_STA|SSD1306_SWITCHCAPVCC|WHITE|BLACK|INVERSE|NEO_GRB|NEO_KHZ800)\b/g;

function matcher(re: RegExp, cls: string) {
  const deco = new MatchDecorator({ regexp: re, decoration: Decoration.mark({ class: cls }) });
  return ViewPlugin.fromClass(
    class {
      decorations: DecorationSet;
      constructor(view: EditorView) {
        this.decorations = deco.createDeco(view);
      }
      update(u: ViewUpdate) {
        this.decorations = deco.updateDeco(u, this.decorations);
      }
    },
    { decorations: (v) => v.decorations },
  );
}

const setErrorLine = StateEffect.define<number>();
const readOnlyComp = new Compartment();
const errorLine = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(deco, tr) {
    deco = deco.map(tr.changes);
    for (const e of tr.effects) {
      if (!e.is(setErrorLine)) continue;
      if (e.value < 1 || e.value > tr.state.doc.lines) deco = Decoration.none;
      else deco = Decoration.set([Decoration.line({ class: 'cm-errline' }).range(tr.state.doc.line(e.value).from)]);
    }
    return deco;
  },
  provide: (f) => EditorView.decorations.from(f),
});

// ───── titik henti (breakpoint) & baris aktif debugger ─────
const toggleBp = StateEffect.define<number>();
const clearBps = StateEffect.define<null>();
const setOffBps = StateEffect.define<number[]>();
const setCurLine = StateEffect.define<number>();

class BpMarker extends GutterMarker {
  constructor(readonly off: boolean) {
    super();
  }
  eq(o: GutterMarker) {
    return o instanceof BpMarker && o.off === this.off;
  }
  toDOM() {
    const el = document.createElement('span');
    el.className = this.off ? 'cm-bp-dot is-off' : 'cm-bp-dot';
    el.title = this.off ? 'Titik henti tidak di baris kode — diabaikan' : 'Titik henti (klik untuk menghapus)';
    return el;
  }
}
const BP_ON = new BpMarker(false);
const BP_OFF = new BpMarker(true);
// startSide > 0: teks yang disisipkan tepat di awal baris (Enter) mendorong titik henti ikut turun bersama kodenya
// MapMode.Simple: menghapus baris lain di atasnya tidak ikut menghapus titik henti
BP_ON.startSide = BP_OFF.startSide = 1;
BP_ON.mapMode = BP_OFF.mapMode = MapMode.Simple;
class ArrowMarker extends GutterMarker {
  toDOM() {
    const el = document.createElement('span');
    el.className = 'cm-bp-arrow';
    el.title = 'Debugger berhenti di sini';
    return el;
  }
}
const ARROW = new ArrowMarker();
ARROW.startSide = 2;

/** posisi awal baris yang bertitik henti */
const bpField = StateField.define<RangeSet<GutterMarker>>({
  create: () => RangeSet.empty,
  update(set, tr) {
    if (tr.docChanged) {
      set = set.map(tr.changes);
      // rapikan: satu titik henti per baris, selalu di awal baris
      const starts = new Set<number>();
      set.between(0, tr.state.doc.length, (from) => {
        starts.add(tr.state.doc.lineAt(from).from);
      });
      set = RangeSet.of([...starts].sort((a, b) => a - b).map((p) => BP_ON.range(p)));
    }
    for (const e of tr.effects) {
      if (e.is(clearBps)) set = RangeSet.empty;
      else if (e.is(toggleBp)) {
        let has = false;
        set.between(e.value, e.value, (from) => {
          if (from === e.value) has = true;
        });
        set = has ? set.update({ filter: (from) => from !== e.value }) : set.update({ add: [BP_ON.range(e.value)] });
      }
    }
    return set;
  },
});
/** baris editor yang titik hentinya tidak akan pernah berhenti (bukan baris pernyataan) */
const offField = StateField.define<number[]>({
  create: () => [],
  update(v, tr) {
    for (const e of tr.effects) if (e.is(setOffBps)) v = e.value;
    return v;
  },
});
/** posisi awal baris tempat debugger berhenti (-1 = tidak ada) */
const curField = StateField.define<number>({
  create: () => -1,
  update(pos, tr) {
    if (pos >= 0 && tr.docChanged) pos = tr.state.doc.lineAt(tr.changes.mapPos(pos, 1)).from;
    for (const e of tr.effects) if (e.is(setCurLine)) pos = e.value;
    return pos;
  },
  provide: (f) =>
    EditorView.decorations.from(f, (pos) => (pos < 0 ? Decoration.none : Decoration.set([Decoration.line({ class: 'cm-dbgline' }).range(pos)]))),
});

function bpLines(state: EditorState): number[] {
  const out: number[] = [];
  state.field(bpField).between(0, state.doc.length, (from) => {
    out.push(state.doc.lineAt(from).number);
  });
  return [...new Set(out)];
}

function toggleAt(view: EditorView, pos: number) {
  view.dispatch({ effects: toggleBp.of(view.state.doc.lineAt(pos).from) });
  return true;
}

const bpGutter = gutter({
  class: 'cm-bp-gutter',
  markers: (v) => {
    const off = new Set(v.state.field(offField));
    const cur = v.state.field(curField);
    const marks: { from: number; m: GutterMarker }[] = [];
    v.state.field(bpField).between(0, v.state.doc.length, (from) => {
      marks.push({ from, m: off.has(v.state.doc.lineAt(from).number) ? BP_OFF : BP_ON });
    });
    if (cur >= 0) marks.push({ from: cur, m: ARROW });
    marks.sort((a, b) => a.from - b.from || a.m.startSide - b.m.startSide);
    return RangeSet.of(marks.map((x) => x.m.range(x.from)));
  },
  initialSpacer: () => BP_ON,
  domEventHandlers: {
    mousedown: (view, line) => toggleAt(view, line.from),
  },
});

const debugKeys = keymap.of([
  { key: 'F9', run: (v) => toggleAt(v, v.state.selection.main.head) },
  { key: 'F8', run: () => (sim.debug.paused ? (sim.debug.resume(), true) : false) },
  { key: 'F10', run: () => (sim.debug.paused ? (sim.debug.stepOver(), true) : false) },
  { key: 'F11', run: () => (sim.debug.paused ? (sim.debug.step(), true) : false) },
  { key: 'Shift-F11', run: () => (sim.debug.paused ? (sim.debug.stepOut(), true) : false) },
]);

/**
 * Pemetaan baris antara kode yang sedang berjalan (diunggah) dan isi editor sekarang:
 * kode boleh diubah saat sketsa berjalan, titik henti & baris aktif tetap menunjuk kode yang benar.
 */
class LineMap {
  changes: ChangeSet;
  constructor(readonly doc: Text) {
    this.changes = ChangeSet.empty(doc.length);
  }
  add(c: ChangeSet) {
    this.changes = this.changes.compose(c);
  }
  /** baris program → baris editor */
  toDoc(line: number, state: EditorState): number | null {
    if (!sim.debug.attached || this.changes.empty) return line >= 1 && line <= state.doc.lines ? line : null;
    if (line < 1 || line > this.doc.lines) return null;
    return state.doc.lineAt(this.changes.mapPos(this.doc.line(line).from, 1)).number;
  }
  /** baris editor → baris program (null = baris baru yang belum diunggah) */
  toProg(line: number, state: EditorState): number | null {
    if (!sim.debug.attached || this.changes.empty) return line;
    if (line < 1 || line > state.doc.lines) return null;
    const back = this.changes.invert(this.doc).mapPos(state.doc.line(line).from, 1);
    const pl = this.doc.lineAt(back).number;
    return this.toDoc(pl, state) === line ? pl : null;
  }
}

export function CodeEditor() {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const lineMap = useRef<LineMap | null>(null);
  const [bpCount, setBpCount] = useState(0);
  const code = useLab((s) => s.code);
  const error = useLab((s) => s.error);
  // Mode Blok: kode dibuat dari blok, jadi teksnya hanya-baca
  const readonly = useLab((s) => s.embed.readonly || s.codeMode === 'blok');
  const tabVisible = useLab((s) => s.tab === 'code' && !s.panelMin);

  /** kirim titik henti editor ke debugger (dipetakan ke baris program yang sedang berjalan) */
  const syncBps = useCallback(() => {
    const v = view.current;
    const map = lineMap.current;
    if (!v || !map) return;
    const lines = bpLines(v.state);
    const prog: number[] = [];
    const off: number[] = [];
    for (const l of lines) {
      const p = map.toProg(l, v.state);
      if (p === null || (sim.debug.attached && sim.debug.resolve(p) === null)) off.push(l);
      if (p !== null) prog.push(p);
    }
    sim.debug.setBreakpoints(prog);
    setBpCount(lines.length);
    const cur = v.state.field(offField);
    if (cur.length !== off.length || cur.some((x, i) => x !== off[i])) v.dispatch({ effects: setOffBps.of(off) });
  }, []);

  /** sorot baris tempat debugger berhenti */
  const syncCur = useCallback((scroll: boolean) => {
    const v = view.current;
    const map = lineMap.current;
    if (!v || !map) return;
    const stop = sim.running ? sim.debug.stop : null;
    const line = stop ? map.toDoc(stop.line, v.state) : null;
    const pos = line ? v.state.doc.line(line).from : -1;
    if (pos === v.state.field(curField) && !scroll) return;
    const effects: StateEffect<unknown>[] = [setCurLine.of(pos)];
    if (pos >= 0 && scroll) effects.push(EditorView.scrollIntoView(pos, { y: 'nearest', yMargin: 48 }));
    v.dispatch({ effects });
  }, []);

  useEffect(() => {
    const v = new EditorView({
      parent: host.current!,
      state: EditorState.create({
        doc: useLab.getState().code,
        extensions: [
          bpGutter,
          // klik nomor baris juga memasang/menghapus titik henti
          lineNumbers({ domEventHandlers: { mousedown: (view, line) => toggleAt(view, line.from) } }),
          highlightActiveLine(),
          highlightActiveLineGutter(),
          history(),
          drawSelection(),
          indentOnInput(),
          bracketMatching(),
          closeBrackets(),
          indentUnit.of('  '),
          EditorState.tabSize.of(2),
          keymap.of([...closeBracketsKeymap, ...defaultKeymap, ...historyKeymap, indentWithTab]),
          cpp(),
          syntaxHighlighting(highlight),
          matcher(ARDU_FN, 'cm-ardu-fn'),
          matcher(ARDU_CONST, 'cm-ardu-const'),
          errorLine,
          bpField,
          offField,
          curField,
          debugKeys,
          readOnlyComp.of(EditorState.readOnly.of(useLab.getState().embed.readonly || useLab.getState().codeMode === 'blok')),
          theme,
          EditorView.updateListener.of((u) => {
            if (u.docChanged) {
              lineMap.current?.add(u.changes);
              useLab.getState().setCode(u.state.doc.toString());
            }
            if (u.docChanged || u.transactions.some((tr) => tr.effects.some((e) => e.is(toggleBp) || e.is(clearBps)))) {
              // dispatch tidak boleh di dalam update yang sedang berjalan
              queueMicrotask(syncBps);
            }
          }),
        ],
      }),
    });
    view.current = v;
    lineMap.current = new LineMap(v.state.doc);
    let runId = sim.debug.runId;
    let stop: unknown = sim.debug.stop;
    const unsub = sim.debug.subscribe(() => {
      if (sim.debug.runId !== runId) {
        // sketsa baru diunggah: baris program = isi editor saat ini
        runId = sim.debug.runId;
        lineMap.current = new LineMap(v.state.doc);
        syncBps();
      }
      const fresh = sim.debug.stop !== stop;
      stop = sim.debug.stop;
      syncCur(fresh && !!stop);
      if (!sim.debug.attached) syncBps();
    });
    syncBps();
    syncCur(false);
    return () => {
      unsub();
      v.destroy();
      view.current = null;
    };
  }, [syncBps, syncCur]);

  // perubahan dari luar (ganti misi / atur ulang)
  useEffect(() => {
    const v = view.current;
    if (v && v.state.doc.toString() !== code) {
      // kode diganti dari luar (misi lain / reset / impor): titik henti lama tidak berlaku lagi
      v.dispatch({
        changes: { from: 0, to: v.state.doc.length, insert: code },
        effects: clearBps.of(null),
        annotations: Transaction.addToHistory.of(false),
      });
    }
  }, [code]);

  useEffect(() => {
    const v = view.current;
    if (!v) return;
    const line = error?.line ?? 0;
    v.dispatch({ effects: setErrorLine.of(line) });
    if (line >= 1 && line <= v.state.doc.lines) {
      v.dispatch({ effects: EditorView.scrollIntoView(v.state.doc.line(line).from, { y: 'center' }) });
    }
  }, [error]);

  useEffect(() => {
    const v = view.current;
    if (!v) return;
    v.dispatch({ effects: readOnlyComp.reconfigure(EditorState.readOnly.of(readonly)) });
  }, [readonly]);

  // tab Kode baru terlihat (mis. dibuka otomatis saat titik henti kena): gulir ke baris aktif
  useEffect(() => {
    if (!tabVisible || !sim.debug.stop) return;
    const raf = requestAnimationFrame(() => syncCur(true));
    return () => cancelAnimationFrame(raf);
  }, [tabVisible, syncCur]);

  const reveal = useCallback((line: number) => {
    const v = view.current;
    if (!v || line < 1 || line > v.state.doc.lines) return;
    v.dispatch({ effects: EditorView.scrollIntoView(v.state.doc.line(line).from, { y: 'center' }) });
  }, []);
  const docLine = useCallback((line: number) => {
    const v = view.current;
    const map = lineMap.current;
    return v && map ? map.toDoc(line, v.state) : line;
  }, []);
  const clearAll = useCallback(() => {
    view.current?.dispatch({ effects: clearBps.of(null) });
  }, []);

  return (
    <>
      <div className="editor" ref={host} />
      <DebugPanel bpCount={bpCount} docLine={docLine} onReveal={reveal} onClear={clearAll} />
    </>
  );
}
