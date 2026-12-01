// Registri Mode Dunia: dunia nyata tiruan per misi.
import type { WorldDef, WorldPart } from '../world';
import { DAPUR } from './dapur';
import { GARASI } from './garasi';
import { JEMURAN } from './jemuran';
import { KORIDOR } from './koridor';
import { KERETA } from './kereta';
import { KIPAS } from './kipas';
import { PERSIMPANGAN } from './persimpangan';
import { RADAR } from './radar';
import { SUNGAI } from './sungai';
import { TANDON } from './tandon';
import { TIRAI } from './tirai';

export const WORLDS: WorldDef[] = [KERETA, PERSIMPANGAN, GARASI, TANDON, SUNGAI, RADAR, KORIDOR, JEMURAN, DAPUR, TIRAI, KIPAS];

export const worldById = (id: string | null | undefined): WorldDef | undefined =>
  id ? WORLDS.find((w) => w.id === id) : undefined;

/** dunia untuk misi ini (bila rangkaian di meja cocok) */
export function worldForMission(missionId: string, parts: WorldPart[]): WorldDef | undefined {
  return WORLDS.find((w) => w.missions.includes(missionId) && w.fits(parts));
}
