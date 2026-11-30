// Breadboard 280-titik (20 kolom a–e / f–j + rel daya +/− atas & bawah) dengan sorotan jalur terhubung.
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { BB, CATALOG, pinKey } from '../../lab/catalog';
import { useLab, type PartInst } from '../../lab/store';

const BODY_W = CATALOG.breadboard.size[0];
const BODY_D = CATALOG.breadboard.size[1];
const BODY_H = CATALOG.breadboard.height; // 8.5 mm

function breadboardTopTexture(): THREE.CanvasTexture {
  const S = 10; // px per mm
  const W = Math.round(BODY_W * S);
  const H = Math.round(BODY_D * S);
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const g = cv.getContext('2d')!;
  const cx = (x: number) => W / 2 + x * S;
  const cz = (z: number) => H / 2 + z * S;

  // dasar plastik ABS krem-putih
  g.fillStyle = '#f5f0e6';
  g.fillRect(0, 0, W, H);

  // tepi halus
  g.strokeStyle = 'rgba(29,35,80,0.14)';
  g.lineWidth = 2;
  g.strokeRect(1, 1, W - 2, H - 2);

  // garis rel daya (+ merah, - biru)
  const railLine = (z: number, color: string) => {
    g.strokeStyle = color;
    g.lineWidth = 0.45 * S;
    g.beginPath();
    g.moveTo(cx(-25.8), cz(z));
    g.lineTo(cx(25.8), cz(z));
    g.stroke();
  };
  railLine(-23.2, '#2b9be0');
  railLine(-17.45, '#ef4b4b');
  railLine(17.45, '#ef4b4b');
  railLine(23.2, '#2b9be0');

  // simbol + dan - di kedua ujung rel
  g.font = `700 ${2.1 * S}px monospace`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (const sx of [-26.6, 26.6]) {
    g.fillStyle = '#2b9be0';
    g.fillText('−', cx(sx), cz(-21.59));
    g.fillText('−', cx(sx), cz(21.59));
    g.fillStyle = '#ef4b4b';
    g.fillText('+', cx(sx), cz(-19.05));
    g.fillText('+', cx(sx), cz(19.05));
  }

  // alur tengah pemisah IC (DIP)
  g.fillStyle = '#e2dbd0';
  g.fillRect(0, cz(-1.55), W, 3.1 * S);
  g.strokeStyle = 'rgba(29,35,80,0.12)';
  g.lineWidth = 1;
  g.beginPath();
  g.moveTo(0, cz(-1.55));
  g.lineTo(W, cz(-1.55));
  g.moveTo(0, cz(1.55));
  g.lineTo(W, cz(1.55));
  g.stroke();

  // label kolom (1, 5, 10, 15, 20) & baris (a–j)
  g.fillStyle = '#5b6384';
  g.font = `700 ${1.45 * S}px monospace`;
  for (const col of [1, 5, 10, 15, 20]) {
    const x = BB.colX(col);
    g.fillText(String(col), cx(x), cz(-15.8));
    g.fillText(String(col), cx(x), cz(15.8));
  }
  const rowZ = [...BB.topRows, ...BB.botRows];
  const rowNames = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j'];
  for (let i = 0; i < rowNames.length; i++) {
    g.fillText(rowNames[i], cx(-26.8), cz(rowZ[i]));
    g.fillText(rowNames[i], cx(26.8), cz(rowZ[i]));
  }

  // gambar seluruh 280 lubang soket (bingkai plastik + inti logam gelap)
  const hole = (x: number, z: number) => {
    const px = cx(x);
    const pz = cz(z);
    const o = 0.62 * S;
    const inner = 0.38 * S;
    g.fillStyle = '#d6cfc2';
    g.fillRect(px - o, pz - o, o * 2, o * 2);
    g.fillStyle = '#181c28';
    g.fillRect(px - inner, pz - inner, inner * 2, inner * 2);
  };
  for (let c = 1; c <= BB.cols; c++) {
    const x = BB.colX(c);
    for (const z of BB.topRows) hole(x, z);
    for (const z of BB.botRows) hole(x, z);
    for (const z of BB.railsZ) hole(x, z);
  }

  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/** Hitung posisi & ukuran sorotan jalur terhubung untuk pin yang sedang disentuh/dipilih. */
function busHighlight(pinId: string): { x: number; z: number; w: number; d: number; color: string } | null {
  if (pinId.startsWith('TP')) return { x: 0, z: BB.railsZ[1], w: (BB.cols - 1) * 2.54 + 2.4, d: 2.3, color: '#ef4b4b' };
  if (pinId.startsWith('TN')) return { x: 0, z: BB.railsZ[0], w: (BB.cols - 1) * 2.54 + 2.4, d: 2.3, color: '#2b9be0' };
  if (pinId.startsWith('BP')) return { x: 0, z: BB.railsZ[2], w: (BB.cols - 1) * 2.54 + 2.4, d: 2.3, color: '#ef4b4b' };
  if (pinId.startsWith('BN')) return { x: 0, z: BB.railsZ[3], w: (BB.cols - 1) * 2.54 + 2.4, d: 2.3, color: '#2b9be0' };
  const m = /^(\d+)([a-j])$/.exec(pinId);
  if (!m) return null;
  const col = Number(m[1]);
  const row = m[2];
  const top = row <= 'e';
  const zMid = top ? (BB.topRows[0] + BB.topRows[4]) / 2 : (BB.botRows[0] + BB.botRows[4]) / 2;
  return { x: BB.colX(col), z: zMid, w: 2.2, d: 4 * 2.54 + 2.2, color: '#2fbf71' };
}

export function Breadboard({ part }: { part: PartInst }) {
  const activeKey = useLab((s) => {
    const prefix = `${part.id}.`;
    if (s.pending?.startsWith(prefix)) return s.pending.slice(prefix.length);
    if (s.hover?.startsWith(prefix)) return s.hover.slice(prefix.length);
    return null;
  });

  const mats = useMemo(() => {
    const tex = breadboardTopTexture();
    const side = new THREE.MeshStandardMaterial({ color: '#e6dfd3', roughness: 0.55, metalness: 0.02 });
    const top = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.52, metalness: 0.02 });
    return { tex, list: [side, side, top, side, side, side] };
  }, []);

  useEffect(() => () => {
    mats.tex.dispose();
    mats.list[0].dispose();
    mats.list[2].dispose();
  }, [mats]);

  const bus = activeKey ? busHighlight(activeKey) : null;
  // pastikan pinKey tetap dipakai agar tree-shaking tidak membuang utilitas
  void pinKey;

  return (
    <group>
      {/* badan utama breadboard */}
      <mesh position={[0, BODY_H / 2, 0]} material={mats.list} castShadow receiveShadow>
        <boxGeometry args={[BODY_W, BODY_H, BODY_D]} />
      </mesh>
      {/* tab pengunci samping khas breadboard */}
      <mesh position={[0, 1.5, -BODY_D / 2 - 0.8]} castShadow receiveShadow>
        <boxGeometry args={[8, 3, 1.6]} />
        <meshStandardMaterial color="#e6dfd3" roughness={0.55} />
      </mesh>
      <mesh position={[0, 1.5, BODY_D / 2 + 0.8]} castShadow receiveShadow>
        <boxGeometry args={[8, 3, 1.6]} />
        <meshStandardMaterial color="#e6dfd3" roughness={0.55} />
      </mesh>
      {/* sorotan jalur terhubung saat hover/pending */}
      {bus && (
        <mesh position={[bus.x, BODY_H + 0.12, bus.z]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={10}>
          <planeGeometry args={[bus.w, bus.d]} />
          <meshBasicMaterial color={bus.color} transparent opacity={0.34} depthWrite={false} />
        </mesh>
      )}
    </group>
  );
}
