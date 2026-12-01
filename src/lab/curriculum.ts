// Pemetaan misi ke kurikulum sekolah (Kurikulum Merdeka): jenjang, mapel, fase, tujuan pembelajaran,
// bahan LKPD (tabel pengamatan & pertanyaan refleksi), dan kuis singkat.
// Data dipisah per area agar setiap paket misi mengisi filenya sendiri.
import { CUR_BASE } from './curriculum-base';
import { CUR_LISTRIK } from './curriculum-listrik';
import { CUR_FISIKA } from './curriculum-fisika';
import { CUR_SD } from './curriculum-sd';
import { CUR_P5 } from './curriculum-p5';

export type Jenjang = 'SD' | 'SMP' | 'SMA';
export type Mapel = 'IPA' | 'Fisika' | 'Kimia' | 'Biologi' | 'Matematika' | 'Informatika' | 'Koding & KA' | 'P5';
/** fase Kurikulum Merdeka: B (SD 3–4), C (SD 5–6), D (SMP), E (SMA 10), F (SMA 11–12) */
export type Fase = 'B' | 'C' | 'D' | 'E' | 'F';

export interface KuisItem {
  q: string;
  pilihan: string[];
  /** indeks jawaban benar di `pilihan` */
  benar: number;
  /** penjelasan singkat setelah menjawab */
  alasan?: string;
}

export interface CurriculumInfo {
  jenjang: Jenjang[];
  mapel: Mapel[];
  fase?: Fase[];
  /** tujuan pembelajaran (1–3 butir, kalimat "Peserta didik dapat …") */
  tujuan: string[];
  /** tabel pengamatan untuk LKPD (judul kolom; baris kosong untuk diisi siswa) */
  tabel?: { kolom: string[]; baris: number };
  /** pertanyaan refleksi / analisis di LKPD */
  pertanyaan?: string[];
  /** kuis pilihan ganda setelah misi (3–5 soal) */
  kuis?: KuisItem[];
}

export const CURRICULUM: Record<string, CurriculumInfo> = {
  ...CUR_BASE,
  ...CUR_LISTRIK,
  ...CUR_FISIKA,
  ...CUR_SD,
  ...CUR_P5,
};

export const curriculumOf = (missionId: string): CurriculumInfo | undefined => CURRICULUM[missionId];
