/**
 * Turns the positioned text of a bank statement into transactions.
 *
 * There are no per-bank templates. The header row says what the columns are, whatever the bank, and
 * the running balance proves each row: previous balance + credit - debit must equal the new balance.
 * All money is in whole paise.
 */

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const BANKS = { HDFC: 'HDFC Bank', SBIN: 'State Bank of India', ICIC: 'ICICI Bank', UTIB: 'Axis Bank', KKBK: 'Kotak Mahindra Bank', PUNB: 'Punjab National Bank', BARB: 'Bank of Baroda', CNRB: 'Canara Bank', UBIN: 'Union Bank of India', BKID: 'Bank of India', IOBA: 'Indian Overseas Bank', IDIB: 'Indian Bank', CBIN: 'Central Bank of India', YESB: 'Yes Bank', INDB: 'IndusInd Bank', IDFB: 'IDFC FIRST Bank', FDRL: 'Federal Bank', IBKL: 'IDBI Bank', RATN: 'RBL Bank', KARB: 'Karnataka Bank', SIBL: 'South Indian Bank', UCBA: 'UCO Bank', MAHB: 'Bank of Maharashtra', AUBL: 'AU Small Finance Bank', BDBL: 'Bandhan Bank', KVBL: 'Karur Vysya Bank', CIUB: 'City Union Bank', PSIB: 'Punjab & Sind Bank', JAKA: 'J&K Bank', DBSS: 'DBS Bank India', SCBL: 'Standard Chartered', CITI: 'Citibank', HSBC: 'HSBC', TMBL: 'Tamilnad Mercantile Bank', DLXB: 'Dhanlaxmi Bank', ESFB: 'Equitas Small Finance Bank', UJVN: 'Ujjivan Small Finance Bank', AIRP: 'Airtel Payments Bank', IPOS: 'India Post Payments Bank' };

const MONEY = /^([-+(]?)(?:₹|rs\.?|inr)?([-+]?)((?:\d{1,3}(?:,\d{2,3})+|\d+)\.\d{2})\)?\(?(cr|dr|c|d)?\.?\)?([-+]?)$/i;
const SIDE = /^\(?(cr|dr|c|d)\.?\)?$/i;

/** '1,23,456.78 Dr' → { paise: 12345678, side: 'dr' } */
export function readMoney(s) {
  const m = MONEY.exec(s.replace(/\s+/g, ''));
  if (!m) return null;
  const minus = m[1] === '-' || m[1] === '(' || m[2] === '-' || m[5] === '-';
  return { paise: Number(m[3].replace(/[,.]/g, '')), side: m[4] ? (m[4][0].toLowerCase() === 'c' ? 'cr' : 'dr') : minus ? 'dr' : '' };
}

/** Finds a date at the start of the text. `year` is null when only the day and month are there. */
export function readDate(s) {
  const t = s.trim().replace(/\s+/g, ' ');
  let m = /^(\d{4})-(\d{2})-(\d{2})\b/.exec(t);
  if (m) return make(+m[1], +m[2], +m[3]);
  m = /^(\d{1,2})[-/. ](\d{1,2})[-/. ](\d{4}|\d{2})(?!\d)/.exec(t);
  if (m) return make(+m[3], +m[2], +m[1]);
  m = /^(\d{1,2})(?:st|nd|rd|th)?[-/. ]?([a-z]{3,9})[-/., ]*(\d{4}|\d{2})?(?!\d)/i.exec(t);
  if (m) { const i = MONTHS.indexOf(m[2].slice(0, 3).toLowerCase()); if (i >= 0) return make(m[3] ? +m[3] : null, i + 1, +m[1]); }
  return null;
}
function make(y, m, d) {
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  if (y !== null && y < 100) y += y > 70 ? 1900 : 2000;
  if (y !== null && (y < 1970 || y > 2100 || new Date(Date.UTC(y, m - 1, d)).getUTCDate() !== d)) return null;
  return { y, m, d };
}
const iso = ({ y, m, d }) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

// ---------- text → lines → cells

/** Splits PDF text runs into words with their own positions. */
function words(items) {
  const out = [];
  for (const it of items) {
    if (!it.s.trim()) continue;
    const per = it.w / it.s.length;
    for (const m of it.s.matchAll(/\S+/g)) out.push({ s: m[0], x: it.x + m.index * per, r: it.x + (m.index + m[0].length) * per, y: it.y, h: it.h });
  }
  return out;
}

