"""Writes feed/prices.json: latest prices for the Stock Notifier universe.

Runs on GitHub Actions every 15 minutes during the trading day (see .github/workflows/prices.yml).
Every Stock Notifier app downloads this one file, so no app has to say which stocks its user owns.
Prices come from Yahoo Finance's public chart data and can be about 15 minutes behind.
"""
import json
import os
import time
import urllib.parse
import urllib.request
from datetime import datetime, timezone

UA = "Mozilla/5.0 (StockNotifier price job; +https://mrbossman14.github.io/Stock-Notifier/)"
OUT = os.path.join(os.path.dirname(__file__), "..", "feed", "prices.json")

# name people write -> Yahoo symbol
SYMBOLS = {
    # OMXS30 and popular Swedish names
    "ABB": "ABB.ST", "Alfa Laval": "ALFA.ST", "Assa Abloy B": "ASSA-B.ST", "AstraZeneca": "AZN.ST",
    "Atlas Copco A": "ATCO-A.ST", "Atlas Copco B": "ATCO-B.ST", "Boliden": "BOL.ST", "Electrolux B": "ELUX-B.ST",
    "Epiroc A": "EPI-A.ST", "EQT": "EQT.ST", "Ericsson B": "ERIC-B.ST", "Essity B": "ESSITY-B.ST",
    "Evolution": "EVO.ST", "Getinge B": "GETI-B.ST", "H&M B": "HM-B.ST", "Handelsbanken A": "SHB-A.ST",
    "Hexagon B": "HEXA-B.ST", "Investor A": "INVE-A.ST", "Investor B": "INVE-B.ST", "Industrivarden C": "INDU-C.ST",
    "Kinnevik B": "KINV-B.ST", "Lifco B": "LIFCO-B.ST", "Nibe B": "NIBE-B.ST", "Nordea": "NDA-SE.ST",
    "Saab B": "SAAB-B.ST", "Sandvik": "SAND.ST", "SCA B": "SCA-B.ST", "SEB A": "SEB-A.ST", "SKF B": "SKF-B.ST",
    "Sobi": "SOBI.ST", "Swedbank A": "SWED-A.ST", "Tele2 B": "TEL2-B.ST", "Telia": "TELIA.ST", "Volvo B": "VOLV-B.ST",
    "Volvo Car B": "VOLCAR-B.ST", "BioArctic B": "BIOA-B.ST", "Xvivo Perfusion": "XVIVO.ST", "Embracer B": "EMBRAC-B.ST",
    "Sinch": "SINCH.ST", "Avanza": "AZA.ST", "Nordnet": "SAVE.ST",
    # US mega caps
    "Apple": "AAPL", "Microsoft": "MSFT", "Nvidia": "NVDA", "Amazon": "AMZN", "Alphabet": "GOOGL",
    "Meta": "META", "Tesla": "TSLA", "Berkshire Hathaway B": "BRK-B",
    # indices
    "OMXS30": "^OMX", "S&P 500": "^GSPC",
}
# funds: looked up by name, because fund symbols are not human readable
FUNDS = ["Avanza Global", "Avanza Zero", "Länsförsäkringar Global Indexnära", "Spiltan Investmentbolag"]
FX = {"USD": "USDSEK=X", "EUR": "EURSEK=X", "NOK": "NOKSEK=X", "DKK": "DKKSEK=X", "GBP": "GBPSEK=X"}


def get_json(url):
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "application/json"})
    with urllib.request.urlopen(req, timeout=20) as r:
        return json.loads(r.read().decode("utf-8"))


def quote(symbol):
    url = "https://query1.finance.yahoo.com/v8/finance/chart/" + urllib.parse.quote(symbol) + "?range=5d&interval=1d"
    result = get_json(url)["chart"]["result"][0]
    meta = result["meta"]
    price = meta.get("regularMarketPrice")
    # previous close = the second-to-last daily close (the chart's own "previous close" is from before the 5 days)
    closes = [c for c in ((result.get("indicators") or {}).get("quote") or [{}])[0].get("close") or [] if c is not None]
    prev = closes[-2] if len(closes) >= 2 else (meta.get("previousClose") or meta.get("chartPreviousClose"))
    if price is None:
        return None
    return {
        "price": round(float(price), 4),
        "prevClose": round(float(prev), 4) if prev else None,
        "currency": meta.get("currency") or "",
        "time": datetime.fromtimestamp(meta.get("regularMarketTime") or time.time(), timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
    }


def find_fund(name):
    url = "https://query2.finance.yahoo.com/v1/finance/search?" + urllib.parse.urlencode({"q": name, "quotesCount": 5, "newsCount": 0})
    for q in get_json(url).get("quotes", []):
        if q.get("quoteType") in ("MUTUALFUND", "ETF") and q.get("symbol"):
            return q["symbol"]
    return None


def main():
    old = {}
    try:
        with open(OUT, encoding="utf-8") as f:
            old = json.load(f)
    except Exception:
        pass
    symbols = dict(SYMBOLS)
    for fund in FUNDS:
        sym = (old.get("symbols") or {}).get(fund)
        if not sym:
            try:
                sym = find_fund(fund)
            except Exception as e:
                print("search failed", fund, e)
        if sym:
            symbols[fund] = sym
        time.sleep(0.3)

    quotes, errors = {}, []
    for name, sym in symbols.items():
        try:
            q = quote(sym)
            if q:
                q["name"] = name
                quotes[sym] = q
        except Exception as e:
            errors.append(sym)
            if sym in (old.get("quotes") or {}):
                quotes[sym] = old["quotes"][sym]  # keep the last known price
        time.sleep(0.25)

    fx = dict(old.get("fx") or {})
    for cur, sym in FX.items():
        try:
            q = quote(sym)
            if q:
                fx[cur] = q["price"]
        except Exception:
            errors.append(sym)
        time.sleep(0.25)

    out = {
        "updated": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "note": "Prices from Yahoo Finance, may be about 15 minutes delayed. Funds update once a day.",
        "symbols": symbols,
        "quotes": quotes,
        "fx": fx,
        "errors": errors,
    }
    if not quotes:
        raise SystemExit("No prices fetched; keeping the old file.")
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, indent=1)
    print(len(quotes), "prices,", len(errors), "errors")


if __name__ == "__main__":
    main()
