// Modul tampilan: LCD 16×2 I²C dan 7-Segment 4-Digit (TM1637).
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { CATALOG } from '../../lab/catalog';
import { live } from '../../sim/sim';
import type { PartInst } from '../../lab/store';
import { Box, Cyl, MAT, MaleHeader, std } from '../kit';
import { drawHole, drawSilkBox, pcbTexture, type SilkLabel } from '../textures';

// ── LCD 16×2 I²C ──
function drawLcd(
  g: CanvasRenderingContext2D,
  W: number,
  H: number,
  on: number,
  bl: number,
  init: number,
  r0: string,
  r1: string,
) {
  // warna panel: mati = abu-hijau gelap, nyala+backlight = biru cerah, nyala tanpa backlight = biru redup
  g.fillStyle = !on ? '#1c2b36' : bl ? '#1967d2' : '#133154';
  g.fillRect(0, 0, W, H);

  if (!on) return;
  const cols = 16;
  const cw = (W - 24) / cols;
  const ch = (H - 18) / 2;

  // kisi sel karakter halus
  g.fillStyle = bl ? 'rgba(255,255,255,0.08)' : 'rgba(255,255,255,0.04)';
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < cols; col++) {
      g.fillRect(12 + col * cw + 1, 9 + row * ch + 2, cw - 3, ch - 4);
    }
  }

  if (!init) {
    // belum init(): tampilkan blok kontras baris atas (khas LCD 1602 baru menyala)
    g.fillStyle = bl ? 'rgba(232,244,255,0.55)' : 'rgba(180,210,240,0.3)';
    for (let col = 0; col < cols; col++) {
      g.fillRect(12 + col * cw + 2, 11, cw - 5, ch - 8);
    }
    return;
  }

  g.fillStyle = bl ? '#f0f7ff' : '#8eb4d9';
  g.font = 'bold 28px "JetBrains Mono", monospace';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const lines = [r0.padEnd(16, ' '), r1.padEnd(16, ' ')];
  for (let row = 0; row < 2; row++) {
    const y = 9 + row * ch + ch / 2 + 1;
    for (let col = 0; col < cols; col++) {
      const chStr = lines[row][col];
      if (chStr && chStr !== ' ') {
        g.fillText(chStr, 12 + col * cw + cw / 2, y);
      }
    }
  }
}

export function LcdModule({ part }: { part: PartInst }) {
  const def = CATALOG.lcd;
  const { cv, tex, mat, pcbMat, bezelMat, potMat } = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 128;
    const g = c.getContext('2d')!;
    drawLcd(g, c.width, c.height, 0, 0, 0, '', '');
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    const m = new THREE.MeshStandardMaterial({
      map: t,
      emissive: new THREE.Color('#1967d2'),
      emissiveMap: t,
      emissiveIntensity: 0,
      roughness: 0.35,
    });
    const lcdLabels: SilkLabel[] = [
      { t: 'GND', x: -35.0, z: -3.81, s: 1.2 },
      { t: 'VCC', x: -35.0, z: -1.27, s: 1.2 },
      { t: 'SDA', x: -35.0, z: 1.27, s: 1.2 },
      { t: 'SCL', x: -35.0, z: 3.81, s: 1.2 },
      { t: 'LCD 1602 I2C', x: 5, z: 15.4, s: 1.5, align: 'center', a: 0.85 },
      { t: '0x27', x: -32, z: -9.5, s: 1.1, align: 'center', a: 0.78 },
    ];
    const lcdTex = pcbTexture('lcd', 80, 36, '#145a32', lcdLabels, (g, S, cx, cz) => {
      g.strokeStyle = 'rgba(242,245,243,0.9)';
      g.lineWidth = 0.16 * S;
      g.strokeRect(cx(-38.75), cz(-5.36), 3.1 * S, 10.72 * S);
      for (const [x, z] of [[-37.2, -15.2], [37.2, -15.2], [-37.2, 15.2], [37.2, 15.2]]) {
        drawHole(g, S, cx(x), cz(z));
      }
    });
    const pcbSide = std('#0e3f23', 0.55);
    const pcbTop = new THREE.MeshStandardMaterial({ map: lcdTex, roughness: 0.52 });
    return {
      cv: c,
      tex: t,
      mat: m,
      pcbMat: [pcbSide, pcbSide, pcbTop, pcbSide, pcbSide, pcbSide],
      bezelMat: new THREE.MeshStandardMaterial({ color: '#1a1d22', roughness: 0.4, metalness: 0.4 }),
      potMat: new THREE.MeshStandardMaterial({ color: '#1e5aa8', roughness: 0.45 }),
    };
  }, []);

  useEffect(() => () => {
    tex.dispose();
    mat.dispose();
    pcbMat[0].dispose();
    pcbMat[2].dispose();
    bezelMat.dispose();
    potMat.dispose();
  }, [tex, mat, pcbMat, bezelMat, potMat]);

  const prev = useRef('');
  useFrame(() => {
    const o = live.parts[part.id];
    const on = o?.on ? 1 : 0;
    const bl = o?.bl ? 1 : 0;
    const init = o?.init ? 1 : 0;
    const r0 = String(o?.r0 ?? '');
    const r1 = String(o?.r1 ?? '');
    const sig = `${on}|${bl}|${init}|${r0}|${r1}`;
    if (sig !== prev.current) {
      prev.current = sig;
      const g = cv.getContext('2d')!;
      drawLcd(g, cv.width, cv.height, on, bl, init, r0, r1);
      tex.needsUpdate = true;
      mat.emissiveIntensity = on ? (bl ? 0.85 : 0.2) : 0;
    }
  });

  return (
    <group>
      {/* PCB hijau 80x36 */}
      <Box s={[80, 1.8, 36]} p={[0, 1.9, 0]} m={pcbMat} />
      {/* modul I2C & trimpot kontras di belakang pin */}
      <Box s={[5, 1.8, 12]} p={[-32, 3.7, 0]} m={bezelMat} />
      <Box s={[3.6, 2.2, 3.6]} p={[-32, 4.9, -4]} m={potMat} />
      {/* bingkai logam hitam LCD */}
      <Box s={[66, 6.5, 25]} p={[5, 6.0, 0]} m={bezelMat} />
      {/* permukaan kaca layar */}
      <mesh position={[5, 9.3, 0]} rotation={[-Math.PI / 2, 0, 0]} material={mat}>
        <planeGeometry args={[59, 17]} />
      </mesh>
      {/* 4 pin header sisi kiri */}
      <MaleHeader pins={def.pins} />
    </group>
  );
}

