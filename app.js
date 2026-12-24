/* قارئي — قارئ PDF عربي بالصوت. كله على جهاز المستخدم. */
'use strict';

const BUILD = '2026-12-24';
const LS_SETTINGS = 'qaree.settings.v1';
const LS_POS = 'qaree.pos.';
const LS_BOOK = 'qaree.lastbook.v1';

const $ = (id) => document.getElementById(id);
const SVG_PLAY = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 4.8v14.4L20 12z"/></svg>';
const SVG_PAUSE = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M7 4.8h3.6v14.4H7zM13.4 4.8H17v14.4h-3.6z"/></svg>';
const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

/* ---------- إعدادات ---------- */
const defaultSettings = {
  mode: 'device',        // device | gemini
  voiceURI: '',
  deviceLang: '',
  deviceRate: 1,
  geminiRate: 1,
  geminiVoice: 'Fola',
  ttsModel: 'gemini-2.5-flash-preview-tts',
  verifyModel: 'gemini-2.5-flash',
  verify: true,
  apiKey: '',
  ocrFix: false,
  ocrQuality: 'best'
};
let settings = Object.assign({}, defaultSettings, readJSON(LS_SETTINGS, {}));
function readJSON(key, fallback) {
  try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; }
  catch (e) { return fallback; }
}
function saveSettings() {
  try { localStorage.setItem(LS_SETTINGS, JSON.stringify(settings)); } catch (e) {}
}
function toast(msg, ms) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.add('on');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.remove('on'), ms || 2600);
}

/* ---------- الأرقام العربية ---------- */
const AR_DIGITS = ['٠','١','٢','٣','٤','٥','٦','٧','٨','٩'];
const toArabicDigits = (s) => String(s).replace(/[0-9]/g, (d) => AR_DIGITS[+d]);
const toWesternDigits = (s) => String(s)
  .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
  .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));

const ORD_1_10 = ['الأول','الثاني','الثالث','الرابع','الخامس','السادس','السابع','الثامن','التاسع','العاشر'];
const ORD_11_19 = ['الحادي عشر','الثاني عشر','الثالث عشر','الرابع عشر','الخامس عشر','السادس عشر','السابع عشر','الثامن عشر','التاسع عشر'];
const TENS = ['العشرون','الثلاثون','الأربعون','الخمسون','الستون','السبعون','الثمانون','التسعون'];
function arabicOrdinal(n) {
  n = parseInt(n, 10);
  if (!n || n < 1) return '';
  if (n <= 10) return ORD_1_10[n - 1];
  if (n < 20) return ORD_11_19[n - 11];
  if (n < 100) {
    const t = Math.floor(n / 10), u = n % 10;
    return (u ? ORD_1_10[u - 1] + ' و' : '') + TENS[t - 2];
  }
  if (n === 100) return 'المئة';
  return 'رقم ' + n;
}

/* ---------- تطبيع النص قبل الصوت ---------- */
const DIACRITICS = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u08D3-\u08FF\uFE70-\uFE7F]/g;

function cleanUnicode(s) {
  let t = String(s);
  t = t.replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, ''); // محارف اتجاه/عرض صفرية
  t = t.normalize('NFKC');           // يحوّل الحروف العربية التقديمية لأصلها
  t = t.replace(/\u0640/g, '');      // تطويل
  t = t.replace(/[\u061C\u00AD]/g, '');
  return t;
}

