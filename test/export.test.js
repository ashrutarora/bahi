import test from 'node:test';
import assert from 'node:assert/strict';
import { toCsv, toTally, toXlsx } from '../js/export.js';

const rows = [
  { date: '2024-04-01', text: '=HYPERLINK("x")', ref: '000123', debit: 12345678, credit: 0, balance: 100005, ok: true },
  { date: '2024-05-02', text: 'A & B <Traders>, "Pune"', ref: '', debit: 0, credit: 5, balance: 100010, ok: false },
];
const st = { rows, opening: 12445683, debit: 12345678, credit: 5, end: 100010, bad: 1, bank: 'HDFC Bank', account: '5678' };

test('CSV quotes, keeps leading zeros and disarms formulas', () => {
  const l = toCsv(rows).split('\r\n');
  assert.equal(l[1], `2024-04-01,"'=HYPERLINK(""x"")",000123,,,123456.78,,1000.05,Yes`);
  assert.equal(l[2], '2024-05-02,"A & B <Traders>, ""Pune""",,,,,0.05,1000.10,NO');
});

test('Tally vouchers balance and point the right way', () => {
  const x = toTally(rows, 'HDFC & Co', 'Suspense');
  assert.match(x, /VCHTYPE="Payment".*<DATE>20240401<\/DATE>.*<LEDGERNAME>Suspense<\/LEDGERNAME><ISDEEMEDPOSITIVE>Yes<\/ISDEEMEDPOSITIVE><AMOUNT>-123456.78<\/AMOUNT>.*<LEDGERNAME>HDFC &amp; Co<\/LEDGERNAME><ISDEEMEDPOSITIVE>No<\/ISDEEMEDPOSITIVE><AMOUNT>123456.78</);
  assert.match(x, /VCHTYPE="Receipt".*<LEDGERNAME>HDFC &amp; Co<\/LEDGERNAME><ISDEEMEDPOSITIVE>Yes<\/ISDEEMEDPOSITIVE><AMOUNT>-0.05</);
  const sum = [...x.matchAll(/<AMOUNT>(-?[\d.]+)/g)].reduce((s, m) => s + Math.round(m[1] * 100), 0);
  assert.equal(sum, 0);
  assert.ok(x.includes('A &amp; B &lt;Traders&gt;'));
});

test('Excel file is a zip with both sheets', () => {
  const b = toXlsx(st), t = new TextDecoder().decode(b);
  assert.equal(t.slice(0, 2), 'PK');
  assert.ok(t.includes('xl/worksheets/sheet2.xml') && t.includes('A &amp; B &lt;Traders&gt;') && t.includes('<v>45383</v>'));
});
