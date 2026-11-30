// Sanitasi halaman HTML yang "disajikan" sketsa ESP32 sebelum ditampilkan di ponsel virtual.
// Pendekatan: tokenisasi lalu BANGUN ULANG keluaran hanya dari tag & atribut yang diizinkan.
// Apa pun yang tidak dikenali menjadi teks ter-escape, sehingga tidak ada markup asing yang lolos.
// Tanpa DOM: bisa dipakai di browser maupun di test Node.

const ALLOWED = new Set([
  'div', 'span', 'p', 'a', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'b', 'strong', 'i', 'em', 'u', 's', 'small',
  'sub', 'sup', 'br', 'hr', 'ul', 'ol', 'li', 'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td', 'caption',
  'pre', 'code', 'blockquote', 'section', 'header', 'footer', 'main', 'nav', 'article', 'aside', 'figure',
  'figcaption', 'img', 'button', 'form', 'input', 'label', 'select', 'option', 'textarea', 'fieldset', 'legend',
  'progress', 'meter', 'center', 'font', 'style',
]);
/** dibuang bersama seluruh isinya */
const DROP_WITH_CONTENT = new Set(['script', 'noscript', 'template', 'iframe', 'object', 'embed', 'svg', 'math', 'frameset', 'title', 'head']);
/** wadah dokumen: tag dibuang, isinya dipertahankan */
const UNWRAP = new Set(['html', 'body']);
const VOID = new Set(['br', 'hr', 'img', 'input', 'meta', 'link', 'base', 'col', 'wbr', 'source', 'area']);
const RAW_TEXT = new Set(['script', 'style', 'textarea', 'title', 'noscript', 'template', 'iframe', 'xmp']);

const ATTRS = new Set([
  'class', 'id', 'style', 'title', 'name', 'value', 'type', 'min', 'max', 'step', 'checked', 'selected', 'disabled',
  'placeholder', 'method', 'action', 'for', 'colspan', 'rowspan', 'width', 'height', 'align', 'href', 'src', 'alt',
  'rows', 'cols', 'readonly', 'maxlength', 'size', 'color', 'low', 'high', 'optimum', 'border', 'cellpadding',
  'cellspacing', 'valign', 'bgcolor', 'multiple', 'required', 'label',
]);
const INPUT_TYPES = new Set(['text', 'number', 'range', 'checkbox', 'radio', 'submit', 'hidden', 'password', 'color', 'date', 'time', 'button', 'reset', 'email', 'tel', 'search']);

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', deg: '°', copy: '©' };

