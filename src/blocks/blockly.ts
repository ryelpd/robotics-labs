// Satu-satunya pintu masuk ke pustaka Google Blockly (Apache-2.0).
// Modul ini (dan semua yang mengimpornya) hanya dimuat lewat import() dinamis supaya bundel utama tetap kecil.
import * as BlocklyNs from 'blockly/core';
import 'blockly/blocks';
import * as EnNs from 'blockly/msg/en';
import * as IdNs from 'blockly/msg/id';

// Di Node (uji headless) blockly/core adalah modul CommonJS: isinya ada di `default`.
// (kunci dinamis supaya bundler browser tidak memperingatkan ekspor default yang memang tidak ada)
const cjs = <T,>(ns: T): T => (ns as any)[DEFAULT_KEY] ?? ns;
const DEFAULT_KEY = ['de', 'fault'].join('');
export const Blockly: typeof BlocklyNs = cjs(BlocklyNs);
const EN_MSG: Record<string, string> = cjs(EnNs as any);
const ID_MSG: Record<string, string> = cjs(IdNs as any);

let localized = false;
/** bahasa Indonesia untuk menu & blok bawaan, dengan istilah yang lebih ramah anak */
export function localize() {
  if (localized) return;
  localized = true;
  // bahasa Inggris dulu sebagai cadangan untuk pesan yang belum diterjemahkan (mis. label aksesibilitas baru)
  Blockly.setLocale(EN_MSG as any);
  Blockly.setLocale(ID_MSG as any);
  Object.assign(Blockly.Msg, {
    VARIABLES_SET: 'atur %1 menjadi %2',
    VARIABLES_DEFAULT_NAME: 'nilai',
    MATH_CHANGE_TITLE: 'tambah %1 sebesar %2',
    NEW_VARIABLE: 'Buat variabel…',
    NEW_VARIABLE_TITLE: 'Nama variabel baru:',
    RENAME_VARIABLE: 'Ganti nama variabel…',
    RENAME_VARIABLE_TITLE: "Ganti nama semua variabel '%1' menjadi:",
    DELETE_VARIABLE: "Hapus variabel '%1'",
    CONTROLS_WHILEUNTIL_OPERATOR_WHILE: 'ulangi selama',
    CONTROLS_WHILEUNTIL_OPERATOR_UNTIL: 'ulangi sampai',
    CONTROLS_FOR_TITLE: 'hitung %1 dari %2 sampai %3 langkah %4',
    CONTROLS_FLOW_STATEMENTS_OPERATOR_BREAK: 'berhenti mengulang',
    CONTROLS_FLOW_STATEMENTS_OPERATOR_CONTINUE: 'lompat ke putaran berikutnya',
    MATH_CONSTRAIN_TITLE: 'batasi %1 antara %2 dan %3',
    MATH_RANDOM_INT_TITLE: 'acak dari %1 sampai %2',
    MATH_MODULO_TITLE: 'sisa bagi %1 ÷ %2',
    PROCEDURES_DEFNORETURN_TITLE: 'fungsi',
    PROCEDURES_DEFNORETURN_PROCEDURE: 'lakukan',
    PROCEDURES_BEFORE_PARAMS: 'dengan:',
    PROCEDURES_CALL_BEFORE_PARAMS: 'dengan:',
    PROCEDURES_DEFNORETURN_TOOLTIP: 'Buat fungsi: sekumpulan blok yang bisa dipanggil berulang kali.',
    TEXT_JOIN_TITLE_CREATEWITH: 'gabungkan',
    LOGIC_BOOLEAN_TRUE: 'benar',
    LOGIC_BOOLEAN_FALSE: 'salah',
    DELETE_BLOCK: 'Hapus blok',
    DELETE_X_BLOCKS: 'Hapus %1 blok',
    DELETE_ALL_BLOCKS: 'Hapus semua (%1) blok?',
    CLEAN_UP: 'Rapikan blok',
    DUPLICATE_BLOCK: 'Gandakan',
  });
}
