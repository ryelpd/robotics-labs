// Tampilan 3D dunia "Perlintasan kereta" (skala diorama: logika cm → adegan mm ×10).
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import type { WorldLogic } from '../../sim/world';
import { KeretaWorld, RAIL } from '../../sim/worlds/kereta';
import { Box, Cyl, MAT, std } from '../kit';
import type { WorldViewModule } from './types';

const S = 10;
const ROAD_W = RAIL.roadHalf * 2 * S;
const TRACK_LEN = 2800;
const SLEEPERS = 56;
const CAR_POOL = 14;
const CAR_COLORS = ['#ef4444', '#2b9be0', '#2fbf71', '#ffc93c', '#7457f0', '#ff7a1a', '#f472b6'];

function useMaterials() {
  const m = useMemo(() => ({
    board: std('#7fa36b', 0.95),
    ballast: std('#8b8478', 1),
    sleeper: std('#5a3b24', 0.9),
    rail: std('#b9bec5', 0.3, 0.9),
    road: std('#3b3f46', 0.95),
    plank: std('#a1866a', 0.85),
    paint: std('#f4f1e8', 0.7),
    curb: std('#cfcac0', 0.8),
    tunnel: std('#6b6258', 0.9),
    hole: std('#0b0b0c', 1),
    red: std('#e11d2a', 0.5),
    white: std('#f4f4f0', 0.5),
    post: std('#2a2d33', 0.6),
    lampOff: new THREE.MeshStandardMaterial({ color: '#3b0d0d', emissive: '#ff2020', emissiveIntensity: 0, roughness: 0.3 }),
    sonar: std('#134fa6', 0.5),
    beam: new THREE.MeshBasicMaterial({ color: '#58d2ff', transparent: true, opacity: 0.12, depthWrite: false, toneMapped: false }),
    ring: new THREE.MeshBasicMaterial({ color: '#ffc93c', transparent: true, opacity: 0, depthWrite: false }),
    loco: std('#ff7a1a', 0.5),
    locoDark: std('#1d2350', 0.5),
    coach: std('#eef2f7', 0.45),
    stripe: std('#2b9be0', 0.45),
    window: std('#16202e', 0.2, 0.3),
    wheel: std('#18191b', 0.6),
    carGlass: std('#1b2a3a', 0.15, 0.3),
    cars: CAR_COLORS.map((c) => std(c, 0.45)),
    crashed: std('#4b4b4b', 0.8),
  }), []);
  useEffect(() => () => {
    for (const v of Object.values(m)) {
      if (Array.isArray(v)) v.forEach((x) => x.dispose());
      else (v as THREE.Material).dispose();
    }
  }, [m]);
  return m;
}

/** jalur rel + bantalan + terowongan di kedua ujung */
function Track({ m }: { m: ReturnType<typeof useMaterials> }) {
  const sleepers = useRef<THREE.InstancedMesh>(null!);
  useEffect(() => {
    const o = new THREE.Object3D();
    for (let i = 0; i < SLEEPERS; i++) {
      o.position.set(-TRACK_LEN / 2 + (i + 0.5) * (TRACK_LEN / SLEEPERS), 9, 0);
      o.updateMatrix();
      sleepers.current.setMatrixAt(i, o.matrix);
    }
    sleepers.current.instanceMatrix.needsUpdate = true;
  }, []);
  return (
    <group>
      <Box s={[TRACK_LEN, 8, 170]} p={[0, 4, 0]} m={m.ballast} />
      <instancedMesh ref={sleepers} args={[undefined, undefined, SLEEPERS]} material={m.sleeper} castShadow receiveShadow>
        <boxGeometry args={[24, 6, 130]} />
      </instancedMesh>
      {[-36, 36].map((z) => (
        <Box key={z} s={[TRACK_LEN, 10, 6]} p={[0, 17, z]} m={m.rail} />
      ))}
      {/* terowongan */}
      {[-1, 1].map((side) => (
        <group key={side} position={[side * (TRACK_LEN / 2 - 60), 0, 0]}>
          <Box s={[140, 260, 420]} p={[side * 40, 130, 0]} m={m.tunnel} />
          <Box s={[150, 140, 150]} p={[side * 30, 70, 0]} m={m.hole} cast={false} />
        </group>
      ))}
    </group>
  );
}

