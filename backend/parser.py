"""
parser.py — CAMS PDF parser + AMFI enricher
This is your existing logic, untouched, just moved into its own module.
main.py calls parse_cams_pdf() and enrich_with_amfi() from here.
"""

import pdfplumber
import requests
import re
import time
from datetime import datetime


# ── AMFI ─────────────────────────────────────────────────────────────────────

MFAPI_BASE = "https://api.mfapi.in/mf"


def search_fund_amfi(fund_name: str):
    words = re.sub(r'\s+', ' ', fund_name.strip()).split()
    for n in [6, 5, 4, 3]:
        query = ' '.join(words[:n])
        try:
            res = requests.get(f"{MFAPI_BASE}/search", params={"q": query}, timeout=10)
            if res.status_code == 200:
                results = res.json()
                if results:
                    return results[0]
        except Exception:
            pass
        time.sleep(0.2)
    return None


def infer_category(fund_name: str) -> str:
    text = fund_name.lower()

    # Explicit fund-house overrides first (for funds whose names don't contain category keywords)
    if "mirae asset" in text and any(k in text for k in ["mid cap", "midcap", "emerging"]):
        return "Mid Cap"
    if "mirae asset" in text and any(k in text for k in ["large cap", "bluechip", "blue chip"]):
        return "Large Cap"
    if "tata small cap" in text:
        return "Small Cap"

    # Generic keyword matching
    if any(k in text for k in ["small cap", "smallcap"]):              return "Small Cap"
    elif any(k in text for k in ["mid cap", "midcap"]):                return "Mid Cap"
    elif any(k in text for k in ["large cap", "largecap", "bluechip", "blue chip"]): return "Large Cap"
    elif any(k in text for k in ["flexi cap", "flexicap", "multi cap", "multicap"]): return "Flexi/Multi Cap"
    elif any(k in text for k in ["elss", "tax saver", "tax saving"]):  return "ELSS (Tax Saving)"
    elif any(k in text for k in ["index", "nifty", "sensex", "bse"]):  return "Index Fund"
    elif any(k in text for k in ["liquid", "overnight", "money market"]): return "Liquid/Debt"
    elif any(k in text for k in ["debt", "bond", "gilt", "income"]):   return "Debt"
    elif any(k in text for k in ["hybrid", "balanced", "aggressive"]): return "Hybrid"
    elif any(k in text for k in ["international", "global", "nasdaq", "s&p"]): return "International"
    else:                                                                return "Unknown"


# ── CAMS PDF Parser ───────────────────────────────────────────────────────────

# CAMS transaction line format:
# 02-Sep-2021  Purchase  6,999.65  153.031  45.74  153.031
# date         type      amount    units    nav    balance_units

TXN_DATE_RE = re.compile(
    r'^(\d{2}-(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)-\d{4})'
)
FOLIO_RE    = re.compile(r'Folio\s*(?:No\.?|Number)?\s*:?\s*([A-Z0-9/\-]+)', re.IGNORECASE)
STAMP_RE    = re.compile(r'stamp\s*duty', re.IGNORECASE)
ALL_NUMS_RE = re.compile(r'([\d,]+\.\d+)')

TXN_KEYWORDS = [
    "purchase", "sip", "redemption", "switch in", "switch out",
    "dividend", "reinvestment", "systematic", "transfer"
]


def parse_cams_pdf(filepath: str, password: str = None) -> list:
    open_kwargs = {"password": password} if password else {}
    transactions = []
    current_fund  = None
    current_folio = None
    current_isin  = None

    with pdfplumber.open(filepath, **open_kwargs) as pdf:
        for page in pdf.pages:
            lines = (page.extract_text() or "").splitlines()

            for line in lines:
                line = line.strip()
                if not line:
                    continue

                # ── Fund name detection ───────────────────────────────────
                if (
                    "fund" in line.lower()
                    and not TXN_DATE_RE.match(line)
                    and len(line) > 20
                    and not line.lower().startswith("registrar")
                    and "folio" not in line.lower()
                    and not re.match(r'^[\d,\.\-]', line)
                ):
                    fc = re.sub(r'\s*\(.*?\)\s*$', '', line).strip()   # strip (plan info)
                    fc = re.sub(r'\s+ISIN.*$', '', fc).strip()          # strip ISIN suffix
                    fc = re.sub(r'[\s,\d\.]+$', '', fc).strip()         # strip trailing amounts
                    if len(fc) > 10:
                        current_fund = fc
                        current_isin = None

                # ── Folio detection ───────────────────────────────────────
                fm = FOLIO_RE.search(line)
                if fm:
                    current_folio = fm.group(1).rstrip('/')

                # ── ISIN detection ────────────────────────────────────────
                im = re.search(r'\b(INF\w{7,9})\b', line)
                if im:
                    current_isin = im.group(1)

                # ── Transaction line detection ────────────────────────────
                dm = TXN_DATE_RE.match(line)
                if not dm:
                    continue

                date_str = dm.group(1)
                rest = line[len(date_str):].strip()

                # Skip stamp duty / fee lines
                if STAMP_RE.search(rest):
                    continue

                # Detect transaction type
                txn_type = "Purchase"
                for kw in TXN_KEYWORDS:
                    if kw in rest.lower():
                        txn_type = kw.title()
                        break

                # Extract numbers in column order: amount, units, nav, balance
                raw_nums = ALL_NUMS_RE.findall(rest)
                nums = [float(n.replace(',', '')) for n in raw_nums]

                amount = nums[0] if len(nums) >= 1 else None
                units  = nums[1] if len(nums) >= 2 else None
                nav    = nums[2] if len(nums) >= 3 else None

                try:
                    dt = datetime.strptime(date_str, "%d-%b-%Y")
                except ValueError:
                    continue

                if current_fund and amount and amount > 0:
                    transactions.append({
                        "transaction_date": dt.strftime("%Y-%m-%d"),
                        "fund_name":        current_fund,
                        "folio":            current_folio or "",
                        "isin":             current_isin  or "",
                        "transaction_type": txn_type,
                        "amount_inr":       amount,
                        "nav":              nav,
                        "units":            units,
                    })

    return transactions


def enrich_with_amfi(transactions: list) -> list:
    """Add category + scheme_name to each transaction via AMFI API."""
    fund_cache = {}

    for txn in transactions:
        fund = txn["fund_name"]

        if fund not in fund_cache:
            result = search_fund_amfi(fund)
            scheme_name = result.get("schemeName", "") if result else ""
            fund_cache[fund] = {
                "category":    infer_category(fund + " " + scheme_name),
                "scheme_code": str(result.get("schemeCode", "")) if result else "",
                "scheme_name": scheme_name,
            }

        txn.update(fund_cache[fund])

    return transactions