function toLines(items) {
  const lines = [];
  for (const w of words(items).sort((a, b) => a.y - b.y || a.x - b.x)) {
    const l = lines.at(-1);
    if (l && Math.abs(w.y - l.y) < Math.max(1.5, Math.min(w.h, l.h) * 0.35)) l.words.push(w);
    else lines.push({ y: w.y, h: w.h, words: [w] });
  }
  for (const l of lines) {
    l.words.sort((a, b) => a.x - b.x);
    l.text = l.words.map((w) => w.s).join(' ');
  }
  return lines;
}

/** Joins words that belong together, and keeps apart those with a column gap between them. */
function cells(line, gap = 0.75, starts = []) {
  const out = [];
  for (const w of line.words) {
    const c = out.at(-1);
    if (c && w.x - c.r < w.h * gap && !starts.some((x) => Math.abs(w.x - x) < 1.5) && !(MONEY.test(w.s) && MONEY.test(c.words.at(-1).s))) { c.words.push(w); c.r = w.r; c.s += ' ' + w.s; }
    else out.push({ s: w.s, x: w.x, r: w.r, h: w.h, words: [w] });
  }
  return out;
}

// ---------- header row

const KINDS = [
  ['value', /value\s*(date|dt)|^val\.?\s*(date|dt)/i],
  ['serial', /^(s\.?|sl\.?|sr\.?)\s*(no|n)?\.?$|^#$|serial/i],
  ['date', /\b(date|dt)\b/i],
  ['ref', /ref|chq|cheque|instrument|\butr\b/i],
  ['both', /(withdraw|debit|\bdr\b).*(deposit|credit|\bcr\b)|(deposit|credit|\bcr\b).*(withdraw|debit|\bdr\b)/i],
  ['balance', /balance|\bbal\b/i],
  ['debit', /withdraw|debit|\bdr\b|paid out|money out/i],
  ['credit', /deposit|credit|\bcr\b|paid in|money in/i],
  ['text', /narration|particular|description|remark|detail/i],
  ['amount', /amount|\bamt\b/i],
  ['side', /^(type|d\s*\/\s*c|c\s*\/\s*d)$/i],
  ['other', /branch|\bbr\b|\bcode\b|location|^(txn|tran|transaction)\s*(id|no)/i],
];
const kindOf = (s) => KINDS.find(([, re]) => re.test(s))?.[0] ?? '';

/** Reads a header that may be spread over up to three lines starting at `i`. */
function readHeader(lines, i) {
  let best = null, cols = [];
  for (let n = 0; n < 3 && i + n < lines.length; n++) {
    const line = lines[i + n];
    if (n && (line.y - lines[i + n - 1].y > line.h * 2.2 || line.words.some((w) => MONEY.test(w.s) || readDate(w.s)))) break;
    for (const c of splitHeads(cells(line, 0.6))) {
      const over = cols.filter((k) => Math.min(k.r, c.r) - Math.max(k.x, c.x) > 0 && k.last !== n);
      if (over.length) { const k = over[0]; k.s += ' ' + c.s; k.x = Math.min(k.x, c.x); k.r = Math.max(k.r, c.r); k.last = n; }
      else cols.push({ s: c.s, x: c.x, r: c.r, last: n });
    }
    const seen = {}, out = [...cols].sort((a, b) => a.x - b.x).map((c) => ({ ...c, kind: kindOf(c.s) }));
    for (const c of out) {
      if (c.kind === 'both') c.kind = /amount|amt|withdraw|deposit/i.test(c.s) || !out.some((o) => kindOf(o.s) === 'amount') ? 'amount' : 'side';
      if (c.kind && seen[c.kind]) c.kind = c.kind === 'date' ? 'value' : 'other';
      seen[c.kind] = true;
    }
    // "Value Date" on its own is still the date of the transaction.
    if (!seen.date) { const v = out.find((c) => c.kind === 'value'); if (v) { v.kind = 'date'; seen.date = true; } }
    const known = out.filter((c) => c.kind).length;
    if (seen.date && ((seen.debit && seen.credit) || seen.amount) && (seen.balance || seen.text) && known >= 3 && out.length - known <= 3 && (!best || known >= best.known)) best = { cols: out.filter((c) => c.s), known, end: i + n };
  }
  return best;
}

/** Tightly set headers can run together: "Debit Credit Balance". */
function splitHeads(list) {
  return list.flatMap((c) => {
    const money = c.words.filter((w) => /^(withdrawals?|deposits?|debits?|credits?|balance)$/i.test(w.s));
    if (money.length < 2 || /\//.test(c.s)) return [c];
    const out = [];
    for (const w of c.words) (money.includes(w) || !out.length ? out.push({ s: w.s, x: w.x, r: w.r }) : ((out.at(-1).s += ' ' + w.s), (out.at(-1).r = w.r)));
    return out;
  });
}

// ---------- rows

const STOP = /^\W*(statement summary|legends?\b|this is (a |an )?(computer|system)|\W*closing balance includes|please do not share|registered office|\*+ ?end of|page (no\.?|\d)|(transaction|grand|sub)?\s*totals?\b|(in case of|for) any (discrepanc|quer)|unless (the )?constituent|note\s*:|disclaimer|important)/i;
const OPENING = /opening balance|\bb\/f\b|brought forward|balance b\/?f/i;
const CLOSING = /closing balance|\bc\/f\b|carried forward|balance c\/?f/i;

/** Which column a piece of text sits under. */
function columnOf(c, cols, kinds) {
  let best = null, score = -Infinity;
  for (const k of cols) {
    if (kinds && !kinds.includes(k.kind)) continue;
    const over = Math.min(c.r, k.r) - Math.max(c.x, k.x);
    const s = over > 0 ? over / Math.min(c.r - c.x, k.r - k.x) : over;
    if (s > score) { score = s; best = k; }
  }
  return best;
}

function readRow(line, cols) {
  const row = { y: line.y, h: line.h, money: {}, text: [], ref: [] };
  const amounts = cols.filter((c) => ['debit', 'credit', 'amount', 'balance'].includes(c.kind));
  const dateCol = cols.find((c) => c.kind === 'date'), next = cols[cols.indexOf(dateCol) + 1];
  const parts = cells(line, 0.75, [cols.textX, cols.refX].filter(Boolean));

  // The date: words under or left of the date heading, before the next column's own text.
  const first = line.words.filter((w) => w.r > dateCol.x - 60 && w.x < (next && next.kind !== 'text' ? Math.max(next.x - 2, (dateCol.r + next.x) / 2) : dateCol.r + 20));
  for (let i = 0; i < first.length && !row.date; i++) {
    let used = 0;
    for (let n = 1; n <= 3 && i + n <= first.length; n++) { // the fewest words that make a date, with its year if it has one
      const d = readDate(first.slice(i, i + n).map((w) => w.s).join(' '));
      if (d && Math.abs(first[i].x - (cols.dateX ?? first[i].x)) < 12 && (!row.date || d.y !== null)) { row.date = d; row.x = first[i].x; used = n; if (d.y !== null) break; }
    }
    first.slice(i, i + used).forEach((w) => (w.used = true));
  }

  for (const c of parts) {
    const free = c.words.filter((w) => !w.used);
    if (!free.length) continue;
    // Money, read from the right so that amounts inside a description are left alone.
    for (let i = free.length - 1; i >= 0; i--) {
      const w = free[i];
      let v = readMoney(w.s), r = w.r;
      if (!v) continue;
      const after = line.words[line.words.indexOf(w) + 1];
      if (after && !after.used && SIDE.test(after.s) && after.x - w.r < w.h) { v = { ...v, side: /c/i.test(after.s) ? 'cr' : 'dr' }; r = after.r; after.used = true; }
      let col = null, gap = Infinity;
      for (const k of amounts) { const d = Math.min(Math.abs(k.r - r), Math.abs((k.x + k.r) / 2 - (w.x + r) / 2), Math.abs(k.x - w.x)); if (d < gap) { gap = d; col = k; } }
      const text = cols.find((k) => k.kind === 'text');
      if (!col || gap > 45 || (text && free.length > 1 && i > 0 && Math.min(r, text.r) - Math.max(w.x, text.x) > 0)) continue;
      const old = row.money[col.kind];
      if (old && old.gap <= gap) continue;
      if (old) old.word.used = false;
      row.money[col.kind] = { ...v, gap, word: w }; w.used = true;
    }
    const left = free.filter((w) => !w.used && !/^[-–]$/.test(w.s));
    if (!left.length) continue;
    const cell = { s: left.map((w) => w.s).join(' '), x: left[0].x, r: left.at(-1).r };
    // Headings are often centred over text that starts further left, so trust where the text began before.
    const col = Math.abs(cell.x - cols.textX) < 1.5 ? cols.find((k) => k.kind === 'text') ?? columnOf(cell, cols) : columnOf(cell, cols);
    if (row.date && col.kind === 'ref') cols.refX ??= cell.x;
    if (row.date && /[a-z]{2}/i.test(cell.s) && !readDate(cell.s) && !['ref', 'side', 'other', ''].includes(col.kind)) cols.textX ??= cell.x;
    if (col.kind === 'side' && SIDE.test(cell.s)) row.side = /c/i.test(cell.s) ? 'cr' : 'dr';
    else if (col.kind === 'ref') row.ref.push(cell.s);
    else if (['value', 'date', 'serial'].includes(col.kind)) {
      if (/^\d{4}$/.test(cell.s)) row.year ??= +cell.s;
      else if (/^(\d{4}\s*)+$/.test(cell.s)) row.year ??= +cell.s.slice(0, 4);
      else if (!readDate(cell.s) && !/^\d+$/.test(cell.s) && /[a-z]/i.test(cell.s) && !(cell.x < cols.textX - 8)) row.text.push(cell.s); // further left than any description: a page footer
    } else if (col.kind !== 'other' && col.kind !== '') row.text.push(cell.s);
  }
  return row;
}

/** Before the first row of a page, keeps only text set close to the table. Anything higher is page furniture. */
function touching(orphans, row) {
  let i = orphans.length;
  for (let y = row.y; i > 0 && y - orphans[i - 1].y < row.h * 2.4; i--) y = orphans[i - 1].y;
  return orphans.slice(i);
}

/** Shares the lines between two dated rows out to the row above and the row below. */
function share({ prev, orphans, next, turned }, centred) {
  let cut = orphans.length;
  if (next && !prev) cut = 0;
  else if (next && centred) {
    const ys = [turned ? -1e4 : prev.y, ...orphans.map((o) => o.y), next.y], gaps = ys.slice(1).map((y, i) => y - ys[i]), max = Math.max(...gaps);
    cut = max > Math.min(...gaps) * 1.15 ? gaps.indexOf(max) : Math.min(orphans.length, prev.above ?? 0);
  }
  const mine = orphans.slice(0, cut), theirs = orphans.slice(cut);
  if (prev) { prev.year ??= mine.find((o) => o.year)?.year; prev.text.push(...mine.flatMap((o) => o.text)); prev.ref.push(...mine.flatMap((o) => o.ref)); }
  if (next && theirs.length) { next.above = theirs.length; next.text.unshift(...theirs.flatMap((o) => o.text)); next.ref.unshift(...theirs.flatMap((o) => o.ref)); }
}

/**
 * Is the date level with the middle of a wrapped description, or with its first line? When it is the
 * first line, text never sits closer to the date below it than to the one above.
 */
function isCentred(groups) {
  let yes = 0, no = 0;
  for (const { prev, orphans, next, turned } of groups) {
    if (!next || !orphans.length || turned) continue;
    const up = prev ? orphans[0].y - prev.y : Infinity, down = next.y - orphans.at(-1).y;
    if (down < up * 0.9) yes++; else if (down > up * 1.1) no++;
  }
  return yes > 0 && yes > no * 0.1;
}

export function parseStatement(pages) {
  const all = pages.map((p) => toLines(p.items));
  const chars = pages.reduce((s, p) => s + p.items.reduce((t, i) => t + i.s.trim().length, 0), 0);
  if (chars < 40 * Math.min(1, pages.length)) return { problem: 'scan', rows: [] };

  let cols = null, opening = null, closing = null, last = null;
  const rows = [], groups = [];
  for (const lines of all) {
    let start = 0, table = !!cols;
    for (let i = 0; i < lines.length; i++) {
      const h = readHeader(lines, i);
      if (h) { cols = h.cols; start = h.end + 1; table = true; break; }
    }
    if (!table) continue;
    let orphans = [], began = false;
    for (let i = start; i < lines.length; i++) {
      const line = lines[i];
      const h = i > start && readHeader(lines, i);
      if (h) { cols = h.cols; i = h.end; continue; }
      const money = line.words.some((w) => MONEY.test(w.s));
      if (OPENING.test(line.text) && (money || rows.length)) {
        const v = readRow(line, cols).money.balance;
        if (v && opening === null && !rows.length) opening = signed(v);
        if (!rows.length || !readDate(line.text)) { orphans = []; continue; }
      }
      if (CLOSING.test(line.text) && money) { const v = readRow(line, cols).money.balance; if (v) closing = signed(v); break; }
      if (STOP.test(line.text)) break;
      const row = readRow(line, cols), has = Object.keys(row.money).length;
      if (row.date && has) {
        cols.dateX ??= row.x; // later dates line up with the first one
        groups.push({ prev: last, orphans: began ? orphans : touching(orphans, row), next: row, turned: !began });
        rows.push(row); last = row; orphans = []; began = true;
      } else if (row.text.length || row.ref.length || row.year) {
        const before = orphans.at(-1) ?? (began ? last : null);
        if (before && line.y - before.y > line.h * 3.2) break; // a big gap means the table is over
        orphans.push(row);
      }
    }
    if (last) groups.push({ prev: last, orphans, next: null });
  }
  const centred = isCentred(groups);
  for (const g of groups) share(g, centred);
  if (!cols) return { problem: 'none', rows: [] };

  let year = rows.map((r) => r.date.y ?? r.year).find(Boolean);
  const clean = rows.map((r) => {
    const y = (r.date.y ?? r.year ?? year); year = y;
    const m = r.money, out = { date: y ? iso({ ...r.date, y }) : '', text: tidy(r.text), ref: tidy(r.ref), debit: 0, credit: 0, balance: m.balance ? signed(m.balance) : null, ok: null };
    if (m.debit) out.debit = m.debit.paise;
    if (m.credit) out.credit = m.credit.paise;
    if (m.amount && !m.debit && !m.credit) {
      const side = m.amount.side || r.side;
      if (side) out[side === 'cr' ? 'credit' : 'debit'] = m.amount.paise; else { out.debit = m.amount.paise; out.unsure = true; }
    }
    return out;
  }).filter((r) => r.date && (r.debit || r.credit || r.balance !== null));
  if (!clean.length) return { problem: 'none', rows: [] };
  return { ...check(clean, opening), closing, ...about(all) };
}

const signed = (v) => (v.side === 'dr' ? -v.paise : v.paise);
const tidy = (a) => a.join(' ').replace(/\s+/g, ' ').trim();

// ---------- proof

/** Puts rows in date order, repairs what the balance can prove, and marks every row right or wrong. */
export function check(rows, opening = null, sorted = false) {
  const fits = (list) => list.reduce((n, r, i) => n + (i && r.balance !== null && list[i - 1].balance !== null && Math.abs(r.balance - list[i - 1].balance) === Math.abs(r.credit - r.debit) ? 1 : 0), 0);
  const back = [...rows].reverse(), newestFirst = !sorted && (rows[0].date > rows.at(-1).date || (rows[0].date === rows.at(-1).date && fits(back) > fits(rows)));
  const list = newestFirst ? back : rows;
  let prev = opening, from = opening;
  for (const [i, r] of list.entries()) {
    if (r.restart) prev = r.start; // another file, after a gap
    if (r.balance === null) { r.ok = null; prev = prev === null ? null : prev + r.credit - r.debit; continue; }
    if (prev === null) {
      // Nothing before it, so it cannot be proved. Say so instead of ticking it.
      if (i === 0) from = r.balance - r.credit + r.debit;
      r.ok = null;
    } else {
      const move = r.balance - prev;
      if (move !== r.credit - r.debit && move === r.debit - r.credit && (!r.debit || !r.credit)) [r.debit, r.credit] = [r.credit, r.debit];
      else if (!r.debit && !r.credit && move) { r[move > 0 ? 'credit' : 'debit'] = Math.abs(move); r.guessed = true; }
      r.ok = move === r.credit - r.debit && !r.guessed;
    }
    if (r.unsure && r.ok) delete r.unsure;
    prev = r.balance;
  }
  const sum = (k) => list.reduce((s, r) => s + r[k], 0);
  return { rows: list, opening: from, printed: opening, debit: sum('debit'), credit: sum('credit'), end: list.at(-1).balance, bad: list.filter((r) => r.ok === false).length, unchecked: list.filter((r) => r.ok === null).length };
}

function about(all) {
  const head = all.slice(0, 1).flat().map((l) => l.text).join('\n'), out = {};
  const near = /ifsc?(?: code)?\W{0,8}([A-Z]{4})0[A-Z0-9]{6}\b/i.exec(head);
  if (near) out.bank = BANKS[near[1].toUpperCase()];
  if (!out.bank) { const top = head.split('\n').slice(0, 6).join(' ').toLowerCase(); out.bank = Object.values(BANKS).find((b) => b.length > 4 && top.includes(b.toLowerCase())) ?? ''; }
  const acc = /(?:a\/c|account|acct)\s*(?:no|number|num|#)?\W{0,6}([\dX*]{4,}\d{4})\b/i.exec(head) ?? /\b(\d{9,18})\b/.exec(head.replace(/\d[\d,]*\.\d\d/g, ''));
  out.account = acc ? acc[1].slice(-4) : '';
  return out;
}

/** Joins several statements of one account. Overlapping rows are kept once and gaps are reported. */
export function joinStatements(list) {
  const parts = [...list].sort((a, b) => a.rows[0].date.localeCompare(b.rows[0].date) || a.rows.length - b.rows.length);
  const key = (r) => [r.date, r.debit, r.credit, r.balance, r.text].join('|');
  const rows = [], gaps = []; let repeated = 0;
  for (const p of parts) {
    let add = p.rows;
    if (rows.length) {
      // The longest run at the end of what we have that is also the start of this file.
      let n = Math.min(rows.length, add.length);
      while (n && !rows.slice(-n).every((r, i) => key(r) === key(add[i]))) n--;
      if (!n && add.every((r) => rows.some((q) => key(q) === key(r)))) n = add.length;
      repeated += n; add = add.slice(n);
      const before = rows.at(-1).balance;
      if (add.length && !n && before !== null && p.opening !== null && before !== p.opening) {
        gaps.push({ after: rows.at(-1).date, before: add[0].date, by: p.opening - before });
        Object.assign(add[0], { restart: true, start: p.printed ?? null });
      } else if (add.length && !n && before !== null && add[0].ok === null && add[0].balance !== null) add[0].ok = true; // the last file proves it
    }
    rows.push(...add);
  }
  const sum = (k) => rows.reduce((s, r) => s + r[k], 0);
  return { rows, gaps, repeated, opening: parts[0].opening, printed: parts[0].printed, end: rows.at(-1).balance, debit: sum('debit'), credit: sum('credit'), bad: rows.filter((r) => r.ok === false).length, unchecked: rows.filter((r) => r.ok === null).length, bank: parts[0].bank, account: parts[0].account };
}

// ---------- reading the description

const MODES = [['UPI', /\bupi\b/i], ['IMPS', /\bimps\b/i], ['NEFT', /\bneft\b/i], ['RTGS', /\brtgs\b/i], ['ATM', /\batm\b|\batw\b|\bnwd\b|cash wdl/i], ['Card', /\bpos\b|\becom\b|debit card|\bvisa\b|\brupay\b/i], ['Auto-debit', /\bnach\b|\bach\b|\becs\b|\bsi\b|\bemi\b/i], ['Cheque', /\bchq\b|\bcheque\b|\bclg\b|\bcts\b/i], ['Interest', /\bint(erest)?\b.*(paid|pd|cr|credit)|^interest/i], ['Charges', /charge|\bfee\b|\bgst\b|penalt|\bchrg/i], ['Cash', /\bcash\b/i]];
const NOISE = /^(upi|imps|neft|rtgs|nach|ach|ecs|pos|atm|wdl|dr|cr|cd|dc|p2a|p2m|p2p|mb|ib|inb|inf|inft|mmt|trf|tfr|transfer|to|by|from|payment|pay|paid|chq|cheque|micr|cts|clg|emi|cash|bank|hdfc|sbi|icici|axis|kotak|salary|rent|payment from phone|x+\d*|na|null|ref|no|int|interest|charges)$/i;

export const modeOf = (text) => MODES.find(([, re]) => re.test(text))?.[0] ?? '';

/** A best guess at who the other side was. */
export function partyOf(text) {
  if (!/\b(upi|imps|neft|rtgs|nach|ach|pos|chq|cheque|micr)\b/i.test(text)) return '';
  for (const raw of text.split(/[-/:*]|\s{2,}/)) {
    const s = raw.trim().split(' ').filter((w) => !NOISE.test(w) && !/\d/.test(w) && !/^x{4,}/i.test(w)).join(' ').trim();
    if (s.length < 3 || /@/.test(raw) || /^[A-Z]{4}0/.test(raw.trim()) || !/[aeiou]/i.test(s) && s.length < 5 && !/ /.test(s)) continue;
    return s;
  }
  return '';
}
