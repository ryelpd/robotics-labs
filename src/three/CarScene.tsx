// Mode Mobil: robot rakitan berjalan di dunia 3D (lintasan garis atau arena rintangan).
// Satuan dunia sim robot = cm; adegan 3D = mm (×10). Sumbu: sim x → adegan x, sim y → adegan −z.
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { useLab } from '../lab/store';
import { live } from '../sim/sim';
import { ARENA, robot, ROBOT_DIM, SENSOR_POS, TRACK } from '../sim/robot';
import { Box, Cyl, MAT, std } from './kit';
import { Battery, L298N } from './parts/Robot';
import { Esp32 } from './parts/Esp32';
import { Uno } from './parts/Uno';

const S = 10; // cm → mm
const WHEEL_R = ROBOT_DIM.wheelR * S;
const HALF_TRACK = (ROBOT_DIM.track * S) / 2;
const FIELD = ARENA.half * S;

/** pose robot di adegan */
function pose(out: { x: number; z: number; yaw: number }) {
  out.x = robot.x * S;
  out.z = -robot.y * S;
  out.yaw = robot.th;
  return out;
}

// ───────────── dunia ─────────────

function trackGeometry(): THREE.ShapeGeometry {
  const w = (TRACK.width * S) / 2;
  const rx = TRACK.rx * S;
  const ry = TRACK.ry * S;
  const outer = new THREE.Shape();
  outer.absellipse(0, 0, rx + w, ry + w, 0, Math.PI * 2, false, 0);
  const hole = new THREE.Path();
  hole.absellipse(0, 0, rx - w, ry - w, 0, Math.PI * 2, true, 0);
  outer.holes.push(hole);
  return new THREE.ShapeGeometry(outer, 96);
}

function fieldTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 1024;
  const g = c.getContext('2d')!;
  g.fillStyle = '#f4f1e8';
  g.fillRect(0, 0, 1024, 1024);
  // kisi 10 cm (garis tipis) & 50 cm (lebih tebal), dunia 220 cm
  const step = 1024 / 22;
  for (let i = 0; i <= 22; i++) {
    g.strokeStyle = i % 5 === 1 ? 'rgba(29,35,80,0.16)' : 'rgba(29,35,80,0.06)';
    g.lineWidth = i % 5 === 1 ? 2 : 1;
    g.beginPath();
    g.moveTo(i * step, 0);
    g.lineTo(i * step, 1024);
    g.moveTo(0, i * step);
    g.lineTo(1024, i * step);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function Trail() {
  const MAX = 900;
  const geo = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAX * 3), 3));
    g.setDrawRange(0, 0);
    return g;
  }, []);
  const mat = useMemo(() => new THREE.LineBasicMaterial({ color: '#2b9be0', transparent: true, opacity: 0.75 }), []);
  const line = useMemo(() => new THREE.Line(geo, mat), [geo, mat]);
  useEffect(() => () => {
    geo.dispose();
    mat.dispose();
  }, [geo, mat]);
  const lastLen = useRef(-1);
  useFrame(() => {
    const tr = robot.trail;
    if (tr.length === lastLen.current) return;
    lastLen.current = tr.length;
    const n = Math.min(MAX, tr.length / 2);
    const off = tr.length / 2 - n;
    const pos = geo.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < n; i++) {
      pos.setXYZ(i, tr[(off + i) * 2] * S, 1.2, -tr[(off + i) * 2 + 1] * S);
    }
    pos.needsUpdate = true;
    geo.setDrawRange(0, n);
    geo.computeBoundingSphere();
  });
  return <primitive object={line} />;
}

