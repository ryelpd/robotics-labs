// Tekstur prosedural (canvas 2D) — tanpa berkas gambar eksternal.
import * as THREE from 'three';
import { ESP32_BOT_PINS, ESP32_TOP_PINS } from '../lab/catalog';

const cache = new Map<string, THREE.Texture>();

function cached<T extends THREE.Texture>(key: string, make: () => T): T {
  let t = cache.get(key) as T | undefined;
  if (!t) {
    t = make();
    cache.set(key, t);
  }
  return t;
}

function mk(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = Math.round(w);
  c.height = Math.round(h);
  return [c, c.getContext('2d')!];
}

function toTex(c: HTMLCanvasElement, srgb = true): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

const rng = (seed: number) => () => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 4294967296;
};
const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const SANS = 'Arial, Helvetica, sans-serif';

function disc(g: CanvasRenderingContext2D, x: number, y: number, r: number) {
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fill();
}

function rrect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

// ───────────── meja & alas ─────────────

export function woodTexture(): THREE.CanvasTexture {
  return cached('wood', () => {
    const N = 1024;
    const [c, g] = mk(N, N);
    const r = rng(11);
    g.fillStyle = '#5b3d29';
    g.fillRect(0, 0, N, N);
    const planks = 5;
    const pw = N / planks;
    for (let i = 0; i < planks; i++) {
      const tone = 0.86 + r() * 0.3;
      g.fillStyle = `rgb(${Math.round(98 * tone)},${Math.round(66 * tone)},${Math.round(44 * tone)})`;
      g.fillRect(i * pw, 0, pw, N);
      // serat kayu
      for (let k = 0; k < 150; k++) {
        const x = i * pw + r() * pw;
        const dark = r() < 0.6;
        g.strokeStyle = dark ? `rgba(36,20,10,${0.04 + r() * 0.13})` : `rgba(206,160,112,${0.03 + r() * 0.07})`;
        g.lineWidth = 0.6 + r() * 2.2;
        g.beginPath();
        const amp = 2 + r() * 7;
        const ph = r() * 6.28;
        const f = 0.004 + r() * 0.008;
        for (let y = 0; y <= N; y += 32) {
          const xx = clamp(x + Math.sin(y * f + ph) * amp, i * pw + 1, (i + 1) * pw - 1);
          if (y === 0) g.moveTo(xx, y);
          else g.lineTo(xx, y);
        }
        g.stroke();
      }
      // mata kayu
      if (r() < 0.6) {
        const kx = i * pw + pw * (0.25 + r() * 0.5);
        const ky = r() * N;
        for (let q = 9; q > 0; q--) {
          g.strokeStyle = `rgba(30,16,8,${0.05 + (9 - q) * 0.012})`;
          g.lineWidth = 1.4;
          g.beginPath();
          g.ellipse(kx, ky, q * 2.6, q * 5.4, 0, 0, Math.PI * 2);
          g.stroke();
        }
      }
      // celah antar papan
      g.fillStyle = 'rgba(14,8,4,0.55)';
      g.fillRect(i * pw - 1, 0, 2.4, N);
    }
    const t = toTex(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
  });
}

export function matTexture(w: number, d: number): THREE.CanvasTexture {
  return cached(`mat${w}x${d}`, () => {
    const S = 3.1; // px per mm
    const W = w * S;
    const H = d * S;
    const [c, g] = mk(W, H);
    const r = rng(5);
    const grad = g.createRadialGradient(W * 0.45, H * 0.4, 60, W / 2, H / 2, W * 0.75);
    grad.addColorStop(0, '#1f5e4c');
    grad.addColorStop(1, '#154236');
    g.fillStyle = grad;
    g.fillRect(0, 0, W, H);
    // bintik halus permukaan karet
    for (let i = 0; i < 9000; i++) {
      g.fillStyle = r() < 0.5 ? 'rgba(255,255,255,0.022)' : 'rgba(0,0,0,0.035)';
      g.fillRect(r() * W, r() * H, 1.4, 1.4);
    }
    const m = 20; // margin mm
    const x0 = m * S;
    const y0 = m * S;
    const gw = (w - 2 * m) * S;
    const gh = (d - 2 * m) * S;
    const line = (a: number) => `rgba(214,240,226,${a})`;
    // garis kisi 10 mm & 50 mm
    for (let mm = 0; mm <= w - 2 * m; mm += 10) {
      const major = mm % 50 === 0;
      g.strokeStyle = line(major ? 0.26 : 0.09);
      g.lineWidth = major ? 1.5 : 1;
      g.beginPath();
      g.moveTo(x0 + mm * S, y0);
      g.lineTo(x0 + mm * S, y0 + gh);
      g.stroke();
    }
    for (let mm = 0; mm <= d - 2 * m; mm += 10) {
      const major = mm % 50 === 0;
      g.strokeStyle = line(major ? 0.26 : 0.09);
      g.lineWidth = major ? 1.5 : 1;
      g.beginPath();
      g.moveTo(x0, y0 + mm * S);
      g.lineTo(x0 + gw, y0 + mm * S);
      g.stroke();
    }
    // garis bantu sudut 45° & 60°
    g.save();
    g.beginPath();
    g.rect(x0, y0, gw, gh);
    g.clip();
    g.strokeStyle = line(0.055);
    g.lineWidth = 1.2;
    for (const ang of [45, 60, 30]) {
      const a = (ang * Math.PI) / 180;
      g.beginPath();
      g.moveTo(x0, y0 + gh);
      g.lineTo(x0 + Math.cos(a) * 3000, y0 + gh - Math.sin(a) * 3000);
      g.stroke();
      g.beginPath();
      g.moveTo(x0 + gw, y0 + gh);
      g.lineTo(x0 + gw - Math.cos(a) * 3000, y0 + gh - Math.sin(a) * 3000);
      g.stroke();
    }
    g.restore();
    // bingkai + penggaris
    g.strokeStyle = line(0.5);
    g.lineWidth = 2.4;
    g.strokeRect(x0, y0, gw, gh);
    g.fillStyle = line(0.6);
    g.font = `600 ${3.6 * S}px ${SANS}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    for (let mm = 0; mm <= w - 2 * m; mm += 10) {
      const x = x0 + mm * S;
      const len = mm % 50 === 0 ? 4 : 2;
      g.fillRect(x - 0.6, y0 + gh, 1.2, len * S);
      g.fillRect(x - 0.6, y0 - len * S, 1.2, len * S);
      if (mm % 50 === 0) {
        g.fillText(String(mm / 10), x, y0 + gh + 8.2 * S);
        g.fillText(String(mm / 10), x, y0 - 8.2 * S);
      }
    }
    for (let mm = 0; mm <= d - 2 * m; mm += 10) {
      const y = y0 + gh - mm * S;
      const len = mm % 50 === 0 ? 4 : 2;
      g.fillRect(x0 - len * S, y - 0.6, len * S, 1.2);
      g.fillRect(x0 + gw, y - 0.6, len * S, 1.2);
      if (mm % 50 === 0) {
        g.fillText(String(mm / 10), x0 - 9 * S, y);
        g.fillText(String(mm / 10), x0 + gw + 9 * S, y);
      }
    }
    g.textAlign = 'left';
    g.font = `700 ${4.2 * S}px ${SANS}`;
    g.fillStyle = line(0.5);
    g.fillText('DEV-IO', x0 + 6 * S, y0 + gh - 7 * S);
    g.font = `500 ${2.9 * S}px ${SANS}`;
    g.fillStyle = line(0.36);
    g.fillText(`ALAS RAKIT ANTISTATIS · ${w - 2 * m} × ${d - 2 * m} mm · KISI 10 mm`, x0 + 27 * S, y0 + gh - 6.9 * S);
    return toTex(c);
  });
}

/** tekstur cahaya lembut (sprite pijar LED & kolam cahaya) */
export function glowTexture(): THREE.CanvasTexture {
  return cached('glow', () => {
    const N = 128;
    const [c, g] = mk(N, N);
    const gr = g.createRadialGradient(N / 2, N / 2, 0, N / 2, N / 2, N / 2);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(0.18, 'rgba(255,255,255,0.62)');
    gr.addColorStop(0.45, 'rgba(255,255,255,0.18)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, N, N);
    return toTex(c);
  });
}

// ───────────── Arduino Uno ─────────────

export function unoTexture(): THREE.CanvasTexture {
  return cached('uno', () => {
    const S = 24;
    const BW = 68.58;
    const BH = 53.34;
    const [c, g] = mk(BW * S, BH * S);
    const W = c.width;
    const H = c.height;
    const X = (px: number) => px * S;
    const Y = (py: number) => H - py * S;
    const r = rng(7);

    g.fillStyle = '#0a7380';
    g.fillRect(0, 0, W, H);
    // jalur tembaga di bawah lapisan solder mask
    g.lineCap = 'round';
    g.lineJoin = 'round';
    for (let i = 0; i < 120; i++) {
      let x = 3 + r() * 62;
      let y = 5 + r() * 44;
      g.beginPath();
      g.moveTo(X(x), Y(y));
      let dir = Math.floor(r() * 8);
      const n = 2 + Math.floor(r() * 4);
      for (let k = 0; k < n; k++) {
        const len = 1.5 + r() * 9;
        const a = (dir * Math.PI) / 4;
        x = clamp(x + Math.cos(a) * len, 2, 66);
        y = clamp(y + Math.sin(a) * len, 5, 49);
        g.lineTo(X(x), Y(y));
        dir = (dir + (r() < 0.5 ? 1 : 7)) % 8;
      }
      g.strokeStyle = r() < 0.55 ? 'rgba(24,160,174,0.5)' : 'rgba(5,84,96,0.55)';
      g.lineWidth = (0.2 + r() * 0.4) * S;
      g.stroke();
      g.fillStyle = 'rgba(196,208,212,0.8)';
      disc(g, X(x), Y(y), 0.4 * S);
      g.fillStyle = '#053840';
      disc(g, X(x), Y(y), 0.18 * S);
    }

    const pad = '#c6d0d4';
    const padRect = (px: number, py: number, w: number, h: number) => {
      g.fillStyle = pad;
      g.fillRect(X(px - w / 2), Y(py + h / 2), w * S, h * S);
    };
    // cincin lubang baut
    for (const [hx, hy] of [[13.97, 2.54], [15.24, 50.8], [66.04, 7.62], [66.04, 35.56]]) {
      g.fillStyle = 'rgba(198,208,212,0.85)';
      disc(g, X(hx), Y(hy), 2.75 * S);
    }
    // bantalan solder beberapa komponen
    for (const [lx, ly] of [[30.2, 41.4], [30.2, 38.6], [30.2, 36.0], [59.6, 38.2]]) {
      padRect(lx - 1.35, ly, 0.8, 1.3);
      padRect(lx + 1.35, ly, 0.8, 1.3);
    }
    for (const cx of [16.6, 23.4]) {
      padRect(cx - 3.6, 8.4, 1.8, 1.7);
      padRect(cx + 3.6, 8.4, 1.8, 1.7);
    }
    padRect(15.5, 23.4, 3.4, 1.6);
    for (const dx of [-2.3, 0, 2.3]) padRect(15.5 + dx, 17.6, 1, 1.6);
    for (let i = 0; i < 8; i++) {
      padRect(19.3 + i * 0.5 + 1.2, 41.2, 0.28, 0.9);
      padRect(19.3 + i * 0.5 + 1.2, 34.8, 0.28, 0.9);
      padRect(19.3, 36.2 + i * 0.5 + 0.1, 0.9, 0.28);
      padRect(25.7, 36.2 + i * 0.5 + 0.1, 0.9, 0.28);
    }

    // ── sablon putih ──
    const silk = '#f1f5f3';
    const text = (
      str: string, px: number, py: number, mm: number,
      o: { rot?: number; align?: CanvasTextAlign; weight?: string | number; font?: string; alpha?: number } = {},
    ) => {
      g.save();
      g.translate(X(px), Y(py));
      if (o.rot) g.rotate(o.rot);
      g.font = `${o.weight ?? 'bold'} ${mm * S}px ${o.font ?? SANS}`;
      g.textAlign = o.align ?? 'center';
      g.textBaseline = 'middle';
      g.globalAlpha = o.alpha ?? 0.95;
      g.fillStyle = silk;
      g.fillText(str, 0, 0);
      g.restore();
    };
    const box = (px0: number, py0: number, px1: number, py1: number, lw = 0.16) => {
      g.strokeStyle = silk;
      g.globalAlpha = 0.9;
      g.lineWidth = lw * S;
      rrect(g, X(px0), Y(py1), (px1 - px0) * S, (py1 - py0) * S, 0.5 * S);
      g.stroke();
      g.globalAlpha = 1;
    };
    const UP = -Math.PI / 2;

    // header digital
    const dig1 = ['SCL', 'SDA', 'AREF', 'GND', '13', '12', '~11', '~10', '~9', '8'];
    dig1.forEach((l, i) => text(l, 18.796 + i * 2.54, 48.85, 1.5, { rot: UP, align: 'right' }));
    const dig2 = ['7', '~6', '~5', '4', '~3', '2', 'TX→1', 'RX←0'];
    dig2.forEach((l, i) => text(l, 45.72 + i * 2.54, 48.85, 1.5, { rot: UP, align: 'right' }));
    box(17.3, 49.4, 43.15, 52.2);
    box(44.25, 49.4, 64.95, 52.2);
    g.fillStyle = silk;
    g.globalAlpha = 0.9;
    g.fillRect(X(27.7), Y(44.45), (64.9 - 27.7) * S, 0.16 * S);
    g.globalAlpha = 1;
    text('DIGITAL (PWM~)', 47, 43.2, 1.55);

    // header daya & analog
    const pow = ['', 'IOREF', 'RESET', '3.3V', '5V', 'GND', 'GND', 'Vin'];
    pow.forEach((l, i) => l && text(l, 27.94 + i * 2.54, 4.55, 1.22, { rot: UP, align: 'left' }));
    for (let i = 0; i < 6; i++) text(`A${i}`, 50.8 + i * 2.54, 4.55, 1.4, { rot: UP, align: 'left' });
    box(26.45, 1.14, 47.2, 3.94);
    box(49.3, 1.14, 64.95, 3.94);

    // logo
    g.strokeStyle = silk;
    g.lineWidth = 0.95 * S;
    for (const cx of [38.2, 42.9]) {
      g.beginPath();
      g.arc(X(cx), Y(29.6), 2.5 * S, 0, Math.PI * 2);
      g.stroke();
    }
    g.fillStyle = silk;
    g.fillRect(X(37.2), Y(29.6) - 0.22 * S, 2 * S, 0.44 * S);
    g.fillRect(X(41.9), Y(29.6) - 0.22 * S, 2 * S, 0.44 * S);
    g.fillRect(X(42.9) - 0.22 * S, Y(30.6), 0.44 * S, 2 * S);
    text('ARDUINO', 40.55, 24.9, 1.7, { weight: 800 });
    text('UNO', 53.4, 29.4, 7.4, { weight: 900, font: `'Arial Black', ${SANS}` });
    text('R3', 61.2, 25.2, 1.5, { alpha: 0.8 });

    // label kecil
    text('L', 27.9, 41.4, 1.3, { align: 'right' });
    text('TX', 27.9, 38.6, 1.3, { align: 'right' });
    text('RX', 27.9, 36.0, 1.3, { align: 'right' });
    text('ON', 57.3, 38.2, 1.3, { align: 'right' });
    text('RESET', 6.2, 45.3, 1.05);
    text('ICSP', 64.3, 33.2, 1.05);
    text('ICSP2', 17.0, 41.4, 0.95);
    text('7-12V', 5.4, 14.2, 1.05, { alpha: 0.8 });
    const tiny: [string, number, number][] = [
      ['C1', 16.6, 13.0], ['C2', 23.4, 13.0], ['IC2', 15.5, 26.0], ['Y1', 17.5, 34.3], ['D1', 9.2, 16.6],
      ['U3', 26.2, 34.0], ['RN1', 35.6, 37.0], ['RN2', 35.6, 33.4], ['F1', 13.2, 46.0], ['IC1', 29.5, 19.4],
    ];
    for (const [s, px, py] of tiny) text(s, px, py, 0.85, { alpha: 0.7, weight: 600 });
    const t = toTex(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(1 / BW, 1 / BH);
    return t;
  });
}

/** sisi atas header betina: n lubang kotak */
export function socketTexture(n: number): THREE.CanvasTexture {
  return cached(`socket${n}`, () => {
    const P = 48;
    const [c, g] = mk(n * P, P);
    g.fillStyle = '#121315';
    g.fillRect(0, 0, n * P, P);
    for (let i = 0; i < n; i++) {
      const x = i * P;
      g.strokeStyle = 'rgba(255,255,255,0.05)';
      g.lineWidth = 1;
      g.strokeRect(x + 0.5, 0.5, P - 1, P - 1);
      const h = P * 0.42;
      const o = (P - h) / 2;
      const gr = g.createLinearGradient(x + o, o, x + o + h, o + h);
      gr.addColorStop(0, '#000');
      gr.addColorStop(1, '#1b1b1b');
      g.fillStyle = gr;
      g.fillRect(x + o, o, h, h);
      // bevel masuk
      g.strokeStyle = 'rgba(255,255,255,0.11)';
      g.lineWidth = 2;
      g.strokeRect(x + o - 3, o - 3, h + 6, h + 6);
      // kontak logam di dasar
      g.fillStyle = 'rgba(214,170,70,0.5)';
      g.fillRect(x + o + h * 0.28, o + h * 0.28, h * 0.44, h * 0.44);
    }
    return toTex(c);
  });
}

export function chipTexture(label: string, sub: string, w: number, d: number): THREE.CanvasTexture {
  return cached(`chip:${label}`, () => {
    const S = 20;
    const [c, g] = mk(w * S, d * S);
    g.fillStyle = '#18191b';
    g.fillRect(0, 0, c.width, c.height);
    // tekstur plastik cetak
    const r = rng(3);
    for (let i = 0; i < 2600; i++) {
      g.fillStyle = r() < 0.5 ? 'rgba(255,255,255,0.025)' : 'rgba(0,0,0,0.08)';
      g.fillRect(r() * c.width, r() * c.height, 1.5, 1.5);
    }
    // takik + titik pin 1
    g.fillStyle = '#0c0c0d';
    g.beginPath();
    g.arc(0, c.height / 2, d * S * 0.2, -Math.PI / 2, Math.PI / 2);
    g.fill();
    disc(g, d * S * 0.42, c.height - d * S * 0.22, d * S * 0.07);
    g.fillStyle = 'rgba(205,208,210,0.62)';
    g.textBaseline = 'middle';
    g.textAlign = 'left';
    g.font = `600 ${d * S * 0.27}px ${SANS}`;
    g.fillText(label, d * S * 0.75, c.height * 0.36);
    g.font = `500 ${d * S * 0.2}px ${SANS}`;
    g.fillText(sub, d * S * 0.75, c.height * 0.68);
    return toTex(c);
  });
}

// ───────────── PCB modul ─────────────

export interface SilkLabel {
  t: string;
  x: number;
  z: number;
  s?: number;
  rot?: number;
  align?: CanvasTextAlign;
  a?: number;
}

export type SilkDraw = (
  g: CanvasRenderingContext2D,
  S: number,
  cx: (x: number) => number,
  cz: (z: number) => number,
) => void;

/** tekstur permukaan PCB (tampak atas): x → kanan, z → bawah kanvas */
export function pcbTexture(
  key: string,
  w: number,
  d: number,
  base: string,
  labels: SilkLabel[],
  extra?: SilkDraw,
): THREE.CanvasTexture {
  return cached(`pcb:${key}`, () => {
    const S = 28;
    const [c, g] = mk(w * S, d * S);
    const cx = (x: number) => (x + w / 2) * S;
    const cz = (z: number) => (z + d / 2) * S;
    g.fillStyle = base;
    g.fillRect(0, 0, c.width, c.height);
    // jalur samar
    const r = rng(key.length * 97 + 13);
    g.lineCap = 'round';
    for (let i = 0; i < 16; i++) {
      let x = (r() - 0.5) * w * 0.86;
      let z = (r() - 0.5) * d * 0.8;
      g.beginPath();
      g.moveTo(cx(x), cz(z));
      for (let k = 0; k < 3; k++) {
        if (k % 2 === 0) x = clamp(x + (r() - 0.5) * w * 0.7, -w / 2 + 1, w / 2 - 1);
        else z = clamp(z + (r() - 0.5) * d * 0.7, -d / 2 + 1, d / 2 - 1);
        g.lineTo(cx(x), cz(z));
      }
      g.strokeStyle = 'rgba(255,255,255,0.06)';
      g.lineWidth = 0.35 * S;
      g.stroke();
    }
    g.strokeStyle = 'rgba(240,244,242,0.55)';
    g.lineWidth = 0.14 * S;
    g.strokeRect(0.45 * S, 0.45 * S, c.width - 0.9 * S, c.height - 0.9 * S);
    if (extra) extra(g, S, cx, cz);
    for (const l of labels) {
      g.save();
      g.translate(cx(l.x), cz(l.z));
      if (l.rot) g.rotate(l.rot);
      g.font = `bold ${(l.s ?? 1.3) * S}px ${SANS}`;
      g.textAlign = l.align ?? 'left';
      g.textBaseline = 'middle';
      g.fillStyle = `rgba(242,245,243,${l.a ?? 0.95})`;
      g.fillText(l.t, 0, 0);
      g.restore();
    }
    return toTex(c);
  });
}

/** bantu: lubang baut bercincin emas pada tekstur modul */
export const drawHole = (g: CanvasRenderingContext2D, S: number, x: number, y: number) => {
  g.fillStyle = '#c9a548';
  disc(g, x, y, 1.9 * S);
  g.fillStyle = '#060606';
  disc(g, x, y, 1.15 * S);
};

export const drawSilkRing = (g: CanvasRenderingContext2D, S: number, x: number, y: number, r: number) => {
  g.strokeStyle = 'rgba(242,245,243,0.9)';
  g.lineWidth = 0.16 * S;
  g.beginPath();
  g.arc(x, y, r * S, 0, Math.PI * 2);
  g.stroke();
};

export const drawSilkBox = (
  g: CanvasRenderingContext2D, S: number, x: number, y: number, w: number, h: number,
) => {
  g.strokeStyle = 'rgba(242,245,243,0.9)';
  g.lineWidth = 0.16 * S;
  g.strokeRect(x - (w * S) / 2, y - (h * S) / 2, w * S, h * S);
};

// ───────────── detail komponen ─────────────

/** jaring logam transduser ultrasonik */
export function meshTexture(): THREE.CanvasTexture {
  return cached('mesh', () => {
    const N = 192;
    const [c, g] = mk(N, N);
    g.fillStyle = '#b9bdc2';
    g.fillRect(0, 0, N, N);
    g.fillStyle = '#17181a';
    disc(g, N / 2, N / 2, N * 0.4);
    g.save();
    g.beginPath();
    g.arc(N / 2, N / 2, N * 0.4, 0, Math.PI * 2);
    g.clip();
    g.strokeStyle = 'rgba(190,196,202,0.75)';
    g.lineWidth = 1.6;
    for (let i = -N; i < N * 2; i += 9) {
      g.beginPath();
      g.moveTo(i, 0);
      g.lineTo(i + N, N);
      g.stroke();
      g.beginPath();
      g.moveTo(i, N);
      g.lineTo(i + N, 0);
      g.stroke();
    }
    g.restore();
    g.strokeStyle = '#8d9298';
    g.lineWidth = 5;
    g.beginPath();
    g.arc(N / 2, N / 2, N * 0.4, 0, Math.PI * 2);
    g.stroke();
    return toTex(c);
  });
}

/** tapak ban (mengelilingi roda) */
export function treadTexture(): THREE.CanvasTexture {
  return cached('tread', () => {
    const W = 64;
    const H = 128;
    const [c, g] = mk(W, H);
    g.fillStyle = '#161616';
    g.fillRect(0, 0, W, H);
    g.fillStyle = '#060606';
    // alur chevron
    g.beginPath();
    g.moveTo(0, 18);
    g.lineTo(18, H / 2);
    g.lineTo(0, H - 18);
    g.lineTo(0, H - 30);
    g.lineTo(9, H / 2);
    g.lineTo(0, 30);
    g.fill();
    g.fillRect(34, 0, 9, 46);
    g.fillRect(34, H - 46, 9, 46);
    g.fillStyle = 'rgba(255,255,255,0.05)';
    g.fillRect(20, 0, 10, H);
    const t = toTex(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(26, 1);
    return t;
  });
}

/** muka velg roda TT (kuning, 5 lubang, satu tanda putih) */
export function hubTexture(): THREE.CanvasTexture {
  return cached('hub', () => {
    const N = 256;
    const [c, g] = mk(N, N);
    g.fillStyle = '#f2c200';
    g.fillRect(0, 0, N, N);
    const gr = g.createRadialGradient(N / 2, N / 2, 10, N / 2, N / 2, N / 2);
    gr.addColorStop(0, 'rgba(255,255,255,0.18)');
    gr.addColorStop(1, 'rgba(120,80,0,0.28)');
    g.fillStyle = gr;
    g.fillRect(0, 0, N, N);
    g.fillStyle = '#1a1405';
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + 0.3;
      g.save();
      g.translate(N / 2 + Math.cos(a) * N * 0.3, N / 2 + Math.sin(a) * N * 0.3);
      g.rotate(a);
      g.beginPath();
      g.ellipse(0, 0, N * 0.085, N * 0.125, 0, 0, Math.PI * 2);
      g.fill();
      g.restore();
    }
    g.strokeStyle = 'rgba(110,75,0,0.55)';
    g.lineWidth = 3;
    g.beginPath();
    g.arc(N / 2, N / 2, N * 0.14, 0, Math.PI * 2);
    g.stroke();
    g.beginPath();
    g.arc(N / 2, N / 2, N * 0.455, 0, Math.PI * 2);
    g.stroke();
    // tanda putih agar putaran terlihat
    g.fillStyle = '#ffffff';
    g.save();
    g.translate(N / 2, N / 2);
    g.rotate(-0.33);
    g.fillRect(N * 0.385, -N * 0.035, N * 0.075, N * 0.07);
    g.restore();
    return toTex(c);
  });
}

/** pembungkus baterai AA (u mengelilingi, v sepanjang sumbu) */
export function batteryTexture(): THREE.CanvasTexture {
  return cached('aa', () => {
    const W = 256;
    const H = 256;
    const [c, g] = mk(W, H);
    g.fillStyle = '#1c1f24';
    g.fillRect(0, 0, W, H);
    const cop = g.createLinearGradient(0, 0, 0, H);
    cop.addColorStop(0, '#d98a2b');
    cop.addColorStop(1, '#b56a18');
    g.fillStyle = cop;
    g.fillRect(0, 0, W, H * 0.3);
    g.fillStyle = '#e8e2d2';
    g.fillRect(0, H * 0.3, W, 5);
    g.save();
    g.translate(W * 0.5, H * 0.66);
    g.rotate(-Math.PI / 2);
    g.fillStyle = '#f0ece0';
    g.font = `900 46px 'Arial Black', ${SANS}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('AA', 0, -18);
    g.font = `700 17px ${SANS}`;
    g.fillStyle = '#d98a2b';
    g.fillText('ALKALINE 1.5V', 0, 24);
    g.restore();
    g.fillStyle = '#f0ece0';
    g.font = `900 34px ${SANS}`;
    g.textAlign = 'center';
    g.fillText('+', W * 0.12, H * 0.2);
    return toTex(c);
  });
}

export function ldrTexture(): THREE.CanvasTexture {
  return cached('ldr', () => {
    const N = 96;
    const [c, g] = mk(N, N);
    g.fillStyle = '#d9c9a3';
    g.fillRect(0, 0, N, N);
    g.strokeStyle = '#b5482a';
    g.lineWidth = 5;
    g.beginPath();
    for (let i = 0; i < 7; i++) {
      const y = 16 + i * 11;
      if (i === 0) g.moveTo(18, y);
      g.lineTo(i % 2 === 0 ? N - 18 : 18, y);
      g.lineTo(i % 2 === 0 ? N - 18 : 18, y + 11);
    }
    g.stroke();
    g.fillStyle = '#c8ccd0';
    g.fillRect(6, 0, 8, N);
    g.fillRect(N - 14, 0, 8, N);
    return toTex(c);
  });
}

export function dhtTexture(): THREE.CanvasTexture {
  return cached('dht', () => {
    const W = 248;
    const H = 192;
    const [c, g] = mk(W, H);
    g.fillStyle = '#3f93d6';
    g.fillRect(0, 0, W, H);
    g.fillStyle = '#123c63';
    for (let ry = 0; ry < 6; ry++) {
      for (let rx = 0; rx < 6; rx++) {
        if ((rx === 0 || rx === 5) && (ry === 0 || ry === 5)) continue;
        rrect(g, 40 + rx * 30, 16 + ry * 27, 18, 17, 3);
        g.fill();
      }
    }
    g.fillStyle = 'rgba(255,255,255,0.12)';
    g.fillRect(0, 0, W, 6);
    return toTex(c);
  });
}

export function labelTexture(key: string, lines: string[], w: number, h: number, bg: string, fg: string): THREE.CanvasTexture {
  return cached(`label:${key}`, () => {
    const S = 24;
    const [c, g] = mk(w * S, h * S);
    g.fillStyle = bg;
    g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = fg;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const lh = c.height / (lines.length + 0.6);
    lines.forEach((l, i) => {
      g.font = `${i === 0 ? 900 : 600} ${lh * (i === 0 ? 0.8 : 0.5)}px ${SANS}`;
      g.fillText(l, c.width / 2, lh * (i + 0.8));
    });
    return toTex(c);
  });
}

// ───────────── ESP32 DevKit V1 ─────────────

export function esp32Texture(): THREE.CanvasTexture {
  return cached('esp32', () => {
    const S = 24;
    const BW = 55.0;
    const BH = 28.0;
    const [c, g] = mk(BW * S, BH * S);
    const W = c.width;
    const H = c.height;
    const X = (px: number) => px * S;
    const Y = (py: number) => H - py * S;
    const r = rng(19);

    g.fillStyle = '#181c24';
    g.fillRect(0, 0, W, H);

    // jalur tembaga samar di bawah solder mask
    g.lineCap = 'round';
    g.lineJoin = 'round';
    for (let i = 0; i < 65; i++) {
      let x = 4 + r() * 34;
      let y = 3.5 + r() * 21;
      g.beginPath();
      g.moveTo(X(x), Y(y));
      let dir = Math.floor(r() * 8);
      const n = 2 + Math.floor(r() * 3);
      for (let k = 0; k < n; k++) {
        const len = 1.2 + r() * 5.5;
        const a = (dir * Math.PI) / 4;
        x = clamp(x + Math.cos(a) * len, 3, 36);
        y = clamp(y + Math.sin(a) * len, 3.2, 24.8);
        g.lineTo(X(x), Y(y));
        dir = (dir + (r() < 0.5 ? 1 : 7)) % 8;
      }
      g.strokeStyle = r() < 0.5 ? 'rgba(46,58,76,0.55)' : 'rgba(28,35,46,0.65)';
      g.lineWidth = (0.16 + r() * 0.25) * S;
      g.stroke();
    }

    // bantalan emas 2 × 15 pin
    for (let i = 0; i < 15; i++) {
      const px = 4.2 + i * 2.54;
      for (const py of [26.7, 1.3]) {
        g.fillStyle = '#d4af4a';
        disc(g, X(px), Y(py), 0.92 * S);
        g.fillStyle = '#0c0e12';
        disc(g, X(px), Y(py), 0.45 * S);
      }
    }

    // antena meander WiFi emas di sisi kanan (px = 49.5..54.5)
    g.strokeStyle = '#d9a73b';
    g.lineWidth = 0.55 * S;
    g.lineCap = 'square';
    g.lineJoin = 'miter';
    g.beginPath();
    g.moveTo(X(49.8), Y(7.0));
    g.lineTo(X(53.8), Y(7.0));
    g.lineTo(X(53.8), Y(9.8));
    g.lineTo(X(50.3), Y(9.8));
    g.lineTo(X(50.3), Y(12.6));
    g.lineTo(X(53.8), Y(12.6));
    g.lineTo(X(53.8), Y(15.4));
    g.lineTo(X(50.3), Y(15.4));
    g.lineTo(X(50.3), Y(18.2));
    g.lineTo(X(53.8), Y(18.2));
    g.lineTo(X(53.8), Y(21.0));
    g.lineTo(X(49.8), Y(21.0));
    g.stroke();

    // sablon putih
    const silk = '#eef2f6';
    const text = (
      str: string, px: number, py: number, mm: number,
      o: { rot?: number; align?: CanvasTextAlign; weight?: string | number; alpha?: number } = {},
    ) => {
      g.save();
      g.translate(X(px), Y(py));
      if (o.rot) g.rotate(o.rot);
      g.font = `${o.weight ?? 'bold'} ${mm * S}px ${SANS}`;
      g.textAlign = o.align ?? 'center';
      g.textBaseline = 'middle';
      g.globalAlpha = o.alpha ?? 0.92;
      g.fillStyle = silk;
      g.fillText(str, 0, 0);
      g.restore();
    };
    const UP = -Math.PI / 2;
    ESP32_TOP_PINS.forEach((lbl, i) => {
      text(lbl, 4.2 + i * 2.54, 25.0, 1.12, { rot: UP, align: 'right' });
    });
    ESP32_BOT_PINS.forEach((lbl, i) => {
      text(lbl, 4.2 + i * 2.54, 3.0, 1.12, { rot: UP, align: 'left' });
    });

    text('ESP32 DEVKIT V1', 25.5, 14.0, 1.75, { weight: 800, alpha: 0.88 });
    text('EN', 6.5, 22.8, 1.05, { alpha: 0.85 });
    text('BOOT', 6.5, 5.2, 1.05, { alpha: 0.85 });
    text('PWR', 10.6, 20.6, 0.9, { alpha: 0.8 });

    // garis batas modul ESP-WROOM-32
    g.strokeStyle = 'rgba(238,242,246,0.45)';
    g.lineWidth = 0.14 * S;
    g.strokeRect(X(36.0), Y(23.0), 19.0 * S, 18.0 * S);

    return toTex(c);
  });
}

export function espShieldTexture(): THREE.CanvasTexture {
  return cached('esp-shield', () => {
    const W = 256;
    const H = 336;
    const [c, g] = mk(W, H);
    const gr = g.createLinearGradient(0, 0, W, H);
    gr.addColorStop(0, '#cfd4da');
    gr.addColorStop(0.5, '#b8bec6');
    gr.addColorStop(1, '#c7ccd2');
    g.fillStyle = gr;
    g.fillRect(0, 0, W, H);

    // tekstur logam sikat
    const r = rng(41);
    for (let i = 0; i < 420; i++) {
      const y = r() * H;
      g.fillStyle = r() < 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.05)';
      g.fillRect(0, y, W, 1.2);
    }

    g.strokeStyle = 'rgba(255,255,255,0.45)';
    g.lineWidth = 4;
    g.strokeRect(4, 4, W - 8, H - 8);

    g.save();
    g.translate(W / 2, H / 2);
    g.rotate(-Math.PI / 2);
    g.fillStyle = 'rgba(35,40,48,0.82)';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `800 26px ${SANS}`;
    g.fillText('ESP-WROOM-32', 0, -28);
    g.font = `600 16px ${SANS}`;
    g.fillStyle = 'rgba(45,50,58,0.72)';
    g.fillText('Wi-Fi + BLE · 2.4GHz', 0, 8);
    g.font = `700 14px ${SANS}`;
    g.fillText('FCC / CE', 0, 38);
    g.restore();

    return toTex(c);
  });
}

