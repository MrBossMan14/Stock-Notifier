"""Stock Notifier live news watcher. Runs every 5 minutes in GitHub Actions; no AI.

Reads public RSS feeds, keeps headlines from the last 3 days, and turns analyst headlines
("Nordea höjer riktkursen för Skistar till 225 kronor (195), upprepar köp") into one clear
English sentence plus a structured rating that the apps merge into the Stocks list.

Usage: python news_watch.py <main checkout> <output live.json>
"""
import email.utils
import hashlib
import html
import json
import os
import re
import sys
import time
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timezone

KEEP_DAYS = 3
RATING_DAYS = 14
UA = "Mozilla/5.0 (compatible; StockNotifier/1.0; +https://mrbossman14.github.io/Stock-Notifier/)"


def gnews(q):
    return "https://news.google.com/rss/search?" + urllib.parse.urlencode({"q": q, "hl": "sv", "gl": "SE", "ceid": "SE:sv"})


# id, display name, candidate URLs (the first that answers with items is used)
SOURCES = [
    ("placera-telegram", "Placera (Finwire)", ["https://www.placera.se/telegram/rss.xml", "https://www.placera.se/rss/telegram.xml"]),
    ("placera", "Placera", ["https://www.placera.se/artiklar/rss.xml"]),
    ("realtid", "Realtid (Finwire)", ["https://www.realtid.se/telegram/feed/", "https://www.realtid.se/feed/"]),
    ("affarsvarlden", "Affärsvärlden", ["https://www.affarsvarlden.se/rss.xml", "https://www.affarsvarlden.se/rss"]),
    ("borsvarlden", "Börsvärlden", ["https://borsvarlden.com/rss", "https://borsvarlden.com/artiklar/rss.xml", "https://borsvarlden.com/feed.xml"]),
    ("gnews-ratings", "Google News", [gnews('riktkurs (höjer OR sänker OR inleder OR upprepar) when:2d')]),
    ("gnews-target", "Google News", [gnews('"riktkursen för" when:2d')]),
    ("gnews-upgrade", "Google News", [gnews('("höjer" OR "sänker") ("till köp" OR "till sälj" OR "till behåll" OR "till neutral") when:2d')]),
    ("gnews-cover", "Google News", [gnews('"inleder bevakning" when:3d')]),
    ("gnews-market", "Google News", [gnews('Stockholmsbörsen OR OMXS30 when:1d')]),
]
YAHOO = "https://feeds.finance.yahoo.com/rss/2.0/headline?s={}&region=US&lang=en-US"


import http.cookiejar

OPENER = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))


def fetch(url, timeout=20):
    if "news.google.com" in url:
        time.sleep(1.5)  # be gentle: Google answers 429 to quick bursts
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "application/rss+xml, application/xml, text/xml, */*"})
    with OPENER.open(req, timeout=timeout) as r:
        return r.read(3_000_000)


def text(el, tag):
    for t in (tag, "{http://www.w3.org/2005/Atom}" + tag):
        x = el.find(t)
        if x is not None:
            if t.endswith("link") and x.get("href"):
                return x.get("href")
            return (x.text or "").strip()
    return ""


def parse_time(s):
    if not s:
        return None
    try:
        return email.utils.parsedate_to_datetime(s).astimezone(timezone.utc)
    except Exception:
        pass
    try:
        return datetime.fromisoformat(s.replace("Z", "+00:00")).astimezone(timezone.utc)
    except Exception:
        return None


def parse_feed(raw):
    root = ET.fromstring(raw)
    items = root.findall(".//item") or root.findall(".//{http://www.w3.org/2005/Atom}entry")
    out = []
    for it in items:
        title = html.unescape(re.sub(r"<[^>]+>", "", text(it, "title"))).strip()
        link = text(it, "link")
        when = parse_time(text(it, "pubDate") or text(it, "published") or text(it, "updated") or text(it, "{http://purl.org/dc/elements/1.1/}date"))
        src = it.find("source")
        publisher = (src.text or "").strip() if src is not None else ""
        if title and link:
            out.append({"title": title, "url": link, "time": when, "publisher": publisher})
    return out


