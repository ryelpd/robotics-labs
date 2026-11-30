// Komponen robotika: HC-SR04, servo SG90, motor TT + roda, driver L298N, kotak baterai.
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { Html, RoundedBox } from '@react-three/drei';
import { CATALOG, L298 } from '../../lab/catalog';
import { rotXZ } from '../../lab/geometry';
import { useLab, type PartInst } from '../../lab/store';
import { robot } from '../../sim/robot';
import { live, sim } from '../../sim/sim';
import { Box, Cyl, MAT, MaleHeader, std, useGrab, useHtmlPortal, type V3 } from '../kit';
import { batteryTexture, hubTexture, labelTexture, meshTexture, pcbTexture, treadTexture, type SilkLabel } from '../textures';

/** kabel tipis mengikuti titik-titik (koordinat lokal) */
function Lead({ pts, m, r = 0.6 }: { pts: V3[]; m: THREE.Material; r?: number }) {
  const curve = useMemo(
    () => new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)), false, 'centripetal'),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [JSON.stringify(pts)],
  );
  return (
    <mesh material={m} castShadow>
      <tubeGeometry args={[curve, 24, r, 6, false]} />
    </mesh>
  );
}

// ───────────── HC-SR04 ─────────────

const SONAR_FRONT = 12.8;
const BLOCK_HALF = 9;
const VIS_MAX_CM = 60;
const MM_PER_CM = 4;

