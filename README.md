# Bahi (बही)

**Bank statement PDF to Excel, checked to the paisa.** Free, open source, and your statement never leaves your device.

**Open it: https://ashrutarora.github.io/bahi/**

![A converted statement with the check result on top](docs/bahi.png)

Converters usually hand you a spreadsheet and leave you to find the mistakes. Bahi tests every row: the previous balance, plus the credit, minus the debit, must equal the new balance. It tells you how many rows pass and marks the ones that do not, so you know where to look.

## What it does

- Reads PDFs from net banking or email, including password-protected ones
- Joins several months, drops repeated rows, and tells you when a statement is missing in between
- Lets you correct any cell, and checks again straight away
- Guesses the payment type (UPI, NEFT, ATM and so on) and the other party's name
- Saves Excel with a monthly summary, CSV, or Payment and Receipt vouchers for Tally

There are no bank templates. It finds the heading row and works from the column names, so any statement with columns like Date, Debit, Credit and Balance should have a chance.

## Please read before relying on it

- **It has been tested on made-up statements only.** They copy seven common layouts. I had no real statements to test with, so a real one may well trip it up. The balance check is there to show you when that happens.
- **The check covers amounts, not words.** It cannot tell you that a date, description or reference is wrong.
- **The first row** can only be checked if the statement prints an opening balance.
- **The Tally file has not been tried in Tally.** It follows Tally's published format. Import into a copy of your company first. Both ledgers must already exist with the same names.
- **Scans and photos do not work.** There is no text in them to read.
- Amounts must show two decimals, and dates must be day first.

If a statement fails, please open an issue describing the column headings and layout. **Do not attach a real statement.**

## Privacy

The page has no server, analytics or account. The browser's content security policy blocks it from contacting any other site. After the first visit it also works offline.

## Run it or change it

```bash
npm start
```

Then open http://localhost:8080. There is nothing to install or build. `npm test` runs the tests with Node 22 or later.

| File | Job |
| --- | --- |
| `js/read.js` | Gets positioned text out of the PDF |
| `js/parse.js` | Finds the columns, builds the rows, checks the balance |
| `js/export.js` | Writes Excel, CSV and Tally XML |
| `test/make_fixtures.py` | Makes the pretend statements and their answers |

## Licence

MIT. It includes [PDF.js](https://mozilla.github.io/pdf.js/) (Apache 2.0) and the [Anek](https://github.com/EkType/Anek) typeface (SIL Open Font License). Bahi is not connected with any bank or with Tally.