# ---------- analyst headlines ----------
BUY = r"positiv|köp|buy|outperform|övervikt|overweight|öka|accumulate|add|strong buy|sector outperform"
HOLD = r"behåll|neutral|jämvikt|hold|market perform|marketperform|sector perform|equal ?weight|in line|peer perform"
SELL = r"negativ|sälj|sell|underperform|undervikt|underweight|minska|reduce|sector underperform"
CUR = [("danska kronor", "DKK"), ("norska kronor", "NOK"), ("kronor", "kr"), ("kr", "kr"), ("euro", "EUR"), ("dollar", "USD"),
       ("pund", "GBP"), ("pence", "GBp"), ("schweizerfranc", "CHF"), ("franc", "CHF"), ("yen", "JPY")]
MONEY = r"(\d[\d\s ]*(?:[,.]\d+)?)\s*(danska kronor|norska kronor|kronor|kr|euro|dollar|pund|pence|schweizerfranc|franc|yen)"


def kind_of(r):
    r = (r or "").lower().strip()
    if re.fullmatch(r"(?:" + SELL + r")", r):
        return "sell"
    if re.fullmatch(r"(?:" + BUY + r")", r):
        return "buy"
    if re.fullmatch(r"(?:" + HOLD + r")", r):
        return "hold"
    return ""


SHOW = {"köp": "buy", "behåll": "hold", "sälj": "sell", "jämvikt": "equal weight", "övervikt": "overweight", "undervikt": "underweight",
        "öka": "accumulate", "minska": "reduce", "positiv": "positive", "negativ": "negative"}


def word(k, orig=""):
    o = (orig or "").lower().strip()
    return SHOW.get(o, o) if o else k


def short(n):
    return re.sub(r"\s+(A|B|C|D|SDB)$", "", n or "")


FIRMS = {"SHB": "Handelsbanken", "SEB Equities": "SEB", "Citi Investment Research": "Citigroup", "Citi": "Citigroup",
         "JPMorgan": "JP Morgan", "J.P. Morgan": "JP Morgan", "BofA": "Bank of America", "Pareto": "Pareto Securities",
         "Carnegie": "DNB Carnegie", "BNP Paribas Exane": "BNP Paribas", "Exane BNP Paribas": "BNP Paribas", "Exane": "BNP Paribas",
         "ABG": "ABG Sundal Collier", "Kepler": "Kepler Cheuvreux", "Danske": "Danske Bank", "Deutsche": "Deutsche Bank",
         "Goldman": "Goldman Sachs", "Morgan Stanley Research": "Morgan Stanley"}
# Banks and brokers whose ratings are tracked. A headline from anyone else stays a plain headline.
KNOWN_FIRMS = set(FIRMS.values()) | {
    "ABG Sundal Collier", "Arctic", "Bank of America", "Barclays", "Berenberg", "Bernstein", "BMO", "BNP Paribas", "Baird",
    "Citigroup", "Danske Bank", "Deutsche Bank", "DNB Carnegie", "DNB", "Erste Group", "Evli", "Fearnley", "Goldman Sachs",
    "Handelsbanken", "HSBC", "Inderes", "Jefferies", "JP Morgan", "Jyske Bank", "Kepler Cheuvreux", "Morgan Stanley", "Nordea",
    "Oddo", "Oddo BHF", "OP Corporate Bank", "Pareto Securities", "RBC", "Redeye", "SB1 Markets", "SEB", "Santander", "Stifel",
    "Swedbank", "UBS", "TD Cowen", "Mizuho", "Wells Fargo", "Bryan Garnier", "Mediobanca", "William Blair", "Raymond James",
    "Daiwa", "Piper Sandler", "Needham", "KBW", "Macquarie", "ING", "Societe Generale", "Investec", "Peel Hunt", "Canaccord",
    "Erik Penser", "Penser", "Kempen", "Equita", "Clarksons", "Nykredit", "Sydbank", "Edison", "Analysguiden", "Carlsquare",
    "Nordnet", "Avanza", "Aktiespararna", "Affärsvärlden", "Dagens Industri", "EFN", "Placera", "Evercore", "Wolfe Research",
    "Loop Capital", "Truist", "Citizens JMP", "Oppenheimer", "Cantor Fitzgerald", "Bernstein SocGen", "Kepler Cheuvreux"}