export function Ultrasonic({ part }: { part: PartInst }) {
  const id = part.id;
  const block = useRef<THREE.Group>(null!);
  const beam = useRef<THREE.Mesh>(null!);
  const tag = useRef<HTMLDivElement>(null);
  const arcs = useRef<(THREE.Mesh | null)[]>([]);
  const grabOff = useRef(0);
  const portal = useHtmlPortal();

  const mats = useMemo(() => {
    const labels: SilkLabel[] = [
      { t: 'HC-SR04', x: 0, z: -8.2, s: 1.7, align: 'center' },
      { t: 'T', x: -13, z: 8.6, s: 1.5, align: 'center' },
      { t: 'R', x: 13, z: 8.6, s: 1.5, align: 'center' },
      { t: 'Vcc Trig Echo Gnd', x: 0, z: 8.7, s: 1.05, align: 'center', a: 0.85 },
    ];
    const tex = pcbTexture('sonar', 45.5, 20.5, '#134fa6', labels);
    const side = std('#0d3a7d', 0.55);
    const front = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5 });
    const face = new THREE.MeshStandardMaterial({ map: meshTexture(), roughness: 0.45, metalness: 0.55 });
    return {
      pcb: [side, side, side, side, front, side],
      can: [MAT.silver, face, MAT.silver],
      beam: new THREE.MeshBasicMaterial({ color: '#58d2ff', transparent: true, opacity: 0.09, depthWrite: false, toneMapped: false }),
      arc: [0, 1, 2].map(
        () => new THREE.MeshBasicMaterial({
          color: '#7fe0ff', transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
        }),
      ),
    };
  }, []);

  useEffect(() => () => {
    mats.pcb[0].dispose();
    mats.pcb[4].dispose();
    mats.can[1].dispose();
    mats.beam.dispose();
    mats.arc.forEach((m) => m.dispose());
  }, [mats]);

  const grab = useGrab({
    cursor: 'ew-resize',
    start: (e) => {
      const p = useLab.getState().parts[id];
      if (!p) return;
      const hit = e.ray.intersectPlane(PLANE, TMP);
      const lz = hit ? rotXZ(hit.x - p.x, hit.z - p.z, -p.rot)[1] : 0;
      grabOff.current = lz - block.current.position.z;
    },
    move: (e) => {
      const s = useLab.getState();
      const p = s.parts[id];
      if (!p || (robot.arena && sim.motors())) return;
      const hit = e.ray.intersectPlane(PLANE, TMP);
      if (!hit) return;
      const lz = rotXZ(hit.x - p.x, hit.z - p.z, -p.rot)[1] - grabOff.current;
      const cm = (lz - SONAR_FRONT - BLOCK_HALF) / MM_PER_CM;
      s.setProp(id, 'distance', Math.round(Math.max(2, Math.min(VIS_MAX_CM, cm)) * 2) / 2);
    },
  });

  useFrame(() => {
    const o = live.parts[id];
    const controlled = robot.arena && !!sim.motors();
    const d = controlled ? robot.dist : +part.props.distance || 0;
    const vis = Math.max(2, Math.min(VIS_MAX_CM, d)) * MM_PER_CM;
    const z = SONAR_FRONT + vis + BLOCK_HALF;
    block.current.position.z += (z - block.current.position.z) * 0.35;
    const on = (o?.on ?? 0) > 0;
    beam.current.visible = on;
    beam.current.scale.set(26, vis, 1);
    beam.current.position.z = SONAR_FRONT + vis / 2;
    if (tag.current) {
      const txt = `${d >= 100 ? Math.round(d) : Math.round(d * 10) / 10} cm${d > VIS_MAX_CM ? ' ⋯' : ''}`;
      if (tag.current.textContent !== txt) tag.current.textContent = txt;
    }
    // gelombang ping
    const t = performance.now() - (live.pings[id] ?? -1e9);
    for (let i = 0; i < 3; i++) {
      const m = arcs.current[i];
      if (!m) continue;
      const k = (t - i * 45) / 300;
      const show = on && k >= 0 && k < 1;
      m.visible = show;
      if (!show) continue;
      const r = 6 + k * vis;
      m.scale.setScalar(r / 10);
      mats.arc[i].opacity = (1 - k) * 0.7;
    }
  });

  const pins = CATALOG.ultrasonic.pins;
  return (
    <group>
      <Box s={[50, 2.5, 16]} p={[0, 1.25, 1]} m={MAT.acrylic} />
      <Box s={[2.4, 9, 5]} p={[-24.2, 7, 0.2]} m={MAT.acrylic} />
      <Box s={[2.4, 9, 5]} p={[24.2, 7, 0.2]} m={MAT.acrylic} />
      <Box s={[45.5, 20.5, 1.6]} p={[0, 12.75, 0]} m={mats.pcb} />
      {[-13, 13].map((x) => (
        <group key={x}>
          <Cyl r={8} h={12} axis="z" p={[x, 12.75, 6.8]} m={mats.can} seg={40} />
          <Cyl r={8.35} h={1.2} axis="z" p={[x, 12.75, 1.5]} m={MAT.steel} seg={40} cast={false} />
        </group>
      ))}
      <Box s={[10, 3.6, 3.2]} p={[0, 20.4, 2.4]} m={MAT.silver} />
      <Box s={[8.5, 4.5, 1.4]} p={[-12, 14, -1.5]} m={MAT.chip} cast={false} />
      <Box s={[8.5, 4.5, 1.4]} p={[12, 14, -1.5]} m={MAT.chip} cast={false} />
      <Box s={[6, 4.5, 1.4]} p={[0, 17, -1.5]} m={MAT.chip} cast={false} />
      {/* header siku */}
      <Box s={[10.4, 2.5, 2.5]} p={[0, 4.6, -2.2]} m={MAT.plastic} />
      {pins.map((p) => (
        <Box key={p.id} s={[0.64, 0.64, 9.6]} p={[p.x, 4.6, -6.9]} m={MAT.gold} cast={false} />
      ))}
      {/* berkas ukur + gelombang */}
      <mesh ref={beam} material={mats.beam} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.35, 40]} visible={false}>
        <planeGeometry args={[1, 1]} />
      </mesh>
      {mats.arc.map((m, i) => (
        <mesh
          key={i}
          ref={(el) => { arcs.current[i] = el; }}
          material={m}
          position={[0, 12.75, SONAR_FRONT]}
          rotation={[-Math.PI / 2, 0, 0]}
          visible={false}
        >
          <ringGeometry args={[9.4, 10, 28, 1, Math.PI * 1.5 - 0.42, 0.84]} />
        </mesh>
      ))}
      {/* balok penghalang yang bisa diseret */}
      <group ref={block} position={[0, 0, SONAR_FRONT + 100]}>
        <group {...grab}>
          <RoundedBox args={[46, 40, 18]} radius={1.2} smoothness={2} position={[0, 20, 0]} material={MAT.wood} castShadow receiveShadow />
        </group>
        <Html portal={portal} position={[0, 48, 0]} center zIndexRange={[12, 0]} style={{ pointerEvents: 'none' }}>
          <div ref={tag} className="tag tag-dist" />
        </Html>
      </group>
    </group>
  );
}