function Road({ m }: { m: ReturnType<typeof useMaterials> }) {
  const len = 3000;
  return (
    <group>
      <Box s={[ROAD_W, 4, len]} p={[0, 2, 0]} m={m.road} />
      {/* papan perlintasan di antara rel */}
      <Box s={[ROAD_W, 4, 110]} p={[0, 20, 0]} m={m.plank} />
      {/* marka tengah putus-putus */}
      {Array.from({ length: 24 }, (_, i) => -len / 2 + 60 + i * 125)
        .filter((z) => Math.abs(z) > 120)
        .map((z) => (
          <Box key={z} s={[4, 0.6, 60]} p={[0, 4.4, z]} m={m.paint} cast={false} />
        ))}
      {/* garis berhenti */}
      {[-1, 1].map((d) => (
        <Box key={d} s={[ROAD_W / 2, 0.6, 8]} p={[d * -ROAD_W / 4, 4.4, d * -RAIL.stopZ * S]} m={m.paint} cast={false} />
      ))}
      {/* trotoar */}
      {[-1, 1].map((sx) =>
        [-1, 1].map((sz) => (
          <Box key={`${sx}${sz}`} s={[24, 10, len / 2 - 110]} p={[sx * (ROAD_W / 2 + 12), 5, sz * (len / 4 + 55)]} m={m.curb} />
        )),
      )}
    </group>
  );
}

/** palang: tiang + lengan bergaris merah-putih berputar mengikuti sudut servo */
function Gate({ side, m, logic }: { side: 1 | -1; m: ReturnType<typeof useMaterials>; logic: KeretaWorld }) {
  const arm = useRef<THREE.Group>(null!);
  const ARM = ROAD_W + 40;
  useFrame(() => {
    // 90° = terbuka (tegak), 0° = tertutup (mendatar menutup jalan)
    const a = THREE.MathUtils.degToRad(Math.max(0, Math.min(90, logic.gate)));
    arm.current.rotation.z = side * a;
  });
  const px = -side * (ROAD_W / 2 + 26);
  return (
    <group position={[px, 0, side * -RAIL.gateZ * S]}>
      <Box s={[22, 60, 22]} p={[0, 30, 0]} m={m.post} />
      <group ref={arm} position={[0, 64, 0]}>
        {Array.from({ length: 6 }, (_, i) => (
          <Box
            key={i}
            s={[ARM / 6, 9, 7]}
            p={[side * (i + 0.5) * (ARM / 6), 0, 0]}
            m={i % 2 ? m.white : m.red}
          />
        ))}
      </group>
    </group>
  );
}

function SignalPost({ side, m, logic }: { side: 1 | -1; m: ReturnType<typeof useMaterials>; logic: KeretaWorld }) {
  const lamps = useRef<(THREE.Mesh | null)[]>([]);
  const mats = useMemo(() => [m.lampOff.clone(), m.lampOff.clone()], [m]);
  useEffect(() => () => mats.forEach((x) => x.dispose()), [mats]);
  useFrame((st) => {
    const on = logic.lamp > 0.5 || logic.bell;
    const alt = Math.floor(st.clock.elapsedTime * 2.5) % 2;
    mats[0].emissiveIntensity = on && alt === 0 ? 3.2 : 0;
    mats[1].emissiveIntensity = on && alt === 1 ? 3.2 : 0;
  });
  const px = side * (ROAD_W / 2 + 40);
  return (
    <group position={[px, 0, side * -(RAIL.gateZ * S + 40)]}>
      <Cyl r={5} h={150} p={[0, 75, 0]} m={m.post} seg={12} />
      <Box s={[70, 26, 10]} p={[0, 140, 0]} m={m.post} />
      {[-18, 18].map((x, i) => (
        <mesh key={x} ref={(el) => { lamps.current[i] = el; }} position={[x, 140, side * -6]} material={mats[i]}>
          <cylinderGeometry args={[9, 9, 4, 20]} />
        </mesh>
      ))}
      {/* tanda silang perlintasan */}
      <Box s={[90, 10, 3]} p={[0, 175, 0]} r={[0, 0, 0.6]} m={m.white} cast={false} />
      <Box s={[90, 10, 3]} p={[0, 175, 0]} r={[0, 0, -0.6]} m={m.white} cast={false} />
    </group>
  );
}

