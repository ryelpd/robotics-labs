// Peta lintasan: robot virtual beroda dua yang digerakkan motor di meja.
import { useEffect, useRef, useState } from 'react';
import { useLab } from '../lab/store';
import { ARENA, isTrackMission, resetRobot, robot, ROBOT_DIM, TRACK, WALLED_MISSIONS } from '../sim/robot';
import { IcRotate } from './icons';

const SIZE = 208;

function draw(ctx: CanvasRenderingContext2D, dpr: number, hasSonar: boolean) {
  const W = SIZE;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, W);
  const arena = robot.arena;
  const track = robot.track;
  const walled = track && robot.walls;
  const scale = arena || walled ? (W - 14) / (ARENA.half * 2) : track ? (W - 22) / (TRACK.rx * 2) : 0.95;
  const cx = arena || track ? 0 : robot.x;
  const cy = arena || track ? 0 : robot.y;
  const sx = (x: number) => W / 2 + (x - cx) * scale;
  const sy = (y: number) => W / 2 - (y - cy) * scale;

  // kisi 20 cm
  ctx.lineWidth = 1;
  const g = 20;
  const x0 = Math.floor((cx - W / 2 / scale) / g) * g;
  const y0 = Math.floor((cy - W / 2 / scale) / g) * g;
  for (let x = x0; x < cx + W / scale; x += g) {
    ctx.strokeStyle = x % 100 === 0 ? 'rgba(29,35,80,0.16)' : 'rgba(29,35,80,0.065)';
    ctx.beginPath();
    ctx.moveTo(Math.round(sx(x)) + 0.5, 0);
    ctx.lineTo(Math.round(sx(x)) + 0.5, W);
    ctx.stroke();
  }
  for (let y = y0; y < cy + W / scale; y += g) {
    ctx.strokeStyle = y % 100 === 0 ? 'rgba(29,35,80,0.16)' : 'rgba(29,35,80,0.065)';
    ctx.beginPath();
    ctx.moveTo(0, Math.round(sy(y)) + 0.5);
    ctx.lineTo(W, Math.round(sy(y)) + 0.5);
    ctx.stroke();
  }

  if (walled) {
    // lapangan berpagar (Mode Mobil / GLB-GLBB): dinding tanpa rintangan
    const h = ARENA.half;
    ctx.strokeStyle = '#1d2350';
    ctx.lineWidth = 2;
    ctx.strokeRect(sx(-h), sy(h), 2 * h * scale, 2 * h * scale);
  }
  if (arena) {
    const h = ARENA.half;
    ctx.strokeStyle = '#1d2350';
    ctx.lineWidth = 2;
    ctx.strokeRect(sx(-h), sy(h), 2 * h * scale, 2 * h * scale);
    for (const b of ARENA.boxes) {
      const bx = sx(b.x - b.w / 2);
      const by = sy(b.y + b.h / 2);
      ctx.fillStyle = '#ffc93c';
      ctx.fillRect(bx, by, b.w * scale, b.h * scale);
      ctx.save();
      ctx.beginPath();
      ctx.rect(bx, by, b.w * scale, b.h * scale);
      ctx.clip();
      ctx.strokeStyle = 'rgba(29,35,80,0.15)';
      ctx.lineWidth = 1;
      for (let k = -60; k < 120; k += 6) {
        ctx.beginPath();
        ctx.moveTo(bx + k, by);
        ctx.lineTo(bx + k + 60, by + 60);
        ctx.stroke();
      }
      ctx.restore();
      ctx.strokeStyle = '#1d2350';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(bx + 0.5, by + 0.5, b.w * scale - 1, b.h * scale - 1);
    }
  }

  if (track) {
    ctx.save();
    ctx.strokeStyle = '#1d2350';
    ctx.lineWidth = Math.max(4, TRACK.width * scale);
    ctx.beginPath();
    ctx.ellipse(sx(0), sy(0), TRACK.rx * scale, TRACK.ry * scale, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // jejak
  const tr = robot.trail;
  if (tr.length >= 4) {
    ctx.strokeStyle = 'rgba(255,122,26,0.9)';
    ctx.lineWidth = 1.7;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(sx(tr[0]), sy(tr[1]));
    for (let i = 2; i < tr.length; i += 2) ctx.lineTo(sx(tr[i]), sy(tr[i + 1]));
    ctx.lineTo(sx(robot.x), sy(robot.y));
    ctx.stroke();
  }

  // berkas sonar
  if (hasSonar && arena) {
    const nose = ROBOT_DIM.body - 1;
    const ox = robot.x + Math.cos(robot.th) * nose;
    const oy = robot.y + Math.sin(robot.th) * nose;
    const d = Math.min(robot.dist, 160);
    ctx.fillStyle = robot.dist < 25 ? 'rgba(255,90,82,0.22)' : 'rgba(88,210,255,0.16)';
    ctx.beginPath();
    ctx.moveTo(sx(ox), sy(oy));
    ctx.lineTo(sx(ox + Math.cos(robot.th - 0.14) * d), sy(oy + Math.sin(robot.th - 0.14) * d));
    ctx.lineTo(sx(ox + Math.cos(robot.th + 0.14) * d), sy(oy + Math.sin(robot.th + 0.14) * d));
    ctx.closePath();
    ctx.fill();
  }

  // robot
  ctx.save();
  ctx.translate(sx(robot.x), sy(robot.y));
  ctx.rotate(-robot.th);
  ctx.scale(scale, scale);
  ctx.fillStyle = '#0c0d0e';
  ctx.fillRect(-4.5, -9, 9, 3);
  ctx.fillRect(-4.5, 6, 9, 3);
  ctx.fillStyle = robot.hit ? '#ff5a52' : '#e6e1d5';
  ctx.beginPath();
  ctx.roundRect(-9, -6, 18, 12, 2.5);
  ctx.fill();
  ctx.fillStyle = '#ff7a1a';
  ctx.beginPath();
  ctx.moveTo(10.5, 0);
  ctx.lineTo(5.5, -3.6);
  ctx.lineTo(5.5, 3.6);
  ctx.closePath();
  ctx.fill();
  if (track) {
    ctx.fillStyle = robot.lineL ? '#2fbf71' : '#e2e8f0';
    ctx.beginPath();
    ctx.arc(9.5, -3.5, 1.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = robot.lineR ? '#2fbf71' : '#e2e8f0';
    ctx.beginPath();
    ctx.arc(9.5, 3.5, 1.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

export function RobotMap() {
  const has = useLab((s) => s.order.filter((id) => s.parts[id]?.type === 'motor').length >= 2);
  const hasSonar = useLab((s) => s.order.some((id) => s.parts[id]?.type === 'ultrasonic'));
  const missionId = useLab((s) => s.missionId);
  const carOn = useLab((s) => s.car.on);
  const carWorld = useLab((s) => s.car.world);
  const [arena, setArena] = useState(robot.arena);
  const [track, setTrack] = useState(robot.track);
  const cv = useRef<HTMLCanvasElement>(null);
  const info = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onArena = missionId === 'robot-penghindar';
    const onTrack = isTrackMission(missionId) || WALLED_MISSIONS.has(missionId);
    robot.arena = onArena;
    robot.track = onTrack;
    if (WALLED_MISSIONS.has(missionId)) robot.walls = true;
    setArena(onArena);
    setTrack(onTrack);
    resetRobot();
  }, [missionId]);

  // Mode Mobil mengatur dunia sendiri; sinkronkan tombol setelah masuk/keluar/ganti dunia
  useEffect(() => {
    setArena(robot.arena);
    setTrack(robot.track);
  }, [carOn, carWorld]);

  useEffect(() => {
    if (!has) return;
    const c = cv.current!;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = SIZE * dpr;
    c.height = SIZE * dpr;
    const ctx = c.getContext('2d')!;
    let raf = 0;
    let last = '';
    const loop = () => {
      draw(ctx, dpr, hasSonar);
      const v = (robot.vl + robot.vr) / 2;
      const txt = `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(0)} cm/s · tempuh ${(robot.odo / 100).toFixed(2)} m${robot.arena && hasSonar ? ` · sonar ${robot.dist.toFixed(0)} cm` : ''}`;
      if (txt !== last && info.current) {
        last = txt;
        info.current.textContent = txt;
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [has, hasSonar]);

  if (!has) return null;
  return (
    <section className="robomap" aria-label="Lintasan robot">
      <header className="robomap-head">
        <span className="pane-title">{carOn ? 'Peta mini' : 'Lintasan robot'}</span>
        {!carOn && (
          <button
            className="chip car-enter"
            onClick={() => useLab.getState().enterCar()}
            title="Jadikan robot rakitan sebuah mobil yang berjalan di dunia 3D"
          >
            Mobil 3D
          </button>
        )}
        {!carOn && (<>
        <button
          className={`chip ${arena ? 'on' : ''}`}
          onClick={() => {
            robot.arena = !robot.arena;
            if (robot.arena) robot.track = false;
            setArena(robot.arena);
            setTrack(robot.track);
            resetRobot();
          }}
          title="Arena: robot virtual dikelilingi dinding, sensor ultrasonik membaca jarak dinding"
        >
          Arena
        </button>
        <button
          className={`chip ${track ? 'on' : ''}`}
          onClick={() => {
            robot.track = !robot.track;
            if (robot.track) robot.arena = false;
            setTrack(robot.track);
            setArena(robot.arena);
            resetRobot();
          }}
          title="Lintasan: jalur garis hitam oval untuk robot pengikut garis"
        >
          Lintasan
        </button>
        </>)}
        <button className="x" style={{ marginLeft: 'auto' }} onClick={() => resetRobot()} title="Kembalikan robot ke titik awal" aria-label="Reset lintasan">
          <IcRotate size={13} />
        </button>
      </header>
      <canvas ref={cv} style={{ width: '100%', height: 'auto' }} />
      <div className="robomap-info" ref={info} />
    </section>
  );
}
