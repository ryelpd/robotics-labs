import { Component, lazy, Suspense, useEffect, type ReactNode } from 'react';
import { useLab } from './lab/store';
import { sim } from './sim/sim';
import { Inspector } from './ui/Inspector';
import { Landing } from './ui/Landing';
import { HintPill, MissionsDialog, ShortcutsDialog, Toast } from './ui/Overlays';
import { Palette } from './ui/Palette';
import { RobotMap } from './ui/RobotMap';
import { SidePanel } from './ui/SidePanel';
import { TopBar } from './ui/TopBar';
import { CarHud } from './ui/CarHud';
import { WorldHud } from './ui/WorldHud';
import { PhonePanel } from './ui/PhonePanel';
import { GuruLayer } from './ui/guru/GuruLayer';

// Meja 3D (three.js + R3F) dimuat terpisah agar halaman beranda tampil lebih cepat.
const Scene = lazy(() => import('./three/Scene').then((m) => ({ default: m.Scene })));

class StageBoundary extends Component<{ children: ReactNode }, { err: string | null }> {
  state = { err: null as string | null };
  static getDerivedStateFromError(e: Error) {
    return { err: e.message || String(e) };
  }
  render() {
    if (this.state.err) {
      return (
        <div className="stage-fail">
          <b>Meja 3D gagal dimuat</b>
          <span>Peramban ini butuh WebGL untuk menampilkan simulasi. ({this.state.err})</span>
        </div>
      );
    }
    return this.props.children;
  }
}

/** jaring pengaman terakhir: galat UI tidak boleh menghasilkan layar kosong */
export class AppBoundary extends Component<{ children: ReactNode }, { err: string | null }> {
  state = { err: null as string | null };
  static getDerivedStateFromError(e: Error) {
    return { err: e.message || String(e) };
  }
  componentDidCatch(e: Error) {
    console.error('[DEV-IO] galat tampilan:', e);
  }
  render() {
    if (!this.state.err) return this.props.children;
    return (
      <div className="stage-fail app-fail">
        <b>Terjadi galat di tampilan</b>
        <span>{this.state.err}</span>
        <button className="btn" onClick={() => window.location.reload()}>
          <span>Muat ulang</span>
        </button>
      </div>
    );
  }
}

function useKeys() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      const typing = !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable || !!el.closest?.('.cm-editor'));
      const s = useLab.getState();
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        sim.toggle();
        return;
      }
      if (e.key === 'Escape') {
        if (s.shortcutsOpen) s.setShortcutsOpen(false);
        else if (s.missionsOpen) s.setMissionsOpen(false);
        else if (s.car.on && !typing) s.exitCar();
        else if (s.worldMode.on && !typing) s.exitWorld();
        else if (!typing) {
          if (s.pending) s.setPending(null);
          else if (s.sel) s.select(null);
        }
        return;
      }
      if (typing || s.car.on || s.worldMode.on) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) s.redo();
        else s.undo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        s.redo();
        return;
      }
      if (e.key === '?') {
        e.preventDefault();
        s.setShortcutsOpen(!s.shortcutsOpen);
        return;
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (s.sel?.kind === 'wire') s.removeWire(s.sel.id);
        else if (s.sel?.kind === 'part') s.removePart(s.sel.id);
      } else if ((e.key === 'r' || e.key === 'R') && s.sel?.kind === 'part') {
        s.rotatePart(s.sel.id);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}

export function App() {
  useKeys();
  const screen = useLab((s) => s.screen);
  const railMin = useLab((s) => s.railMin);
  const panelMin = useLab((s) => s.panelMin);
  const embed = useLab((s) => s.embed);
  const carOn = useLab((s) => s.car.on || s.worldMode.on);
  if (screen === 'landing' && !embed.active) {
    return (
      <>
        <Landing />
        <GuruLayer />
      </>
    );
  }
  const isStage = embed.active && embed.ui === 'stage';
  const missionsLocked = embed.active && embed.hideMissions;
  const cls = [
    'app',
    carOn ? 'car-on' : '',
    railMin ? 'rail-min' : '',
    panelMin ? 'panel-min' : '',
    embed.active ? `embed-active embed-${embed.ui}` : '',
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <div className={cls}>
      {!isStage && <TopBar />}
      <div className="work">
        {!isStage && <Palette />}
        <main className="stage">
          <StageBoundary>
            <Suspense fallback={<div className="stage-loading">Memuat meja 3D…</div>}>
              <Scene />
            </Suspense>
          </StageBoundary>
          {!carOn && <HintPill />}
          {!carOn && <Inspector />}
          <RobotMap />
          <CarHud />
          <WorldHud />
          {!isStage && <PhonePanel />}
          <Toast />
          {!carOn && <div className="legend">seret: putar · klik kanan: geser · gulir: zoom</div>}
        </main>
        {!isStage && <SidePanel />}
      </div>
      {!isStage && !missionsLocked && <MissionsDialog />}
      {!isStage && <ShortcutsDialog />}
      {!isStage && <GuruLayer />}
    </div>
  );
}
