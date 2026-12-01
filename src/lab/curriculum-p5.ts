// Data kurikulum (p5) — misi 85–94 paket sekolah. Tipe di curriculum.ts.
import type { CurriculumInfo } from './curriculum';

export const CUR_P5: Record<string, CurriculumInfo> = {
  'bel-sekolah-rtc': {
    jenjang: ['SMP', 'SMA'],
    mapel: ['P5', 'Koding & KA', 'Informatika'],
    fase: ['D', 'E'],
    tujuan: [
      'Peserta didik dapat menjelaskan fungsi RTC dan baterai cadangan dalam menjaga waktu walau listrik padam.',
      'Peserta didik dapat menyusun jadwal dalam larik dan membandingkannya dengan waktu dari RTC menggunakan percabangan.',
      'Peserta didik dapat merancang solusi otomatisasi bel yang membedakan jadwal hari biasa dan hari Jumat.',
    ],
    tabel: { kolom: ['Hari', 'Jam diatur', 'Jam bel berbunyi', 'Keterangan di LCD', 'Jumlah dering'], baris: 6 },
    pertanyaan: [
      'Mengapa jadwal ditulis sebagai jam × 100 + menit? Apa keuntungannya dibanding menyimpan jam dan menit terpisah?',
      'Apa yang terjadi pada jam RTC bila daya papan dimatikan, dengan dan tanpa baterai CR2032?',
      'Bagaimana variabel sudahBunyi mencegah bel berdering berulang dalam menit yang sama?',
      'Usulkan satu fitur tambahan (mis. jadwal ujian, upacara Senin) dan jelaskan perubahan kodenya.',
    ],
    kuis: [
      {
        q: 'Alamat I²C modul RTC DS3231 adalah …',
        pilihan: ['0x27', '0x3C', '0x68', '0x57'],
        benar: 2,
        alasan: 'DS3231 menjawab di 0x68. 0x57 adalah EEPROM AT24C32 di modul yang sama, 0x27 biasanya LCD I²C.',
      },
      {
        q: 'Fungsi baterai CR2032 pada modul RTC adalah …',
        pilihan: ['Menyalakan Arduino', 'Menjaga jam tetap berjalan saat daya utama padam', 'Menambah volume bel', 'Mempercepat komunikasi I²C'],
        benar: 1,
        alasan: 'Baterai cadangan hanya memberi daya pada osilator dan penghitung waktu DS3231 ketika VCC hilang.',
      },
      {
        q: 'now.dayOfTheWeek() bernilai 5. Hari apakah itu?',
        pilihan: ['Kamis', 'Jumat', 'Sabtu', 'Minggu'],
        benar: 1,
        alasan: 'RTClib memakai 0 = Minggu, 1 = Senin, …, 5 = Jumat, 6 = Sabtu.',
      },
      {
        q: 'Jam 09:40 disimpan di jadwal sebagai …',
        pilihan: ['94', '940', '9400', '0940 (teks)'],
        benar: 1,
        alasan: 'jam × 100 + menit = 9 × 100 + 40 = 940.',
      },
    ],
  },

  'hidroponik-pintar': {
    jenjang: ['SMP', 'SMA'],
    mapel: ['Biologi', 'Kimia', 'P5'],
    fase: ['D', 'E', 'F'],
    tujuan: [
      'Peserta didik dapat menjelaskan hubungan pH dan kepekatan nutrisi (TDS) dengan penyerapan unsur hara oleh akar.',
      'Peserta didik dapat mengkalibrasi sensor pH dua titik dan menerapkan kompensasi suhu pada pengukuran TDS.',
      'Peserta didik dapat merancang sistem kendali dosis nutrisi otomatis untuk tanaman selada hidroponik.',
    ],
    tabel: { kolom: ['Waktu (detik)', 'TDS (ppm)', 'pH', 'Pompa (ON/OFF)', 'Status LED pH'], baris: 8 },
    pertanyaan: [
      'Mengapa TDS naik dan pH turun setiap kali nutrisi AB mix ditambahkan?',
      'Mengapa Arduino perlu menunggu beberapa detik setelah pompa mati sebelum mengukur lagi?',
      'Bila air bersuhu 35 °C tetapi kode tetap memakai 27 °C, bacaan TDS menjadi terlalu tinggi atau rendah? Jelaskan.',
      'Rentang TDS untuk selada 560–840 ppm, sedangkan cabai ±1260–1540 ppm. Bagian kode mana yang diubah untuk tanaman cabai?',
    ],
    kuis: [
      {
        q: 'Rentang pH larutan nutrisi yang ideal untuk sebagian besar sayuran hidroponik adalah …',
        pilihan: ['3,0–4,0', '5,5–6,5', '7,5–8,5', '9,0–10,0'],
        benar: 1,
        alasan: 'Pada pH 5,5–6,5 sebagian besar unsur hara makro dan mikro berada dalam bentuk yang mudah diserap akar.',
      },
      {
        q: 'Sensor TDS sebenarnya mengukur …',
        pilihan: ['Massa padatan dengan menimbang air', 'Daya hantar listrik larutan', 'Kekeruhan air', 'Kadar oksigen terlarut'],
        benar: 1,
        alasan: 'Ion terlarut menghantarkan listrik; TDS (ppm) dihitung dari konduktivitas dikali faktor (±0,5).',
      },
      {
        q: 'Mengapa pengukuran TDS perlu kompensasi suhu?',
        pilihan: ['Sensor rusak bila panas', 'Daya hantar larutan naik ±2 % setiap kenaikan 1 °C', 'Air panas mengandung lebih sedikit ion', 'Arduino lebih lambat saat panas'],
        benar: 1,
        alasan: 'Ion bergerak lebih cepat di air hangat sehingga konduktivitas naik walau jumlah zat terlarut sama.',
      },
      {
        q: 'Kalibrasi sensor pH dua titik memakai larutan …',
        pilihan: ['Air ledeng dan air hujan', 'Buffer pH 6,86 dan 4,01', 'Cuka dan sabun', 'Larutan nutrisi A dan B'],
        benar: 1,
        alasan: 'Larutan buffer standar memiliki pH yang tetap dan diketahui, sehingga kemiringan dan titik potong sensor dapat dihitung.',
      },
    ],
  },

  'detak-jantung': {
    jenjang: ['SMP', 'SMA'],
    mapel: ['Biologi', 'IPA'],
    fase: ['D', 'F'],
    tujuan: [
      'Peserta didik dapat menjelaskan prinsip fotopletismografi (PPG) untuk mendeteksi denyut nadi.',
      'Peserta didik dapat menghitung frekuensi denyut jantung (BPM) dari jarak antardetak (IBI).',
      'Peserta didik dapat membandingkan denyut jantung sebelum dan sesudah olahraga serta menganalisis waktu pemulihannya.',
    ],
    tabel: { kolom: ['Kondisi', 'Waktu setelah olahraga (detik)', 'IBI (ms)', 'BPM', 'Kategori'], baris: 8 },
    pertanyaan: [
      'Mengapa denyut jantung meningkat saat berolahraga? Kaitkan dengan kebutuhan oksigen dan pengeluaran CO₂ oleh sel otot.',
      'Gambarkan grafik BPM terhadap waktu pemulihan. Berapa detik yang dibutuhkan untuk kembali mendekati denyut istirahat?',
      'Mengapa BPM dihitung dari rata-rata beberapa IBI, bukan satu IBI saja?',
      'Faktor apa saja selain olahraga yang dapat memengaruhi denyut jantung?',
    ],
    kuis: [
      {
        q: 'Denyut jantung istirahat normal untuk remaja dan orang dewasa adalah …',
        pilihan: ['20–40 BPM', '60–100 BPM', '120–160 BPM', '180–220 BPM'],
        benar: 1,
        alasan: 'Denyut istirahat normal 60–100 kali per menit; atlet terlatih bisa lebih rendah.',
      },
      {
        q: 'Jarak antardetak (IBI) terukur 750 ms. Berapa BPM-nya?',
        pilihan: ['75', '80', '90', '133'],
        benar: 1,
        alasan: 'BPM = 60000 ÷ IBI = 60000 ÷ 750 = 80.',
      },
      {
        q: 'Pulse Sensor mendeteksi denyut dengan cara …',
        pilihan: ['Mendengar bunyi jantung', 'Mengukur perubahan cahaya yang diserap darah di jari', 'Mengukur tegangan listrik otot jantung', 'Mengukur suhu kulit'],
        benar: 1,
        alasan: 'Fotopletismografi: volume darah di kapiler berubah tiap detak sehingga cahaya yang dipantulkan/diserap berubah.',
      },
      {
        q: 'Setelah olahraga, denyut jantung orang yang bugar biasanya …',
        pilihan: ['Tidak naik sama sekali', 'Turun ke denyut istirahat lebih cepat', 'Tetap tinggi selama berjam-jam', 'Turun di bawah 30 BPM'],
        benar: 1,
        alasan: 'Kebugaran kardiovaskular yang baik ditandai pemulihan denyut yang cepat.',
      },
    ],
  },

  'panel-surya': {
    jenjang: ['SMP', 'SMA'],
    mapel: ['Fisika', 'IPA', 'P5'],
    fase: ['D', 'E'],
    tujuan: [
      'Peserta didik dapat mengukur tegangan panel surya lewat pembagi tegangan dan menghitung arus, daya, serta energi listrik.',
      'Peserta didik dapat menyelidiki pengaruh sudut datang cahaya dan intensitas cahaya terhadap daya panel surya.',
      'Peserta didik dapat menghitung efisiensi konversi energi panel surya dan mengaitkannya dengan energi terbarukan.',
    ],
    tabel: { kolom: ['Sudut datang (°)', 'Iradiasi (W/m²)', 'Tegangan (V)', 'Arus (mA)', 'Daya (mW)', 'Efisiensi (%)'], baris: 7 },
    pertanyaan: [
      'Bagaimana hubungan daya panel dengan sudut datang cahaya? Bandingkan hasilmu dengan P₀ × cos θ.',
      'Mengapa tegangan panel tidak boleh dihubungkan langsung ke pin analog Arduino?',
      'Pada resistor beban berapa daya panel paling besar? Jelaskan dengan konsep titik daya maksimum.',
      'Hitung berapa lama panel ini harus disinari untuk menghasilkan energi yang dipakai Arduino Uno (±0,23 W) selama 1 jam.',
    ],
    kuis: [
      {
        q: 'Tegangan di pin S sensor tegangan terbaca 1,26 V. Berapa tegangan panel (pembagi 1:5)?',
        pilihan: ['0,25 V', '1,26 V', '5,0 V', '6,3 V'],
        benar: 3,
        alasan: 'V panel = 1,26 V × 5 = 6,3 V.',
      },
      {
        q: 'Panel menghasilkan 6 V pada beban 47 Ω. Dayanya sekitar …',
        pilihan: ['128 mW', '282 mW', '766 mW', '1,2 W'],
        benar: 2,
        alasan: 'I = V/R = 6/47 ≈ 0,128 A; P = V × I ≈ 6 × 0,128 ≈ 0,766 W = 766 mW.',
      },
      {
        q: 'Daya panel surya paling besar ketika …',
        pilihan: ['Cahaya datang sejajar permukaan panel', 'Cahaya datang tegak lurus permukaan panel', 'Panel dalam keadaan panas sekali', 'Beban dilepas (rangkaian terbuka)'],
        benar: 1,
        alasan: 'Iradiasi yang diterima sebanding cos θ, maksimum saat θ = 0° (tegak lurus). Rangkaian terbuka tidak mengalirkan arus sehingga daya nol.',
      },
      {
        q: 'Efisiensi panel = 0,85 W ÷ (800 W/m² × 0,0066 m²) ≈ …',
        pilihan: ['1,6 %', '16 %', '60 %', '94 %'],
        benar: 1,
        alasan: 'Daya cahaya masuk = 800 × 0,0066 = 5,28 W; 0,85 ÷ 5,28 ≈ 0,16 = 16 %.',
      },
    ],
  },

  'titrasi-ph': {
    jenjang: ['SMA'],
    mapel: ['Kimia'],
    fase: ['F'],
    tujuan: [
      'Peserta didik dapat melakukan titrasi asam lemah dengan basa kuat secara otomatis dan merekam kurva titrasi.',
      'Peserta didik dapat menentukan titik ekuivalen dari kemiringan kurva pH dan menghitung konsentrasi asam.',
      'Peserta didik dapat menjelaskan perbedaan kurva titrasi asam kuat–basa kuat dan asam lemah–basa kuat.',
    ],
    tabel: { kolom: ['Volume NaOH (mL)', 'pH', 'ΔpH/ΔV', 'Warna fenolftalein'], baris: 12 },
    pertanyaan: [
      'Mengapa pH pada titik ekuivalen titrasi asam asetat dengan NaOH lebih dari 7?',
      'Tentukan pKa asam asetat dari kurvamu (pH pada setengah volume ekuivalen) dan bandingkan dengan literatur (4,76).',
      'Mengapa langkah penambahan NaOH diperkecil di dekat titik ekuivalen?',
      'Bandingkan kurva HCl–NaOH dan CH₃COOH–NaOH: bagian mana yang berbeda dan mengapa?',
    ],
    kuis: [
      {
        q: 'Titik ekuivalen tercapai pada 25,0 mL NaOH 0,1 M untuk 25 mL asam. Konsentrasi asam adalah …',
        pilihan: ['0,01 M', '0,05 M', '0,1 M', '0,25 M'],
        benar: 2,
        alasan: 'M_asam = M_basa × V_basa ÷ V_asam = 0,1 × 25 ÷ 25 = 0,1 M.',
      },
      {
        q: 'pH pada titik ekuivalen titrasi CH₃COOH dengan NaOH berada di sekitar …',
        pilihan: ['4,8', '7,0', '8,7', '12,5'],
        benar: 2,
        alasan: 'Garam CH₃COONa terhidrolisis menghasilkan OH⁻, sehingga larutan bersifat basa lemah (±8,7).',
      },
      {
        q: 'Indikator yang paling tepat untuk titrasi asam lemah dengan basa kuat adalah …',
        pilihan: ['Metil oranye (3,1–4,4)', 'Metil merah (4,4–6,2)', 'Fenolftalein (8,2–10)', 'Tidak perlu indikator'],
        benar: 2,
        alasan: 'Trayek fenolftalein mencakup pH titik ekuivalen (±8,7).',
      },
      {
        q: 'Sebelum titik ekuivalen, campuran CH₃COOH dan CH₃COONa bersifat …',
        pilihan: ['Larutan penyangga', 'Larutan garam netral', 'Basa kuat', 'Asam kuat'],
        benar: 0,
        alasan: 'Asam lemah bersama basa konjugasinya membentuk penyangga sehingga pH naik perlahan.',
      },
      {
        q: 'Titik ekuivalen ditentukan dari kurva sebagai …',
        pilihan: ['pH tepat 7', 'Volume saat kemiringan ΔpH/ΔV terbesar', 'Volume NaOH pertama', 'pH tertinggi'],
        benar: 1,
        alasan: 'Lonjakan pH paling tajam terjadi di titik ekuivalen; pH-nya bergantung jenis asam.',
      },
    ],
  },

  'kebisingan-kelas': {
    jenjang: ['SD', 'SMP'],
    mapel: ['IPA', 'P5'],
    fase: ['C', 'D'],
    tujuan: [
      'Peserta didik dapat menjelaskan bahwa bunyi adalah getaran yang merambat dan kerasnya bunyi berkaitan dengan amplitudo.',
      'Peserta didik dapat mengukur tingkat kebisingan dalam desibel dan membandingkan berbagai suasana kelas.',
      'Peserta didik dapat mengusulkan kesepakatan kelas untuk menjaga kenyamanan belajar berdasarkan data kebisingan.',
    ],
    tabel: { kolom: ['Suasana', 'Tingkat bunyi (dB)', 'Jumlah LED menyala', 'Warna LED', 'Nyaman untuk belajar? (Ya/Tidak)'], baris: 6 },
    pertanyaan: [
      'Mengapa sensor perlu mengambil nilai terbesar dan terkecil selama 50 ms, bukan satu pembacaan saja?',
      'Suasana mana yang melewati 70 dB? Apa dampaknya bagi konsentrasi belajar?',
      'Sebutkan tiga cara mengurangi kebisingan di kelasmu.',
    ],
    kuis: [
      {
        q: 'Bunyi yang lebih keras memiliki …',
        pilihan: ['Frekuensi lebih rendah', 'Amplitudo lebih besar', 'Cepat rambat lebih kecil', 'Panjang gelombang nol'],
        benar: 1,
        alasan: 'Kuat-lemahnya bunyi (kenyaringan) ditentukan amplitudo getaran; tinggi-rendah nada ditentukan frekuensi.',
      },
      {
        q: 'Kenaikan 20 dB berarti amplitudo tekanan bunyi naik …',
        pilihan: ['2 kali', '10 kali', '20 kali', '100 kali'],
        benar: 1,
        alasan: 'dB = 20 log₁₀(A₂/A₁); 20 dB → A₂/A₁ = 10.',
      },
      {
        q: 'Satuan yang dipakai untuk mengukur tingkat kebisingan adalah …',
        pilihan: ['Hertz (Hz)', 'Desibel (dB)', 'Volt (V)', 'Newton (N)'],
        benar: 1,
        alasan: 'Tingkat intensitas bunyi dinyatakan dalam desibel.',
      },
    ],
  },

  'line-follower-pid': {
    jenjang: ['SMA'],
    mapel: ['Koding & KA', 'Informatika'],
    fase: ['E', 'F'],
    tujuan: [
      'Peserta didik dapat menjelaskan konsep galat (error) dan umpan balik pada sistem kendali robot.',
      'Peserta didik dapat menerapkan algoritma kendali PID dan menjelaskan peran Kp, Ki, dan Kd.',
      'Peserta didik dapat melakukan tuning parameter PID secara sistematis berdasarkan data uji.',
    ],
    tabel: { kolom: ['Kp', 'Ki', 'Kd', 'Kecepatan dasar', 'Waktu 1 putaran (detik)', 'Keluar garis? (Ya/Tidak)'], baris: 8 },
    pertanyaan: [
      'Apa perbedaan gerak robot dengan kendali bang-bang (misi 21) dan kendali PID?',
      'Apa yang terjadi bila Kd = 0? Mengapa suku derivatif dapat meredam ayunan?',
      'Mengapa nilai integral dibatasi (constrain) di antara −40 dan 40?',
      'Sebutkan dua contoh alat sehari-hari yang memakai kendali umpan balik seperti PID.',
    ],
    kuis: [
      {
        q: 'Pada kendali PID, suku D (derivatif) bereaksi terhadap …',
        pilihan: ['Galat saat ini', 'Jumlah galat yang menumpuk', 'Laju perubahan galat', 'Kecepatan dasar robot'],
        benar: 2,
        alasan: 'D = Kd × (galat − galat sebelumnya): menahan belokan berlebih sehingga ayunan teredam.',
      },
      {
        q: 'Sensor kiri di atas garis dan sensor kanan di luar garis. Galat dalam kode bernilai …',
        pilihan: ['−1 (robot harus belok kiri)', '0', '+1 (robot harus belok kanan)', '±2'],
        benar: 0,
        alasan: 'Garis berada di kiri robot, sehingga galat −1 membuat roda kiri lebih lambat dan robot berbelok ke kiri.',
      },
      {
        q: 'Kp terlalu besar tanpa Kd biasanya membuat robot …',
        pilihan: ['Berjalan lurus sempurna', 'Berayun zig-zag (osilasi)', 'Berhenti total', 'Mundur'],
        benar: 1,
        alasan: 'Koreksi yang terlalu kuat menyebabkan robot melewati garis lalu mengoreksi berlebih ke arah sebaliknya.',
      },
      {
        q: 'Kendali PID termasuk sistem …',
        pilihan: ['Loop terbuka', 'Loop tertutup (umpan balik)', 'Acak', 'Tanpa sensor'],
        benar: 1,
        alasan: 'PID terus membandingkan keluaran (posisi robot) dengan target dan mengoreksinya.',
      },
    ],
  },

  'kualitas-air-minum': {
    jenjang: ['SMP', 'SMA'],
    mapel: ['Koding & KA', 'Kimia', 'P5'],
    fase: ['D', 'E'],
    tujuan: [
      'Peserta didik dapat menjelaskan parameter kimia air minum (pH dan TDS) beserta ambang batasnya.',
      'Peserta didik dapat menyusun pohon keputusan (decision tree) untuk mengklasifikasikan data sensor.',
      'Peserta didik dapat mengevaluasi keterbatasan model AI berbasis aturan dalam menentukan kelayakan air minum.',
    ],
    tabel: { kolom: ['Sampel air', 'pH', 'TDS (ppm)', 'Keputusan', 'Simpul penentu'], baris: 8 },
    pertanyaan: [
      'Gambarkan pohon keputusan dari kode. Berapa simpul pertanyaan dan berapa daun keputusan yang ada?',
      'Mengapa urutan pertanyaan (TDS dulu, lalu pH) tidak mengubah hasil untuk sampel yang tidak layak? Kapan urutan bisa berpengaruh?',
      'Air "LAYAK" menurut alat ini apakah pasti aman diminum? Parameter apa yang belum diukur?',
      'Bagaimana jika pohon keputusan dibuat otomatis oleh komputer dari data ribuan sampel? Apa yang dibutuhkan?',
    ],
    kuis: [
      {
        q: 'Rentang pH air minum menurut standar kesehatan Indonesia adalah …',
        pilihan: ['4,5–6,5', '6,5–8,5', '8,5–10,5', '7,0 tepat'],
        benar: 1,
        alasan: 'Permenkes menetapkan pH air minum 6,5–8,5.',
      },
      {
        q: 'Pada pohon keputusan, "daun" (leaf) berisi …',
        pilihan: ['Pertanyaan tentang fitur', 'Keputusan/kelas akhir', 'Data mentah sensor', 'Nilai acak'],
        benar: 1,
        alasan: 'Simpul berisi pertanyaan, sedangkan daun berisi hasil klasifikasi.',
      },
      {
        q: 'Sampel air rawa gambut: pH 4,6 dan TDS 60 ppm. Keputusan pohon ini adalah …',
        pilihan: ['LAYAK MINUM', 'TIDAK LAYAK karena TDS tinggi', 'TIDAK LAYAK karena terlalu asam', 'TIDAK LAYAK karena terlalu basa'],
        benar: 2,
        alasan: 'TDS 60 < 300 lolos simpul pertama; pH 4,6 < 6,5 sehingga diputuskan terlalu asam.',
      },
      {
        q: 'AI berbasis aturan seperti ini mendapatkan ambang batasnya dari …',
        pilihan: ['Belajar sendiri tanpa data', 'Pengetahuan pakar/standar yang ditulis manusia', 'Undian', 'Kecepatan prosesor'],
        benar: 1,
        alasan: 'Sistem pakar memakai aturan dari ahli; machine learning dapat mempelajari ambang dari data berlabel.',
      },
    ],
  },

  'jam-meja-rtc': {
    jenjang: ['SD', 'SMP'],
    mapel: ['Koding & KA', 'Informatika'],
    fase: ['C', 'D'],
    tujuan: [
      'Peserta didik dapat membedakan pencatat waktu millis() dengan jam waktu nyata (RTC).',
      'Peserta didik dapat menampilkan jam, tanggal, dan suhu pada layar 7-segment menggunakan percabangan.',
    ],
    tabel: { kolom: ['Percobaan', 'Jam sebelum daya dimatikan', 'Lama dimatikan (detik)', 'Jam setelah dinyalakan', 'Tepat? (Ya/Tidak)'], baris: 4 },
    pertanyaan: [
      'Mengapa jam tetap tepat walau papan dimatikan, padahal millis() kembali ke nol?',
      'Bagaimana titik dua dibuat berkedip setiap detik?',
      'Apa yang terjadi bila baterai CR2032 dilepas lalu daya dimatikan?',
    ],
    kuis: [
      {
        q: 'Fungsi millis() di Arduino menghitung …',
        pilihan: ['Jam dan tanggal sebenarnya', 'Milidetik sejak papan menyala', 'Suhu ruangan', 'Jumlah tombol ditekan'],
        benar: 1,
        alasan: 'millis() mulai dari 0 setiap papan dinyalakan atau di-reset.',
      },
      {
        q: 'Pada showNumberDecEx(1030, TITIK_DUA, true), layar menampilkan …',
        pilihan: ['1030', '10:30', '1:030', '30:10'],
        benar: 1,
        alasan: 'Angka 1030 ditampilkan di 4 digit dengan titik dua menyala di tengah: 10:30.',
      },
      {
        q: 'now.second() % 2 == 0 bernilai benar ketika …',
        pilihan: ['Detik genap', 'Detik ganjil', 'Setiap menit', 'Tidak pernah'],
        benar: 0,
        alasan: 'Sisa bagi 2 bernilai 0 untuk bilangan genap, sehingga titik dua menyala selang-seling tiap detik.',
      },
    ],
  },

  'pengunjung-perpustakaan': {
    jenjang: ['SMP'],
    mapel: ['Koding & KA', 'Informatika', 'P5'],
    fase: ['D'],
    tujuan: [
      'Peserta didik dapat menentukan arah gerak dari urutan dua sensor menggunakan mesin keadaan (state machine).',
      'Peserta didik dapat mencatat kejadian beserta cap waktu dari RTC dan merekap data per jam.',
      'Peserta didik dapat menyajikan data kunjungan perpustakaan untuk membantu pengambilan keputusan sekolah.',
    ],
    tabel: { kolom: ['Jam', 'Masuk', 'Keluar', 'Di dalam', 'Catatan'], baris: 8 },
    pertanyaan: [
      'Mengapa satu sensor saja tidak cukup untuk membedakan orang masuk dan keluar?',
      'Apa fungsi keadaan "T" (tunggu lewat) dalam program? Apa yang terjadi bila keadaan ini dihapus?',
      'Bagaimana data per jam dapat dipakai pustakawan untuk mengatur jadwal piket atau kegiatan literasi?',
    ],
    kuis: [
      {
        q: 'Sensor LUAR terhalang lebih dulu, lalu sensor DALAM. Program mencatat …',
        pilihan: ['KELUAR', 'MASUK', 'Tidak ada', 'Dua orang'],
        benar: 1,
        alasan: 'Urutan luar → dalam berarti orang bergerak dari luar ke dalam perpustakaan.',
      },
      {
        q: 'Mengapa ada jeda delay(20) di antara pengukuran dua sensor ultrasonik?',
        pilihan: ['Agar LCD tidak berkedip', 'Agar gema sensor pertama tidak tertangkap sensor kedua', 'Agar RTC sempat menghitung', 'Agar baterai hemat'],
        benar: 1,
        alasan: 'Gelombang ultrasonik bisa memantul beberapa kali; jeda memberi waktu gema lama menghilang.',
      },
      {
        q: 'Jumlah orang di dalam ruangan dihitung dengan …',
        pilihan: ['masuk + keluar', 'masuk − keluar', 'masuk × keluar', 'keluar − masuk'],
        benar: 1,
        alasan: 'Setiap orang masuk menambah dan setiap orang keluar mengurangi isi ruangan.',
      },
    ],
  },
};
