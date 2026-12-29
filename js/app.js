import { toCsv, toTally, toXlsx } from './export.js';
import { check, joinStatements, modeOf, parseStatement, partyOf, readMoney } from './parse.js';
import { readPdf } from './read.js';

const $ = (id) => document.getElementById(id);
let files = [], st = null, onlyBad = false, shown = 0, view = [], pdfjs;

const money = (p) => (p < 0 ? '−' : '') + (Math.floor(Math.abs(p) / 100)).toLocaleString('en-IN') + '.' + String(Math.abs(p) % 100).padStart(2, '0');
const nice = (iso) => new Date(iso + 'T00:00:00Z').toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });
const plural = (n, one, many = one + 's') => `${n.toLocaleString('en-IN')} ${n === 1 ? one : many}`;

async function library() {
  if (!pdfjs) { pdfjs = await import('../vendor/pdfjs/pdf.min.mjs'); pdfjs.GlobalWorkerOptions.workerSrc = new URL('../vendor/pdfjs/pdf.worker.min.mjs', import.meta.url).href; }
  return pdfjs;
}

function ask(name, wrong) {
  $('lock-name').textContent = name; $('pass').value = '';
  $('lock-hint').classList.toggle('wrong', wrong);
  if (wrong) $('lock-hint').textContent = 'That password did not open it. Check capital letters and the date format.';
  const d = $('lock'); d.returnValue = ''; d.showModal(); $('pass').focus();
  return new Promise((ok) => d.addEventListener('close', () => ok(d.returnValue === 'yes' ? $('pass').value : null), { once: true }));
}

async function add(list) {
  const pdfs = [...list], problems = [], before = document.body.dataset.state;
  if (!pdfs.length || before === 'busy') return;
  document.body.dataset.state = 'busy'; $('problem').textContent = '';
  const label = $('drop').querySelector('b'), old = label.textContent;
  for (const f of pdfs) {
    label.textContent = `Reading ${f.name}`;
    try {
      const bytes = new Uint8Array(await f.arrayBuffer());
      if (!new TextDecoder('latin1').decode(bytes.subarray(0, 1024)).includes('%PDF')) { problems.push(`${f.name} is not a PDF.`); continue; }
      const s = parseStatement(await readPdf(await library(), bytes, (wrong) => ask(f.name, wrong)));
      if (s.problem === 'scan') problems.push(`${f.name} is a scan or photo, so there is no text to read. Download the PDF from net banking instead.`);
      else if (s.problem) problems.push(`No table of transactions was found in ${f.name}. It needs headings such as Date, Debit, Credit and Balance.`);
      else if (files.length && files[0].account && s.account && files[0].account !== s.account) problems.push(`${f.name} is for the account ending ${s.account}, not ${files[0].account}. Convert each account separately.`);
      else files.push({ ...s, name: f.name });
    } catch (e) {
      if (e?.name === 'PasswordException' || e?.message === 'cancelled') problems.push(`${f.name} was skipped because it is locked.`);
      else { console.error(e); problems.push(`${f.name} could not be opened. The file may be damaged.`); }
    }
  }
  label.textContent = old;
  if (files.length) { st = joinStatements(files); document.body.dataset.state = 'work'; onlyBad = false; $('find').value = ''; modes(); draw(problems); if (before !== 'work') scrollTo(0, 0); }
  else { document.body.dataset.state = 'empty'; $('problem').textContent = problems.join('\n'); }
}

