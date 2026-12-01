// Kabel jumper 3D: selang melengkung + rumah konektor dupont di tiap ujung.
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import * as THREE from 'three';
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import gsap from 'gsap';
import type { PinKind } from '../lab/catalog';
import { pinWorld } from '../lab/geometry';
import { pinOf, useLab, type Wire } from '../lab/store';
import { consumeWireAnimated } from '../lab/wireAnim';
import { Box, HIT, MAT, setCursor, std, type V3 } from './kit';

interface End {
  p: THREE.Vector3;
  d: THREE.Vector3;
  kind: PinKind;
}

const UP = new THREE.Vector3(0, 1, 0);
const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

/** jarak dari dudukan pin ke titik kabel keluar dari konektor */
const LEAD: Record<PinKind, number> = { socket: 14.6, header: 14.2, plug: 14.8, screw: 2.4 };
const HOUSE: Record<PinKind, number> = { socket: 7.5, header: 7.1, plug: 7.7, screw: 0 };

function parseEnd(s: string): End | null {
  if (!s) return null;
  const f = s.split(',');
  const p = new THREE.Vector3(+f[0], +f[1], +f[2]);
  const d = new THREE.Vector3(+f[3], +f[4], +f[5]).normalize();
  const kind = f[6] as PinKind;
  const i = +f[7];
  const n = +f[8];
  if (n > 1) {
    // beberapa kabel di satu pin: kipaskan sedikit
    const a = (i / n) * Math.PI * 2 + 0.6;
    const ref = Math.abs(d.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : UP;
    const u = new THREE.Vector3().crossVectors(d, ref).normalize();
    const v = new THREE.Vector3().crossVectors(d, u).normalize();
    const off = u.multiplyScalar(Math.cos(a)).add(v.multiplyScalar(Math.sin(a)));
    p.addScaledVector(off, kind === 'screw' ? 0.5 : 0.9);
    d.addScaledVector(off, kind === 'screw' ? 0.12 : 0.3).normalize();
  }
  return { p, d, kind };
}

function endSelector(key: string, wireId: string) {
  return (s: ReturnType<typeof useLab.getState>): string => {
    const r = pinOf(s.parts, key);
    if (!r) return '';
    const w = pinWorld(r.part, r.pin);
    let n = 0;
    let i = 0;
    for (const x of s.wires) {
      if (x.a === key || x.b === key) {
        if (x.id === wireId) i = n;
        n++;
      }
    }
    return [
      w.p[0].toFixed(2), w.p[1].toFixed(2), w.p[2].toFixed(2),
      w.d[0].toFixed(3), w.d[1].toFixed(3), w.d[2].toFixed(3), r.pin.kind, i, n,
    ].join(',');
  };
}

function buildCurve(a: End, b: End, seed: number): THREE.CubicBezierCurve3 {
  const A = a.p.clone().addScaledVector(a.d, LEAD[a.kind]);
  const B = b.p.clone().addScaledVector(b.d, LEAD[b.kind]);
  const dist = A.distanceTo(B);
  const h = clamp(dist * 0.36, 11, 60);
  const c1 = A.clone().addScaledVector(a.d, a.d.y > 0.5 ? h : h * 0.6);
  const c2 = B.clone().addScaledVector(b.d, b.d.y > 0.5 ? h : h * 0.6);
  const lat = new THREE.Vector3(-(B.z - A.z), 0, B.x - A.x);
  if (lat.lengthSq() > 1e-6) {
    lat.normalize().multiplyScalar(((seed % 7) - 3) * 1.7);
    c1.add(lat);
    c2.add(lat);
  }
  c1.y = Math.max(c1.y, 5);
  c2.y = Math.max(c2.y, 5);
  return new THREE.CubicBezierCurve3(A, c1, c2, B);
}

const TUBE_SEGS = 44;
const RAD_SEGS = 8;
const INDEX_PER_SEG = RAD_SEGS * 6;

function Connector({ end, animRef }: { end: End; animRef?: RefObject<THREE.Group | null> }) {
  const quat = useMemo(() => new THREE.Quaternion().setFromUnitVectors(UP, end.d), [end]);
  if (end.kind === 'screw') {
    const p = end.p.clone().addScaledVector(end.d, -0.8);
    return (
      <group position={p} quaternion={quat}>
        <group ref={animRef}>
          <mesh material={MAT.tin}>
            <cylinderGeometry args={[0.8, 0.8, 6.4, 8]} />
          </mesh>
        </group>
      </group>
    );
  }
  const p = end.p.clone().addScaledVector(end.d, HOUSE[end.kind]);
  return (
    <group position={p} quaternion={quat}>
      <group ref={animRef}>
        <Box s={[2.5, 14, 2.5]} m={MAT.plastic} />
        <Box s={[2.52, 1.2, 2.52]} p={[0, -3.6, 0]} m={MAT.plasticMatte} cast={false} />
        {end.kind !== 'header' && <Box s={[0.64, 5, 0.64]} p={[0, -9, 0]} m={MAT.gold} cast={false} />}
      </group>
    </group>
  );
}

const wireMats = new Map<string, THREE.MeshStandardMaterial>();
function wireMat(color: string) {
  let m = wireMats.get(color);
  if (!m) {
    m = std(color, 0.48, 0);
    wireMats.set(color, m);
  }
  return m;
}
const haloMat = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.32, depthWrite: false, toneMapped: false });
const haloSel = new THREE.MeshBasicMaterial({ color: '#ff7a1a', transparent: true, opacity: 0.55, depthWrite: false, toneMapped: false });

