// Perangkat guru — logika murni (tanpa React): filter kurikulum, link tugas Mode Kelas,
// kode hasil siswa (dengan checksum), dan rekap kelas.
//
// Catatan kejujuran: link tugas dan kode hasil TIDAK dienkripsi dan TIDAK ditandatangani.
// Checksum CRC32 hanya menangkap salah salin/tempel; siswa yang paham teknis tetap bisa
// membuat kode palsu. Ini alat rekap pendamping, bukan sistem anti-curang.
import type { CurriculumInfo, Jenjang, Mapel } from './curriculum';

// ───────── filter beranda ─────────

export type JenjangFilter = 'semua' | Jenjang | 'lainnya';
export type MapelFilter = 'semua' | Mapel;
export type CurriculumMap = Record<string, CurriculumInfo>;

export const JENJANG_LIST: Jenjang[] = ['SD', 'SMP', 'SMA'];
export const MAPEL_LIST: Mapel[] = ['IPA', 'Fisika', 'Kimia', 'Biologi', 'Matematika', 'Informatika', 'Koding & KA', 'P5'];

/** fase yang sah untuk tiap jenjang (Kurikulum Merdeka) */
export const FASE_OF: Record<Jenjang, string[]> = { SD: ['A', 'B', 'C'], SMP: ['D'], SMA: ['E', 'F'] };

/**
 * Apakah misi lolos filter jenjang & mapel?
 * - 'lainnya' = misi tanpa data kurikulum (mis. eksperimen bebas).
 * - Misi tanpa data hanya tampil pada jenjang 'semua'/'lainnya' dan mapel 'semua'.
 */
export function matchesSchool(missionId: string, cur: CurriculumMap | null, jenjang: JenjangFilter, mapel: MapelFilter): boolean {
  if (jenjang === 'semua' && mapel === 'semua') return true;
  const c = cur?.[missionId];
  if (jenjang === 'lainnya') {
    if (c) return false;
  } else if (jenjang !== 'semua') {
    if (!c || !c.jenjang.includes(jenjang)) return false;
  }
  if (mapel !== 'semua' && (!c || !c.mapel.includes(mapel))) return false;
  return true;
}

/** mapel yang benar-benar dipakai oleh daftar misi (urut sesuai MAPEL_LIST) */
export function mapelOptions(ids: string[], cur: CurriculumMap | null): Mapel[] {
  if (!cur) return [];
  const used = new Set<Mapel>();
  for (const id of ids) for (const m of cur[id]?.mapel ?? []) used.add(m);
  return MAPEL_LIST.filter((m) => used.has(m));
}

/** jumlah misi per opsi jenjang (untuk label chip) */
export function countJenjang(ids: string[], cur: CurriculumMap | null): Record<JenjangFilter, number> {
  const out: Record<JenjangFilter, number> = { semua: ids.length, SD: 0, SMP: 0, SMA: 0, lainnya: 0 };
  for (const id of ids) {
    const c = cur?.[id];
    if (!c) out.lainnya++;
    else for (const j of c.jenjang) out[j]++;
  }
  return out;
}

// ───────── base64url & UTF-8 ─────────

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const B64_REV: Record<string, number> = Object.fromEntries([...B64].map((c, i) => [c, i]));

export function b64urlEncode(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i];
    const b = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const c = i + 2 < bytes.length ? bytes[i + 2] : 0;
    const n = (a << 16) | (b << 8) | c;
    out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63];
    if (i + 1 < bytes.length) out += B64[(n >> 6) & 63];
    if (i + 2 < bytes.length) out += B64[n & 63];
  }
  return out;
}

/** null bila ada karakter di luar alfabet base64url */
export function b64urlDecode(s: string): Uint8Array | null {
  if (s.length % 4 === 1) return null;
  const out: number[] = [];
  let buf = 0;
  let bits = 0;
  for (const ch of s) {
    const v = B64_REV[ch];
    if (v === undefined) return null;
    buf = (buf << 6) | v;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out.push((buf >> bits) & 0xff);
    }
  }
  return new Uint8Array(out);
}

const utf8 = (s: string) => new TextEncoder().encode(s);
const fromUtf8 = (b: Uint8Array): string | null => {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(b);
  } catch {
    return null;
  }
};