def money(m):
    if not m:
        return ""
    num = re.sub(r"[\s ]", "", m.group(1)).replace(",", ".")
    try:
        v = float(num)
    except ValueError:
        return ""
    unit = dict(CUR).get(m.group(2), m.group(2))
    s = ("{:,.0f}" if v >= 1000 or v == int(v) else "{:,.2f}").format(v).replace(",", " ")
    if s.endswith(".00"):
        s = s[:-3]
    return s + " " + unit


def prev_money(s, unit_of):
    m = re.match(r"\s*\((\d[\d\s ]*(?:[,.]\d+)?)\)", s or "")
    if not m or not unit_of:
        return ""
    return money(re.match(MONEY, m.group(1) + " " + unit_of))


def clean_title(t, publisher=""):
    if publisher and t.endswith(" - " + publisher):
        t = t[: -len(publisher) - 3]
    t = re.sub(r"\s*\((?:Finwire News|Finwire|Direkt)\)\s*$", "", t)
    t = re.sub(r"\s+-\s+[A-ZÅÄÖ][\w.& ]{0,30}$", "", t)  # " - BN", " - Placera" etc.
    return t.strip()


VERB = r"(höjer|sänker|inleder|återupptar|upprepar|startar|behåller)"


def parse_rating(title):
    """Returns a dict for an analyst headline, else None."""
    t = clean_title(title)
    m = re.match(r"^(?P<firm>.+?)\s+" + VERB + r"\s+(?P<rest>.+)$", t)
    if not m:
        return None
    firm, verb, rest = m.group("firm").strip(), m.group(2), m.group("rest")
    if len(firm) > 40 or firm.lower().startswith(("bolaget", "banken", "styrelsen")):
        return None
    firm = FIRMS.get(firm, firm)
    if firm not in KNOWN_FIRMS:
        return None
    out = {"firm": firm}
    tm = re.search(r"riktkurs(?:en)?\s+(?:till\s+)?" + MONEY + r"(\s*\([^)]*\))?", rest)
    if verb in ("höjer", "sänker") and rest.startswith("riktkursen för "):
        r = re.match(r"riktkursen för (?P<c>.+?) till " + MONEY + r"(?P<prev>\s*\([^)]*\))?,?\s*(?:upprepar|behåller)?\s*(?P<r>[\wåäö ]+)?", rest)
        if not r:
            return None
        k = kind_of(r.group("r"))
        out.update(company=r.group("c"), action="target_up" if verb == "höjer" else "target_down", kind=k, word=r.group("r"),
                   target=money(re.match(MONEY, r.group(2) + " " + r.group(3))), prevTarget=prev_money(r.group("prev"), r.group(3)))
        return out if k else None
    if verb in ("höjer", "sänker"):
        r = re.match(r"(?P<c>.+?) till (?P<r>[\wåäö ]+?)\s*(?:\((?P<p>[^)]*)\))?(?:\s*[,-]|$)", rest)
        if not r:
            return None
        k, pk = kind_of(r.group("r")), kind_of(r.group("p") or "")
        if not k:
            return None
        out.update(company=r.group("c"), action="upgrade" if verb == "höjer" else "downgrade", kind=k, prevKind=pk, word=r.group("r"), prevWord=r.group("p") or "",
                   target=money(tm) if tm else "", prevTarget=prev_money(tm.group(3), tm.group(2)) if tm else "")
        return out
    if verb in ("inleder", "återupptar", "startar"):
        r = re.match(r"(?:bevakning(?:en)?\s+(?:på|av)\s+)(?P<c>.+?)\s+med\s+(?:rekommendationen\s+)?(?P<r>[\wåäö ]+?)(?:\s+och|\s*,|$)", rest)
        if not r:
            return None
        k = kind_of(r.group("r"))
        if not k:
            return None
        out.update(company=r.group("c"), action="initiate", kind=k, word=r.group("r"), target=money(tm) if tm else "")
        return out
    if verb == "behåller":
        r = re.match(r"(?P<r>[\wåäö]+?)(?:t|a)?\s+(?:råd|rekommendation(?:en)?)\s+(?:för|på|om)\s+(?P<c>[^,.]+?)(?:\s+efter\b.*|\s*[,.]|$)", rest)
        if r and kind_of(r.group("r")):
            out.update(company=r.group("c"), action="reiterate", kind=kind_of(r.group("r")), word=r.group("r"), target=money(tm) if tm else "")
            return out
        return None
    if verb == "upprepar":
        r = re.match(r"(?P<r>[\wåäö ]+?)\s+(?:för|på)\s+(?P<c>.+?)(?:\s*[,-]|$)", rest)
        if r and kind_of(r.group("r")):
            out.update(company=r.group("c"), action="reiterate", kind=kind_of(r.group("r")), target=money(tm) if tm else "")
            return out
    return None


