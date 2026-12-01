// Uji Mode Blok (Blockly headless) + misi 73–84: npx tsx scripts/blocks-test.ts
// 1) setiap jenis blok menghasilkan kode yang terkompilasi DAN berperilaku benar di simulator,
// 2) blok awal setiap misi menghasilkan kode misi persis,
// 3) setiap misi 73–84 berjalan tanpa peringatan dengan createSimulation({ missionId, autoWire: true }).
import { createSimulation, MISSIONS, type MissionPart, type SimulationSession } from '../src/core';
import { B, blk, workspace, type BlockJson } from '../src/blocks/build';
import { BUILTIN_TYPES, DV_TYPES } from '../src/blocks/defs';
import { generateFromJson } from '../src/blocks/generator';
import { buildToolbox } from '../src/blocks/toolbox';
import { MISSIONS_SD } from '../src/lab/missions-sd';
import { CURRICULUM } from '../src/lab/curriculum';
import type { BlockBoard } from '../src/blocks/pins';

let pass = 0;
let fail = 0;
function check(name: string, got: unknown, want: unknown, extra?: () => string) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) pass++;
  else fail++;
  console.log(`${ok ? '  ok ' : 'GAGAL'} ${name}${ok ? '' : `\n      dapat: ${JSON.stringify(got)}\n      harap: ${JSON.stringify(want)}${extra ? `\n      ${extra()}` : ''}`}`);
}

/** jenis blok yang sudah dipakai uji perilaku */
const covered = new Set<string>();
function collect(b: BlockJson | undefined) {
  if (!b) return;
  covered.add(b.type);
  for (const i of Object.values(b.inputs ?? {})) {
    collect(i.block);
    collect(i.shadow);
  }
  collect(b.next?.block);
}

const UNO: MissionPart = { id: 'uno', type: 'uno', x: -60, z: 0 };
const ESP: MissionPart = { id: 'esp', type: 'esp32', x: -60, z: 0 };
type W = { a: string; b: string };

/** bangun ruang kerja → kode → jalankan di simulator */
function run(name: string, tops: BlockJson[], opts: { vars?: string[]; parts?: MissionPart[]; wires?: W[]; ms?: number; board?: BlockBoard } = {}) {
  tops.forEach(collect);
  const board = opts.board ?? 'uno';
  const { code } = generateFromJson(workspace(tops, opts.vars ?? []), board);
  const s = createSimulation({ parts: [board === 'esp32' ? ESP : UNO, ...(opts.parts ?? [])], wires: opts.wires ?? [], code, seed: 7 });
  const r = s.start();
  check(`${name}: terkompilasi`, r.ok, true, () => `${JSON.stringify(r)}\n${code}`);
  if (r.ok && opts.ms) s.runFor(opts.ms);
  return { s, code, ok: r.ok };
}
const lines = (s: SimulationSession) => s.snapshot().serial.split('\n').map((l) => l.trimEnd()).filter(Boolean);
const part = (s: SimulationSession, id: string) => s.snapshot().parts[id] ?? {};
const noWarn = (name: string, s: SimulationSession) => check(`${name}: tanpa peringatan`, s.snapshot().warnings, []);

// ═════════════ 1. perilaku setiap blok ═════════════

// Mulai, catatan, Serial, teks, gabungkan
{
  const { s, code } = run(
    'serial',
    [
      B.mulai(
        [B.catatan('halo'), B.serial('Halo', false), B.serial(' dunia'), B.serial(B.gabung('a=', 5, '; ', blk('text', { TEXT: 'b' })))],
        [],
      ),
    ],
    { ms: 50 },
  );
  check('serial: print + println + gabungkan', lines(s), ['Halo dunia', 'a=5; b']);
  check('serial: catatan menjadi komentar', code.includes('// halo'), true);
  noWarn('serial', s);
}

// LED nyala/padam + tunggu detik/ms + millis
{
  const { s } = run(
    'led',
    [B.mulai([], [B.led(13, true), B.detik(0.5), B.led(13, false), B.ms(500), B.serial(blk('dv_millis'))])],
    { parts: [{ id: 'l', type: 'led', x: 40, z: 0 }], wires: [{ a: 'uno.D13', b: 'l.SIG' }, { a: 'uno.GND', b: 'l.GND' }], ms: 0 },
  );
  s.runFor(250);
  check('led: menyala di paruh pertama', (part(s, 'l').b ?? 0) > 0.9, true);
  s.runFor(500);
  check('led: padam di paruh kedua', (part(s, 'l').b ?? 1) < 0.1, true);
  s.runFor(400);
  const t = Number(lines(s)[0]);
  check('led: millis() ≈ 1000 setelah 0,5 dtk + 500 ms', t >= 999 && t <= 1010, true, () => String(t));
  noWarn('led', s);
}

// PWM terang LED
{
  const { s } = run('pwm', [B.mulai([blk('dv_led_terang', { PIN: '9' }, { VALUE: 64 })], [])], {
    parts: [{ id: 'l', type: 'led', x: 40, z: 0 }], wires: [{ a: 'uno.D9', b: 'l.SIG' }, { a: 'uno.GND', b: 'l.GND' }], ms: 300,
  });
  const b = part(s, 'l').b ?? 0;
  check('pwm: analogWrite 64 → terang ±25%', b > 0.15 && b < 0.35, true, () => String(b));
  noWarn('pwm', s);
}

