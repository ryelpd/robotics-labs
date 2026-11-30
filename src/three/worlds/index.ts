// Registri tampilan 3D Mode Dunia.
import type { WorldViewModule } from './types';
import { GARASI_VIEW } from './garasi';
import { KERETA_VIEW } from './kereta';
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
};
