// Mode Kelas (tanpa server) untuk guru: "Buat tugas" menghasilkan link berisi tugas,
// "Rekap kelas" mengumpulkan kode hasil siswa menjadi tabel yang bisa diurutkan & diekspor CSV.
import { useEffect, useMemo, useState } from 'react';
import { CHALLENGES } from '../../lab/challenges';
import {
  ITEM_KIND_LABEL,
  JENJANG_LIST,
  TUGAS_LIMIT,
  cleanText,
  decodeTugas,
  encodeTugas,
  fmtWaktu,
  itemKey,
  matchesSchool,
  newTugasId,
  parseHasilBatch,
  readTugasHash,
  rekapCsv,
  rekapRows,
  sortRows,
  tugasLink,
  type ItemKind,
  type JenjangFilter,
  type SortKey,
  type Tugas,
  type TugasItem,
} from '../../lab/guru';
import { loadGuruTugas, saveGuruTugas, useGuru } from '../../lab/guru-store';
import { MISSIONS } from '../../lab/missions';
import { useLab } from '../../lab/store';
import { SchoolBadges } from './Badges';
import { itemShort, itemTitle, knownIds, useCurriculum } from './common';
import { GuruDialog } from './GuruDialog';
import { HonestNote } from './HonestNote';
import './kelas.css';

type Saved = Tugas & { code?: string; dibuat?: number };

const baseUrl = () => `${window.location.origin}${window.location.pathname}${window.location.search}`;

async function copyText(text: string, okMsg: string) {
  try {
    await navigator.clipboard.writeText(text);
    useLab.getState().showToast('ok', okMsg);
  } catch {
    useLab.getState().showToast('warn', 'Gagal menyalin otomatis — pilih teksnya lalu salin manual.');
  }
}