function wireSeed(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0;
  return Math.abs(h);
}

const WireView = memo(function WireView({ wire }: { wire: Wire }) {
  const gl = useThree((s) => s.gl);
  const ea = useLab(useMemo(() => endSelector(wire.a, wire.id), [wire.a, wire.id]));
  const eb = useLab(useMemo(() => endSelector(wire.b, wire.id), [wire.b, wire.id]));
  const selected = useLab((s) => s.sel?.kind === 'wire' && s.sel.id === wire.id);
  const [hot, setHot] = useState(false);
  const [animMode] = useState(() => consumeWireAnimated(wire.id));
  const animatedRef = useRef(false);
  const tubeGeoRef = useRef<THREE.TubeGeometry>(null);
  const connARef = useRef<THREE.Group>(null);
  const connBRef = useRef<THREE.Group>(null);

  const built = useMemo(() => {
    const a = parseEnd(ea);
    const b = parseEnd(eb);
    if (!a || !b) return null;
    const curve = buildCurve(a, b, wireSeed(wire.id));
    return { a, b, curve };
  }, [ea, eb, wire.id]);

  useLayoutEffect(() => {
    if (!built || !animMode || animatedRef.current) return;
    const geo = tubeGeoRef.current;
    const connA = connARef.current;
    const connB = connBRef.current;
    if (!geo || !connA || !connB) return;
    animatedRef.current = true;

    const isAuto = animMode === 'auto';
    const lift = isAuto ? 15 : 10;
    const dConnA = isAuto ? 0.16 : 0.09;
    const tTube = isAuto ? 0.06 : 0.03;
    const dTube = isAuto ? 0.32 : 0.16;
    const tConnB = isAuto ? 0.30 : 0.14;
    const dConnB = isAuto ? 0.16 : 0.10;

    geo.setDrawRange(0, 0);
    connA.position.y = lift;
    connA.scale.setScalar(0.55);
    connB.position.y = lift;
    connB.scale.setScalar(0.001);

    const progress = { p: 0 };
    const tl = gsap.timeline({
      onComplete: () => {
        geo.setDrawRange(0, Infinity);
        connA.position.y = 0;
        connA.scale.setScalar(1);
        connB.position.y = 0;
        connB.scale.setScalar(1);
      },
    });

    // Fase 1: Konektor A turun & snap ke dudukan pin A
    tl.to(connA.position, { y: 0, duration: dConnA, ease: isAuto ? 'back.out(1.6)' : 'back.out(1.4)' }, 0);
    tl.to(connA.scale, { x: 1, y: 1, z: 1, duration: dConnA * 0.85, ease: 'power2.out' }, 0);

    // Fase 2: Selang kabel melengkung tumbuh halus dari pin A ke pin B
    tl.to(
      progress,
      {
        p: 1,
        duration: dTube,
        ease: isAuto ? 'power2.inOut' : 'power2.out',
        onUpdate: () => {
          const segs = Math.min(TUBE_SEGS, Math.round(progress.p * TUBE_SEGS));
          geo.setDrawRange(0, segs * INDEX_PER_SEG);
        },
      },
      tTube,
    );

    // Fase 3: Konektor B turun & snap ke dudukan pin B
    tl.to(connB.position, { y: 0, duration: dConnB, ease: isAuto ? 'back.out(1.8)' : 'back.out(1.6)' }, tConnB);
    tl.to(connB.scale, { x: 1, y: 1, z: 1, duration: dConnB * 0.85, ease: 'power2.out' }, tConnB);

    return () => {
      tl.kill();
      geo.setDrawRange(0, Infinity);
      connA.position.y = 0;
      connA.scale.setScalar(1);
      connB.position.y = 0;
      connB.scale.setScalar(1);
    };
  }, [built, animMode]);

  if (!built) return null;
  const { a, b, curve } = built;
  const ev = {
    onPointerOver: (e: ThreeEvent<PointerEvent>) => {
      e.stopPropagation();
      setHot(true);
      setCursor(gl, 'pointer');
    },
    onPointerOut: () => {
      setHot(false);
      setCursor(gl, 'auto');
    },
    onClick: (e: ThreeEvent<MouseEvent>) => {
      e.stopPropagation();
      if (e.delta > 6) return;
      useLab.getState().select({ kind: 'wire', id: wire.id });
    },
  };
  return (
    <group>
      <mesh material={wireMat(wire.color)} castShadow>
        <tubeGeometry ref={tubeGeoRef} args={[curve, TUBE_SEGS, 0.78, RAD_SEGS, false]} />
      </mesh>
      <mesh material={HIT} {...ev}>
        <tubeGeometry args={[curve, 20, 2.6, 5, false]} />
      </mesh>
      {(hot || selected) && (
        <mesh material={selected ? haloSel : haloMat} renderOrder={3}>
          <tubeGeometry args={[curve, TUBE_SEGS, 1.5, RAD_SEGS, false]} />
        </mesh>
      )}
      <Connector end={a} animRef={connARef} />
      <Connector end={b} animRef={connBRef} />
    </group>
  );
});

