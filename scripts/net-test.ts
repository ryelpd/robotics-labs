// Uji jaringan tiruan (web server papan & broker MQTT): npx tsx scripts/net-test.ts
import { NetSim, parseArgs, topicMatches } from '../src/sim/net';
import { sanitizeHtml } from '../src/ui/sanitizeHtml';

let pass = 0;
let fail = 0;
function check(name: string, got: unknown, want: unknown) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) pass++;
  else fail++;
  console.log(`${ok ? '  ok ' : 'GAGAL'} ${name}${ok ? '' : `\n      dapat: ${JSON.stringify(got)}\n      harap: ${JSON.stringify(want)}`}`);
}

// ── topik MQTT ──
check('topik sama persis', topicMatches('rumah/suhu', 'rumah/suhu'), true);
check('+ satu tingkat', topicMatches('rumah/+/suhu', 'rumah/dapur/suhu'), true);
check('+ tidak lintas tingkat', topicMatches('rumah/+', 'rumah/dapur/suhu'), false);
check('# semua di bawahnya', topicMatches('rumah/#', 'rumah/dapur/suhu'), true);
check('# juga induknya', topicMatches('rumah/#', 'rumah'), true);
check('beda topik', topicMatches('rumah/suhu', 'rumah/lampu'), false);

// ── argumen URL ──
check('argumen query', parseArgs('lampu=1&nama=Budi+Santoso'), { lampu: '1', nama: 'Budi Santoso' });
check('argumen % rusak tidak melempar', parseArgs('x=%E0%A4%A'), { x: '%E0%A4%A' });

// ── web server ──
{
  const n = new NetSim();
  (async () => {})();
  const off = n.request('GET', '/');
  off.done.then((r) => check('tanpa server.begin → 503', r.status, 503));
  n.serverBegin(80);
  n.serverRoute('/on');
  check('rute tercatat', n.server.routes, ['/on']);
  const a = n.request('GET', '/on?lampu=2');
  const p = n.nextRequest()!;
  check('permintaan diambil sketsa', [p.method, p.path, p.args.lampu], ['GET', '/on', '2']);
  n.respond(p, { status: 200, contentType: 'text/html', body: '<b>NYALA</b>' });
  a.done.then((r) => check('jawaban sampai ke ponsel', [r.status, r.body], [200, '<b>NYALA</b>']));
  const b = n.request('POST', '/simpan', 'nama=Ani&umur=12');
  const q = n.nextRequest()!;
  check('body POST jadi argumen', [q.args.nama, q.args.umur], ['Ani', '12']);
  n.cancel(b.id);
  n.respond(q, { status: 200, contentType: 'text/plain', body: 'telat' });
  check('permintaan dibatalkan tidak dihitung', n.server.served, 1);
  const c = n.request('GET', '/x');
  n.reset();
  c.done.then((r) => check('reset menjawab permintaan tertunda 503', r.status, 503));
}

// ── broker MQTT ──
{
  const n = new NetSim();
  n.publish('rumah/lampu', 'ON');
  n.mqttConnect('esp32-01', 'broker.lokal', 1883);
  n.mqttSubscribe('rumah/#');
  check('pesan retained terkirim saat subscribe', n.takeInbox(), [{ topic: 'rumah/lampu', payload: 'ON' }]);
  n.publish('rumah/lampu', 'OFF');
  n.publish('kantor/lampu', 'ON');
  check('hanya topik yang dilanggan masuk', n.takeInbox(), [{ topic: 'rumah/lampu', payload: 'OFF' }]);
  for (let i = 0; i < 5; i++) n.devicePublish('rumah/suhu', String(28 + i * 0.5));
  const st = n.topics.get('rumah/suhu')!;
  check('riwayat nilai numerik', st.history.map((h) => h.v), [28, 28.5, 29, 29.5, 30]);
  check('dari papan', st.fromDevice, true);
  check('wildcard tidak boleh diterbitkan', n.publish('rumah/#', 'x'), false);
  n.mqttDisconnect();
  check('terputus: tidak bisa terbit', n.devicePublish('rumah/suhu', '1'), false);
}

// ── sanitasi halaman dari ESP32 ──
{
  const html = `<html><head><script>alert(1)</script><style>body{background:url(http://jahat/x.png)}</style></head>
  <body onload="x()"><h1 style="color:red;background:url(javascript:x)">Lampu</h1>
  <a href="/on" onclick="steal()">Nyala</a> <a href="http://jahat.com/">luar</a> <a href="javascript:alert(1)">js</a>
  <img src="http://jahat.com/t.png"><iframe src="/"></iframe>
  <form action="/set" method="post"><input name="v" value="1"><button type="submit">Kirim</button></form></body></html>`;
  const out = sanitizeHtml(html);
  check('script dibuang', /script|alert\(1\)/i.test(out), false);
  check('atribut on* dibuang', /onload|onclick/i.test(out), false);
  check('url() di CSS dibuang', /url\(/i.test(out), false);
  check('iframe dibuang', /iframe/i.test(out), false);
  check('gambar dari internet dibuang', /jahat\.com\/t\.png/.test(out), false);
  check('tautan lokal dipertahankan', /href="\/on"/.test(out), true);
  check('tautan luar & javascript: dinonaktifkan', /href="(http|javascript)/i.test(out), false);
  check('form & input tetap ada', /<form[^>]*action="\/set"/.test(out) && /<input[^>]*name="v"/.test(out), true);
}

setTimeout(() => {
  console.log(`\n${pass} lulus, ${fail} gagal`);
  process.exit(fail ? 1 : 0);
}, 50);
