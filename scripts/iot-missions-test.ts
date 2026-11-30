// Uji misi ESP32 IoT 47–49 dengan jaringan tiruan: npx tsx scripts/iot-missions-test.ts
import { createSimulation, type SimulationSession } from '../src/core';
import type { HttpResponse, NetSim } from '../src/sim/net';
import { sanitizeHtml } from '../src/ui/sanitizeHtml';

let pass = 0;
let fail = 0;
function check(name: string, got: unknown, want: unknown, extra?: () => string) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) pass++;
  else fail++;
  console.log(`${ok ? '  ok ' : 'GAGAL'} ${name}${ok ? '' : `\n      dapat: ${JSON.stringify(got)}\n      harap: ${JSON.stringify(want)}${extra ? `\n      ${extra()}` : ''}`}`);
}

const net = (s: SimulationSession) => (s.rt as unknown as { net: NetSim }).net;

function boot(missionId: string): SimulationSession {
  const s = createSimulation({ missionId, autoWire: true, seed: 9 });
  const r = s.start();
  if (!r.ok) throw new Error(`${missionId}: ${JSON.stringify(r)}`);
  return s;
}

const tick = () => new Promise<void>((r) => setTimeout(r, 0));

async function runUntil(s: SimulationSession, cond: () => boolean, maxMs: number): Promise<boolean> {
  for (let t = 0; t < maxMs; t += 20) {
    if (cond()) return true;
    s.step(0.02);
    if (t % 200 === 0) await tick();
  }
  return cond();
}

/** kirim permintaan dan majukan simulasi sampai sketsa menjawab */
async function http(s: SimulationSession, url: string, maxMs = 3000): Promise<HttpResponse | null> {
  let res: HttpResponse | null = null;
  const { done } = net(s).request('GET', url);
  done.then((r) => { res = r; });
  for (let t = 0; t < maxMs && !res; t += 20) {
    s.step(0.02);
    await tick();
  }
  return res;
}

async function main() {
  // ── 47 Saklar lampu lewat web ──
  {
    const s = boot('saklar-web-esp32');
    const up = await runUntil(s, () => net(s).server.listening, 5000);
    check('47: web server aktif setelah WiFi tersambung', up, true);
    check('47: rute terdaftar', [...net(s).server.routes].sort(), ['/', '/kamar', '/teras']);
    const home = await http(s, '/');
    check('47: halaman utama 200', home?.status, 200);
    check('47: halaman berisi judul', /Rumah Pintar/.test(home?.body ?? ''), true);
    check('47: tautan tombol aman setelah sanitasi', /href="\/teras\?nyala=1"/.test(sanitizeHtml(home?.body ?? '')), true);
    const on = await http(s, '/teras?nyala=1');
    s.runFor(100);
    check('47: /teras?nyala=1 menyalakan lampu teras', (s.snapshot().parts.teras?.b ?? 0) > 0.8, true);
    check('47: halaman menampilkan NYALA', /Lampu teras: NYALA/.test(on?.body ?? ''), true);
    await http(s, '/kamar?nyala=1');
    await http(s, '/teras?nyala=0');
    s.runFor(100);
    const p = s.snapshot().parts;
    check('47: kamar nyala, teras mati', [(p.kamar?.b ?? 0) > 0.8, (p.teras?.b ?? 1) < 0.1], [true, true]);
    const nf = await http(s, '/tidak-ada');
    check('47: rute tak dikenal → 404', nf?.status, 404);
    check('47: tanpa peringatan kompilasi/runtime', s.snapshot().warnings, []);
  }

  // ── 48 Dashboard MQTT ──
  {
    const s = boot('dashboard-mqtt');
    const n = net(s);
    const ok = await runUntil(s, () => n.mqtt.connected && n.topics.has('rumah/status'), 9000);
    check('48: tersambung broker & menerbitkan status', ok, true);
    check('48: berlangganan rumah/kipas', n.mqtt.subs, ['rumah/kipas']);
    const suhu = Number(n.topics.get('rumah/suhu')?.payload);
    check('48: rumah/suhu ≈ 30 °C', Math.abs(suhu - 30) < 1, true, () => `suhu ${suhu}`);
    let status: Record<string, unknown> = {};
    try {
      status = JSON.parse(n.topics.get('rumah/status')?.payload ?? '{}');
    } catch {
      status = {};
    }
    check('48: rumah/status JSON valid berisi suhu/kelembapan/kipas', ['suhu', 'kelembapan', 'kipas'].every((k) => k in status), true, () => JSON.stringify(status));
    n.publish('rumah/kipas', 'ON');
    await runUntil(s, () => (s.snapshot().parts.kipas?.b ?? 0) > 0.8, 1000);
    check('48: ON dari ponsel menyalakan kipas', (s.snapshot().parts.kipas?.b ?? 0) > 0.8, true);
    check('48: callback menerima pesan (Serial)', /Pesan \[rumah\/kipas\] ON/.test(s.snapshot().serial), true);
    n.publish('rumah/kipas', 'OFF');
    await runUntil(s, () => (s.snapshot().parts.kipas?.b ?? 1) < 0.1, 1000);
    check('48: OFF mematikan kipas', (s.snapshot().parts.kipas?.b ?? 1) < 0.1, true);
    await runUntil(s, () => false, 6000);
    check('48: status berikutnya memuat kipas OFF', /"kipas":"OFF"/.test(n.topics.get('rumah/status')?.payload ?? ''), true);
    check('48: riwayat suhu untuk grafik ≥ 2', (n.topics.get('rumah/suhu')?.history.length ?? 0) >= 2, true);
    check('48: tanpa peringatan', s.snapshot().warnings, []);
  }

  // ── 49 Papan info cuaca ──
  {
    const s = boot('papan-info-cuaca');
    await runUntil(s, () => /Bandung/.test(s.snapshot().serial), 5000);
    check('49: JSON cuaca terbaca', /Bandung: 24\.5 C, Hujan ringan/.test(s.snapshot().serial), true, () => s.snapshot().serial.slice(-200));
    s.setPartProp('esp32', 'serverReply', '{"kota":"Bandung","suhu":');
    await runUntil(s, () => /JSON rusak/.test(s.snapshot().serial), 17000);
    check('49: JSON rusak terdeteksi (tidak menampilkan angka asal)', /JSON rusak: (IncompleteInput|InvalidInput)/.test(s.snapshot().serial), true, () => s.snapshot().serial.slice(-200));
    s.setPartProp('esp32', 'serverReply', '{"kota":"Surabaya","suhu":33}');
    await runUntil(s, () => /Surabaya/.test(s.snapshot().serial), 17000);
    check('49: kolom hilang memakai nilai bawaan', /Surabaya: 33\.0 C, -/.test(s.snapshot().serial), true, () => s.snapshot().serial.slice(-200));
    check('49: tanpa peringatan', s.snapshot().warnings, []);
  }

  console.log(`\n${pass} lulus, ${fail} gagal`);
  process.exit(fail ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
