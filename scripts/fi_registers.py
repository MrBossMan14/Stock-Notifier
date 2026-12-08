"""Finansinspektionen's public registers, read by the news job (no AI):

- Insider trades (insynsregistret): when people in charge of a listed company, or people close to them,
  buy or sell the company's shares. https://marknadssok.fi.se/Publiceringsklient (search "Insyn")
- Short selling (blankningsregistret): how much of each company's shares funds have bet against.
  https://www.fi.se/sv/vara-register/blankningsregistret/

FI limits how often its registers may be read, so the news job reads them at most every 15 minutes.
"""
import html
import re
import time
import urllib.parse
from datetime import datetime, timedelta, timezone
from html.parser import HTMLParser

INSYN = "https://marknadssok.fi.se/Publiceringsklient/sv-SE/Search/Search"
SHORTS = "https://www.fi.se/sv/vara-register/blankningsregistret/"


class Tables(HTMLParser):
    """Every <table> on a page as a list of rows; each row is a list of (text, first link) cells."""

    def __init__(self):
        super().__init__()
        self.tables, self._row, self._cell, self._link, self._depth = [], None, None, None, 0

    def handle_starttag(self, tag, attrs):
        if tag == "table":
            self.tables.append([])
        elif tag == "tr" and self.tables:
            self._row = []
        elif tag in ("td", "th") and self._row is not None:
            self._cell, self._link = [], None
        elif tag == "a" and self._cell is not None and self._link is None:
            self._link = dict(attrs).get("href")

    def handle_endtag(self, tag):
        if tag in ("td", "th") and self._cell is not None and self._row is not None:
            self._row.append((re.sub(r"\s+", " ", "".join(self._cell)).strip(), self._link))
            self._cell = None
        elif tag == "tr" and self._row is not None and self.tables:
            if self._row:
                self.tables[-1].append(self._row)
            self._row = None

    def handle_data(self, data):
        if self._cell is not None:
            self._cell.append(data)


def tables(page):
    p = Tables()
    p.feed(page)
    return p.tables


def num(s):
    s = re.sub(r"[\s ]", "", s or "").replace(",", ".")
    try:
        return float(s)
    except ValueError:
        return None


ROLES = [
    (r"verkställande direktör|\bvd\b", "CEO"),
    (r"vice verkställande|vice vd", "deputy CEO"),
    (r"ordförande", "chair"),
    (r"styrelseledamot|styrelsesuppleant|ledamot", "board member"),
    (r"ekonomichef|finanschef|finansdirektör|cfo", "CFO"),
    (r"annan ledande", "senior executive"),
]
KINDS = {"förvärv": "bought", "avyttring": "sold", "teckning": "subscribed for", "tilldelning": "was given",
         "lösen ökning": "exercised options for", "lösen minskning": "exercised options and sold"}


def role_en(r):
    low = (r or "").lower()
    if "vice" in low and ("verkställande" in low or "vd" in low):
        return "deputy CEO"
    for rx, en in ROLES:
        if re.search(rx, low):
            return en
    return "insider"


def insider_trades(fetch, days=14):
    """Insider trades published in the last few days, newest first."""
    today = datetime.now(timezone.utc).date()
    frm = (today - timedelta(days=3)).isoformat()
    out = []
    for page_no in range(1, 6):
        q = {"SearchFunctionType": "Insyn", "Publiceringsdatum.From": frm, "Publiceringsdatum.To": today.isoformat(), "Page": str(page_no)}
        page = fetch(INSYN + "?" + urllib.parse.urlencode(q)).decode("utf-8", "replace")
        rows = []
        for t in tables(page):
            if t and any("Emittent" in c[0] for c in t[0]):
                head = [c[0] for c in t[0]]
                rows = [dict(zip(head, r)) for r in t[1:]]
                break
        if not rows:
            break
        for r in rows:
            g = lambda k: (r.get(k) or ("", None))[0]
            link = (r.get("Detaljer") or ("", None))[1] or ""
            vol, price = num(g("Volym")), num(g("Pris"))
            out.append({
                "id": re.sub(r"\W", "", link.split("/Index/")[-1].split("?")[0])[:24] or (g("Emittent") + g("Transaktionsdatum") + g("Person i ledande ställning"))[:60],
                "published": g("Publiceringsdatum"), "company": g("Emittent"), "person": g("Person i ledande ställning"),
                "role": role_en(g("Befattning")), "related": g("Närstående").lower() in ("ja", "yes", "x", "true"),
                "kind": g("Karaktär"), "action": KINDS.get(g("Karaktär").lower(), ""), "instrument": g("Instrumentnamn"),
                "type": g("Instrumenttyp"), "date": g("Transaktionsdatum"), "volume": vol, "price": price, "currency": g("Valuta") or "SEK",
                "amount": round(vol * price) if vol and price else None, "status": g("Status"),
                "url": urllib.parse.urljoin(INSYN, link) if link else "https://marknadssok.fi.se/Publiceringsklient/sv-SE/Search/Search?SearchFunctionType=Insyn",
            })
        if len(rows) < 10:
            break
        time.sleep(1)
    return out


def short_positions(fetch):
    """{issuer name: (total short %, date of latest position)} for every company in the register."""
    page = fetch(SHORTS).decode("utf-8", "replace")
    out = {}
    for t in tables(page):
        if t and any("Summa blankning" in c[0] for c in t[0]):
            head = [c[0] for c in t[0]]
            for r in t[1:]:
                d = dict(zip(head, [c[0] for c in r]))
                name = d.get("Emittentens namn", "").strip()
                pct = num(d.get("Summa blankning %", ""))
                if name and pct is not None:
                    out[html.unescape(name)] = (pct, d.get("Positionsdatum senaste position", ""))
    return out


# Register names -> the shorter names the app uses ("AB Volvo" -> "Volvo")
STRIP = r"\b(aktiebolaget|aktiebolag|ab|publ|abp|asa|oyj|plc|inc\.?|ltd|se|n\.?v\.?|s\.?a\.?|group|holding)\b"
SPECIAL = {"telefonaktiebolaget lm ericsson": "Ericsson", "h & m hennes & mauritz": "H&M", "skandinaviska enskilda banken": "SEB",
           "svenska handelsbanken": "Handelsbanken", "svenska cellulosa aktiebolaget sca": "SCA", "svenska cellulosa sca": "SCA",
           "fastighets balder": "Balder", "samhällsbyggnadsbolaget i norden": "SBB", "industrivärden": "Industrivarden",
           "volvo car": "Volvo Car", "telia company": "Telia", "nordea bank": "Nordea"}


def short_name(issuer):
    n = (issuer or "").lower().replace("(publ)", " ").replace(",", " ")
    n = re.sub(STRIP, " ", n)
    n = re.sub(r"\s+", " ", n).strip(" .")
    for k, v in SPECIAL.items():
        if n.startswith(k):
            return v
    return " ".join(w.capitalize() if not w.isupper() else w for w in n.split()) or issuer
