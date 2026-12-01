// Tampilan 3D dunia "Radar pengawas" (logika cm → adegan mm ×10).
// Sumbu logika: x ke kanan, y ke depan → adegan: x, −z. Sudut servo θ memutar kepala sonar dengan rotation.y = θ.
// Halaman berpagar dengan gerbang di depan, peti-peti, penyusup yang mengendap, kipas sapuan + jejak titik radar.
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import type { WorldLogic } from '../../sim/world';
import { RadarWorld, RADAR_CFG } from '../../sim/worlds/radar';
import { Box, Cyl, MAT, std } from '../kit';
import type { WorldViewModule } from './types';

const S = 10;
const BEAM_Y = 160; // tinggi sonar dari tanah (mm)
const FENCE_R = RADAR_CFG.fenceR * S;
const SCREEN_R = RADAR_CFG.screen * S;
const CRATE_POOL = 6;
const BLIPS = 60;
const DEG = Math.PI / 180;

function useMaterials() {
  const m = useMemo(() => ({
    grass: std('#6f9a52', 1),
    gravel: std('#9c9380', 0.95),
    wood: std('#8a5a33', 0.8),
    stand: std('#2a2d33', 0.6),
    servo: std('#1c4fb8', 0.45),
    horn: std('#f2f2ee', 0.5),
    sonar: std('#134fa6', 0.5),
    crates: Array.from({ length: CRATE_POOL }, () => new THREE.MeshStandardMaterial({ color: '#c98b4a', roughness: 0.75, emissive: '#3cff7a', emissiveIntensity: 0 })),
    fan: new THREE.MeshBasicMaterial({ color: '#3cff7a', transparent: true, opacity: 0.06, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }),
    wedge: new THREE.MeshBasicMaterial({ color: '#3cff7a', transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }),
    ringLine: new THREE.MeshBasicMaterial({ color: '#3cff7a', transparent: true, opacity: 0.35, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }),
    beam: new THREE.MeshBasicMaterial({ color: '#58d2ff', transparent: true, opacity: 0.14, depthWrite: false, toneMapped: false }),
    blip: new THREE.MeshBasicMaterial({ color: '#9dffb8', transparent: true, opacity: 0.85, depthWrite: false, toneMapped: false }),
    skin: std('#c98d62', 0.7),
    hood: std('#22252b', 0.8),
    pants: std('#2f3a52', 0.8),
    shoe: std('#111', 0.9),
    mask: std('#0c0c0e', 0.6),
    lamp: new THREE.MeshStandardMaterial({ color: '#4a1508', emissive: '#ff3a10', emissiveIntensity: 0, transparent: true, opacity: 0.9, toneMapped: false }),
    ripple: new THREE.MeshBasicMaterial({ color: '#ffb020', transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }),
  }), []);
  useEffect(() => () => {
    for (const v of Object.values(m)) {
      if (Array.isArray(v)) v.forEach((x) => x.dispose());
      else (v as THREE.Material).dispose();
    }
  }, [m]);
  return m;
}
type M = ReturnType<typeof useMaterials>;

/** pagar kayu melingkar dengan celah gerbang di depan (sudut servo 55–125°) */
function Fence({ m }: { m: M }) {
  const [g0, g1] = RADAR_CFG.gate;
  const posts = useMemo(() => {
    const out: number[] = [];
    for (let a = 0; a < 360; a += 7) if (a < g0 - 1 || a > g1 + 1) out.push(a);
    out.push(g0, g1);
    return out;
  }, [g0, g1]);
  // busur pagar: dari gerbang kanan (g0) memutar ke belakang sampai gerbang kiri (g1)
  const arcLen = (360 - (g1 - g0)) * DEG;
  return (
    <group>
      {posts.map((a) => (
        <Box key={a} s={[a === g0 || a === g1 ? 90 : 50, a === g0 || a === g1 ? 700 : 520, a === g0 || a === g1 ? 90 : 50]} p={[Math.cos(a * DEG) * FENCE_R, (a === g0 || a === g1 ? 350 : 260), -Math.sin(a * DEG) * FENCE_R]} m={m.wood} />
      ))}
      {[180, 420].map((y) => (
        <mesh key={y} material={m.wood} position={[0, y, 0]} rotation={[-Math.PI / 2, 0, g1 * DEG]} castShadow>
          <torusGeometry args={[FENCE_R, 18, 6, 120, arcLen]} />
        </mesh>
      ))}
      {/* jalan setapak dari gerbang */}
      <mesh material={m.gravel} position={[0, 1.5, -FENCE_R * 0.75]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[700, FENCE_R * 1.1]} />
      </mesh>
    </group>
  );
}

