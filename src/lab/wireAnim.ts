// Registry ephemeral untuk menandai kabel yang baru dipasang agar dianimasikan GSAP saat mount.
// Sengaja disimpan di luar Zustand store agar tidak ikut terserialisasi ke localStorage / JSON / Undo.

export type WireAnimMode = 'auto' | 'manual';

const pendingAnim = new Map<string, WireAnimMode>();

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function markWireAnimated(id: string, mode: WireAnimMode = 'auto'): void {
  if (prefersReducedMotion()) return;
  pendingAnim.set(id, mode);
}

export function consumeWireAnimated(id: string): WireAnimMode | null {
  const mode = pendingAnim.get(id) ?? null;
  if (mode) pendingAnim.delete(id);
  return mode;
}

export function clearAnimatedWires(): void {
  pendingAnim.clear();
}