def sentence(r, price_txt, upside):
    c, f, k, t, pt = short(r["name"]), FIRMS.get(r["firm"], r["firm"]), word(r["kind"], r.get("word")), r.get("target"), r.get("prevTarget")
    a = r["action"]
    if a == "upgrade":
        s = f"{f} upgraded {c} to {k}" + (f" (from {word(r['prevKind'], r.get('prevWord'))})" if r.get("prevKind") else "")
        s += (f", target {t}" + (f" (was {pt})" if pt else "")) if t else ""
    elif a == "downgrade":
        s = f"{f} cut {c} to {k}" + (f" (from {word(r['prevKind'], r.get('prevWord'))})" if r.get("prevKind") else "")
        s += (f", target {t}" + (f" (was {pt})" if pt else "")) if t else ""
    elif a in ("target_up", "target_down"):
        s = f"{f} {'raised' if a == 'target_up' else 'lowered'} its {c} target to {t}" + (f" from {pt}" if pt else "")
        s += f" and still says {k}" if (a == "target_up" or r["kind"] != "buy") else f" but still says {k}"
    elif a == "initiate":
        s = f"{f} started covering {c} with {k}" + (f", target {t}" if t else "")
    else:
        s = f"{f} repeats {k} on {c}" + (f", target {t}" if t else "")
    s += "."
    if price_txt:
        s += f" The share is at {price_txt}" + (f", {abs(upside):.0f}% {'below' if upside > 0 else 'above'} the target." if upside is not None and abs(upside) >= 1 else ".")
    return s


# ---------- matching names to known stocks ----------
def key(n):
    n = (n or "").lower().replace("&", "").replace("-", " ")
    n = re.sub(r"\b(ab|asa|oyj|plc|inc|ser|sdb|class)\b", " ", n)
    n = re.sub(r"\s+[abcd]$", "", n.strip())
    return re.sub(r"[^a-z0-9åäöéü]", "", n)


ALIASES = {"astrazeneca": "AstraZeneca", "handelsbanken": "Handelsbanken A", "shb": "Handelsbanken A", "seb": "SEB A",
           "volvocars": "Volvo Car B", "hm": "H&M B", "ericsson": "Ericsson B", "investor": "Investor B",
           "industrivärden": "Industrivarden C", "atlascopco": "Atlas Copco A", "autoliv": "Autoliv SDB"}


def build_index(main):
    stocks = {}
    try:
        p = json.load(open(os.path.join(main, "feed", "prices.json"), encoding="utf-8"))
        for c in p.get("catalog", []):
            if "stock" in (c.get("type") or "").lower():
                stocks[c["name"]] = {"symbol": c.get("symbol", ""), "quote": p.get("quotes", {}).get(c.get("symbol"))}
    except Exception as e:
        print("prices:", e)
    try:
        a = json.load(open(os.path.join(main, "feed", "analysts.json"), encoding="utf-8"))
        for s in a.get("stocks", []):
            stocks.setdefault(s["name"], {"symbol": s.get("symbol", ""), "quote": None})
    except Exception as e:
        print("analysts:", e)
    idx = {key(n): n for n in stocks}
    for k, n in ALIASES.items():
        if n in stocks:
            idx[k] = n
    return stocks, idx


def find_name(company, idx):
    k = key(company)
    if k in idx:
        return idx[k]
    for kk, n in idx.items():
        if len(kk) >= 4 and (k.startswith(kk) or kk.startswith(k)) and abs(len(kk) - len(k)) <= 3:
            return n
    return None


US_NAMES = {"Apple", "Microsoft", "Nvidia", "Amazon", "Alphabet", "Meta", "Tesla", "Spotify", "Berkshire Hathaway B"}