// ───────── CRC32 ─────────

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(s: string): number {
  let c = 0xffffffff;
  for (const b of utf8(s)) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** checksum 6 karakter base36 (≈31 bit) */
const sum6 = (s: string) => crc32(s).toString(36).padStart(7, '0').slice(-6);

// ───────── kompresi (CompressionStream bila tersedia) ─────────

async function pipeBytes(bytes: Uint8Array, stream: { readable: ReadableStream<Uint8Array>; writable: WritableStream<BufferSource> }): Promise<Uint8Array> {
  const w = stream.writable.getWriter();
  void w.write(bytes as Uint8Array<ArrayBuffer>).catch(() => {});
  void w.close().catch(() => {});
  const chunks: Uint8Array[] = [];
  const r = stream.readable.getReader();
  for (;;) {
    const { done, value } = await r.read();
    if (done) break;
    chunks.push(value);
  }
  const out = new Uint8Array(chunks.reduce((a, c) => a + c.length, 0));
  let o = 0;
  for (const c of chunks) {
    out.set(c, o);
    o += c.length;
  }
  return out;
}

const hasCompression = () => typeof CompressionStream !== 'undefined' && typeof DecompressionStream !== 'undefined';

// ───────── tugas (link Mode Kelas) ─────────

export type ItemKind = 'm' | 'q' | 'c';
export interface TugasItem {
  /** m = misi, q = kuis misi, c = tantangan */
  k: ItemKind;
  id: string;
}
export interface Tugas {
  v: 1;
  /** id acak pendek; mengikat kode hasil ke tugas ini */
  id: string;
  judul: string;
  kelas: string;
  /** tenggat opsional, format YYYY-MM-DD */
  tenggat?: string;
  item: TugasItem[];
}

export const TUGAS_LIMIT = { judul: 80, kelas: 40, item: 40, nama: 40 };
export const ITEM_KIND_LABEL: Record<ItemKind, string> = { m: 'Misi', q: 'Kuis', c: 'Tantangan' };
export const itemKey = (it: TugasItem) => `${it.k}:${it.id}`;

const ID_RE = /^[a-z0-9]{4,12}$/;
const ITEM_ID_RE = /^[a-z0-9][a-z0-9-]{0,48}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function newTugasId(rand: () => number = Math.random): string {
  let s = '';
  const g = (globalThis as { crypto?: Crypto }).crypto;
  if (g?.getRandomValues) {
    const b = g.getRandomValues(new Uint8Array(6));
    for (const x of b) s += (x % 36).toString(36);
  } else {
    for (let i = 0; i < 6; i++) s += Math.floor(rand() * 36).toString(36);
  }
  return s;
}

/** rapikan teks bebas: buang karakter kendali, pangkas spasi, batasi panjang */
export function cleanText(s: unknown, max: number): string {
  if (typeof s !== 'string') return '';
  // eslint-disable-next-line no-control-regex
  return s.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}

export interface KnownIds {
  missions: Set<string>;
  quizzes: Set<string>;
  challenges: Set<string>;
}

/** validasi data tugas mentah (dari link). Butir yang tidak dikenal dibuang. */
export function sanitizeTugas(raw: unknown, known?: KnownIds): { tugas: Tugas; dropped: number } | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  if (o.v !== 1 || typeof o.id !== 'string' || !ID_RE.test(o.id)) return null;
  const judul = cleanText(o.j, TUGAS_LIMIT.judul);
  if (!judul) return null;
  const kelas = cleanText(o.k, TUGAS_LIMIT.kelas);
  const tenggat = typeof o.d === 'string' && DATE_RE.test(o.d) ? o.d : undefined;
  if (!Array.isArray(o.i)) return null;
  const item: TugasItem[] = [];
  const seen = new Set<string>();
  let dropped = 0;
  for (const x of o.i.slice(0, TUGAS_LIMIT.item * 2)) {
    if (typeof x !== 'string') {
      dropped++;
      continue;
    }
    const k = x[0] as ItemKind;
    const id = x.slice(2);
    const okShape = (k === 'm' || k === 'q' || k === 'c') && x[1] === ':' && ITEM_ID_RE.test(id);
    const okKnown =
      !known || (k === 'm' ? known.missions.has(id) : k === 'q' ? known.quizzes.has(id) : known.challenges.has(id));
    if (!okShape || !okKnown || seen.has(x) || item.length >= TUGAS_LIMIT.item) {
      dropped++;
      continue;
    }
    seen.add(x);
    item.push({ k, id });
  }
  if (!item.length) return null;
  return { tugas: { v: 1, id: o.id, judul, kelas, tenggat, item }, dropped };
}

function tugasToWire(t: Tugas) {
  return { v: 1, id: t.id, j: t.judul, k: t.kelas, ...(t.tenggat ? { d: t.tenggat } : {}), i: t.item.map(itemKey) };
}

/** kode tugas untuk URL: 'z' + deflate-raw base64url, atau 'j' + JSON base64url bila kompresi tidak tersedia */
export async function encodeTugas(t: Tugas): Promise<string> {
  const bytes = utf8(JSON.stringify(tugasToWire(t)));
  if (hasCompression()) {
    try {
      const z = await pipeBytes(bytes, new CompressionStream('deflate-raw'));
      if (z.length < bytes.length) return 'z' + b64urlEncode(z);
    } catch {
      /* jatuh ke JSON polos */
    }
  }
  return 'j' + b64urlEncode(bytes);
}

