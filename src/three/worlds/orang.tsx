// Penghuni sederhana (mm, tinggi ±1650) untuk dunia diorama rumah: kaki & lengan berayun saat berjalan.
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { Box, std } from '../kit';

export function usePeopleMats() {
  const m = useMemo(
    () => ({
      skin: [std('#e0b48a', 0.7), std('#c98f62', 0.7), std('#9c6a44', 0.7)],
      shirts: ['#d9534f', '#3a7bd5', '#f0ad4e', '#5cb85c', '#8e5bd1', '#e46aa6'].map((c) => std(c, 0.75)),
      pants: [std('#2f3b52', 0.85), std('#4a3b2e', 0.85), std('#55606e', 0.85)],
      hair: std('#1d1a18', 0.8),
      hijab: std('#5e7fb0', 0.8),
      shoe: std('#222', 0.8),
    }),
    [],
  );
  useEffect(
    () => () => {
      for (const v of Object.values(m)) for (const x of Array.isArray(v) ? v : [v]) x.dispose();
    },
    [m],
  );
  return m;
}
export type PeopleMats = ReturnType<typeof usePeopleMats>;

/** pegangan objek tiap orang, diisi lewat ref */
export interface Rig {
  g: THREE.Group | null;
  legL: THREE.Group | null;
  legR: THREE.Group | null;
  armL: THREE.Group | null;
  armR: THREE.Group | null;
  /** benda di tangan kanan (senter HP, kunci) */
  hand: THREE.Group | null;
}
export const newRig = (): Rig => ({ g: null, legL: null, legR: null, armL: null, armR: null, hand: null });

/** satu orang menghadap +x; `look` memilih warna baju/kulit/celana */
export function Person({ rig, m, look, children }: { rig: Rig; m: PeopleMats; look: number; children?: React.ReactNode }) {
  const skin = m.skin[look % m.skin.length];
  const shirt = m.shirts[look % m.shirts.length];
  const pants = m.pants[look % m.pants.length];
  const hijab = look % 3 === 1;
  return (
    <group ref={(el) => { rig.g = el; }} visible={false}>
      {[-1, 1].map((sz) => (
        <group key={sz} ref={(el) => { if (sz < 0) rig.legL = el; else rig.legR = el; }} position={[0, 820, sz * 90]}>
          <Box s={[130, 780, 120]} p={[0, -400, 0]} m={pants} />
          <Box s={[220, 70, 120]} p={[40, -800, 0]} m={m.shoe} />
        </group>
      ))}
      <Box s={[230, 600, 360]} p={[0, 1120, 0]} m={shirt} />
      {[-1, 1].map((sz) => (
        <group key={sz} ref={(el) => { if (sz < 0) rig.armL = el; else rig.armR = el; }} position={[0, 1380, sz * 225]}>
          <Box s={[100, 560, 100]} p={[0, -270, 0]} m={shirt} />
          <Box s={[90, 90, 90]} p={[0, -590, 0]} m={skin} />
          {sz > 0 && <group ref={(el) => { rig.hand = el; }} position={[60, -600, 0]}>{children}</group>}
        </group>
      ))}
      <Box s={[90, 80, 90]} p={[0, 1460, 0]} m={skin} />
      <Box s={[210, 220, 200]} p={[10, 1600, 0]} m={skin} />
      {hijab ? (
        <Box s={[200, 250, 240]} p={[-35, 1630, 0]} m={m.hijab} />
      ) : (
        <Box s={[220, 70, 210]} p={[-5, 1730, 0]} m={m.hair} />
      )}
    </group>
  );
}

/** pose berjalan: `phase` naik terus saat bergerak */
export function poseWalk(r: Rig, phase: number, moving: boolean) {
  const sw = moving ? Math.sin(phase) * 0.45 : 0;
  if (r.legL) r.legL.rotation.z = sw;
  if (r.legR) r.legR.rotation.z = -sw;
  if (r.armL) r.armL.rotation.z = -sw * 0.7;
  if (r.armR) r.armR.rotation.z = sw * 0.7;
}