/* تحويل «س1» / «س-» / «ج» إلى كلمات مفهومة للصوت */
function expandQAPatterns(s) {
  let t = s;

  // س1 ، س ٢ ، س(3) ، سؤال 4
  t = t.replace(/(?:^|(?<=[\s\.\:\-،؛\(\[]))(س|سؤال)\s*[\(\[]?\s*([0-9]{1,3})\s*[\)\]]?\s*(?=[\.\:\-–—،]|$|\s)/g,
    (m, w, num) => (w === 'س' ? 'السؤال ' : 'السؤال ') + arabicOrdinal(num));

  // س- أو س. أو س: بدون رقم
  t = t.replace(/(?:^|(?<=[\s\.\:،؛\(\[]))س\s*[\.\-–—:]\s*/g, 'السؤال: ');

  // ج- / ج. / ج: / جواب 3
  t = t.replace(/(?:^|(?<=[\s\.\:،؛\(\[]))(ج|جواب)\s*[\(\[]?\s*([0-9]{1,3})\s*[\)\]]?\s*(?=[\.\:\-–—،]|$|\s)/g,
    () => 'الجواب ');
  t = t.replace(/(?:^|(?<=[\s\.\:،؛\(\[]))ج\s*[\.\-–—:]\s*/g, 'الجواب: ');

  // ص1 / صفحة 5
  t = t.replace(/(?:^|(?<=[\s\.\:،؛\(\[]))(ص|صفحة)\s*([0-9]{1,4})/g, (m, w, n) => 'صفحة ' + n);

  // أرقام عربية غربية -> كلمات للأعداد الصغيرة الملتصقة بالنص
  t = t.replace(/(^|\s)([0-9]{1,2})(?=\s|$)/g, (m, sp, n) => sp + n);

  return t;
}

/* تنظيف الرموز اللي بتتقرا غلط أو بتزعّج الصوت */
function stripNoise(s) {
  let t = s;
  t = t.replace(/ﷺ/g, 'صلى الله عليه وسلم');
  t = t.replace(/\(﷽\)/g, '');
  t = t.replace(/[\u06DD\u06DE\u06E9]/g, '');
  t = t.replace(/[«»“”„‟]/g, '"');
  t = t.replace(/[‐-‒–—―]/g, ' - ');
  t = t.replace(/\.{2,}/g, '.');
  t = t.replace(/\*{1,}/g, ' ');
  t = t.replace(/_{2,}/g, ' ');
  t = t.replace(/[|¦]/g, ' ');
  t = t.replace(/[\[\]{}<>]/g, ' ');
  t = t.replace(/[\\\/]/g, ' ');
  t = t.replace(/[^\S\n]+/g, ' ');
  t = t.replace(/\s+([،؛:.!?])/g, '$1');
  t = t.replace(/([،؛:])\1+/g, '$1');
  t = t.replace(/[ \t]+\n/g, '\n');
  return t.trim();
}

/* يحذف أسطر الأرقام/الترقيم اللي مش جمل */
function dropNonProseLines(text) {
  return text.split('\n').filter((line) => {
    const t = line.trim();
    if (!t) return false;
    const letters = (t.match(/[\u0621-\u064A]/g) || []).length;
    if (letters < 3 && t.length < 25) return false;      // رقم صفحة أو رمز
    return true;
  }).join('\n');
}

/* إصلاحات لأخطاء استخراج شائعة في ملفات PDF العربية */
function repairArtifacts(s) {
  return s
    .replace(/ملسو هيلع هللا ىلص/g, 'صلى الله عليه وسلم')
    .replace(/اهلل/g, 'الله')
    .replace(/هلل/g, 'لله')
    .replace(/اال/g, 'الا')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, ' ');
}

function normalizeForSpeech(raw) {
  let t = cleanUnicode(raw);
  t = repairArtifacts(t);
  t = t.replace(DIACRITICS, '');   // التشكيل المكسور من الاستخراج بيلخبط الصوت
  t = stripNoise(t);
  t = expandQAPatterns(t);
  t = dropNonProseLines(t);
  t = t.replace(/[^\S\n]+/g, ' ').replace(/\n{2,}/g, '\n').trim();
  return t;
}

/* ---------- استخراج النص من PDF ---------- */
const ARABIC_RANGE = '\\u0600-\\u06FF\\u0750-\\u077F\\uFB50-\\uFDFF\\uFE70-\\uFEFF';
const ARABIC_RE = new RegExp('[' + ARABIC_RANGE + ']', 'g');
const isArabicRatio = (s) => {
  const letters = s.replace(/[^\u0600-\u06FFA-Za-z]/g, '');
  if (!letters.length) return 0;
  return (s.match(ARABIC_RE) || []).length / letters.length;
};

/* يجمع عناصر الصفحة في سطور مرتبة، ويصلّح اتجاه السطر العربي */
const reverseStr = (s) => Array.from(s).reverse().join('');

function buildRows(items) {
  const rows = [];
  for (const it of items) {
    if (!it || typeof it.str !== 'string' || it.str === '') continue;
    const tr = it.transform || [1, 0, 0, 1, 0, 0];
    const x = tr[4], y = tr[5];
    const h = Math.abs(tr[3]) || it.height || 10;
    let row = rows.find((r) => Math.abs(r.y - y) <= Math.max(2, h * 0.45));
    if (!row) { row = { y, h, items: [] }; rows.push(row); }
    row.items.push({ x, str: it.str, w: it.width || 0, h });
    if (h > row.h) row.h = h;
  }
  rows.sort((a, b) => b.y - a.y);
  return rows;
}

/* هل الملف بيرتّب الحروف بصريًا (من الشمال لليمين) بدل الترتيب المنطقي؟ */
function detectVisualOrder(rows) {
  let inc = 0, dec = 0;
  for (const row of rows) {
    const arabic = isArabicRatio(row.items.map((i) => i.str).join('')) >= 0.5;
    if (!arabic) continue;
    const its = row.items.filter((i) => i.str.trim());
    for (let i = 1; i < its.length; i++) {
      const d = its[i].x - its[i - 1].x;
      if (d > 0.5) inc++; else if (d < -0.5) dec++;
    }
  }
  return inc > dec * 1.2;
}

/* بعض الحروف المركّبة (لا، ﷺ، الله) بتطلع بترتيب معكوس جوه العنصر نفسه */
function fixGlyphCluster(str, w, h) {
  if (str === 'ملسو هيلع هللا ىلص') return 'صلى الله عليه وسلم';
  if (str === 'اهلل') return 'الله';
  if (str === 'هللا') return 'الله';
  if (str === 'ال' && w > 0 && w < h * 1.15) return 'لا';
  return str;
}

function linesFromItems(items) {
  const rows = buildRows(items);
  const visual = detectVisualOrder(rows);
  const lines = [];
  for (const row of rows) {
    const joined = row.items.map((i) => i.str).join('');
    if (!joined.trim()) continue;
    const rtl = isArabicRatio(joined) >= 0.5;
    let its = row.items.slice();
    if (rtl) its.sort((a, b) => b.x - a.x);
    else its.sort((a, b) => a.x - b.x);
    if (visual) its = its.map((it) => ({ x: it.x, w: it.w, h: it.h, str: fixGlyphCluster(it.str, it.w, row.h) }));

    const hasSpaceItems = its.some((it) => /^\s+$/.test(it.str));
    let text = '';
    let prev = null;
    for (const it of its) {
      if (!prev) { text = it.str; prev = it; continue; }
      const gap = rtl ? (prev.x - (it.x + it.w)) : (it.x - (prev.x + prev.w));
      const prevEndsSpace = /\s$/.test(text);
      const curStartsSpace = /^\s/.test(it.str);
      let sep = '';
      if (!prevEndsSpace && !curStartsSpace) {
        if (hasSpaceItems) sep = '';
        else sep = gap > Math.max(1.2, row.h * 0.18) ? ' ' : '';
      }
      text += sep + it.str;
      prev = it;
    }
    text = text.replace(/[\u200B-\u200F\u202A-\u202E]/g, '').replace(/[ \t]{2,}/g, ' ').trim();
    if (text) lines.push({ text, y: row.y, h: row.h, rtl });
  }
  return lines;
}

/* يجمع السطور في فقرات: قطع عند الفراغ الرأسي الكبير أو نهاية فكرة */
function paragraphsFromPages(pagesLines) {
  const allLines = [];
  pagesLines.forEach((lines, pi) => {
    const heights = lines.map((l) => l.h).sort((a, b) => a - b);
    const medH = heights.length ? heights[Math.floor(heights.length / 2)] : 12;
    lines.forEach((l, i) => {
      const prev = lines[i - 1];
      const gap = prev ? (prev.y - l.y) : 0;
      const newPara = i === 0 || (prev && gap > medH * 1.75);
      allLines.push({ text: l.text, newPara: !!newPara, page: pi + 1, h: l.h, rtl: l.rtl });
    });
  });

  // شيل الهيدر/الفوتر المتكرر: نفس السطر في أول/آخر 3 سطور من صفحات كتير
  const counts = new Map();
  allLines.forEach((l) => {
    const key = l.text.replace(/\s+/g, ' ').trim();
    if (key.length > 60) return;
    counts.set(key, (counts.get(key) || 0) + 1);
  });
  const pageCount = pagesLines.length;
  const repeated = new Set();
  counts.forEach((c, k) => { if (pageCount >= 4 && c >= Math.max(4, pageCount * 0.4)) repeated.add(k); });

  const paragraphs = [];
  let cur = '';
  const flush = () => {
    const t = cur.trim();
    if (t) paragraphs.push(t);
    cur = '';
  };
  for (const l of allLines) {
    const key = l.text.replace(/\s+/g, ' ').trim();
    if (repeated.has(key)) continue;
    if (l.newPara) flush();
    cur += (cur ? ' ' : '') + l.text;
    // نقفل الفقرة لو طويلة أو خلصت بعلامة وقف والسطر قصير
    if (/[.!؟?…]$/.test(l.text) && l.text.length < 45 && cur.length > 60) flush();
    if (cur.length > 900) flush();
  }
  flush();

  // دمج القطع الصغيرة جدًا مع اللي بعدها
  const merged = [];
  for (const p of paragraphs) {
    if (merged.length && (p.length < 45 || /^[\.\-–—،]/.test(p))) {
      merged[merged.length - 1] += ' ' + p;
    } else merged.push(p);
  }
  return merged.filter((p) => {
    const letters = (p.match(/[\p{L}]/gu) || []).length;
    const arabic = (p.match(ARABIC_LETTER) || []).length;
    return arabic >= 2 && letters > 0 && arabic / letters >= 0.5;
  });
}

/* تقسيم الفقرة لمقاطع صوتية */
function splitForSpeech(paragraph, maxLen) {
  maxLen = maxLen || 420;
  const text = paragraph.replace(/\s+/g, ' ').trim();
  if (text.length <= maxLen) return [text];
  const parts = [];
  let rest = text;
  while (rest.length > maxLen) {
    const window = rest.slice(0, maxLen + 60);
    let cut = -1;
    const re = /[.!؟?…؛:]\s|[،]\s/g;
    let m;
    while ((m = re.exec(window)) !== null) {
      if (m.index <= maxLen) cut = m.index + 1;
      if (m.index > maxLen) break;
    }
    if (cut < maxLen * 0.4) cut = window.lastIndexOf(' ', maxLen);
    if (cut <= 0) cut = maxLen;
    parts.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) parts.push(rest);
  return parts.filter(Boolean);
}

const ARABIC_LETTER = new RegExp('[' + ARABIC_RANGE + ']', 'g');
function pageQuality(lines) {
  const text = lines.map((l) => l.text).join(' ');
  const letters = (text.match(/[\p{L}]/gu) || []).length;
  const arabic = (text.match(ARABIC_LETTER) || []).length;
  return { letters: letters, arabic: arabic, ratio: letters ? arabic / letters : 0 };
}

async function extractPdf(file, onProgress) {
  const buf = await file.arrayBuffer();
  const task = pdfjsLib.getDocument({ data: buf, isEvalSupported: false });
  const pdf = await task.promise;
  const pagesLines = [];
  let emptyPages = 0, garbagePages = 0, usablePages = 0;
  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const tc = await page.getTextContent();
    const lines = linesFromItems(tc.items);
    const q = pageQuality(lines);
    if (q.letters < 15) { emptyPages++; pagesLines.push([]); }
    else if (q.ratio < 0.55) { garbagePages++; pagesLines.push([]); }
    else { usablePages++; pagesLines.push(lines); }
    if (onProgress) onProgress(p, pdf.numPages);
    page.cleanup();
  }
  const paragraphs = paragraphsFromPages(pagesLines);
  const segments = [];
  paragraphs.forEach((p, pi) => {
    splitForSpeech(p).forEach((raw) => {
      const spoken = normalizeForSpeech(raw);
      if (!spoken) return;
      segments.push({ text: spoken, raw: raw, para: pi });
    });
  });
  const pageTexts = pagesLines.map((lines) => lines.map((l) => l.text).join('\n'));
  return { pages: pdf.numPages, pagesLines, pageTexts, paragraphs, segments, emptyPages, garbagePages, usablePages, doc: pdf };
}

/* ---------- مخزن آخر كتاب ---------- */
function bookKeyOf(name, size) {
  return 'b:' + name + ':' + size;
}
function saveLastBook(data) {
  try { localStorage.setItem(LS_BOOK, JSON.stringify(data)); } catch (e) {}
}
function loadLastBook() { return readJSON(LS_BOOK, null); }

/* ---------- تخزين الكتب على الجهاز (IndexedDB) ---------- */
function idbOpen() {
  return new Promise((res, rej) => {
    const r = indexedDB.open('qaree', 1);
    r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains('books')) r.result.createObjectStore('books'); };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function idbSet(k, v) {
  const db = await idbOpen();
  return new Promise((res, rej) => {
    const tx = db.transaction('books', 'readwrite');
    tx.objectStore('books').put(v, k);
    tx.oncomplete = () => res(true);
    tx.onerror = () => rej(tx.error);
  });
}
async function idbGet(k) {
  const db = await idbOpen();
  return new Promise((res, rej) => {
    const tx = db.transaction('books', 'readonly');
    const q = tx.objectStore('books').get(k);
    q.onsuccess = () => res(q.result || null);
    q.onerror = () => rej(q.error);
  });
}

/* ---------- حالة التطبيق ---------- */
let book = null;            // {name,size,pages,emptyPages,segments:[{text,raw,para}],key}
let index = 0;              // المقطع الحالي
let playing = false;
let audioCache = new Map(); // رقم المقطع -> {url, pcm:Uint8Array, rate, flagged, sim}
const audioEl = new Audio();
audioEl.preload = 'auto';

/* ---------- الأصوات ---------- */
let voices = [];
function refreshVoices() {
  voices = (window.speechSynthesis ? speechSynthesis.getVoices() : []) || [];
  const arabic = voices.filter((v) => /^ar/i.test(v.lang));
  const list = arabic.length ? arabic : voices;
  const sel = $('voiceSelect');
  sel.innerHTML = '';
  const auto = el('option', null, 'تلقائي — أفضل صوت عربي متاح');
  auto.value = '';
  sel.appendChild(auto);
  if (!list.length) {
    const o = el('option', null, 'قايمة الأصوات فاضية — التطبيق بيجرّب ينطق لوحده');
    o.value = '';
    o.disabled = true;
    sel.appendChild(o);
    sel.value = '';
    return;
  }
  list.forEach((v) => {
    const o = el('option', null, (v.name || v.lang) + ' — ' + v.lang);
    o.value = v.voiceURI || v.name;
    sel.appendChild(o);
  });
  const saved = settings.voiceURI || '';
  const found = list.find((v) => (v.voiceURI || v.name) === saved);
  sel.value = found ? saved : '';
  if (!found) { settings.voiceURI = ''; saveSettings(); }
}
function pickVoice() {
  if (!voices.length) refreshVoices();
  if (settings.voiceURI) {
    const chosen = voices.find((v) => (v.voiceURI || v.name) === settings.voiceURI);
    if (chosen) return chosen;
  }
  const ar = voices.filter((v) => /^ar/i.test(v.lang));
  const pref = settings.deviceLang ? ar.find((v) => v.lang === settings.deviceLang) : null;
  return pref || ar[0] || null;
}
function pickVoiceForLang(lang) {
  const ar = (voices || []).filter((v) => /^ar/i.test(v.lang));
  if (!ar.length) return null;
  return ar.find((v) => v.lang === lang) || ar.find((v) => v.lang.slice(0, 2) === lang.slice(0, 2)) || ar[0];
}

/* ---------- تشخيص الصوت ---------- */
let lastSpeechError = '';
let workingLang = '';
const TTS_INTENT = 'intent:#Intent;action=com.android.settings.TTS_SETTINGS;end';

function arabicVoices() { return (voices || []).filter((v) => /^ar/i.test(v.lang || '')); }
function voiceState() {
  return {
    total: (voices || []).length,
    arabic: arabicVoices().length,
    names: arabicVoices().map((v) => (v.name || '') + ' (' + v.lang + ')').slice(0, 4),
    speaking: !!(window.speechSynthesis && speechSynthesis.speaking),
    supported: 'speechSynthesis' in window,
    error: lastSpeechError
  };
}

/* نطق تجريبي حقيقي: منعتمدش على قايمة الأصوات، بنسمع المحرك بينطق ولا لأ */
const PROBE_LANGS = ['ar-EG', 'ar', 'ar-SA'];
let probeAttempted = false;
let probeLog = [];

function speakOnce(text, lang, timeoutMs) {
  return new Promise((resolve) => {
    if (!('speechSynthesis' in window)) { resolve({ ok: false, error: 'unsupported' }); return; }
    let done = false, startedAt = 0;
    const finish = (r) => { if (!done) { done = true; resolve(r); } };
    let u;
    try { u = new SpeechSynthesisUtterance(text); } catch (e) { finish({ ok: false, error: 'no-utterance' }); return; }
    try { u.lang = lang; } catch (e) {}
    const v = pickVoiceForLang(lang);
    if (v) { try { u.voice = v; } catch (e) {} }
    u.onstart = () => { startedAt = Date.now(); };
    u.onend = () => {
      const dur = startedAt ? Date.now() - startedAt : 0;
      if (text.length > 15 && dur && dur < 250) finish({ ok: false, error: 'too-fast' });
      else finish({ ok: true, ended: true });
    };
    u.onerror = (e) => finish({ ok: false, error: (e && e.error) || 'error' });
    const timer = setTimeout(() => {
      if (!startedAt) finish({ ok: false, error: 'timeout' });
    }, timeoutMs || 2500);
    setTimeout(() => {
      try { speechSynthesis.speak(u); } catch (e) { clearTimeout(timer); finish({ ok: false, error: 'throw:' + e.message }); }
    }, 60);
    setTimeout(() => clearTimeout(timer), (timeoutMs || 2500) + 500);
  });
}

async function probeArabicVoice(verbose) {
  const results = [];
  probeLog = [];
  for (const lang of PROBE_LANGS) {
    try { speechSynthesis.cancel(); } catch (e) {}
    await new Promise((r) => setTimeout(r, 140));
    if (verbose) setDiag('بجرّب ' + lang + '…');
    const r = await speakOnce('اختبار الصوت العربي: واحد، اتنين، تلاتة.', lang, 2500);
    results.push({ lang: lang, ok: r.ok, error: r.error || '' });
    probeLog.push(lang + ': ' + (r.ok ? 'شغال' : 'فشل (' + (r.error || '') + ')'));
    if (verbose) setDiag(probeLog.join(' · '));
    if (r.ok) {
      workingLang = lang;
      settings.deviceLang = lang;
      saveSettings();
      lastSpeechError = '';
      hideVoiceBanner();
      return { ok: true, lang: lang, results: results };
    }
    lastSpeechError = r.error || '';
  }
  return { ok: false, results: results };
}

function setDiag(t) { const n = $('diagResult'); if (n) n.textContent = t; }

function bannerHtml(kind) {
  const st = voiceState();
  if (kind === 'soft') {
    return '<b>محتاج نتأكد إن الموبايل بينطق عربي</b><br>' +
      'قايمة الأصوات في المتصفح مش بتبيّن صوت عربي، لكن ده مش دليل إن الجهاز مش بينطق. دوس «جرّب صوت تجريبي» وهنحاول فعليًا بـ3 لغات — لو سمعت الكلام يبقى الصوت شغال والتطبيق هيكمّل عادي.' +
      '<div class="row" style="margin-top:10px">' +
      '<button class="btn small" id="btnBannerTest">جرّب صوت تجريبي</button>' +
      '<a class="btn small ghost" href="' + TTS_INTENT + '">افتح إعدادات الصوت</a>' +
      '</div>';
  }
  if (kind === 'noarabic') {
    return '<b>مفيش صوت عربي متسطّب على الموبايل</b><br>' +
      'المتصفح بيسلّم الكلام لمحرك تحويل النص لكلام بتاع أندرويد، وموبايلك مش لاقي فيه صوت عربي — عشان كده مش بيطلع صوت.<br><br>' +
      '<b>الحل (مرة واحدة):</b><br>' +
      '١. نزّل تطبيق «Speech Services by Google» من Play Store لو مش متسطّب.<br>' +
      '٢. الإعدادات ← إدارة عامة ← اللغة والإدخال ← خرج الكلام (Text-to-speech) ← اختار Google ← نزّل اللغة العربية.<br><br>' +
      'أو استخدم <b>Gemini</b> — بيشتغل من غير أي تسطيب.' +
      '<div class="row" style="margin-top:10px">' +
      '<button class="btn small" id="btnBannerGemini">استخدم Gemini</button>' +
      '<button class="btn small ghost" id="btnBannerTest">جرّب صوت تجريبي</button>' +
      '<a class="btn small ghost" href="' + TTS_INTENT + '">افتح إعدادات الصوت</a>' +
      '</div>' +
      '<div class="hint" style="margin-top:8px">أصوات الجهاز: ' + toArabicDigits(st.total) + ' · عربي: ' + toArabicDigits(st.arabic) + '</div>';
  }
  if (kind === 'error') {
    return '<b>الصوت مش بيشتغل</b><br>' + (st.error ? 'رسالة الخطأ من المتصفح: <code>' + st.error + '</code><br>' : '') +
      'جرّب «صوت تجريبي»؛ لو مفيش صوت خالص يبقى محتاج صوت عربي على الموبايل أو استخدم Gemini.' +
      '<div class="row" style="margin-top:10px">' +
      '<button class="btn small" id="btnBannerGemini">استخدم Gemini</button>' +
      '<button class="btn small ghost" id="btnBannerTest">جرّب صوت تجريبي</button>' +
      '<a class="btn small ghost" href="' + TTS_INTENT + '">افتح إعدادات الصوت</a>' +
      '</div>';
  }
  return '';
}

function showVoiceBanner(kind) {
  const html = bannerHtml(kind);
  const box = $('voiceBanner');
  const home = $('voiceBannerHome');
  const inner = $('voiceBannerHomeInner');
  [box, home].forEach((n) => { if (n) n.style.display = 'block'; });
  if (box) box.innerHTML = html;
  if (inner) inner.innerHTML = html;
  wireBannerButtons();
}
function hideVoiceBanner() {
  ['voiceBanner', 'voiceBannerHome'].forEach((id) => { const n = $(id); if (n) n.style.display = 'none'; });
}
function wireBannerButtons() {
  document.querySelectorAll('#btnBannerGemini').forEach((b) => {
    b.onclick = () => { setMode('gemini'); openSheet(); toast('اتحول لـGemini — حط مفتاحك من الإعدادات', 4000); };
  });
  document.querySelectorAll('#btnBannerTest').forEach((b) => { b.onclick = () => testDeviceVoice(); });
}

function speechFailed(msg) {
  playing = false;
  updateCurrent();
  if (msg) lastSpeechError = msg;
  showVoiceBanner('error');
  toast(msg || 'الصوت مش بيشتغل', 5000);
}

/* يجرّب صوت الجهاز فعليًا بـ3 لغات ويوري النتيجة على الشاشة */
async function testDeviceVoice() {
  const out = $('diagResult');
  if (!('speechSynthesis' in window)) {
    if (out) out.textContent = 'المتصفح ده مش بيدعم النطق.';
    speechFailed('المتصفح مش بيدعم النطق');
    return;
  }
  if (out) out.textContent = 'بجرّب…';
  const res = await probeArabicVoice(true);
  if (res.ok) {
    if (out) out.textContent = 'الصوت شغال ✓ (' + res.lang + ')';
    toast('الصوت شغال ✓ (' + res.lang + ')', 3000);
    updateDiag();
  } else {
    if (out) out.textContent = 'مفيش صوت: ' + probeLog.join(' · ');
    showVoiceBanner('noarabic');
    toast('مفيش صوت عربي طالع من الجهاز', 5000);
  }
}

/* ---------- عرض المقاطع ---------- */
function renderSegments() {
  const box = $('segments');
  box.innerHTML = '';
  book.segments.forEach((seg, i) => {
    const row = el('div', 'seg');
    row.dataset.i = i;
    row.appendChild(el('span', 'num', 'مقطع ' + toArabicDigits(i + 1)));
    row.appendChild(el('div', 'txt', seg.text));
    const badge = el('div', 'badge', '');
    row.appendChild(badge);
    row.addEventListener('click', () => { playFrom(i); });
    box.appendChild(row);
  });
  updateCurrent();
}
function segNode(i) { return $('segments').querySelector('.seg[data-i="' + i + '"]'); }
function updateCurrent() {
  const nodes = $('segments').querySelectorAll('.seg');
  nodes.forEach((n) => n.classList.remove('current'));
  const cur = segNode(index);
  if (cur) {
    cur.classList.add('current');
    if (playing) cur.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }
  const total = book ? book.segments.length : 0;
  $('nowLabel').textContent = 'مقطع ' + toArabicDigits(index + 1) + ' من ' + toArabicDigits(total);
  $('nowText').textContent = book && book.segments[index] ? book.segments[index].text.slice(0, 90) : '';
  $('playBar').style.width = total ? (((index + (playing ? 0.5 : 0)) / total) * 100) + '%' : '0%';
  $('btnPlay').innerHTML = playing ? SVG_PAUSE : SVG_PLAY;
  $('btnPlay').setAttribute('aria-label', playing ? 'إيقاف مؤقت' : 'تشغيل');
}
function markSegment(i, cls, note) {
  const n = segNode(i);
  if (!n) return;
  n.classList.toggle(cls, !!note);
  const b = n.querySelector('.badge');
  if (b) b.textContent = note || '';
}
function savePosition() {
  if (!book) return;
  try { localStorage.setItem(LS_POS + book.key, String(index)); } catch (e) {}
}
function restorePosition() {
  const v = localStorage.getItem(LS_POS + book.key);
  const n = v ? parseInt(v, 10) : 0;
  index = Number.isFinite(n) && n >= 0 && n < book.segments.length ? n : 0;
}

/* ---------- المشغل: صوت الموبايل ---------- */
let speakPieces = [], speakPos = 0;
function chunkForDevice(text) {
  // كروم بيقطع الكلام الطويل: نقسّمه لمقاطع قصيرة
  const out = [];
  let rest = text.trim();
  while (rest.length > 170) {
    let cut = -1;
    const w = rest.slice(0, 220);
    const re = /[.!؟?…؛،:]\s/g;
    let m;
    while ((m = re.exec(w)) !== null) { if (m.index <= 170) cut = m.index + 1; else break; }
    if (cut < 60) cut = w.lastIndexOf(' ', 170);
    if (cut <= 0) cut = 170;
    out.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) out.push(rest);
  return out;
}
function deviceStart(i) {
  if (!('speechSynthesis' in window)) { speechFailed('جهازك مش بيدعم النطق من المتصفح'); return; }
  try { speechSynthesis.cancel(); } catch (e) {}
  index = i;
  speakPieces = chunkForDevice(book.segments[i].text);
  speakPos = 0;
  playing = true;
  updateCurrent(); savePosition();
  // كروم أندرويد بيسقط أول كلمة لو نطقت فورًا بعد cancel
  setTimeout(() => { if (playing) deviceSpeakNext(); }, 90);
}
function deviceSpeakNext() {
  if (!playing) return;
  if (speakPos >= speakPieces.length) { onSegmentDone(); return; }
  const text = speakPieces[speakPos++];
  const u = new SpeechSynthesisUtterance(text);
  const v = pickVoice();
  const lang = settings.deviceLang || (v && v.lang) || 'ar-EG';
  try { if (v) { u.voice = v; u.lang = v.lang; } else { u.lang = lang; } } catch (e) { u.lang = lang; }
  u.rate = settings.deviceRate;
  let started = false;
  let t0 = 0;
  const watch = setTimeout(async () => {
    if (started || !playing) return;
    if (!probeAttempted) {
      probeAttempted = true;
      setDiag('بجرّب أنطق عربي فعليًا…');
      const pr = await probeArabicVoice(false);
      if (pr.ok && playing) {
        speakPos--;                 // أعد نفس المقطع باللغة اللي نطقت
        deviceSpeakNext();
        return;
      }
    }
    speechFailed('مفيش صوت طالع من الجهاز');
  }, 3000);
  u.onstart = () => {
    started = true; t0 = Date.now(); clearTimeout(watch);
    if (u.lang && u.lang !== settings.deviceLang) { settings.deviceLang = u.lang; saveSettings(); }
    workingLang = u.lang || 'ar-EG';
    lastSpeechError = '';
    hideVoiceBanner();
  };
  u.onend = () => { clearTimeout(watch); if (playing) deviceSpeakNext(); };
  u.onerror = (e) => {
    clearTimeout(watch);
    if (e && (e.error === 'interrupted' || e.error === 'canceled')) return;
    speechFailed('خطأ الصوت: ' + ((e && e.error) || 'غير معروف'));
  };
  try { speechSynthesis.speak(u); }
  catch (err) { clearTimeout(watch); speechFailed('المتصفح رفض التشغيل: ' + err.message); }
}
function deviceStop() {
  playing = false;
  try { speechSynthesis.cancel(); } catch (e) {}
}

/* ---------- المشغل: Gemini ---------- */
function b64ToBytes(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
function bytesToB64(bytes) {
  let s = '';
  const CH = 0x8000;
  for (let i = 0; i < bytes.length; i += CH) s += String.fromCharCode.apply(null, bytes.subarray(i, i + CH));
  return btoa(s);
}
function wavBytes(pcm, rate) {
  const n = pcm.length;
  const buf = new ArrayBuffer(44 + n);
  const v = new DataView(buf);
  const ws = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  ws(0, 'RIFF'); v.setUint32(4, 36 + n, true); ws(8, 'WAVE'); ws(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true);
  v.setUint16(32, 2, true); v.setUint16(34, 16, true); ws(36, 'data'); v.setUint32(40, n, true);
  new Uint8Array(buf, 44).set(pcm);
  return new Uint8Array(buf);
}
function wavUrl(pcm, rate) {
  return URL.createObjectURL(new Blob([wavBytes(pcm, rate)], { type: 'audio/wav' }));
}

const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta';
async function geminiJson(path, body, key, method) {
  const res = await fetch(GEMINI_BASE + path + (path.includes('?') ? '&' : '?') + 'key=' + encodeURIComponent(key), {
    method: method || 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined
  });
  let data = null;
  try { data = await res.json(); } catch (e) {}
  if (!res.ok) {
    const msg = (data && data.error && data.error.message) || ('HTTP ' + res.status);
    const err = new Error(msg);
    err.status = res.status;
    throw err;
  }
  return data;
}

async function geminiTTS(text) {
  const key = (settings.apiKey || '').trim();
  if (!key) throw new Error('محتاج مفتاح Gemini الأول (من الإعدادات)');
  const model = (settings.ttsModel || 'gemini-2.5-flash-preview-tts').trim();
  const body = {
    contents: [{ parts: [{ text: 'اقرأ النص العربي ده بصوت واضح وطبيعي، من غير أي إضافة أو تعليق:\n' + text }] }],
    generationConfig: {
      responseModalities: ['AUDIO'],
      speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: settings.geminiVoice || 'Fola' } } }
    }
  };
  const data = await geminiJson('/models/' + encodeURIComponent(model) + ':generateContent', body, key);
  const parts = (data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts) || [];
  const part = parts.find((p) => p.inlineData && p.inlineData.data);
  if (!part) {
    const reason = (data.candidates && data.candidates[0] && data.candidates[0].finishReason) || 'رد من غير صوت';
    throw new Error('Gemini رجّع ' + reason + ' — جرّب موديل تاني من الإعدادات');
  }
  const mime = part.inlineData.mimeType || 'audio/L16;rate=24000';
  const m = /rate=(\d+)/.exec(mime);
  const rate = m ? parseInt(m[1], 10) : 24000;
  return { pcm: b64ToBytes(part.inlineData.data), rate: rate, mime: mime };
}

/* ---------- فحص المقطع: نسمّع الصوت ونقارنه بالنص ---------- */
function normalizeForCompare(s) {
  return cleanUnicode(String(s))
    .replace(DIACRITICS, '')
    .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي').replace(/ة/g, 'ه')
    .replace(/[^\u0621-\u064A0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
function similarity(src, heard) {
  const a = normalizeForCompare(src).split(' ').filter(Boolean);
  const b = normalizeForCompare(heard).split(' ').filter(Boolean);
  if (!a.length) return 1;
  if (!b.length) return 0;
  const pool = new Map();
  b.forEach((w) => pool.set(w, (pool.get(w) || 0) + 1));
  let hit = 0;
  a.forEach((w) => {
    const c = pool.get(w) || 0;
    if (c > 0) { hit++; pool.set(w, c - 1); }
  });
  return hit / a.length;
}
async function transcribeAudio(pcm, rate) {
  const key = (settings.apiKey || '').trim();
  if (!key) throw new Error('مفيش مفتاح');
  const model = (settings.verifyModel || 'gemini-2.5-flash').trim();
  const wav = wavBytes(pcm, rate);
  const body = {
    contents: [{
      parts: [
        { inlineData: { mimeType: 'audio/wav', data: bytesToB64(wav) } },
        { text: 'اكتب بالحرف كل الكلام المسموع في التسجيل ده بالعربي، من غير أي تعليق أو إضافة. لو مفيش كلام اكتب: فاضي' }
      ]
    }],
    generationConfig: { temperature: 0 }
  };
  const data = await geminiJson('/models/' + encodeURIComponent(model) + ':generateContent', body, key);
  const parts = (data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts) || [];
  return parts.map((p) => p.text || '').join(' ').trim();
}

async function generateSegmentAudio(i, opts) {
  opts = opts || {};
  if (audioCache.has(i) && audioCache.get(i).url && !opts.force) return audioCache.get(i);
  const seg = book.segments[i];
  markSegment(i, 'flagged', '');
  const tries = settings.verify ? 2 : 1;
  let lastSim = null, lastErr = null;
  for (let attempt = 1; attempt <= tries; attempt++) {
    let out;
    try { out = await geminiTTS(seg.text); }
    catch (e) { lastErr = e; break; }
    let sim = null, flagged = false;
    if (settings.verify) {
      try {
        const heard = await transcribeAudio(out.pcm, out.rate);
        sim = similarity(seg.text, heard);
        flagged = sim < 0.62;
      } catch (e) { sim = null; flagged = false; }
    }
    const rec = { url: wavUrl(out.pcm, out.rate), pcm: out.pcm, rate: out.rate, flagged: flagged, sim: sim };
    if (!flagged) {
      audioCache.set(i, rec);
      markSegment(i, 'flagged', '');
      return rec;
    }
    lastSim = sim;
    if (attempt === tries) { audioCache.set(i, rec); markSegment(i, 'flagged', 'مش مطابق للنص (' + Math.round(sim * 100) + '٪) — اضغط لتوليده تاني'); }
  }
  if (lastErr) throw lastErr;
  const rec = audioCache.get(i);
  if (rec) return rec;
  throw new Error('مقدرتش أولّد الصوت');
}

let audioToken = 0;
async function geminiPlay(i) {
  const myToken = ++audioToken;
  index = i; playing = true; updateCurrent(); savePosition();
  let rec;
  try {
    $('nowLabel').textContent = 'بيتولّد الصوت…';
    rec = await generateSegmentAudio(i);
  } catch (e) {
    playing = false; updateCurrent();
    toast('مشكلة في توليد الصوت: ' + e.message, 5000);
    return;
  }
  if (myToken !== audioToken) return;
  audioEl.src = rec.url;
  audioEl.playbackRate = settings.geminiRate || 1;
  try { await audioEl.play(); } catch (e) { playing = false; updateCurrent(); toast('المتصفح منع التشغيل — اضغط تشغيل تاني'); }
  updateCurrent();
  // جهّز المقطع الجاي في الخلفية
  const next = i + 1;
  if (next < book.segments.length && !audioCache.has(next)) {
    generateSegmentAudio(next).catch(() => {});
  }
}

/* ---------- التحكم في التشغيل ---------- */
function stopAll() {
  deviceStop();
  audioToken++;
  try { audioEl.pause(); audioEl.removeAttribute('src'); } catch (e) {}
}
function playFrom(i) {
  if (!book || !book.segments.length) return;
  stopAll();
  i = Math.max(0, Math.min(i, book.segments.length - 1));
  if (settings.mode === 'gemini') geminiPlay(i);
  else deviceStart(i);
}
function onSegmentDone() {
  if (!playing) return;
  if (index + 1 < book.segments.length) {
    if (settings.mode === 'gemini') geminiPlay(index + 1);
    else { index++; savePosition(); updateCurrent(); deviceStart(index); }
  } else {
    playing = false; updateCurrent(); toast('خلص الكتاب 👌');
  }
}
audioEl.addEventListener('ended', () => { if (settings.mode === 'gemini') onSegmentDone(); });
audioEl.addEventListener('error', () => { playing = false; updateCurrent(); });

$('btnPlay').addEventListener('click', () => {
  if (!book) return;
  if (playing) {
    if (settings.mode === 'gemini') { audioEl.pause(); playing = false; updateCurrent(); }
    else { try { speechSynthesis.pause(); } catch (e) {} playing = false; updateCurrent(); }
    return;
  }
  if (settings.mode === 'device' && speechSynthesis.paused && speechSynthesis.speaking) {
    speechSynthesis.resume(); playing = true; updateCurrent(); return;
  }
  if (settings.mode === 'gemini' && audioEl.src && audioEl.currentTime > 0 && audioEl.paused && !audioEl.ended) {
    audioEl.play(); playing = true; updateCurrent(); return;
  }
  playFrom(index);
});
$('btnPrev').addEventListener('click', () => { if (book) playFrom(index - 1); });
$('btnNext').addEventListener('click', () => { if (book) playFrom(index + 1); });

/* ---------- رفع الملف ---------- */
const drop = $('drop');
['dragenter', 'dragover'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('over'); }));
['dragleave', 'drop'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove('over'); }));
drop.addEventListener('drop', (e) => {
  const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
  if (f) handleFile(f);
});
$('btnPick').addEventListener('click', () => $('fileInput').click());
$('fileInput').addEventListener('change', (e) => {
  const f = e.target.files && e.target.files[0];
  if (f) handleFile(f);
  e.target.value = '';
});

async function handleFile(file) {
  const isPdf = /\.pdf$/i.test(file.name) || file.type === 'application/pdf';
  const isImage = /^image\//.test(file.type || '');
  if (!isPdf && !isImage) { toast('اختار ملف PDF أو صورة'); return; }
  const key = bookKeyOf(file.name, file.size);
  $('statusCard').style.display = 'block';
  $('statusTitle').textContent = 'بقرا الملف: ' + file.name;
  $('statusBar').style.width = '0%';
  $('statusNote').textContent = '';
  $('statusCount').textContent = '';
  try {
    if (isImage) {
      const img = await createImageBitmap(file);
      imageRef = img;
      pdfDocRef = null;
      book = {
        name: file.name, size: file.size, pages: 1, emptyPages: 1,
        segments: [], pageTexts: [''], key: key, at: Date.now()
      };
      openBook(book, { resume: false });
      $('statusCard').style.display = 'none';
      showOcrBox('دي صورة مش PDF — شغّل OCR عشان نحوّلها نص يتقرا.');
      toast('صورة جاهزة للـOCR', 2500);
      return;
    }
    const t0 = performance.now();
    const res = await extractPdf(file, (p, total) => {
      $('statusBar').style.width = Math.round((p / total) * 100) + '%';
      $('statusCount').textContent = toArabicDigits(p) + ' / ' + toArabicDigits(total) + ' صفحة';
    });
    const secs = ((performance.now() - t0) / 1000).toFixed(1);
    const bad = res.emptyPages + res.garbagePages;
    pdfDocRef = res.doc;
    imageRef = null;
    book = {
      name: file.name, size: file.size, pages: res.pages,
      emptyPages: bad, segments: res.segments, pageTexts: res.pageTexts, key: key, at: Date.now()
    };
    openBook(book, { resume: false });
    $('statusCard').style.display = 'none';
    if (!res.segments.length) {
      $('ocrWarn').style.display = 'block';
      $('ocrWarn').innerHTML = 'الملف ده صفحاته صور (سكان) — مفيش نص جواه. شغّل الـOCR عشان يتقرا.';
      showOcrBox('دي أول مرة تستخدم OCR: بينزّل ملف اللغة العربي مرة واحدة وبعدها بيشتغل أوفلاين.');
      toast('المحتاج OCR: ' + toArabicDigits(bad) + ' صفحة', 4000);
      return;
    }
    if (bad > 0) {
      const parts = [];
      if (res.emptyPages) parts.push(toArabicDigits(res.emptyPages) + ' صفحة صور (مفيش نص)');
      if (res.garbagePages) parts.push(toArabicDigits(res.garbagePages) + ' صفحة خطها مش مدعوم');
      $('ocrWarn').style.display = 'block';
      $('ocrWarn').innerHTML = 'تحذير: ' + parts.join(' و ') + ' من أصل ' + toArabicDigits(res.pages) +
        ' صفحة اتخطت. باقي الكتاب (' + toArabicDigits(res.usablePages) + ' صفحة) هيتقرا عادي — وتقدر تشغّل OCR على الصفحات دي.';
      showOcrBox();
    }
    saveLastBook({ name: book.name, size: book.size, pages: book.pages, key: book.key, at: book.at });
    idbSet(book.key, { name: book.name, size: book.size, pages: book.pages, emptyPages: bad, segments: book.segments, pageTexts: book.pageTexts, key: book.key, at: book.at }).catch(() => {});
    toast('خلصت في ' + secs + ' ثانية: ' + toArabicDigits(book.segments.length) + ' مقطع', 3500);
  } catch (e) {
    console.error('extract failed', e);
    $('uploader').classList.remove('hidden');
    $('statusTitle').textContent = 'مش قادر أقرا الملف';
    $('statusNote').textContent = (e && e.message) ? e.message : 'خطأ غير معروف';
  }
}

function openBook(b, opts) {
  book = b;
  $('uploader').classList.add('hidden');
  $('reader').classList.add('on');
  $('player').classList.add('on');
  $('bookTitle').textContent = b.name.replace(/\.pdf$/i, '');
  const words = b.segments.reduce((n, s) => n + s.text.split(/\s+/).length, 0);
  $('bookMeta').textContent = toArabicDigits(b.pages) + ' صفحة · ' + toArabicDigits(b.segments.length) +
    ' مقطع · حوالي ' + toArabicDigits(Math.max(1, Math.round(words / 140))) + ' دقيقة';
  $('ocrWarn').style.display = 'none';
  const hb = $('voiceBannerHome');
  if (hb) hb.style.display = 'none';
  $('ocrBox').style.display = 'none';
  $('ocrProg').style.display = 'none';
  index = 0;
  restorePosition();
  renderSegments();
  updateVoicePill();
  if (!(opts && opts.resume === false)) toast('بنكمل من مقطع ' + toArabicDigits(index + 1));
}
function updateVoicePill() {
  const p = $('voicePill');
  if (settings.mode === 'gemini') p.textContent = 'الصوت: Gemini (' + settings.geminiVoice + ')';
  else {
    const v = pickVoice();
    p.textContent = 'الصوت: ' + (v ? v.name + ' (' + v.lang + ')' : 'صوت الموبايل');
  }
}
$('btnClose').addEventListener('click', () => {
  stopAll(); playing = false;
  $('reader').classList.remove('on');
  $('player').classList.remove('on');
  $('uploader').classList.remove('hidden');
  showResumeCard();
  evaluateVoices();
});

/* ---------- كارت آخر كتاب ---------- */
function showResumeCard() {
  const meta = loadLastBook();
  if (!meta) { $('resumeCard').style.display = 'none'; return; }
  $('resumeCard').style.display = 'block';
  $('resumeTitle').textContent = meta.name.replace(/\.pdf$/i, '');
  const pos = parseInt(localStorage.getItem(LS_POS + meta.key) || '0', 10) || 0;
  $('resumeMeta').textContent = toArabicDigits(meta.pages) + ' صفحة · واقف عند مقطع ' + toArabicDigits(pos + 1);
  $('btnResume').onclick = async () => {
    const b = await idbGet(meta.key);
    if (!b) { toast('النسخة المحفوظة مش موجودة، ارفع الملف تاني'); return; }
    pdfDocRef = null; imageRef = null;
    openBook(b, { resume: true });
    if (b.pageTexts && countOcrPages()) {
      showOcrBox('لو عايز تعمل OCR باقي الصفحات، ارفع نفس الملف تاني (المحفوظ مش فيه صور الصفحات).');
      $('btnOcr').disabled = true;
    }
  };
  $('btnForget').onclick = async () => {
    try { await idbOpen().then((db) => { const tx = db.transaction('books', 'readwrite'); tx.objectStore('books').delete(meta.key); }); } catch (e) {}
    localStorage.removeItem(LS_BOOK);
    showResumeCard();
  };
}

/* ---------- الإعدادات ---------- */
function openSheet() {
  $('sheet').classList.add('on');
  $('apiKey').value = settings.apiKey || '';
  $('ttsModel').value = settings.ttsModel || '';
  $('verifyModel').value = settings.verifyModel || '';
  $('geminiVoice').value = settings.geminiVoice || 'Fola';
  $('verifyToggle').checked = !!settings.verify;
  $('ocrFixToggle').checked = !!settings.ocrFix;
  $('ocrQuality').value = settings.ocrQuality || 'best';
  $('rateRange').value = settings.deviceRate;
  $('rateVal').textContent = toArabicDigits((+settings.deviceRate).toFixed(2).replace(/0$/, ''));
  $('geminiRate').value = settings.geminiRate;
  $('buildTag').textContent = ' (نسخة ' + BUILD + ')';
  setMode(settings.mode, true);
  refreshVoices();
  updateDiag();
}
function closeSheet() { $('sheet').classList.remove('on'); }
$('btnSettings').addEventListener('click', openSheet);
$('btnCloseSheet').addEventListener('click', closeSheet);
$('sheet').addEventListener('click', (e) => { if (e.target === $('sheet')) closeSheet(); });

function setMode(mode, silent) {
  settings.mode = mode; saveSettings();
  if (!silent) { try { localStorage.setItem('qaree.modeChosen', '1'); } catch (e) {} }
  if (!silent && mode === 'gemini') { const n = $('voiceBanner'); if (n) n.style.display = 'none'; }
  $('panelDevice').style.display = mode === 'device' ? 'block' : 'none';
  $('panelGemini').style.display = mode === 'gemini' ? 'block' : 'none';
  [...$('modeTabs').children].forEach((b) => b.classList.toggle('active', b.dataset.mode === mode));
  if (book) updateVoicePill();
  if (!silent) { stopAll(); playing = false; updateCurrent(); }
}
[...$('modeTabs').children].forEach((b) => b.addEventListener('click', () => setMode(b.dataset.mode)));

$('voiceSelect').addEventListener('change', (e) => { settings.voiceURI = e.target.value; saveSettings(); updateVoicePill(); });
$('rateRange').addEventListener('input', (e) => {
  settings.deviceRate = parseFloat(e.target.value); saveSettings();
  $('rateVal').textContent = toArabicDigits((+settings.deviceRate).toFixed(2).replace(/0$/, ''));
});
$('geminiRate').addEventListener('input', (e) => {
  settings.geminiRate = parseFloat(e.target.value); saveSettings();
  audioEl.playbackRate = settings.geminiRate;
});
$('apiKey').addEventListener('change', (e) => {
  settings.apiKey = e.target.value.trim(); saveSettings();
  $('keyState').textContent = settings.apiKey ? 'المفتاح محفوظ على الجهاز' : '';
});
$('ttsModel').addEventListener('change', (e) => { settings.ttsModel = e.target.value.trim(); saveSettings(); });
$('verifyModel').addEventListener('change', (e) => { settings.verifyModel = e.target.value.trim(); saveSettings(); });
$('geminiVoice').addEventListener('change', (e) => { settings.geminiVoice = e.target.value; saveSettings(); updateVoicePill(); });
$('verifyToggle').addEventListener('change', (e) => { settings.verify = e.target.checked; saveSettings(); });
$('ocrFixToggle').addEventListener('change', (e) => {
  settings.ocrFix = e.target.checked; saveSettings();
  if (settings.ocrFix && !settings.apiKey) toast('محتاج مفتاح Gemini عشان التصحيح يشتغل');
});
$('ocrQuality').addEventListener('change', (e) => {
  settings.ocrQuality = e.target.value; saveSettings();
  if (ocrWorker) { try { ocrWorker.terminate(); } catch (err) {} ocrWorker = null; }
});

$('btnTestKey').addEventListener('click', async () => {
  const key = ($('apiKey').value || '').trim();
  if (!key) { toast('حط المفتاح الأول'); return; }
  settings.apiKey = key; saveSettings();
  $('keyState').textContent = 'بجرب…';
  try {
    const data = await geminiJson('/models', null, key, 'GET');
    const models = (data.models || []).map((m) => String(m.name || '').replace('models/', ''));
    const tts = models.filter((m) => /tts/i.test(m));
    $('keyState').textContent = 'المفتاح شغال ✓' + (tts.length ? ' — موديلات صوت: ' + tts.slice(0, 3).join(', ') : '');
    if (tts.length && tts.indexOf(settings.ttsModel) === -1) {
      $('keyState').textContent += ' — جرّب تحط ' + tts[0] + ' في خانة الموديل';
    }
  } catch (e) {
    $('keyState').textContent = 'المفتاح مش شغال: ' + e.message;
  }
});

/* ---------- تنزيل الكتاب كله ملف واحد ---------- */
$('btnDownloadAll').addEventListener('click', async () => {
  if (!book) { toast('افتح كتاب الأول'); return; }
  if (!settings.apiKey) { toast('محتاج مفتاح Gemini'); return; }
  const btn = $('btnDownloadAll');
  btn.disabled = true;
  const rate = { v: 24000 };
  const chunks = [];
  let totalBytes = 0;
  for (let i = 0; i < book.segments.length; i++) {
    $('dlBar').style.width = Math.round((i / book.segments.length) * 100) + '%';
    $('dlState').textContent = 'بولد مقطع ' + toArabicDigits(i + 1) + ' من ' + toArabicDigits(book.segments.length);
    try {
      const rec = await generateSegmentAudio(i);
      rate.v = rec.rate;
      chunks.push(rec.pcm);
      totalBytes += rec.pcm.length;
    } catch (e) {
      $('dlState').textContent = 'وقف عند مقطع ' + toArabicDigits(i + 1) + ': ' + e.message;
      btn.disabled = false;
      return;
    }
  }
  const all = new Uint8Array(totalBytes);
  let off = 0;
  for (const c of chunks) { all.set(c, off); off += c.length; }
  const wav = wavBytes(all, rate.v);
  const url = URL.createObjectURL(new Blob([wav], { type: 'audio/wav' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = book.name.replace(/\.pdf$/i, '') + '.wav';
  document.body.appendChild(a); a.click(); a.remove();
  $('dlBar').style.width = '100%';
  const mb = (wav.length / (1024 * 1024)).toFixed(1);
  $('dlState').textContent = 'تم التنزيل (' + mb + ' ميجا). الملف WAV — بيشتغل على أي مشغل.';
  btn.disabled = false;
});

$('btnPreviewText').addEventListener('click', () => {
  if (!book) return;
  const box = $('segments');
  const showRaw = box.dataset.raw !== '1';
  box.dataset.raw = showRaw ? '1' : '0';
  book.segments.forEach((s, i) => {
    const n = segNode(i);
    if (n) n.querySelector('.txt').textContent = showRaw ? (s.raw || s.text) : s.text;
  });
  $('btnPreviewText').textContent = showRaw ? 'شكل النص اللي بيتقرا' : 'شكل النص قبل القراءة';
});

$('btnWipe').addEventListener('click', async () => {
  if (!confirm('هتمسح آخر كتاب ومكانك والمفتاح والإعدادات من الجهاز. متأكد؟')) return;
  try { localStorage.clear(); } catch (e) {}
  try { const db = await idbOpen(); const tx = db.transaction('books', 'readwrite'); tx.objectStore('books').clear(); } catch (e) {}
  location.reload();
});

/* ---------- قرار الصوت الافتراضي ---------- */
function updateDiag() {
  const el = $('voiceDiag');
  if (!el) return;
  const st = voiceState();
  el.innerHTML = 'أصوات الجهاز: ' + toArabicDigits(st.total) + ' · أصوات عربية: ' + toArabicDigits(st.arabic) +
    (st.names.length ? '<br>' + st.names.join(' · ') : '') +
    '<br>دعم النطق في المتصفح: ' + (st.supported ? 'موجود' : 'مش موجود') +
    (st.error ? '<br>آخر خطأ: ' + st.error : '');
}

function evaluateVoices() {
  refreshVoices();
  const ar = arabicVoices();
  if (ar.length) {
    if (!lastSpeechError) hideVoiceBanner();
  } else if (!workingLang) {
    // قايمة الأصوات مش فيها عربي — مش دليل على إن الجهاز مش بينطق
    showVoiceBanner('soft');
  }
  updateDiag();
}

/* ---------- تشغيل ---------- */
function init() {
  if (window.pdfjsLib) {
    pdfjsLib.GlobalWorkerOptions.workerSrc = 'vendor/pdf.worker.min.js';
  } else {
    $('statusCard').style.display = 'block';
    $('statusTitle').textContent = 'مكتبة قراءة PDF مش محمّلة';
  }
  refreshVoices();
  if (!settings.apiKey && settings.mode === 'gemini') { settings.mode = 'device'; saveSettings(); }
  if ('speechSynthesis' in window) {
    speechSynthesis.addEventListener('voiceschanged', evaluateVoices);
  }
  setTimeout(evaluateVoices, 700);
  setTimeout(evaluateVoices, 2500);
  setMode(settings.mode, true);
  showResumeCard();
  updateCurrent();
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
  window.addEventListener('beforeunload', () => { savePosition(); });
}
document.addEventListener('DOMContentLoaded', init);

/* ================= OCR ================= */
let pdfDocRef = null;
let imageRef = null;
let ocrWorker = null;
let ocrStop = false;

function countOcrPages() {
  if (!book || !book.pageTexts) return 0;
  return book.pageTexts.filter((t) => !t || t.replace(/\s/g, '').length < 10).length;
}
function showOcrBox(msg) {
  $('ocrBox').style.display = 'block';
  const need = countOcrPages();
  $('btnOcr').textContent = need ? 'شغّل OCR على ' + toArabicDigits(need) + ' صفحة' : 'شغّل OCR';
  if (msg) $('ocrHint').textContent = msg;
}
function setOcrState(txt) { $('ocrState').textContent = txt; }

async function getOcrWorker() {
  if (ocrWorker) return ocrWorker;
  if (typeof Tesseract === 'undefined') throw new Error('مكتبة OCR مش محمّلة');
  const fast = settings.ocrQuality === 'fast';
  setOcrState(fast ? 'بجهّز OCR (نسخة سريعة)…' : 'بجهّز OCR (أعلى دقة)…');
  ocrWorker = await Tesseract.createWorker('ara', 1, {
    workerPath: 'vendor/tesseract/worker.min.js',
    corePath: 'vendor/tesseract/core',
    langPath: fast ? 'vendor/tesseract/lang_fast' : 'vendor/tesseract/lang',
    logger: (m) => {
      if (m && m.status) {
        const pct = m.progress ? ' ' + Math.round(m.progress * 100) + '٪' : '';
        if (/loading|initializ|download/i.test(m.status)) setOcrState('بجهّز OCR: ' + m.status + pct);
      }
    }
  });
  return ocrWorker;
}

/* تنظيف بسيط لنص OCR قبل القراءة */
function cleanOcrText(t) {
  let s = String(t || '');
  s = s.replace(/\r/g, '');
  s = s.replace(/[ \t]+\n/g, '\n');
  s = s.split('\n').map((l) => l.trim()).filter((l) => {
    if (!l) return false;
    const letters = (l.match(ARABIC_LETTER) || []).length;
    return letters >= 2 || /[.!؟]$/.test(l);
  }).join('\n');
  s = s.replace(/\n{3,}/g, '\n\n');
  return s.trim();
}

/* تصحيح نص OCR بـGemini (اختياري) */
async function geminiFixOcr(text) {
  const key = (settings.apiKey || '').trim();
  if (!key) return text;
  const model = (settings.verifyModel || 'gemini-2.5-flash').trim();
  const body = {
    contents: [{ parts: [{ text: 'النص ده مستخرج بـOCR من صفحة كتاب عربي وفيه أخطاء. صحّح الأخطاء الإملائية والكلمات المقطوعة، وحافظ على النص والمعنى والترتيب زي ما هو. رجّع النص المصحّح بس من غير أي تعليق:\n\n' + text }] }],
    generationConfig: { temperature: 0 }
  };
  const data = await geminiJson('/models/' + encodeURIComponent(model) + ':generateContent', body, key);
  const parts = (data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts) || [];
  const out = parts.map((p) => p.text || '').join('\n').trim();
  return out || text;
}

async function pageCanvas(pno) {
  if (imageRef) {
    const scale = Math.min(3, Math.max(1, 1800 / (imageRef.width || 1800)));
    const c = document.createElement('canvas');
    c.width = Math.round((imageRef.width || 1200) * scale);
    c.height = Math.round((imageRef.height || 1600) * scale);
    c.getContext('2d').drawImage(imageRef, 0, 0, c.width, c.height);
    return c;
  }
  if (!pdfDocRef) throw new Error('الملف مش محمّل في الذاكرة');
  const page = await pdfDocRef.getPage(pno);
  const vp = page.getViewport({ scale: 2.1 });
  const c = document.createElement('canvas');
  c.width = Math.round(vp.width);
  c.height = Math.round(vp.height);
  await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
  return c;
}

async function runOcr() {
  if (!book) return;
  if (!pdfDocRef && !imageRef) {
    toast('الملف مش محمّل في الذاكرة — ارفع الملف تاني عشان نعمله OCR', 5000);
    return;
  }
  const targets = [];
  book.pageTexts.forEach((t, i) => { if (!t || t.replace(/\s/g, '').length < 10) targets.push(i + 1); });
  if (!targets.length) { toast('مفيش صفحات محتاجة OCR'); return; }
  ocrStop = false;
  $('btnOcr').disabled = true;
  $('ocrProg').style.display = 'block';
  $('ocrBar').style.width = '0%';
  let worker;
  try { worker = await getOcrWorker(); }
  catch (e) {
    console.error(e);
    setOcrState('مش قادر أشغّل OCR: ' + e.message);
    $('btnOcr').disabled = false;
    return;
  }
  let done = 0;
  for (let k = 0; k < targets.length; k++) {
    if (ocrStop) break;
    const pno = targets[k];
    setOcrState('صفحة ' + toArabicDigits(pno) + ' من ' + toArabicDigits(book.pages) +
      ' · ' + toArabicDigits(k + 1) + '/' + toArabicDigits(targets.length));
    $('ocrBar').style.width = Math.round((k / targets.length) * 100) + '%';
    let text = '';
    try {
      const canvas = await pageCanvas(pno);
      const res = await worker.recognize(canvas);
      text = cleanOcrText((res.data && res.data.text) || '');
      canvas.width = canvas.height = 0;
    } catch (e) {
      console.error('ocr page failed', pno, e);
      continue;
    }
    if (settings.ocrFix && settings.apiKey && text.length > 20) {
      setOcrState('بصحّح صفحة ' + toArabicDigits(pno) + ' بـGemini…');
      try { text = await geminiFixOcr(text); } catch (e) { console.warn('fix failed', e); }
    }
    book.pageTexts[pno - 1] = text;
    done++;
    if (done % 2 === 0) rebuildSegments(true);
  }
  rebuildSegments();
  $('ocrBar').style.width = '100%';
  setOcrState(ocrStop ? 'اتوقف بعد ' + toArabicDigits(done) + ' صفحة' : 'خلص OCR: ' + toArabicDigits(done) + ' صفحة');
  $('btnOcr').disabled = false;
  if (done) {
    $('ocrHint').textContent = 'الـOCR خلص. النص موجود في المقاطع تحت — راجعه من «شكل النص قبل القراءة».';
    saveLastBook({ name: book.name, size: book.size, pages: book.pages, key: book.key, at: book.at });
    idbSet(book.key, { name: book.name, size: book.size, pages: book.pages, emptyPages: 0, segments: book.segments, pageTexts: book.pageTexts, key: book.key, at: book.at }).catch(() => {});
  }
}

/* يبني المقاطع من نص كل الصفحات (نص عادي + OCR) بالترتيب */
function paragraphsFromPlainText(text) {
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  const out = [];
  let cur = '';
  for (const line of lines) {
    if (!cur) cur = line;
    else cur += ' ' + line;
    if (/[.!؟?…]$/.test(line) && cur.length > 80) { out.push(cur); cur = ''; }
    if (cur.length > 800) { out.push(cur); cur = ''; }
  }
  if (cur) out.push(cur);
  return out.filter((p) => {
    const letters = (p.match(ARABIC_LETTER) || []).length;
    const total = p.replace(/\s/g, '').length;
    return letters >= 8 && total > 0 && letters / total >= 0.7;
  });
}

function rebuildSegments(keepQuiet) {
  if (!book || !book.pageTexts) return;
  const segs = [];
  book.pageTexts.forEach((t, pi) => {
    if (!t) return;
    paragraphsFromPlainText(t).forEach((p) => {
      splitForSpeech(p).forEach((raw) => {
        const spoken = normalizeForSpeech(raw);
        if (spoken) segs.push({ text: spoken, raw: raw, para: pi });
      });
    });
  });
  book.segments = segs;
  const words = segs.reduce((n, s) => n + s.text.split(/\s+/).length, 0);
  $('bookMeta').textContent = toArabicDigits(book.pages) + ' صفحة · ' + toArabicDigits(segs.length) +
    ' مقطع · حوالي ' + toArabicDigits(Math.max(1, Math.round(words / 140))) + ' دقيقة';
  index = Math.min(index, Math.max(0, segs.length - 1));
  renderSegments();
  if (!keepQuiet) toast('بقى فيه ' + toArabicDigits(segs.length) + ' مقطع', 2500);
}

$('btnDiagVoice').addEventListener('click', () => testDeviceVoice());
$('btnOcr').addEventListener('click', runOcr);
$('btnOcrStop').addEventListener('click', () => { ocrStop = true; setOcrState('بيوقف…'); });
