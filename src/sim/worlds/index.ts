// Registri Mode Dunia: dunia nyata tiruan per misi.
import type { WorldDef, WorldPart } from '../world';
import { GARASI } from './garasi';
import { KERETA } from './kereta';
import { PERSIMPANGAN } from './persimpangan';
import { RADAR } from './radar';
import { SUNGAI } from './sungai';
import { TANDON } from './tandon';

export const WORLDS: WorldDef[] = [KERETA, PERSIMPANGAN, GARASI, TANDON, SUNGAI, RADAR];

export const worldById = (id: string | null | undefined): WorldDef | undefined =>
  id ? WORLDS.find((w) => w.id === id) : undefined;

/** dunia untuk misi ini (bila rangkaian di meja cocok) */
export function worldForMission(missionId: string, parts: WorldPart[]): WorldDef | undefined {
  return WORLDS.find((w) => w.missions.includes(missionId) && w.fits(parts));
}
