// Registri tampilan 3D Mode Dunia.
import type { WorldViewModule } from './types';
import { DAPUR_VIEW } from './dapur';
import { GARASI_VIEW } from './garasi';
import { JEMURAN_VIEW } from './jemuran';
import { KIPAS_VIEW, TIRAI_VIEW } from './kamar';
import { KERETA_VIEW } from './kereta';
import { KORIDOR_VIEW } from './koridor';
import { PERSIMPANGAN_VIEW } from './persimpangan';
import { RADAR_VIEW } from './radar';
import { SUNGAI_VIEW } from './sungai';
import { TANDON_VIEW } from './tandon';

export const WORLD_VIEWS: Record<string, WorldViewModule> = {
  'rel-kereta': KERETA_VIEW,
  persimpangan: PERSIMPANGAN_VIEW,
  garasi: GARASI_VIEW,
  'tandon-rumah': TANDON_VIEW,
  'sungai-banjir': SUNGAI_VIEW,
  radar: RADAR_VIEW,
  koridor: KORIDOR_VIEW,
  jemuran: JEMURAN_VIEW,
  'dapur-lpg': DAPUR_VIEW,
  'kamar-tirai': TIRAI_VIEW,
  'kamar-kipas': KIPAS_VIEW,
};