// LED RGB warna bernama
{
  const { s } = run('rgb', [B.mulai([B.rgb('ungu')], [])], {
    parts: [{ id: 'c', type: 'rgb', x: 40, z: 0 }],
    wires: [{ a: 'uno.D9', b: 'c.R' }, { a: 'uno.D10', b: 'c.G' }, { a: 'uno.D11', b: 'c.B' }, { a: 'uno.GND', b: 'c.GND' }],
    ms: 300,
  });
  const p = part(s, 'c');
  check('rgb: ungu = merah sebagian + biru penuh, hijau padam', [p.r > 0.5 && p.r < 0.75, p.g < 0.05, p.bl > 0.95], [true, true, true], () => JSON.stringify(p));
  noWarn('rgb', s);
}

// pin dari variabel: jadikan pin … / tulis pin …
{
  const { s } = run('pin-variabel', [B.mulai([B.set('p', 7), B.modePin(B.get('p')), B.tulisPin(B.get('p'), true)], [])], {
    vars: ['p'], parts: [{ id: 'l', type: 'led', x: 40, z: 0 }], wires: [{ a: 'uno.D7', b: 'l.SIG' }, { a: 'uno.GND', b: 'l.GND' }], ms: 200,
  });
  check('pin-variabel: LED di pin 7 menyala', (part(s, 'l').b ?? 0) > 0.9, true);
  noWarn('pin-variabel', s);
}

// masukan: tombol, PIR, baca digital, baca analog
{
  const { s } = run(
    'masukan',
    [
      B.mulai(
        [],
        [
          B.jika([[B.tombol(2), [B.serial('T')]]]),
          B.jika([[B.pir(3), [B.serial('P')]]]),
          B.serial(B.gabung('d', blk('dv_baca_digital', { PIN: '2' }), ' a', B.analog('A0'))),
          B.ms(100),
        ],
      ),
    ],
    {
      parts: [
        { id: 't', type: 'button', x: 40, z: -40 },
        { id: 'pir', type: 'pir', x: 40, z: 0 },
        { id: 'k', type: 'pot', x: 40, z: 40, props: { value: 0.5 } },
      ],
      wires: [
        { a: 'uno.5V', b: 't.VCC' }, { a: 'uno.GND', b: 't.GND' }, { a: 'uno.D2', b: 't.OUT' },
        { a: 'uno.IOREF', b: 'pir.VCC' }, { a: 'uno.GND2', b: 'pir.GND' }, { a: 'uno.D3', b: 'pir.OUT' },
        { a: 'uno.3V3', b: 'k.VCC' }, { a: 'uno.GND3', b: 'k.GND' }, { a: 'uno.A0', b: 'k.OUT' },
      ],
      ms: 150,
    },
  );
  check('masukan: tanpa tekanan', lines(s).at(-1)?.startsWith('d0 a'), true, () => lines(s).join('|'));
  const a = Number(lines(s).at(-1)?.split(' a')[1]);
  check('masukan: analog kenop tengah (3,3 V) ≈ 337', a > 320 && a < 355, true, () => String(a));
  s.setPartProp('t', 'pressed', true);
  s.setPartProp('pir', 'motion', true);
  s.runFor(200);
  const tail = lines(s).slice(-3);
  check('masukan: tombol & PIR terbaca', [tail.includes('T'), tail.includes('P'), tail.some((l) => l.startsWith('d1'))], [true, true, true], () => tail.join('|'));
  noWarn('masukan', s);
}

// logika: jika/atau jika/lainnya, bandingkan, dan/atau/bukan, benar/salah
{
  const cmpAll = (['EQ', 'NEQ', 'LT', 'LTE', 'GT', 'GTE'] as const).map((op) =>
    B.jika([[B.cmp(op, 3, 5), [B.serial(op + ':1')]]], [B.serial(op + ':0')]),
  );
  const { s } = run(
    'logika',
    [
      B.mulai(
        [
          ...cmpAll,
          B.jika([[blk('logic_operation', { OP: 'AND' }, { A: blk('logic_boolean', { BOOL: 'TRUE' }), B: blk('logic_boolean', { BOOL: 'FALSE' }) }), [B.serial('and:1')]]], [B.serial('and:0')]),
          B.jika([[blk('logic_operation', { OP: 'OR' }, { A: blk('logic_boolean', { BOOL: 'TRUE' }), B: blk('logic_boolean', { BOOL: 'FALSE' }) }), [B.serial('or:1')]]], [B.serial('or:0')]),
          B.jika([[blk('logic_negate', {}, { BOOL: blk('logic_boolean', { BOOL: 'FALSE' }) }), [B.serial('not:1')]]]),
          B.set('x', 7),
          B.jika([[B.cmp('LT', B.get('x'), 5), [B.serial('cabang 1')]], [B.cmp('LT', B.get('x'), 10), [B.serial('cabang 2')]]], [B.serial('cabang 3')]),
        ],
        [],
      ),
    ],
    { vars: ['x'], ms: 50 },
  );
  check('logika: hasil', lines(s), ['EQ:0', 'NEQ:1', 'LT:1', 'LTE:1', 'GT:0', 'GTE:0', 'and:0', 'or:1', 'not:1', 'cabang 2']);
  noWarn('logika', s);
}

