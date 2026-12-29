import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as pdfjs from '../vendor/pdfjs/pdf.min.mjs';
import { readPdf } from '../js/read.js';
import { check, joinStatements, modeOf, parseStatement, partyOf, readDate, readMoney } from '../js/parse.js';

pdfjs.GlobalWorkerOptions.workerSrc = new URL('../vendor/pdfjs/pdf.worker.min.mjs', import.meta.url).href;
const file = async (n) => new Uint8Array(await readFile(new URL(`fixtures/${n}.pdf`, import.meta.url)));
const answer = async (n) => JSON.parse(await readFile(new URL(`fixtures/${n}.json`, import.meta.url)));
const parse = async (n, ask) => parseStatement(await readPdf(pdfjs, await file(n), ask));
const flat = (s) => s.replace(/\s/g, ''); // where a bank breaks a long word, a space is unavoidable

for (const name of ['wrapped-below', 'split-dates', 'centred-rows', 'opening-row', 'one-amount-column', 'newest-first', 'overdraft']) test(`reads every cell: ${name}`, async () => {
  const got = await parse(name), want = await answer(name);
  assert.equal(got.rows.length, want.rows.length, 'row count');
  want.rows.forEach((w, i) => {
    const g = got.rows[i];
    assert.deepEqual([g.date, g.debit, g.credit, g.balance, g.ok], [w.date, w.debit, w.credit, w.balance, i || ['opening-row', 'overdraft'].includes(name) ? true : null], `row ${i + 1}: ${w.text}`);
    assert.equal(flat(g.text), flat(w.text), `row ${i + 1}`);
    assert.equal(g.ref.replace(/^0+/, ''), w.ref.replace(/^0+/, ''), `row ${i + 1} ref`);
  });
  assert.equal(got.bad, 0);
  if (want.bank) assert.equal(got.bank, want.bank);
  assert.equal(got.account, want.account);
});

test('locked file: asks, says when wrong, then opens', async () => {
  const asked = [];
  const got = await parse('locked', async (wrong) => { asked.push(wrong); return wrong ? 'ASHA0104' : 'nope'; });
  assert.deepEqual(asked, [false, true]);
  assert.equal(got.rows.length, 50);
  await assert.rejects(parse('locked', async () => null));
});

test('a scan and a letter are told apart from a statement', async () => {
  assert.equal((await parse('scanned')).problem, 'scan');
  assert.equal((await parse('letter')).problem, 'none');
});

test('a wrong figure is caught, and only that row', () => {
  const rows = [[0, 500, 1500], [200, 0, 1300], [100, 0, 1200], [0, 50, 1250]].map(([debit, credit, balance], i) => ({ date: `2024-04-0${i + 1}`, text: '', debit, credit, balance }));
  rows[2].debit = 700;
  const r = check(rows, 1000);
  assert.deepEqual(r.rows.map((x) => x.ok), [true, true, false, true]);
  assert.equal(r.bad, 1);
});

test('a debit and credit in the wrong columns are put right by the balance', () => {
  const r = check([{ date: '2024-04-01', debit: 0, credit: 100, balance: 900 }, { date: '2024-04-02', debit: 50, credit: 0, balance: 950 }], 1000);
  assert.deepEqual(r.rows.map((x) => [x.debit, x.credit, x.ok]), [[100, 0, true], [0, 50, true]]);
});

test('joins files: drops the overlap and reports a missing month', async () => {
  const s = await parse('opening-row'), part = (a, b) => check(structuredClone(s.rows.slice(a, b)));
  const whole = joinStatements([part(20, 50), part(0, 25)]);
  assert.equal(whole.rows.length, 50); assert.equal(whole.repeated, 5); assert.equal(whole.gaps.length, 0);
  const holed = joinStatements([part(0, 20), part(30, 50)]);
  assert.equal(holed.gaps.length, 1); assert.equal(holed.rows[20].ok, null); assert.equal(check(holed.rows, holed.printed, true).bad, 0);
  assert.equal(joinStatements([part(0, 20), part(20, 50)]).rows[20].ok, true);
  assert.equal(holed.rows.length, 40);
  assert.equal(joinStatements([part(0, 50), part(0, 50)]).rows.length, 50);
});

test('money', () => {
  const m = (s) => { const v = readMoney(s); return v && [v.paise, v.side]; };
  assert.deepEqual([m('1,23,456.78'), m('0.50'), m('1,000.00Dr'), m('1,000.00 (Cr)'), m('-45.00'), m('(45.00)'), m('₹ 9.99'), m('45.00-')], [[12345678, ''], [50, ''], [100000, 'dr'], [100000, 'cr'], [4500, 'dr'], [4500, 'dr'], [999, ''], [4500, 'dr']]);
  for (const s of ['1234', '12.345', '1.2.3', 'A12.00', '01/04.24', '']) assert.equal(m(s), null, s);
});

test('dates', () => {
  const d = (s) => { const v = readDate(s); return v && [v.y, v.m, v.d]; };
  for (const s of ['05/07/24', '05-07-2024', '5 Jul 2024', '05-Jul-24', '05JUL2024', '2024-07-05', '05.07.2024', '5th July, 2024']) assert.deepEqual(d(s), [2024, 7, 5], s);
  assert.deepEqual(d('5 Jul'), [null, 7, 5]);
  for (const s of ['31/02/2024', '13/13/2024', '99/01/2024', 'hello', '5 apples']) assert.equal(d(s), null, s);
});

test('kind of payment and the other party', () => {
  for (const [t, mode, party] of [
    ['UPI-MEERA STORES-meera@okaxis-UTIB0000123-412345678901-PAYMENT FROM PHONE', 'UPI', 'MEERA STORES'],
    ['UPI/DR/412345678901/RAVI KUMAR/HDFC/pay41/UPI', 'UPI', 'RAVI KUMAR'],
    ['NEFT CR-SBIN0001234-NOVA ENGINEERING PVT LTD-SALARY-1234', 'NEFT', 'NOVA ENGINEERING PVT LTD'],
    ['IMPS-412345678901-ANITA DESAI-HDFC-XXXXXXXX1234-RENT', 'IMPS', 'ANITA DESAI'],
    ['POS 416021XXXXXX1234 TIFFIN EXPRESS', 'Card', 'TIFFIN EXPRESS'], ['ATM WDL ATM CASH 1234 MG ROAD', 'ATM', ''], ['INTEREST PAID', 'Interest', ''], ['SMS CHARGES 2024 QTR 1', 'Charges', ''], ['OPENING NOTE', '', ''],
  ]) assert.deepEqual([modeOf(t), partyOf(t)], [mode, party], t);
});