function decode(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === '#') {
      const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : '';
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

const escText = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escAttr = (s: string) => escText(s).replace(/"/g, '&quot;');

/** CSS aman: tanpa url(), expression(), @import, javascript:, behavior, dan tanpa '<' */
export function sanitizeCss(css: string): string {
  return css
    .replace(/<\/?/g, '')
    .replace(/@import[^;]*;?/gi, '')
    .replace(/url\s*\([^)]*\)?/gi, 'none')
    .replace(/expression\s*\(/gi, '(')
    .replace(/javascript\s*:/gi, '')
    .replace(/(-moz-binding|behavior)\s*:[^;]*;?/gi, '');
}

/** tautan & action form: hanya alamat di papan sendiri ("/…", "?…", "#…") */
function localUrl(v: string): string | null {
  const s = v.trim();
  if (s.startsWith('//')) return null;
  if (s === '' || s[0] === '/' || s[0] === '?' || s[0] === '#') return s || '/';
  // http://<ip papan>/path → /path (sketsa sering menulis alamat lengkap ESP32)
  const m = /^https?:\/\/(\d{1,3}(?:\.\d{1,3}){3})(:\d+)?(\/[^\s]*)?$/i.exec(s);
  if (m) return m[3] || '/';
  return null;
}

function cleanAttrs(tag: string, attrs: [string, string | null][]): string {
  let out = '';
  for (const [rawName, rawVal] of attrs) {
    const name = rawName.toLowerCase();
    if (!ATTRS.has(name)) continue;
    let val = rawVal === null ? '' : decode(rawVal);
    if (name === 'href' || name === 'action') {
      const u = localUrl(val);
      if (u === null) continue;
      val = u;
    } else if (name === 'src') {
      // hanya gambar tertanam (tanpa permintaan ke internet); SVG dikecualikan
      if (tag !== 'img' || !/^data:image\/(png|jpeg|jpg|gif|webp);base64,[a-z0-9+/=\s]+$/i.test(val)) continue;
    } else if (name === 'style') {
      val = sanitizeCss(val);
    } else if (name === 'type' && tag === 'input' && !INPUT_TYPES.has(val.toLowerCase())) {
      continue;
    } else if (name === 'method') {
      val = /^post$/i.test(val) ? 'post' : 'get';
    }
    out += rawVal === null && name !== 'value' ? ` ${name}` : ` ${name}="${escAttr(val)}"`;
  }
  return out;
}

export function sanitizeHtml(html: string, maxLen = 64 * 1024): string {
  const src = html.slice(0, maxLen);
  let out = '';
  let i = 0;
  const n = src.length;
  /** kedalaman tag yang dibuang beserta isinya */
  const lower = src.toLowerCase();

  while (i < n) {
    const lt = src.indexOf('<', i);
    if (lt < 0) {
      out += escText(decode(src.slice(i)));
      break;
    }
    if (lt > i) out += escText(decode(src.slice(i, lt)));
    i = lt;
    // komentar
    if (src.startsWith('<!--', i)) {
      const end = src.indexOf('-->', i + 4);
      i = end < 0 ? n : end + 3;
      continue;
    }
    // doctype / instruksi pemrosesan
    if (src[i + 1] === '!' || src[i + 1] === '?') {
      const end = src.indexOf('>', i);
      i = end < 0 ? n : end + 1;
      continue;
    }
    const closing = src[i + 1] === '/';
    const nameStart = i + (closing ? 2 : 1);
    const nm = /^[a-zA-Z][a-zA-Z0-9-]*/.exec(src.slice(nameStart, nameStart + 32));
    if (!nm) {
      // '<' biasa di dalam teks
      out += '&lt;';
      i++;
      continue;
    }
    const tag = nm[0].toLowerCase();
    let j = nameStart + nm[0].length;
    // atribut
    const attrs: [string, string | null][] = [];
    while (j < n) {
      while (j < n && /\s/.test(src[j])) j++;
      if (j >= n) break;
      if (src[j] === '>') { j++; break; }
      if (src[j] === '/' && src[j + 1] === '>') { j += 2; break; }
      if (src[j] === '/') { j++; continue; }
      const an = /^[^\s/>=]+/.exec(src.slice(j, j + 64));
      if (!an) { j++; continue; }
      j += an[0].length;
      while (j < n && /\s/.test(src[j])) j++;
      let val: string | null = null;
      if (src[j] === '=') {
        j++;
        while (j < n && /\s/.test(src[j])) j++;
        const q = src[j];
        if (q === '"' || q === "'") {
          const end = src.indexOf(q, j + 1);
          val = src.slice(j + 1, end < 0 ? n : end);
          j = end < 0 ? n : end + 1;
        } else {
          const uv = /^[^\s>]+/.exec(src.slice(j, j + 2048));
          val = uv ? uv[0] : '';
          j += val.length;
        }
      }
      attrs.push([an[0], val]);
    }
    i = j;

    if (closing) {
      if (ALLOWED.has(tag) && !VOID.has(tag)) out += `</${tag}>`;
      continue;
    }
    // elemen teks mentah: isinya diambil sampai tag penutupnya
    if (RAW_TEXT.has(tag)) {
      const endIdx = lower.indexOf(`</${tag}`, i);
      const inner = src.slice(i, endIdx < 0 ? n : endIdx);
      const close = endIdx < 0 ? n : lower.indexOf('>', endIdx);
      i = close < 0 ? n : close + 1;
      if (tag === 'style') out += `<style>${sanitizeCss(inner)}</style>`;
      else if (tag === 'textarea') out += `<textarea${cleanAttrs(tag, attrs)}>${escText(decode(inner))}</textarea>`;
      continue;
    }
    if (DROP_WITH_CONTENT.has(tag)) {
      const endIdx = lower.indexOf(`</${tag}`, i);
      if (endIdx >= 0) {
        const close = lower.indexOf('>', endIdx);
        i = close < 0 ? n : close + 1;
      }
      continue;
    }
    if (UNWRAP.has(tag) || !ALLOWED.has(tag)) continue;
    out += `<${tag}${cleanAttrs(tag, attrs)}>`;
  }
  return out;
}