export function Wires() {
  const wires = useLab((s) => s.wires);
  return (
    <>
      {wires.map((w) => (
        <WireView key={w.id} wire={w} />
      ))}
    </>
  );
}

// ── kabel bayangan yang mengikuti kursor saat memasang ──

const ghostMat = new THREE.MeshBasicMaterial({ color: '#3be07f', transparent: true, opacity: 0.85, toneMapped: false });
const BENCH_PLANE = new THREE.Plane(new THREE.Vector3(0, 1, 0), -7);

export function PendingWire() {
  const pending = useLab((s) => s.pending);
  const hover = useLab((s) => s.hover);
  const parts = useLab((s) => s.parts);
  const mesh = useRef<THREE.Mesh>(null!);
  const geoRef = useRef<THREE.TubeGeometry | null>(null);
  const last = useRef(new THREE.Vector3(1e9, 0, 0));
  const ray = useMemo(() => new THREE.Raycaster(), []);
  const hit = useMemo(() => new THREE.Vector3(), []);

  const startEnd = useMemo<End | null>(() => {
    if (!pending) return null;
    const r = pinOf(parts, pending);
    if (!r) return null;
    const w = pinWorld(r.part, r.pin);
    return { p: new THREE.Vector3(...w.p), d: new THREE.Vector3(...w.d).normalize(), kind: r.pin.kind };
  }, [pending, parts]);

  const hoverEnd = useMemo<End | null>(() => {
    if (!pending || !hover || hover === pending) return null;
    const r = pinOf(parts, hover);
    if (!r) return null;
    const w = pinWorld(r.part, r.pin);
    return { p: new THREE.Vector3(...w.p), d: new THREE.Vector3(...w.d).normalize(), kind: r.pin.kind };
  }, [pending, hover, parts]);

  useEffect(() => {
    last.current.set(1e9, 0, 0);
    if (!pending && geoRef.current) {
      geoRef.current.dispose();
      geoRef.current = null;
    }
  }, [pending]);

  useEffect(() => () => {
    geoRef.current?.dispose();
    geoRef.current = null;
  }, []);

  useFrame((st) => {
    if (!pending || !mesh.current) return;
    const s = useLab.getState();
    const from = pinOf(s.parts, pending);
    if (!from) return;
    const w = pinWorld(from.part, from.pin);
    const A = new THREE.Vector3(...w.p).addScaledVector(new THREE.Vector3(...w.d), LEAD[from.pin.kind]);
    let B: THREE.Vector3 | null = null;
    let bd: V3 = [0, 1, 0];
    const over = s.hover && s.hover !== pending ? pinOf(s.parts, s.hover) : null;
    if (over) {
      const hw = pinWorld(over.part, over.pin);
      bd = hw.d;
      B = new THREE.Vector3(...hw.p).addScaledVector(new THREE.Vector3(...hw.d), LEAD[over.pin.kind]);
    } else {
      ray.setFromCamera(st.pointer, st.camera);
      if (ray.ray.intersectPlane(BENCH_PLANE, hit)) B = hit.clone();
    }
    if (!B || B.distanceToSquared(last.current) < 0.04) return;
    last.current.copy(B);
    const dist = A.distanceTo(B);
    const h = clamp(dist * 0.36, 11, 60);
    const ad = new THREE.Vector3(...w.d);
    const c1 = A.clone().addScaledVector(ad, ad.y > 0.5 ? h : h * 0.6);
    const c2 = B.clone().addScaledVector(new THREE.Vector3(...bd), over ? h * 0.8 : h * 0.7);
    c1.y = Math.max(c1.y, 5);
    const geo = new THREE.TubeGeometry(new THREE.CubicBezierCurve3(A, c1, c2, B), 30, 0.85, 6, false);
    geoRef.current?.dispose();
    geoRef.current = geo;
    mesh.current.geometry = geo;
  });

  if (!pending) return null;
  return (
    <>
      {startEnd && <Connector end={startEnd} />}
      {hoverEnd && <Connector end={hoverEnd} />}
      <mesh ref={mesh} material={ghostMat} renderOrder={4} />
    </>
  );
}