// ───────────── Keypad 4×4 ─────────────

export function keypadKeyTexture(label: string, accent: 'dark' | 'blue' | 'red' = 'dark'): THREE.CanvasTexture {
  return cached(`keypad:${label}:${accent}`, () => {
    const N = 128;
    const [c, g] = mk(N, N);
    const bg = accent === 'blue' ? '#1e4fa3' : accent === 'red' ? '#b83227' : '#242832';
    const hi = accent === 'blue' ? '#2c64c4' : accent === 'red' ? '#d14034' : '#313744';
    g.fillStyle = bg;
    g.fillRect(0, 0, N, N);

    const gr = g.createLinearGradient(0, 0, 0, N);
    gr.addColorStop(0, hi);
    gr.addColorStop(1, bg);
    g.fillStyle = gr;
    rrect(g, 8, 8, N - 16, N - 16, 14);
    g.fill();

    g.strokeStyle = 'rgba(255,255,255,0.22)';
    g.lineWidth = 3;
    rrect(g, 8, 8, N - 16, N - 16, 14);
    g.stroke();

    g.fillStyle = '#f4f7fb';
    g.font = `800 58px ${SANS}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(label, N / 2, N / 2 + 2);
    return toTex(c);
  });
}

// ───────────── NeoPixel 12-LED Ring ─────────────

export function neopixelRingTexture(): THREE.CanvasTexture {
  return cached('neopixel-ring', () => {
    const N = 512;
    const [c, g] = mk(N, N);
    const cx = N / 2;
    const cy = N / 2;
    const scale = N / (18.5 * 2);

    g.fillStyle = '#16181c';
    g.fillRect(0, 0, N, N);

    // jalur cincin samar
    g.strokeStyle = 'rgba(255,255,255,0.08)';
    g.lineWidth = 2;
    for (const r of [12.0, 14.5, 17.2]) {
      g.beginPath();
      g.arc(cx, cy, r * scale, 0, Math.PI * 2);
      g.stroke();
    }

    // label D0..D11 di sisi dalam tiap LED
    g.fillStyle = 'rgba(242,245,243,0.88)';
    g.font = `bold ${1.35 * scale}px ${SANS}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const lx = cx + Math.cos(a) * 11.6 * scale;
      const ly = cy - Math.sin(a) * 11.6 * scale;
      g.fillText(`D${i}`, lx, ly);
    }

    // panah arah data
    g.fillStyle = 'rgba(242,245,243,0.72)';
    g.font = `bold ${1.15 * scale}px ${SANS}`;
    g.fillText('DIN →', cx - 15.8 * scale, cy);

    return toTex(c);
  });
}
