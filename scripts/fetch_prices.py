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
CHARTS = os.path.join(os.path.dirname(__file__), "..", "feed", "charts.json")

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
    # stocks with recent analyst ratings (Stocks tab)
    "Clas Ohlson B": "CLAS-B.ST", "Truecaller B": "TRUE-B.ST", "NCAB Group": "NCAB.ST", "Verisure": "VSURE.ST", "Proact IT": "PACT.ST", "Systemair": "SYSR.ST", "Securitas B": "SECU-B.ST", "Hemnet": "HEM.ST", "Axfood": "AXFO.ST", "Camurus": "CAMX.ST", "SSAB A": "SSAB-A.ST", "Spotify": "SPOT", "Traton": "8TRA.ST", "Alimak Group": "ALIG.ST", "Fabege": "FABG.ST", "Catena": "CATE.ST", "Elekta B": "EKTA-B.ST", "Munters": "MTRS.ST", "Hansa Biopharma": "HNSA.ST", "Autoliv SDB": "ALIV-SDB.ST", "Wihlborgs": "WIHL.ST", "NP3": "NP3.ST", "Sagax B": "SAGA-B.ST", "Logistea B": "LOGI-B.ST", "Boozt": "BOOZT.ST", "Heba B": "HEBA-B.ST", "Ovzon": "OVZON.ST",
    "Asker Healthcare": "ASKER.ST", "Skistar B": "SKIS-B.ST", "Indutrade": "INDT.ST",
    # US mega caps
    "Apple": "AAPL", "Microsoft": "MSFT", "Nvidia": "NVDA", "Amazon": "AMZN", "Alphabet": "GOOGL",
    "Meta": "META", "Tesla": "TSLA", "Berkshire Hathaway B": "BRK-B",
    # indices
    "OMXS30": "^OMX", "S&P 500": "^GSPC",
}
# funds: looked up by name, because fund symbols are not human readable
FUNDS = ["Avanza Global", "Avanza Zero", "Länsförsäkringar Global Indexnära", "Spiltan Investmentbolag"]
# company website per name, for the small logo shown in the app (the site's own icon)
DOMAINS = {
    "ABB": "abb.com", "Alfa Laval": "alfalaval.com", "Assa Abloy B": "assaabloy.com", "AstraZeneca": "astrazeneca.com",
    "Atlas Copco A": "atlascopco.com", "Atlas Copco B": "atlascopco.com", "Boliden": "boliden.com",
    "Electrolux B": "electroluxgroup.com", "Epiroc A": "epiroc.com", "EQT": "eqtgroup.com", "Ericsson B": "ericsson.com",
    "Essity B": "essity.com", "Evolution": "evolution.com", "Getinge B": "getinge.com", "H&M B": "hm.com",
    "Handelsbanken A": "handelsbanken.se", "Hexagon B": "hexagon.com", "Investor A": "investorab.com",
    "Investor B": "investorab.com", "Industrivarden C": "industrivarden.se", "Kinnevik B": "kinnevik.com",
    "Lifco B": "lifco.se", "Nibe B": "nibe.com", "Nordea": "nordea.com", "Saab B": "saab.com", "Sandvik": "home.sandvik",
    "SCA B": "sca.com", "SEB A": "sebgroup.com", "SKF B": "skf.com", "Sobi": "sobi.com", "Swedbank A": "swedbank.se",
    "Tele2 B": "tele2.com", "Telia": "teliacompany.com", "Volvo B": "volvogroup.com", "Volvo Car B": "volvocars.com",
    "BioArctic B": "bioarctic.com", "Xvivo Perfusion": "xvivogroup.com", "Embracer B": "embracer.com",
    "Sinch": "sinch.com", "Avanza": "avanza.se", "Nordnet": "nordnet.se",
    "Clas Ohlson B": "clasohlson.com", "Truecaller B": "truecaller.com", "NCAB Group": "ncabgroup.com", "Verisure": "verisure.com", "Proact IT": "proact.eu", "Systemair": "systemair.com", "Securitas B": "securitas.com", "Hemnet": "hemnet.se", "Axfood": "axfood.se", "Camurus": "camurus.com", "SSAB A": "ssab.com", "Spotify": "spotify.com", "Traton": "traton.com", "Alimak Group": "alimakgroup.com", "Fabege": "fabege.se", "Catena": "catenafastigheter.se", "Elekta B": "elekta.com", "Munters": "munters.com", "Hansa Biopharma": "hansabiopharma.com", "Autoliv SDB": "autoliv.com", "Wihlborgs": "wihlborgs.se", "NP3": "np3fastigheter.se", "Sagax B": "sagax.se", "Logistea B": "logistea.se", "Boozt": "boozt.com", "Heba B": "hebafast.se", "Ovzon": "ovzon.com",
    "Asker Healthcare": "askerhealthcare.com", "Skistar B": "skistar.com", "Indutrade": "indutrade.com",
    "Apple": "apple.com", "Microsoft": "microsoft.com", "Nvidia": "nvidia.com", "Amazon": "amazon.com",
    "Alphabet": "google.com", "Meta": "meta.com", "Tesla": "tesla.com", "Berkshire Hathaway B": "berkshirehathaway.com",
    "Avanza Global": "avanza.se", "Avanza Zero": "avanza.se", "Länsförsäkringar Global Indexnära": "lansforsakringar.se",
    "Spiltan Investmentbolag": "spiltanfonder.se",
}
LOGOS = os.path.join(os.path.dirname(__file__), "..", "feed", "logos")
US = {"Spotify", "Apple", "Microsoft", "Nvidia", "Amazon", "Alphabet", "Meta", "Tesla", "Berkshire Hathaway B"}