export function CarWorld() {
  const world = useLab((s) => s.car.world);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const mats = useMemo(() => {
    const tex = fieldTexture();
    return {
      field: new THREE.MeshStandardMaterial({ map: tex, roughness: 0.92 }),
      ground: std('#3d4a3f', 0.95),
      wall: std('#e8e2d2', 0.7),
      wallTop: std('#1d2350', 0.6),
      line: new THREE.MeshStandardMaterial({ color: '#141414', roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -2 }),
      crate: std('#ffc93c', 0.65),
      crateEdge: std('#e69500', 0.6),
      start: new THREE.MeshStandardMaterial({ color: '#2fbf71', roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -2 }),
    };
  }, []);
  const trackGeo = useMemo(trackGeometry, []);
  useEffect(() => () => {
    (mats.field.map as THREE.Texture).dispose();
    for (const m of Object.values(mats)) m.dispose();
    trackGeo.dispose();
  }, [mats, trackGeo]);

  // dunia lebih luas dari meja: perpanjang kabut & jarak pandang kamera selama Mode Mobil
  useEffect(() => {
    const fog = scene.fog as THREE.Fog | null;
    const prev = fog ? { near: fog.near, far: fog.far } : null;
    const prevFar = camera.far;
    if (fog) {
      fog.near = 3500;
      fog.far = 9000;
    }
    camera.far = 12000;
    camera.updateProjectionMatrix();
    return () => {
      if (fog && prev) {
        fog.near = prev.near;
        fog.far = prev.far;
      }
      camera.far = prevFar;
      camera.updateProjectionMatrix();
    };
  }, [scene, camera]);

  const wallH = 90;
  const wallT = 24;
  return (
    <group>
      {/* tanah luar & matras lapangan */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -3, 0]} material={mats.ground} receiveShadow>
        <planeGeometry args={[9000, 9000]} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]} material={mats.field} receiveShadow>
        <planeGeometry args={[FIELD * 2, FIELD * 2]} />
      </mesh>
      {/* pagar keliling */}
      {[
        { p: [0, wallH / 2, -FIELD - wallT / 2], s: [FIELD * 2 + wallT * 2, wallH, wallT] },
        { p: [0, wallH / 2, FIELD + wallT / 2], s: [FIELD * 2 + wallT * 2, wallH, wallT] },
        { p: [-FIELD - wallT / 2, wallH / 2, 0], s: [wallT, wallH, FIELD * 2] },
        { p: [FIELD + wallT / 2, wallH / 2, 0], s: [wallT, wallH, FIELD * 2] },
      ].map((w, i) => (
        <group key={i}>
          <Box s={w.s as [number, number, number]} p={w.p as [number, number, number]} m={mats.wall} />
          <Box
            s={[w.s[0] + 0.2, 4, w.s[2] + 0.2]}
            p={[w.p[0], wallH + 2, w.p[2]]}
            m={mats.wallTop}
            cast={false}
          />
        </group>
      ))}
      {world === 'track' && (
        <>
          <mesh geometry={trackGeo} material={mats.line} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.6, 0]} receiveShadow />
          {/* garis start */}
          <Box s={[16, 0.6, (TRACK.width + 10) * S]} p={[0, 0.9, TRACK.ry * S]} m={mats.start} cast={false} />
        </>
      )}
      {world === 'arena' &&
        ARENA.boxes.map((b, i) => (
          <group key={i} position={[b.x * S, 0, -b.y * S]}>
            <Box s={[b.w * S, 140, b.h * S]} p={[0, 70, 0]} m={mats.crate} />
            <Box s={[b.w * S + 2, 8, b.h * S + 2]} p={[0, 138, 0]} m={mats.crateEdge} cast={false} />
          </group>
        ))}
      <Trail />
      {/* matahari: bayangan menutupi seluruh lapangan */}
      <directionalLight
        position={[900, 2200, 700]}
        intensity={1.4}
        color="#fff6e6"
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-1500}
        shadow-camera-right={1500}
        shadow-camera-top={1500}
        shadow-camera-bottom={-1500}
        shadow-camera-near={100}
        shadow-camera-far={5000}
        shadow-bias={-0.0005}
      />
      <ambientLight intensity={0.35} />
    </group>
  );
}

// ───────────── mobil ─────────────

function Wheel({ side }: { side: 1 | -1 }) {
  const ref = useRef<THREE.Group>(null!);
  const ang = useRef(0);
  const mats = useMemo(() => ({ tire: std('#1b1b1d', 0.95), hub: std('#ffc93c', 0.5) }), []);
  useEffect(() => () => {
    mats.tire.dispose();
    mats.hub.dispose();
  }, [mats]);
  useFrame((_, dt) => {
    const v = side < 0 ? robot.vl : robot.vr; // cm/s
    ang.current += ((v * S) / WHEEL_R) * Math.min(dt, 0.05);
    ref.current.rotation.z = -ang.current;
  });
  return (
    <group position={[0, WHEEL_R, side * HALF_TRACK]}>
      <group ref={ref}>
        <Cyl r={WHEEL_R} h={24} axis="z" m={mats.tire} seg={36} />
        <Cyl r={WHEEL_R * 0.62} h={25} axis="z" m={mats.hub} seg={28} />
        {[0, 1, 2, 3, 4].map((k) => (
          <Box
            key={k}
            s={[4, WHEEL_R * 1.1, 25.4]}
            r={[0, 0, (k * Math.PI * 2) / 5]}
            m={MAT.dark}
            cast={false}
          />
        ))}
      </group>
    </group>
  );
}

