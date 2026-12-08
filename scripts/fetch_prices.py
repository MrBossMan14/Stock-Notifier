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
    # more Swedish stocks
    "AAK": "AAK.ST", "Addtech B": "ADDT-B.ST", "AddLife B": "ALIF-B.ST", "AFRY": "AFRY.ST", "Alleima": "ALLEI.ST", "Ambea": "AMBEA.ST", "Arjo B": "ARJO-B.ST", "Atrium Ljungberg B": "ATRLJ-B.ST", "Attendo": "ATT.ST", "Balder B": "BALD-B.ST", "Beijer Alma B": "BEIA-B.ST", "Beijer Ref B": "BEIJ-B.ST", "Betsson B": "BETS-B.ST", "Bilia A": "BILI-A.ST", "Bufab": "BUFAB.ST", "Bure Equity": "BURE.ST", "Byggmax": "BMAX.ST", "Castellum": "CAST.ST", "Cloetta B": "CLA-B.ST", "Coor": "COOR.ST", "Dometic": "DOM.ST", "Electrolux Professional B": "EPRO-B.ST", "Engcon B": "ENGCON-B.ST", "Epiroc B": "EPI-B.ST", "Fingerprint Cards B": "FING-B.ST", "Gränges": "GRNG.ST", "Hexatronic": "HTRO.ST", "Hexpol B": "HPOL-B.ST", "Holmen B": "HOLM-B.ST", "Hufvudstaden A": "HUFV-A.ST", "Husqvarna B": "HUSQ-B.ST", "Instalco": "INSTAL.ST", "Intrum": "INTRUM.ST", "Kambi": "KAMBI.ST", "Lagercrantz B": "LAGR-B.ST", "Latour B": "LATO-B.ST", "Lime Technologies": "LIME.ST", "Loomis": "LOOMIS.ST", "Lundbergföretagen B": "LUND-B.ST", "Lundin Gold": "LUG.ST", "Lundin Mining": "LUMI.ST", "Medicover B": "MCOV-B.ST", "Mips": "MIPS.ST", "MTG B": "MTG-B.ST", "Mycronic": "MYCR.ST", "NCC B": "NCC-B.ST", "Nobia": "NOBI.ST", "Nokia": "NOKIA-SEK.ST", "Nolato B": "NOLA-B.ST", "Nyfosa": "NYF.ST", "Orrön Energy": "ORRON.ST", "Pandox B": "PNDX-B.ST", "Paradox Interactive": "PDX.ST", "Peab B": "PEAB-B.ST", "Ratos B": "RATO-B.ST", "Rusta": "RUSTA.ST", "SBB B": "SBB-B.ST", "Scandic Hotels": "SHOT.ST", "Sdiptech B": "SDIP-B.ST", "Sectra B": "SECT-B.ST", "Skanska B": "SKA-B.ST", "Smart Eye": "SEYE.ST", "SSAB B": "SSAB-B.ST", "Stillfront": "SF.ST", "Stora Enso R": "STE-R.ST", "Storytel B": "STORY-B.ST", "Sweco B": "SWEC-B.ST", "Thule": "THULE.ST", "Trelleborg B": "TREL-B.ST", "Troax": "TROAX.ST", "Viaplay B": "VPLAY-B.ST", "Vitec B": "VIT-B.ST", "Vitrolife": "VITR.ST", "Volvo A": "VOLV-A.ST", "Wallenstam B": "WALL-B.ST",
    # Nordic and European
    "Novo Nordisk B": "NOVO-B.CO", "DSV": "DSV.CO", "Vestas": "VWS.CO", "Ørsted": "ORSTED.CO", "Mærsk B": "MAERSK-B.CO", "Carlsberg B": "CARL-B.CO", "Pandora": "PNDORA.CO", "Genmab": "GMAB.CO", "Coloplast B": "COLO-B.CO", "Danske Bank": "DANSKE.CO", "Equinor": "EQNR.OL", "DNB": "DNB.OL", "Telenor": "TEL.OL", "Mowi": "MOWI.OL", "Yara": "YAR.OL", "Kongsberg Gruppen": "KOG.OL", "Nordic Semiconductor": "NOD.OL", "Aker BP": "AKRBP.OL", "Kone": "KNEBV.HE", "Neste": "NESTE.HE", "Sampo A": "SAMPO.HE", "UPM": "UPM.HE", "Fortum": "FORTUM.HE", "Wärtsilä": "WRT1V.HE", "Metso": "METSO.HE", "LVMH": "MC.PA", "Airbus": "AIR.PA", "Siemens": "SIE.DE", "Volkswagen": "VOW3.DE", "Mercedes-Benz": "MBG.DE", "BMW": "BMW.DE", "Rheinmetall": "RHM.DE", "Adidas": "ADS.DE", "Nestlé": "NESN.SW", "Novartis": "NOVN.SW", "Roche": "ROG.SW", "ASML": "ASML", "SAP": "SAP", "Shell": "SHEL", "BP": "BP", "HSBC": "HSBC", "Unilever": "UL", "Ferrari": "RACE",
    # more US
    "Netflix": "NFLX", "AMD": "AMD", "Intel": "INTC", "Broadcom": "AVGO", "TSMC": "TSM", "Palantir": "PLTR", "Coca-Cola": "KO", "PepsiCo": "PEP", "McDonald's": "MCD", "Disney": "DIS", "Nike": "NKE", "Visa": "V", "Mastercard": "MA", "JPMorgan Chase": "JPM", "Johnson & Johnson": "JNJ", "Pfizer": "PFE", "Eli Lilly": "LLY", "Walmart": "WMT", "Costco": "COST", "Uber": "UBER", "Airbnb": "ABNB", "PayPal": "PYPL", "Shopify": "SHOP", "Salesforce": "CRM", "Oracle": "ORCL", "IBM": "IBM", "Adobe": "ADBE", "Qualcomm": "QCOM", "Boeing": "BA", "Ford": "F", "General Motors": "GM", "Exxon Mobil": "XOM", "Chevron": "CVX", "Alibaba": "BABA", "Sony": "SONY", "Toyota": "TM", "Coinbase": "COIN", "Super Micro Computer": "SMCI", "Arm Holdings": "ARM", "Micron": "MU", "Rocket Lab": "RKLB", "Starbucks": "SBUX", "Home Depot": "HD", "Procter & Gamble": "PG", "UnitedHealth": "UNH", "Goldman Sachs": "GS", "Bank of America": "BAC", "Lockheed Martin": "LMT", "Caterpillar": "CAT", "Snowflake": "SNOW", "CrowdStrike": "CRWD", "Strategy (MicroStrategy)": "MSTR", "GameStop": "GME", "Rivian": "RIVN", "NIO": "NIO", "Dell": "DELL", "Intuitive Surgical": "ISRG", "Moderna": "MRNA", "Zoom": "ZM", "Roblox": "RBLX", "Nintendo": "NTDOY", "Take-Two Interactive": "TTWO", "Electronic Arts": "EA",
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
    "AAK": "aak.com", "Addtech B": "addtech.com", "AddLife B": "add.life", "AFRY": "afry.com", "Alleima": "alleima.com", "Ambea": "ambea.se", "Arjo B": "arjo.com", "Atrium Ljungberg B": "al.se", "Attendo": "attendo.se", "Balder B": "balder.se", "Beijer Alma B": "beijeralma.se", "Beijer Ref B": "beijerref.com", "Betsson B": "betssonab.com", "Bilia A": "bilia.com", "Bufab": "bufab.com", "Bure Equity": "bure.se", "Byggmax": "byggmax.se", "Castellum": "castellum.se", "Cloetta B": "cloetta.com", "Coor": "coor.com", "Dometic": "dometic.com", "Electrolux Professional B": "electroluxprofessional.com", "Engcon B": "engcon.com", "Epiroc B": "epiroc.com", "Fingerprint Cards B": "fingerprints.com", "Gränges": "granges.com", "Hexatronic": "hexatronic.com", "Hexpol B": "hexpol.com", "Holmen B": "holmen.com", "Hufvudstaden A": "hufvudstaden.se", "Husqvarna B": "husqvarnagroup.com", "Instalco": "instalco.se", "Intrum": "intrum.com", "Kambi": "kambi.com", "Lagercrantz B": "lagercrantz.com", "Latour B": "latour.se", "Lime Technologies": "lime-technologies.com", "Loomis": "loomis.com", "Lundbergföretagen B": "lundbergforetagen.se", "Lundin Gold": "lundingold.com", "Lundin Mining": "lundinmining.com", "Medicover B": "medicover.com", "Mips": "mipsprotection.com", "MTG B": "mtg.com", "Mycronic": "mycronic.com", "NCC B": "ncc.com", "Nobia": "nobia.com", "Nokia": "nokia.com", "Nolato B": "nolato.com", "Nyfosa": "nyfosa.se", "Orrön Energy": "orron.com", "Pandox B": "pandox.se", "Paradox Interactive": "paradoxinteractive.com", "Peab B": "peab.com", "Ratos B": "ratos.com", "Rusta": "rusta.com", "SBB B": "sbbnorden.se", "Scandic Hotels": "scandichotels.com", "Sdiptech B": "sdiptech.com", "Sectra B": "sectra.com", "Skanska B": "skanska.com", "Smart Eye": "smarteye.se", "SSAB B": "ssab.com", "Stillfront": "stillfront.com", "Stora Enso R": "storaenso.com", "Storytel B": "storytel.com", "Sweco B": "sweco.se", "Thule": "thulegroup.com", "Trelleborg B": "trelleborg.com", "Troax": "troax.com", "Viaplay B": "viaplaygroup.com", "Vitec B": "vitecsoftware.com", "Vitrolife": "vitrolifegroup.com", "Volvo A": "volvogroup.com", "Wallenstam B": "wallenstam.se", "Novo Nordisk B": "novonordisk.com", "DSV": "dsv.com", "Vestas": "vestas.com", "Ørsted": "orsted.com", "Mærsk B": "maersk.com", "Carlsberg B": "carlsberggroup.com", "Pandora": "pandoragroup.com", "Genmab": "genmab.com", "Coloplast B": "coloplast.com", "Danske Bank": "danskebank.com", "Equinor": "equinor.com", "DNB": "dnb.no", "Telenor": "telenor.com", "Mowi": "mowi.com", "Yara": "yara.com", "Kongsberg Gruppen": "kongsberg.com", "Nordic Semiconductor": "nordicsemi.com", "Aker BP": "akerbp.com", "Kone": "kone.com", "Neste": "neste.com", "Sampo A": "sampo.com", "UPM": "upm.com", "Fortum": "fortum.com", "Wärtsilä": "wartsila.com", "Metso": "metso.com", "LVMH": "lvmh.com", "Airbus": "airbus.com", "Siemens": "siemens.com", "Volkswagen": "volkswagenag.com", "Mercedes-Benz": "mercedes-benz.com", "BMW": "bmw.com", "Rheinmetall": "rheinmetall.com", "Adidas": "adidas.com", "Nestlé": "nestle.com", "Novartis": "novartis.com", "Roche": "roche.com", "ASML": "asml.com", "SAP": "sap.com", "Shell": "shell.com", "BP": "bp.com", "HSBC": "hsbc.com", "Unilever": "unilever.com", "Ferrari": "ferrari.com", "Netflix": "netflix.com", "AMD": "amd.com", "Intel": "intel.com", "Broadcom": "broadcom.com", "TSMC": "tsmc.com", "Palantir": "palantir.com", "Coca-Cola": "coca-colacompany.com", "PepsiCo": "pepsico.com", "McDonald's": "mcdonalds.com", "Disney": "thewaltdisneycompany.com", "Nike": "nike.com", "Visa": "visa.com", "Mastercard": "mastercard.com", "JPMorgan Chase": "jpmorganchase.com", "Johnson & Johnson": "jnj.com", "Pfizer": "pfizer.com", "Eli Lilly": "lilly.com", "Walmart": "walmart.com", "Costco": "costco.com", "Uber": "uber.com", "Airbnb": "airbnb.com", "PayPal": "paypal.com", "Shopify": "shopify.com", "Salesforce": "salesforce.com", "Oracle": "oracle.com", "IBM": "ibm.com", "Adobe": "adobe.com", "Qualcomm": "qualcomm.com", "Boeing": "boeing.com", "Ford": "ford.com", "General Motors": "gm.com", "Exxon Mobil": "exxonmobil.com", "Chevron": "chevron.com", "Alibaba": "alibabagroup.com", "Sony": "sony.com", "Toyota": "global.toyota", "Coinbase": "coinbase.com", "Super Micro Computer": "supermicro.com", "Arm Holdings": "arm.com", "Micron": "micron.com", "Rocket Lab": "rocketlabusa.com", "Starbucks": "starbucks.com", "Home Depot": "homedepot.com", "Procter & Gamble": "pg.com", "UnitedHealth": "unitedhealthgroup.com", "Goldman Sachs": "goldmansachs.com", "Bank of America": "bankofamerica.com", "Lockheed Martin": "lockheedmartin.com", "Caterpillar": "caterpillar.com", "Snowflake": "snowflake.com", "CrowdStrike": "crowdstrike.com", "Strategy (MicroStrategy)": "strategy.com", "GameStop": "gamestop.com", "Rivian": "rivian.com", "NIO": "nio.com", "Dell": "dell.com", "Intuitive Surgical": "intuitive.com", "Moderna": "modernatx.com", "Zoom": "zoom.com", "Roblox": "roblox.com", "Nintendo": "nintendo.com", "Take-Two Interactive": "take2games.com", "Electronic Arts": "ea.com",
}
LOGOS = os.path.join(os.path.dirname(__file__), "..", "feed", "logos")
US = {"Spotify", "Apple", "Microsoft", "Nvidia", "Amazon", "Alphabet", "Meta", "Tesla", "Berkshire Hathaway B"}


def safe(symbol):
    return "".join(c if c.isalnum() or c == "-" else "_" for c in symbol)


def kind(name, symbol):
    if name in FUNDS:
        return "Swedish fund" if "Zero" in name or "Spiltan" in name else "Global fund"
    if name in US or not symbol.endswith(".ST"):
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


FX = {"USD": "USDSEK=X", "EUR": "EURSEK=X", "NOK": "NOKSEK=X", "DKK": "DKKSEK=X", "GBP": "GBPSEK=X", "CHF": "CHFSEK=X"}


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
        if sym.startswith("^") or sym not in quotes:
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