def safe(symbol):
    return "".join(c if c.isalnum() or c == "-" else "_" for c in symbol)


def kind(name, symbol):
    if name in FUNDS:
        return "Swedish fund" if "Zero" in name or "Spiltan" in name else "Global fund"
    if name in US:
        return "Foreign stock"
    return "Swedish stock"


def fetch_logo(domain, path):
    """Download the site's icon once (64 px). Kept in the repo so apps never contact anyone else for it."""
    if os.path.exists(path):
        return True
    url = "https://www.google.com/s2/favicons?" + urllib.parse.urlencode({"domain": domain, "sz": 64})
    try:
        req = urllib.request.Request(url, headers={"User-Agent": UA})
        with urllib.request.urlopen(req, timeout=20) as r:
            data = r.read()
        if len(data) < 100 or not data.startswith(b"\x89PNG"):
            return False
        with open(path, "wb") as f:
            f.write(data)
        return True
    except Exception as e:
        print("logo failed", domain, e)
        return False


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


def series(symbol, rng, interval):
    """Closes from Yahoo's chart data as two lists: unix minutes and prices (gaps skipped)."""
    # "max" with daily steps: ask by dates, since range=max quietly switches to one point per quarter
    query = ("?period1=0&period2=" + str(int(time.time())) if rng == "max" else "?range=" + rng) + "&interval=" + interval
    url = "https://query1.finance.yahoo.com/v8/finance/chart/" + urllib.parse.quote(symbol) + query
    result = get_json(url)["chart"]["result"][0]
    ts = result.get("timestamp") or []
    closes = ((result.get("indicators") or {}).get("quote") or [{}])[0].get("close") or []
    t, c = [], []
    for a, b in zip(ts, closes):
        if b is None:
            continue
        t.append(int(a) // 60)
        c.append(float("%.6g" % b))
    return t, c


def thin(t, c, keep_days=400, every=5, old_years=5, old_every=20):
    """Keep every day for the last ~13 months, every 5th day back to 5 years, and every 20th day
    before that (enough for the 5-year and "10 years+" lines without a huge file)."""
    if not t:
        return t, c
    cut = t[-1] - keep_days * 1440
    old = t[-1] - old_years * 365 * 1440
    nt, nc = [], []
    for i, (a, b) in enumerate(zip(t, c)):
        if a >= cut or (a >= old and i % every == 0) or (a < old and i % old_every == 0):
            nt.append(a)
            nc.append(b)
    return nt, nc


def write_charts(symbols, old_charts):
    """feed/charts.json: price history for the graphs in the apps. Same file for everyone.
    intraday: last 5 trading days in 15-minute steps (Today and Week). daily: all the history there is (Month, Year, 5 years, 10 years+)."""
    now = datetime.now(timezone.utc)
    day = now.strftime("%Y-%m-%d")
    old_daily = old_charts.get("daily") or {}
    refresh_daily = old_charts.get("dailyDay") != day or now.hour >= 21 or not old_daily or old_charts.get("dailyRange") != "max-daily"
    intraday, daily = {}, {}
    all_syms = [s for s in symbols.values() if not s.startswith("^")] + list(FX.values())
    for sym in all_syms:
        try:
            if sym not in FX.values():
                t, c = series(sym, "5d", "15m")
                if t:
                    intraday[sym] = {"t": t, "c": c}
            time.sleep(0.2)
        except Exception as e:
            print("intraday failed", sym, e)
            if sym in (old_charts.get("intraday") or {}):
                intraday[sym] = old_charts["intraday"][sym]
        if refresh_daily or sym not in old_daily:
            try:
                t, c = thin(*series(sym, "max", "1d"))
                if t:
                    daily[sym] = {"t": t, "c": c}
                time.sleep(0.2)
            except Exception as e:
                print("daily failed", sym, e)
                if sym in old_daily:
                    daily[sym] = old_daily[sym]
        else:
            daily[sym] = old_daily[sym]
    out = {
        "updated": now.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "dailyDay": day if refresh_daily else old_charts.get("dailyDay", day),
        "dailyRange": "max-daily" if refresh_daily else old_charts.get("dailyRange", ""),
        "note": "Closing prices from Yahoo Finance (unix minutes, price). Approximate.",
        "fxSymbols": FX,
        "intraday": intraday,
        "daily": daily,
    }
    with open(CHARTS, "w", encoding="utf-8") as f:
        json.dump(out, f, separators=(",", ":"))
    print(len(intraday), "intraday,", len(daily), "daily series")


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

    os.makedirs(LOGOS, exist_ok=True)
    catalog = []
    for name, sym in symbols.items():
        if sym.startswith("^"):
            continue
        entry = {"name": name, "symbol": sym, "type": kind(name, sym)}
        dom = DOMAINS.get(name)
        if dom and fetch_logo(dom, os.path.join(LOGOS, safe(sym) + ".png")):
            entry["logo"] = "logos/" + safe(sym) + ".png"
        catalog.append(entry)

    out = {
        "updated": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "catalog": catalog,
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

    old_charts = {}
    try:
        with open(CHARTS, encoding="utf-8") as f:
            old_charts = json.load(f)
    except Exception:
        pass
    try:
        write_charts(symbols, old_charts)
    except Exception as e:
        print("charts failed", e)


if __name__ == "__main__":
    main()
