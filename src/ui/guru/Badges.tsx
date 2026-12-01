import type { CurriculumInfo } from '../../lab/curriculum';
import { JENJANG_CLASS } from './common';

/** lencana kecil jenjang & mapel; `full` juga menampilkan fase dan semua mapel */
export function SchoolBadges({ info, full = false }: { info: CurriculumInfo | undefined; full?: boolean }) {
  if (!info) return null;
  const mapel = full ? info.mapel : info.mapel.slice(0, 2);
  const more = info.mapel.length - mapel.length;
  return (
    <span className={`g-badges ${full ? 'g-badges-full' : ''}`}>
      <span className="g-sr">Jenjang:</span>
      {info.jenjang.map((j) => (
        <span key={j} className={`g-jj ${JENJANG_CLASS[j]}`}>{j}</span>
      ))}
      <span className="g-sr">Mapel:</span>
      {mapel.map((m) => (
        <span key={m} className="g-mp">{m}</span>
      ))}
      {more > 0 && <span className="g-mp g-mp-more" title={info.mapel.slice(mapel.length).join(', ')}>+{more}</span>}
      {full && info.fase && info.fase.length > 0 && <span className="g-fase">Fase {info.fase.join('/')}</span>}
    </span>
  );
}
