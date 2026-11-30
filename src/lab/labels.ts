import { CATALOG, LED_COLORS, findPin } from './catalog';
import { splitKey, type PartInst } from './store';

/** nama singkat komponen untuk teks panduan */
export function partLabel(p: PartInst | undefined): string {
  if (!p) return '?';
  if (p.type === 'led') return `LED ${(LED_COLORS[p.props.color]?.name ?? '').toLowerCase()}`.trim();
  if (p.type === 'motor' && (p.id === 'kiri' || p.id === 'kanan')) return `Motor ${p.id}`;
  return CATALOG[p.type].short;
}

/** "uno.D13" → { part: "Uno", pin: "D13" } */
export function endLabel(parts: Record<string, PartInst>, key: string): { part: string; pin: string } {
  const [pid, pinId] = splitKey(key);
  const p = parts[pid];
  const pin = p ? findPin(p.type, pinId) : undefined;
  return { part: partLabel(p), pin: pin?.label ?? pinId };
}

export function fmtClock(us: number): string {
  const s = us / 1e6;
  const m = Math.floor(s / 60);
  const r = s - m * 60;
  return `${String(m).padStart(2, '0')}:${r.toFixed(1).padStart(4, '0')}`;
}
