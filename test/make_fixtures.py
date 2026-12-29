"""Made-up statements in eight layouts, with the right answers beside them. No real data.
Run: uv run --with reportlab --with pypdf --with cryptography --with pillow test/make_fixtures.py"""
import json, os, random, datetime as dt
from reportlab.pdfgen import canvas
from reportlab.pdfbase.pdfmetrics import stringWidth
from pypdf import PdfReader, PdfWriter

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "fixtures")
PEOPLE = ["RAVI KUMAR", "MEERA STORES", "TIFFIN EXPRESS", "S K TRADERS", "ANITA DESAI", "HIGHWAY FUELS", "QUIKPAY", "LAKSHMI TEXTILES", "NOVA ENGINEERING PVT LTD", "RAILBOOK"]
R = random.Random(42)

def money(p):  # Indian grouping: 12,34,567.89
    s, r = str(abs(p) // 100), ""
    if len(s) > 3:
        h, t = s[:-3], s[-3:]
        while len(h) > 2: t, h = h[-2:] + "," + t, h[:-2]
        s = h + "," + t
    return f"{s}.{abs(p) % 100:02d}"

def narration():
    n, ref = R.choice(PEOPLE), "".join(R.choice("0123456789") for _ in range(12))
    return R.choice([
        f"UPI-{n}-{n.split()[0].lower()}@okaxis-UTIB0000123-{ref}-PAYMENT FROM PHONE",
        f"UPI/DR/{ref}/{n}/HDFC/pay{ref[:5]}/Invoice 450.00 May",
        f"NEFT CR-SBIN0001234-{n}-SALARY-{ref}", f"IMPS-{ref}-{n}-HDFC-XXXXXXXX1234-RENT",
        f"ATM WDL ATM CASH {ref[:4]} MG ROAD BANGALORE", f"POS 416021XXXXXX1234 {n}", "INTEREST PAID", "SMS CHARGES 2024 QTR 1", f"CHQ PAID-MICR CTS-{n}",
        f"NACH DR {n} EMI {ref} 05 07 2024", "BY CASH"])

def rows(n, opening, start=dt.date(2024, 4, 1), negative=False):
    bal, day, out = opening, start, []
    for _ in range(n):
        day += dt.timedelta(days=R.choice([0, 0, 1, 1, 2, 3]))
        amt = R.choice([R.randrange(100, 99999), R.randrange(100000, 9999999), R.randrange(100, 200000) * 100])
        credit = R.random() < .42 or (not negative and bal - amt < 0)
        bal += amt if credit else -amt
        out.append(dict(date=day.isoformat(), text=narration(), ref="".join(R.choice("0123456789") for _ in range(12)) if R.random() < .7 else "", debit=0 if credit else amt, credit=amt if credit else 0, balance=bal))
    return out

def wrap(text, width, font, size):
    lines, cur = [], ""
    for word in text.split(" "):
        while stringWidth(word, font, size) > width:  # banks cut long references anywhere
            k = len(word)
            while stringWidth((cur + " " if cur else "") + word[:k], font, size) > width and k > 1: k -= 1
            lines.append((cur + " " if cur else "") + word[:k]); cur, word = "", word[k:]
        t = (cur + " " + word).strip()
        if stringWidth(t, font, size) <= width: cur = t
        else: lines.append(cur); cur = word
    return lines + ([cur] if cur else [])

class Doc:
    def __init__(self, name, w=595, h=842, font="Helvetica", size=8):
        self.path = f"{OUT}/{name}.pdf"; self.c = canvas.Canvas(self.path, (w, h), invariant=1)
        self.w, self.h, self.font, self.size, self.y, self.page = w, h, font, size, 40, 1
        self.stamp()
    def stamp(self): self.c.setFont('Helvetica-Bold', 7); self.c.drawString(12, self.h - 16, 'SPECIMEN: MADE-UP DATA FOR TESTING, NOT A BANK RECORD'); self.c.setFont(self.font, self.size)
    def text(self, x, s, align="l", y=None, bold=False):
        f = self.font + ("-Bold" if bold else ""); self.c.setFont(f, self.size); y = self.h - (y if y is not None else self.y)
        {"l": self.c.drawString, "r": self.c.drawRightString, "c": self.c.drawCentredString}[align](x, y, s)
    def next(self): self.c.showPage(); self.page += 1; self.y = 40; self.stamp()
    def save(self): self.c.save()

def truth(name, rs, **more): json.dump(dict(rows=rs, **more), open(f"{OUT}/{name}.json", "w"), indent=0)
D = dt.date.fromisoformat

def hdfc_like():
    d, rs = Doc("wrapped-below"), rows(95, 5234510)
    def head():
        d.text(30, "Page No .: %d" % d.page); d.text(330, "Account Branch : MG ROAD"); d.y += 12
        d.text(30, "MS ASHA RAO"); d.text(330, "Account No : 50100012345678   OTHER"); d.y += 12
        d.text(330, "RTGS/NEFT IFSC : EXMP0000123  MICR : 560240002"); d.y += 12
        d.text(30, "From : 01/04/2024 To : 30/09/2024"); d.y += 24
        for x, s in [(47, "Date"), (165, "Narration"), (312, "Chq./Ref.No."), (377, "Value Dt"), (432, "Withdrawal Amt."), (495, "Deposit Amt."), (555, "Closing Balance")]: d.text(x, s, "c")
        d.y += 14
    def foot():
        d.text(30, "EXAMPLE BANK LIMITED", y=790); d.text(30, "*Closing balance includes funds earmarked for hold and uncleared funds", y=800); d.text(30, "Registered Office Address: 1 Example Road, Mumbai 400000", y=810)
    head()
    for r in rs:
        ls = wrap(r["text"], 200, d.font, d.size)
        if d.y + 10 > 770: foot(); d.next(); head()
        s = D(r["date"]).strftime("%d/%m/%y"); d.text(33, s); d.text(280, r["ref"].zfill(16) if r["ref"] else ""); d.text(362, s)
        if r["debit"]: d.text(462, money(r["debit"]), "r")
        if r["credit"]: d.text(522, money(r["credit"]), "r")
        d.text(585, money(r["balance"]), "r")
        for i, l in enumerate(ls):
            if d.y > 775: foot(); d.next(); head()   # a narration can run over the page break
            d.text(70, l); d.y += 10
        d.y += 3
    d.y += 12; d.text(30, "STATEMENT SUMMARY :-"); d.y += 12
    d.text(30, "Opening Balance"); d.text(150, "Dr Count"); d.text(220, "Cr Count"); d.text(300, "Debits"); d.text(400, "Credits"); d.text(500, "Closing Bal"); d.y += 12
    d.text(30, "52,345.10"); d.text(300, money(sum(r["debit"] for r in rs))); d.text(400, money(sum(r["credit"] for r in rs))); d.text(500, money(rs[-1]["balance"]))
    foot(); d.save(); truth("wrapped-below", rs, bank="", account="5678")

def sbi_like():
    d, rs = Doc("split-dates", size=9), rows(70, 100000)
    for s in ["Account Name : Mr. VIKRAM SHAH", "Account Number : 00000031234567890", "IFS Code : SBIN0004321", "Balance as on 1 Apr 2024 : 1,000.00", "Account Statement from 1 Apr 2024 to 30 Sep 2024"]: d.text(40, s); d.y += 13
    d.y += 12
    for x, a, b in [(40, "Txn Date", ""), (90, "Value", "Date"), (140, "Description", ""), (290, "Ref No./Cheque", "No."), (420, "Debit", ""), (480, "Credit", ""), (545, "Balance", "")]: d.text(x, a, bold=True); d.text(x, b, y=d.y + 11, bold=True)
    d.y += 28
    for r in rs:
        ls = wrap(r["text"], 140, d.font, d.size); day = D(r["date"]); n = max(2, len(ls))
        if d.y + n * 11 > 800: d.next()
        for x in (40, 90): d.text(x, f"{day.day} {day:%b}"); d.text(x, str(day.year), y=d.y + 11)
        d.text(290, r["ref"])
        for i, l in enumerate(ls): d.text(140, l, y=d.y + i * 11)
        if r["debit"]: d.text(455, money(r["debit"]), "r")
        if r["credit"]: d.text(515, money(r["credit"]), "r")
        d.text(585, money(r["balance"]), "r"); d.y += n * 11 + 6
    d.y += 10; d.text(40, "Please do not share your ATM, Debit/Credit card number, PIN and OTP with anyone over mail, SMS, phone call or any other media.")
    d.y += 12; d.text(40, "**This is a computer generated statement and does not require a signature."); d.save(); truth("split-dates", rs, bank="State Bank of India", account="7890")

def icici_like():
    d, rs = Doc("centred-rows", 842, 595), rows(60, 25000000)
    def head():
        for x, a, b in [(40, "S No.", ""), (85, "Value Date", ""), (145, "Transaction", "Date"), (215, "Cheque", "Number"), (400, "Transaction Remarks", ""), (600, "Withdrawal Amount", "(INR )"), (690, "Deposit Amount", "(INR )"), (780, "Balance (INR )", "")]: d.text(x, a, "c", bold=True); d.text(x, b, "c", y=d.y + 10, bold=True)
        d.y += 28
    d.text(30, "DETAILED STATEMENT", bold=True); d.y += 14; d.text(30, "Transactions List - ANIL MEHTA (INR) - 000401234567"); d.y += 20; head()
    for k, r in enumerate(rs):
        ls = wrap(r["text"], 170, d.font, d.size); n = len(ls)
        if d.y + n * 10 > 560: d.text(420, f"Page {d.page} of 9", "c", y=580); d.next(); head()
        mid = d.y + (n - 1) * 5; s = D(r["date"]).strftime("%d/%m/%Y")
        for i, l in enumerate(ls): d.text(310, l, y=d.y + i * 10)
        d.text(40, str(k + 1), "c", y=mid); d.text(85, s, "c", y=mid); d.text(145, s, "c", y=mid); d.text(215, r["ref"][:6] or "-", "c", y=mid)
        d.text(640, money(r["debit"]), "r", y=mid); d.text(730, money(r["credit"]), "r", y=mid); d.text(815, money(r["balance"]), "r", y=mid)
        d.y += n * 10 + 7
    d.y += 14; d.text(30, "Legends Used in Account Statement"); d.y += 12; d.text(30, "UPI - Unified Payments Interface   INF - Internet fund transfer"); d.save()
    for r in rs: r["ref"] = r["ref"][:6]
    truth("centred-rows", rs, account="4567")

def axis_like():
    d, rs = Doc("opening-row", size=7.5), rows(50, 777700)
    d.text(30, "Statement of Account No - 912010012345678 for the period (From : 01-04-2024 To : 31-08-2024)"); d.y += 12; d.text(30, "IFSC Code :UTIB0000456"); d.y += 24
    for x, s, a in [(30, "Tran Date", "l"), (85, "Chq No", "l"), (150, "Particulars", "l"), (415, "Debit", "r"), (475, "Credit", "r"), (545, "Balance", "r"), (555, "Init. Br", "l")]: d.text(x, s, a, bold=True)
    d.y += 14; d.text(150, "OPENING BALANCE"); d.text(545, money(777700), "r"); d.y += 14
    for r in rs:
        ls = wrap(r["text"], 170, d.font, d.size)
        if d.y + len(ls) * 9 > 800: d.next()
        d.text(30, D(r["date"]).strftime("%d-%m-%Y")); d.text(85, r["ref"][:8])
        if r["debit"]: d.text(415, money(r["debit"]), "r")
        if r["credit"]: d.text(475, money(r["credit"]), "r")
        d.text(545, money(r["balance"]), "r"); d.text(560, "248")
        for l in ls: d.text(150, l); d.y += 9
        d.y += 4
    d.text(150, "TRANSACTION TOTAL"); d.text(415, money(sum(r["debit"] for r in rs)), "r"); d.text(475, money(sum(r["credit"] for r in rs)), "r"); d.y += 12
    d.text(150, "CLOSING BALANCE"); d.text(545, money(rs[-1]["balance"]), "r"); d.save()
    for r in rs: r["ref"] = r["ref"][:8]
    truth("opening-row", rs, bank="Axis Bank", account="5678")

def kotak_like():
    d, rs = Doc("one-amount-column"), rows(55, 4500050)
    d.text(30, "KOTAK MAHINDRA BANK   Cust. Reln. No. 12345   Account No. 4411234567   IFSC KKBK0008066"); d.y += 26
    for x, a, b, al in [(30, "Date", "", "l"), (90, "Narration", "", "l"), (300, "Chq/Ref No", "", "l"), (470, "Withdrawal (Dr)/", "Deposit (Cr)", "r"), (570, "Balance", "", "r")]: d.text(x, a, al, bold=True); d.text(x, b, al, y=d.y + 10, bold=True)
    d.y += 26
    for r in rs:
        ls = wrap(r["text"], 195, d.font, d.size)
        if d.y + len(ls) * 10 > 800: d.next()
        d.text(30, D(r["date"]).strftime("%d-%m-%Y")); d.text(300, r["ref"])
        d.text(470, money(r["debit"] or r["credit"]) + ("(Dr)" if r["debit"] else "(Cr)"), "r"); d.text(570, money(r["balance"]) + "(Cr)", "r")
        for l in ls: d.text(90, l); d.y += 10
        d.y += 4
    d.save(); truth("one-amount-column", rs, bank="Kotak Mahindra Bank", account="4567")

def newest_first():
    d, rs = Doc("newest-first", font="Courier", size=7), rows(45, 300000)
    d.text(30, "PUNJAB NATIONAL BANK  Account Number: 0123000100456789  IFSC: PUNB0012300"); d.y += 24
    for x, s in [(30, "Transaction Date"), (110, "Instrument ID"), (190, "Amount"), (240, "Type"), (270, "Balance"), (350, "Remarks")]: d.text(x, s)
    d.y += 12
    for r in reversed(rs):
        ls = wrap(r["text"], 215, d.font, d.size)
        if d.y + len(ls) * 9 > 800: d.next()
        d.text(30, D(r["date"]).strftime("%d-%b-%Y")); d.text(110, r["ref"]); d.text(190, money(r["debit"] or r["credit"])); d.text(240, "DR" if r["debit"] else "CR"); d.text(270, money(r["balance"]) + " Cr.")
        for l in ls: d.text(350, l); d.y += 9
        d.y += 3
    d.save(); truth("newest-first", rs, bank="Punjab National Bank", account="6789")

def overdraft():
    d, rs = Doc("overdraft"), rows(40, -1500000, negative=True)
    d.text(30, "CANARA BANK  CC/OD Statement  A/c No 1234101001234  IFSC CNRB0001234"); d.y += 24
    for x, s, a in [(30, "Date", "l"), (90, "Particulars", "l"), (400, "Withdrawals", "r"), (480, "Deposits", "r"), (570, "Balance", "r")]: d.text(x, s, a, bold=True)
    d.y += 14; d.text(90, "Opening Balance"); d.text(570, money(-1500000) + "Dr", "r"); d.y += 14
    for r in rs:
        ls = wrap(r["text"], 200, d.font, d.size)
        if d.y + len(ls) * 10 > 800: d.next()
        d.text(30, D(r["date"]).strftime("%d %b %Y")); d.text(400, money(r["debit"]), "r"); d.text(480, money(r["credit"]), "r"); d.text(570, money(r["balance"]) + ("Dr" if r["balance"] < 0 else "Cr"), "r")
        for l in ls: d.text(90, l); d.y += 10
        d.y += 4
        r["ref"] = ""
    d.save(); truth("overdraft", rs, bank="Canara Bank", account="1234")

def others():
    r, w = PdfReader(f"{OUT}/opening-row.pdf"), PdfWriter()
    for p in r.pages: w.add_page(p)
    w.encrypt("ASHA0104", algorithm="AES-256"); w.write(f"{OUT}/locked.pdf")
    from PIL import Image
    d = Doc("scanned"); d.c = canvas.Canvas(d.path, (595, 842), invariant=1); Image.new("RGB", (200, 280), "#ddd").save("/tmp/_scan.png"); d.c.drawImage("/tmp/_scan.png", 0, 0, 595, 842); d.save(); os.remove("/tmp/_scan.png")
    d = Doc("letter"); [d.text(60, s, y=80 + i * 16) for i, s in enumerate(["Dear customer,", "Your account balance on 01/04/2024 was 12,345.00.", "Thank you for banking with us."])]; d.save()

os.makedirs(OUT, exist_ok=True)
for f in (hdfc_like, sbi_like, icici_like, axis_like, kotak_like, newest_first, overdraft, others): f()
