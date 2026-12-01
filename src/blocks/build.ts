// Penyusun JSON ruang kerja Blockly tanpa memuat Blockly (dipakai data misi & uji).
// Hasilnya format serialisasi resmi Blockly: { blocks: { languageVersion, blocks: [...] }, variables: [...] }.

export interface BlockJson {
  type: string;
  id?: string;
  x?: number;
  y?: number;
  fields?: Record<string, unknown>;
  inputs?: Record<string, { block?: BlockJson; shadow?: BlockJson }>;
  next?: { block: BlockJson };
  extraState?: unknown;
}

/** isi masukan: angka/teks → blok bayangan yang bisa diedit; larik → tumpukan perintah */
export type InputVal = BlockJson | BlockJson[] | number | string;

/** blok bayangan angka/teks */
export const numShadow = (n: number): BlockJson => ({ type: 'math_number', fields: { NUM: n } });
export const textShadow = (s: string): BlockJson => ({ type: 'text', fields: { TEXT: s } });

/** sambungkan daftar blok perintah menjadi satu tumpukan (next → next) */
export function chain(list: BlockJson[]): BlockJson | undefined {
  if (!list.length) return undefined;
  const copy = list.map((b) => ({ ...b }));
  for (let i = copy.length - 2; i >= 0; i--) copy[i] = { ...copy[i], next: { block: copy[i + 1] } };
  return copy[0];
}

/** buat satu blok */
export function blk(type: string, fields?: Record<string, unknown>, inputs?: Record<string, InputVal>, extraState?: unknown): BlockJson {
  const out: BlockJson = { type };
  if (fields && Object.keys(fields).length) out.fields = fields;
  if (inputs) {
    const ins: NonNullable<BlockJson['inputs']> = {};
    for (const [k, v] of Object.entries(inputs)) {
      if (typeof v === 'number') ins[k] = { shadow: numShadow(v) };
      else if (typeof v === 'string') ins[k] = { shadow: textShadow(v) };
      else if (Array.isArray(v)) {
        const c = chain(v);
        if (c) ins[k] = { block: c };
      } else ins[k] = { block: v };
    }
    if (Object.keys(ins).length) out.inputs = ins;
  }
  if (extraState !== undefined) out.extraState = extraState;
  return out;
}

/** id variabel stabil dari namanya */
export const varId = (name: string) => `var-${name.replace(/[^\w]/g, '_')}`;

/** serialisasi ruang kerja: blok-blok puncak (diletakkan berurutan ke bawah) + variabel */
export function workspace(tops: BlockJson[], vars: string[] = []): string {
  let y = 20;
  const blocks = tops.map((b) => {
    const placed = { ...b, x: b.x ?? 20, y: b.y ?? y };
    y += 260;
    return placed;
  });
  const json: Record<string, unknown> = { blocks: { languageVersion: 0, blocks } };
  if (vars.length) json.variables = vars.map((name) => ({ name, id: varId(name) }));
  return JSON.stringify(json);
}

// ── singkatan blok yang sering dipakai ──
export const B = {
  mulai: (setup: BlockJson[], loop: BlockJson[]) => blk('dv_mulai', {}, { SETUP: setup, LOOP: loop }),
  catatan: (text: string) => blk('dv_catatan', { TEXT: text }),
  led: (pin: number | string, on: boolean) => blk('dv_led', { STATE: on ? 'HIGH' : 'LOW', PIN: String(pin) }),
  rgb: (warna: string, r = 9, g = 10, b = 11) => blk('dv_rgb', { WARNA: warna, R: String(r), G: String(g), B: String(b) }),
  tombol: (pin: number | string) => blk('dv_tombol', { PIN: String(pin) }),
  pir: (pin: number | string) => blk('dv_pir', { PIN: String(pin) }),
  analog: (pin: string) => blk('dv_baca_analog', { PIN: pin }),
  detik: (s: InputVal) => blk('dv_tunggu_detik', {}, { DETIK: s }),
  ms: (ms: InputVal) => blk('dv_tunggu_ms', {}, { MS: ms }),
  serial: (teks: InputVal, newline = true) => blk('dv_serial_tulis', { MODE: newline ? 'println' : 'print' }, { TEKS: teks }),
  not: (n: string) => blk('dv_not', { NOT: n }),
  mainkan: (nada: InputVal, lama: InputVal, pin: number | string) => blk('dv_mainkan', { PIN: String(pin) }, { NADA: nada, LAMA: lama }),
  bunyi: (pin: number | string, hz: InputVal) => blk('dv_bunyi', { PIN: String(pin) }, { HZ: hz }),
  diam: (pin: number | string) => blk('dv_diam', { PIN: String(pin) }),
  dht: (pin: number | string, jenis: 'T' | 'H' = 'T') => blk('dv_dht', { JENIS: jenis, PIN: String(pin) }),
  get: (name: string) => blk('variables_get', { VAR: { id: varId(name) } }),
  set: (name: string, v: InputVal) => blk('variables_set', { VAR: { id: varId(name) } }, { VALUE: v }),
  tambah: (name: string, d: InputVal) => blk('math_change', { VAR: { id: varId(name) } }, { DELTA: d }),
  cmp: (op: 'EQ' | 'NEQ' | 'LT' | 'LTE' | 'GT' | 'GTE', a: InputVal, b: InputVal) => blk('logic_compare', { OP: op }, { A: a, B: b }),
  /** jika / atau jika … / lainnya: cabang = [syarat, isi][], lainnya opsional */
  jika: (branches: [BlockJson, BlockJson[]][], lainnya?: BlockJson[]) => {
    const inputs: Record<string, InputVal> = {};
    branches.forEach(([c, body], i) => {
      inputs['IF' + i] = c;
      inputs['DO' + i] = body;
    });
    if (lainnya) inputs.ELSE = lainnya;
    const extra = branches.length > 1 || lainnya ? { ...(branches.length > 1 ? { elseIfCount: branches.length - 1 } : {}), ...(lainnya ? { hasElse: true } : {}) } : undefined;
    return blk('controls_if', {}, inputs, extra);
  },
  ulangi: (n: InputVal, body: BlockJson[]) => blk('controls_repeat_ext', {}, { TIMES: n, DO: body }),
  hitung: (v: string, from: InputVal, to: InputVal, by: InputVal, body: BlockJson[]) =>
    blk('controls_for', { VAR: { id: varId(v) } }, { FROM: from, TO: to, BY: by, DO: body }),
  gabung: (...items: InputVal[]) => {
    const inputs: Record<string, InputVal> = {};
    items.forEach((it, i) => {
      inputs['ADD' + i] = typeof it === 'string' ? blk('text', { TEXT: it }) : typeof it === 'number' ? blk('math_number', { NUM: it }) : it;
    });
    return blk('text_join', {}, inputs, { itemCount: items.length });
  },
  tulisPin: (pin: InputVal, high: boolean) => blk('dv_tulis_pin', { STATE: high ? 'HIGH' : 'LOW' }, { PIN: pin }),
  modePin: (pin: InputVal, out = true) => blk('dv_mode_pin', { MODE: out ? 'OUTPUT' : 'INPUT' }, { PIN: pin }),
  fungsi: (name: string, body: BlockJson[]) => blk('procedures_defnoreturn', { NAME: name }, { STACK: body }),
  panggil: (name: string) => blk('procedures_callnoreturn', {}, {}, { name, params: [] }),
};
