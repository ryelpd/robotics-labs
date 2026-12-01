/** catatan jujur: Mode Kelas bukan sistem anti-curang */
export function HonestNote() {
  return (
    <p className="g-honest" role="note">
      <b>Penting:</b> Mode Kelas berjalan tanpa server. Link tugas dan kode hasil tidak dienkripsi; kode hasil hanya
      diberi <i>checksum</i> untuk menangkap salah salin. Ini <b>bukan</b> sistem anti-curang — siswa yang paham teknis
      bisa membuat kode palsu. Pakai rekap ini sebagai pendamping, bukan satu-satunya dasar penilaian.
    </p>
  );
}
