import { modeOf, partyOf } from './parse.js';

const enc = new TextEncoder();
const xml = (s) => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const rupees = (p) => (p < 0 ? '-' : '') + Math.floor(Math.abs(p) / 100) + '.' + String(Math.abs(p) % 100).padStart(2, '0');
const status = (r) => (r.ok ? 'Yes' : r.ok === false ? 'NO' : 'Not checked');

// ---------- CSV

export function toCsv(rows) {
  const cell = (v, text) => {
    let s = String(v);
    if (text && /^[=+\-@\t\r]/.test(s)) s = `'${s}`; // a description must never run as a formula
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const out = [['Date', 'Description', 'Reference', 'Type', 'Name (best guess)', 'Debit', 'Credit', 'Balance', 'Adds up'].join(',')];
  for (const r of rows) out.push([r.date, cell(r.text, 1), cell(r.ref, 1), modeOf(r.text), cell(partyOf(r.text), 1), r.debit ? rupees(r.debit) : '', r.credit ? rupees(r.credit) : '', r.balance === null ? '' : rupees(r.balance), status(r)].join(','));
  return '\ufeff' + out.join('\r\n') + '\r\n';
}

// ---------- Excel

const CRC = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n; });
const crc = (b) => { let c = -1; for (const v of b) c = CRC[(c ^ v) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };

/** A plain, uncompressed zip. */
function zip(files) {
  const parts = [], dir = []; let at = 0;
  for (const [name, text] of files) {
    const n = enc.encode(name), d = enc.encode(text), h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x800, true); h.setUint16(12, 0x5821, true);
    h.setUint32(14, crc(d), true); h.setUint32(18, d.length, true); h.setUint32(22, d.length, true); h.setUint16(26, n.length, true);
    parts.push(new Uint8Array(h.buffer), n, d);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); new Uint8Array(c.buffer).set(new Uint8Array(h.buffer, 4, 26), 6); c.setUint32(42, at, true);
    dir.push(new Uint8Array(c.buffer), n); at += 30 + n.length + d.length;
  }
  const size = dir.reduce((s, p) => s + p.length, 0), e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, size, true); e.setUint32(16, at, true);
  const all = [...parts, ...dir, new Uint8Array(e.buffer)], out = new Uint8Array(all.reduce((s, p) => s + p.length, 0));
  let o = 0; for (const p of all) { out.set(p, o); o += p.length; }
  return out;
}

const day = (iso) => Date.parse(iso + 'T00:00:00Z') / 864e5 + 25569;
const col = (i) => String.fromCharCode(65 + i);
const S = { head: 1, date: 2, money: 3, bad: 4, bold: 5, boldMoney: 6, wrap: 7 };
const cell = (r, i, v, s = 0) => v === '' || v === null || v === undefined ? '' : typeof v === 'object' ? `<c r="${col(i)}${r}" s="${s}"><f>${xml(v.f)}</f><v>${v.v}</v></c>` : typeof v === 'number' ? `<c r="${col(i)}${r}" s="${s}"><v>${v}</v></c>` : `<c r="${col(i)}${r}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${xml(v.slice(0, 32767))}</t></is></c>`;
const sheet = (widths, rows, extra = '', freeze = true) => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0">${freeze ? '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>' : ''}</sheetView></sheetViews><cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${rows.map((c, i) => `<row r="${i + 1}">${c.map((v, j) => (v ? cell(i + 1, j, v[0], v[1]) : '')).join('')}</row>`).join('')}</sheetData>${extra}</worksheet>`;

