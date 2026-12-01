// Validasi misi dari luar (embed host / core headless) sebelum dimuat ke meja kerja.
import { CATALOG, pinsByLabel, type PartType } from './catalog';
import { MISSIONS, type Mission, type MissionPart, type MissionWire } from './missions';

const LEVELS: Mission['level'][] = ['Pemula', 'Menengah', 'Lanjut', 'Bebas'];
const MAX_PARTS = 64;
const MAX_WIRES = 256;
const MAX_CODE = 200_000;

/** apakah `id` adalah misi bawaan */
export const isKnownMission = (id: unknown): id is string =>
  typeof id === 'string' && MISSIONS.some((m) => m.id === id);

const isObj = (v: unknown): v is Record<string, any> => !!v && typeof v === 'object' && !Array.isArray(v);
const str = (v: unknown, fallback = '') => (typeof v === 'string' ? v : fallback);
const num = (v: unknown, fallback = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
const strList = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);

/**
 * Periksa & lengkapi misi kustom. Kolom tampilan yang hilang diisi default,
 * sedangkan komponen/kabel yang rusak menghasilkan Error berisi daftar masalah.
 */
export function normalizeMission(input: unknown): Mission {
  if (!isObj(input)) throw new Error('Misi kustom harus berupa objek.');
  const problems: string[] = [];

  const id = str(input.id).trim();
  if (!id) problems.push('`id` misi wajib diisi (string).');

  if (!Array.isArray(input.parts)) problems.push('`parts` harus berupa array.');
  if (input.wires !== undefined && !Array.isArray(input.wires)) problems.push('`wires` harus berupa array.');
  if (input.code !== undefined && typeof input.code !== 'string') problems.push('`code` harus berupa string.');
  if (typeof input.code === 'string' && input.code.length > MAX_CODE) problems.push(`\`code\` terlalu panjang (maks ${MAX_CODE} karakter).`);

  const rawParts: unknown[] = Array.isArray(input.parts) ? input.parts : [];
  const rawWires: unknown[] = Array.isArray(input.wires) ? input.wires : [];
  if (rawParts.length > MAX_PARTS) problems.push(`Terlalu banyak komponen (maks ${MAX_PARTS}).`);
  if (rawWires.length > MAX_WIRES) problems.push(`Terlalu banyak kabel (maks ${MAX_WIRES}).`);

  const parts: MissionPart[] = [];
  const types = new Map<string, PartType>();
  rawParts.slice(0, MAX_PARTS).forEach((p, i) => {
    if (!isObj(p)) {
      problems.push(`parts[${i}] bukan objek.`);
      return;
    }
    const pid = str(p.id).trim();
    const type = p.type as PartType;
    if (!pid || pid.includes('.')) {
      problems.push(`parts[${i}].id tidak valid (string tanpa titik).`);
      return;
    }
    if (types.has(pid)) {
      problems.push(`Id komponen ganda: "${pid}".`);
      return;
    }
    if (typeof type !== 'string' || !Object.prototype.hasOwnProperty.call(CATALOG, type)) {
      problems.push(`Komponen "${pid}" memakai tipe tidak dikenal: "${String(p.type)}".`);
      return;
    }
    types.set(pid, type);
    parts.push({
      id: pid,
      type,
      x: num(p.x),
      z: num(p.z),
      rot: (((Math.round(num(p.rot) / 90) * 90) % 360) + 360) % 360,
      props: isObj(p.props) ? { ...p.props } : undefined,
    });
  });

  const endOk = (key: unknown, where: string): key is string => {
    if (typeof key !== 'string' || !key.includes('.')) {
      problems.push(`${where} harus berbentuk "idKomponen.PIN".`);
      return false;
    }
    const dot = key.indexOf('.');
    const pid = key.slice(0, dot);
    const pin = key.slice(dot + 1);
    const type = types.get(pid);
    if (!type) {
      problems.push(`${where} merujuk komponen yang tidak ada: "${pid}".`);
      return false;
    }
    if (!pinsByLabel(type, pin).length) {
      problems.push(`${where} merujuk pin yang tidak ada: "${key}" (${CATALOG[type].name}).`);
      return false;
    }
    return true;
  };

  const wires: MissionWire[] = [];
  rawWires.slice(0, MAX_WIRES).forEach((w, i) => {
    if (!isObj(w)) {
      problems.push(`wires[${i}] bukan objek.`);
      return;
    }
    const okA = endOk(w.a, `wires[${i}].a`);
    const okB = endOk(w.b, `wires[${i}].b`);
    if (okA && okB) wires.push({ a: w.a, b: w.b, note: str(w.note) });
  });

  if (problems.length) {
    const head = problems.slice(0, 8).join(' ');
    const more = problems.length > 8 ? ` (+${problems.length - 8} masalah lain)` : '';
    throw new Error(`Misi kustom tidak valid: ${head}${more}`);
  }

  const level = LEVELS.includes(input.level) ? (input.level as Mission['level']) : 'Bebas';
  return {
    id,
    no: str(input.no, '★').slice(0, 4),
    level,
    minutes: Math.max(0, num(input.minutes)),
    title: str(input.title, id),
    tagline: str(input.tagline),
    intro: str(input.intro),
    parts,
    wires,
    code: str(input.code, 'void setup() {\n}\n\nvoid loop() {\n}\n'),
    runHint: str(input.runHint),
    tryIt: strList(input.tryIt),
    learn: strList(input.learn),
    ...(typeof input.blocks === 'string' && input.blocks.length <= MAX_CODE * 4 ? { blocks: input.blocks } : {}),
  };
}