def mentions(title, idx, only=None):
    # Case-sensitive on purpose: "Investor" (the company) but not "investor" (a person).
    t = " " + re.sub(r"[^\wåäöÅÄÖéü ]", " ", title) + " "
    found = []
    for k, n in idx.items():
        if len(k) < 4 or (only and n not in only):
            continue
        words = n.replace("&", "").split()
        if len(words) > 1 and words[-1].lower() in ("a", "b", "c", "d", "sdb"):
            words = words[:-1]
        base = re.sub(r"[^\wåäöÅÄÖéü ]", " ", " ".join(words)).strip()
        if len(base) >= 4 and (f" {base} " in t or f" {base.upper()} " in t or (base == "Alphabet" and " Google " in t)) and n not in found:
            found.append(n)
    return found[:4]


def price_info(name, stocks, target):
    q = (stocks.get(name) or {}).get("quote")
    if not q or not q.get("price"):
        return "", None
    cur = q.get("currency", "SEK")
    v = float(q["price"])
    txt = ("{:,.0f}" if v >= 100 else "{:,.1f}").format(v).replace(",", " ") + (" kr" if cur == "SEK" else " " + cur)
    up = None
    m = re.match(r"([\d ]+(?:\.\d+)?) (\S+)", target or "")
    if m and ((m.group(2) == "kr" and cur == "SEK") or m.group(2) == cur):
        try:
            up = (float(m.group(1).replace(" ", "")) / v - 1) * 100
        except ValueError:
            pass
    return txt, up


def placera_telegram(page):
    """Finwire wire headlines from placera.se/telegram (the page has no RSS feed).
    Exact times and company tags come from the data embedded in the page."""
    data = page.replace('\\"', '"')
    meta = {}
    for m in re.finditer(r'"tags":\[(.*?)\],"image".{0,600}?"publishedAt":"([^"]+)".{0,300}?"slug":"([a-z0-9\-]+-\d{8})"', data, re.S):
        meta[m.group(3)] = (parse_time(m.group(2)), re.findall(r'"title":"([^"]+)"', m.group(1)))
    out, seen = [], set()
    for m in re.finditer(r'href="/telegram/([a-z0-9\-]+-(\d{8}))"[^>]*>(.*?)</a>', page, re.S):
        slug, inner = m.group(1), m.group(3)
        if slug in seen:
            continue
        h = re.search(r"<h\d[^>]*>(.*?)</h\d>", inner, re.S)
        title = html.unescape(re.sub(r"<[^>]+>", "", h.group(1))).strip() if h else ""
        if not title:
            continue
        seen.add(slug)
        when, tags = meta.get(slug, (None, []))
        out.append({"title": title, "url": "https://www.placera.se/telegram/" + slug, "time": when, "publisher": "",
                    "source": "Placera (Finwire)", "sourceId": "placera-wire", "tags": tags})
    return out


