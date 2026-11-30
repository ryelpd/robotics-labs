import { Component, useEffect, type ReactNode } from 'react';
import { useLab } from './lab/store';
import { sim } from './sim/sim';
import { Scene } from './three/Scene';
import { Inspector } from './ui/Inspector';
import { Landing } from './ui/Landing';
import { HintPill, MissionsDialog, Toast } from './ui/Overlays';
import { Palette } from './ui/Palette';
import { RobotMap } from './ui/RobotMap';
import { SidePanel } from './ui/SidePanel';
import { TopBar } from './ui/TopBar';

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
        if (s.missionsOpen) s.setMissionsOpen(false);
        else if (!typing) {
          if (s.pending) s.setPending(null);
          else if (s.sel) s.select(null);
        }
        return;
      }
      if (typing) return;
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
  if (screen === 'landing' && !embed.active) {
    return <Landing />;
  }
  const isStage = embed.active && embed.ui === 'stage';
  const cls = [
    'app',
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
            <Scene />
          </StageBoundary>
          <HintPill />
          <Inspector />
          <RobotMap />
          <Toast />
          <div className="legend">seret: putar · klik kanan: geser · gulir: zoom</div>
        </main>
        {!isStage && <SidePanel />}
      </div>
      {!isStage && <MissionsDialog />}
    </div>
  );
}