const PLANE = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const TMP = new THREE.Vector3();

// ───────────── Servo SG90 ─────────────

let hornGeo: THREE.ExtrudeGeometry | null = null;
function hornGeometry() {
  if (hornGeo) return hornGeo;
  const s = new THREE.Shape();
  s.moveTo(0, -2.8);
  s.lineTo(16, -1.9);
  s.absarc(16, 0, 1.9, -Math.PI / 2, Math.PI / 2, false);
  s.lineTo(0, 2.8);
  s.absarc(0, 0, 2.8, Math.PI / 2, (Math.PI * 3) / 2, false);
  hornGeo = new THREE.ExtrudeGeometry(s, { depth: 1.4, bevelEnabled: false, curveSegments: 10 });
  return hornGeo;
}

export function Servo({ part }: { part: PartInst }) {
  const kind = (part.props.kind as string) || 'arm';
  const isMg = kind === 'mg996r';
  const horn = useRef<THREE.Group>(null!);
  const mats = useMemo(
    () => ({
      blue: std('#1f5cd4', 0.32, 0.05),
      darkBody: std('#22262e', 0.42, 0.12),
      red: std('#ef3b2d', 0.4, 0.05),
      orange: std('#ff7a1a', 0.4, 0.05),
      labelSg: new THREE.MeshStandardMaterial({
        map: labelTexture('sg90', ['SG90', 'MICRO SERVO 9g'], 14, 9, '#f3f3ee', '#1c3f9c'), roughness: 0.6,
      }),
      labelMg: new THREE.MeshStandardMaterial({
        map: labelTexture('mg996r', ['MG996R', 'HIGH TORQUE'], 14, 9, '#1f232a', '#e6c245'), roughness: 0.55,
      }),
    }),
    [],
  );
  useEffect(() => () => {
    mats.blue.dispose();
    mats.darkBody.dispose();
    mats.red.dispose();
    mats.orange.dispose();
    mats.labelSg.dispose();
    mats.labelMg.dispose();
  }, [mats]);
  const bodyMat = isMg ? mats.darkBody : mats.blue;
  useFrame(() => {
    const a = live.parts[part.id]?.angle ?? 90;
    horn.current.rotation.y = ((a - 90) * Math.PI) / 180;
  });
  const SX = -5.4;
  return (
    <group>
      <RoundedBox args={[22.6, 22.7, 12.2]} radius={0.9} smoothness={3} position={[0, 11.35, 0]} material={bodyMat} castShadow receiveShadow />
      <Box s={[32.4, 2.4, 12.2]} p={[0, 17, 0]} m={bodyMat} />
      <Cyl r={5.9} h={4.4} p={[SX, 24.9, 0]} m={bodyMat} seg={32} />
      <Cyl r={2.7} h={4.4} p={[1.4, 24.9, 0]} m={bodyMat} />
      <Box s={[6.6, 4.4, 5.4]} p={[-2, 24.9, 0]} m={bodyMat} cast={false} />
      <Cyl r={2.35} h={3.4} p={[SX, 28.6, 0]} m={isMg ? MAT.gold : MAT.white} />
      {[-14, 14].map((x) => (
        <Cyl key={x} r={1.1} h={2.5} p={[x, 17, 0]} m={MAT.dark} cast={false} />
      ))}
      <mesh material={isMg ? mats.labelMg : mats.labelSg} position={[1.5, 9.5, 6.12]}>
        <planeGeometry args={[14, 9]} />
      </mesh>
      {/* lengan / horn sesuai jenis servo */}
      <group ref={horn} position={[SX, 30, 0]}>
        <Cyl r={3.6} h={2.4} p={[0, 0.2, 0]} m={isMg ? MAT.dark : MAT.white} />
        {(kind === 'arm' || isMg) && (
          <>
            <mesh geometry={hornGeometry()} material={isMg ? MAT.dark : MAT.white} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.6, 0]} castShadow />
            {isMg && <mesh geometry={hornGeometry()} material={MAT.dark} rotation={[-Math.PI / 2, 0, Math.PI]} position={[0, 0.6, 0]} castShadow />}
            {[5.5, 8, 10.5, 13, 15.5].map((x) => (
              <Cyl key={x} r={0.5} h={1.5} p={[x, 1.32, 0]} m={isMg ? MAT.steel : MAT.dark} cast={false} seg={10} />
            ))}
          </>
        )}
        {kind === 'cross' && (
          <>
            {[0, Math.PI / 2, Math.PI, -Math.PI / 2].map((ang) => (
              <group key={ang} rotation={[0, ang, 0]}>
                <mesh geometry={hornGeometry()} material={MAT.white} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.6, 0]} castShadow />
                {[5.5, 8, 10.5, 13, 15.5].map((x) => (
                  <Cyl key={x} r={0.5} h={1.5} p={[x, 1.32, 0]} m={MAT.dark} cast={false} seg={10} />
                ))}
              </group>
            ))}
            <Cyl r={0.75} h={1.55} p={[15.5, 1.32, 0]} m={mats.orange} cast={false} seg={12} />
          </>
        )}
        {kind === 'disc' && (
          <>
            <Cyl r={10.5} h={1.5} p={[0, 1.25, 0]} m={MAT.white} seg={32} />
            <Box s={[7, 0.3, 1.6]} p={[5, 2.05, 0]} m={mats.orange} cast={false} />
          </>
        )}
        {kind === 'gate' && (
          <>
            <Box s={[42, 1.6, 3.6]} p={[18, 1.3, 0]} m={MAT.white} />
            {[6, 16, 26, 36].map((gx) => (
              <Box key={gx} s={[4.6, 1.72, 3.7]} p={[gx, 1.3, 0]} m={mats.red} cast={false} />
            ))}
          </>
        )}
        <Cyl r={1.5} h={0.8} p={[0, 1.9, 0]} m={MAT.steel} cast={false} />
      </group>
      {/* kabel tiga warna + konektor */}
      <Lead m={MAT.wireOrange} pts={[[11.3, 3.2, -1.2], [17, 1.6, 0.3], [26, 0.9, 5.4], [35.2, 1.5, 7.46]]} />
      <Lead m={MAT.wireRed} pts={[[11.3, 3.2, 0], [17, 1.6, 1.5], [26, 0.9, 7.4], [35.2, 1.5, 10]]} />
      <Lead m={MAT.wireBrown} pts={[[11.3, 3.2, 1.2], [17, 1.6, 2.7], [26, 0.9, 9.4], [35.2, 1.5, 12.54]]} />
      <Box s={[14, 2.6, 7.8]} p={[42, 1.5, 10]} m={MAT.plastic} />
      {[7.46, 10, 12.54].map((z) => (
        <Box key={z} s={[0.1, 1.3, 1.3]} p={[49.02, 1.5, z]} m={MAT.dark} cast={false} />
      ))}
    </group>
  );
}