// perulangan: ulangi N, selama/sampai, hitung naik/turun/langkah, berhenti/lompat
{
  const { s } = run(
    'perulangan',
    [
      B.mulai(
        [
          B.set('n', 0),
          B.ulangi(4, [B.tambah('n', 1)]),
          B.serial(B.gabung('ulangi:', B.get('n'))),
          blk('controls_whileUntil', { MODE: 'WHILE' }, { BOOL: B.cmp('LT', B.get('n'), 10), DO: [B.tambah('n', 3)] }),
          B.serial(B.gabung('selama:', B.get('n'))),
          blk('controls_whileUntil', { MODE: 'UNTIL' }, { BOOL: B.cmp('LTE', B.get('n'), 0), DO: [B.tambah('n', -4)] }),
          B.serial(B.gabung('sampai:', B.get('n'))),
          B.hitung('i', 1, 9, 2, [B.serial(B.get('i'), false)]),
          B.serial(''),
          B.hitung('i', 3, 1, 1, [B.serial(B.get('i'), false)]),
          B.serial(''),
          B.hitung('i', 1, 10, 1, [
            B.jika([[B.cmp('EQ', blk('math_modulo', {}, { DIVIDEND: B.get('i'), DIVISOR: 2 }), 0), [blk('controls_flow_statements', { FLOW: 'CONTINUE' })]]]),
            B.jika([[B.cmp('GT', B.get('i'), 6), [blk('controls_flow_statements', { FLOW: 'BREAK' })]]]),
            B.serial(B.get('i'), false),
          ]),
          B.serial(''),
          B.ulangi(2, [B.ulangi(2, [B.serial('*', false)])]),
          B.serial(''),
        ],
        [],
      ),
    ],
    { vars: ['n', 'i'], ms: 50 },
  );
  check('perulangan: hasil', lines(s), ['ulangi:4', 'selama:10', 'sampai:-2', '13579', '321', '135', '****']);
  noWarn('perulangan', s);
}

// matematika: angka pecahan, + − × ÷ ^, sisa bagi, acak, batasi, ubah skala; variabel float
{
  const ar = (op: string, a: number, b: number) => blk('math_arithmetic', { OP: op }, { A: a, B: b });
  const { s, code } = run(
    'matematika',
    [
      B.mulai(
        [
          B.serial(B.gabung(ar('ADD', 2, 3), ',', ar('MINUS', 2, 3), ',', ar('MULTIPLY', 4, 3), ',', ar('DIVIDE', 7, 2), ',', ar('POWER', 2, 3))),
          // a − (b − c): kurung harus dipertahankan
          B.serial(blk('math_arithmetic', { OP: 'MINUS' }, { A: 10, B: ar('MINUS', 4, 1) })),
          B.serial(blk('math_arithmetic', { OP: 'MULTIPLY' }, { A: ar('ADD', 1, 2), B: 4 })),
          B.serial(blk('math_modulo', {}, { DIVIDEND: 17, DIVISOR: 5 })),
          B.serial(blk('math_constrain', {}, { VALUE: 150, LOW: 0, HIGH: 100 })),
          B.serial(blk('dv_map', {}, { VALUE: 512, A: 0, B: 1023, C: 0, D: 100 })),
          B.set('f', 2.5),
          B.tambah('f', 1),
          B.serial(B.get('f')),
          B.set('ok', 1),
          B.ulangi(50, [
            B.set('r', blk('math_random_int', {}, { FROM: 1, TO: 6 })),
            B.jika([[blk('logic_operation', { OP: 'OR' }, { A: B.cmp('LT', B.get('r'), 1), B: B.cmp('GT', B.get('r'), 6) }), [B.set('ok', 0)]]]),
          ]),
          B.serial(B.gabung('acak:', B.get('ok'))),
          B.serial(B.gabung('negatif:', -3)),
        ],
        [],
      ),
    ],
    { vars: ['f', 'r', 'ok'], ms: 50 },
  );
  check('matematika: hasil', lines(s), ['5,-1,12,3,8.00', '7', '12', '2', '100', '50', '3.50', 'acak:1', 'negatif:-3']);
  check('matematika: variabel pecahan bertipe float', /float f = 0;/.test(code) && /long r = 0;/.test(code), true, () => code);
  noWarn('matematika', s);
}

// Serial masuk: ada pesan? baca angka
{
  const { s } = run('serial-masuk', [B.mulai([], [B.jika([[blk('dv_serial_ada'), [B.set('x', blk('dv_serial_angka')), B.serial(B.gabung('dapat ', blk('math_arithmetic', { OP: 'MULTIPLY' }, { A: B.get('x'), B: 2 })))]]])])], {
    vars: ['x'], ms: 100,
  });
  s.sendSerial('21\n');
  s.runFor(1500);
  check('serial-masuk: angka dibaca', lines(s).at(-1), 'dapat 42', () => lines(s).join('|'));
  noWarn('serial-masuk', s);
}

