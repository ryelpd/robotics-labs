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
}