/** turret radar: dudukan + servo + kepala sonar berputar mengikuti sudut servo nyata */
function Turret({ m, w }: { m: M; w: RadarWorld }) {
  const head = useRef<THREE.Group>(null!);
  const beam = useRef<THREE.Mesh>(null!);
  useFrame(() => {
    head.current.rotation.y = w.angle * DEG;
    const d = Math.min(w.distance, 250) * S;
    beam.current.scale.setScalar(d);
    beam.current.position.x = d / 2 + 30;
    m.beam.opacity = w.distance < RADAR_CFG.range ? 0.16 : 0.06;
  });
  return (
    <group>
      {/* dudukan */}
      <Cyl r={80} h={20} p={[0, 10, 0]} m={m.stand} seg={28} />
      <Box s={[40, 80, 40]} p={[0, 60, 0]} m={m.stand} />
      {/* SG90: badan biru + kuping dudukan */}
      <Box s={[26, 30, 50]} p={[0, 115, -8]} m={m.servo} />
      <Box s={[26, 4, 66]} p={[0, 122, -8]} m={m.servo} />
      <group ref={head} position={[0, BEAM_Y - 22, 0]}>
        <Cyl r={8} h={14} p={[0, 0, 0]} m={m.horn} seg={12} />
        <Box s={[70, 6, 14]} p={[0, 6, 0]} m={m.horn} />
        {/* papan HC-SR04 tegak menghadap +x */}
        <Box s={[4, 42, 90]} p={[12, 22, 0]} m={m.sonar} />
        {[-26, 26].map((z) => (
          <Cyl key={z} r={16} h={24} axis="x" p={[26, 22, z]} m={MAT.silver} seg={20} />
        ))}
        <mesh ref={beam} material={m.beam} position={[60, 22, 0]} rotation={[0, 0, Math.PI / 2]}>
          <coneGeometry args={[Math.tan(8 * DEG) * 1, 1, 20, 1, true]} />
        </mesh>
      </group>
    </group>
  );
}