// Suara: not, mainkan, bunyikan, hentikan
{
  const { s, code } = run(
    'suara',
    [B.mulai([B.mainkan(B.not('SOL'), 300, 8), B.bunyi(8, 1000), B.ms(300), B.diam(8)], [])],
    { parts: [{ id: 'bz', type: 'buzzer', x: 40, z: 0 }], wires: [{ a: 'uno.D8', b: 'bz.SIG' }, { a: 'uno.GND', b: 'bz.GND' }], ms: 0 },
  );
  check('suara: konstanta nada', code.includes('const int NADA_SOL = 392;'), true);
  s.runFor(150);
  check('suara: not sol 392 Hz', Math.round(part(s, 'bz').hz ?? 0), 392);
  s.runFor(300);
  check('suara: bunyikan 1000 Hz', Math.round(part(s, 'bz').hz ?? 0), 1000);
  s.runFor(300);
  check('suara: hentikan → diam', part(s, 'bz').hz ?? 0, 0);
  noWarn('suara', s);
}

// Servo
{
  const { s } = run('servo', [B.mulai([blk('dv_servo', { PIN: '9' }, { SUDUT: 30 })], [])], {
    parts: [{ id: 'sv', type: 'servo', x: 60, z: 0 }], wires: [{ a: 'uno.D9', b: 'sv.SIG' }, { a: 'uno.5V', b: 'sv.VCC' }, { a: 'uno.GND', b: 'sv.GND' }], ms: 600,
  });
  check('servo: sudut 30°', Math.round(part(s, 'sv').angle ?? 0), 30);
  noWarn('servo', s);
}

// LCD tulis & bersihkan
{
  const { s } = run('lcd', [B.mulai([blk('dv_lcd_tulis', { BARIS: '0' }, { TEKS: 'Halo' }), blk('dv_lcd_tulis', { BARIS: '1' }, { TEKS: 42 })], [B.ms(300), blk('dv_lcd_hapus'), B.ms(10000)])], {
    parts: [{ id: 'lcd', type: 'lcd', x: 60, z: 0 }],
    wires: [{ a: 'uno.5V', b: 'lcd.VCC' }, { a: 'uno.GND', b: 'lcd.GND' }, { a: 'uno.SDA', b: 'lcd.SDA' }, { a: 'uno.SCL', b: 'lcd.SCL' }],
    ms: 100,
  });
  check('lcd: tulis 2 baris', s.snapshot().board.lcd.rows.map((r) => r.trim()), ['Halo', '42']);
  s.runFor(400);
  check('lcd: bersihkan', s.snapshot().board.lcd.rows.map((r) => r.trim()), ['', '']);
  noWarn('lcd', s);
}

// 7-segmen
{
  const { s } = run('7seg', [B.mulai([blk('dv_seg7', { CLK: '2', DIO: '3' }, { ANGKA: 1234 })], [B.ms(300), blk('dv_seg7_hapus', { CLK: '2', DIO: '3' }), B.ms(10000)])], {
    parts: [{ id: 'sg', type: 'seg7', x: 60, z: 0 }],
    wires: [{ a: 'uno.D2', b: 'sg.CLK' }, { a: 'uno.D3', b: 'sg.DIO' }, { a: 'uno.5V', b: 'sg.VCC' }, { a: 'uno.GND', b: 'sg.GND' }],
    ms: 100,
  });
  check('7seg: angka 1234', part(s, 'sg').digits, [0x06, 0x5b, 0x4f, 0x66]);
  s.runFor(400);
  check('7seg: kosongkan', part(s, 'sg').digits, [0, 0, 0, 0]);
  noWarn('7seg', s);
}

// NeoPixel
{
  const { s } = run(
    'neopixel',
    [
      B.mulai(
        [blk('dv_neo_warna', { PIN: '6' }, { NO: 0, R: 255, G: 0, B: 0 }), blk('dv_neo_warna', { PIN: '6' }, { NO: 11, R: 0, G: 0, B: 255 }), blk('dv_neo_tampil', { PIN: '6' })],
        [B.ms(300), blk('dv_neo_hapus', { PIN: '6' }), B.ms(10000)],
      ),
    ],
    {
      parts: [{ id: 'np', type: 'neopixel', x: 60, z: 0 }],
      wires: [{ a: 'uno.5V', b: 'np.VCC' }, { a: 'uno.GND', b: 'np.GND' }, { a: 'uno.D6', b: 'np.DIN' }],
      ms: 100,
    },
  );
  const px = part(s, 'np').pixels ?? [];
  check('neopixel: lampu 0 merah, 11 biru', [px[0], px[1], px[11]], [0xff0000, 0, 0x0000ff]);
  s.runFor(400);
  check('neopixel: padamkan semua', (part(s, 'np').pixels ?? [1]).every((c: number) => c === 0), true);
  noWarn('neopixel', s);
}

