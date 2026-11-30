// Editor sketsa (CodeMirror 6) dengan tema gelap + sorotan fungsi Arduino.
import { useEffect, useRef } from 'react';
import { closeBrackets, closeBracketsKeymap } from '@codemirror/autocomplete';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { cpp } from '@codemirror/lang-cpp';
import { bracketMatching, HighlightStyle, indentOnInput, indentUnit, syntaxHighlighting } from '@codemirror/language';
import { Compartment, EditorState, StateEffect, StateField, Transaction } from '@codemirror/state';
import {
  Decoration, drawSelection, EditorView, highlightActiveLine, highlightActiveLineGutter, keymap, lineNumbers,
  MatchDecorator, ViewPlugin, type DecorationSet, type ViewUpdate,
} from '@codemirror/view';
import { tags as t } from '@lezer/highlight';
import { useLab } from '../lab/store';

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

export function CodeEditor() {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const code = useLab((s) => s.code);
  const error = useLab((s) => s.error);
  const readonly = useLab((s) => s.embed.readonly);

  useEffect(() => {
    const v = new EditorView({
      parent: host.current!,
      state: EditorState.create({
        doc: useLab.getState().code,
        extensions: [
          lineNumbers(),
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
          readOnlyComp.of(EditorState.readOnly.of(useLab.getState().embed.readonly)),
          theme,
          EditorView.updateListener.of((u) => {
            if (u.docChanged) useLab.getState().setCode(u.state.doc.toString());
          }),
        ],
      }),
    });
    view.current = v;
    return () => {
      v.destroy();
      view.current = null;
    };
  }, []);

  // perubahan dari luar (ganti misi / atur ulang)
  useEffect(() => {
    const v = view.current;
    if (v && v.state.doc.toString() !== code) {
      v.dispatch({
        changes: { from: 0, to: v.state.doc.length, insert: code },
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

  return <div className="editor" ref={host} />;
}
