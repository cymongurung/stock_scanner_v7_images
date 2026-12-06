"""Make fixture-data.js (where each item sits in the store) from the stock-take fixture Excel.
Needs:  pip install pandas openpyxl
Run:    python build_fixture.py stock_take_fixture.xlsx
Put the new fixture-data.js next to index.html in your repo.
Cost and retail-variance columns are NOT copied on purpose (the repo/site is public)."""
import sys, re, json, pathlib
import pandas as pd

src = sys.argv[1] if len(sys.argv) > 1 else "stock_take_fixture.xlsx"
df = pd.read_excel(src, dtype=str)

def z(v):  # digits only, no leading zeros - same rule the app uses for matching
    return "" if pd.isna(v) else re.sub(r"\D", "", str(v)).lstrip("0")

def num(v):
    try: return int(float(v))
    except Exception: return 0

merged, skipped = {}, 0
for _, r in df.iterrows():
    fx = "" if pd.isna(r.get("Fixtures")) else str(r["Fixtures"]).strip()
    item, bc = z(r.get("item code")), z(r.get("Barcode"))
    if not fx or (not item and not bc):          # no fixture, or junk row such as ################
        skipped += 1
        continue
    key = (item, bc)
    if key in merged:                             # same item twice: combine fixtures and units
        old = merged[key]
        old[2] = "; ".join(dict.fromkeys(old[2].split("; ") + [p.strip() for p in fx.split(";") if p.strip()]))
        old[3] += num(r.get("Scanned Units")); old[4] += num(r.get("Onhand Units"))
    else:
        merged[key] = [item, bc, "; ".join(p.strip() for p in fx.split(";") if p.strip()),
                       num(r.get("Scanned Units")), num(r.get("Onhand Units"))]
rows = list(merged.values())
out = pathlib.Path(__file__).with_name("fixture-data.js")
out.write_text("// Fixture locations from " + pathlib.Path(src).name +
               "\n// row = [item code, barcode, fixtures, scanned units, on-hand units]\n"
               "window.FIXTURE_ROWS=" + json.dumps(rows, separators=(",", ":")) + ";\n", encoding="utf-8")
print(f"{len(rows)} items with fixtures -> {out.name} ({out.stat().st_size/1e3:.0f} KB); skipped {skipped} rows (no fixture / junk)")