// Sensor: ultrasonik & DHT11
{
  const { s, code } = run(
    'sensor',
    [B.mulai([], [B.serial(B.gabung('j', blk('dv_jarak', { TRIG: '9', ECHO: '10' }))), B.set('t', B.dht(4)), B.serial(B.gabung('t', B.get('t'), ' h', B.dht(4, 'H'))), B.detik(2)])],
    {
      vars: ['t'],
      parts: [
        { id: 'us', type: 'ultrasonic', x: 60, z: -40, props: { distance: 42 } },
        { id: 'dht', type: 'dht', x: 60, z: 40, props: { temp: 26.5, hum: 70 } },
      ],
      wires: [
        { a: 'uno.5V', b: 'us.VCC' }, { a: 'uno.GND', b: 'us.GND' }, { a: 'uno.D9', b: 'us.TRIG' }, { a: 'uno.D10', b: 'us.ECHO' },
        { a: 'uno.IOREF', b: 'dht.VCC' }, { a: 'uno.GND2', b: 'dht.GND' }, { a: 'uno.D4', b: 'dht.DATA' },
      ],
      ms: 500,
    },
  );
  const out = lines(s);
  const cm = Number(out[0]?.slice(1));
  check('sensor: jarak 42 cm (±2, sensor berderau)', cm >= 40 && cm <= 44, true, () => String(out[0]));
  check('sensor: DHT suhu & kelembapan (float)', /^t2[67]\.\d\d h7\d\.\d\d$/.test(out[1] ?? ''), true, () => out.join('|'));
  check('sensor: fungsi ukurJarak ditambahkan', code.includes('long ukurJarak(int trig, int echo)'), true);
  noWarn('sensor', s);
}

// Fungsi buatan sendiri (dengan & tanpa parameter)
{
  const def = blk('procedures_defnoreturn', { NAME: 'sapa' }, { STACK: [B.serial(B.gabung('halo ', B.get('kali')))] }, { params: [{ name: 'kali', id: 'var-kali' }] });
  const call = (n: number) => blk('procedures_callnoreturn', {}, { ARG0: n }, { name: 'sapa', params: ['kali'] });
  const { s, code } = run('fungsi', [B.fungsi('bunyi_dua', [B.serial('dua')]), def, B.mulai([call(1), B.panggil('bunyi_dua'), call(2)], [])], { vars: ['kali'], ms: 50 });
  check('fungsi: dipanggil dengan parameter', lines(s), ['halo 1', 'dua', 'halo 2']);
  check('fungsi: parameter tidak jadi variabel global', /void sapa\(long kali\)/.test(code) && !/long kali = 0;/.test(code), true, () => code);
  noWarn('fungsi', s);
}

// ESP32: pin, baud 115200, analog 12-bit
{
  const { s, code } = run('esp32', [B.mulai([B.serial('siap')], [B.led(18, true), B.serial(B.analog('34')), B.detik(1)])], {
    board: 'esp32',
    parts: [{ id: 'l', type: 'led', x: 60, z: 0 }, { id: 'k', type: 'pot', x: 60, z: 50, props: { value: 1 } }],
    wires: [{ a: 'esp.D18', b: 'l.SIG' }, { a: 'esp.GND', b: 'l.GND' }, { a: 'esp.3V3', b: 'k.VCC' }, { a: 'esp.GND2', b: 'k.GND' }, { a: 'esp.D34', b: 'k.OUT' }],
    ms: 300,
  });
  check('esp32: Serial.begin(115200)', code.includes('Serial.begin(115200);'), true);
  check('esp32: LED D18 menyala & analog 12-bit penuh (≈4095)', [(part(s, 'l').b ?? 0) > 0.9, Number(lines(s)[1]) >= 4080], [true, true], () => lines(s).join('|'));
  noWarn('esp32', s);
}

// blok lepas & tanpa blok mulai
{
  const r = generateFromJson(workspace([B.led(13, true), B.mulai([], [])]));
  check('lepas: blok lepas dihitung & diabaikan', [r.loose, r.code.includes('digitalWrite'), r.code.includes('tumpukan blok lepas')], [1, false, true]);
  const none = generateFromJson(workspace([]));
  const s = createSimulation({ parts: [UNO], code: none.code });
  check('kosong: tanpa blok mulai tetap terkompilasi', [none.noMain, s.start().ok], [true, true]);
}

// setiap jenis blok di toolbox teruji
{
  const expected = [...DV_TYPES, ...BUILTIN_TYPES];
  const missing = expected.filter((t) => !covered.has(t));
  check('cakupan: setiap jenis blok diuji perilakunya', missing, []);
  const inToolbox = new Set<string>();
  for (const c of buildToolbox().contents as any[]) for (const it of c.contents) if (it.kind === 'block') inToolbox.add(it.type);
  const notInToolbox = DV_TYPES.filter((t) => !inToolbox.has(t));
  check('toolbox: semua blok DEV-IO tersedia di kotak alat', notInToolbox, []);
}

