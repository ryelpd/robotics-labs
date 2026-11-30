// Buffer teks berbatas: simpan hanya bagian akhir agar memori tidak tumbuh tanpa batas.

/** batas default buffer Serial (karakter) yang disimpan untuk snapshot */
export const SERIAL_BUFFER_MAX = 64 * 1024;
/** batas jumlah peringatan yang disimpan */
export const WARNINGS_MAX = 200;

/** tambahkan `chunk` ke `buf`, buang bagian awal bila melebihi `max` karakter */
export function appendTail(buf: string, chunk: string, max = SERIAL_BUFFER_MAX): string {
  const next = buf + chunk;
  if (next.length <= max) return next;
  // potong di awal baris berikutnya agar keluaran tidak terpotong di tengah baris
  const cut = next.length - max;
  const nl = next.indexOf('\n', cut);
  return nl >= 0 && nl - cut < 256 ? next.slice(nl + 1) : next.slice(cut);
}

/** tambahkan item ke daftar berbatas (membuang yang paling lama) */
export function pushCapped<T>(list: T[], item: T, max = WARNINGS_MAX): void {
  list.push(item);
  if (list.length > max) list.splice(0, list.length - max);
}
