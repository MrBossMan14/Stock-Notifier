"""Stock Notifier phone push sender. Runs right after news_watch.py in the "Live news" job.

Phones sign up by posting an encrypted note to a mailbox on ntfy.sh (see app/snpush.js). Only this
job can open it: the keys are in the private GitHub setting PUSH_SECRETS. The list of phones and what
they own is kept encrypted in push-state.enc on the live branch, so nothing personal is public.

For each phone it sends: news and analyst ratings about what it owns (seen in the last 6 hours, each
once), big moves of 3 % or more today (once per stock and direction per day), and the Friday update.

Usage: python push_send.py <main checkout> <live checkout>
"""
import base64
import calendar
import hashlib
import json
import os
import re
import sys
import time
import urllib.parse
import urllib.request

from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import padding
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

APP = "https://mrbossman14.github.io/Stock-Notifier/app/"
MAX_NEWS = 3


def load_public(main):
    js = open(os.path.join(main, "app", "snconfig.js"), encoding="utf-8").read()
    m = re.search(r"window\.SN_PUSH\s*=\s*(\{.*?\});", js, re.S)
    return json.loads(m.group(1))


def b64d(s):
    return base64.b64decode(s + "=" * (-len(s) % 4))


def open_note(text, rsa_key):
    parts = text.strip().split(".")
    if len(parts) != 4 or parts[0] != "snp1":
        return None
    key = rsa_key.decrypt(b64d(parts[1]), padding.OAEP(mgf=padding.MGF1(hashes.SHA256()), algorithm=hashes.SHA256(), label=None))
    return json.loads(AESGCM(key).decrypt(b64d(parts[2]), b64d(parts[3]), None))


def read_state(path, key):
    try:
        raw = open(path, "rb").read()
        return json.loads(AESGCM(key).decrypt(raw[:12], raw[12:], None))
    except FileNotFoundError:
        return {}


def write_state(path, key, state, before=None):
    if before is not None and json.dumps(state, sort_keys=True) == before:
        return  # unchanged: keep the file as it is, so there is nothing to save
    iv = os.urandom(12)
    open(path, "wb").write(iv + AESGCM(key).encrypt(iv, json.dumps(state, separators=(",", ":")).encode(), None))


def get(url, timeout=20):
    req = urllib.request.Request(url, headers={"User-Agent": "StockNotifier/1.0"})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read(2_000_000).decode("utf-8", "replace")


def norm(n):
    n = (n or "").lower().replace("&", "")
    n = re.sub(r"\s+(a|b|c|d|sdb)$", "", n.strip())
    return re.sub(r"[^a-z0-9åäöéü]", "", n)


def mine(item, names):
    keys = {norm(n) for n in names if len(norm(n)) >= 2}
    return next((c for c in item.get("companies") or [] if norm(c) in keys), None)


def short(n):
    return re.sub(r"\s+(A|B|C|D|SDB)$", "", n or "")


def joined(xs):
    return xs[0] if len(xs) == 1 else ", ".join(xs[:-1]) + " and " + xs[-1]


def money(v, cur):
    s = f"{v:,.0f}" if v >= 100 else f"{v:,.2f}"
    return s.replace(",", " ") + (" kr" if cur == "SEK" else " " + cur)


def stock_url(name):
    """Tapping the note opens that stock in the app (Stocks tab, unfolded), not a website."""
    return APP + "#stock=" + urllib.parse.quote(name or "")


def big_money(v, cur):
    unit = "kr" if cur == "SEK" else cur
    if abs(v) >= 1e6:
        return f"{v / 1e6:.1f} m {unit}".replace(".", ",")
    return f"{v:,.0f} {unit}".replace(",", " ")


def day_txt(d):
    try:
        return time.strftime("%-d %b", time.strptime(d, "%Y-%m-%d"))
    except Exception:
        return d or ""