// ───────────── Motor TT + roda ─────────────

let tireGeo: THREE.LatheGeometry | null = null;
function tireGeometry() {
  if (tireGeo) return tireGeo;
  const pts = [
    new THREE.Vector2(21.5, -13), new THREE.Vector2(29.5, -13), new THREE.Vector2(32.5, -10.5),
    new THREE.Vector2(32.5, 10.5), new THREE.Vector2(29.5, 13), new THREE.Vector2(21.5, 13),
  ];
  tireGeo = new THREE.LatheGeometry(pts, 48);
  return tireGeo;
}

const AXLE_X = -14;
const AXLE_Y = 36;

export function Motor({ part }: { part: PartInst }) {
  const wheel = useRef<THREE.Group>(null!);
  const side = part.props.flip ? -1 : 1;
  const mats = useMemo(() => {
    const hubFace = new THREE.MeshStandardMaterial({ map: hubTexture(), roughness: 0.5 });
    return {
      tire: new THREE.MeshStandardMaterial({ map: treadTexture(), roughness: 0.95, color: '#bdbdbd' }),
      hub: [MAT.yellow, hubFace, hubFace],
      can: std('#b4b8bd', 0.34, 0.95),
      end: std('#e9e7df', 0.55),
    };
  }, []);
  useEffect(() => () => {
    mats.tire.dispose();
    mats.hub[1].dispose();
    mats.can.dispose();
    mats.end.dispose();
  }, [mats]);
  useFrame(() => {
    wheel.current.rotation.z = -(live.parts[part.id]?.angle ?? 0);
  });
  const pins = CATALOG.motor.pins;
  return (
    <group>
      {/* dudukan */}
      <Box s={[100, 2, 30]} p={[3, 1, 0]} m={MAT.acrylic} />
      <Box s={[40, 22.75, 15]} p={[-3, 13.4, 0]} m={MAT.acrylic} />
      {/* gearbox kuning */}
      <RoundedBox args={[37, 22.5, 18.8]} radius={1.2} smoothness={3} position={[-3.5, AXLE_Y, 0]} material={MAT.yellow} castShadow receiveShadow />
      <Cyl r={11.25} h={18.8} axis="z" p={[-22, AXLE_Y, 0]} m={MAT.yellow} seg={32} />
      <Cyl r={1.5} h={19.2} axis="z" p={[-26, AXLE_Y + 5.5, 0]} m={MAT.dark} cast={false} />
      <Cyl r={1.5} h={19.2} axis="z" p={[8, AXLE_Y - 7, 0]} m={MAT.dark} cast={false} />
      {/* motor DC */}
      <Cyl r={10} h={24} axis="x" p={[27, AXLE_Y, 0]} m={mats.can} seg={32} />
      <Cyl r={9.2} h={5} axis="x" p={[41.5, AXLE_Y, 0]} m={mats.end} seg={32} />
      <Cyl r={3} h={2} axis="x" p={[45, AXLE_Y, 0]} m={MAT.plastic} cast={false} />
      <Box s={[26, 3.2, 21]} p={[27, AXLE_Y + 9.4, 0]} m={mats.end} cast={false} />
      <Box s={[0.5, 3.4, 2.2]} p={[44.4, AXLE_Y, -5.4]} m={MAT.copper} cast={false} />
      <Box s={[0.5, 3.4, 2.2]} p={[44.4, AXLE_Y, 5.4]} m={MAT.copper} cast={false} />
      <Lead m={MAT.wireRed} pts={[[44.6, AXLE_Y, -5.4], [50.5, 27, -4.6], [50, 12, -2.4], [46.4, 3.4, -1.27]]} />
      <Lead m={MAT.wireBlack} pts={[[44.6, AXLE_Y, 5.4], [50.5, 27, 4.6], [50, 12, 2.4], [46.4, 3.4, 1.27]]} />
      <MaleHeader pins={pins} />
      {/* poros + roda */}
      <Cyl r={2.7} h={30} axis="z" p={[AXLE_X, AXLE_Y, 0]} m={MAT.white} />
      <group ref={wheel} position={[AXLE_X, AXLE_Y, side * 25.5]}>
        <mesh geometry={tireGeometry()} material={mats.tire} rotation={[Math.PI / 2, 0, 0]} castShadow receiveShadow />
        <Cyl r={22.2} h={23} axis="z" m={mats.hub} seg={40} />
        <Cyl r={5.4} h={25} axis="z" m={MAT.yellow} cast={false} />
        <Cyl r={2} h={25.6} axis="z" m={MAT.steel} cast={false} />
      </group>
    </group>
  );
}