// ═════════════ 2 & 3. misi 73–84 ═════════════
{
  const nos = MISSIONS_SD.map((m) => m.no);
  check('misi: nomor 73–84 berurutan', nos, ['73', '74', '75', '76', '77', '78', '79', '80', '81', '82', '83', '84']);
  check('misi: semua terdaftar di MISSIONS', MISSIONS_SD.every((m) => MISSIONS.some((x) => x.id === m.id)), true);
  check('misi: id unik di semua misi', new Set(MISSIONS.map((m) => m.id)).size, MISSIONS.length);
  check('misi: SD (73–78) berlevel Pemula', MISSIONS_SD.slice(0, 6).every((m) => m.level === 'Pemula'), true);
  for (const m of MISSIONS_SD) {
    check(`${m.no} ${m.id}: isi lengkap (runHint, tryIt, learn, intro)`, !!(m.runHint && m.tryIt.length >= 2 && m.learn.length >= 2 && m.intro && m.tagline), true);
    if (m.blocks) {
      const g = generateFromJson(m.blocks);
      check(`${m.no} ${m.id}: kode misi = hasil blok awal`, g.code === m.code, true, () => g.code);
      check(`${m.no} ${m.id}: blok awal tanpa blok lepas`, [g.loose, g.noMain], [0, false]);
    }
    const cur = CURRICULUM[m.id];
    check(
      `${m.no} ${m.id}: data kurikulum lengkap`,
      !!cur && cur.jenjang.length > 0 && cur.mapel.length > 0 && !!cur.fase?.length && cur.tujuan.length > 0 && !!cur.tabel && !!cur.pertanyaan?.length &&
        !!cur.kuis && cur.kuis.length >= 3 && cur.kuis.length <= 5 && cur.kuis.every((k) => k.benar >= 0 && k.benar < k.pilihan.length && !!k.alasan),
      true,
    );
  }
  check('misi: 6 misi SD punya blok awal', MISSIONS_SD.slice(0, 6).every((m) => !!m.blocks), true);
}

function boot(id: string): SimulationSession {
  const s = createSimulation({ missionId: id, autoWire: true, seed: 4 });
  const r = s.start();
  check(`${id}: mulai (rangkai otomatis)`, [r.ok, s.snapshot().stepsDone.every(Boolean)], [true, true], () => JSON.stringify(r));
  return s;
}
const press = (s: SimulationSession, id: string, ms = 120) => {
  s.setPartProp(id, 'pressed', true);
  s.runFor(ms);
  s.setPartProp(id, 'pressed', false);
};

// 73 lampu kedip
{
  const s = boot('sd-lampu-kedip');
  s.runFor(500);
  const on = (part(s, 'led1').b ?? 0) > 0.9;
  s.runFor(1000);
  const off = (part(s, 'led1').b ?? 1) < 0.1;
  check('73: menyala lalu padam tiap 1 detik', [on, off], [true, true]);
  check('73: Serial nyala/padam', lines(s).slice(0, 3), ['Lampu kedip siap!', 'nyala', 'padam']);
  noWarn('73', s);
}

// 74 lalu lintas mini
{
  const s = boot('sd-lalu-lintas-mini');
  s.runFor(1500);
  const b = () => ['merah', 'kuning', 'hijau'].map((id) => ((part(s, id).b ?? 0) > 0.5 ? 1 : 0));
  check('74: merah dulu', b(), [1, 0, 0]);
  s.runFor(3000);
  check('74: lalu hijau', b(), [0, 0, 1]);
  s.runFor(1400);
  let kedip = 0;
  let prev = 0;
  for (let i = 0; i < 40; i++) {
    s.runFor(50);
    const k = b()[1];
    if (k && !prev) kedip++;
    prev = k;
  }
  check('74: kuning berkedip 3 kali', kedip, 3);
  check('74: Serial', lines(s).slice(1, 4), ['MERAH - berhenti', 'HIJAU - jalan', 'KUNING - hati-hati']);
  noWarn('74', s);
}

// 75 alarm pintu
{
  const s = boot('sd-alarm-pintu');
  s.runFor(300);
  check('75: tanpa gerakan → diam', [(part(s, 'lampu').b ?? 1) < 0.1, part(s, 'alarm').hz ?? 0], [true, 0]);
  s.setPartProp('pir', 'motion', true);
  s.runFor(100);
  check('75: ada gerakan → lampu & alarm 880 Hz', [(part(s, 'lampu').b ?? 0) > 0.9, Math.round(part(s, 'alarm').hz ?? 0)], [true, 880]);
  check('75: Serial', lines(s).at(-1), 'Ada yang masuk!');
  s.setPartProp('pir', 'motion', false);
  s.runFor(600);
  check('75: gerakan berhenti → diam lagi', [(part(s, 'lampu').b ?? 1) < 0.1, part(s, 'alarm').hz ?? 0], [true, 0]);
  noWarn('75', s);
}