function verdict(problems) {
  const n = st.rows.length, bad = st.bad, none = st.unchecked === n;
  $('proof').className = bad || none ? 'bad' : '';
  $('proof').querySelector('use').setAttribute('href', bad || none ? '#i-bad' : '#i-ok');
  const good = n - st.unchecked - bad;
  $('verdict').textContent = none ? 'There is no balance to check against' : bad ? `${plural(bad, 'row does', 'rows do')} not add up` : good === n ? `All ${plural(n, 'row')} add up` : `${good.toLocaleString('en-IN')} of ${plural(n, 'row')} add up`;
  const who = [st.bank, st.account && `account ending ${st.account}`].filter(Boolean).join(', ').replace(/^a/, 'A');
  $('detail').textContent = `${who ? who + '. ' : ''}${nice(st.rows[0].date)} to ${nice(st.rows.at(-1).date)}.${!bad && !none && st.unchecked === 1 && st.rows[0].ok === null ? ' The first row has no earlier balance to check against, so compare it with your PDF.' : !bad && !none && st.unchecked ? ` ${st.unchecked} could not be checked.` : ''}${bad ? ' Compare the marked rows with your PDF and correct them here.' : ''}`;
  $('show-bad').hidden = !bad && !onlyBad; $('show-bad').textContent = onlyBad ? 'Show all rows' : 'Show them';
  $('s-open').textContent = st.opening === null ? 'Not shown' : money(st.opening); $('s-in').textContent = money(st.credit); $('s-out').textContent = money(st.debit); $('s-end').textContent = st.end === null ? 'Not shown' : money(st.end);
  if (problems) {
    const notes = [...problems, ...(st.repeated ? [`${plural(st.repeated, 'row')} appeared in more than one file and ${st.repeated === 1 ? 'was' : 'were'} kept once.`] : []), ...st.gaps.map((g) => `Something is missing between ${nice(g.after)} and ${nice(g.before)}: the balance jumps by ${money(Math.abs(g.by))}. Add the statement for those days.`)];
    $('notes').replaceChildren(...notes.map((t) => Object.assign(document.createElement('p'), { textContent: t })));
  }
}

function modes() {
  const seen = [...new Set(st.rows.map((r) => modeOf(r.text)).filter(Boolean))].sort();
  $('mode').replaceChildren(new Option('All types', ''), ...seen.map((m) => new Option(m, m)));
}

function draw(problems) {
  verdict(problems);
  const q = $('find').value.trim().toLowerCase(), digits = q.replace(/[,\s₹]/g, ''), m = $('mode').value;
  view = st.rows.filter((r) => (!onlyBad || r.ok === false) && (!m || modeOf(r.text) === m) && (!q || `${r.text} ${r.ref} ${nice(r.date)} ${r.date}`.toLowerCase().includes(q) || (/^\d+(\.\d*)?$/.test(digits) && [r.debit, r.credit].some((v) => v && (v / 100).toFixed(2).startsWith(digits)))));
  const part = view.length !== st.rows.length;
  $('count').textContent = part ? `${plural(view.length, 'row')}: ${money(view.reduce((s, r) => s + r.debit, 0))} out, ${money(view.reduce((s, r) => s + r.credit, 0))} in` : '';
  $('none').hidden = !!view.length; $('rows').replaceChildren(); shown = 0; more();
}

const icon = (n) => `<svg aria-hidden="true"><use href="#i-${n}"/></svg>`;
function line(r) {
  const tr = document.createElement('tr'); tr.row = r;
  const td = (text, cls, field, label) => { const c = tr.insertCell(); c.textContent = text; if (cls) c.className = cls; if (field) { c.contentEditable = 'plaintext-only'; if (c.contentEditable !== 'plaintext-only') c.contentEditable = 'true'; c.dataset.f = field; c.setAttribute('aria-label', label); c.spellcheck = false; } return c; };
  td(nice(r.date)); td(r.text, '', 'text', 'Description'); td(partyOf(r.text)); td(modeOf(r.text));
  td(r.debit ? money(r.debit) : '', 'n', 'debit', 'Debit'); td(r.credit ? money(r.credit) : '', 'n', 'credit', 'Credit'); td(r.balance === null ? '' : money(r.balance), 'n', 'balance', 'Balance'); td('');
  mark(tr); return tr;
}
function mark(tr) {
  const { ok } = tr.row, c = tr.lastChild;
  tr.className = ok === false ? 'no' : ''; c.innerHTML = ok === null ? '<span class="sr">Not checked</span>' : icon(ok ? 'ok' : 'bad') + `<span class="sr">${ok ? 'Adds up' : 'Does not add up'}</span>`; c.title = ok === false ? 'Previous balance and this amount do not give this balance' : '';
}
function more() { $('rows').append(...view.slice(shown, (shown += 200)).map(line)); }
new IntersectionObserver((e) => e[0].isIntersecting && shown < view.length && more(), { rootMargin: '800px' }).observe($('more'));