def why_moved(live, name):
    """'Likely after: <news>. Analysts: 2 buy, 1 hold. ' for a stock that moved a lot today."""
    now = time.time()
    hits = [n for n in live.get("news", []) if mine(n, [name]) and now - calendar.timegm(time.strptime(n["time"], "%Y-%m-%dT%H:%M:%SZ")) < 24 * 3600]
    out = ""
    if hits:
        n = hits[0]
        cause = n.get("cause") if n.get("cause") not in (None, "News", "Analyst rating") else ""
        out = "Likely after: " + (cause + ": " if cause else "") + (n.get("summary") or n["title"]).rstrip(".") + ". "
    else:
        out = "No news found about it in the last 24 hours. "
    c = (live.get("analystCounts") or {}).get(name) or next((v for k, v in (live.get("analystCounts") or {}).items() if norm(k) == norm(name)), None)
    if c:
        parts = [f"{c[k]} {k}" for k in ("buy", "hold", "sell") if c.get(k)]
        out += "Analysts (2 weeks): " + ", ".join(parts) + ". "
    return out


def high_body(x):
    b = joined(x["firms"]) + " say buy (last 2 weeks)."
    if x.get("upside") is not None:
        b += f" Price {money(x['price'], x['currency'])}, their targets average {money(x['avgTarget'], x['currency'])} ({'+' if x['upside'] >= 0 else ''}{x['upside']:.0f}%)."
    return b + " Their opinion, not advice."


# Which news site a line came from (same rules as app/snsources.js), so a phone's switched-off sites stay quiet
SOURCE_IDS = {"di", "placera", "affarsvarlden", "aktiespararna", "borsvarlden", "privataaffarer", "cnbc", "yahoo", "marketwatch", "wsj",
              "barrons", "fool", "seekingalpha", "finviz", "stocktwits", "reuters", "bloomberg", "ft", "morningstar", "investing", "tradingview"}
SOURCE_NAMES = {"di": "di", "di.se": "di", "dagens industri": "di", "placera": "placera", "placera (finwire)": "placera",
                "affärsvärlden": "affarsvarlden", "affarsvarlden": "affarsvarlden", "aktiespararna": "aktiespararna", "börsvärlden": "borsvarlden",
                "borsvarlden": "borsvarlden", "privata affärer": "privataaffarer", "cnbc": "cnbc", "yahoo finance": "yahoo", "yahoo": "yahoo",
                "marketwatch": "marketwatch", "the wall street journal": "wsj", "wall street journal": "wsj", "barron's": "barrons",
                "the motley fool": "fool", "motley fool": "fool", "seeking alpha": "seekingalpha", "finviz": "finviz", "stocktwits": "stocktwits",
                "reuters": "reuters", "bloomberg": "bloomberg", "financial times": "ft", "morningstar": "morningstar",
                "investing.com": "investing", "tradingview": "tradingview"}


def source_id(item):
    sid = str(item.get("sourceId") or "").lower()
    if sid in SOURCE_IDS:
        return sid
    if sid.startswith("placera"):
        return "placera"
    return SOURCE_NAMES.get(str(item.get("source") or "").lower().strip(), "other")


def news_note(n, comp):
    """Short note: company, likely effect, what happened."""
    eff = (n.get("effects") or {}).get(comp, n.get("effect", 0))
    arrow = " \u25B2 likely positive" if eff > 0 else " \u25BC likely negative" if eff < 0 else ""
    cause = n.get("cause") or "News"
    text = n.get("summary") or n["title"]
    return {"title": short(comp) + arrow, "body": (cause + ": " if cause not in ("News", "Analyst rating") else "") + text,
            "tag": "live-" + n["id"], "url": stock_url(comp)}


def h(s):
    return hashlib.sha256(s.encode()).hexdigest()[:16]


