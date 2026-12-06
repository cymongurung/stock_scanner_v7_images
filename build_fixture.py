"""Make fixture-data.js (where each item sits in the store) from the stock-take fixture Excel.
Needs:  pip install pandas openpyxl
Run:    python build_fixture.py stock_take_fixture_may.xlsx
Then upload the new fixture-data.js to your repo (it REPLACES the old one completely).
Works with both layouts seen so far: header on row 1, or after a totals row; the first sheet
that has a "Fixtures" column is used. Cost columns are never copied (the repo/site is public)."""
import sys, re, json, pathlib
import pandas as pd

src = sys.argv[1] if len(sys.argv) > 1 else "stock_take_fixture_may.xlsx"

def z(v):  # digits only, no leading zeros - same rule the app uses for matching
    return "" if pd.isna(v) else re.sub(r"\D", "", str(v)).lstrip("0")

def num(v):
    try: return int(float(v))
    except Exception: return 0

def load(path):
    xl = pd.ExcelFile(path)
    for sheet in xl.sheet_names:
        raw = xl.parse(sheet, header=None, dtype=str)
        for i in range(min(10, len(raw))):                      # find the header row
            cells = [str(c).strip().lower() for c in raw.iloc[i].tolist()]
            if "fixtures" in cells:
                df = raw.iloc[i + 1:].copy(); df.columns = cells
                return sheet, df
    raise SystemExit("Could not find a 'Fixtures' column in any sheet.")

def pick(df, *names):
    for n in names:
        if n in df.columns: return n
    raise SystemExit("Missing column, expected one of: " + ", ".join(names))

sheet, df = load(src)
c_item = pick(df, "item id", "item code"); c_bc = pick(df, "barcode"); c_fx = "fixtures"
c_sc = pick(df, "scanned units"); c_oh = pick(df, "onhandunits", "onhand units")

merged, skipped = {}, 0
for _, r in df.iterrows():
    fx = "" if pd.isna(r[c_fx]) else str(r[c_fx]).strip()
    item, bc = z(r[c_item]), z(r[c_bc])
    if not fx or (not item and not bc):          # no fixture, or junk row such as ################
        skipped += 1
        continue
    parts = [p.strip() for p in fx.split(";") if p.strip()]
    key = (item, bc)
    if key in merged:                             # same item twice: combine fixtures and units
        old = merged[key]
        old[2] = "; ".join(dict.fromkeys(old[2].split("; ") + parts))
        old[3] += num(r[c_sc]); old[4] += num(r[c_oh])
    else:
        merged[key] = [item, bc, "; ".join(parts), num(r[c_sc]), num(r[c_oh])]
rows = list(merged.values())
out = pathlib.Path(__file__).with_name("fixture-data.js")
out.write_text("// Fixture locations from " + pathlib.Path(src).name + " (sheet: " + sheet + ")"
               "\n// row = [item code, barcode, fixtures, scanned units, on-hand units]\n"
               "window.FIXTURE_ROWS=" + json.dumps(rows, separators=(",", ":")) + ";\n", encoding="utf-8")
print(f"sheet '{sheet}': {len(rows)} items with fixtures -> {out.name} ({out.stat().st_size/1e3:.0f} KB); skipped {skipped} rows (no fixture / junk)")