function IrSensor({ side }: { side: 1 | -1 }) {
  const led = useMemo(
    () => new THREE.MeshStandardMaterial({ color: '#3b0d0d', emissive: '#ff3030', emissiveIntensity: 0 }),
    [],
  );
  useEffect(() => () => led.dispose(), [led]);
  useFrame(() => {
    const on = side < 0 ? robot.lineL : robot.lineR;
    led.emissiveIntensity = on ? 3 : 0;
  });
  // kiri robot = −z lokal
  return (
    <group position={[SENSOR_POS.irNose * S - 10, 0, -side * SENSOR_POS.irLat * S]}>
      <Box s={[30, 1.6, 14]} p={[0, 14, 0]} m={MAT.plasticMatte} />
      <Box s={[5, 6, 9]} p={[10, 9.5, 0]} m={MAT.dark} cast={false} />
      <Box s={[2, 1, 2]} p={[-8, 15.3, 4]} m={led} cast={false} />
      <Box s={[3, 26, 3]} p={[-14, 26, 0]} m={MAT.steel} cast={false} />
    </group>
  );
}

function Sonar() {
  const beam = useRef<THREE.Mesh>(null!);
  const mats = useMemo(() => ({
    board: std('#134fa6', 0.5),
    beam: new THREE.MeshBasicMaterial({ color: '#58d2ff', transparent: true, opacity: 0.08, depthWrite: false, toneMapped: false }),
  }), []);
  useEffect(() => () => {
    mats.board.dispose();
    mats.beam.dispose();
  }, [mats]);
  useFrame(() => {
    const d = Math.max(20, Math.min(robot.dist, 200)) * S;
    beam.current.scale.set(1, d, 1);
    beam.current.position.x = d / 2 + 8;
  });
  return (
    <group position={[SENSOR_POS.sonar * S + 18, 58, 0]}>
      <Box s={[3, 21, 45]} m={mats.board} />
      {[-13, 13].map((z) => (
        <Cyl key={z} r={8} h={12} axis="x" p={[7, 0, z]} m={MAT.silver} seg={24} />
      ))}
      <mesh ref={beam} material={mats.beam} rotation={[0, 0, -Math.PI / 2]}>
        <coneGeometry args={[120, 1, 24, 1, true]} />
      </mesh>
    </group>
  );
}

/** mobil rakitan: sasis + komponen yang ada di meja (papan, driver, baterai, sensor) */
export function CarModel() {
  const group = useRef<THREE.Group>(null!);
  const p = useRef({ x: 0, z: 0, yaw: 0 });
  const parts = useLab((s) => s.parts);
  const list = Object.values(parts);
  const board = list.find((x) => x.type === 'uno' || x.type === 'esp32');
  const driver = list.find((x) => x.type === 'l298n');
  const hasBattery = list.some((x) => x.type === 'battery');
  const hasSonar = list.some((x) => x.type === 'ultrasonic');
  const irCount = list.filter((x) => x.type === 'ir').length;
  const buzzer = list.find((x) => x.type === 'buzzer');
  const mats = useMemo(() => ({
    plate: new THREE.MeshStandardMaterial({ color: '#cfe9ff', roughness: 0.15, metalness: 0.05, transparent: true, opacity: 0.55 }),
    plateEdge: std('#7fb6e6', 0.3),
    brass: std('#c9a24b', 0.35, 0.9),
    gear: std('#f2c200', 0.5),
    motor: std('#b4b8bd', 0.34, 0.95),
    buzz: std('#16181c', 0.5),
    hit: new THREE.MeshBasicMaterial({ color: '#ef4b4b', transparent: true, opacity: 0, depthWrite: false }),
  }), []);
  useEffect(() => () => {
    for (const m of Object.values(mats)) m.dispose();
  }, [mats]);
  const flash = useRef<THREE.Mesh>(null!);

  useFrame(() => {
    pose(p.current);
    group.current.position.set(p.current.x, 0, p.current.z);
    group.current.rotation.y = p.current.yaw;
    mats.hit.opacity = robot.hit ? 0.22 : Math.max(0, mats.hit.opacity - 0.02);
  });

  const lowY = 44;
  const upY = 92;
  return (
    <group ref={group}>
      {/* roda & gearbox kuning */}
      <Wheel side={-1} />
      <Wheel side={1} />
      {[-1, 1].map((side) => (
        <group key={side} position={[0, WHEEL_R, side * (HALF_TRACK - 30)]}>
          <Box s={[36, 22, 19]} m={mats.gear} />
          <Cyl r={10} h={26} axis="x" p={[-30, 0, 0]} m={mats.motor} seg={24} />
        </group>
      ))}
      {/* roda bebas belakang */}
      <Cyl r={6} h={14} p={[-88, 22, 0]} m={MAT.steel} seg={16} />
      <mesh position={[-88, 9, 0]} material={MAT.steel} castShadow>
        <sphereGeometry args={[9, 16, 12]} />
      </mesh>
      {/* sasis akrilik dua tingkat */}
      <Box s={[215, 3, 104]} p={[0, lowY, 0]} m={mats.plate} />
      <Box s={[160, 3, 96]} p={[-8, upY, 0]} m={mats.plate} />
      {[[-80, -40], [-80, 40], [60, -40], [60, 40]].map(([x, z]) => (
        <Cyl key={`${x}${z}`} r={2.6} h={upY - lowY} p={[x, (lowY + upY) / 2, z]} m={mats.brass} seg={10} />
      ))}
      {/* baterai (bawah, belakang) & driver motor (bawah, depan) */}
      {hasBattery && (
        <group position={[-52, lowY + 1.5, 0]} rotation={[0, Math.PI / 2, 0]} scale={0.82}>
          <Battery />
        </group>
      )}
      {driver && (
        <group position={[48, lowY + 1.5, 0]} rotation={[0, -Math.PI / 2, 0]}>
          <L298N part={driver} />
        </group>
      )}
      {/* otak robot di tingkat atas */}
      {board && (
        <group position={[-12, upY + 1.5, 0]} rotation={[0, Math.PI / 2, 0]}>
          {board.type === 'uno' ? <Uno /> : <Esp32 />}
        </group>
      )}
      {buzzer && (
        <group position={[50, upY + 1.5, -30]}>
          <Cyl r={6} h={8} p={[0, 4, 0]} m={mats.buzz} seg={20} />
          <BuzzRing id={buzzer.id} />
        </group>
      )}
      {hasSonar && <Sonar />}
      {irCount > 0 && <IrSensor side={-1} />}
      {irCount > 1 && <IrSensor side={1} />}
      {/* kilat merah saat menabrak */}
      <mesh ref={flash} material={mats.hit} position={[0, 60, 0]}>
        <sphereGeometry args={[130, 20, 14]} />
      </mesh>
    </group>
  );
}