// ── 7-Segment 4-Digit (TM1637) ──
// Posisi relatif tiap segmen (a..g) dalam satu digit 5.5 × 9 mm
const SEG_LAYOUT: [number, number, number, number][] = [
  [0, -4.1, 3.6, 0.75], // a (atas)
  [1.9, -2.05, 0.75, 3.6], // b (kanan atas)
  [1.9, 2.05, 0.75, 3.6], // c (kanan bawah)
  [0, 4.1, 3.6, 0.75], // d (bawah)
  [-1.9, 2.05, 0.75, 3.6], // e (kiri bawah)
  [-1.9, -2.05, 0.75, 3.6], // f (kiri atas)
  [0, 0, 3.6, 0.75], // g (tengah)
];
const DIGIT_X = [-9.6, -3.5, 3.5, 9.6];

export function Seg7Module({ part }: { part: PartInst }) {
  const def = CATALOG.seg7;
  const segRefs = useRef<(THREE.MeshStandardMaterial | null)[]>([]);
  const colonRef = useRef<THREE.MeshStandardMaterial | null>(null);

  const { pcbMat, housingMat, segMats, colonMat } = useMemo(() => {
    const mats: THREE.MeshStandardMaterial[] = [];
    for (let i = 0; i < 28; i++) {
      mats.push(
        new THREE.MeshStandardMaterial({
          color: '#2a1618',
          emissive: new THREE.Color('#ff2418'),
          emissiveIntensity: 0,
          roughness: 0.4,
        }),
      );
    }
    const cMat = new THREE.MeshStandardMaterial({
      color: '#2a1618',
      emissive: new THREE.Color('#ff2418'),
      emissiveIntensity: 0,
      roughness: 0.4,
    });
    const segLabels: SilkLabel[] = [
      { t: 'CLK', x: -16.1, z: -3.81, s: 1.15 },
      { t: 'DIO', x: -16.1, z: -1.27, s: 1.15 },
      { t: 'VCC', x: -16.1, z: 1.27, s: 1.15 },
      { t: 'GND', x: -16.1, z: 3.81, s: 1.15 },
      { t: 'TM1637', x: 2.5, z: 9.8, s: 1.35, align: 'center', a: 0.88 },
      { t: '4-DIGIT LED', x: 2.5, z: -9.8, s: 1.05, align: 'center', a: 0.78 },
    ];
    const segTex = pcbTexture('seg7', 42, 24, '#12408f', segLabels, (g, S, cx, cz) => {
      g.strokeStyle = 'rgba(242,245,243,0.9)';
      g.lineWidth = 0.16 * S;
      g.strokeRect(cx(-19.75), cz(-5.36), 3.1 * S, 10.72 * S);
      for (const [x, z] of [[-18.5, -9.5], [18.5, -9.5], [-18.5, 9.5], [18.5, 9.5]]) {
        drawHole(g, S, cx(x), cz(z));
      }
    });
    const pcbSide = std('#0d2f6b', 0.55);
    const pcbTop = new THREE.MeshStandardMaterial({ map: segTex, roughness: 0.52 });
    return {
      pcbMat: [pcbSide, pcbSide, pcbTop, pcbSide, pcbSide, pcbSide],
      housingMat: new THREE.MeshStandardMaterial({ color: '#14161a', roughness: 0.45 }),
      segMats: mats,
      colonMat: cMat,
    };
  }, []);

  useEffect(() => () => {
    pcbMat[0].dispose();
    pcbMat[2].dispose();
    housingMat.dispose();
    colonMat.dispose();
    segMats.forEach((m) => m.dispose());
  }, [pcbMat, housingMat, colonMat, segMats]);

  useFrame(() => {
    const o = live.parts[part.id];
    const on = !!o?.on;
    const digits: number[] = o?.digits ?? [0, 0, 0, 0];
    const bright = on ? Math.max(0.25, ((o?.bright ?? 7) / 8) * 2.4) : 0;
    for (let d = 0; d < 4; d++) {
      const mask = on ? (digits[d] ?? 0) : 0;
      for (let s = 0; s < 7; s++) {
        const m = segRefs.current[d * 7 + s] ?? segMats[d * 7 + s];
        const lit = (mask & (1 << s)) !== 0;
        m.emissiveIntensity = lit ? bright : 0;
        m.color.set(lit ? '#ff4a3d' : '#2a1618');
      }
    }
    const cLit = on && !!o?.colon;
    const cm = colonRef.current ?? colonMat;
    cm.emissiveIntensity = cLit ? bright : 0;
    cm.color.set(cLit ? '#ff4a3d' : '#2a1618');
  });

  return (
    <group>
      {/* PCB biru 42x24 */}
      <Box s={[42, 1.8, 24]} p={[0, 1.9, 0]} m={pcbMat} />
      {/* rumah LED 4-digit */}
      <Box s={[30, 5.8, 14]} p={[2.5, 5.7, 0]} m={housingMat} />
      {/* 4 digit × 7 segmen */}
      {DIGIT_X.map((dx, d) =>
        SEG_LAYOUT.map(([sx, sz, sw, sd], s) => {
          const idx = d * 7 + s;
          return (
            <mesh
              key={idx}
              position={[2.5 + dx + sx, 8.66, sz]}
              material={segMats[idx]}
              ref={(mesh) => {
                if (mesh) segRefs.current[idx] = segMats[idx];
              }}
            >
              <boxGeometry args={[sw, 0.25, sd]} />
            </mesh>
          );
        }),
      )}
      {/* titik dua tengah (colon) */}
      {[-1.5, 1.5].map((cz, k) => (
        <Cyl
          key={k}
          r={0.5}
          h={0.25}
          p={[2.5, 8.66, cz]}
          m={colonMat}
          cast={false}
          ref={(mesh) => {
            if (mesh) colonRef.current = colonMat;
          }}
        />
      ))}
      <MaleHeader pins={def.pins} />
    </group>
  );
}

