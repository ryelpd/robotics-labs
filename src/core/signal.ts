// Analisis sinyal sederhana untuk penilai: potongan level dari sampel waktu.

export interface Sample {
  t: number;
  v: number;
}

/** potongan level berurutan dari sampel (tanpa potongan pertama/terakhir yang terpotong) */
export function segments(samples: Sample[], threshold = 0.5): { level: 0 | 1; ms: number }[] {
  const out: { level: 0 | 1; ms: number }[] = [];
  if (samples.length < 2) return out;
  let level: 0 | 1 = samples[0].v > threshold ? 1 : 0;
  let start = samples[0].t;
  let first = true;
  for (const s of samples) {
    const l: 0 | 1 = s.v > threshold ? 1 : 0;
    if (l !== level) {
      if (!first) out.push({ level, ms: s.t - start });
      first = false;
      level = l;
      start = s.t;
    }
  }
  return out;
}
