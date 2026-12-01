// Data kurikulum Lab Listrik (misi 57–64) — lihat tipe di curriculum.ts
import type { CurriculumInfo } from './curriculum';

export const CUR_LISTRIK: Record<string, CurriculumInfo> = {
  'led-dan-resistor': {
    jenjang: ['SMP', 'SMA'],
    mapel: ['IPA', 'Fisika'],
    fase: ['D', 'E'],
    tujuan: [
      'Peserta didik dapat merangkai LED dengan resistor pembatas arus sesuai polaritasnya.',
      'Peserta didik dapat menghitung arus LED dengan Hukum Ohm dan membandingkannya dengan hasil ukur amperemeter.',
    ],
    tabel: { kolom: ['Resistor (Ω)', 'Arus hitung (mA)', 'Arus ukur (mA)', 'Terang LED'], baris: 4 },
    pertanyaan: [
      'Mengapa LED putus bila disambung langsung ke pin 5 V tanpa resistor?',
      'Bagaimana hubungan nilai resistor dengan arus dan terang LED?',
      'Mengapa amperemeter harus dipasang seri?',
    ],
    kuis: [
      { q: 'Kaki LED yang lebih panjang adalah…', pilihan: ['Katoda (−)', 'Anoda (+)', 'Tidak ada bedanya', 'Kaki ground'], benar: 1, alasan: 'Kaki panjang = anoda (+), dihubungkan ke sisi yang lebih positif.' },
      { q: 'LED merah (1,9 V) dengan resistor 220 Ω dari 5 V. Arusnya kira-kira…', pilihan: ['1,4 mA', '14 mA', '140 mA', '23 mA'], benar: 1, alasan: 'I = (5 − 1,9) / 220 ≈ 0,014 A = 14 mA.' },
      { q: 'Jika resistor diganti dengan nilai yang lebih besar, LED menjadi…', pilihan: ['Lebih terang', 'Lebih redup', 'Putus', 'Berganti warna'], benar: 1, alasan: 'Hambatan lebih besar → arus lebih kecil → cahaya lebih redup.' },
      { q: 'Cara memasang amperemeter yang benar adalah…', pilihan: ['Paralel dengan LED', 'Seri dalam rangkaian', 'Ke kutub baterai langsung', 'Sejajar dengan resistor'], benar: 1, alasan: 'Arus harus melewati amperemeter, jadi dipasang seri.' },
    ],
  },
  'seri-paralel': {
    jenjang: ['SMP'],
    mapel: ['IPA'],
    fase: ['D'],
    tujuan: [
      'Peserta didik dapat membedakan rangkaian seri dan paralel dari jalur arusnya.',
      'Peserta didik dapat membandingkan tegangan dan nyala lampu pada rangkaian seri dan paralel melalui pengukuran.',
    ],
    tabel: { kolom: ['Lampu', 'Susunan', 'Tegangan (V)', 'Nyala (redup/terang)'], baris: 3 },
    pertanyaan: [
      'Mengapa lampu 3 lebih terang daripada lampu 1 dan 2?',
      'Apa yang terjadi pada lampu lain bila satu lampu seri dilepas? Bagaimana dengan lampu paralel?',
      'Rangkaian apa yang dipakai di instalasi listrik rumah? Mengapa?',
    ],
    kuis: [
      { q: 'Pada rangkaian seri, besaran yang sama di setiap lampu adalah…', pilihan: ['Tegangan', 'Arus', 'Daya', 'Hambatan'], benar: 1, alasan: 'Hanya ada satu jalur, sehingga arus di setiap titik sama.' },
      { q: 'Dua lampu identik disusun seri pada baterai 6 V. Tegangan tiap lampu…', pilihan: ['6 V', '3 V', '12 V', '1,5 V'], benar: 1, alasan: 'Tegangan dibagi rata: 6 V / 2 = 3 V.' },
      { q: 'Lampu di rumah dipasang paralel agar…', pilihan: ['Lebih hemat kabel', 'Tiap lampu mendapat tegangan penuh dan bisa dinyalakan sendiri-sendiri', 'Arusnya lebih kecil', 'Saklar tidak diperlukan'], benar: 1, alasan: 'Setiap cabang paralel mendapat tegangan sumber dan tidak bergantung pada lampu lain.' },
      { q: 'Voltmeter dipasang…', pilihan: ['Seri dengan komponen', 'Paralel dengan komponen yang diukur', 'Di antara saklar', 'Tanpa kabel COM'], benar: 1, alasan: 'Voltmeter mengukur beda potensial di kedua ujung komponen, jadi dipasang paralel.' },
    ],
  },
  'hukum-ohm': {
    jenjang: ['SMA'],
    mapel: ['Fisika'],
    fase: ['F'],
    tujuan: [
      'Peserta didik dapat menyelidiki hubungan tegangan dan arus pada resistor.',
      'Peserta didik dapat menentukan nilai hambatan dari kemiringan grafik V–I.',
    ],
    tabel: { kolom: ['No', 'V_R (V)', 'I (mA)', 'R = V/I (Ω)'], baris: 6 },
    pertanyaan: [
      'Bagaimana bentuk grafik V terhadap I? Apa arti kemiringannya?',
      'Mengapa arus dapat diukur dari tegangan resistor shunt 100 Ω?',
      'Sebutkan sumber kesalahan pengukuran pada percobaan ini.',
    ],
    kuis: [
      { q: 'Hukum Ohm menyatakan…', pilihan: ['V = I / R', 'V = I × R', 'I = V × R', 'R = V × I'], benar: 1, alasan: 'Tegangan sebanding dengan arus, dengan hambatan sebagai konstanta: V = I × R.' },
      { q: 'Grafik V (sumbu y) terhadap I (sumbu x) untuk resistor ohmik berupa…', pilihan: ['Parabola', 'Garis lurus melalui titik asal', 'Garis mendatar', 'Kurva eksponensial'], benar: 1, alasan: 'Hubungan linear dengan kemiringan R.' },
      { q: 'Tegangan resistor shunt 100 Ω terbaca 0,25 V. Arusnya…', pilihan: ['25 mA', '2,5 mA', '0,25 mA', '250 mA'], benar: 1, alasan: 'I = 0,25 / 100 = 0,0025 A = 2,5 mA.' },
      { q: 'Jika V = 4 V dan I = 4 mA, hambatannya…', pilihan: ['1 Ω', '16 Ω', '1 kΩ', '4 kΩ'], benar: 2, alasan: 'R = 4 / 0,004 = 1000 Ω = 1 kΩ.' },
    ],
  },
  'karakteristik-led': {
    jenjang: ['SMA'],
    mapel: ['Fisika'],
    fase: ['F'],
    tujuan: [
      'Peserta didik dapat mengukur karakteristik arus–tegangan LED.',
      'Peserta didik dapat membedakan komponen ohmik dan non-ohmik berdasarkan grafik I–V.',
    ],
    tabel: { kolom: ['No', 'V_LED (V)', 'I (mA)', 'Nyala?'], baris: 8 },
    pertanyaan: [
      'Pada tegangan berapa LED mulai menghantarkan arus?',
      'Mengapa LED disebut komponen non-ohmik?',
      'Mengapa LED tetap membutuhkan resistor seri walau tegangannya kecil?',
    ],
    kuis: [
      { q: 'Grafik I–V sebuah LED berbentuk…', pilihan: ['Garis lurus', 'Melengkung: arus naik tajam setelah tegangan ambang', 'Garis mendatar', 'Lingkaran'], benar: 1, alasan: 'Di bawah tegangan ambang hampir tidak ada arus; setelahnya arus naik eksponensial.' },
      { q: 'Tegangan maju LED biru dibanding LED merah…', pilihan: ['Lebih kecil', 'Sama', 'Lebih besar', 'Nol'], benar: 2, alasan: 'Foton biru berenergi lebih besar, sehingga tegangan majunya ±3 V dibanding merah ±1,9 V.' },
      { q: 'Komponen disebut non-ohmik bila…', pilihan: ['Hambatannya tetap', 'Perbandingan V/I berubah-ubah', 'Tidak bisa dialiri arus', 'Selalu putus'], benar: 1, alasan: 'Pada komponen non-ohmik nilai V/I tidak konstan.' },
    ],
  },
  'pembagi-tegangan-ldr': {
    jenjang: ['SMP', 'SMA'],
    mapel: ['IPA', 'Fisika', 'Informatika'],
    fase: ['D', 'E'],
    tujuan: [
      'Peserta didik dapat menjelaskan prinsip rangkaian pembagi tegangan.',
      'Peserta didik dapat memanfaatkan LDR dalam pembagi tegangan sebagai sensor cahaya untuk lampu otomatis.',
    ],
    tabel: { kolom: ['Kondisi cahaya', 'R LDR (Ω)', 'V_out hitung (V)', 'V_out ukur (V)', 'LED'], baris: 4 },
    pertanyaan: [
      'Mengapa V_out turun saat ruangan gelap?',
      'Bagaimana jika posisi LDR dan resistor 10 kΩ ditukar?',
      'Sebutkan penerapan lampu otomatis di sekitarmu.',
    ],
    kuis: [
      { q: 'Rumus pembagi tegangan dengan R1 di atas dan R2 di bawah adalah…', pilihan: ['V_out = V × R1/(R1+R2)', 'V_out = V × R2/(R1+R2)', 'V_out = V × (R1+R2)', 'V_out = V / R2'], benar: 1, alasan: 'Tegangan yang diambil di atas R2 sebanding dengan R2 terhadap total hambatan.' },
      { q: 'Saat cahaya makin terang, hambatan LDR…', pilihan: ['Naik', 'Turun', 'Tetap', 'Menjadi nol'], benar: 1, alasan: 'LDR adalah fotoresistor: makin terang makin kecil hambatannya.' },
      { q: 'R1 = R2 = 10 kΩ dengan 5 V. V_out…', pilihan: ['5 V', '2,5 V', '0 V', '10 V'], benar: 1, alasan: 'Hambatan sama membagi tegangan sama besar.' },
    ],
  },
  'tombol-pull-down': {
    jenjang: ['SMP', 'SMA'],
    mapel: ['Informatika', 'IPA'],
    fase: ['D', 'E'],
    tujuan: [
      'Peserta didik dapat menjelaskan masalah pin masukan yang mengambang.',
      'Peserta didik dapat membedakan logika tombol dengan resistor pull-down dan INPUT_PULLUP.',
    ],
    tabel: { kolom: ['Tombol', 'Dilepas (0/1)', 'Ditekan (0/1)', 'Jenis resistor'], baris: 3 },
    pertanyaan: [
      'Apa yang dimaksud dengan pin mengambang (floating)?',
      'Mengapa logika tombol B terbalik?',
      'Kapan kamu memilih INPUT_PULLUP dibanding resistor pull-down luar?',
    ],
    kuis: [
      { q: 'Tombol dengan resistor pull-down terbaca … saat ditekan.', pilihan: ['LOW', 'HIGH', 'Acak', 'Analog'], benar: 1, alasan: 'Saat ditekan pin tersambung ke 5 V sehingga terbaca HIGH.' },
      { q: 'Dengan INPUT_PULLUP, tombol ke GND terbaca … saat ditekan.', pilihan: ['HIGH', 'LOW', '1023', 'Acak'], benar: 1, alasan: 'Pull-up menahan pin HIGH; tombol ditekan menariknya ke GND (LOW).' },
      { q: 'Fungsi resistor pull-down adalah…', pilihan: ['Menaikkan arus', 'Menahan pin pada LOW saat tombol dilepas', 'Melindungi LED', 'Menghemat baterai'], benar: 1, alasan: 'Tanpanya pin mengambang dan pembacaan acak.' },
    ],
  },
  'pengisian-kapasitor': {
    jenjang: ['SMA'],
    mapel: ['Fisika', 'Matematika'],
    fase: ['F'],
    tujuan: [
      'Peserta didik dapat menyelidiki proses pengisian dan pengosongan kapasitor pada rangkaian RC.',
      'Peserta didik dapat menentukan konstanta waktu τ dari data dan membandingkannya dengan R × C.',
    ],
    tabel: { kolom: ['t (s)', 'Vc pengisian (V)', 'Vc pengosongan (V)'], baris: 8 },
    pertanyaan: [
      'Berapa tegangan kapasitor setelah 1 τ pada pengisian? Bandingkan dengan teori 63%.',
      'Bagaimana bentuk grafik ln(5 − Vc) terhadap t, dan apa arti kemiringannya?',
      'Apa yang terjadi pada τ bila kapasitor diganti 470 µF?',
    ],
    kuis: [
      { q: 'Konstanta waktu rangkaian RC adalah…', pilihan: ['R + C', 'R × C', 'R / C', 'C / R'], benar: 1, alasan: 'τ = R × C; untuk 10 kΩ dan 100 µF hasilnya 1 detik.' },
      { q: 'Setelah 1 τ pengisian, tegangan kapasitor mencapai sekitar…', pilihan: ['37%', '50%', '63%', '100%'], benar: 2, alasan: '1 − e⁻¹ ≈ 0,63.' },
      { q: 'Kurva pengisian kapasitor berbentuk…', pilihan: ['Garis lurus', 'Eksponensial yang makin melandai', 'Sinusoidal', 'Tangga'], benar: 1, alasan: 'Vc = V(1 − e^(−t/τ)) naik cepat lalu melambat.' },
      { q: 'Kaki kapasitor elektrolit yang bergaris putih harus ke…', pilihan: ['Tegangan lebih tinggi', 'Tegangan lebih rendah (−)', 'Mana saja', 'Pin analog'], benar: 1, alasan: 'Garis menandai kaki negatif; terbalik bisa merusak kapasitor.' },
    ],
  },
  'dioda-polaritas': {
    jenjang: ['SMP', 'SMA'],
    mapel: ['IPA', 'Fisika'],
    fase: ['D', 'F'],
    tujuan: [
      'Peserta didik dapat menjelaskan sifat dioda yang hanya menghantarkan arus satu arah.',
      'Peserta didik dapat mengukur penurunan tegangan dioda pada bias maju.',
    ],
    tabel: { kolom: ['Cabang', 'Arah dioda', 'LED menyala?', 'Tegangan setelah dioda (V)'], baris: 3 },
    pertanyaan: [
      'Mengapa LED di cabang B tidak menyala?',
      'Berapa penurunan tegangan pada dioda maju?',
      'Sebutkan alat sehari-hari yang memakai dioda.',
    ],
    kuis: [
      { q: 'Dioda menghantarkan arus dari…', pilihan: ['Katoda ke anoda', 'Anoda ke katoda', 'Dua arah', 'Tidak menghantar sama sekali'], benar: 1, alasan: 'Bias maju: anoda lebih positif dari katoda.' },
      { q: 'Penurunan tegangan dioda silikon saat bias maju sekitar…', pilihan: ['0,07 V', '0,7 V', '7 V', '1,9 V'], benar: 1, alasan: 'Dioda silikon (1N4007) ±0,6–0,7 V.' },
      { q: 'Sisi dioda yang bergaris perak adalah…', pilihan: ['Anoda', 'Katoda', 'Pusat', 'Ground papan'], benar: 1, alasan: 'Garis menandai katoda.' },
    ],
  },
};