// 76 piano
{
  const s = boot('sd-piano-doremi');
  s.runFor(100);
  const hz: number[] = [];
  for (const t of ['tDo', 'tRe', 'tMi']) {
    s.setPartProp(t, 'pressed', true);
    s.runFor(100);
    hz.push(Math.round(part(s, 'buzzer').hz ?? 0));
    s.setPartProp(t, 'pressed', false);
    s.runFor(400);
  }
  check('76: do-re-mi 262/294/330 Hz', hz, [262, 294, 330]);
  check('76: Serial', lines(s).slice(1), ['do', 're', 'mi']);
  noWarn('76', s);
}

// 77 termometer warna
{
  const s = boot('sd-termometer-warna');
  const col = () => {
    const p = part(s, 'rgb');
    return [p.r > 0.5 ? 1 : 0, p.g > 0.5 ? 1 : 0, p.bl > 0.5 ? 1 : 0];
  };
  s.runFor(1500);
  check('77: 28 °C → hijau', col(), [0, 1, 0]);
  check('77: Serial suhu', /^Suhu: 2[78]\.\d\d C$/.test(lines(s)[1] ?? ''), true, () => lines(s).join('|'));
  s.setPartProp('dht', 'temp', 20);
  s.runFor(2500);
  check('77: 20 °C → biru', col(), [0, 0, 1]);
  s.setPartProp('dht', 'temp', 35);
  s.runFor(2500);
  check('77: 35 °C → merah', col(), [1, 0, 0]);
  noWarn('77', s);
}

// 78 kuis
{
  const s = boot('sd-kuis-tombol');
  s.runFor(200);
  press(s, 'tombol2');
  check('78: pemain 2 menang → lampu biru', [(part(s, 'lampu2').b ?? 0) > 0.9, (part(s, 'lampu1').b ?? 1) < 0.1], [true, true]);
  s.runFor(2600);
  press(s, 'tombol1');
  s.runFor(2600);
  check('78: skor', lines(s).filter((l) => l.includes('paling cepat')), ['Pemain 2 paling cepat! Skor 0 - 1', 'Pemain 1 paling cepat! Skor 1 - 1']);
  noWarn('78', s);
}

// 79 biner
{
  const s = boot('ct-bilangan-biner');
  s.runFor(100);
  for (let i = 0; i < 5; i++) {
    press(s, 'tombol', 80);
    s.runFor(80);
  }
  check('79: 5 tekanan → LED 00000101', part(s, 'sr').q, 5);
  check('79: Serial desimal = biner', lines(s).at(-1), '5 = 00000101');
  noWarn('79', s);
}

// 80 Morse
{
  const s = boot('ct-kode-morse');
  s.runFor(100);
  s.sendSerial('sos\n');
  let flashes = 0;
  let prev = 0;
  let maxHz = 0;
  for (let i = 0; i < 400; i++) {
    s.runFor(20);
    const on = (part(s, 'lampu').b ?? 0) > 0.5 ? 1 : 0;
    if (on && !prev) flashes++;
    prev = on;
    maxHz = Math.max(maxHz, part(s, 'bunyi').hz ?? 0);
  }
  check('80: SOS = 9 sinyal lampu', flashes, 9);
  check('80: buzzer 700 Hz', Math.round(maxHz), 700);
  check('80: Serial kode', lines(s).at(-1), 'SOS -> ... --- ...');
  noWarn('80', s);
}

// 81 Caesar
{
  const s = boot('ct-sandi-caesar');
  s.runFor(200);
  check('81: kunci 3 di LCD', s.snapshot().board.lcd.rows[0].trim(), 'Kunci Caesar: 3');
  s.sendSerial('Halo, Dunia!\n');
  s.runFor(1200);
  check('81: sandi', lines(s).slice(-2), ['Asli  : Halo, Dunia!', 'Sandi : Kdor, Gxqld!']);
  check('81: sandi di LCD', s.snapshot().board.lcd.rows[1].trim(), 'Kdor, Gxqld!');
  s.sendSerial('?KDOR\n');
  s.runFor(1200);
  check('81: buka sandi', lines(s).at(-1), 'Asli  : HALO');
  s.setPartProp('kenop', 'value', 1);
  s.runFor(300);
  check('81: kenop penuh → kunci 25', s.snapshot().board.lcd.rows[0].trim(), 'Kunci Caesar: 25');
  noWarn('81', s);
}