// ───────────── Driver L298N ─────────────

const PT = L298.top;

function ScrewTerminal({ n, p, along, face }: { n: number; p: V3; along: 'x' | 'z'; face: V3 }) {
  const len = n * 5.08 + 0.1;
  const size: V3 = along === 'x' ? [len, 10, 7.5] : [7.5, 10, len];
  return (
    <group position={p}>
      <Box s={size} p={[0, 5, 0]} m={MAT.blueTerm} />
      {Array.from({ length: n }, (_, i) => {
        const o = (i - (n - 1) / 2) * 5.08;
        const pos: V3 = along === 'x' ? [o, 0, 0] : [0, 0, o];
        return (
          <group key={i} position={pos}>
            <Cyl r={1.7} h={0.5} p={[0, 10.05, 0]} m={MAT.steel} cast={false} seg={14} />
            <Box s={[2.6, 0.2, 0.5]} p={[0, 10.32, 0]} m={MAT.dark} cast={false} r={[0, 0.6 + i, 0]} />
            <Box
              s={[Math.abs(face[0]) > 0 ? 0.2 : 3, 3.2, Math.abs(face[2]) > 0 ? 0.2 : 3]}
              p={[face[0] * 3.76, 4.4, face[2] * 3.76]}
              m={MAT.dark}
              cast={false}
            />
          </group>
        );
      })}
    </group>
  );
}