function BuzzRing({ id }: { id: string }) {
  const ref = useRef<THREE.Mesh>(null!);
  const mat = useMemo(() => new THREE.MeshBasicMaterial({ color: '#ffc93c', transparent: true, opacity: 0, depthWrite: false }), []);
  useEffect(() => () => mat.dispose(), [mat]);
  useFrame((st) => {
    const o = live.parts[id];
    const on = (o?.vol ?? 0) > 0;
    const k = (st.clock.elapsedTime * 2.5) % 1;
    ref.current.scale.setScalar(1 + k * 2.5);
    mat.opacity = on ? 0.5 * (1 - k) : 0;
  });
  return (
    <mesh ref={ref} material={mat} position={[0, 9, 0]} rotation={[-Math.PI / 2, 0, 0]}>
      <ringGeometry args={[7, 9, 24]} />
    </mesh>
  );
}

// ───────────── kamera ─────────────

export function CarCamera() {
  const camera = useThree((s) => s.camera);
  const cam = useLab((s) => s.car.cam);
  const p = useRef({ x: 0, z: 0, yaw: 0 });
  const yawS = useRef<number | null>(null);
  const look = useRef(new THREE.Vector3());
  const want = useRef(new THREE.Vector3());
  const first = useRef(true);
  useEffect(() => {
    first.current = true;
  }, [cam]);

  useFrame((_, dt) => {
    pose(p.current);
    const k = first.current ? 1 : 1 - Math.exp(-dt * (cam === 'top' ? 3 : 4));
    if (cam === 'top') {
      want.current.set(0, 4300, 40);
      look.current.set(0, 0, 0);
    } else {
      // kamera kejar: belok perlahan mengikuti arah mobil
      if (yawS.current === null || first.current) yawS.current = p.current.yaw;
      let d = p.current.yaw - yawS.current;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      yawS.current += d * (1 - Math.exp(-dt * 2.5));
      const fx = Math.cos(yawS.current);
      const fz = -Math.sin(yawS.current);
      // cukup jauh agar mobil & jalur di depannya terlihat di antara panel samping
      want.current.set(p.current.x - fx * 950, 560, p.current.z - fz * 950);
      look.current.set(p.current.x + fx * 260, 40, p.current.z + fz * 260);
    }
    camera.position.lerp(want.current, k);
    if (first.current) camera.position.copy(want.current);
    camera.lookAt(look.current);
    first.current = false;
  });
  return null;
}