// 82 bubble sort
{
  const s = boot('ct-bubble-sort');
  s.runFor(300);
  const acak = lines(s)[0].replace('Data acak: ', '').split(',').map(Number);
  check('82: data acak 1..12', [...acak].sort((a, b) => a - b), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  press(s, 'tombol', 150);
  for (let i = 0; i < 150 && !lines(s).some((l) => l.startsWith('Selesai!')); i++) s.runFor(100);
  const px: number[] = part(s, 'cincin').pixels ?? [];
  const putaran = lines(s).filter((l) => l.startsWith('Putaran'));
  const akhir = putaran.at(-1)?.split(': ')[1];
  check('82: hasil urut', akhir, '1,2,3,4,5,6,7,8,9,10,11,12', () => lines(s).join('|'));
  const selesai = lines(s).find((l) => l.startsWith('Selesai!')) ?? '';
  const banding = Number(/Perbandingan: (\d+)/.exec(selesai)?.[1]);
  check('82: perbandingan ≤ 66', banding > 0 && banding <= 66, true, () => selesai);
  const red = px.map((c) => (c >> 16) & 0xff);
  check('82: cincin bergradasi biru → merah', red.every((r, i) => i === 0 || r >= red[i - 1]) && red[11] > red[0], true, () => px.map((c) => c.toString(16)).join(','));
  noWarn('82', s);
}

// 83 status tanah
{
  const s = boot('ct-status-tanah');
  const lamp = () => ['merah', 'kuning', 'hijau', 'biru'].map((id) => ((part(s, id).b ?? 0) > 0.5 ? 1 : 0));
  s.runFor(500);
  check('83: 25% → merah', lamp(), [1, 0, 0, 0]);
  const steps: [number, number[]][] = [[50, [0, 1, 0, 0]], [72, [0, 0, 1, 0]], [96, [0, 0, 0, 1]]];
  for (const [m, want] of steps) {
    s.setPartProp('pot', 'moisture', m);
    s.runFor(1200);
    check(`83: ${m}% → ${want.join('')}`, lamp(), want);
  }
  check('83: Serial', lines(s).filter((l, i, all) => !l.startsWith('Kelembapan') && l !== all[i - 2]).slice(1), ['Kering! Ayo siram tanaman.', 'Agak kering.', 'Pas, tanaman senang.', 'Terlalu basah! Jangan disiram dulu.']);
  noWarn('83', s);
}

// 84 pola lampu
{
  const s = boot('ct-pola-lampu');
  const ids = ['l2', 'l3', 'l4', 'l5', 'l6'];
  const lit = () => ids.map((id) => ((part(s, id).b ?? 0) > 0.5 ? 1 : 0)).join('');
  const seq: string[] = [];
  for (let i = 0; i < 10; i++) {
    s.runFor(150);
    const v = lit();
    if (seq.at(-1) !== v) seq.push(v);
  }
  check('84: berjalan lalu balik', seq.slice(0, 9), ['10000', '01000', '00100', '00010', '00001', '00010', '00100', '01000', '10000'].slice(0, 9), () => seq.join(' '));
  s.runFor(150);
  let semua = 0;
  for (let i = 0; i < 40; i++) {
    s.runFor(50);
    if (lit() === '11111') semua++;
  }
  check('84: semua berkedip', semua > 5, true);
  check('84: Serial', lines(s).slice(1, 4), ['Pola 1: lampu berjalan', 'Pola 2: berjalan balik', 'Pola 3: semua berkedip 3 kali']);
  noWarn('84', s);
}

// ═════════════ 4. store: mode blok, simpan, ekspor/impor (kompatibel mundur) ═════════════
{
  const { useLab } = await import('../src/lab/store');
  const L = () => useLab.getState();
  L().loadMission('sd-lampu-kedip');
  const m = MISSIONS_SD[0];
  check('store: misi berblok dibuka di mode blok', [L().codeMode, L().blocks === m.blocks, L().code === m.code], ['blok', true, true]);
  const ws2 = workspace([B.mulai([], [B.led(13, true), B.detik(2)])]);
  const gen2 = generateFromJson(ws2).code;
  L().setBlocks(ws2, gen2);
  check('store: setBlocks memperbarui kode', [L().code === gen2, L().blockGen === gen2, L().blockSaves['sd-lampu-kedip']?.mode], [true, true, 'blok']);
  const exported = JSON.parse(L().exportProject());
  check('store: ekspor menyertakan blok', [exported.blocks === ws2, exported.codeMode, exported.code === gen2], [true, 'blok', true]);
  L().setCodeMode('teks');
  L().setCode(gen2 + '// diubah\n');
  check('store: mode teks — kode bebas, blok tetap', [L().codeMode, L().blocks === ws2, L().code !== L().blockGen], ['teks', true, true]);
  L().loadMission('halo-led');
  check('store: misi tanpa blok → mode teks', [L().codeMode, L().blocks], ['teks', null]);
  L().loadMission('sd-lampu-kedip');
  check('store: kembali ke misi → blok & mode tersimpan dipulihkan', [L().codeMode, L().blocks === ws2], ['teks', true]);
  // berkas proyek lama (tanpa kolom blocks) tetap bisa dimuat → mode teks
  const old = { ...exported };
  delete old.blocks;
  delete old.codeMode;
  check('store: impor berkas lama', [L().importProject(JSON.stringify(old)).ok, L().codeMode, L().blocks], [true, 'teks', null]);
  check('store: impor berkas berblok', [L().importProject(JSON.stringify(exported)).ok, L().codeMode, L().blocks === ws2], [true, 'blok', true]);
  L().resetCode();
  check('store: atur ulang → blok awal misi', [L().codeMode, L().blocks === m.blocks, L().code === m.code], ['blok', true, true]);
  L().loadCustomMission({ ...m, id: 'kustom-blok' });
  check('store: misi kustom (embed) dengan blok', [L().codeMode, L().blocks === m.blocks], ['blok', true]);
}

console.log(`\n${pass} lulus, ${fail} gagal`);
process.exit(fail ? 1 : 0);