function download(filename: string, text: string, mime: string) {
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ───────── Buat tugas ─────────

function BuatTugas({ saved, setSaved, goRekap }: { saved: Saved[]; setSaved: (s: Saved[]) => void; goRekap: (id: string) => void }) {
  const cur = useCurriculum();
  const [judul, setJudul] = useState('');
  const [kelas, setKelas] = useState('');
  const [tenggat, setTenggat] = useState('');
  const [items, setItems] = useState<TugasItem[]>([]);
  const [q, setQ] = useState('');
  const [jj, setJj] = useState<JenjangFilter>('semua');
  const [made, setMade] = useState<{ link: string; tugas: Tugas } | null>(null);
  const [busy, setBusy] = useState(false);

  const has = (k: ItemKind, id: string) => items.some((it) => it.k === k && it.id === id);
  const toggle = (k: ItemKind, id: string) => {
    setMade(null);
    setItems((cur) =>
      cur.some((it) => it.k === k && it.id === id)
        ? cur.filter((it) => !(it.k === k && it.id === id))
        : cur.length >= TUGAS_LIMIT.item
          ? cur
          : [...cur, { k, id }],
    );
  };
  const move = (i: number, d: -1 | 1) => {
    setMade(null);
    setItems((cur) => {
      const j = i + d;
      if (j < 0 || j >= cur.length) return cur;
      const n = [...cur];
      [n[i], n[j]] = [n[j], n[i]];
      return n;
    });
  };

  const missions = useMemo(() => {
    const s = q.trim().toLowerCase();
    return MISSIONS.filter(
      (m) =>
        m.wires.length > 0 &&
        matchesSchool(m.id, cur, jj, 'semua') &&
        (!s || `${m.no} ${m.title} ${m.tagline}`.toLowerCase().includes(s)),
    );
  }, [q, jj, cur]);
  const challenges = useMemo(() => {
    const s = q.trim().toLowerCase();
    return CHALLENGES.filter((c) => !s || `${c.no} ${c.title} ${c.tagline}`.toLowerCase().includes(s));
  }, [q]);

  const canMake = cleanText(judul, TUGAS_LIMIT.judul).length > 0 && items.length > 0 && !busy;

  const make = async () => {
    if (!canMake) return;
    setBusy(true);
    const tugas: Tugas = {
      v: 1,
      id: newTugasId(),
      judul: cleanText(judul, TUGAS_LIMIT.judul),
      kelas: cleanText(kelas, TUGAS_LIMIT.kelas),
      tenggat: tenggat || undefined,
      item: items,
    };
    const code = await encodeTugas(tugas);
    const link = tugasLink(baseUrl(), code);
    setMade({ link, tugas });
    const next = [{ ...tugas, code, dibuat: Date.now() }, ...saved.filter((s) => s.id !== tugas.id)];
    setSaved(next);
    saveGuruTugas(next);
    setBusy(false);
  };

  return (
    <div className="g-buat">
      <div className="g-form">
        <label className="g-field">
          <span>Judul tugas *</span>
          <input
            data-autofocus
            value={judul}
            maxLength={TUGAS_LIMIT.judul}
            onChange={(e) => {
              setJudul(e.target.value);
              setMade(null);
            }}
            placeholder="mis. Praktikum rangkaian LED"
          />
        </label>
        <label className="g-field">
          <span>Kelas</span>
          <input
            value={kelas}
            maxLength={TUGAS_LIMIT.kelas}
            onChange={(e) => {
              setKelas(e.target.value);
              setMade(null);
            }}
            placeholder="mis. VIII-B"
          />
        </label>
        <label className="g-field g-field-date">
          <span>Tenggat (opsional)</span>
          <input
            type="date"
            value={tenggat}
            onChange={(e) => {
              setTenggat(e.target.value);
              setMade(null);
            }}
          />
        </label>
      </div>

      <div className="g-picker">
        <div className="g-picker-head">
          <input
            type="search"
            className="g-search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Cari misi atau tantangan…"
            aria-label="Cari misi atau tantangan"
          />
          <div className="g-seg" role="group" aria-label="Jenjang">
            {(['semua', ...JENJANG_LIST] as JenjangFilter[]).map((j) => (
              <button key={j} type="button" className={`chip ${jj === j ? 'on' : ''}`} aria-pressed={jj === j} onClick={() => setJj(j)}>
                {j === 'semua' ? 'Semua' : j}
              </button>
            ))}
          </div>
        </div>
        <div className="g-picker-list" role="group" aria-label="Pilih butir tugas">
          {missions.map((m) => {
            const info = cur?.[m.id];
            const nq = info?.kuis?.length ?? 0;
            return (
              <div key={m.id} className="g-pick-row">
                <div className="g-pick-t">
                  <b>
                    #{m.no} {m.title}
                  </b>
                  <SchoolBadges info={info} />
                </div>
                <label className="g-check">
                  <input type="checkbox" aria-label={`Misi #${m.no} ${m.title}`} checked={has('m', m.id)} onChange={() => toggle('m', m.id)} />
                  <span>Misi</span>
                </label>
                <label className={`g-check ${nq ? '' : 'g-off'}`}>
                  <input type="checkbox" aria-label={`Kuis misi #${m.no} ${m.title}`} disabled={!nq} checked={has('q', m.id)} onChange={() => toggle('q', m.id)} />
                  <span>Kuis{nq ? ` (${nq})` : ''}</span>
                </label>
              </div>
            );
          })}
          {jj === 'semua' && challenges.length > 0 && <div className="g-pick-sep">Tantangan bernilai otomatis</div>}
          {jj === 'semua' &&
            challenges.map((c) => (
              <div key={c.id} className="g-pick-row">
                <div className="g-pick-t">
                  <b>
                    {c.no} {c.title}
                  </b>
                  <span className="g-muted">{c.tagline}</span>
                </div>
                <label className="g-check">
                  <input type="checkbox" aria-label={`Tantangan ${c.no} ${c.title}`} checked={has('c', c.id)} onChange={() => toggle('c', c.id)} />
                  <span>Tantangan</span>
                </label>
              </div>
            ))}
          {missions.length === 0 && (jj !== 'semua' || challenges.length === 0) && <p className="g-muted">Tidak ada yang cocok.</p>}
        </div>
      </div>

      <div className="g-chosen">
        <div className="g-sub">
          Butir terpilih ({items.length}/{TUGAS_LIMIT.item})
        </div>
        {items.length === 0 ? (
          <p className="g-muted">Centang misi, kuis, atau tantangan di atas.</p>
        ) : (
          <ol>
            {items.map((it, i) => (
              <li key={itemKey(it)}>
                <span className={`g-kind g-kind-${it.k}`}>{ITEM_KIND_LABEL[it.k]}</span>
                <span className="g-chosen-t">{itemTitle(it)}</span>
                <button type="button" className="g-mini" onClick={() => move(i, -1)} disabled={i === 0} aria-label={`Naikkan ${itemTitle(it)}`}>
                  ↑
                </button>
                <button type="button" className="g-mini" onClick={() => move(i, 1)} disabled={i === items.length - 1} aria-label={`Turunkan ${itemTitle(it)}`}>
                  ↓
                </button>
                <button type="button" className="g-mini" onClick={() => toggle(it.k, it.id)} aria-label={`Hapus ${itemTitle(it)}`}>
                  ✕
                </button>
              </li>
            ))}
          </ol>
        )}
        <div className="g-row">
          <button type="button" className="btn btn-run" disabled={!canMake} onClick={make}>
            <span>{busy ? 'Membuat…' : 'Buat link tugas'}</span>
          </button>
          {!cleanText(judul, TUGAS_LIMIT.judul) && <span className="g-muted">Isi judul tugas dulu.</span>}
        </div>
      </div>

      {made && (
        <div className="g-made" role="status">
          <div className="g-sub">Link tugas siap dibagikan</div>
          <div className="g-copy">
            <input readOnly value={made.link} aria-label="Link tugas" onFocus={(e) => e.currentTarget.select()} />
            <button type="button" className="btn" onClick={() => copyText(made.link, 'Link tugas disalin.')}>
              <span>Salin link</span>
            </button>
          </div>
          <p className="g-muted">
            Link hanya berisi judul, kelas, tenggat, dan daftar butir yang kamu pilih — tanpa data siswa. Bagikan lewat
            grup kelas/LMS. Tugas ini juga tersimpan di perangkat ini untuk rekap (id <code>{made.tugas.id}</code>).
          </p>
          <div className="g-row">
            <a className="btn" href={made.link} target="_blank" rel="noopener noreferrer">
              <span>Coba sebagai siswa ↗</span>
            </a>
            <button type="button" className="btn" onClick={() => goRekap(made.tugas.id)}>
              <span>Ke rekap tugas ini</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// ───────── Rekap kelas ─────────

function Rekap({ saved, setSaved, initialId }: { saved: Saved[]; setSaved: (s: Saved[]) => void; initialId: string | null }) {
  const cur = useCurriculum();
  const [text, setText] = useState('');
  const [sel, setSel] = useState<string | null>(initialId);
  const [sort, setSort] = useState<{ key: SortKey; dir: 'asc' | 'desc' }>({ key: 'nama', dir: 'asc' });
  const [linkIn, setLinkIn] = useState('');

  const batch = useMemo(() => parseHasilBatch(text), [text]);
  const counts = useMemo(() => {
    const m = new Map<string, number>();
    for (const h of batch.ok) m.set(h.a, (m.get(h.a) ?? 0) + 1);
    return m;
  }, [batch]);
  // pilih otomatis tugas dengan kode terbanyak bila belum ada pilihan yang cocok
  useEffect(() => {
    if (sel && (counts.has(sel) || saved.some((s) => s.id === sel))) return;
    const top = [...counts].sort((a, b) => b[1] - a[1])[0];
    if (top) setSel(top[0]);
  }, [counts, sel, saved]);

  const tugas = saved.find((s) => s.id === sel) ?? null;
  const rows = useMemo(() => sortRows(rekapRows(batch.ok, sel), sort.key, sort.dir), [batch, sel, sort]);
  const first = rows[0]?.hasil;
  const mismatch = tugas ? rows.filter((r) => r.hasil.k !== tugas.item.map((it) => it.k).join('')).length : 0;
  const labels: string[] = tugas
    ? tugas.item.map(itemShort)
    : first
      ? [...first.k].map((k, i) => `Butir ${i + 1} (${ITEM_KIND_LABEL[k as ItemKind]})`)
      : [];
  const kinds = tugas ? tugas.item.map((it) => it.k) : first ? ([...first.k] as ItemKind[]) : [];
  const other = batch.ok.length - batch.ok.filter((h) => h.a === sel).length;

  const head = (key: SortKey, label: string, title?: string) => {
    const on = sort.key === key;
    return (
      <th key={String(key)} scope="col" aria-sort={on ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'} title={title}>
        <button
          type="button"
          onClick={() => setSort({ key, dir: on && sort.dir === 'asc' ? 'desc' : key === 'nama' ? 'asc' : on ? 'asc' : 'desc' })}
        >
          {label}
          <span aria-hidden className="g-sort">{on ? (sort.dir === 'asc' ? '▲' : '▼') : '↕'}</span>
        </button>
      </th>
    );
  };

  const importLink = async () => {
    const code = readTugasHash(linkIn.includes('#') ? linkIn.slice(linkIn.indexOf('#')) : linkIn);
    const res = code && cur ? await decodeTugas(code, knownIds(cur)) : null;
    if (!res) {
      useLab.getState().showToast('err', 'Link tugas tidak dikenali.');
      return;
    }
    const next = [{ ...res.tugas, code: code!, dibuat: Date.now() }, ...saved.filter((s) => s.id !== res.tugas.id)];
    setSaved(next);
    saveGuruTugas(next);
    setSel(res.tugas.id);
    setLinkIn('');
    useLab.getState().showToast('ok', `Tugas “${res.tugas.judul}” ditambahkan.`);
  };

  const ids = [...new Set([...saved.map((s) => s.id), ...counts.keys()])];

  return (
    <div className="g-rekap">
      <HonestNote />
      <div className="g-rekap-top">
        <label className="g-field">
          <span>Tugas</span>
          <select value={sel ?? ''} onChange={(e) => setSel(e.target.value || null)}>
            <option value="">— pilih tugas —</option>
            {ids.map((id) => {
              const s = saved.find((x) => x.id === id);
              const n = counts.get(id) ?? 0;
              return (
                <option key={id} value={id}>
                  {s ? `${s.judul}${s.kelas ? ` · ${s.kelas}` : ''}` : `Tugas tak dikenal (${id})`} — {n} kode
                </option>
              );
            })}
          </select>
        </label>
        <div className="g-field">
          <span>Tugas dari perangkat lain? Tempel link-nya</span>
          <div className="g-copy">
            <input value={linkIn} onChange={(e) => setLinkIn(e.target.value)} placeholder="https://…#tugas=…" aria-label="Link tugas untuk diimpor" />
            <button type="button" className="btn" disabled={!linkIn.trim()} onClick={importLink}>
              <span>Tambah</span>
            </button>
          </div>
        </div>
      </div>
      <label className="g-field">
        <span>Tempel kode hasil siswa (boleh banyak sekaligus, satu per baris)</span>
        <textarea
          data-autofocus
          rows={5}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="DV1.xxxxx.yyyyyy"
          spellCheck={false}
        />
      </label>
      <p className="g-muted" role="status">
        {batch.ok.length} kode sah · {rows.length} siswa di tugas ini
        {other > 0 && ` · ${other} kode untuk tugas lain`}
        {batch.bad.length > 0 && ` · ${batch.bad.length} ditolak`}
        {mismatch > 0 && ` · ${mismatch} kode tidak cocok dengan susunan butir tugas`}
      </p>
      {batch.bad.length > 0 && (
        <ul className="g-bad">
          {batch.bad.map((b, i) => (
            <li key={i}>
              <code>{b.code}</code> — {b.error}
            </li>
          ))}
        </ul>
      )}
      {sel && !tugas && rows.length > 0 && (
        <p className="g-muted">Tugas ini tidak tersimpan di perangkat ini, jadi kolom diberi nama umum. Tempel link tugasnya di atas untuk nama misi.</p>
      )}
      {rows.length > 0 && (
        <>
          <div className="g-table-wrap">
            <table className="g-table">
              <thead>
                <tr>
                  {head('nama', 'Nama')}
                  {labels.map((l, i) => head(i, l, tugas ? itemTitle(tugas.item[i]) : undefined))}
                  {head('selesai', 'Selesai')}
                  {head('rata', 'Rata-rata', 'Butir yang belum dikerjakan dihitung 0')}
                  {head('waktu', 'Waktu kode')}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={`${r.hasil.a}|${r.nama}`}>
                    <th scope="row">
                      {r.nama}
                      {r.ganda > 0 && <span className="g-dup" title="Kode lama dari siswa yang sama diabaikan"> +{r.ganda} lama</span>}
                    </th>
                    {labels.map((_, i) => {
                      const v = r.hasil.r[i] ?? -1;
                      return (
                        <td key={i} className={v < 0 ? 'g-none' : v >= 70 ? 'g-good' : 'g-low'}>
                          {v < 0 ? '—' : kinds[i] === 'm' ? '✓' : `${v}%`}
                        </td>
                      );
                    })}
                    <td>
                      {r.selesai}/{r.hasil.r.length}
                    </td>
                    <td>
                      <b>{r.rata}%</b>
                    </td>
                    <td className="g-time">{fmtWaktu(r.hasil.t)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="g-row">
            <button
              type="button"
              className="btn btn-run"
              onClick={() =>
                download(
                  `rekap-${(tugas?.judul ?? sel ?? 'kelas').replace(/[^\w-]+/g, '-').toLowerCase()}.csv`,
                  rekapCsv(rows, labels, tugas?.kelas ?? ''),
                  'text/csv;charset=utf-8',
                )
              }
            >
              <span>Unduh CSV</span>
            </button>
            <span className="g-muted">✓ = misi selesai · — = belum dikerjakan</span>
          </div>
        </>
      )}
    </div>
  );
}

// ───────── panel induk ─────────

export default function Kelas({ tab }: { tab: 'buat' | 'rekap' }) {
  const [saved, setSaved] = useState<Saved[]>(() => loadGuruTugas() as Saved[]);
  const [rekapId, setRekapId] = useState<string | null>(saved[0]?.id ?? null);
  const open = (t: 'buat' | 'rekap') => useGuru.getState().open({ kind: 'kelas', tab: t });
  const removeSaved = (id: string) => {
    const s = saved.find((x) => x.id === id);
    if (!s || !window.confirm(`Hapus tugas “${s.judul}” dari daftar di perangkat ini? Link yang sudah dibagikan tetap berlaku.`)) return;
    const next = saved.filter((x) => x.id !== id);
    setSaved(next);
    saveGuruTugas(next);
  };

  return (
    <GuruDialog title="Mode Kelas" kicker="Perangkat guru" size="lg" onClose={() => useGuru.getState().close()}>
      <div className="g-tabs" role="tablist" aria-label="Mode Kelas">
        <button type="button" role="tab" aria-selected={tab === 'buat'} className={`chip ${tab === 'buat' ? 'on' : ''}`} onClick={() => open('buat')}>
          Buat tugas
        </button>
        <button type="button" role="tab" aria-selected={tab === 'rekap'} className={`chip ${tab === 'rekap' ? 'on' : ''}`} onClick={() => open('rekap')}>
          Rekap kelas
        </button>
      </div>
      {tab === 'buat' ? (
        <>
          <p className="g-muted g-intro">
            Pilih misi, kuis, dan tantangan, lalu bagikan link-nya. Siswa mengerjakan di perangkatnya sendiri dan
            mengirim <b>kode hasil</b> kepadamu; tempel semua kode di tab Rekap kelas.
          </p>
          <BuatTugas
            saved={saved}
            setSaved={setSaved}
            goRekap={(id) => {
              setRekapId(id);
              open('rekap');
            }}
          />
          {saved.length > 0 && (
            <div className="g-saved">
              <div className="g-sub">Tugas yang pernah dibuat di perangkat ini</div>
              <ul>
                {saved.map((s) => (
                  <li key={s.id}>
                    <span className="g-saved-t">
                      <b>{s.judul}</b>
                      <span className="g-muted">
                        {s.kelas || 'tanpa kelas'} · {s.item.length} butir{s.tenggat ? ` · tenggat ${s.tenggat}` : ''}
                      </span>
                    </span>
                    {s.code && (
                      <button type="button" className="g-mini g-mini-w" onClick={() => copyText(tugasLink(baseUrl(), s.code!), 'Link tugas disalin.')}>
                        Salin link
                      </button>
                    )}
                    <button
                      type="button"
                      className="g-mini g-mini-w"
                      onClick={() => {
                        setRekapId(s.id);
                        open('rekap');
                      }}
                    >
                      Rekap
                    </button>
                    <button type="button" className="g-mini" onClick={() => removeSaved(s.id)} aria-label={`Hapus ${s.judul}`}>
                      ✕
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <HonestNote />
        </>
      ) : (
        <Rekap saved={saved} setSaved={setSaved} initialId={rekapId} />
      )}
    </GuruDialog>
  );
}