export function toXlsx(st) {
  const { rows } = st, n = rows.length + 1, head = (...a) => a.map((s) => [s, S.head]);
  const main = [head('Date', 'Description', 'Reference', 'Type', 'Name (best guess)', 'Debit', 'Credit', 'Balance', 'Adds up')];
  for (const r of rows) main.push([[day(r.date), S.date], [r.text, S.wrap], [r.ref], [modeOf(r.text)], [partyOf(r.text)], r.debit ? [r.debit / 100, S.money] : null, r.credit ? [r.credit / 100, S.money] : null, r.balance === null ? null : [r.balance / 100, S.money], [status(r), r.ok === false ? S.bad : 0]]);

  const months = new Map();
  for (const r of rows) { const k = r.date.slice(0, 7), m = months.get(k) ?? { d: 0, c: 0, n: 0, end: null }; m.d += r.debit; m.c += r.credit; m.n++; m.end = r.balance ?? m.end; months.set(k, m); }
  const sum = [[['Bank', S.bold], [st.bank || 'Not found']], [['Account ending', S.bold], [st.account || 'Not found']], [],
    [['Opening balance', S.bold], st.opening === null ? null : [st.opening / 100, S.money]],
    [['Total debit', S.bold], [{ f: `SUM(Transactions!F2:F${n})`, v: st.debit / 100 }, S.money]], [['Total credit', S.bold], [{ f: `SUM(Transactions!G2:G${n})`, v: st.credit / 100 }, S.money]],
    [['Closing balance', S.bold], st.end === null ? null : [st.end / 100, S.money]],
    [['Rows that do not add up', S.bold], [{ f: `COUNTIF(Transactions!I2:I${n},"NO")`, v: st.bad }, st.bad ? S.bad : 0]], [],
    head('Month', 'Debit', 'Credit', 'Closing balance', 'Transactions'),
    ...[...months].map(([k, m]) => [[new Date(k + '-01T00:00:00Z').toLocaleDateString('en-IN', { month: 'short', year: 'numeric', timeZone: 'UTC' })], [m.d / 100, S.money], [m.c / 100, S.money], m.end === null ? null : [m.end / 100, S.money], [m.n]])];

  const M = 'http://schemas.openxmlformats.org/', X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  return zip([
    ['[Content_Types].xml', `${X}<Types xmlns="${M}package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`],
    ['_rels/.rels', `${X}<Relationships xmlns="${M}package/2006/relationships"><Relationship Id="rId1" Type="${M}officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `${X}<workbook xmlns="${M}spreadsheetml/2006/main" xmlns:r="${M}officeDocument/2006/relationships"><sheets><sheet name="Transactions" sheetId="1" r:id="rId1"/><sheet name="Summary" sheetId="2" r:id="rId2"/></sheets><definedNames><definedName name="_xlnm._FilterDatabase" localSheetId="0" hidden="1">Transactions!$A$1:$I$${n}</definedName></definedNames></workbook>`],
    ['xl/_rels/workbook.xml.rels', `${X}<Relationships xmlns="${M}package/2006/relationships"><Relationship Id="rId1" Type="${M}officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${M}officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/><Relationship Id="rId3" Type="${M}officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml', `${X}<styleSheet xmlns="${M}spreadsheetml/2006/main"><numFmts count="2"><numFmt numFmtId="164" formatCode="dd\\-mmm\\-yyyy"/><numFmt numFmtId="165" formatCode="[&gt;=10000000]##\\,##\\,##\\,##0.00;[&gt;=100000]##\\,##\\,##0.00;#,##0.00"/></numFmts><fonts count="3"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFB3261E"/><name val="Calibri"/></font></fonts><fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFFD75E"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFBE3E1"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="8"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="0" fontId="2" fillId="3" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="165" fontId="1" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment wrapText="1" vertical="top"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`],
    ['xl/worksheets/sheet1.xml', sheet([12, 60, 20, 11, 26, 15, 15, 16, 12], main, `<autoFilter ref="A1:I${n}"/>`)],
    ['xl/worksheets/sheet2.xml', sheet([26, 18, 18, 18, 14], sum, '', false)],
  ]);
}

// ---------- Tally

/** Payment and Receipt vouchers. In Tally's XML a debit line is "deemed positive" with a negative amount. */
export function toTally(rows, bankLedger, otherLedger) {
  const line = (name, amount, debit) => `<ALLLEDGERENTRIES.LIST><LEDGERNAME>${xml(name)}</LEDGERNAME><ISDEEMEDPOSITIVE>${debit ? 'Yes' : 'No'}</ISDEEMEDPOSITIVE><AMOUNT>${debit ? '-' : ''}${rupees(amount)}</AMOUNT></ALLLEDGERENTRIES.LIST>`;
  const body = rows.filter((r) => r.debit || r.credit).map((r) => {
    const out = r.debit > 0, amt = r.debit || r.credit, type = out ? 'Payment' : 'Receipt';
    return `<TALLYMESSAGE><VOUCHER VCHTYPE="${type}" ACTION="Create" OBJVIEW="Accounting Voucher View"><DATE>${r.date.replace(/-/g, '')}</DATE><VOUCHERTYPENAME>${type}</VOUCHERTYPENAME><NARRATION>${xml([r.text, r.ref && `Ref ${r.ref}`].filter(Boolean).join(' | '))}</NARRATION><PERSISTEDVIEW>Accounting Voucher View</PERSISTEDVIEW>${line(out ? otherLedger : bankLedger, amt, true)}${line(out ? bankLedger : otherLedger, amt, false)}</VOUCHER></TALLYMESSAGE>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>\n<ENVELOPE><HEADER><VERSION>1</VERSION><TALLYREQUEST>Import</TALLYREQUEST><TYPE>Data</TYPE><ID>Vouchers</ID></HEADER><BODY><DESC></DESC><DATA>\n${body.join('\n')}\n</DATA></BODY></ENVELOPE>\n`;
}