function SonarBox({ m, logic }: { m: ReturnType<typeof useMaterials>; logic: KeretaWorld }) {
  const beam = useRef<THREE.Mesh>(null!);
  const ring = useRef<THREE.Mesh>(null!);
  useFrame((st) => {
    const d = Math.min(logic.sonar, 150) * S;
    beam.current.visible = logic.sonar < RAIL.range;
    beam.current.scale.set(1, Math.max(10, d), 1);
    beam.current.position.x = -Math.max(10, d) / 2 - 8;
    const k = (st.clock.elapsedTime * 2) % 1;
    ring.current.scale.setScalar(1 + k * 3);
    m.ring.opacity = logic.bell ? 0.5 * (1 - k) : 0;
  });
  return (
    <group position={[RAIL.sensorX * S, 0, -125]}>
      <Box s={[14, 40, 14]} p={[0, 20, 0]} m={m.post} />
      <Box s={[6, 22, 46]} p={[0, 50, 0]} m={m.sonar} />
      {[-13, 13].map((z) => (
        <Cyl key={z} r={8} h={10} axis="x" p={[-6, 50, z]} m={MAT.silver} seg={20} />
      ))}
      <mesh ref={beam} material={m.beam} position={[-40, 50, 0]} rotation={[0, 0, Math.PI / 2]}>
        <coneGeometry args={[60, 1, 20, 1, true]} />
      </mesh>
      {/* bel */}
      <Cyl r={10} h={10} p={[0, 82, 0]} m={m.post} seg={18} />
      <mesh ref={ring} material={m.ring} position={[0, 90, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[10, 13, 24]} />
      </mesh>
    </group>
  );
}

function Train({ m, logic }: { m: ReturnType<typeof useMaterials>; logic: KeretaWorld }) {
  const g = useRef<THREE.Group>(null!);
  useFrame(() => {
    const tr = logic.train;
    g.current.visible = !!tr;
    if (tr) g.current.position.x = tr.front * S;
  });
  const units = [
    { len: 200, body: m.loco, nose: true },
    { len: 175, body: m.coach },
    { len: 175, body: m.coach },
  ];
  let x = 0;
  return (
    <group ref={g} visible={false}>
      {units.map((u, i) => {
        const cx = -x - u.len / 2;
        x += u.len + 5;
        return (
          <group key={i} position={[cx, 0, 0]}>
            <Box s={[u.len - 6, 76, 92]} p={[0, 70, 0]} m={u.body} />
            <Box s={[u.len - 6, 8, 93]} p={[0, 46, 0]} m={i === 0 ? m.locoDark : m.stripe} cast={false} />
            <Box s={[u.len - 30, 18, 94]} p={[0, 86, 0]} m={m.window} cast={false} />
            <Box s={[u.len - 10, 6, 96]} p={[0, 111, 0]} m={m.locoDark} />
            {u.nose && <Box s={[20, 50, 80]} p={[u.len / 2 - 2, 62, 0]} m={m.locoDark} />}
            {[-u.len / 2 + 34, u.len / 2 - 34].map((wx) => (
              <group key={wx}>
                <Cyl r={11} h={98} axis="z" p={[wx, 26, 0]} m={m.wheel} seg={16} />
              </group>
            ))}
          </group>
        );
      })}
    </group>
  );
}

/** mobil-mobil di jalan: kumpulan tetap, dipetakan ke daftar mobil logika tiap frame */
function Cars({ m, logic }: { m: ReturnType<typeof useMaterials>; logic: KeretaWorld }) {
  const refs = useRef<(THREE.Group | null)[]>([]);
  const bodies = useRef<(THREE.Mesh | null)[]>([]);
  useFrame(() => {
    const cars = logic.cars;
    for (let i = 0; i < CAR_POOL; i++) {
      const g = refs.current[i];
      if (!g) continue;
      const c = cars[i];
      g.visible = !!c;
      if (!c) continue;
      const lane = c.dir > 0 ? RAIL.laneX : -RAIL.laneX;
      g.position.set(lane * S, 0, c.z * S);
      g.rotation.y = c.dir > 0 ? -Math.PI / 2 : Math.PI / 2;
      g.rotation.x = c.crashed ? Math.min(0.5, c.crashed * 0.8) : 0;
      const body = bodies.current[i];
      if (body) body.material = c.crashed ? m.crashed : m.cars[c.id % m.cars.length];
    }
  });
  return (
    <>
      {Array.from({ length: CAR_POOL }, (_, i) => (
        <group key={i} ref={(el) => { refs.current[i] = el; }} visible={false}>
          <mesh ref={(el) => { bodies.current[i] = el; }} position={[0, 16, 0]} material={m.cars[0]} castShadow>
            <boxGeometry args={[RAIL.carLen * S, 16, 42]} />
          </mesh>
          <Box s={[40, 14, 36]} p={[-4, 31, 0]} m={m.carGlass} />
          {[-26, 26].map((x) => (
            <Cyl key={x} r={8} h={46} axis="z" p={[x, 8, 0]} m={m.wheel} seg={12} />
          ))}
        </group>
      ))}
    </>
  );
}

function View({ logic }: { logic: WorldLogic }) {
  const m = useMaterials();
  const w = logic as KeretaWorld;
  return (
    <group>
      <Box s={[3200, 6, 3200]} p={[0, -3, 0]} m={m.board} />
      <Road m={m} />
      <Track m={m} />
      <Gate side={1} m={m} logic={w} />
      <Gate side={-1} m={m} logic={w} />
      <SignalPost side={1} m={m} logic={w} />
      <SignalPost side={-1} m={m} logic={w} />
      <SonarBox m={m} logic={w} />
      <Train m={m} logic={w} />
      <Cars m={m} logic={w} />
    </group>
  );
}

export const KERETA_VIEW: WorldViewModule = {
  cams: [
    { id: 'umum', label: 'Umum', pos: [1500, 1300, 1900], target: [0, 0, 0] },
    { id: 'perlintasan', label: 'Perlintasan', pos: [520, 420, 720], target: [0, 40, 0] },
    { id: 'rel', label: 'Sepanjang rel', pos: [-1050, 220, 330], target: [0, 70, 0] },
  ],
  View,
};