/** kebalikan encodeTugas; null bila kode rusak */
export async function decodeTugas(code: string, known?: KnownIds): Promise<{ tugas: Tugas; dropped: number } | null> {
  if (!code || code.length > 4000) return null;
  const raw = b64urlDecode(code.slice(1));
  if (!raw) return null;
  let bytes: Uint8Array = raw;
  if (code[0] === 'z') {
    if (!hasCompression()) return null;
    try {
      bytes = await pipeBytes(raw, new DecompressionStream('deflate-raw'));
    } catch {
      return null;
    }
  } else if (code[0] !== 'j') return null;
  const txt = fromUtf8(bytes);
  if (txt === null) return null;
  try {
    return sanitizeTugas(JSON.parse(txt), known);
  } catch {
    return null;
  }
}

export const TUGAS_HASH = 'tugas';

/** ambil kode tugas dari hash URL ("#tugas=…") */
export function readTugasHash(hash: string): string | null {
  const h = hash.startsWith('#') ? hash.slice(1) : hash;
  for (const part of h.split('&')) {
    const [k, v] = part.split('=');
    if (k === TUGAS_HASH && v) return decodeURIComponent(v);
  }
  return null;
}

export function tugasLink(base: string, code: string): string {
  return `${base.split('#')[0]}#${TUGAS_HASH}=${code}`;
}

/** apakah tanggal hari ini (YYYY-MM-DD lokal) sudah lewat tenggat */
export function lewatTenggat(tenggat: string | undefined, now = new Date()): boolean {
  if (!tenggat) return false;
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  return today > tenggat;
}

// ───────── kode hasil siswa ─────────

export interface HasilSiswa {
  /** id tugas */
  a: string;
  /** nama siswa (diketik siswa) */
  n: string;
  /** waktu pembuatan kode, menit sejak epoch Unix */
  t: number;
  /** jenis butir berurutan, mis. "mqc" */
  k: string;
  /** nilai per butir 0–100; -1 = belum dikerjakan */
  r: number[];
}

export const HASIL_PREFIX = 'DV1';

export function hasilFromProgress(t: Tugas, nama: string, progres: Record<string, number>, now = Date.now()): HasilSiswa {
  return {
    a: t.id,
    n: cleanText(nama, TUGAS_LIMIT.nama),
    t: Math.floor(now / 60000),
    k: t.item.map((it) => it.k).join(''),
    r: t.item.map((it) => {
      const v = progres[itemKey(it)];
      return typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(100, Math.round(v))) : -1;
    }),
  };
}

/** "DV1.<payload base64url>.<checksum>" — tanpa spasi, aman disalin lewat chat */
export function encodeHasil(h: HasilSiswa): string {
  const payload = b64urlEncode(utf8(JSON.stringify([h.a, h.n, h.t, h.k, h.r.join(',')])));
  const body = `${HASIL_PREFIX}.${payload}`;
  return `${body}.${sum6(body)}`;
}

export type DecodeHasilResult = { ok: true; hasil: HasilSiswa } | { ok: false; error: string };

export function decodeHasil(code: string): DecodeHasilResult {
  const c = code.trim();
  const parts = c.split('.');
  if (parts.length !== 3 || parts[0] !== HASIL_PREFIX) return { ok: false, error: 'Bukan kode hasil DEV-IO' };
  const body = `${parts[0]}.${parts[1]}`;
  if (sum6(body) !== parts[2]) return { ok: false, error: 'Checksum tidak cocok (kode terpotong atau salah salin)' };
  const bytes = b64urlDecode(parts[1]);
  const txt = bytes && fromUtf8(bytes);
  if (!txt) return { ok: false, error: 'Isi kode rusak' };
  let arr: unknown;
  try {
    arr = JSON.parse(txt);
  } catch {
    return { ok: false, error: 'Isi kode rusak' };
  }
  if (!Array.isArray(arr) || arr.length !== 5) return { ok: false, error: 'Format kode tidak dikenal' };
  const [a, n, t, k, r] = arr as unknown[];
  if (typeof a !== 'string' || !ID_RE.test(a)) return { ok: false, error: 'Id tugas tidak sah' };
  if (typeof n !== 'string' || !cleanText(n, TUGAS_LIMIT.nama)) return { ok: false, error: 'Nama kosong' };
  if (typeof t !== 'number' || !Number.isInteger(t) || t < 0) return { ok: false, error: 'Waktu tidak sah' };
  if (typeof k !== 'string' || !/^[mqc]{1,40}$/.test(k)) return { ok: false, error: 'Daftar butir tidak sah' };
  if (typeof r !== 'string') return { ok: false, error: 'Nilai tidak sah' };
  const nums = r === '' ? [] : r.split(',').map(Number);
  if (nums.length !== k.length || nums.some((x) => !Number.isInteger(x) || x < -1 || x > 100)) {
    return { ok: false, error: 'Nilai tidak sah' };
  }
  return { ok: true, hasil: { a, n: cleanText(n, TUGAS_LIMIT.nama), t, k, r: nums } };
}