/** kipas sapuan di tanah: busur jangkauan layar 100 cm, irisan sudut aktif, dan titik-titik pantulan yang memudar */
function SweepFan({ m, w }: { m: M; w: RadarWorld }) {
  const wedge = useRef<THREE.Mesh>(null!);
  const blips = useRef<THREE.InstancedMesh>(null!);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const life = useMemo(() => new Float32Array(BLIPS * 3), []); // x, z, umur
  const next = useRef(0);
  const last = useRef({ a: -1, d: -1 });
  useEffect(() => {
    for (let i = 0; i < BLIPS; i++) life[i * 3 + 2] = 99;
  }, [life]);
  useFrame((_, dt) => {
    const step = Math.min(dt, 0.05);
    wedge.current.rotation.z = (w.angle - 8) * DEG;
    // titik baru tiap kali sonar memantul dalam jangkauan layar
    const a = Math.round(w.angle);
    const d = w.distance;
    if (d <= RADAR_CFG.screen && (a !== last.current.a || Math.abs(d - last.current.d) > 2)) {
      const i = next.current;
      next.current = (i + 1) % BLIPS;
      life[i * 3] = Math.cos(a * DEG) * d * S;
      life[i * 3 + 1] = -Math.sin(a * DEG) * d * S;
      life[i * 3 + 2] = 0;
    }
    last.current.a = a;
    last.current.d = d;
    const im = blips.current;
    for (let i = 0; i < BLIPS; i++) {
      const age = (life[i * 3 + 2] += step);
      const k = age < 3 ? 1 - age / 3 : 0;
      dummy.position.set(life[i * 3], 3, life[i * 3 + 1]);
      dummy.scale.setScalar(k);
      dummy.updateMatrix();
      im.setMatrixAt(i, dummy.matrix);
    }
    im.instanceMatrix.needsUpdate = true;
  });
  return (
    <group>
      <mesh material={m.fan} position={[0, 2, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[SCREEN_R, 48, 0, Math.PI]} />
      </mesh>
      {[0.5, 1].map((k) => (
        <mesh key={k} material={m.ringLine} position={[0, 2.5, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[SCREEN_R * k - 6, SCREEN_R * k + 6, 64, 1, 0, Math.PI]} />
        </mesh>
      ))}
      <mesh material={m.ringLine} position={[0, 2.5, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[RADAR_CFG.alarm * S - 5, RADAR_CFG.alarm * S + 5, 48, 1, 0, Math.PI]} />
      </mesh>
      <mesh ref={wedge} material={m.wedge} position={[0, 3, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[SCREEN_R, 12, 0, 16 * DEG]} />
      </mesh>
      <instancedMesh ref={blips} args={[undefined, undefined, BLIPS]} material={m.blip} frustumCulled={false}>
        <cylinderGeometry args={[22, 22, 4, 12]} />
      </instancedMesh>
    </group>
  );
}

/** peti-peti: kumpulan tetap dipetakan ke daftar peti logika (berubah saat "Acak benda") */
function Crates({ m, w }: { m: M; w: RadarWorld }) {
  const refs = useRef<(THREE.Mesh | null)[]>([]);
  const colors = useRef<string[]>([]);
  useFrame(() => {
    for (let i = 0; i < CRATE_POOL; i++) {
      const g = refs.current[i];
      if (!g) continue;
      const c = w.crates[i];
      g.visible = !!c;
      if (!c) continue;
      const s = c.half * 2 * S;
      const h = c.half * 2.4 * S;
      g.position.set(c.x * S, h / 2, -c.y * S);
      g.scale.set(s, h, s);
      g.rotation.y = c.yaw;
      const mat = m.crates[i];
      if (colors.current[i] !== c.color) {
        colors.current[i] = c.color;
        mat.color.set(c.color);
      }
      // terkena berkas sonar pada sapuan ini → menyala hijau tipis
      const target = w.hit === i ? 0.9 : c.seen ? 0.25 : 0;
      mat.emissiveIntensity += (target - mat.emissiveIntensity) * 0.2;
    }
  });
  return (
    <>
      {m.crates.map((mat, i) => (
        <mesh key={i} ref={(el) => { refs.current[i] = el; }} material={mat} castShadow receiveShadow visible={false}>
          <boxGeometry args={[1, 1, 1]} />
        </mesh>
      ))}
    </>
  );
}

/** penyusup: badan sederhana berkerudung, kaki & lengan berayun saat berjalan */
function Intruder({ m, w }: { m: M; w: RadarWorld }) {
  const g = useRef<THREE.Group>(null!);
  const legL = useRef<THREE.Group>(null!);
  const legR = useRef<THREE.Group>(null!);
  const armL = useRef<THREE.Group>(null!);
  const armR = useRef<THREE.Group>(null!);
  const body = useRef<THREE.Group>(null!);
  useFrame(() => {
    const it = w.intruder;
    g.current.visible = !!it;
    if (!it) return;
    const a = it.deg * DEG;
    g.current.position.set(Math.cos(a) * it.r * S, 0, -Math.sin(a) * it.r * S);
    // wajah menghadap radar saat datang, membelakangi saat kabur
    const toward = it.state === 'datang';
    g.current.rotation.y = a + (toward ? Math.PI / 2 : -Math.PI / 2);
    const sneaking = toward && w.intruderGap() <= RADAR_CFG.sneakFrom;
    const sw = Math.sin(it.walk * Math.PI * 2 * (toward ? 1.4 : 1)) * (sneaking ? 0.35 : 0.6);
    legL.current.rotation.x = sw;
    legR.current.rotation.x = -sw;
    armL.current.rotation.x = -sw * 0.8;
    armR.current.rotation.x = sw * 0.8;
    // membungkuk saat mengendap
    body.current.rotation.x = sneaking ? 0.35 : 0;
    body.current.position.y = sneaking ? 820 : 880;
  });
  const leg = (ref: React.RefObject<THREE.Group>, x: number) => (
    <group ref={ref} position={[x, 860, 0]}>
      <Box s={[120, 820, 130]} p={[0, -410, 0]} m={m.pants} />
      <Box s={[130, 70, 220]} p={[0, -830, 40]} m={m.shoe} />
    </group>
  );
  const arm = (ref: React.RefObject<THREE.Group>, x: number) => (
    <group ref={ref} position={[x, 560, 0]}>
      <Box s={[90, 560, 100]} p={[0, -280, 0]} m={m.hood} />
      <Box s={[80, 90, 90]} p={[0, -600, 0]} m={m.skin} />
    </group>
  );
  return (
    <group ref={g} visible={false}>
      {/* penyusup menghadap −z lokal (rotation.y diatur agar menghadap/ membelakangi radar).
          Skala: lebar badan (360 mm) = diameter badan di logika dunia (2 × bodyR), agar pantulan sonar & gambar cocok. */}
      <group rotation={[0, Math.PI, 0]} scale={(2 * RADAR_CFG.bodyR * S) / 360}>
        {leg(legL, -80)}
        {leg(legR, 80)}
        <group ref={body} position={[0, 880, 0]}>
          <Box s={[360, 600, 200]} p={[0, 300, 0]} m={m.hood} />
          <mesh position={[0, 760, 0]} material={m.hood} castShadow>
            <sphereGeometry args={[130, 20, 16]} />
          </mesh>
          <Box s={[180, 70, 30]} p={[0, 770, 120]} m={m.mask} />
          <Box s={[140, 40, 20]} p={[0, 770, 134]} m={m.skin} />
          {arm(armL, -230)}
          {arm(armR, 230)}
        </group>
      </group>
    </group>
  );
}

/** lampu alarm berkedip + gelombang bunyi saat buzzer berbunyi (ditahan sebentar agar bip pendek terlihat) */
function AlarmLight({ m, w }: { m: M; w: RadarWorld }) {
  const ripple = useRef<THREE.Mesh>(null!);
  const hold = useRef(0);
  useFrame((st, dt) => {
    hold.current = w.alarm ? 0.35 : Math.max(0, hold.current - Math.min(dt, 0.05));
    const on = hold.current > 0;
    m.lamp.emissiveIntensity = on ? 3 + Math.sin(st.clock.elapsedTime * 30) : 0;
    const k = (st.clock.elapsedTime * 2.5) % 1;
    ripple.current.scale.setScalar(1 + k * 3);
    m.ripple.opacity = on ? 0.6 * (1 - k) : 0;
  });
  return (
    <group position={[-520, 0, 260]}>
      <Cyl r={22} h={500} p={[0, 250, 0]} m={m.stand} seg={12} />
      <Cyl r={70} h={40} p={[0, 520, 0]} m={m.stand} seg={20} />
      <mesh material={m.lamp} position={[0, 540, 0]}>
        <sphereGeometry args={[70, 20, 14, 0, Math.PI * 2, 0, Math.PI / 2]} />
      </mesh>
      <mesh ref={ripple} material={m.ripple} position={[0, 580, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[80, 100, 32]} />
      </mesh>
    </group>
  );
}

function View({ logic }: { logic: WorldLogic }) {
  const m = useMaterials();
  const w = logic as RadarWorld;
  return (
    <group>
      <mesh material={m.grass} position={[0, -1, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <circleGeometry args={[FENCE_R + 1800, 64]} />
      </mesh>
      <Fence m={m} />
      <Turret m={m} w={w} />
      <SweepFan m={m} w={w} />
      <Crates m={m} w={w} />
      <Intruder m={m} w={w} />
      <AlarmLight m={m} w={w} />
    </group>
  );
}

export const RADAR_VIEW: WorldViewModule = {
  cams: [
    { id: 'umum', label: 'Halaman', pos: [1400, 5200, 4600], target: [0, 200, -1000] },
    { id: 'radar', label: 'Dekat radar', pos: [300, 380, 600], target: [0, 130, -160] },
    { id: 'atas', label: 'Dari atas', pos: [0, 7400, 600], target: [0, 0, -900] },
  ],
  View,
};