export function L298N({ part }: { part: PartInst }) {
  const mats = useMemo(() => {
    const labels: SilkLabel[] = [
      { t: 'L298N', x: 11.5, z: -16.5, s: 2.1, align: 'center' },
      { t: 'OUT1', x: -12.2, z: -4.4, s: 1.15, rot: 0 },
      { t: 'OUT2', x: -12.2, z: 4.4, s: 1.15 },
      { t: 'OUT3', x: 12.2, z: -4.4, s: 1.15, align: 'right' },
      { t: 'OUT4', x: 12.2, z: 4.4, s: 1.15, align: 'right' },
      { t: '+12V', x: -13.5, z: 12, s: 1.05, align: 'center' },
      { t: 'GND', x: -8.42, z: 12, s: 1.05, align: 'center' },
      { t: '+5V', x: -3.34, z: 12, s: 1.05, align: 'center' },
      ...['ENA', 'IN1', 'IN2', 'IN3', 'IN4', 'ENB'].map((t, i) => ({
        t, x: 3.2 + i * 2.54, z: 16.6, s: 1.05, rot: -Math.PI / 2, align: 'left' as CanvasTextAlign,
      })),
    ];
    const tex = pcbTexture('l298n', L298.size, L298.size, '#a8171c', labels, (g, S, cx, cz) => {
      g.fillStyle = '#d9c26a';
      for (const [x, z] of [[-18.5, -18.5], [18.5, -18.5], [-18.5, 18.5], [18.5, 18.5]]) {
        g.beginPath();
        g.arc(cx(x), cz(z), 2.6 * S, 0, Math.PI * 2);
        g.fill();
      }
    });
    const side = std('#7c1014', 0.6);
    const top = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5 });
    return {
      pcb: [side, side, top, side, side, side],
      led: new THREE.MeshStandardMaterial({ color: '#e7e2cf', roughness: 0.35, emissive: '#ff2a1a', emissiveIntensity: 0 }),
      capTop: std('#16171a', 0.5),
      capBody: std('#1d2a52', 0.45),
    };
  }, []);
  useEffect(() => () => {
    mats.pcb[0].dispose();
    mats.pcb[2].dispose();
    mats.led.dispose();
    mats.capTop.dispose();
    mats.capBody.dispose();
  }, [mats]);
  useFrame(() => {
    mats.led.emissiveIntensity = (live.parts[part.id]?.on ?? 0) * 3;
  });
  const hdr = CATALOG.l298n.pins.filter((p) => p.kind === 'header');
  return (
    <group>
      {[[-18.5, -18.5], [18.5, -18.5], [-18.5, 18.5], [18.5, 18.5]].map(([x, z], i) => (
        <group key={i}>
          <Cyl r={2.4} h={L298.pcbY} p={[x, L298.pcbY / 2, z]} m={MAT.gold} seg={6} />
          <Cyl r={2} h={0.9} p={[x, PT + 0.45, z]} m={MAT.steel} cast={false} seg={12} />
        </group>
      ))}
      <Box s={[L298.size, 1.6, L298.size]} p={[0, L298.pcbY + 0.8, 0]} m={mats.pcb} />
      {/* pendingin bersirip + IC L298N */}
      <Box s={[23, 25, 2.6]} p={[0, PT + 12.5, -7.2]} m={MAT.heatsink} />
      {Array.from({ length: 6 }, (_, i) => (
        <Box key={i} s={[23, 25, 1]} p={[0, PT + 12.5, -9.6 - i * 2.05]} m={MAT.heatsink} />
      ))}
      <Box s={[23, 2.2, 13]} p={[0, PT + 1.1, -14]} m={MAT.heatsink} cast={false} />
      <Box s={[19.6, 15, 4.4]} p={[0, PT + 8.5, -3.7]} m={MAT.chip} />
      <Cyl r={1.9} h={1} axis="z" p={[0, PT + 12.5, -1.3]} m={MAT.steel} cast={false} seg={12} />
      {/* terminal sekrup */}
      <ScrewTerminal n={2} p={[-17.75, PT, 0]} along="z" face={[-1, 0, 0]} />
      <ScrewTerminal n={2} p={[17.75, PT, 0]} along="z" face={[1, 0, 0]} />
      <ScrewTerminal n={3} p={[-8.42, PT, 17.75]} along="x" face={[0, 0, 1]} />
      <MaleHeader pins={hdr} />
      {/* kapasitor, regulator, dioda, LED daya */}
      <Cyl r={4} h={10.5} p={[9.6, PT + 5.25, 7.6]} m={mats.capBody} />
      <Cyl r={3.9} h={0.3} p={[9.6, PT + 10.6, 7.6]} m={MAT.silver} cast={false} />
      <Cyl r={4} h={10.5} p={[-14.6, PT + 5.25, 9.4]} m={mats.capBody} />
      <Cyl r={3.9} h={0.3} p={[-14.6, PT + 10.6, 9.4]} m={MAT.silver} cast={false} />
      <Box s={[6.5, 2.3, 6]} p={[0.6, PT + 1.15, 7.6]} m={MAT.chip} />
      <Box s={[5.4, 0.6, 3]} p={[0.6, PT + 0.3, 3.4]} m={MAT.tin} cast={false} />
      {[-18.2, -14.6].flatMap((z) => [-17, -14.4, 14.4, 17].map((x) => (
        <Box key={`${x}${z}`} s={[1.9, 1.2, 2.9]} p={[x, PT + 0.6, z]} m={MAT.chip} cast={false} />
      )))}
      <Box s={[1.6, 0.6, 0.9]} p={[-1.4, PT + 0.3, 12.6]} m={mats.led} cast={false} />
      <Box s={[2.5, 5.6, 5]} p={[-9.6, PT + 2.8, -2.2]} m={MAT.plastic} cast={false} />
    </group>
  );
}

