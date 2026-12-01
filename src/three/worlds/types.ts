// Kontrak tampilan 3D sebuah dunia (satuan adegan = mm, sumbu Y ke atas).
import type { FC } from 'react';
import type { WorldLogic } from '../../sim/world';

export interface WorldCam {
  id: string;
  label: string;
  pos: [number, number, number];
  target: [number, number, number];
}

export interface WorldViewModule {
  /** preset kamera; yang pertama dipakai saat masuk */
  cams: WorldCam[];
  /** objek dunia; baca keadaan dari `logic` (di-cast ke kelas dunia) dan `live.parts` di useFrame */
  View: FC<{ logic: WorldLogic }>;
  /**
   * terang langit 0 (malam) … 1 (siang terik) untuk dunia dengan siang-malam; bila ada,
   * matahari, cahaya sekitar, dan warna langit panggung mengikutinya.
   */
  daylight?: (logic: WorldLogic) => number;
}