// ── OLED SSD1306 128×64 I²C ──
function drawOled(
  g: CanvasRenderingContext2D,
  img: ImageData,
  on: boolean,
  invert: boolean,
  buf: Uint8Array | undefined,
) {
  const d = img.data;
  if (!on) {
    for (let i = 0; i < d.length; i += 4) {
      d[i] = 10;
      d[i + 1] = 13;
      d[i + 2] = 20;
      d[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    return;
  }

  const pageMode = buf && buf.length === 1024;
  const byteMode = buf && buf.length >= 128 * 64;
  for (let y = 0; y < 64; y++) {
    const pageOff = (y >> 3) * 128;
    const bitMask = 1 << (y & 7);
    const rowOff = y * 128;
    for (let x = 0; x < 128; x++) {
      let lit = false;
      if (pageMode) lit = (buf[pageOff + x] & bitMask) !== 0;
      else if (byteMode) lit = buf[rowOff + x] > 0;
      if (invert) lit = !lit;
      const idx = (rowOff + x) * 4;
      if (lit) {
        d[idx] = 165;
        d[idx + 1] = 243;
        d[idx + 2] = 252;
      } else {
        d[idx] = 10;
        d[idx + 1] = 13;
        d[idx + 2] = 20;
      }
      d[idx + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
}

export function OledModule({ part }: { part: PartInst }) {
  const def = CATALOG.oled;
  const { cv, ctx, img, tex, mat, pcbMat, glassMat } = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 64;
    const g = c.getContext('2d')!;
    const im = g.createImageData(128, 64);
    drawOled(g, im, false, false, undefined);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.magFilter = THREE.NearestFilter;
    t.minFilter = THREE.LinearFilter;
    const m = new THREE.MeshStandardMaterial({
      map: t,
      emissive: new THREE.Color('#a5f3fc'),
      emissiveMap: t,
      emissiveIntensity: 0,
      roughness: 0.25,
    });
    const oledLabels: SilkLabel[] = [
      { t: 'GND', x: -3.81, z: -12.8, s: 1.12, rot: -Math.PI / 2, align: 'right' },
      { t: 'VCC', x: -1.27, z: -12.8, s: 1.12, rot: -Math.PI / 2, align: 'right' },
      { t: 'SCL', x: 1.27, z: -12.8, s: 1.12, rot: -Math.PI / 2, align: 'right' },
      { t: 'SDA', x: 3.81, z: -12.8, s: 1.12, rot: -Math.PI / 2, align: 'right' },
      { t: 'OLED 128×64', x: 0, z: 13.8, s: 1.45, align: 'center', a: 0.9 },
      { t: 'SSD1306 · 0x3C', x: 0, z: 16.0, s: 1.0, align: 'center', a: 0.78 },
    ];
    const oledTex = pcbTexture('oled', 36, 36, '#12408f', oledLabels, (g, S, cx, cz) => {
      g.strokeStyle = 'rgba(242,245,243,0.9)';
      g.lineWidth = 0.16 * S;
      g.strokeRect(cx(-5.36), cz(-17.05), 10.72 * S, 3.1 * S);
      drawSilkBox(g, S, cx(0), cz(2), 28.6, 18.6);
      for (const [x, z] of [[-15.2, -15.2], [15.2, -15.2], [-15.2, 15.2], [15.2, 15.2]]) {
        drawHole(g, S, cx(x), cz(z));
      }
    });
    const pcbSide = std('#0d2f6b', 0.55);
    const pcbTop = new THREE.MeshStandardMaterial({ map: oledTex, roughness: 0.52 });
    return {
      cv: c,
      ctx: g,
      img: im,
      tex: t,
      mat: m,
      pcbMat: [pcbSide, pcbSide, pcbTop, pcbSide, pcbSide, pcbSide],
      glassMat: new THREE.MeshStandardMaterial({ color: '#090b10', roughness: 0.18, metalness: 0.2 }),
    };
  }, []);

  useEffect(() => () => {
    tex.dispose();
    mat.dispose();
    pcbMat[0].dispose();
    pcbMat[2].dispose();
    glassMat.dispose();
  }, [tex, mat, pcbMat, glassMat]);

  const prevFlags = useRef('');
  const prevBuf = useRef<Uint8Array>(new Uint8Array(1024));

  useFrame(() => {
    const o = live.parts[part.id];
    const on = !!o?.on;
    const invert = !!o?.invert;
    const buf = o?.buf as Uint8Array | undefined;
    const flags = `${on ? 1 : 0}|${invert ? 1 : 0}|${buf?.length ?? 0}`;
    let changed = flags !== prevFlags.current;
    if (!changed && on && buf) {
      const len = Math.min(buf.length, prevBuf.current.length);
      for (let i = 0; i < len; i++) {
        if (buf[i] !== prevBuf.current[i]) {
          changed = true;
          break;
        }
      }
    }
    if (changed) {
      prevFlags.current = flags;
      if (buf) {
        if (prevBuf.current.length !== buf.length) prevBuf.current = new Uint8Array(buf.length);
        prevBuf.current.set(buf);
      }
      drawOled(ctx, img, on, invert, buf);
      tex.needsUpdate = true;
      mat.emissiveIntensity = on ? 0.95 : 0;
    }
  });

  void cv;

  return (
    <group>
      {/* PCB biru 36×36 */}
      <Box s={[36, 1.6, 36]} p={[0, 1.8, 0]} m={pcbMat} />
      {/* 4 lubang baut sudut */}
      {[[-15.2, -15.2], [15.2, -15.2], [-15.2, 15.2], [15.2, 15.2]].map(([x, z], i) => (
        <group key={i} position={[x, 2.62, z]}>
          <Cyl r={1.8} h={0.08} m={MAT.gold} cast={false} seg={16} />
          <Cyl r={1.0} h={0.12} m={MAT.dark} cast={false} seg={16} />
        </group>
      ))}
      {/* panel kaca OLED hitam (28×18) */}
      <Box s={[28, 1.4, 18]} p={[0, 3.3, 2]} m={glassMat} />
      {/* area aktif 128×64 */}
      <mesh position={[0, 4.02, 2]} rotation={[-Math.PI / 2, 0, 0]} material={mat}>
        <planeGeometry args={[24.5, 12.25]} />
      </mesh>
      {/* 4 pin header atas */}
      <MaleHeader pins={def.pins} />
    </group>
  );
}