// ───────────── Kotak baterai 4 × AA ─────────────

export function Battery() {
  const mats = useMemo(() => {
    const wrap = new THREE.MeshStandardMaterial({ map: batteryTexture(), roughness: 0.38, metalness: 0.25 });
    const plus = new THREE.MeshStandardMaterial({
      map: labelTexture('bat-plus', ['+'], 2.6, 2.6, '#1c5fc0', '#ffffff'), roughness: 0.45,
    });
    const minus = new THREE.MeshStandardMaterial({
      map: labelTexture('bat-minus', ['−'], 2.6, 2.6, '#1c5fc0', '#ffffff'), roughness: 0.45,
    });
    return { cell: [wrap, MAT.tin, MAT.tin], tray: std('#101113', 0.6), plus, minus };
  }, []);
  useEffect(() => () => {
    mats.cell[0].dispose();
    mats.tray.dispose();
    mats.plus.dispose();
    mats.minus.dispose();
  }, [mats]);
  const zs = [-21.75, -7.25, 7.25, 21.75];
  return (
    <group>
      <Box s={[62, 3, 58]} p={[0, 1.5, 0]} m={mats.tray} />
      <Box s={[2, 13, 58]} p={[-30, 8, 0]} m={mats.tray} />
      <Box s={[2, 13, 58]} p={[30, 8, 0]} m={mats.tray} />
      <Box s={[62, 8, 1.6]} p={[0, 6.5, -28.2]} m={mats.tray} />
      <Box s={[62, 8, 1.6]} p={[0, 6.5, 28.2]} m={mats.tray} />
      {[-14.5, 0, 14.5].map((z) => (
        <Box key={z} s={[58, 5, 1]} p={[0, 5, z]} m={mats.tray} cast={false} />
      ))}
      {zs.map((z, i) => {
        const dir = i % 2 === 0 ? 1 : -1;
        return (
          <group key={z} position={[0, 10.2, z]} rotation={[0, dir > 0 ? 0 : Math.PI, 0]}>
            <Cyl r={7} h={47.5} axis="x" m={mats.cell} seg={32} />
            <Cyl r={2.7} h={1.6} axis="x" p={[-24.5, 0, 0]} m={MAT.tin} cast={false} />
            <Cyl r={3.4} r2={2} h={3.4} axis="x" p={[25.6, 0, 0]} m={MAT.steel} cast={false} seg={12} />
          </group>
        );
      })}
      {/* kabel + terminal */}
      <Lead m={MAT.wireRed} pts={[[-29, 12, -18], [-33.5, 13.5, -10], [-35, 12.5, -3.6], [-34.8, 10.2, -2.54]]} />
      <Lead m={MAT.wireBlack} pts={[[-29, 12, 18], [-33.5, 13.5, 10], [-35, 12.5, 3.6], [-34.8, 10.2, 2.54]]} />
      <group position={[-34.75, 0, 0]}>
        <Box s={[7.5, 10, 10.26]} p={[0, 5, 0]} m={MAT.blueTerm} />
        <mesh position={[2.2, 10.02, -2.54]} rotation={[-Math.PI / 2, 0, Math.PI / 2]} material={mats.plus}>
          <planeGeometry args={[2.6, 2.6]} />
        </mesh>
        <mesh position={[2.2, 10.02, 2.54]} rotation={[-Math.PI / 2, 0, Math.PI / 2]} material={mats.minus}>
          <planeGeometry args={[2.6, 2.6]} />
        </mesh>
        {[-2.54, 2.54].map((z, i) => (
          <group key={z} position={[0, 0, z]}>
            <Cyl r={1.7} h={0.5} p={[0, 10.05, 0]} m={MAT.steel} cast={false} seg={14} />
            <Box s={[2.6, 0.2, 0.5]} p={[0, 10.32, 0]} m={MAT.dark} cast={false} r={[0, 0.5 + i, 0]} />
            <Box s={[0.2, 3.2, 3]} p={[-3.76, 5.2, 0]} m={MAT.dark} cast={false} />
          </group>
        ))}
      </group>
    </group>
  );
}