export interface BatchResult {
  ok: HasilSiswa[];
  bad: { code: string; error: string }[];
}

/** pisahkan teks tempelan (banyak kode, dipisah spasi/baris/koma/titik koma) */
export function parseHasilBatch(text: string): BatchResult {
  const out: BatchResult = { ok: [], bad: [] };
  const seen = new Set<string>();
  for (const tok of text.split(/[\s,;]+/)) {
    const code = tok.trim().replace(/^["'“”]+|["'“”]+$/g, '');
    if (!code || seen.has(code)) continue;
    seen.add(code);
    const r = decodeHasil(code);
    if (r.ok) out.ok.push(r.hasil);
    else out.bad.push({ code: code.length > 48 ? code.slice(0, 45) + '…' : code, error: r.error });
  }
  return out;
}

// ───────── rekap kelas ─────────

export interface RekapRow {
  nama: string;
  hasil: HasilSiswa;
  /** butir selesai (nilai ≥ 0) */
  selesai: number;
  /** rata-rata semua butir, butir belum dikerjakan = 0 */
  rata: number;
  /** jumlah kode lama dari siswa yang sama yang digantikan */
  ganda: number;
}

const normName = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim();

/** kelompokkan per siswa (kode terbaru menang) untuk satu tugas */
export function rekapRows(list: HasilSiswa[], tugasId: string | null): RekapRow[] {
  const by = new Map<string, { h: HasilSiswa; n: number }>();
  for (const h of list) {
    if (tugasId && h.a !== tugasId) continue;
    const key = `${h.a}|${normName(h.n)}`;
    const prev = by.get(key);
    if (!prev) by.set(key, { h, n: 0 });
    else by.set(key, { h: h.t >= prev.h.t ? h : prev.h, n: prev.n + 1 });
  }
  return [...by.values()].map(({ h, n }) => ({
    nama: h.n,
    hasil: h,
    selesai: h.r.filter((x) => x >= 0).length,
    rata: h.r.length ? Math.round(h.r.reduce((a, x) => a + Math.max(0, x), 0) / h.r.length) : 0,
    ganda: n,
  }));
}

/** kolom urut: 'nama' | 'waktu' | 'rata' | 'selesai' | indeks butir (angka) */
export type SortKey = 'nama' | 'waktu' | 'rata' | 'selesai' | number;

export function sortRows(rows: RekapRow[], key: SortKey, dir: 'asc' | 'desc'): RekapRow[] {
  const val = (r: RekapRow): number | string =>
    key === 'nama' ? normName(r.nama) : key === 'waktu' ? r.hasil.t : key === 'rata' ? r.rata : key === 'selesai' ? r.selesai : r.hasil.r[key] ?? -1;
  const s = [...rows].sort((a, b) => {
    const x = val(a);
    const y = val(b);
    const c = typeof x === 'string' && typeof y === 'string' ? x.localeCompare(y, 'id') : (x as number) - (y as number);
    return c || normName(a.nama).localeCompare(normName(b.nama), 'id');
  });
  return dir === 'desc' ? s.reverse() : s;
}

export function fmtWaktu(menit: number): string {
  const d = new Date(menit * 60000);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

const csvCell = (v: string | number) => {
  const s = String(v);
  return /[",;\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** CSV (RFC 4180, koma) dengan BOM agar Excel membaca UTF-8 */
export function rekapCsv(rows: RekapRow[], labels: string[], kelas = ''): string {
  const head = ['Nama', 'Kelas', ...labels, 'Selesai', 'Rata-rata (belum = 0)', 'Waktu kode'];
  const lines = [head.map(csvCell).join(',')];
  for (const r of rows) {
    lines.push(
      [r.nama, kelas, ...labels.map((_, i) => (r.hasil.r[i] ?? -1) < 0 ? 'belum' : r.hasil.r[i]), `${r.selesai}/${r.hasil.r.length}`, r.rata, fmtWaktu(r.hasil.t)]
        .map(csvCell)
        .join(','),
    );
  }
  return '﻿' + lines.join('\r\n') + '\r\n';
}