def main():
    main_dir, live_dir = sys.argv[1], sys.argv[2]
    secret = os.environ.get("PUSH_SECRETS", "").strip()
    if not secret:
        print("push: the PUSH_SECRETS setting is not added yet, nothing to do")
        return
    sec = json.loads(secret)
    pub = load_public(main_dir)
    rsa_key = serialization.load_pem_private_key(sec["rsa"].encode(), password=None)
    state_key = b64d(sec["state"].replace("-", "+").replace("_", "/"))
    state_path = os.path.join(live_dir, "push-state.enc")
    state = read_state(state_path, state_key)
    before = json.dumps(state, sort_keys=True)
    devices = state.setdefault("devices", {})

    # 1. New sign-ups from the mailbox (ntfy keeps notes for 12 hours; the job reads every 5 minutes)
    since = state.get("since") or "12h"
    try:
        lines = get(pub["mailbox"] + "/json?poll=1&since=" + since).splitlines()
    except Exception as e:
        print("push: mailbox not reachable:", e)
        lines = []
    print("push: mailbox since", since, "-", len(lines), "note(s)")
    for line in lines:
        try:
            ev = json.loads(line)
        except ValueError:
            continue
        if ev.get("event") != "message":
            continue
        state["since"] = ev.get("id") or state.get("since")
        text = ev.get("message") or ""
        if ev.get("attachment", {}).get("url"):
            try:
                text = get(ev["attachment"]["url"])
            except Exception:
                continue
        try:
            note = open_note(text, rsa_key)
        except Exception:
            note = None  # not for us, or damaged
        if not note or not note.get("id"):
            continue
        did = str(note["id"])[:40]
        offs = state.setdefault("off", {})
        if note.get("off"):
            if note.get("ts", 0) > offs.get(did, 0):
                offs[did] = note.get("ts", 0)
                if devices.get(did, {}).get("ts", 0) < note.get("ts", 0):
                    devices.pop(did, None)
                    print("push: phone signed off")
            continue
        if note.get("ts", 0) <= offs.get(did, 0):
            continue  # an older sign-up than the latest sign-off
        d = devices.get(did) or {"sent": [], "moves": [], "weekly": "", "new": True}
        if d.get("ts", 0) >= note.get("ts", 0):
            continue  # already have this one, or a newer one
        if (d.get("sub") or {}).get("endpoint") != (note.get("sub") or {}).get("endpoint") and not d.get("new"):
            d["hello"] = True  # new push address: say hello again so the owner sees it works
        if note.get("test"):
            d["test"] = True
        d.update(sub=note.get("sub"), names=note.get("names") or [], tickers=note.get("tickers") or [], srcOff=note.get("srcOff") or [], ts=note.get("ts", 0))
        devices[did] = d
        print("push: phone signed up or updated")

    if not devices:
        write_state(state_path, state_key, state, before)
        return

    live = json.load(open(os.path.join(live_dir, "live.json"), encoding="utf-8"))
    prices = json.load(open(os.path.join(main_dir, "feed", "prices.json"), encoding="utf-8"))
    latest = json.load(open(os.path.join(main_dir, "feed", "latest.json"), encoding="utf-8"))
    now = time.time()
    today = time.strftime("%Y-%m-%d", time.gmtime())
    news = [n for n in live.get("news", []) if now - calendar.timegm(time.strptime(n["time"], "%Y-%m-%dT%H:%M:%SZ")) < 6 * 3600]

    from pywebpush import webpush, WebPushException
    from py_vapid import Vapid
    vapid = Vapid.from_pem(sec["vapid"].encode())

    live_sha = os.environ.get("LIVE_SHA", "").strip()

    def push(d, msg):
        # The saved version of the news the note is about, so the app shows exactly that (no 5-minute cache delay).
        if live_sha and msg.get("url"):
            msg = dict(msg, url=msg["url"] + ("&" if "#" in msg["url"] else "#") + "v=" + live_sha[:12])
        # Apple's push service refuses a contact it can't use, so give the website address.
        webpush(subscription_info=d["sub"], data=json.dumps(msg), vapid_private_key=vapid,
                vapid_claims={"sub": "https://mrbossman14.github.io"}, ttl=6 * 3600, timeout=15)

    # A one-time note (feed/one-time-note.json), e.g. to check that notifications work. Sent once per phone.
    once = None
    try:
        once = json.load(open(os.path.join(main_dir, "feed", "one-time-note.json"), encoding="utf-8"))
    except Exception:
        pass

    sent_total = 0
    for did, d in list(devices.items()):
        msgs = []
        if once and once.get("id") and once["id"] not in d.get("once", []):
            d["once"] = [once["id"]] + d.get("once", [])[:20]
            msgs.append({"title": once.get("title", "Stock Notifier"), "body": once.get("body", ""), "tag": "once-" + once["id"], "url": APP + once.get("hash", "")})
            print("push: one-time note", once["id"], "queued for a phone")
        if d.pop("new", False):
            # First contact: don't flood with old news; say hello so the owner sees it works.
            d["sent"] = [n["id"] for n in news]
            d["weekly"] = latest.get("id", "")
            d["high"] = [x["name"] for x in live.get("highly", [])]
            d["ins"] = [x["id"] for x in live.get("insiders", [])]
            d["sc"] = [c["id"] for c in live.get("shortChanges", [])]
            msgs.append({"title": "Stock Notifier is connected \U0001F389", "body": "You'll get news about your stocks, big moves, newly Highly recommended stocks and the Friday update here, even when the app is closed.", "tag": "hello", "url": APP})
        else:
            if d.pop("test", False):
                msgs.append({"title": "Test from Stock Notifier \u2705", "body": "This came from the news job, so notes reach this phone even when the app is closed.", "tag": "test", "url": APP})
            if d.pop("hello", False):
                msgs.append({"title": "Stock Notifier is connected \U0001F389", "body": "Notifications now reach this phone even when the app is closed.", "tag": "hello", "url": APP})
            off = set(d.get("srcOff") or [])
            fresh = [(n, mine(n, d.get("names", []))) for n in news if n["id"] not in d["sent"] and source_id(n) not in off]
            for n, comp in [x for x in fresh if x[1]][:MAX_NEWS]:
                msgs.append(news_note(n, comp))
            # "Highly recommended" (2+ banks say buy, none sell), owned or not: new ones, ones that dropped off,
            # and ones whose price has reached the banks' average target. Re-checked on every run.
            highly = live.get("highly", [])
            known = set(d.get("high", []))
            now_names = {x["name"] for x in highly}
            just_new = [x for x in highly if x["name"] not in known]
            for x in just_new[:3]:
                msgs.append({"title": short(x["name"]) + " is now Highly recommended", "body": high_body(x),
                             "tag": "high-" + norm(x["name"]), "url": stock_url(x["name"])})
            for name in [n for n in known if n not in now_names][:3]:
                why = next((x["why"] for x in live.get("dropped", []) if x["name"] == name), "the ratings changed")
                msgs.append({"title": short(name) + " is no longer Highly recommended", "body": "Because " + why + ".",
                             "tag": "high-" + norm(name), "url": APP + "#stocks"})
            reached = set(d.get("reached", [])) | {x["name"] for x in just_new if (x.get("upside") or 1) <= 0}
            for x in highly:
                if x.get("upside") is None:
                    continue
                if x["upside"] <= 0 and x["name"] not in reached:
                    reached.add(x["name"])
                    msgs.append({"title": short(x["name"]) + " has reached the banks' targets",
                                 "body": f"The price {money(x['price'], x['currency'])} is at or above the average target {money(x['avgTarget'], x['currency'])} from {joined(x['firms'])}. Their opinion, not advice.",
                                 "tag": "target-" + norm(x["name"]), "url": stock_url(x["name"])})
                elif x["upside"] > 2:
                    reached.discard(x["name"])
            d["reached"] = sorted(n for n in reached if n in now_names)
            # Insider trades (Finansinspektionen) in stocks this phone owns: buys and sales of shares
            seen_ins = set(d.get("ins", []))
            groups = {}
            for x in live.get("insiders", []):
                if x["id"] in seen_ins:
                    continue
                seen_ins.add(x["id"])
                if x.get("type") != "Aktie" or x.get("action") not in ("bought", "sold") or not mine({"companies": [x.get("name")]}, d.get("names", [])):
                    continue
                k = (x["name"], x["person"], x["action"])
                g = groups.setdefault(k, {"x": x, "amount": 0, "volume": 0})
                g["amount"] += x.get("amount") or 0
                g["volume"] += x.get("volume") or 0
            d["ins"] = list(seen_ins)[-800:]
            for (name, person, action), g in list(groups.items())[:3]:
                x = g["x"]
                who = ("Someone close to the " + x["role"] + " " + person) if x.get("related") else (x["role"][0].upper() + x["role"][1:] + " " + person)
                what = f"{action} shares for {big_money(g['amount'], x.get('currency', 'SEK'))}" if g["amount"] else f"{action} {g['volume']:,.0f} shares".replace(",", " ")
                kind_txt = "insider buy \u25B2" if action == "bought" else "insider sale \u25BC"
                msgs.append({"title": short(name) + " \u00b7 " + kind_txt,
                             "body": f"{who} {what} ({day_txt(x.get('date'))}). Source: Finansinspektionen.", "tag": "ins-" + x["id"], "url": stock_url(name)})
            # Short selling: funds betting against a stock this phone owns (change of 0.2 points or more)
            seen_sc = set(d.get("sc", []))
            for c in live.get("shortChanges", []):
                if c["id"] in seen_sc:
                    continue
                seen_sc.add(c["id"])
                if abs(c["to"] - c["from"]) < 0.2 or not mine({"companies": [c["name"]]}, d.get("names", [])):
                    continue
                up = c["to"] > c["from"]
                sc_txt = "short selling up \u25BC" if up else "short selling down \u25B2"
                msgs.append({"title": short(c["name"]) + " \u00b7 " + sc_txt,
                             "body": f"Funds now bet against {c['to']:.2f}% of the shares (was {c['from']:.2f}%)." +
                                     (" More short selling means more investors expect the price to fall." if up else " Fewer bets on a fall."),
                             "tag": "short-" + norm(c["name"]), "url": stock_url(c["name"])})
            d["sc"] = list(seen_sc)[-400:]
            d["high"] = [x["name"] for x in highly]
            d["sent"] = ([n["id"] for n in news if n["id"] not in d["sent"]] + d["sent"])[:500]
            if latest.get("id") and latest["id"] != d.get("weekly"):
                first = next((i["text"] for i in latest.get("items", []) if i.get("category") == "summary"), "Tap to read this week's update.")
                msgs.append({"title": latest.get("title") or "New weekly update", "body": first, "tag": "weekly", "url": APP + "#updates"})
                d["weekly"] = latest["id"]
        for t in d.get("tickers", []):
            q = prices.get("quotes", {}).get(t.get("ticker"))
            if not q or not q.get("prevClose") or not str(q.get("time", "")).startswith(today):
                continue
            pct = (float(q["price"]) / float(q["prevClose"]) - 1) * 100
            if abs(pct) < 3:
                continue
            k = h(today + t["ticker"] + ("+" if pct > 0 else "-"))
            if k in d["moves"]:
                continue
            d["moves"] = [k] + d["moves"][:40]
            cur = "kr" if q.get("currency", "SEK") == "SEK" else q.get("currency")
            msgs.append({"title": f"{short(t['name'])} {'+' if pct > 0 else '−'}{abs(pct):.1f}% today",
                         "body": why_moved(live, t["name"]) + f"Now {money(float(q['price']), q.get('currency', 'SEK'))}.",
                         "tag": "move-" + t["ticker"], "url": stock_url(t["name"])})
        for m in msgs:
            try:
                push(d, m)
                sent_total += 1
            except Exception as e:
                if m["tag"] in ("hello", "test"):
                    d[m["tag"]] = True  # try again next round
                if not isinstance(e, WebPushException):
                    print("push: send failed", type(e).__name__, str(e)[:160])
                    continue
                code = getattr(e.response, "status_code", 0)
                host = urllib.parse.urlparse(d["sub"].get("endpoint", "")).netloc
                body = (getattr(e.response, "text", "") or "")[:160].replace("\n", " ")
                print("push: send failed", code, host, body)
                if code in (404, 410):
                    devices.pop(did, None)  # the phone turned notifications off or removed the app
                    break
    write_state(state_path, state_key, state, before)
    print(f"push: {len(devices)} phone(s), {sent_total} notification(s) sent")


if __name__ == "__main__":
    main()