def main():
    main_dir, out_path = sys.argv[1], sys.argv[2]
    now = datetime.now(timezone.utc)
    try:
        old = json.load(open(out_path, encoding="utf-8"))
    except Exception:
        old = {}
    stocks, idx = build_index(main_dir)
    status, raw_items = {}, []

    for sid, name, urls in SOURCES:
        status[sid] = "no answer"
        for u in urls:
            try:
                items = parse_feed(fetch(u))
                if items:
                    for it in items:
                        it["source"] = it["publisher"] or name
                        it["sourceId"] = sid
                    raw_items += items
                    status[sid] = f"ok {len(items)} from {u}"
                    break
                status[sid] = f"empty {u}"
            except Exception as e:
                status[sid] = f"{type(e).__name__}: {str(e)[:80]} ({u})"
    try:
        page = fetch("https://www.placera.se/telegram").decode("utf-8", "replace")
        got = placera_telegram(page)
        raw_items += got
        status["placera-wire"] = f"ok {len(got)} from page"
    except Exception as e:
        status["placera-wire"] = f"{type(e).__name__}: {str(e)[:80]}"
    us = [n for n, s in stocks.items() if s["symbol"] and "." not in s["symbol"] and not s["symbol"].startswith("^")]
    if us:
        try:
            items = parse_feed(fetch(YAHOO.format(",".join(stocks[n]["symbol"] for n in us[:20]))))
            for it in items:
                it["source"], it["sourceId"] = "Yahoo Finance", "yahoo"
            raw_items += items
            status["yahoo"] = f"ok {len(items)}"
        except Exception as e:
            status["yahoo"] = f"{type(e).__name__}: {str(e)[:80]}"

    news = {n["id"]: n for n in old.get("news", [])}
    ratings = {r["id"]: r for r in old.get("ratings", [])}
    for it in raw_items:
        when = it["time"] or now
        if when > now:
            when = now
        if (now - when).total_seconds() > KEEP_DAYS * 86400 or when > now.replace(year=now.year + 1):
            continue
        title = clean_title(it["title"], it.get("publisher", ""))
        nid = hashlib.sha1(re.sub(r"\W", "", title.lower()).encode()).hexdigest()[:12]
        entry = news.get(nid) or {"id": nid, "title": title, "url": it["url"], "source": it["source"], "sourceId": it["sourceId"],
                                  "time": when.strftime("%Y-%m-%dT%H:%M:%SZ"), "seen": now.strftime("%Y-%m-%dT%H:%M:%SZ")}
        entry["companies"] = mentions(title, idx, US_NAMES if it["sourceId"] == "yahoo" else None)
        for tg in it.get("tags") or []:
            n = find_name(tg, idx) or tg  # unknown companies keep the page's own tag, so owners still get alerts
            if n and n not in entry["companies"]:
                entry["companies"].append(n)
        r = parse_rating(title)
        if it["sourceId"] == "yahoo" and not entry["companies"]:
            continue
        if r:
            name = find_name(r["company"], idx)
            r["name"] = name or r["company"].strip()
            ptxt, up = price_info(name, stocks, r.get("target")) if name else ("", None)
            entry["summary"] = sentence(r, ptxt, up)
            entry["kind"] = "rating"
            nm = name or r["company"].strip()
            if nm and not any(nm == c or (name is None and key(c) == key(nm)) for c in entry["companies"]):
                entry["companies"].insert(0, nm)
            if not name and not r.get("target", "").endswith(" kr"):
                news[nid] = entry
                continue  # a foreign stock the apps do not list: keep the headline only
            rid = hashlib.sha1((r["name"] + r["firm"] + entry["time"][:10]).lower().encode()).hexdigest()[:12]
            r["firm"] = FIRMS.get(r["firm"], r["firm"])
            ratings[rid] = {"id": rid, "name": r["name"], "symbol": (stocks.get(name) or {}).get("symbol", "") if name else "",
                            "known": bool(name), "firm": r["firm"], "kind": r["kind"], "action": r["action"],
                            "rating": {"upgrade": "upgrade", "downgrade": "downgrade", "initiate": "new coverage"}.get(r["action"], "repeats"),
                            "target": r.get("target", ""), "date": entry["time"][:10], "summary": entry["summary"],
                            "source": entry["source"], "url": entry["url"]}
        else:
            entry.setdefault("kind", "news")
        news[nid] = entry

    cutoff = now.timestamp() - KEEP_DAYS * 86400
    news_list = sorted((n for n in news.values() if datetime.fromisoformat(n["time"].replace("Z", "+00:00")).timestamp() >= cutoff),
                       key=lambda n: n["time"], reverse=True)[:400]
    rcut = now.timestamp() - RATING_DAYS * 86400
    rating_list = sorted((r for r in ratings.values() if datetime.fromisoformat(r["date"] + "T12:00:00+00:00").timestamp() >= rcut),
                         key=lambda r: r["date"], reverse=True)[:600]
    body = {"news": news_list, "ratings": rating_list}
    if json.dumps(body, sort_keys=True) == json.dumps({"news": old.get("news"), "ratings": old.get("ratings")}, sort_keys=True):
        print("no change", status)
        return
    out = {"updated": now.strftime("%Y-%m-%dT%H:%M:%SZ"), "about": "Headlines from public news feeds, checked every 5 minutes. Analyst ratings are the banks' opinions, not advice from Stock Notifier.",
           "sources": status, **body}
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, indent=0)
    print(f"{len(news_list)} news, {len(rating_list)} ratings", status)


if __name__ == "__main__":
    main()