function edit(cell) {
  const r = cell.parentNode.row, f = cell.dataset.f, text = cell.textContent.trim().replace(/\s+/g, ' ');
  if (f === 'text') { if (text !== r.text) { r.text = text; cell.parentNode.cells[2].textContent = partyOf(text); cell.parentNode.cells[3].textContent = modeOf(text); } return; }
  const typed = text.replace('−', '-'), v = typed ? readMoney(/\.\d\d/.test(typed) ? typed : /\.\d$/.test(typed) ? typed + '0' : typed.replace(/(\d)(?!.*\d)/, '$1.00')) : null;
  if (typed && !v) { toast('Type an amount like 1,250.00'); }
  else {
    const p = v ? (f === 'balance' && v.side === 'dr' ? -v.paise : v.paise) : f === 'balance' ? null : 0;
    if (p !== r[f]) {
      r[f] = p; delete r.guessed;
      const c = check(st.rows, st.printed, true);
      Object.assign(st, { rows: c.rows, opening: c.opening, debit: c.debit, credit: c.credit, end: c.end, bad: c.bad, unchecked: c.unchecked });
      for (const tr of $('rows').rows) { for (const k of ['debit', 'credit', 'balance']) { const q = tr.querySelector(`[data-f=${k}]`); q.textContent = tr.row[k] ? money(tr.row[k]) : k === 'balance' && tr.row[k] === 0 ? '0.00' : ''; } mark(tr); }
      verdict();
    }
  }
  cell.textContent = r[f] === null || (f !== 'balance' && !r[f]) ? '' : money(r[f]);
}

function save(data, ext, type) {
  const name = [st.bank || 'Statement', st.account, st.rows[0].date, 'to', st.rows.at(-1).date].filter(Boolean).join(' ') + '.' + ext, a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([data], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  toast(st.bad ? `Saved, with ${plural(st.bad, 'row')} that ${st.bad === 1 ? 'does' : 'do'} not add up` : `Saved ${plural(st.rows.length, 'row')}`);
}
let timer;
function toast(t) { $('toast').textContent = t; $('toast').classList.add('on'); clearTimeout(timer); timer = setTimeout(() => $('toast').classList.remove('on'), 3500); }

for (const b of document.querySelectorAll('[data-close]')) b.onclick = () => b.closest('dialog').close('no');
$('drop').onclick = $('again').onclick = () => $('file').click();
$('file').onchange = async (e) => { const l = [...e.target.files]; e.target.value = ''; await add(l); };
$('demo').onclick = async () => { const b = await (await fetch('test/fixtures/wrapped-below.pdf')).blob(); add([new File([b], 'Made-up statement.pdf')]); };
$('clear').onclick = () => { files = []; st = null; document.body.dataset.state = 'empty'; $('rows').replaceChildren(); $('problem').textContent = ''; };
$('find').oninput = $('mode').onchange = () => draw();
$('show-bad').onclick = () => { onlyBad = !onlyBad; $('find').value = ''; $('mode').value = ''; draw(); };
$('x-xlsx').onclick = () => save(toXlsx(st), 'xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
$('x-csv').onclick = () => save(toCsv(st.rows), 'csv', 'text/csv');
$('x-tally').onclick = () => { $('t-bank').value ||= st.bank || 'Bank'; $('tally').returnValue = ''; $('tally').showModal(); };
$('tally').addEventListener('close', () => { if ($('tally').returnValue === 'yes') save(toTally(st.rows, $('t-bank').value.trim(), $('t-other').value.trim()), 'xml', 'application/xml'); });
$('rows').addEventListener('focusout', (e) => e.target.dataset?.f && edit(e.target));
$('rows').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); } if (e.key === 'Escape') { const r = e.target.parentNode.row, f = e.target.dataset.f; e.target.textContent = f === 'text' ? r.text : r[f] === null || (f !== 'balance' && !r[f]) ? '' : money(r[f]); e.target.blur(); } });
let depth = 0;
const has = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
addEventListener('dragenter', (e) => { if (has(e)) { depth++; document.body.classList.add('over'); } });
addEventListener('dragleave', (e) => { if (has(e) && --depth <= 0) { depth = 0; document.body.classList.remove('over'); } });
addEventListener('dragover', (e) => has(e) && e.preventDefault());
addEventListener('drop', (e) => { if (!has(e)) return; e.preventDefault(); depth = 0; document.body.classList.remove('over'); add(e.dataTransfer.files); });
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js');
