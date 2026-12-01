// Data kurikulum (sd) — lihat tipe di curriculum.ts
// Misi 73–78: SD Fase B/C (Mode Blok, bahasa sederhana untuk anak).
// Misi 79–84: berpikir komputasional SMP (Informatika / Koding & KA), sebagian juga SMA Fase E.
import type { CurriculumInfo } from './curriculum';

export const CUR_SD: Record<string, CurriculumInfo> = {
  'sd-lampu-kedip': {
    jenjang: ['SD'],
    mapel: ['Koding & KA', 'IPA'],
    fase: ['B', 'C'],
    tujuan: [
      'Peserta didik dapat menyusun blok perintah secara berurutan untuk menyalakan dan mematikan lampu.',
      'Peserta didik dapat menjelaskan bahwa blok "ulangi terus" membuat perintah dikerjakan berulang-ulang.',
    ],
    tabel: { kolom: ['Angka di blok "tunggu" (detik)', 'Lampu berkedip cepat/lambat?', 'Berapa kedipan dalam 10 detik?'], baris: 4 },
    pertanyaan: [
      'Apa yang terjadi jika blok "tunggu" dihapus semua? Mengapa?',
      'Sebutkan dua benda di sekitarmu yang lampunya berkedip. Untuk apa kedipan itu?',
      'Bagaimana caranya membuat lampu menyala lama tetapi padam sebentar?',
    ],
    kuis: [
      {
        q: 'Blok di dalam "ulangi terus" dikerjakan …',
        pilihan: ['Satu kali saja', 'Berulang-ulang tanpa henti', 'Hanya saat tombol ditekan', 'Tidak pernah'],
        benar: 1,
        alasan: '"ulangi terus" (loop) mengulang perintah di dalamnya selamanya selama papan menyala.',
      },
      {
        q: 'Blok "tunggu 1 detik" sama dengan menunggu …',
        pilihan: ['10 milidetik', '100 milidetik', '1000 milidetik', '1 menit'],
        benar: 2,
        alasan: '1 detik = 1000 milidetik. Di kode Arduino ditulis delay(1000).',
      },
      {
        q: 'Mengapa LED butuh kabel ke GND?',
        pilihan: ['Supaya lebih terang', 'Agar arus listrik punya jalan pulang', 'Supaya warnanya merah', 'Tidak perlu sama sekali'],
        benar: 1,
        alasan: 'Listrik hanya mengalir di jalur tertutup: dari pin, lewat LED, kembali ke GND.',
      },
    ],
  },

  'sd-lalu-lintas-mini': {
    jenjang: ['SD'],
    mapel: ['Koding & KA'],
    fase: ['B', 'C'],
    tujuan: [
      'Peserta didik dapat mengurutkan langkah lampu lalu lintas (merah, hijau, kuning) dengan blok.',
      'Peserta didik dapat memakai blok "ulangi N kali" untuk mengulang perintah yang sama.',
    ],
    tabel: { kolom: ['Lampu', 'Pin', 'Lama menyala (detik)', 'Artinya bagi pengendara'], baris: 3 },
    pertanyaan: [
      'Apa yang terjadi jika urutan blok lampu merah dan hijau ditukar?',
      'Berapa blok yang kamu hemat dengan memakai "ulangi 3 kali" untuk lampu kuning?',
      'Mengapa lampu lalu lintas penting untuk keselamatan di jalan?',
    ],
    kuis: [
      {
        q: 'Blok "ulangi 3 kali" berisi "nyalakan LED, tunggu, matikan LED, tunggu". LED berkedip berapa kali?',
        pilihan: ['1 kali', '2 kali', '3 kali', '6 kali'],
        benar: 2,
        alasan: 'Isi blok diulang tepat 3 kali, jadi LED berkedip 3 kali.',
      },
      {
        q: 'Urutan perintah dalam program disebut …',
        pilihan: ['Sekuens (urutan)', 'Variabel', 'Sensor', 'Kabel'],
        benar: 0,
        alasan: 'Program dikerjakan berurutan dari atas ke bawah — itulah sekuens.',
      },
      {
        q: 'Lampu kuning berkedip memberi tanda …',
        pilihan: ['Boleh ngebut', 'Hati-hati', 'Parkir', 'Jalan rusak'],
        benar: 1,
        alasan: 'Kuning berarti hati-hati dan bersiap berhenti.',
      },
    ],
  },

  'sd-alarm-pintu': {
    jenjang: ['SD'],
    mapel: ['Koding & KA', 'IPA'],
    fase: ['C'],
    tujuan: [
      'Peserta didik dapat memakai blok "jika … lainnya" untuk membuat keputusan dari bacaan sensor.',
      'Peserta didik dapat menjelaskan cara kerja sensor gerak PIR secara sederhana.',
    ],
    tabel: { kolom: ['Keadaan di depan sensor', 'Lampu (nyala/padam)', 'Buzzer (bunyi/diam)', 'Tulisan di Serial'], baris: 3 },
    pertanyaan: [
      'Mengapa alarm perlu bagian "lainnya"? Apa yang terjadi bila bagian itu kosong?',
      'Di mana saja alarm gerak berguna di rumah atau sekolah?',
      'Bagaimana membuat alarm berbunyi lebih tinggi? Coba jelaskan dengan kata frekuensi.',
    ],
    kuis: [
      {
        q: 'Sensor PIR mendeteksi …',
        pilihan: ['Suara keras', 'Gerakan benda hangat seperti tubuh manusia', 'Warna baju', 'Bau'],
        benar: 1,
        alasan: 'PIR menangkap perubahan sinar inframerah (panas) dari benda yang bergerak.',
      },
      {
        q: 'Pada blok "jika ada gerakan … lainnya …", bagian "lainnya" dijalankan saat …',
        pilihan: ['Ada gerakan', 'Tidak ada gerakan', 'Selalu', 'Tidak pernah'],
        benar: 1,
        alasan: '"lainnya" dijalankan ketika syarat "jika" bernilai salah.',
      },
      {
        q: 'Nada 880 Hz terdengar … dibanding 440 Hz.',
        pilihan: ['Lebih rendah', 'Sama saja', 'Lebih tinggi', 'Tidak terdengar'],
        benar: 2,
        alasan: 'Makin besar frekuensinya, makin tinggi nadanya.',
      },
    ],
  },

  'sd-piano-doremi': {
    jenjang: ['SD'],
    mapel: ['Koding & KA', 'IPA'],
    fase: ['C'],
    tujuan: [
      'Peserta didik dapat menghubungkan tombol dengan nada memakai blok "jika … atau jika".',
      'Peserta didik dapat menjelaskan bahwa bunyi berasal dari getaran dengan frekuensi tertentu.',
    ],
    tabel: { kolom: ['Tombol', 'Pin', 'Not', 'Frekuensi (Hz)'], baris: 3 },
    pertanyaan: [
      'Apa hubungan antara frekuensi dan tinggi rendahnya nada?',
      'Lagu apa yang bisa kamu mainkan hanya dengan do, re, dan mi?',
      'Bagaimana cara menambah tombol keempat untuk nada fa?',
    ],
    kuis: [
      {
        q: 'Satuan frekuensi bunyi adalah …',
        pilihan: ['Meter', 'Hertz (Hz)', 'Volt', 'Detik'],
        benar: 1,
        alasan: 'Hertz = jumlah getaran setiap detik.',
      },
      {
        q: 'Nada mana yang paling tinggi?',
        pilihan: ['do (262 Hz)', 're (294 Hz)', 'mi (330 Hz)', 'Semua sama'],
        benar: 2,
        alasan: 'mi punya frekuensi terbesar, jadi nadanya paling tinggi.',
      },
      {
        q: 'Breadboard dipakai di misi ini untuk …',
        pilihan: ['Membagi 5 V dan GND ke banyak tombol', 'Membuat bunyi', 'Menyimpan program', 'Mengukur suhu'],
        benar: 0,
        alasan: 'Rel (+) dan (−) breadboard membagi daya ke semua komponen.',
      },
    ],
  },

  'sd-termometer-warna': {
    jenjang: ['SD'],
    mapel: ['IPA', 'Koding & KA'],
    fase: ['C'],
    tujuan: [
      'Peserta didik dapat membaca suhu udara dengan sensor dan menyimpannya di variabel.',
      'Peserta didik dapat menggunakan perbandingan (<) untuk memilih warna sesuai suhu.',
    ],
    tabel: { kolom: ['Suhu (°C)', 'Warna LED', 'Terasa dingin/nyaman/panas?'], baris: 5 },
    pertanyaan: [
      'Mengapa ruang kelas yang panas membuat kita sulit berkonsentrasi?',
      'Jika batas "nyaman" diubah menjadi 27 °C, warna apa yang muncul pada suhu 28 °C?',
      'Apa gunanya variabel "suhu" dalam program ini?',
    ],
    kuis: [
      {
        q: 'Variabel dalam program berfungsi untuk …',
        pilihan: ['Menyimpan nilai, misalnya suhu', 'Menyalakan lampu', 'Menghapus program', 'Mengganti kabel'],
        benar: 0,
        alasan: 'Variabel seperti kotak bernama yang menyimpan nilai untuk dipakai lagi.',
      },
      {
        q: 'Dengan program ini, suhu 33 °C membuat LED berwarna …',
        pilihan: ['Biru', 'Hijau', 'Merah', 'Padam'],
        benar: 2,
        alasan: '33 tidak kurang dari 25 dan tidak kurang dari 31, jadi cabang "lainnya" (merah) dijalankan.',
      },
      {
        q: 'Satuan suhu yang dipakai sensor DHT11 di misi ini adalah …',
        pilihan: ['Derajat Celsius (°C)', 'Kilogram', 'Meter', 'Persen'],
        benar: 0,
        alasan: 'readTemperature() mengembalikan suhu dalam derajat Celsius.',
      },
      {
        q: 'LED RGB dapat menghasilkan banyak warna karena …',
        pilihan: ['Mencampur cahaya merah, hijau, dan biru', 'Dicat berwarna-warni', 'Memakai baterai khusus', 'Bergerak cepat'],
        benar: 0,
        alasan: 'Campuran cahaya merah, hijau, dan biru dengan terang berbeda menghasilkan warna lain.',
      },
    ],
  },

  'sd-kuis-tombol': {
    jenjang: ['SD'],
    mapel: ['Koding & KA'],
    fase: ['C'],
    tujuan: [
      'Peserta didik dapat memakai variabel untuk menghitung skor dua pemain.',
      'Peserta didik dapat menyusun percabangan untuk menentukan pemain yang menekan tombol lebih dulu.',
    ],
    tabel: { kolom: ['Ronde', 'Pemain tercepat', 'Skor pemain 1', 'Skor pemain 2'], baris: 6 },
    pertanyaan: [
      'Mengapa blok "tambah skor1 sebesar 1" harus berada di dalam cabang pemain 1?',
      'Apa yang terjadi bila kedua tombol ditekan tepat bersamaan? Siapa yang dianggap menang? Mengapa?',
      'Bagaimana kamu menambahkan pemain ketiga?',
    ],
    kuis: [
      {
        q: 'Skor awal 0. Pemain 1 menang 3 kali. Nilai variabel skor1 menjadi …',
        pilihan: ['0', '1', '3', '30'],
        benar: 2,
        alasan: 'Setiap menang, skor1 bertambah 1: 0 → 1 → 2 → 3.',
      },
      {
        q: 'Blok "gabungkan" dipakai untuk …',
        pilihan: ['Menyambung kabel', 'Menyusun teks dan angka menjadi satu kalimat', 'Menjumlahkan skor', 'Menyalakan dua lampu'],
        benar: 1,
        alasan: 'Contoh: "Skor " + skor1 menjadi "Skor 3".',
      },
      {
        q: 'Mengapa program memakai "tunggu 2 detik" setelah ada pemenang?',
        pilihan: ['Agar lampu pemenang terlihat dan tombol tidak terhitung berkali-kali', 'Agar baterai hemat', 'Supaya kabel dingin', 'Tidak ada alasannya'],
        benar: 0,
        alasan: 'Tanpa jeda, satu tekanan panjang bisa menambah skor berkali-kali.',
      },
    ],
  },

  'ct-bilangan-biner': {
    jenjang: ['SMP'],
    mapel: ['Informatika', 'Matematika'],
    fase: ['D'],
    tujuan: [
      'Peserta didik dapat mengubah bilangan desimal 0–255 menjadi biner 8 bit dan sebaliknya.',
      'Peserta didik dapat menjelaskan bahwa komputer merepresentasikan data sebagai bit 0 dan 1.',
    ],
    tabel: { kolom: ['Desimal', 'Tebakan biner (8 bit)', 'Biner di LED', 'Benar?'], baris: 8 },
    pertanyaan: [
      'Pola apa yang kamu lihat pada LED paling kanan setiap angka bertambah 1?',
      'Mengapa 8 LED hanya bisa menampilkan sampai 255?',
      'Apa yang terjadi setelah angka 255? Hubungkan dengan istilah "overflow" (meluap).',
    ],
    kuis: [
      {
        q: 'Bilangan biner 00001010 sama dengan desimal …',
        pilihan: ['8', '10', '12', '1010'],
        benar: 1,
        alasan: 'Bit bernilai 8 dan 2 menyala: 8 + 2 = 10.',
      },
      {
        q: 'Berapa nilai terbesar yang bisa disimpan 8 bit?',
        pilihan: ['8', '128', '255', '256'],
        benar: 2,
        alasan: 'Semua bit menyala: 128+64+32+16+8+4+2+1 = 255.',
      },
      {
        q: 'Angka 6 dalam biner 8 bit ditulis …',
        pilihan: ['00000110', '00000011', '00000101', '01100000'],
        benar: 0,
        alasan: '6 = 4 + 2, jadi bit bernilai 4 dan 2 menyala.',
      },
      {
        q: 'Variabel byte bernilai 255 lalu ditambah 1. Hasilnya …',
        pilihan: ['256', '0', '255', 'Error'],
        benar: 1,
        alasan: 'Byte hanya 8 bit, jadi nilainya meluap kembali ke 0.',
      },
    ],
  },

  'ct-kode-morse': {
    jenjang: ['SMP'],
    mapel: ['Informatika', 'Koding & KA'],
    fase: ['D'],
    tujuan: [
      'Peserta didik dapat menjelaskan encoding: aturan mengubah huruf menjadi kode titik-garis.',
      'Peserta didik dapat menelusuri program yang memakai larik (array) dan perulangan untuk memproses teks.',
    ],
    tabel: { kolom: ['Pesan', 'Kode Morse', 'Jumlah titik', 'Jumlah garis'], baris: 4 },
    pertanyaan: [
      'Mengapa huruf yang sering dipakai seperti E dan T punya kode paling pendek?',
      'Bagaimana program menemukan kode huruf C di dalam larik HURUF?',
      'Sebutkan contoh encoding lain di kehidupan sehari-hari (misalnya kode QR atau barcode).',
    ],
    kuis: [
      {
        q: 'Kode Morse SOS adalah …',
        pilihan: ['--- ... ---', '... --- ...', '.-.-.-', '-.. ..-'],
        benar: 1,
        alasan: 'S = ... (tiga titik) dan O = --- (tiga garis).',
      },
      {
        q: 'Dalam program, HURUF[c - \'A\'] untuk c = \'C\' mengambil indeks …',
        pilihan: ['0', '1', '2', '3'],
        benar: 2,
        alasan: "'C' − 'A' = 2, karena A=0, B=1, C=2.",
      },
      {
        q: 'Garis (dash) dalam program ini menyala selama …',
        pilihan: ['1 satuan', '2 satuan', '3 satuan', '7 satuan'],
        benar: 2,
        alasan: 'Aturan Morse: garis = 3 kali lama titik.',
      },
    ],
  },

  'ct-sandi-caesar': {
    jenjang: ['SMP', 'SMA'],
    mapel: ['Informatika', 'Koding & KA'],
    fase: ['D', 'E'],
    tujuan: [
      'Peserta didik dapat menyandikan dan membuka sandi Caesar secara manual dan dengan program.',
      'Peserta didik dapat menjelaskan peran operasi sisa bagi (modulo) agar abjad berputar.',
      'Peserta didik dapat menilai kelemahan sandi Caesar terhadap serangan coba-semua-kunci.',
    ],
    tabel: { kolom: ['Pesan asli', 'Kunci', 'Sandi (tebakan manual)', 'Sandi dari Arduino'], baris: 5 },
    pertanyaan: [
      'Mengapa rumus memakai % 26? Apa yang terjadi pada huruf Z tanpa operasi itu?',
      'Berapa kali paling banyak kamu harus mencoba untuk memecahkan sandi Caesar tanpa kunci?',
      'Mengapa pesan di internet (misalnya chat) perlu sandi yang jauh lebih kuat?',
    ],
    kuis: [
      {
        q: 'Dengan kunci 3, kata "ABC" disandikan menjadi …',
        pilihan: ['DEF', 'XYZ', 'BCD', 'ABC'],
        benar: 0,
        alasan: 'Setiap huruf digeser 3 langkah: A→D, B→E, C→F.',
      },
      {
        q: 'Dengan kunci 3, huruf Z menjadi …',
        pilihan: ['C', 'W', 'Z', 'A'],
        benar: 0,
        alasan: '(25 + 3) % 26 = 2 → huruf C. Abjad berputar kembali ke awal.',
      },
      {
        q: 'Untuk membuka sandi Caesar berkunci k, kita menggeser huruf sejauh …',
        pilihan: ['k langkah maju', 'k langkah mundur', '26 langkah', '0 langkah'],
        benar: 1,
        alasan: 'Membuka sandi = kebalikan menyandikan, yaitu geser −k.',
      },
      {
        q: 'Sandi Caesar mudah dipecahkan karena …',
        pilihan: ['Hanya ada 25 kunci yang mungkin', 'Hurufnya terlalu besar', 'Memakai LCD', 'Arduino lambat'],
        benar: 0,
        alasan: 'Penyerang cukup mencoba ke-25 kunci (brute force).',
      },
    ],
  },

  'ct-bubble-sort': {
    jenjang: ['SMP', 'SMA'],
    mapel: ['Informatika', 'Koding & KA'],
    fase: ['D', 'E'],
    tujuan: [
      'Peserta didik dapat menjelaskan langkah algoritma bubble sort: bandingkan dua tetangga lalu tukar bila salah urut.',
      'Peserta didik dapat menghitung dan membandingkan banyaknya perbandingan dan penukaran pada data acak.',
    ],
    tabel: { kolom: ['Percobaan', 'Data acak awal', 'Jumlah putaran', 'Perbandingan', 'Penukaran'], baris: 4 },
    pertanyaan: [
      'Mengapa setelah putaran pertama nilai terbesar pasti berada di ujung?',
      'Dalam keadaan apa bubble sort selesai paling cepat? Paling lambat?',
      'Coba urutkan 5 kartu angka dengan tangan memakai cara bubble sort. Catat langkahnya.',
    ],
    kuis: [
      {
        q: 'Pada bubble sort, dua elemen ditukar jika …',
        pilihan: ['Keduanya sama', 'Elemen kiri lebih besar dari elemen kanan (untuk urutan naik)', 'Elemen kanan lebih besar', 'Selalu ditukar'],
        benar: 1,
        alasan: 'Untuk mengurutkan dari kecil ke besar, pasangan yang kirinya lebih besar ditukar.',
      },
      {
        q: 'Data [3, 1, 2] setelah satu putaran bubble sort menjadi …',
        pilihan: ['[1, 2, 3]', '[1, 3, 2]', '[3, 2, 1]', '[2, 1, 3]'],
        benar: 0,
        alasan: '3>1 tukar → [1,3,2]; 3>2 tukar → [1,2,3].',
      },
      {
        q: 'Untuk 12 data, perbandingan paling banyak adalah …',
        pilihan: ['12', '24', '66', '144'],
        benar: 2,
        alasan: '11 + 10 + … + 1 = 12 × 11 / 2 = 66.',
      },
      {
        q: 'Variabel adaTukar bernilai false setelah satu putaran. Artinya …',
        pilihan: ['Data sudah urut, pengurutan boleh berhenti', 'Ada kesalahan program', 'Data harus diacak lagi', 'Lampu rusak'],
        benar: 0,
        alasan: 'Jika tidak ada satu pun penukaran, semua tetangga sudah berurutan.',
      },
    ],
  },

  'ct-status-tanah': {
    jenjang: ['SMP'],
    mapel: ['Informatika', 'Koding & KA', 'IPA'],
    fase: ['D'],
    tujuan: [
      'Peserta didik dapat menyusun percabangan bertingkat (if – else if – else) dengan urutan syarat yang benar.',
      'Peserta didik dapat mengubah bacaan sensor menjadi persen dengan map() dan constrain().',
    ],
    tabel: { kolom: ['Kelembapan diatur (%)', 'Nilai di Serial (%)', 'Lampu menyala', 'Keterangan'], baris: 5 },
    pertanyaan: [
      'Jika cabang "< 85" diperiksa paling awal, mengapa lampu merah dan kuning tidak pernah menyala?',
      'Mengapa nilai analog sensor justru turun saat tanah makin basah?',
      'Tentukan batas kelembapan yang cocok untuk tanaman cabai dan kaktus. Apa yang perlu diubah di program?',
    ],
    kuis: [
      {
        q: 'Kelembapan 45%. Lampu mana yang menyala?',
        pilihan: ['Merah', 'Kuning', 'Hijau', 'Biru'],
        benar: 1,
        alasan: '45 tidak < 30, tetapi < 60 → cabang kedua (kuning).',
      },
      {
        q: 'Pada if – else if – else, berapa cabang yang dijalankan dalam satu kali pemeriksaan?',
        pilihan: ['Semua cabang yang benar', 'Tepat satu cabang', 'Tidak ada', 'Dua cabang'],
        benar: 1,
        alasan: 'Hanya cabang pertama yang syaratnya benar; jika semua salah, bagian else.',
      },
      {
        q: 'constrain(nilai, 0, 100) berguna untuk …',
        pilihan: ['Menjaga nilai tetap di antara 0 dan 100', 'Mengalikan nilai dengan 100', 'Mengacak nilai', 'Membulatkan nilai'],
        benar: 0,
        alasan: 'Nilai di bawah 0 menjadi 0 dan di atas 100 menjadi 100.',
      },
    ],
  },

  'ct-pola-lampu': {
    jenjang: ['SD', 'SMP'],
    mapel: ['Koding & KA', 'Informatika'],
    fase: ['C', 'D'],
    tujuan: [
      'Peserta didik dapat mengenali pola berulang dan menuliskannya sebagai perulangan.',
      'Peserta didik dapat memakai variabel penghitung pada perulangan untuk mengendalikan banyak lampu.',
    ],
    tabel: { kolom: ['Pola', 'Urutan pin yang menyala', 'Perulangan yang dipakai', 'Lama satu putaran (ms)'], baris: 3 },
    pertanyaan: [
      'Tanpa perulangan, berapa blok yang dibutuhkan untuk pola "lampu berjalan"? Bandingkan dengan programmu.',
      'Apa yang berubah jika "hitung i dari 2 sampai 6" diganti "dari 6 sampai 2"?',
      'Rancang satu pola baru, tuliskan urutan lampunya, lalu buat programnya.',
    ],
    kuis: [
      {
        q: '"hitung i dari 2 sampai 6 langkah 1" menghasilkan nilai i …',
        pilihan: ['2, 3, 4, 5, 6', '2, 4, 6', '6, 5, 4, 3, 2', '1, 2, 3, 4, 5'],
        benar: 0,
        alasan: 'i mulai dari 2 dan bertambah 1 sampai 6.',
      },
      {
        q: 'Jika langkahnya diubah menjadi 2, lampu pin mana yang menyala?',
        pilihan: ['2, 3, 4', '2, 4, 6', '3, 5', 'Semua'],
        benar: 1,
        alasan: 'i = 2, lalu 4, lalu 6.',
      },
      {
        q: 'Perulangan di dalam perulangan disebut …',
        pilihan: ['Perulangan bersarang', 'Percabangan', 'Variabel ganda', 'Fungsi'],
        benar: 0,
        alasan: 'Contohnya "ulangi 3 kali" yang berisi "hitung i dari 2 sampai 6".',
      },
    ],
  },
};
