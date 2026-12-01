// Tulis ulang kode misi berblok di src/lab/missions-sd.ts dari blok awalnya:
//   npx tsx scripts/blocks-gen.ts
// Setiap misi berblok punya penanda  // <gen ID NAMA_KONSTANTA> … // </gen>  di file itu.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { MISSIONS_SD } from '../src/lab/missions-sd';
import { generateFromJson } from '../src/blocks/generator';

const file = fileURLToPath(new URL('../src/lab/missions-sd.ts', import.meta.url));
let src = readFileSync(file, 'utf8');
const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$\{/g, '\\${');
let n = 0;
src = src.replace(/\/\/ <gen ([\w-]+) (\w+)>\n[\s\S]*?\/\/ <\/gen>/g, (_all, id: string, name: string) => {
  const m = MISSIONS_SD.find((x) => x.id === id);
  if (!m?.blocks) throw new Error(`misi ${id} tidak punya blok`);
  n++;
  return `// <gen ${id} ${name}>\nconst ${name} = \`${esc(generateFromJson(m.blocks).code)}\`;\n// </gen>`;
});
writeFileSync(file, src);
console.log(`${n} kode misi ditulis ulang dari blok.`);
