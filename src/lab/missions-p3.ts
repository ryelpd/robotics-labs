// Misi 53–56: interupsi + register geser 74HC595, Bluetooth, ESP-NOW, dan multitasking FreeRTOS.
import type { Mission } from './missions';

export const MISSIONS_P3: Mission[] = [
  {
    id: 'lampu-berjalan-595',
    no: '53',
    level: 'Menengah',
    minutes: 10,
    title: 'Lampu berjalan 74HC595',
    tagline: 'Delapan LED hanya dengan 3 pin, dan tombol interupsi untuk mengganti pola.',
    intro:
      'Pin Arduino Uno terbatas. IC 74HC595 adalah register geser: Arduino mengirim 8 bit satu per satu lewat DS dan SHCP, lalu satu pulsa STCP menampilkan semuanya sekaligus di 8 LED. Tombol dipasang di pin interupsi D2 — begitu ditekan, fungsi ISR langsung berjalan walau loop() sedang delay(), sehingga pola berganti tanpa menunggu.',
    parts: [
      { id: 'uno', type: 'uno', x: -50, z: 0 },
      { id: 'sr', type: 'sr595', x: 70, z: -30 },
      { id: 'tombol', type: 'button', x: 70, z: 40 },
    ],
    wires: [
      { a: 'uno.5V', b: 'sr.VCC', note: 'Daya 5 V untuk modul 74HC595.' },
      { a: 'uno.GND', b: 'sr.GND', note: 'Ground modul 74HC595.' },
      { a: 'uno.D11', b: 'sr.DS', note: 'D11 → DS: data dikirim bit demi bit.' },
      { a: 'uno.D12', b: 'sr.SHCP', note: 'D12 → SHCP: tiap tepi naik menggeser satu bit.' },
      { a: 'uno.D8', b: 'sr.STCP', note: 'D8 → STCP: tepi naik menampilkan isi register ke LED.' },
      { a: 'uno.3V3', b: 'tombol.VCC', note: 'Daya tombol (3,3 V sudah terbaca HIGH oleh Uno).' },
      { a: 'uno.GND2', b: 'tombol.GND', note: 'Ground tombol.' },
      { a: 'uno.D2', b: 'tombol.OUT', note: 'Tombol ke D2 — pin interupsi 0 di Arduino Uno.' },
    ],
    code: `// Lampu berjalan 8 LED dengan 74HC595 + tombol interupsi.
const int DS = 11;      // data
const int SHCP = 12;    // clock geser
const int STCP = 8;     // clock latch
const int TOMBOL = 2;   // pin interupsi 0

volatile int pola = 0;               // diubah oleh ISR -> wajib volatile
volatile unsigned long terakhir = 0;

void gantiPola() {                   // ISR: singkat, tanpa delay/Serial
  if (millis() - terakhir > 200) {   // abaikan pantulan tombol
    pola = (pola + 1) % 3;
    terakhir = millis();
  }
}

void tampil(byte nilai) {
  digitalWrite(STCP, LOW);
  shiftOut(DS, SHCP, MSBFIRST, nilai);  // kirim 8 bit, bit 7 dulu
  digitalWrite(STCP, HIGH);             // tampilkan sekaligus
}

void setup() {
  pinMode(DS, OUTPUT);
  pinMode(SHCP, OUTPUT);
  pinMode(STCP, OUTPUT);
  pinMode(TOMBOL, INPUT);
  attachInterrupt(digitalPinToInterrupt(TOMBOL), gantiPola, RISING);
  Serial.begin(9600);
}

void loop() {
  static int langkah = 0;
  static int polaTadi = -1;
  if (pola != polaTadi) {
    polaTadi = pola;
    langkah = 0;
    Serial.print("Pola ");
    Serial.println(pola);
  }
  byte nilai;
  if (pola == 0) {
    nilai = 1 << (langkah % 8);                       // satu lampu berjalan
  } else if (pola == 1) {
    int k = langkah % 14;                             // bolak-balik
    nilai = 1 << (k < 8 ? k : 14 - k);
  } else {
    nilai = (langkah % 2 == 0) ? 0b10101010 : 0b01010101;  // kedip selang-seling
  }
  tampil(nilai);
  langkah++;
  delay(150);
}
`,
    runHint: 'Lihat 8 LED di modul 74HC595 berjalan. Tekan tombol (klik tombol merah) untuk mengganti pola — langsung berganti walau loop() sedang delay().',
    tryIt: [
      'Ganti MSBFIRST menjadi LSBFIRST — arah lampu berjalan terbalik.',
      'Hapus volatile dan pemeriksaan millis() di ISR, lalu tekan tombol beberapa kali.',
      'Sambungkan PWM analogWrite(5, 200) ke pin OE untuk meredupkan semua LED.',
    ],
    learn: [
      'shiftOut(data, clock, MSBFIRST, nilai) mengirim 8 bit; tepi naik STCP menampilkannya sekaligus.',
      'attachInterrupt(digitalPinToInterrupt(2), isr, RISING): Arduino Uno hanya punya interupsi di D2 dan D3.',
      'Variabel yang diubah ISR harus volatile; ISR dibuat sesingkat mungkin.',
    ],
  },
  {
    id: 'remote-bluetooth',
    no: '54',
    level: 'Menengah',
    minutes: 8,
    title: 'Remote rumah via Bluetooth',
    tagline: 'Kirim perintah dari ponsel lewat Bluetooth: nyalakan lampu & kipas, tanya suhu kamar.',
    intro:
      'Tanpa router WiFi pun ESP32 bisa diajak bicara: Bluetooth Serial membuat ESP32 tampil sebagai perangkat Bluetooth bernama "Kamar-Ani". Ponsel memasangkannya, lalu mengirim baris teks seperti LAMPU ON atau SUHU. ESP32 membaca perintah itu seperti membaca Serial Monitor dan membalas ke layar ponsel.',
    parts: [
      { id: 'esp32', type: 'esp32', x: -104, z: -22 },
      { id: 'bb', type: 'breadboard', x: -4, z: 54 },
      { id: 'dht', type: 'dht', x: 96, z: 50, props: { temp: 29, hum: 68 } },
      { id: 'lampu', type: 'led', x: 70, z: -50, props: { color: 'yellow' } },
      { id: 'kipas', type: 'led', x: 110, z: -20, props: { color: 'blue' } },
    ],
    wires: [
      { a: 'esp32.3V3', b: 'bb.TP2', note: 'Salurkan 3,3 V ke rel (+) breadboard.' },
      { a: 'esp32.GND', b: 'bb.TN2', note: 'Salurkan GND ke rel (−) breadboard.' },
      { a: 'bb.TP8', b: 'dht.VCC', note: 'Daya DHT11.' },
      { a: 'bb.TN8', b: 'dht.GND', note: 'Ground DHT11.' },
      { a: 'esp32.D4', b: 'dht.DATA', note: 'Data DHT11 ke GPIO4.' },
      { a: 'esp32.D18', b: 'lampu.SIG', note: 'GPIO18 menyalakan lampu.' },
      { a: 'bb.TN12', b: 'lampu.GND', note: 'Ground lampu.' },
      { a: 'esp32.D19', b: 'kipas.SIG', note: 'GPIO19 menyalakan kipas (LED biru).' },
      { a: 'esp32.GND2', b: 'kipas.GND', note: 'Ground kipas.' },
    ],
    code: `// Remote rumah via Bluetooth Serial — ESP32 + DHT11 + 2 LED.
#include <BluetoothSerial.h>
#include <DHT.h>

BluetoothSerial SerialBT;
DHT dht(4, DHT11);
const int LAMPU = 18;
const int KIPAS = 19;

void setup() {
  Serial.begin(115200);
  pinMode(LAMPU, OUTPUT);
  pinMode(KIPAS, OUTPUT);
  dht.begin();
  SerialBT.begin("Kamar-Ani");          // nama yang muncul di ponsel
  Serial.println("Bluetooth siap — pasangkan ponsel dengan Kamar-Ani");
}

void balas(String teks) {
  SerialBT.println(teks);
  Serial.println("> " + teks);
}

void loop() {
  if (SerialBT.available()) {
    String cmd = SerialBT.readStringUntil('\\n');
    cmd.trim();
    cmd.toUpperCase();
    Serial.println("< " + cmd);

    if (cmd == "LAMPU ON") { digitalWrite(LAMPU, HIGH); balas("Lampu menyala"); }
    else if (cmd == "LAMPU OFF") { digitalWrite(LAMPU, LOW); balas("Lampu mati"); }
    else if (cmd == "KIPAS ON") { digitalWrite(KIPAS, HIGH); balas("Kipas menyala"); }
    else if (cmd == "KIPAS OFF") { digitalWrite(KIPAS, LOW); balas("Kipas mati"); }
    else if (cmd == "SUHU") {
      float t = dht.readTemperature();
      balas("Suhu kamar " + String(t, 1) + " C");
    }
    else balas("Perintah: LAMPU ON/OFF, KIPAS ON/OFF, SUHU");
  }
  delay(20);
}
`,
    runHint: 'Klik "Ponsel" → tab Bluetooth → Pasangkan. Kirim LAMPU ON, KIPAS ON, atau SUHU.',
    tryIt: [
      'Tambahkan perintah SEMUA OFF yang mematikan lampu dan kipas sekaligus.',
      'Kirim suhu otomatis tiap 10 detik bila ponsel tersambung (SerialBT.hasClient()).',
      'Nyalakan kipas otomatis bila suhu di atas 30 °C.',
    ],
    learn: [
      'BluetoothSerial bekerja seperti Serial: available(), readStringUntil(), println().',
      'Bluetooth tidak butuh router WiFi, tetapi jangkauannya pendek (±10 m).',
      'Membersihkan perintah dengan trim() dan toUpperCase() membuat remote tahan salah ketik.',
    ],
  },
  {
    id: 'bel-nirkabel-espnow',
    no: '55',
    level: 'Lanjut',
    minutes: 10,
    title: 'Bel nirkabel ESP-NOW',
    tagline: 'Tombol bel di pagar mengirim pesan langsung ke ESP32 di dalam rumah — tanpa router.',
    intro:
      'ESP-NOW membuat dua ESP32 saling mengirim pesan singkat (maks 250 byte) secara langsung, cepat, dan hemat daya — tanpa router. Papan di meja adalah unit pagar: tombol mengirim "TING-TONG" ke ESP32 kedua (di aplikasi ESP-NOW ponsel). ESP32 kedua bisa membalas "BUKA" untuk membuka kunci pintu (LED hijau menyala 3 detik).',
    parts: [
      { id: 'esp32', type: 'esp32', x: -104, z: -22 },
      { id: 'bb', type: 'breadboard', x: -4, z: 54 },
      { id: 'tombol', type: 'button', x: -104, z: 58 },
      { id: 'kunci', type: 'led', x: 96, z: -30, props: { color: 'green' } },
      { id: 'buzzer', type: 'buzzer', x: 96, z: 46 },
    ],
    wires: [
      { a: 'esp32.3V3', b: 'bb.TP2', note: 'Salurkan 3,3 V ke rel (+) breadboard.' },
      { a: 'esp32.GND', b: 'bb.TN2', note: 'Salurkan GND ke rel (−) breadboard.' },
      { a: 'bb.TP4', b: 'tombol.VCC', note: 'Daya tombol bel (3,3 V — aman untuk pin ESP32).' },
      { a: 'bb.TN4', b: 'tombol.GND', note: 'Ground tombol.' },
      { a: 'esp32.D27', b: 'tombol.OUT', note: 'Tombol bel ke GPIO27.' },
      { a: 'esp32.D18', b: 'kunci.SIG', note: 'GPIO18: LED hijau = kunci pintu terbuka.' },
      { a: 'esp32.GND2', b: 'kunci.GND', note: 'Ground LED.' },
      { a: 'esp32.D25', b: 'buzzer.SIG', note: 'GPIO25: buzzer konfirmasi.' },
      { a: 'bb.TN10', b: 'buzzer.GND', note: 'Ground buzzer.' },
    ],
    code: `// Bel nirkabel ESP-NOW — unit pagar (tombol) ↔ ESP32 di dalam rumah.
#include <WiFi.h>
#include <esp_now.h>

uint8_t rumah[] = {0x30, 0xAE, 0xA4, 0x12, 0x34, 0x56};  // MAC ESP32 kedua
const int TOMBOL = 27;
const int KUNCI = 18;
const int BUZZER = 25;

esp_now_peer_info_t peer = {};
volatile bool bukaPintu = false;
bool tadiDitekan = false;
unsigned long bukaSampai = 0;

void saatTerkirim(const uint8_t *mac, esp_now_send_status_t status) {
  Serial.println(status == ESP_NOW_SEND_SUCCESS ? "Bel sampai di rumah" : "Bel GAGAL terkirim");
}

void saatTerima(const uint8_t *mac, const uint8_t *data, int len) {
  char pesan[32];
  int n = len < 31 ? len : 31;
  memcpy(pesan, data, n);
  pesan[n] = 0;
  if (strcmp(pesan, "BUKA") == 0) bukaPintu = true;   // kerjakan di loop(), bukan di callback
}

void setup() {
  Serial.begin(115200);
  pinMode(TOMBOL, INPUT);
  pinMode(KUNCI, OUTPUT);
  ledcAttach(BUZZER, 2000, 8);

  WiFi.mode(WIFI_STA);                   // ESP-NOW memakai radio WiFi
  if (esp_now_init() != ESP_OK) {
    Serial.println("ESP-NOW gagal dimulai");
    return;
  }
  esp_now_register_send_cb(saatTerkirim);
  esp_now_register_recv_cb(saatTerima);
  memcpy(peer.peer_addr, rumah, 6);
  peer.channel = 0;
  peer.encrypt = false;
  esp_now_add_peer(&peer);
  Serial.print("Unit pagar siap, MAC ");
  Serial.println(WiFi.macAddress());
}

void loop() {
  bool ditekan = digitalRead(TOMBOL) == HIGH;
  if (ditekan && !tadiDitekan) {
    const char *bel = "TING-TONG";
    esp_now_send(rumah, (uint8_t *) bel, strlen(bel) + 1);
    ledcWriteTone(BUZZER, 1500);
    delay(120);
    ledcWriteTone(BUZZER, 0);
  }
  tadiDitekan = ditekan;

  if (bukaPintu) {
    bukaPintu = false;
    bukaSampai = millis() + 3000;
    Serial.println("Pintu dibuka dari dalam rumah");
  }
  digitalWrite(KUNCI, millis() < bukaSampai ? HIGH : LOW);
  delay(20);
}
`,
    runHint: 'Klik "Ponsel" → tab ESP-NOW. Tekan tombol bel di meja: pesan TING-TONG muncul di ESP32 kedua. Kirim BUKA dari ponsel: LED hijau menyala 3 detik. Matikan "ESP32 kedua menyala" untuk melihat kiriman gagal.',
    tryIt: [
      'Ganti alamat tujuan dengan broadcast {0xFF, …} agar semua ESP32 di sekitar menerima bel.',
      'Kirim jumlah tekan bel hari ini bersama pesannya, mis. "TING-TONG #3".',
      'Bunyikan buzzer dua kali bila kiriman gagal.',
    ],
    learn: [
      'ESP-NOW butuh WiFi.mode(WIFI_STA), esp_now_init(), lalu esp_now_add_peer() untuk alamat MAC tujuan.',
      'Callback terima/terkirim berjalan di tugas WiFi: cukup set variabel volatile, kerjakan sisanya di loop().',
      'Pesan unicast mendapat ACK: status FAIL berarti penerima mati atau di luar jangkauan.',
    ],
  },
  {
    id: 'multitasking-freertos',
    no: '56',
    level: 'Lanjut',
    minutes: 12,
    title: 'Multitasking FreeRTOS',
    tagline: 'Tiga pekerjaan berjalan bersamaan di ESP32: kedip, baca sensor, dan tampil — tanpa saling menunggu.',
    intro:
      'ESP32 menjalankan FreeRTOS: beberapa tugas (task) bisa berjalan seolah bersamaan, masing-masing dengan loop dan jedanya sendiri. Satu tugas mengedipkan LED status tiap 250 ms, satu tugas membaca DHT11 tiap 2 detik lalu mengirim hasilnya lewat antrean (queue), dan loop() menampilkan data dari antrean. delay() di satu tugas tidak menghentikan tugas lain.',
    parts: [
      { id: 'esp32', type: 'esp32', x: -70, z: -10 },
      { id: 'dht', type: 'dht', x: 54, z: -36, props: { temp: 27, hum: 60 } },
      { id: 'status', type: 'led', x: 54, z: 22, props: { color: 'green' } },
    ],
    wires: [
      { a: 'esp32.3V3', b: 'dht.VCC', note: 'Daya 3,3 V untuk DHT11.' },
      { a: 'esp32.GND', b: 'dht.GND', note: 'Ground DHT11.' },
      { a: 'esp32.D4', b: 'dht.DATA', note: 'Data DHT11 ke GPIO4.' },
      { a: 'esp32.D18', b: 'status.SIG', note: 'GPIO18: LED status berkedip.' },
      { a: 'esp32.GND2', b: 'status.GND', note: 'Ground LED.' },
    ],
    code: `// Multitasking FreeRTOS — kedip, baca sensor, tampil berjalan bersamaan.
#include <DHT.h>

DHT dht(4, DHT11);
const int LED = 18;
QueueHandle_t antreanSuhu;
SemaphoreHandle_t kunciSerial;

void cetak(String teks) {               // Serial dipakai bergantian: lindungi dengan mutex
  xSemaphoreTake(kunciSerial, portMAX_DELAY);
  Serial.println(teks);
  xSemaphoreGive(kunciSerial);
}

void tugasKedip(void *param) {
  pinMode(LED, OUTPUT);
  for (;;) {
    digitalWrite(LED, !digitalRead(LED));
    vTaskDelay(pdMS_TO_TICKS(250));      // hanya tugas ini yang menunggu
  }
}

void tugasSensor(void *param) {
  for (;;) {
    int suhu10 = (int)(dht.readTemperature() * 10);   // kirim sebagai bilangan bulat (x10)
    xQueueSend(antreanSuhu, &suhu10, portMAX_DELAY);
    vTaskDelay(pdMS_TO_TICKS(2000));
  }
}

void setup() {
  Serial.begin(115200);
  dht.begin();
  antreanSuhu = xQueueCreate(5, sizeof(int));
  kunciSerial = xSemaphoreCreateMutex();
  xTaskCreatePinnedToCore(tugasKedip, "kedip", 2048, NULL, 1, NULL, 0);
  xTaskCreatePinnedToCore(tugasSensor, "sensor", 4096, NULL, 1, NULL, 1);
  cetak("Tugas berjalan");
}

void loop() {
  int suhu10;
  if (xQueueReceive(antreanSuhu, &suhu10, pdMS_TO_TICKS(500)) == pdTRUE) {
    cetak("Suhu " + String(suhu10 / 10.0, 1) + " C (diterima di inti " + String(xPortGetCoreID()) + ")");
  }
}
`,
    runHint: 'LED hijau berkedip tiap 250 ms sementara Serial Monitor menampilkan suhu tiap 2 detik. Ubah suhu DHT11 di Inspector dan lihat tugas sensor mengirim nilai baru.',
    tryIt: [
      'Ganti vTaskDelay di tugasKedip dengan delay(250) — perilakunya sama, karena delay() di ESP32 juga vTaskDelay.',
      'Tambahkan tugas ketiga yang membunyikan buzzer bila suhu di atas 30 °C.',
      'Ubah stack tugasKedip menjadi 512 dan baca peringatannya.',
    ],
    learn: [
      'xTaskCreatePinnedToCore(fungsi, nama, stack, param, prioritas, handle, inti) membuat tugas baru.',
      'Tugas berbagi data dengan aman lewat antrean (xQueueSend/xQueueReceive) dan mutex (xSemaphoreTake/Give).',
      'Fungsi tugas tidak boleh selesai: pakai for (;;) { … } atau akhiri dengan vTaskDelete(NULL).',
    ],
  },
];
