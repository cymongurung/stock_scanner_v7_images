"""Make promo-data.js (extra 25/35/45% discount info) from the discount Excel.
Needs:  pip install pandas openpyxl
Run:    python build_promo.py naya_calculation.xlsx
Put the new promo-data.js next to index.html in your repo."""
import sys, re, json, pathlib
import pandas as pd

src = sys.argv[1] if len(sys.argv) > 1 else "naya_calculation.xlsx"
df = pd.read_excel(src, dtype={"Item No.": str, "Barcode": str})

def z(v):  # digits only, no leading zeros - same rule the app uses for matching
    return "" if pd.isna(v) else re.sub(r"\D", "", str(v)).lstrip("0")

rows = []
for r in df.itertuples(index=False):
    d = dict(zip(df.columns, r))
    if pd.isna(d["percentage"]) or pd.isna(d["price"]) or pd.isna(d["final price"]):
        continue
    item, bc = z(d["Item No."]), z(d["Barcode"])
    if not item and not bc:
        continue
    rows.append([item, bc, int(round(float(d["percentage"]) * 100)),
                 round(float(d["price"]), 2), round(float(d["final price"]), 2)])

out = pathlib.Path(__file__).with_name("promo-data.js")
out.write_text("// Extra-discount data from " + pathlib.Path(src).name +
               "\n// row = [item no, barcode, extra discount %, price, price after discount]\n"
               "window.PROMO_ROWS=" + json.dumps(rows, separators=(",", ":")) + ";\n", encoding="utf-8")
print(f"{len(rows)} items -> {out.name} ({out.stat().st_size/1e3:.0f} KB)")
