// Stock Notifier Agent: ask a question, get the facts the app has, put together. No AI and no cost:
// it reads analyst ratings, news, insider trades, short selling, prices and your own portfolio.
// It never tells anyone to buy or sell; for "should I..." questions it lays out the facts on both sides.
// Shared by the phone and PC apps.
//
// ctx: { holdings, value(h), profit(h) (or null), live, analysts (merged list), prices, charts, goal, total }
(function (root) {
  "use strict";

  var DAYMS = 864e5;
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function kr(n) { return Math.round(n).toLocaleString("sv-SE") + " kr"; }
  function pct(n, d) { return (n >= 0 ? "+" : "−") + Math.abs(n).toFixed(d == null ? 1 : d).replace(".", ",") + " %"; }
  function norm(n) { return String(n || "").toLowerCase().replace(/ø/g, "o").replace(/æ/g, "ae").replace(/&/g, "").replace(/\s+(a|b|c|d|r|sdb)$/, "").replace(/[^a-z0-9åäöéü]/g, ""); }
  function same(a, b) { return norm(a) && norm(a) === norm(b); }
  function short(n) { return String(n || "").replace(/\s+(A|B|C|D|R|SDB)$/, ""); }
  function has(q, rx) { return rx.test(q); }

  // ---------- finding the stock the question is about
  function candidates(ctx) {
    var seen = {}, out = [];
    function add(name, symbol, owned) {
      if (!name) return;
      var k = norm(name);
      if (!k || seen[k]) { if (seen[k] && owned) seen[k].owned = true; return; }
      seen[k] = { name: name, symbol: symbol || "", owned: !!owned }; out.push(seen[k]);
    }
    (ctx.holdings || []).forEach(function (h) { if (h.type !== "Cash") add(h.name, h.ticker, true); });
    ((ctx.analysts && ctx.analysts.stocks) || []).forEach(function (s) { add(s.name, s.symbol); });
    ((ctx.prices && ctx.prices.catalog) || []).forEach(function (c) { if (/stock/i.test(c.type || "")) add(c.name, c.symbol); });
    return out;
  }
  // Words that are never a stock name on their own (so "since" doesn't become Sinch)
  var STOP = {};
  ("i me my mine you your we a an the and or either both but if in into on of to for from with at by about over than then " +
   "should would could can will shall do does did is are was were be been have has had get got put more less much many most some any all " +
   "money cash kr sek usd buy sell sold bought hold keep invest investing put add adding stock stocks share shares fund funds " +
   "what which who why how when where there these those this that it its they them it's think worth better best good bad great right " +
   "today still now month months year years week weeks day price value since after before other every alone just only also maybe " +
   "ska jag mer mindre pengar eller och att det den som har hade köpa köpt sälja sålt behålla lägga lägger in i på av till för med om " +
   "vad vilken vilka varför hur när bättre bäst bra dålig aktie aktier fond fonder kronor ungefär runt cirka typ nu idag " +
   "getting rates rate nice being boring forum rösta rusa rösa niche bring sinking nio tio fem sex sju åtta about around roughly approx like want wants wanted need tell me please hey hi thoughts thought stuff vs versus mot no yes lol bro man dude guys ok okay yo sup " +
   "tank tanked dump dumped moon mooned pump pumped doing going thanks something look looks looking up down happening happened going on guess honestly really " +
   "apply applied investors investing invested shares stocken marker markers markera markör markörer mark called named label kallad remove delete kinda sorta lot lots bit little big small rich million thousand grand lax mille mil worth").split(" ").forEach(function (w) { STOP[w] = 1; });
  // First words of company names that are everyday words on their own ("smart" is not Smart Eye)
  var FIRSTSTOP = {};
  "stora smart general super rocket strategy nordic intuitive electronic united global first johnson procter bank home take scandic fingerprint lundin danske aker atrium beijer orrön kongsberg arm".split(" ").forEach(function (w) { FIRSTSTOP[w] = 1; });
  // Everyday names for some stocks
  var ALIAS = { astra: "astrazeneca", az: "astrazeneca", hm: "hm", hennes: "hm", handels: "handelsbanken", shb: "handelsbanken",
    swed: "swedbank", novo: "novonordisk", jpmorgan: "jpmorganchase", jpm: "jpmorganchase", chase: "jpmorganchase", lilly: "elililly", vw: "volkswagen", mercedes: "mercedesbenz", merc: "mercedesbenz",
    bofa: "bankofamerica", goldman: "goldmansachs", lockheed: "lockheedmartin", supermicro: "supermicrocomputer", microstrategy: "strategymicrostrategy", tsm: "tsmc", "pg": "proctergamble", jnj: "johnsonjohnson", maersk: "maersk", orsted: "orsted",
    cocacola: "cocacola", coke: "cocacola", pepsi: "pepsico", mcd: "mcdonalds", mcdonald: "mcdonalds", nestle: "nestle", eric: "ericsson", ericson: "ericsson", erikson: "ericsson", atlas: "atlascopco", volvocars: "volvocar", sandvik: "sandvik" };
  // ---------- informal writing: slang and short forms, then common topic words with typos
  var SLANG = { u: "you", ur: "your", r: "are", wat: "what", wut: "what", wht: "what", whta: "what", whats: "what is", hows: "how is", whys: "why is",
    abt: "about", bout: "about", abour: "about", shud: "should", shld: "should", shoud: "should", sould: "should", shoudl: "should", shuold: "should", shoul: "should",
    gonna: "going to", wanna: "want to", gotta: "have to", rn: "right now", pls: "please", plz: "please", cuz: "because", coz: "because", bc: "because", bcuz: "because",
    im: "i am", n: "and", doin: "doing", goin: "going", sth: "something", thx: "thanks", ty: "thanks", nah: "no", yea: "yes", yeah: "yes", ye: "yes",
    stonks: "stocks", stonk: "stock", mkt: "market", pf: "portfolio", ptf: "portfolio", recs: "recommendations", divs: "dividends", tmrw: "tomorrow", "2day": "today", b4: "before",
    va: "vad", vaa: "vad", e: "är", ja: "jag", nån: "någon", nåt: "något", hur: "hur", aktien: "aktie" };
  var VOCAB = ("portfolio portfölj insider insiders analyst analysts analytiker recommended recommend recommendation highly dividend dividends utdelning interest " +
    "volatile market marknaden börsen goal saving savings sparande short shorting blankning holdings innehav happened happen because profit invest investing should " +
    "either months thousand million miljon dropped crashed jumped moved moving explain buffer emergency index fund funds gold insurance timing today marker markers markera markör shares price").split(" ");
  function informal(q) {
    var t = String(q || "").replace(/\bp\s*\/\s*e\b/gi, "pe-tal").replace(/\bh\s*(?:and|&|n|o|och)\s*m\b/gi, "hm").replace(/[’`]/g, "'").replace(/\bw\/\s*/gi, "with ");
    t = t.replace(/(^|[^A-Za-z0-9åäöÅÄÖ])y(?=\s+(did|is|are|does|do|has|was|would)\b)/gi, "$1why");
    t = t.replace(/[A-Za-zåäöÅÄÖ0-9']+/g, function (w) {
      var lw = w.toLowerCase().replace(/'/g, "");
      if (SLANG.hasOwnProperty(lw) && w !== w.toUpperCase()) return SLANG[lw];
      if (SLANG.hasOwnProperty(lw) && lw.length <= 2) return SLANG[lw];
      return w;
    });
    return t;
  }
  function fixWords(ql) {
    return ql.replace(/[a-zåäö]{5,}/g, function (w) {
      if (STOP[w] || VOCAB.indexOf(w) >= 0) return w;
      var best = w, bd = 9;
      VOCAB.forEach(function (v) { if (v[0] !== w[0] || Math.abs(v.length - w.length) > 2 || w === v + "s" || v === w + "s" || w === v + "es") return; var d = dist(w, v); if (d <= (v.length >= 8 ? 2 : 1) && d < bd) { bd = d; best = v; } });
      return best;
    });
  }
  // How a name sounds, roughly: "klas olsson" and "clas ohlson" become the same
  function sound(w) {
    return w.replace(/é/g, "e").replace(/ph/g, "f").replace(/ck/g, "k").replace(/c/g, "k").replace(/q/g, "k").replace(/x/g, "ks").replace(/z/g, "s").replace(/w/g, "v")
      .replace(/([a-zåäö])h/g, "$1").replace(/(.)\1+/g, "$1");
  }
  // Edit distance with swapped letters counted as one change ("clsa" ~ "clas")
  function dist(a, b) {
    var m = a.length, n = b.length, d = [], i, j;
    if (Math.abs(m - n) > 3) return 9;
    for (i = 0; i <= m; i++) { d[i] = [i]; }
    for (j = 0; j <= n; j++) d[0][j] = j;
    for (i = 1; i <= m; i++) for (j = 1; j <= n; j++) {
      var c = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + c);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
    return d[m][n];
  }
  function allowed(len) { return len >= 9 ? 2 : len >= 5 ? 1 : 0; }
  function key(name) { return norm(short(name).replace(/\s+(ab|group|holding|plc|inc|corp|asa|oyj)\.?$/i, "")); }
  function tokens(q) {
    return q.toLowerCase().replace(/ø/g, "o").replace(/æ/g, "ae").replace(/\bvisa (?=(mig|min|mina|mitt|hur|vad|alla|de|dem|portfölj\w*|listan|en|ett|grafen|markör\w*)\b)/g, "show ").replace(/h\s*&\s*m/g, "hm").replace(/[’']s\b/g, "").replace(/[^a-z0-9åäöéü]+/g, " ").trim().split(" ").filter(Boolean);
  }
  // Every stock the question names, in the order they appear. Spelling mistakes and missing or extra spaces are fine
  // ("class ohlson" -> Clas Ohlson, "astra zenesca" -> AstraZeneca).
  function findStocks(q, ctx) {
    var cands = candidates(ctx), tk = tokens(q), hits = [];
    var keys = cands.map(function (c) { var k = key(c.name); return { c: c, k: k, s: sound(k), first: short(c.name).toLowerCase().split(/\s+/)[0].replace(/[^a-z0-9åäöéü]/g, "") }; });
    for (var i = 0; i < tk.length; i++) for (var len = 1; len <= 3 && i + len <= tk.length; len++) {
      var words = tk.slice(i, i + len);
      if (words.every(function (w) { return STOP[w]; })) continue;
      if (STOP[words[0]] || STOP[words[len - 1]]) continue;
      var joined = words.join(""), al = ALIAS.hasOwnProperty(joined) ? ALIAS[joined] : null;
      keys.forEach(function (o) {
        var d = 9;
        if (o.k === joined || (al && o.k === al)) d = 0;
        else if (len === 1 && o.first.length >= 5 && o.first === joined && o.first !== o.k && !FIRSTSTOP[joined]) d = 0.5;
        else if (o.k.length >= 5 && joined.length >= 4 && o.k[0] === joined[0]) { var x = dist(joined, o.k); if (x <= allowed(o.k.length)) d = x; }
        if (d > 0.5 && o.k.length >= 4 && joined.length >= 4) {
          var sj = sound(joined), sk = o.s;
          if (sj === sk) d = Math.min(d, 0.8); else if (sk.length >= 6 && sj[0] === sk[0]) { var y = dist(sj, sk); if (y <= allowed(sk.length)) d = Math.min(d, y + 0.5); }
        }
        if (d < 9) hits.push({ c: o.c, i: i, end: i + len, d: d, len: o.k.length });
      });
    }
    // a ticker counts only when typed in capitals (SAVE, not "save")
    cands.forEach(function (c) {
      var tick = c.symbol ? c.symbol.split(".")[0].replace(/-/g, " ") : "";
      if (tick.length >= 3 && (" " + q.replace(/[^A-Za-z0-9 ]/g, " ") + " ").indexOf(" " + tick + " ") >= 0) hits.push({ c: c, i: q.indexOf(tick) / 1000, end: q.indexOf(tick) / 1000, d: 0, len: 9, tick: true });
    });
    hits.sort(function (a, b) { return a.d / a.len - b.d / b.len || (b.end - b.i) - (a.end - a.i) || (b.c.owned ? 1 : 0) - (a.c.owned ? 1 : 0) || b.len - a.len; });
    var used = {}, taken = [], out = [];
    hits.forEach(function (h) {
      if (taken.indexOf(h.c) >= 0) return;
      if (!h.tick) { for (var j = h.i; j < h.end; j++) if (used[j]) return; for (j = h.i; j < h.end; j++) used[j] = 1; }
      taken.push(h.c); out.push(h);
    });
    return out.sort(function (a, b) { return a.i - b.i; }).map(function (h) { return h.c; });
  }
  function findStock(q, ctx) { return findStocks(q, ctx)[0] || null; }
  // For "did you mean": the closest names to the words typed, even when too far off to be sure
  function nearest(q, ctx) {
    var tk = tokens(q), best = [];
    candidates(ctx).forEach(function (c) {
      var k = key(c.name), d = 9;
      for (var i = 0; i < tk.length; i++) for (var len = 1; len <= 2 && i + len <= tk.length; len++) {
        var w = tk.slice(i, i + len);
        if (STOP[w[0]] || STOP[w[len - 1]]) continue;
        var j = w.join("");
        if (j.length >= 4 && k.length >= 4) d = Math.min(d, dist(j, k) / Math.max(k.length, 1) * 10);
        if (j.length >= 4 && k.indexOf(j) === 0) d = Math.min(d, 1);
      }
      if (d <= 3.5) best.push({ c: c, d: d });
    });
    return best.sort(function (a, b) { return a.d - b.d; }).slice(0, 3).map(function (x) { return x.c; });
  }
  function numbers(q) {
    var U = "miljoner|miljon|millions|million|mille|mil|mn|m|thousand|tusen|grand|lax|k";
    return (String(q).replace(/(\d)[\s ](?=\d{3}\b)/g, "$1").match(new RegExp("\\d+(?:[.,]\\d+)?(?:\\s*(?:" + U + ")(?![a-zåäö]))?", "gi")) || []).map(function (t) {
      var n = parseFloat(t.replace(",", ".")), u = (t.match(/[a-zåäö]+$/i) || [""])[0].toLowerCase();
      if (/^(k|tusen|thousand|grand|lax)$/.test(u)) n *= 1000; else if (u) n *= 1e6;
      return n;
    });
  }

  // What kind of company each one is, so the Agent can say when two picks are basically the same bet
  var KIND = {};
  [["Industry & machines", "abb alfalaval assaabloy atlascopco epiroc sandvik skf hexagon lifco indutrade nibe systemair munters alimak addtech beijeralma beijerref bufab electroluxprofessional engcon hexpol lagercrantz mycronic nolato sdiptech trelleborg troax alleima gränges dometic husqvarna thule mips instalco kone wärtsilä metso siemens caterpillar"],
   ["Trucks & cars", "volvo traton volvocar autoliv tesla bilia volkswagen mercedesbenz bmw ferrari ford generalmotors toyota rivian nio"], ["Mining & steel", "boliden ssab lundinmining lundingold"],
   ["Healthcare", "astrazeneca getinge sobi bioarctic xvivoperfusion camurus elekta hansabiopharma askerhealthcare addlife arjo medicover vitrolife sectra ambea attendo novonordisk genmab coloplast novartis roche johnsonjohnson pfizer elililly unitedhealth intuitivesurgical moderna"],
   ["Banks & finance", "handelsbanken nordea seb swedbank avanza nordnet eqt intrum danskebank dnb sampo hsbc visa mastercard jpmorganchase goldmansachs bankofamerica paypal coinbase"], ["Investment company", "investor industrivarden kinnevik berkshirehathaway latour lundbergföretagen bureequity ratos"],
   ["Telecom", "ericsson tele2 telia nokia telenor"], ["Tech & internet", "sinch truecaller ncab proactit ovzon hemnet spotify apple microsoft nvidia alphabet meta amazon hexatronic fingerprintcards smarteye limetechnologies vitec netflix amd intel broadcom tsmc palantir uber airbnb shopify salesforce oracle ibm adobe qualcomm supermicrocomputer armholdings micron snowflake crowdstrike dell zoom asml sap nordicsemiconductor sony alibaba strategymicrostrategy"],
   ["Games & gambling", "embracer evolution betsson kambi paradoxinteractive stillfront roblox nintendo taketwointeractive electronicarts gamestop"], ["Shops & consumer", "hm clasohlson axfood boozt electrolux essity skistar aak cloetta byggmax rusta pandora carlsberg mowi lvmh adidas nestlé unilever cocacola pepsico mcdonalds disney nike walmart costco starbucks homedepot proctergamble scandichotels"],
   ["Media", "mtg viaplay storytel"],
   ["Property", "fabege catena wihlborgs np3 sagax logistea heba atriumljungberg balder castellum hufvudstaden nyfosa pandox sbb wallenstam"], ["Defence", "saab rheinmetall kongsberggruppen lockheedmartin airbus boeing rocketlab"], ["Forest & paper", "sca holmen storaenso upm"], ["Security services", "securitas verisure loomis"],
   ["Building & construction", "ncc peab skanska afry sweco nobia"], ["Energy", "orrönenergy equinor akerbp neste fortum orsted vestas shell bp exxonmobil chevron"], ["Transport & shipping", "dsv maersk"], ["Services", "coor yara"],
   ["Fund", "avanzaglobal avanzazero"]].forEach(function (g) { g[1].split(" ").forEach(function (k) { KIND[k] = g[0]; }); });
  function kindOf(name) { return KIND[key(name)] || ""; }
  // What was talked about last, so "split it", "compare them" and "why that one" work
  var memo = { stocks: [], amount: null };
  // Dates and years are not amounts of money ("in March 2025", "2025-03-01", "since 2024")
  function noDates(q) {
    return String(q).replace(/\d{4}-\d{1,2}-\d{1,2}/g, " ").replace(/\b\d{1,2}[\/.]\d{1,2}[\/.]\d{2,4}\b/g, " ")
      .replace(/\b(19|20)\d{2}\b(?!\s*(kr|sek|kronor|:-))/gi, function (y, a, b, i, all) { return /(jan|feb|mar|apr|maj|may|jun|jul|aug|sep|okt|oct|nov|dec)\w*\.?\s*$|\b(in|since|from|sedan|år|year|till|until|by)\s*$/i.test(all.slice(0, i)) ? " " : y; });
  }
  // ---------- facts about one stock
  function quote(ctx, sym) { return sym && ctx.prices && ctx.prices.quotes ? ctx.prices.quotes[sym] : null; }
  function change(ctx, sym, days) {
    var q = quote(ctx, sym), s = ctx.charts && ctx.charts.daily && ctx.charts.daily[sym];
    if (!q || !s || !s.t.length) return null;
    var t0 = Math.floor((Date.now() - days * DAYMS) / 60000), p0 = null;
    for (var i = s.t.length - 1; i >= 0; i--) if (s.t[i] <= t0) { p0 = s.c[i]; break; }
    return p0 ? (q.price / p0 - 1) * 100 : null;
  }
  // How much the price usually moves in a month (from the last year of daily prices)
  function monthlySwing(ctx, sym) {
    var s = ctx.charts && ctx.charts.daily && ctx.charts.daily[sym];
    if (!s || s.t.length < 60) return null;
    var cut = s.t[s.t.length - 1] - 370 * 1440, r = [];
    for (var i = 1; i < s.t.length; i++) if (s.t[i] >= cut && s.t[i] - s.t[i - 1] < 6 * 1440) r.push(Math.log(s.c[i] / s.c[i - 1]));
    if (r.length < 40) return null;
    var m = r.reduce(function (a, b) { return a + b; }, 0) / r.length;
    var v = r.reduce(function (a, b) { return a + (b - m) * (b - m); }, 0) / (r.length - 1);
    return Math.sqrt(v) * Math.sqrt(21) * 100;
  }
  function views(ctx, stock) {
    var s = ((ctx.analysts && ctx.analysts.stocks) || []).filter(function (x) { return (stock.symbol && x.symbol === stock.symbol) || same(x.name, stock.name); })[0];
    var cut = new Date(Date.now() - 14 * DAYMS).toISOString().slice(0, 10);
    return s ? s.views.filter(function (v) { return String(v.date) >= cut; }) : [];
  }
  function targetValue(t) {
    var m = /^\s*([\d\s ]+(?:[.,]\d+)?)\s*(kr|SEK|USD|EUR|GBP|CHF|DKK|NOK)/.exec(t || "");
    return m ? { v: parseFloat(m[1].replace(/[\s ]/g, "").replace(",", ".")), cur: m[2] === "kr" ? "SEK" : m[2] } : null;
  }
  function stockFacts(ctx, stock) {
    var f = { stock: stock, q: quote(ctx, stock.symbol), ups: [], downs: [], lines: [] };
    var live = ctx.live || {};
    // banks
    var vs = views(ctx, stock), c = { buy: 0, hold: 0, sell: 0 };
    vs.forEach(function (v) { if (c[v.kind] != null) c[v.kind]++; });
    f.counts = c; f.views = vs;
    var tv = vs.filter(function (v) { return v.kind === "buy"; }).map(function (v) { return targetValue(v.target); }).filter(function (t) { return t && f.q && t.cur === (f.q.currency || "SEK"); });
    if (tv.length && f.q) { f.avgTarget = tv.reduce(function (a, t) { return a + t.v; }, 0) / tv.length; f.upside = (f.avgTarget / f.q.price - 1) * 100; }
    f.label = c.buy >= 2 && !c.sell ? "Highly recommended" : c.buy && c.sell ? "Mixed" : c.buy ? "Recommended" : c.sell ? "Not recommended" : vs.length ? "Hold" : "";
    if (c.buy) f.ups.push(c.buy + (c.buy === 1 ? " bank says" : " banks say") + " buy (last 2 weeks)" + (f.upside != null ? ", their targets average " + Math.round(f.avgTarget).toLocaleString("sv-SE") + " (" + pct(f.upside, 0) + " from today)" : ""));
    if (c.sell) f.downs.push(c.sell + (c.sell === 1 ? " bank says" : " banks say") + " sell (last 2 weeks)");
    if (f.upside != null && f.upside <= 0) f.downs.push("The price is already at or above the buying banks' average target");
    // news (week)
    var since = Date.now() - 7 * DAYMS;
    f.news = (live.news || []).filter(function (n) { return Date.parse(n.time) >= since && (n.companies || []).some(function (x) { return same(x, stock.name); }); });
    var pos = 0, neg = 0;
    f.news.forEach(function (n) { var e = (n.effects && Object.keys(n.effects).filter(function (k) { return same(k, stock.name); }).map(function (k) { return n.effects[k]; })[0]); if (e == null) e = n.effect || 0; if (e > 0) pos++; else if (e < 0) neg++; });
    if (pos) f.ups.push(pos + " news " + (pos === 1 ? "item looks" : "items look") + " positive this week");
    if (neg) f.downs.push(neg + " news " + (neg === 1 ? "item looks" : "items look") + " negative this week");
    // insiders (14 days)
    var ins = (live.insiders || []).filter(function (x) { return same(x.name, stock.name) && x.type === "Aktie"; });
    var bought = ins.filter(function (x) { return x.action === "bought"; }), sold = ins.filter(function (x) { return x.action === "sold"; });
    var sum = function (l) { return l.reduce(function (a, x) { return a + (x.amount || 0); }, 0); };
    f.insiders = ins;
    if (bought.length) f.ups.push("Insiders bought shares for " + kr(sum(bought)) + " (last 2 weeks)");
    if (sold.length) f.downs.push("Insiders sold shares for " + kr(sum(sold)) + " (last 2 weeks)");
    // short selling
    Object.keys(live.shorts || {}).forEach(function (k) { if (same(k, stock.name)) f.short = live.shorts[k]; });
    if (f.short && f.short.pct >= 2) f.downs.push("Funds bet against " + String(f.short.pct).replace(".", ",") + " % of the shares (short selling)");
    else if (f.short && f.short.prev != null && f.short.pct < f.short.prev) f.ups.push("Short selling went down to " + String(f.short.pct).replace(".", ",") + " %");
    // price
    f.m1 = change(ctx, stock.symbol, 31); f.y1 = change(ctx, stock.symbol, 365); f.swing = monthlySwing(ctx, stock.symbol);
    return f;
  }


  // ---------- what the sources say, and which way they lean (their view, never the app's pick)
  function sourceInfo(f) {
    var bySrc = {}, links = [];
    f.views.forEach(function (v) { var k = v.source || "News"; (bySrc[k] = bySrc[k] || []).push(v); if (v.url && links.length < 4 && !links.some(function (l) { return l.name === k; })) links.push({ name: k, url: v.url }); });
    f.news.forEach(function (n) { if (n.url && links.length < 5 && !links.some(function (l) { return l.name === n.source; })) links.push({ name: n.source, url: n.url }); });
    var pos = 0, neg = 0;
    f.news.forEach(function (n) { var e = n.effect || 0; if (e > 0) pos++; else if (e < 0) neg++; });
    var score = f.counts.buy - f.counts.sell * 1.5 + (pos - neg) * 0.5 + (f.upside != null ? Math.max(-1, Math.min(1, f.upside / 15)) : 0);
    var said = Object.keys(bySrc).map(function (k) {
      var byKind = { buy: [], hold: [], sell: [] };
      bySrc[k].forEach(function (v) { (byKind[v.kind] || byKind.hold).push(v.firm); });
      return ["buy", "hold", "sell"].filter(function (x) { return byKind[x].length; }).map(function (x) { return byKind[x].join(", ") + (byKind[x].length === 1 ? " says " : " say ") + x; }).join("; ") + " (via " + k + ")";
    });
    return { said: said, links: links, pos: pos, neg: neg, score: score, any: f.views.length + f.news.length > 0 };
  }
  function linksHtml(links) {
    return links.length ? '<div class="ag-src">Sources: ' + links.map(function (l) { return '<a href="' + esc(l.url) + '" target="_blank" rel="noopener">' + esc(l.name) + "</a>"; }).join(" · ") + "</div>" : "";
  }
  function leanSection(fs) {
    var info = fs.map(function (f) { var i = sourceInfo(f); i.f = f; return i; });
    var links = [];
    info.forEach(function (i) { i.links.forEach(function (l) { if (!links.some(function (x) { return x.name === l.name; })) links.push(l); }); });
    var lines = info.map(function (i) {
      var parts = i.said.slice();
      if (i.pos || i.neg) parts.push(i.pos + " positive / " + i.neg + " negative news this week");
      if (i.f.upside != null) parts.push("Buy targets average " + pct(i.f.upside, 0) + " from today");
      return "<li><b>" + esc(short(i.f.stock.name)) + ":</b> " + esc(parts.join(". ") || "nothing from the sources lately") + "</li>";
    }).join("");
    var with_ = info.filter(function (i) { return i.any; });
    var sorted = info.slice().sort(function (a, b) { return b.score - a.score; });
    var verdict;
    if (!with_.length) verdict = "None of the sources have said anything about these lately, so there's no lean either way.";
    else if (sorted[0].score - sorted[1].score < 1) verdict = "Honestly, the sources are pretty split here. Nothing clearly stands out.";
    else {
      var a = sorted[0], b = sorted[1], why = [];
      if (a.f.counts.buy > b.f.counts.buy) why.push("more banks say buy");
      if (a.f.counts.sell < b.f.counts.sell) why.push("fewer say sell");
      if (a.f.upside != null && b.f.upside != null && a.f.upside > b.f.upside + 3) why.push("the banks' targets are further above today's price");
      if (a.pos - a.neg > b.pos - b.neg) why.push("the news has been more positive");
      verdict = "Going by these sources, the one they lean toward is <b>" + esc(short(a.f.stock.name)) + "</b>" + (why.length ? " (" + esc(why.join(", ")) + ")" : "") + ".";
    }
    return '<div class="ag-sec ag-lean"><div class="ag-h">🔎 What the sources say</div><ul class="ag-list">' + lines + "</ul><p>" + verdict + "</p>" +
      '<p class="ag-note">That\'s the sources talking, not the app picking for you. Banks get it wrong pretty often, so use it as one piece of the puzzle.</p>' + linksHtml(links) + "</div>";
  }
  function leanOne(f) {
    var i = sourceInfo(f);
    if (!i.any) return "";
    var tone = i.score >= 1.5 ? "mostly positive" : i.score <= -1 ? "mostly negative" : "mixed";
    return '<div class="ag-sec ag-lean"><div class="ag-h">🔎 What the sources say</div>' + list(i.said.concat(i.pos || i.neg ? [i.pos + " positive / " + i.neg + " negative news this week"] : [])) +
      "<p>Overall the sources sound <b>" + tone + "</b> on " + esc(short(f.stock.name)) + ". That's their view, not the app's pick.</p>" + linksHtml(i.links) + "</div>";
  }


  // ---------- markers on the portfolio graph ("put a marker on 3 March 2025 called Started")
  var MONTHS = { jan: 1, januari: 1, january: 1, feb: 2, februari: 2, february: 2, mar: 3, mars: 3, march: 3, apr: 4, april: 4, may: 5, maj: 5, jun: 6, juni: 6, june: 6,
    jul: 7, juli: 7, july: 7, aug: 8, augusti: 8, august: 8, sep: 9, sept: 9, september: 9, oct: 10, okt: 10, oktober: 10, october: 10, nov: 11, november: 11, dec: 12, december: 12 };
  function iso(d) { return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2); }
  function parseDate(t, now) {
    now = now || new Date(); var m, y, d;
    if ((m = /(\d{4})-(\d{1,2})-(\d{1,2})/.exec(t))) return iso(new Date(+m[1], m[2] - 1, +m[3]));
    if ((m = /\b(\d{1,2})[\/.](\d{1,2})[\/.](\d{2,4})\b/.exec(t))) { y = +m[3]; if (y < 100) y += 2000; return iso(new Date(y, m[2] - 1, +m[1])); }
    var mn = "(" + Object.keys(MONTHS).join("|") + ")";
    if ((m = new RegExp("\\b(\\d{1,2})(?:st|nd|rd|th|:e|:a)?\\s+(?:of\\s+)?" + mn + "\\b\\.?(?:\\s+(\\d{4}))?").exec(t)) || (m = new RegExp("\\b" + mn + "\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b(?:,?\\s+(\\d{4}))?").exec(t))) {
      var day, mon;
      if (/^\d/.test(m[1])) { day = +m[1]; mon = MONTHS[m[2]]; } else { mon = MONTHS[m[1]]; day = +m[2]; }
      y = m[3] ? +m[3] : now.getFullYear(); d = new Date(y, mon - 1, day);
      if (!m[3] && d > now) d.setFullYear(y - 1);
      return iso(d);
    }
    if ((m = new RegExp("\\b" + mn + "\\s+(\\d{4})\\b").exec(t))) return iso(new Date(+m[2], MONTHS[m[1]] - 1, 1));
    if (/\b(today|idag|now|nu)\b/.test(t)) return iso(now);
    if (/\b(yesterday|igår)\b/.test(t)) return iso(new Date(now - DAYMS));
    if ((m = /\b(\d+|a|an|one|en|ett)\s+(day|days|dag|dagar|week|weeks|vecka|veckor|month|months|månad|månader|year|years|år)\s+(ago|sedan)\b/.exec(t))) {
      var n = /^\d+$/.test(m[1]) ? +m[1] : 1, u = m[2][0]; d = new Date(now);
      if (u === "d") d.setDate(d.getDate() - n); else if (u === "w" || u === "v") d.setDate(d.getDate() - 7 * n); else if (u === "m") d.setMonth(d.getMonth() - n); else d.setFullYear(d.getFullYear() - n);
      return iso(d);
    }
    if (/\blast week|förra veckan\b/.test(t)) return iso(new Date(now - 7 * DAYMS));
    if (/\blast month|förra månaden\b/.test(t)) { d = new Date(now); d.setMonth(d.getMonth() - 1); return iso(d); }
    return null;
  }
  function markerLabel(raw) {
    var m = /["“”'‘’]([^"“”'‘’]{1,30})["“”'‘’]/.exec(raw) || /\b(?:called|named|label(?:led)?|saying|that says|as|kallad|som heter|med texten|som)\s+(.{1,30}?)\s*(?:\b(?:on|at|for|from|den|på)\b.*)?[.!?]*$/i.exec(raw) || /:\s*(.{1,30})$/.exec(raw);
    var l = m ? m[1].trim() : "";
    if (!l || /^\d/.test(l) || MONTHS[l.toLowerCase()]) return "";
    return l.charAt(0).toUpperCase() + l.slice(1);
  }
  function markerAnswer(q, raw, ctx) {
    var list0 = ctx.markers || [];
    if (/\b(remove|delete|clear|ta bort|radera)\b/.test(q)) {
      if (/\ball\b|\balla\b/.test(q)) return { html: '<p class="ag-open">Done, I removed all ' + list0.length + " markers from your graph.</p>", action: { type: "markers-clear" } };
      var hit = list0.filter(function (m) { return q.indexOf(m.label.toLowerCase()) >= 0; })[0];
      if (!hit) return { html: '<p class="meta">Which one? Your markers: ' + (list0.length ? esc(list0.map(function (m) { return m.label + " (" + m.d + ")"; }).join(", ")) : "none yet") + "</p>" };
      return { html: '<p class="ag-open">Done, I removed the "' + esc(hit.label) + '" marker.</p>', action: { type: "marker-remove", d: hit.d, label: hit.label } };
    }
    if (/\b(show|list|what are|which|visa|vilka)\b/.test(q) && !parseDate(q)) {
      return { html: list0.length ? '<p class="ag-open">Here are your markers:</p>' + list(list0.map(function (m) { return m.label + " · " + m.d; })) : '<p class="meta">You don\'t have any markers yet. Try "put a marker on 1 March called Started".</p>' };
    }
    var date = parseDate(q), label = markerLabel(raw);
    // "mark when I bought Saab" -> the bought date of that holding
    var st = findStocks(raw.replace(/["“”'‘’][^"“”'‘’]*["“”'‘’]/g, ""), ctx)[0];
    if (!date && st && /bought|köpte|buy|köp/.test(q)) {
      var h = (ctx.holdings || []).filter(function (x) { return same(x.name, st.name); })[0];
      if (h && h.bought) { date = String(h.bought).slice(0, 10); label = label || "Bought " + short(st.name); }
      else return { html: '<p class="meta">I don\'t know when you bought ' + esc(short(st.name)) + '. Add the date under Portfolio (edit the holding), or tell me: "marker on 3 March called Bought ' + esc(short(st.name)) + '".</p>' };
    }
    if (!date) return { html: '<p class="meta">Sure, which date? Something like "put a marker on 3 March 2025 called Started", "marker today: payday" or "marker 2 weeks ago called Sold Volvo".</p>' };
    if (date > iso(new Date())) return { html: '<p class="meta">That date (' + esc(date) + ') is in the future. The graph only goes up to today.</p>' };
    label = label || "Marker";
    return { html: '<p class="ag-open">Done ✅ I put a marker called <b>' + esc(label) + "</b> on " + esc(date) + '. You\'ll see it on your graph in Portfolio.</p><p class="ag-note">Say "remove the ' + esc(label) + ' marker" if you want it gone.</p>', action: { type: "marker-add", d: date, label: label } };
  }


  // ---------- "what's a reasonable price to sell Volvo?": the levels the sources and the price history point to
  function allTargets(ctx, stock, cur) {
    var st = ((ctx.analysts && ctx.analysts.stocks) || []).filter(function (x) { return (stock.symbol && x.symbol === stock.symbol) || same(x.name, stock.name); })[0];
    return (st ? st.views : []).map(function (v) { var t = targetValue(v.target); return t && t.cur === cur ? { v: v, t: t.v } : null; }).filter(Boolean)
      .sort(function (a, b) { return String(b.v.date).localeCompare(String(a.v.date)); });
  }
  function yearRange(ctx, sym) {
    var s = ctx.charts && ctx.charts.daily && ctx.charts.daily[sym];
    if (!s || !s.t.length) return null;
    var cut = s.t[s.t.length - 1] - 365 * 1440, lo = Infinity, hi = -Infinity, ath = -Infinity;
    for (var i = 0; i < s.t.length; i++) { ath = Math.max(ath, s.c[i]); if (s.t[i] >= cut) { lo = Math.min(lo, s.c[i]); hi = Math.max(hi, s.c[i]); } }
    return lo < Infinity ? { lo: lo, hi: hi, ath: ath } : null;
  }
  function priceAnswer(q, ctx, stock, mode) {
    var f = stockFacts(ctx, stock), qt = f.q, name = short(stock.name);
    if (!qt) return '<p class="meta">I don\'t have a price for ' + esc(name) + " right now, so I can't say much about levels. Try again in a minute.</p>";
    var cur = qt.currency || "SEK", unit = cur === "SEK" ? "kr" : cur, p = qt.price;
    var money = function (n) { return Number(n).toLocaleString("sv-SE", { maximumFractionDigits: n < 100 ? 2 : 0 }) + " " + unit; };
    var vs = function (n) { return pct((n / p - 1) * 100, 0) + " from today"; };
    var now = ["Today: " + money(p) + (qt.prevClose ? " (" + pct((p / qt.prevClose - 1) * 100) + " today)" : "")];
    var yr = yearRange(ctx, stock.symbol);
    if (yr) {
      now.push("Past year: lowest " + money(yr.lo) + ", highest " + money(yr.hi) + ". Today it's " + Math.round((p - yr.lo) / Math.max(yr.hi - yr.lo, 1e-9) * 100) + " % of the way from the low to the high.");
      if (yr.ath > yr.hi * 1.02) now.push("Highest in the app's history: " + money(yr.ath) + " (" + vs(yr.ath) + ").");
    }
    if (f.swing != null) now.push("It usually moves about ±" + f.swing.toFixed(0) + " % in a month, so ±" + Math.round(p * f.swing / 100).toLocaleString("sv-SE") + " " + unit + " from today is normal without any news.");
    var tg = allTargets(ctx, stock, cur), tl = tg.map(function (x) { return x.v.firm + " (" + String(x.v.rating).replace(/\s*\(.*\)\s*/g, "").toLowerCase() + "): " + money(x.t) + ", " + vs(x.t) + " · " + (x.v.source || "") + ", " + x.v.date; });
    var banks = "";
    if (tg.length) {
      var vals = tg.map(function (x) { return x.t; }), avg = vals.reduce(function (a, b) { return a + b; }, 0) / vals.length;
      banks = list(tl) + '<p>' + (tg.length > 1 ? "Average target <b>" + esc(money(avg)) + "</b> (" + esc(vs(avg)) + "), lowest " + esc(money(Math.min.apply(null, vals))) + ", highest " + esc(money(Math.max.apply(null, vals))) + "." : "Only one target so far.") +
        " " + (avg > p * 1.03 ? "So the banks think it's worth more than today's price." : avg < p * 0.97 ? "So the banks think it's worth less than today's price." : "So the banks think today's price is about right.") + "</p>";
    } else banks = '<p class="meta">No bank has published a target for ' + esc(name) + " in the app's sources lately. A target is the price a bank thinks it'll reach in about 12 months.</p>";
    var h = owned(ctx, stock), mine = [];
    if (h) {
      var val = ctx.value(h), prof = ctx.profit ? ctx.profit(h) : null;
      if (h.shares > 0 && h.paid > 0) {
        var avgPaid = h.paid / h.shares;
        mine.push("You paid about " + money(avgPaid) + " per share on average, so today you're " + (p >= avgPaid ? "up " : "down ") + pct((p / avgPaid - 1) * 100, 0).replace(/^[+−]/, "") + ".");
        if (tg.length) mine.push("If it reached the banks' average target, your " + h.shares + " shares would be worth about " + kr(avg * h.shares * (cur === "SEK" ? 1 : val / (p * h.shares || 1))) + ".");
        mine.push("Selling below " + money(avgPaid) + " would mean a loss; above it, a profit.");
      } else {
        mine.push("You own about " + kr(val) + " of it" + (prof != null ? ", " + (prof >= 0 ? "a profit of " : "a loss of ") + kr(Math.abs(prof)) : "") + ".");
        mine.push("Add how many shares you own and what you paid under Portfolio and I can show your break-even price.");
      }
      if (ctx.total) mine.push("It's " + (val / ctx.total * 100).toFixed(0) + " % of your portfolio" + (val / ctx.total > 0.2 ? ", which is a lot in one company. Some people sell part of it just to bring that down." : "."));
    }
    var how = mode === "buy" ? [
      "Some people pick a level and put in a limit order below today's price, so it only buys if the price comes down to it.",
      "Others buy in steps, for example a third now and the rest over a few months, so one bad day doesn't decide everything.",
      "If the price is already near or above the banks' targets, there's less room left by their own estimates."
    ] : mode === "sell" ? [
      "Many decide a selling price in advance, so the decision isn't made in a panic or in a rush. Some use the banks' average target as a reference.",
      "Some sell in steps: part at one price, part higher up, so they don't have to get the top exactly right.",
      "What you paid doesn't change what the company is worth today. The useful question is: would I buy it at today's price?",
      "Selling because it has become too big a part of your money is also a common reason."
    ] : [
      "A target is a 12-month guess, and banks change them often.",
      "Nobody knows how high it can go. The past year's range shows what's been normal recently."
    ];
    var title = mode === "sell" ? "A reasonable price to sell " + name + "?" : mode === "buy" ? "A good price to buy " + name + "?" : "What is " + name + " worth?";
    return '<p class="ag-open">I can\'t name a price for you, but here\'s what the sources and the price history say:</p><div class="ag-title">' + esc(title) + "</div>" +
      section("Where it is now", list(now)) + section("What the banks think it's worth", banks) + (mine.length ? section("Your side", list(mine)) : "") +
      section("How people usually think about it", list(how)) +
      '<p class="ag-note">The targets are the banks\' opinions, not the app\'s. They\'re often wrong, so treat them as one reference point among others.</p>' + linksHtml(sourceInfo(f).links);
  }

  // ---------- answers
  function section(title, body) { return body ? '<div class="ag-sec"><div class="ag-h">' + esc(title) + "</div>" + body + "</div>" : ""; }
  function list(items, cls) { return items.length ? '<ul class="ag-list ' + (cls || "") + '">' + items.map(function (x) { return "<li>" + esc(x) + "</li>"; }).join("") + "</ul>" : ""; }
  function newsList(f, max) {
    return f.news.slice(0, max || 3).map(function (n) {
      var e = n.effect || 0;
      return '<div class="ag-news"><span class="live-eff ' + (e > 0 ? "pos" : e < 0 ? "neg" : "") + '">' + (e > 0 ? "▲" : e < 0 ? "▼" : "•") + "</span> " + esc(n.summary || n.title) +
        ' <a href="' + esc(n.url) + '" target="_blank" rel="noopener">' + esc(n.source) + "</a></div>";
    }).join("");
  }
  function owned(ctx, stock) { return (ctx.holdings || []).filter(function (h) { return same(h.name, stock.name); })[0]; }

  function decision(q, ctx, stock) {
    var f = stockFacts(ctx, stock), h = owned(ctx, stock), tot = ctx.total || 0, nums = numbers(noDates(q));
    var cur = f.q ? (f.q.currency === "SEK" || !f.q.currency ? "kr" : f.q.currency) : "kr";
    var me = [];
    if (h) {
      var v = ctx.value(h), share = tot ? v / tot * 100 : 0, p = ctx.profit ? ctx.profit(h) : null;
      me.push("You own about " + kr(v) + " of " + short(stock.name) + ", " + share.toFixed(0) + " % of your portfolio" + (p != null ? ", with " + (p >= 0 ? "a profit of " : "a loss of ") + kr(Math.abs(p)) : "") + ".");
      if (share >= 20) f.downs.push("It is already " + share.toFixed(0) + " % of your money, so a fall in this one stock would hit you hard");
    } else me.push("You don't own any " + short(stock.name) + " yet.");
    var amount = nums.filter(function (n) { return n >= 100; })[0] || memo.amount;
    if (amount && tot) me.push("Putting in " + kr(amount) + " would make it about " + ((amount + (h ? ctx.value(h) : 0)) / (tot + amount) * 100).toFixed(0) + " % of your portfolio" + (amount > tot ? " (" + kr(amount) + " is more than everything you have invested today, " + kr(tot) + ")" : "") + ".");
    if (f.swing != null) {
      f.downs.push("It usually moves about ±" + f.swing.toFixed(0) + " % in a month" + (amount ? ", so " + kr(amount) + " could be worth about " + kr(amount * (1 - f.swing / 100)) + "–" + kr(amount * (1 + f.swing / 100)) + " a month later" : ""));
    }
    var price = f.q ? "Price " + Number(f.q.price).toLocaleString("sv-SE", { maximumFractionDigits: 2 }) + " " + cur + (f.m1 != null ? " · 1 month " + pct(f.m1) : "") + (f.y1 != null ? " · 1 year " + pct(f.y1) : "") : "";
    return '<p class="ag-open">Here\'s the lowdown on ' + esc(short(stock.name)) + ":</p>" + '<div class="ag-title">' + esc(short(stock.name)) + (f.label ? ' <span class="pill ' + (f.label === "Highly recommended" ? "rec2" : f.label === "Recommended" ? "rec1" : f.label === "Not recommended" ? "rec0" : "") + '">' + esc(f.label) + "</span>" : "") + "</div>" +
      (price ? '<div class="meta">' + esc(price) + "</div>" : "") +
      (kindOf(stock.name) ? '<div class="meta">' + esc(kindOf(stock.name)) + "</div>" : "") +
      section("The good stuff", list(f.ups, "up")) + section("Watch out for", list(f.downs, "down")) +
      (!f.ups.length && !f.downs.length ? '<p class="meta">Pretty quiet: no bank ratings, news or insider trades about it lately.</p>' : "") +
      leanOne(f) + section("Your side", list(me)) + section("News this week", newsList(f, 3)) +
      '<p class="ag-note">Whether to buy is your call, not mine. It depends on how long the money stays in and how big a drop you can handle. The banks\' ratings are just their opinions. A rule of thumb lots of long-term savers use: don\'t let one stock become a big chunk of your savings.</p>';
  }

  // Two or more stocks side by side: the same facts in one table, then each one's points
  function compare(q, ctx, stocks) {
    var tot = ctx.total || 0, amount = numbers(noDates(q)).filter(function (n) { return n >= 100; })[0] || memo.amount;
    var fs = stocks.slice(0, 3).map(function (st) { return stockFacts(ctx, st); });
    function cell(t, cls) { return "<td" + (cls ? ' class="' + cls + '"' : "") + ">" + esc(t) + "</td>"; }
    function row(label, fn) { return "<tr><th>" + esc(label) + "</th>" + fs.map(function (f) { var r = fn(f); return typeof r === "string" ? cell(r) : cell(r[0], r[1]); }).join("") + "</tr>"; }
    function sgn(n, d) { return n == null ? "–" : [pct(n, d), n >= 0 ? "pos" : "neg"]; }
    var rows = [
      row("Kind of company", function (f) { return kindOf(f.stock.name) || "–"; }),
      row("Banks (2 weeks)", function (f) { var c = f.counts, p = []; if (c.buy) p.push(c.buy + " buy"); if (c.hold) p.push(c.hold + " hold"); if (c.sell) p.push(c.sell + " sell"); return p.join(" · ") || "No ratings"; }),
      row("Banks' buy targets", function (f) { return f.upside == null ? "–" : [pct(f.upside, 0) + " from today", f.upside >= 0 ? "pos" : "neg"]; }),
      row("Price, 1 month", function (f) { return sgn(f.m1); }),
      row("Price, 1 year", function (f) { return sgn(f.y1); }),
      row("Usual swing in a month", function (f) { return f.swing == null ? "–" : "±" + f.swing.toFixed(0) + " %"; }),
      row("News this week", function (f) { var p = 0, n = 0; f.news.forEach(function (x) { var e = x.effect || 0; if (e > 0) p++; else if (e < 0) n++; }); return f.news.length ? (p + " ▲ · " + n + " ▼ · " + (f.news.length - p - n) + " neutral") : "None"; }),
      row("Insiders (2 weeks)", function (f) {
        var b = 0, s2 = 0; f.insiders.forEach(function (x) { if (x.action === "bought") b += x.amount || 0; else if (x.action === "sold") s2 += x.amount || 0; });
        return b && !s2 ? ["Bought " + kr(b), "pos"] : s2 && !b ? ["Sold " + kr(s2), "neg"] : b ? "Bought " + kr(b) + ", sold " + kr(s2) : "None";
      }),
      row("Short selling", function (f) { return f.short ? String(f.short.pct).replace(".", ",") + " % of shares" : "None reported"; }),
      row("You own", function (f) { var h = owned(ctx, f.stock); return h ? kr(ctx.value(h)) + (tot ? " (" + (ctx.value(h) / tot * 100).toFixed(0) + " %)" : "") : "No"; })
    ];
    if (amount && tot) rows.push(row("With " + kr(amount) + " more", function (f) { var h = owned(ctx, f.stock); return "≈" + ((amount + (h ? ctx.value(h) : 0)) / (tot + amount) * 100).toFixed(0) + " % of your portfolio"; }));
    var head = "<tr><th></th>" + fs.map(function (f) { return '<th class="ag-col">' + esc(short(f.stock.name)) + (f.label ? '<br><span class="pill ' + (f.label === "Highly recommended" ? "rec2" : f.label === "Recommended" ? "rec1" : f.label === "Not recommended" ? "rec0" : "") + '">' + esc(f.label) + "</span>" : "") + "</th>"; }).join("") + "</tr>";
    var each = fs.map(function (f) {
      return '<div class="ag-sec"><div class="ag-h">' + esc(short(f.stock.name)) + "</div>" + list(f.ups, "up") + list(f.downs, "down") + (!f.ups.length && !f.downs.length ? '<p class="meta">Nothing special in the app\'s sources right now.</p>' : "") + "</div>";
    }).join("");
    var money = [];
    if (amount) {
      if (tot && amount > tot) money.push("Heads up: " + kr(amount) + " is more than everything you've invested so far (" + kr(tot) + "). All in one stock, that one company would be about " + (amount / (tot + amount) * 100).toFixed(0) + " % of your money.");
      var kinds = fs.map(function (f) { return kindOf(f.stock.name); });
      if (fs.length >= 2 && kinds[0] && kinds.every(function (k) { return k === kinds[0]; })) money.push("These are all " + kinds[0].toLowerCase() + " companies, so they often go up and down together. Splitting between them spreads the risk less than it looks.");
      if (fs.length >= 2 && tot) money.push("Split evenly between " + fs.map(function (f) { return short(f.stock.name); }).join(" and ") + ", each part would be about " + (amount / fs.length / (tot + amount) * 100).toFixed(0) + " % of your money.");
      var sw = fs.filter(function (f) { return f.swing != null; });
      if (sw.length) money.push("In a normal month, " + kr(amount) + " could move about " + sw.map(function (f) { return "±" + kr(amount * f.swing / 100) + " in " + short(f.stock.name); }).join(", or ") + ".");
    }
    return '<p class="ag-open">Alright, here\'s how they stack up' + (stocks.length > 3 ? " (the first 3; name the ones you want if you meant others)" : "") + ":</p>" +
      '<div class="ag-title">' + esc(fs.map(function (f) { return short(f.stock.name); }).join(" vs ")) + "</div>" +
      '<div class="ag-tw"><table class="ag-table">' + head + rows.join("") + "</table></div>" + leanSection(fs) + each +
      (money.length ? section("About your " + kr(amount), list(money)) : "") +
      '<p class="ag-note">I won\'t pick one for you. That depends on your plan, how long the money stays in and how big a drop you can handle. ' +
      "The banks' ratings are just their opinions. Lots of long-term savers spread their money over several kinds of companies, or a broad fund, so one company's bad news doesn't hurt as much.</p>";
  }
  function why(q, ctx, stock) {
    var f = stockFacts(ctx, stock), d = f.q && f.q.prevClose ? (f.q.price / f.q.prevClose - 1) * 100 : null, w = change(ctx, stock.symbol, 7);
    return '<div class="ag-title">What\'s going on with ' + esc(short(stock.name)) + "?</div>" +
      '<div class="meta">' + (d != null ? "Today " + pct(d) : "") + (w != null ? " · Week " + pct(w) : "") + "</div>" +
      (f.news.length ? section("News this week", newsList(f, 5)) : '<p class="meta">I couldn\'t find any news about it this week. When a stock moves without news, it\'s often just the whole market or its sector moving.</p>') +
      (f.insiders.length ? section("Insider trades (2 weeks)", list(f.insiders.slice(0, 3).map(function (x) { return x.role + " " + x.person + " " + (x.action || x.kind) + (x.amount ? " for " + kr(x.amount) : "") + " (" + x.date + ")"; }))) : "");
  }
  function analystsAnswer(q, ctx, stock) {
    var f = stockFacts(ctx, stock);
    if (!f.views.length) return '<div class="ag-title">' + esc(short(stock.name)) + '</div><p class="meta">No bank has said anything about it in the last 2 weeks, at least not that I\'ve seen.</p>';
    return '<div class="ag-title">What the banks say about ' + esc(short(stock.name)) + "</div>" + (f.label ? '<div class="meta">' + esc(f.label) + (f.upside != null ? " · average buy target " + pct(f.upside, 0) + " from today" : "") + "</div>" : "") +
      list(f.views.map(function (v) { return v.firm + ": " + v.rating + (v.target ? ", target " + v.target : "") + " (" + v.date + ")"; }));
  }
  function insidersAnswer(q, ctx, stock) {
    var live = ctx.live || {}, l = (live.insiders || []).filter(function (x) { return x.type === "Aktie" && (x.action === "bought" || x.action === "sold") && (!stock || same(x.name, stock.name)); });
    if (!stock) { var mine = (ctx.holdings || []).map(function (h) { return h.name; }); l = l.filter(function (x) { return mine.some(function (m) { return same(m, x.name); }); }); }
    return '<div class="ag-title">Insider trades' + (stock ? " in " + esc(short(stock.name)) : " in your stocks") + " (2 weeks)</div>" +
      (l.length ? list(l.slice(0, 8).map(function (x) { return short(x.name) + ": " + x.role + " " + x.person + " " + x.action + (x.amount ? " shares for " + kr(x.amount) : " shares") + " (" + x.date + ")"; })) : '<p class="meta">Nothing in the last 2 weeks.</p>') +
      '<p class="ag-note">From Finansinspektionen\'s insider register. Bosses buy and sell for all kinds of reasons (taxes, bonuses, a new house), so one trade doesn\'t mean much on its own.</p>';
  }
  function shortsAnswer(q, ctx, stock) {
    var live = ctx.live || {}, rows = [];
    Object.keys(live.shorts || {}).forEach(function (k) {
      var s = live.shorts[k];
      if (stock ? same(k, stock.name) : (ctx.holdings || []).some(function (h) { return same(h.name, k); })) rows.push(short(k) + ": " + String(s.pct).replace(".", ",") + " % of the shares" + (s.prev != null ? " (was " + String(s.prev).replace(".", ",") + " %)" : "") + " (" + s.date + ")");
    });
    return '<div class="ag-title">Short selling' + (stock ? " in " + esc(short(stock.name)) : " in your stocks") + "</div>" + (rows.length ? list(rows) : '<p class="meta">Nobody\'s reported betting against them (FI only shows positions of 0.1 % and up).</p>') +
      '<p class="ag-note">Short selling means funds bet that the price will fall. From Finansinspektionen.</p>';
  }
  function portfolioAnswer(q, ctx) {
    var hs = (ctx.holdings || []).filter(function (h) { return h.type !== "Cash"; });
    if (!hs.length) return '<p class="meta">Add what you own under Portfolio first, then I can tell you how it\'s doing.</p>';
    var tot = ctx.total || 0, rows = hs.map(function (h) { var v = ctx.value(h), q = quote(ctx, h.ticker); return { h: h, v: v, d: q && q.prevClose ? (q.price / q.prevClose - 1) * 100 : null, p: ctx.profit ? ctx.profit(h) : null }; });
    rows.sort(function (a, b) { return b.v - a.v; });
    var big = rows[0], profit = rows.filter(function (r) { return r.p != null; }).reduce(function (a, r) { return a + r.p; }, 0), withP = rows.filter(function (r) { return r.p != null; }).length;
    var foreign = rows.filter(function (r) { return /foreign|global|us/i.test(r.h.type || "") || (r.h.ticker && r.h.ticker.indexOf(".") < 0); }).reduce(function (a, r) { return a + r.v; }, 0);
    var today = rows.filter(function (r) { return r.d != null; }).sort(function (a, b) { return b.d - a.d; });
    var facts = ["Worth about " + kr(tot) + " in " + hs.length + (hs.length === 1 ? " holding" : " holdings") + "."];
    if (withP) facts.push("Your profit" + (withP < rows.length ? " (" + withP + " of " + rows.length + " holdings)" : "") + ": " + (profit >= 0 ? "+" : "−") + kr(Math.abs(profit)) + ".");
    facts.push("Biggest: " + short(big.h.name) + ", " + (big.v / tot * 100).toFixed(0) + " % of the total.");
    if (tot) facts.push("About " + (foreign / tot * 100).toFixed(0) + " % is outside Sweden.");
    if (today.length === 1) facts.push("Today: " + short(today[0].h.name) + " " + pct(today[0].d) + ".");
    else if (today.length) facts.push("Today: best " + short(today[0].h.name) + " " + pct(today[0].d) + ", worst " + short(today[today.length - 1].h.name) + " " + pct(today[today.length - 1].d) + ".");
    return '<p class="ag-open">Here\'s how your stuff is doing:</p><div class="ag-title">Your portfolio</div>' + list(facts) +
      (big.v / tot >= 0.25 ? '<p class="ag-note">' + esc(short(big.h.name)) + " is a big chunk of your money. If you spread it over more stocks or a broad fund, one company's bad day won't hit you as hard.</p>" : "");
  }
  function goalAnswer(q, ctx) {
    if (!root.SNPlan) return "";
    var n = numbers(noDates(q)), monthly = null, goal = null;
    n.forEach(function (x) { if (x >= 50000 && goal === null) goal = x; else if (x < 50000 && x >= 100 && monthly === null) monthly = x; });
    goal = goal || ctx.goal || 500000; monthly = monthly == null ? 3000 : monthly;
    var p = SNPlan.plan(ctx.total || 0, monthly, goal);
    return '<div class="ag-title">Saving ' + kr(monthly) + " a month towards " + kr(goal) + "</div>" + '<div class="meta">Starting from ' + kr(ctx.total || 0) + " (what you have now)</div>" + SNPlan.resultHtml(p) + '<p class="ag-note">' + esc(SNPlan.note) + "</p>";
  }
  function highlyAnswer(q, ctx) {
    var l = (ctx.live && ctx.live.highly) || [], amount = numbers(noDates(q)).filter(function (n) { return n >= 100; })[0] || memo.amount;
    var out = '<p class="ag-open">' + (amount ? "I won't pick for you, but here's where the banks are leaning right now. These are the ones they like:" : "These are the ones the banks like right now:") + "</p>" +
      '<div class="ag-title">Banks\' favourites</div>' +
      (l.length ? list(l.map(function (x) { return short(x.name) + (kindOf(x.name) ? " (" + kindOf(x.name).toLowerCase() + ")" : "") + ": " + x.firms.join(", ") + " say buy" + (x.upside != null ? ", targets " + pct(x.upside, 0) + " from today" : ""); })) : '<p class="meta">None right now.</p>') +
      '<p class="ag-note">That means 2 or more banks said buy and none said sell in the last 2 weeks. Banks get it wrong too, so treat it as a starting point.</p>';
    var ex = [];
    if (l.length >= 2) ex.push("Compare " + short(l[0].name) + " and " + short(l[1].name));
    ex.push(amount ? "How should I split " + kr(amount) + "?" : "How should I split my money?");
    ex.push("What makes a good buy?");
    return { html: out, examples: ex, stocks: l.map(function (x) { return x.name; }) };
  }

  // ---------- general questions: plain explanations (never a pick)
  function stockRows(ctx) {
    var seen = {};
    return ((ctx.prices && ctx.prices.catalog) || []).filter(function (c) { var k = norm(c.name); if (!/stock/i.test(c.type || "") || seen[k]) return false; seen[k] = 1; return true; }).map(function (c) {
      var q = quote(ctx, c.symbol); return { c: c, d: q && q.prevClose ? (q.price / q.prevClose - 1) * 100 : null };
    });
  }
  function marketAnswer(q, ctx) {
    var r = stockRows(ctx).filter(function (x) { return x.d != null && /swedish/i.test(x.c.type || ""); });
    if (!r.length) r = stockRows(ctx).filter(function (x) { return x.d != null; });
    if (!r.length) return '<p class="meta">No prices loaded yet. Pull down to refresh and ask again.</p>';
    r.sort(function (a, b) { return b.d - a.d; });
    var up = r.filter(function (x) { return x.d > 0; }).length, avg = r.reduce(function (a, x) { return a + x.d; }, 0) / r.length;
    var top = r.slice(0, 3).map(function (x) { return short(x.c.name) + " " + pct(x.d); }), low = r.slice(-3).reverse().map(function (x) { return short(x.c.name) + " " + pct(x.d); });
    var news = ((ctx.live && ctx.live.news) || []).slice(0, 3).map(function (n) { return n.summary || n.title; });
    return '<div class="ag-title">The market today</div><div class="meta">' + r.length + " Swedish stocks the app follows: " + up + " up, " + (r.length - up) + " down, on average " + pct(avg) + "</div>" +
      section("Up the most", list(top, "up")) + section("Down the most", list(low, "down")) + (news.length ? section("Latest news", list(news)) : "");
  }
  function swingAnswer(q, ctx) {
    var r = stockRows(ctx).map(function (x) { x.s = monthlySwing(ctx, x.c.symbol); return x; }).filter(function (x) { return x.s != null; });
    if (!r.length) return '<p class="meta">Not enough price history loaded yet.</p>';
    r.sort(function (a, b) { return a.s - b.s; });
    var f = function (x) { return short(x.c.name) + " ±" + x.s.toFixed(0) + " %"; };
    return '<div class="ag-title">How much stocks usually move in a month</div>' + section("Calmest", list(r.slice(0, 5).map(f))) + section("Moves the most", list(r.slice(-5).reverse().map(f))) +
      '<p class="ag-note">From the last year of prices. A calm past is no promise: any single company can drop on bad news. A broad fund usually moves less than one stock.</p>';
  }
  function goodBuyAnswer() {
    return '<p class="ag-open">Good question. There\'s no magic formula, but this is what people usually check before buying:</p>' +
      list(["Do you get what the company does, and do you think people will still need it in 10 years?",
        "What do the banks say, and is the price already near their targets? (Ask me about any stock.)",
        "Any news lately? Big stuff like profit warnings, a CEO leaving or a huge order can change the picture.",
        "How much does it usually swing? A stock that moves ±15 % a month will test your nerves.",
        "How does it fit with what you already own? More of the same kind of company doesn't spread your risk.",
        "Are you happy holding it for years, even if it drops 30 % at some point?"]) +
      '<p class="ag-note">Pick a stock and ask "what about X?" and I\'ll go through most of this for you.</p>';
  }
  function splitAnswer(q, ctx) {
    var amount = numbers(noDates(q)).filter(function (n) { return n >= 100; })[0] || memo.amount, tot = ctx.total || 0;
    var names = memo.stocks || [], groups = {};
    names.forEach(function (n) { var k = kindOf(n) || "Other"; (groups[k] = groups[k] || []).push(short(n)); });
    var gl = Object.keys(groups).map(function (k) { return k + ": " + groups[k].join(", "); });
    var tips = ["Don't put it all in one company. Even solid companies drop 20–30 % sometimes.",
      "Mix different kinds of companies. Ones in the same business tend to rise and fall together.",
      "Lots of people put a chunk in a broad index fund and use the rest on a few stocks they actually follow.",
      "Keep aside money you might need soon. Stocks are for money that can stay in for years."];
    var math = [];
    if (amount) {
      [2, 3, 4, 5].forEach(function (n) { math.push("Over " + n + ": about " + kr(amount / n) + " each"); });
      if (tot) math.push("You have " + kr(tot) + " invested right now, so " + kr(amount) + " more makes " + kr(tot + amount) + " in total.");
      math.push("Small orders: check the fee (courtage) at your broker. On very small buys it can eat a noticeable slice.");
    }
    return '<p class="ag-open">Sure, let\'s talk splitting' + (amount ? " " + kr(amount) : "") + ". I won't pick the stocks or the amounts (that's your call), but here's how people usually think about it:</p>" +
      list(tips) + (gl.length ? section("The ones we just looked at, by kind", list(gl)) : "") + (math.length ? section("The math", list(math)) : "") +
      '<p class="ag-note">Name 2–3 you\'re thinking about ("compare Volvo, AstraZeneca and Spotify") and I\'ll put them side by side.</p>';
  }
  var KIND_WORDS = [[/\bbank|finans|finance/, "Banks & finance"], [/health|pharma|medic|vård|läkemedel|biotech/, "Healthcare"], [/\btech|internet|software|\bai\b/, "Tech & internet"],
    [/telecom|\btele\b|telekom/, "Telecom"], [/propert|fastighet|real estate/, "Property"], [/industr|machine|verkstad/, "Industry & machines"],
    [/\bcars?\b|trucks?|\bbil|lastbil|vehicle/, "Trucks & cars"], [/mining|steel|gruv|stål|metal/, "Mining & steel"], [/defen[cs]e|försvar|weapon|military/, "Defence"],
    [/gaming|games|gambl|casino|\bspel/, "Games & gambling"], [/shops?\b|retail|consumer|handel|butik/, "Shops & consumer"], [/investment compan|investmentbolag/, "Investment company"], [/energy|energi|\boil\b|olja|wind|vind/, "Energy"], [/construction|bygg|building/, "Building & construction"], [/shipping|transport|frakt/, "Transport & shipping"], [/media|streaming/, "Media"]];
  function sectorAnswer(q, ctx) {
    var rows = stockRows(ctx).map(function (x) { x.k = kindOf(x.c.name); x.m = change(ctx, x.c.symbol, 31); return x; }).filter(function (x) { return x.k && x.k !== "Fund"; });
    var want = null; KIND_WORDS.forEach(function (w) { if (!want && w[0].test(q)) want = w[1]; });
    if (/solar|sol/.test(q) && !want) return '<p class="ag-open">The app doesn\'t follow any energy companies, so I can\'t say much there.</p><p class="meta">Closest thing: Nibe (heat pumps) is in "industry & machines". Ask me "what about the industry stocks?"</p>';
    if (want) {
      var l = rows.filter(function (x) { return x.k === want; }).sort(function (a, b) { return (b.m || 0) - (a.m || 0); });
      memo.stocks = l.map(function (x) { return x.c.name; });
      return '<p class="ag-open">Here are the ' + esc(want.toLowerCase()) + " stocks the app follows:</p>" + '<div class="ag-title">' + esc(want) + "</div>" +
        list(l.map(function (x) { var f = stockFacts(ctx, { name: x.c.name, symbol: x.c.symbol }); return short(x.c.name) + ": 1 month " + (x.m != null ? pct(x.m) : "–") + (x.d != null ? ", today " + pct(x.d) : "") + (f.label ? " · banks: " + f.label.toLowerCase() : ""); })) +
        '<p class="ag-note">Say "compare them" to see the first 3 side by side, or name the ones you want.</p>';
    }
    var g = {};
    rows.forEach(function (x) { (g[x.k] = g[x.k] || []).push(x); });
    var avg = function (l, f) { var v = l.map(f).filter(function (n) { return n != null; }); return v.length ? v.reduce(function (a, b) { return a + b; }, 0) / v.length : null; };
    var t = Object.keys(g).map(function (k) { return { k: k, n: g[k].length, m: avg(g[k], function (x) { return x.m; }), d: avg(g[k], function (x) { return x.d; }) }; }).filter(function (x) { return x.m != null; });
    t.sort(function (a, b) { return b.m - a.m; });
    return '<p class="ag-open">Here\'s how each kind of company has done over the last month (average of the stocks the app follows):</p>' +
      list(t.map(function (x) { return x.k + ": " + pct(x.m) + " (" + x.n + (x.n === 1 ? " stock" : " stocks") + (x.d != null ? ", today " + pct(x.d) : "") + ")"; })) +
      '<p class="ag-note">One good month says little about the next. Ask "what about the bank stocks?" to see a group up close.</p>';
  }
  var BASICS = [
    [/what (is|are) (a )?(shares?|stocks?|aktier?)\b|what does (shares?|stocks?|aktie) mean|vad är (en )?aktie|what('s| is) the difference between (a )?(share|stock)/, "Shares, in plain words",
      "A share is a tiny piece of a company. Own one Volvo share and you own a very small slice of Volvo. \"Stock\" and \"share\" mean basically the same thing. If the company does well and people want to own it, the price goes up. If it does badly, it goes down. Some companies also pay part of their profit to owners every year (a dividend)."],
    [/does (the )?(price|prize|pris)( of (a |the )?(share|stock))? matter|(expensive|cheap|dyr|billig) (stock|share|aktie)|high (share )?price|price per share|is a (high|low) price (good|bad)/, "Does the share price matter?",
      "Not by itself. A 2 000 kr share isn't \"more expensive\" than a 50 kr share. It just means the company is split into fewer pieces. What matters is the price compared to how much the company earns and how much it might grow. The one thing a high price does change: with 1 000 kr you can buy one share costing 900 kr, but not one costing 1 955 kr."],
    [/market cap|börsvärde|company (worth|value)|how big is the company/, "Market cap",
      "Market cap is the price of all the company's shares together, so what the whole company is worth on the stock market. Share price × number of shares. It's a better way to compare companies than the share price alone."],
    [/\bp\/?e\b|pe-tal|price.?(to.?)?earnings|p\/e-tal/, "P/E (price/earnings)",
      "P/E is the share price divided by the profit per share. A P/E of 15 means you pay 15 kr for every 1 kr the company earns in a year. A high P/E usually means people expect big growth. A low one can mean it's cheap, or that people expect trouble."],
    [/\bisk\b|investeringssparkonto|\btax(es)?\b|\bskatt/, "ISK and tax",
      "Most people in Sweden save in an ISK (investeringssparkonto). You don't pay tax when you sell with a profit. Instead there's a small yearly tax based on how much is in the account, and a part is tax-free. The rates change, so check Skatteverket or your bank for this year's numbers."],
    [/courtage|brokerage fee|\bfees?\b|avgift|commission|what does it cost to (buy|trade)/, "Fees (courtage)",
      "Courtage is the fee your broker takes each time you buy or sell. On Avanza and Nordnet it's small, but on very small orders the minimum fee can be a noticeable slice, so check the fee class. Funds have a yearly fee instead, often 0,1–0,4 % for index funds."],
    [/\betfs?\b|börshandlad fond|exchange.?traded/, "ETFs",
      "An ETF is a fund you buy and sell like a share, during the trading day. Many ETFs follow an index, so they're similar to index funds."],
    [/what (is|are) (an? |the )?(index|omxs30|s&p ?500|nasdaq)|vad är (ett )?index/, "Index",
      "An index is a basket that measures a market. OMXS30 is the 30 most traded companies on the Stockholm exchange. S&P 500 is 500 big US companies. When people say \"the market went up 1 %\", they usually mean an index."],
    [/\bbull|\bbear|tjurmarknad|björnmarknad/, "Bull and bear",
      "A bull market is when prices go up for a long time. A bear market is when they fall a lot (usually 20 % or more) for a while. Both always end eventually."],
    [/where (do|can|should) i buy|which broker|what broker|best (app|broker|bank|platform|site)|which (app|bank)|vilken (bank|app|mäklare|nätmäklare)|mäklare|how do i (actually )?buy (a )?(stock|share)|open an account|bäst att (köpa|handla)/, "Where to buy",
      "You buy shares through a broker, like Avanza or Nordnet in Sweden. Open an account (usually an ISK), put money in, search for the company, choose how many shares, and place the order. It can be done in a few minutes with BankID."],
    [/how (do|should|can) i (start|begin|get started)|getting started|new to (this|stocks|investing)|beginner|nybörjare|hur börjar jag|where do i start/, "Getting started",
      "A simple start many people use: 1) Keep a buffer for surprises. 2) Open an ISK at a broker. 3) Save a fixed amount every month, often in a broad index fund. 4) If you want single stocks, start small with companies you understand. 5) Don't panic when it drops, it will sometimes. Ask me about any stock when you're curious."],
    [/how much (money )?(do i need|to start|should i start|is enough to start)|minimum to (start|invest)/, "How much to start with",
      "You can start with a few hundred kronor. Many funds have no minimum, and you can buy a single share for whatever it costs. Starting small and saving every month usually matters more than the first amount."],
    [/compound|ränta på ränta/, "Compound growth",
      "Compound growth means your gains also start earning gains. 10 000 kr growing 7 % a year becomes about 19 700 kr after 10 years and about 76 000 kr after 30 years, without adding anything. Time does most of the work, which is why starting early helps."],
    [/what (is|does) (risk|diversif\w*|spread\w*)( mean)?|what does diversif|how (do|can|should) i (diversify|spread (my )?(risk|money))|hur sprider jag/, "Risk and spreading it",
      "Risk is how much your money can swing, and how badly it can drop. Spreading means owning many different companies (or a fund), so one company's bad news only hits a small part of your money."],
    [/what (is|does) (a )?(target( price)?|riktkurs)|what('s| is) a price target/, "Price targets",
      "A target (riktkurs) is the price a bank thinks the share will reach in about 12 months. It's a guess based on their models, and they change it often."],
    [/what (does|do) (buy|hold|sell|overweight|underweight|outperform|neutral|köp|behåll|sälj) mean|what do the ratings mean|rating mean/, "What the ratings mean",
      "Buy / outperform / overweight = the bank thinks it'll do better than the market. Hold / neutral = about the same. Sell / underperform / underweight = worse. Banks make these calls for their clients, and they're wrong pretty often."],
    [/limit order|market order|order types?|limit price|what is a limit|limitpris|\bspread\b(?! (it|my|out|the))/, "Placing an order",
      "When you buy, you set a limit: the highest price you'll pay. If you set it at or just above the current price, the order usually goes through right away. The spread is the gap between the best buy and sell price; it's small for big companies and bigger for small ones."],
    [/currency|valuta|exchange rate|dollar (affect|matter)|usd/, "Currency",
      "When you own a US stock, your result in kronor also depends on the dollar. If the dollar falls against the krona, your US stocks are worth less in kronor even if the share price stands still."],
    [/\b(pros?|professionals?|proffs|proffsen|experts?|fund managers?|funds|institutions?|big investors|investors|traders|banks|hedge funds?|förvaltare|fonder)\b.*\b(sell|sälj)|\b(sell|sälj)\w*\b.*\b(pros?|professionals?|proffs|experts?|fund managers?|institutions?|investors|traders)\b/, "When professionals sell",
      "There's no secret signal, but pros usually sell for a handful of reasons: 1) The price has reached what they think the company is worth (their target). 2) The reason they bought no longer holds, like weaker profits, lost customers or a bad report. 3) They found something they like more. 4) The holding has grown too big a part of the fund, so they trim it to keep risk in check. 5) Risk rules, like selling if it drops a set amount. 6) Their own customers take money out, so the fund has to sell. Even pros can't reliably time the top, and many funds end up doing worse than a plain index fund over time. In this app you can see some of what pros do: bank ratings turning to sell, insider sales, and short selling."],
    [/stock splits?|share splits?|aktiesplit|splits? (mean|happen)|when (a|the) (stock|share|company) splits|reverse split|sammanläggning/, "Stock splits",
      "A split is when a company cuts each share into several, say 1 share into 4. You then own 4 times as many shares, each at a quarter of the price, so your money is worth exactly the same. Companies do it to make the share price look less scary. A reverse split is the opposite, often done when the price has fallen very low."],
    [/growth (stocks?|companies)|value (stocks?|companies|investing)|tillväxtbolag|värdebolag/, "Growth vs value",
      "Growth stocks are companies expected to grow fast, like many tech firms. People pay a lot compared to today's profit, hoping for much more later, so they swing a lot. Value stocks are steadier companies that look cheap compared to what they earn, like banks or industrial firms, and often pay dividends. Many people own some of both, and a broad index fund has plenty of each."],
    [/(make|earn|tjäna) (money|pengar) (from|on|with|på|med) (stocks?|shares?|aktier)|how do (stocks|shares) make (you )?money|how do i (make|earn) money/, "How you make money from stocks",
      "Two ways: 1) The price goes up and you sell for more than you paid. 2) Dividends, where the company pays you part of its profit, usually once a year. Over long periods, most of the gain has come from companies growing their profits, and from reinvesting dividends."],
    [/(stock|share|aktie|it|my \w+) (goes|went|is going|falls?|fell|drops?|dropped|sjunker|faller)\b(?: (down|lower))?|is it bad (if|when)|my stock (is )?(down|dropping|falling)|lost money|in the red|minus/, "When your stock drops",
      "It happens to every stock, even great ones, so a drop on its own isn't a disaster. First check why: ask me \"why did X move?\" and I'll look for news. If it's the whole market falling, that's normal and usually passes. If it's bad news about the company, ask yourself if the reason you bought still holds. Selling in a panic often locks in the loss right before a recovery."],
    [/economy|recession|inflation|lågkonjunktur|högkonjunktur|ekonomi|konjunktur|unemployment|arbetslöshet/, "The economy and stocks",
      "When the economy slows (a recession), companies sell less and profits fall, so stocks often drop. Banks and industrial companies are usually hit harder, while healthcare and everyday goods hold up better. High inflation tends to push interest rates up, which also weighs on stocks. The stock market often moves before the economy does, both down and back up, which is why timing it is so hard."],
    [/(one|1|a single|single|same) (company|stock|share|aktie|bolag)|all in\b|all my money|everything (in|on|into)|put (it )?all|stack (money|it|everything|cash)|concentrat|koncentr|allt i (en|ett)|bara en aktie/, "Putting a lot in one company",
      "Some people do it, and when it works it can pay off big. But it's the riskiest way to own stocks: if that one company has a bad year, a scandal or goes bust, a big part of your money goes with it. People who put a lot in one company usually: know the business really well, can afford to lose that money without it hurting their life, and plan to hold for many years. A common rule of thumb is to keep any single stock to around 5–10 % of your savings, and put the rest in many companies or a broad fund. Ask \"how's my portfolio doing?\" and I'll show you how big your biggest holding is."],
    [/when (should|do|am|will|would|can|must) i (be supposed to |have to |need to |want to |ever )?sell|when (is|'s) (it )?(the right time|a good time|time) to sell|när (ska|bör|borde|måste) jag sälja|when to sell|should i (ever )?sell\b(?! (everything|all|it all))|time to sell/, "When to sell",
      "There's no one right answer. Common reasons people sell: they need the money, the reason they bought no longer holds, or one stock has grown into too big a part of their savings. Selling just because it dropped often locks in the loss."],
    [/can i lose|lose (all|everything|money)|förlora (allt|pengar)|what if it goes to zero|go(es)? to zero|farligt|dangerous|is it (safe|risky) to (invest|buy)|is investing (safe|risky)/, "Can you lose money?",
      "Yes. A single company can drop a lot, and in rare cases go bankrupt and become worth nothing. A broad fund almost never goes to zero, but it can drop 30–50 % in a crash and take years to recover. Only invest money you won't need soon."],
    [/long.?term|how long should i (keep|hold)|hur länge (ska|bör)/, "How long to keep it",
      "Stocks are usually for money you can leave for at least 5 years, ideally longer. Over short periods anything can happen. Over long periods, the market has historically gone up much more than it went down."],
    [/earnings|quarterly report|kvartalsrapport|\brapport|report day/, "Reports",
      "Every quarter companies publish a report with sales and profit. The share often jumps or drops on report day, depending on whether it beat or missed what people expected."],
    [/why do (stock )?prices (move|change|go up|go down)|how (are|is) (the )?(share |stock )?prices? (set|decided)|vad styr (priset|kursen)/, "Why prices move",
      "The price is simply where buyers and sellers meet. When more people want to buy than sell, it goes up. News, reports, interest rates and the general mood all change how many want to buy."],
    [/what (is|are) (an )?insiders?|insider mean|what does insider/, "Insiders",
      "Insiders are people who run or control a company (CEO, board, big owners). They must report every trade in their own company's shares to Finansinspektionen. If several insiders buy, some see it as a sign they believe in the company."]
  ];

  // When no exact wording matched: pick the topic whose key words show up in the question
  var CONCEPTS = [
    [["sell", "sälj", "selling", "sold"], ["pro", "professional", "proffs", "expert", "fund", "institution", "investor", "trader", "bank", "förvaltare"], "When professionals sell"],
    [["sell", "sälj", "selling"], [], "When to sell"],
    [["drop", "falls", "fell", "falling", "goes down", "went down", "sjunk", "faller"], [], "When your stock drops"],
    [["economy", "recession", "inflation", "ekonomi", "konjunktur"], [], "The economy and stocks"],
    [["make money", "earn", "tjäna", "profit from"], [], "How you make money from stocks"],
    [["one company", "one stock", "single stock", "all in", "all my", "everything", "concentrat", "stack"], [], "Putting a lot in one company"],
    [["dividend", "utdeln"], [], "Dividends"],
    [["price", "prize", "pris", "kurs", "expensive", "cheap", "dyr", "billig"], [], "Does the share price matter?"],
    [["fee", "courtage", "avgift", "commission", "cost"], [], "Fees (courtage)"],
    [["tax", "skatt", "isk"], [], "ISK and tax"],
    [["etf"], [], "ETFs"], [["index"], [], "Index"],
    [["lose", "loss", "förlor", "zero", "bankrupt", "konkurs"], [], "Can you lose money?"],
    [["risk", "diversif", "spread", "sprid"], [], "Risk and spreading it"],
    [["start", "begin", "börja", "beginner", "nybörjare"], [], "Getting started"],
    [["compound", "ränta på ränta"], [], "Compound growth"],
    [["report", "earning", "rapport", "kvartal"], [], "Reports"],
    [["insider"], [], "Insiders"],
    [["target", "riktkurs"], [], "Price targets"],
    [["rating", "outperform", "overweight", "underweight"], [], "What the ratings mean"],
    [["currency", "valuta", "dollar", "exchange"], [], "Currency"],
    [["broker", "mäklare", "avanza", "nordnet", "account", "konto"], [], "Where to buy"],
    [["long", "länge", "years", "hold"], ["how", "hur", "should", "keep", "behåll"], "How long to keep it"],
    [["share", "stock", "aktie"], ["what", "mean", "vad", "betyder", "is a", "are"], "Shares, in plain words"],
    [["bull", "bear", "tjur", "björn"], [], "Bull and bear"]
  ];
  function conceptAnswer(ql) {
    var words = ql.split(/[^a-zåäöé&]+/).filter(Boolean), best = null, bestScore = 0;
    var hasStem = function (stems) { return stems.filter(function (st) { return st.indexOf(" ") > 0 ? ql.indexOf(st) >= 0 : words.some(function (w) { return w.indexOf(st) === 0; }); }).length; };
    CONCEPTS.forEach(function (c) {
      var need = hasStem(c[0]); if (!need) return;
      var also = hasStem(c[1]); if (c[1].length && !also) return;
      var sc = need * 2 + also;
      if (sc > bestScore) { bestScore = sc; best = c[2]; }
    });
    if (!best) return null;
    var hit = BASICS.filter(function (b) { return b[1] === best; })[0];
    if (hit) return '<div class="ag-title">' + esc(hit[1]) + "</div><p>" + esc(hit[2]) + "</p>";
    var t = TOPICS.filter(function (x) { return x[1] && /dividend/.test(String(x[0])) && best === "Dividends"; })[0];
    return t ? t[1](ql) : null;
  }

  // Last try: compare the question's words with everything the Agent can explain
  var BASIC_Q = {"Stock splits": "What is a stock split?", "Growth vs value": "Growth or value stocks?", "How you make money from stocks": "How do you make money from stocks?", "When your stock drops": "What if my stock drops?", "The economy and stocks": "How does the economy affect stocks?", "Putting a lot in one company": "Should I put a lot in one company?", "When professionals sell": "When do professionals sell?", "When to sell": "When should I sell?", "Shares, in plain words": "What are shares?", "Does the share price matter?": "Does the share price matter?", "Market cap": "What is market cap?", "P/E (price/earnings)": "What is P/E?", "ISK and tax": "What is an ISK?", "Fees (courtage)": "What do fees cost?", "ETFs": "What is an ETF?", "Index": "What is an index?", "Bull and bear": "What is a bear market?", "Where to buy": "Where do I buy stocks?", "Getting started": "How do I get started?", "How much to start with": "How much do I need to start?", "Compound growth": "What is compound growth?", "Risk and spreading it": "What is risk?", "Price targets": "What is a price target?", "What the ratings mean": "What do the ratings mean?", "Placing an order": "What is a limit order?", "Currency": "Does the currency matter?", "Can you lose money?": "Can I lose money?", "How long to keep it": "How long should I keep stocks?", "Reports": "What are reports?", "Why prices move": "Why do prices move?", "Insiders": "What are insiders?"};
  function closestBasics(ql) {
    var words = ql.split(/[^a-zåäöé]+/).filter(function (w) { return w.length >= 4 && !STOP[w]; }).map(function (w) { return w.slice(0, 5); });
    if (!words.length) return [];
    return BASICS.map(function (b) {
      var text = (b[1] + " " + b[2]).toLowerCase(), sc = 0;
      words.forEach(function (w) { if (new RegExp("\\b" + w.replace(/[^a-zåäöé]/g, "")).test(text)) sc++; });
      return { b: b, sc: sc };
    }).filter(function (x) { return x.sc > 0; }).sort(function (a, b) { return b.sc - a.sc; }).slice(0, 3);
  }
  // ---------- ready-made answers for common questions (pattern, title, answer, button question, key words for the fallback)
  var FAQ = [
    // --- "how do I ...?" in the apps (phone and PC)
    [/how (do|can|should) i .*(add|put in|enter|register|lägga till).*(stock|fund|holding|share|aktie|fond|innehav|portfolio)|(add|lägga till|lägg till) (a |en |ett )?(stock|fund|holding|aktie|fond|innehav)|where do i add|hur (lägger|gör) jag .*(aktie|fond|innehav)/, "Adding a stock or fund",
      "Phone: tap Portfolio at the bottom, then + Add a holding. Type the name, pick it from the list and fill in what it's worth (or how many shares). PC: open Portfolio, find \"What you follow\", type the name in the search box and click Add. Tip: in Stocks you can also tap a stock and choose + Add to portfolio.",
      "How do I add a stock?", []],
    [/how (do|can) i .*(remove|delete|change|edit|ta bort|ändra).*(stock|fund|holding|aktie|fond|innehav|value|värde|shares)|(remove|delete|ta bort) (a |en )?(stock|holding|aktie|fond)/, "Changing or removing a holding",
      "Phone: Portfolio → tap the holding → change the value, shares or profit, or tap Remove. PC: Portfolio → What you follow → change it in the table, or click the × at the end of its row.",
      "How do I remove a holding?", []],
    [/how (do|can) i .*(change|pick|choose|switch|turn (on|off)|select|byta|välja|ändra).*(source|sources|källa|källor|news site|sites|sajter)|(change|pick|switch|byta|välja) (my )?(news )?(source|sources|källor)|where (are|is) (the )?sources|hur (byter|väljer|ändrar|slår) .*(källa|källor|nyhetskäll)|(byta|välja|ändra) (nyhets)?(källa|källor)/, "Choosing news sources",
      "Phone: Settings → News sources. Switch each site on or off, or use All on / All off per group. PC: open the Sources tab and click the sites you want. Live news, the weekly update and your phone notifications then only use the sites that are on.",
      "How do I change sources?", []],
    [/how (do|can) i .*(turn (on|off)|enable|disable|get|stop|slå (på|av)|stänga av).*(notif|notis|alert|push|ping)|(turn (on|off)|stop|stäng av|slå på) (the )?(notif|notis)/, "Turning notifications on or off",
      "Phone: Settings → Notifications → Turn on (on iPhone, add the app to your home screen first: Share → Add to Home Screen). Tap Send a test to check it works with the app closed. PC: open the Notifications tab and choose what you want to hear about.",
      "How do I turn on notifications?", []],
    [/how (do|can) i .*(link|connect|sync|pair|koppla|synka).*(pc|computer|phone|dator|mobil|telefon)|(link|sync|koppla|synka) (my )?(pc|phone|dator|mobil)/, "Linking your PC and phone",
      "On the PC: Settings → Phone app → Show link code. On the phone: Settings → Sync with your PC → type the code → Link. After that, changes to your holdings or goal on one show up on the other within a couple of minutes.",
      "How do I link my PC and phone?", []],
    [/how (do|can) i .*(profit|vinst).*|(fix|wrong|fel) (the )?(profit|vinst)/, "Setting the right profit",
      "Phone: Portfolio → tap the holding → fill in Profit with the number from Avanza. PC: Portfolio → the Profit card → type it in Profit (kr). The app then follows that profit as prices move.",
      "How do I fix my profit?", []],
    [/how (do|can) i .*(see|change|pick|show).*(period|year|years|month|week|graph|chart|graf|tid)|(drag|dra) (the )?timeline|exact dates/, "The graph and time periods",
      "Above the graph, tap Today, Week, Month, Year, 5 yrs or 10 yrs+. For exact dates, tap \"Drag a timeline to pick exact dates\" under the graph and drag the two handles. Works the same on the phone (Portfolio) and the PC (Portfolio).",
      "How do I change the graph period?", []],
    [/how (do|can) i .*(marker|markör|mark a date)|(add|put|sätt) (a )?(marker|markör)/, "Markers on the graph",
      "Under the graph, tap + Marker, pick a date and type a word. Or just tell me: \"put a marker today called Payday\". To remove one, tell me \"remove the Payday marker\".",
      "How do I add a marker?", []],
    [/how (do|can) i .*(goal|mål|save|spara)|(set|change|sätt|ändra) (a |my )?(savings )?(goal|mål)/, "Your savings goal",
      "Phone: Portfolio (or Home) → the Goal card → pick an amount or type your own. The goal planner in Portfolio shows how long it takes at your monthly saving. PC: Portfolio → Money goal and \"When do I reach my goal?\". You can also ask me \"if I save 3000 a month, when do I reach 500 000?\".",
      "How do I set a goal?", []],
    [/how (do|can) i .*(budget|plan a (buy|purchase)|split my money)|what is the budget planner|budget planner/, "The budget planner",
      "Open Stocks, tap a stock and choose + Add to budget. Do that for each stock you're thinking about, then type your amount in the Budget planner card and pick how to split it. The app does the maths; you make the choice.",
      "How does the budget planner work?", []],
    [/where (is|are|do i find|can i (find|see|read)) (the )?(weekly|friday|update|updates|uppdatering)|when (does|do|is) (the )?(weekly |friday )?update/, "The weekly update",
      "A new update comes every Friday at 09:00. Phone: the Updates tab (and a short version on Home). PC: Updates, or the Latest update card on the Dashboard. You can switch off topics you don't want under Settings → What to show (phone) or Notifications (PC).",
      "Where is the weekly update?", []],
    [/(install|add|put) (the app |it |stock notifier )?(on|to) (my )?(home ?screen|phone)|installera|hemskärm/, "Putting the app on your home screen",
      "iPhone (Safari): tap Share at the bottom → Add to Home Screen. Android (Chrome): tap the ⋮ menu → Install app or Add to Home screen. Then open it from the new icon.",
      "How do I put the app on my home screen?", []],
    [/what does (the )?(≈|≈|approx\w*|squiggl\w*) (mean|sign)|why (is there|does it say) (a )?(≈|≈)/, "What ≈ means",
      "≈ means approximately. Values are worked out from a shared price list that can be up to about 15 minutes behind (funds update once a day), so they can differ a little from Avanza.",
      "What does ≈ mean?", []],
    [/where (is|are|do i find|can i find)|how do i (get to|open|find|use)|hur (hittar|gör) jag|var (finns|hittar)/, "Finding your way around",
      "Phone: the tabs at the bottom are Home, Updates, Stocks, Portfolio, Agent and Settings, and every screen has a ? at the top that explains it. PC: the tabs along the top. Or tell me what you want to do, e.g. \"how do I change sources?\" or \"how do I add a stock?\".",
      "How do I find things in the app?", []],

    [/sell (at|with) a loss|sälja (med|på) förlust|realiz|unrealiz|paper loss|losses (count|deduct)|dra av förlust/, "Selling at a loss",
      "A loss only becomes real when you sell; until then it's a \"paper loss\" that can recover. In an ISK, a loss gives no tax deduction. In an AF account you can deduct part of the loss against gains. Selling just to stop the pain often locks it in, so check whether the reason you bought still holds.",
      "What happens if I sell at a loss?", ["förlust"]],
    [/how long (until|till|before) (i see|i get|i make|it (gives|pays))|when will i (see|make|get) (a )?(profit|money)|hur länge innan/, "How long until profit?",
      "Nobody can say for a single stock: it can be up next week or down for two years. For broad stock funds held 10+ years, history says the odds of being up are high, but not guaranteed. The longer you hold, the less the short swings matter.",
      "How long until I see a profit?", []],
    [/^(thanks|thank you|thx|ty|tack|tackar|great|nice|cool|awesome|perfect|good bot|ok|okay|okej)\b[ !.]*$/, "Anytime! 🙌",
      "Ask me whenever something comes up: a stock, a word you don't get, or how your portfolio is doing.", "", []],
    [/meaning of life|livets mening|tell me a joke|skämt|are you happy|how are you|hur mår du/, "Ha, good one 😄",
      "I'm just a stock helper, so my wisdom is limited to: spread your money, keep fees low, and give it time. Ask me anything about stocks or your portfolio.", "", []],
    [/(index ?funds?|fonder?|funds?) (or|vs|versus|eller) (single |individual |enskilda )?(stocks?|shares?|aktier)|(single |individual |enskilda )?(stocks?|shares?|aktier) (or|vs|versus|eller) (index ?)?(funds?|fonder?)/, "Funds or single stocks?",
      "A fund holds many companies at once, so one company's bad news barely matters; an index fund does it cheaply (often 0,1–0,4 % a year). Single stocks can rise or fall much more because everything rides on one company. Many long-term savers keep most of their money in broad funds and a smaller part in a few stocks they follow closely.",
      "Funds or single stocks?", []],
    // --- the app itself
    [/what can you do|what do you (do|know)\??$|how do (i use (you|this|the agent)|you work)|^help\b|^hjälp|vad kan du|what are you\??$|who are you|vem är du/, "What I can do",
      "I'm the app's built-in helper. Ask me about any stock (\"what about Volvo?\"), compare 2–3 (\"Volvo or Saab?\"), why something moved, what the banks say, insider trades, short selling, your portfolio, your savings goal, sectors, or what the market did today. I also explain the basics (\"what is an ISK?\") and can put markers on your graph (\"marker today called Payday\"). Typos and Swedish are fine.",
      "What can you do?", []],
    [/are you (an? )?(ai|robot|bot|chatgpt|human|real)|är du (en )?(ai|robot|människa)|how do you know|where do you get/, "How I work",
      "I'm not a big AI and I don't send your questions anywhere. I'm a set of rules running inside the app, for free, that puts together the data the app already collects: bank ratings, news, insider trades, short selling and prices. That's why I can't chat about everything, but what I say comes from real sources.",
      "Are you an AI?", []],
    [/where does the (app|data|info)|which sources|what sources|vilka källor|how (reliable|accurate|fresh|up to date)|how often (do you|does the app) (update|check)/, "Where the app's data comes from",
      "News and bank ratings come from Placera, Affärsvärlden, Realtid, Börsvärlden and Google News, checked about every 5 minutes. Insider trades and short selling come from Finansinspektionen. Prices come from Yahoo Finance and can be about 15 minutes behind. The app can miss things, so check big decisions at your broker too.",
      "Where does your data come from?", ["sources", "källor"]],
    [/what does (highly )?recommended mean|what is highly recommended|how (do you|does the app) decide (what|which)|varför (är|står) .* rekommenderad|what does mixed mean/, "What \"Highly recommended\" means in the app",
      "It's just counting: \"Highly recommended\" = 2 or more banks said buy and none said sell in the last 2 weeks. \"Recommended\" = 1 bank said buy. \"Mixed\" = some say buy and some say sell. \"Not recommended\" = banks say sell. The app checks every hour if it still holds. It's the banks' opinion, not the app's.",
      "What does Highly recommended mean?", []],
    [/can you (buy|sell|trade|order)|(buy|sell) \w+( \w+)? for me|buy (it|them|shares?) for me|place (an |the )?order for me|köp åt mig|can the app (buy|sell|trade)/, "Can I buy for you?",
      "No, the app can't trade and never touches your money. You buy and sell at your broker (like Avanza or Nordnet). I can help you look at the facts first.",
      "Can you buy for me?", []],
    [/(is this|is it|are you giving) (financial )?advice|finansiell rådgivning|can i trust you|should i trust/, "Is this advice?",
      "No. I show facts and what the sources say, but I'm not a financial advisor and I don't know your whole situation. For big decisions, a licensed advisor at your bank can look at everything, like your debts, pension and plans.",
      "Is this financial advice?", ["advice", "råd"]],
    [/notification|notis|push|alert|varning/, "Notifications",
      "The app checks the news every 5 minutes and can ping your phone, even when the app is closed, when there's news about your stocks, a new highly recommended stock, insider trades, bigger short selling changes, or a move of 3 % or more. Turn it on under Settings.",
      "How do notifications work?", ["notif", "notis"]],
    [/sync|synk|pc and (my )?phone|phone and (my )?(pc|computer)|link (my )?(phone|pc)|koppla/, "PC and phone sync",
      "Your portfolio can stay the same on your PC and phone. Link them once under Settings (scan the QR code or type the pairing code). After that, changes on one show up on the other within a couple of minutes. It's encrypted, so only your devices can read it.",
      "How does sync work?", ["sync", "synk"]],

    // --- accounts, tax, pension
    [/\baf.?konto|aktie.?och.?fondkonto|kapitalförsäkring|\bkf\b|which account|vilket konto|isk or|isk vs|isk eller/, "ISK, KF or AF account",
      "ISK: no tax on gains, instead a small yearly tax on the value; easiest for most people. KF (kapitalförsäkring): taxed much like an ISK, but formally an insurance. AF (aktie- och fondkonto): you pay 30 % tax on gains when you sell and can deduct losses; some use it for very long holdings or special cases. Most beginners pick an ISK.",
      "ISK or AF account?", ["konto", "account"]],
    [/\bk4\b|deklar|declare|report (my )?(sales|gains)/, "Declaring sales (K4)",
      "In an ISK or KF you don't declare each sale. In an AF account, every sale goes on the K4 form in your tax return; most brokers fill it in for you and send it to Skatteverket.",
      "Do I need to declare my sales?", ["k4", "deklar"]],
    [/pension|ppm|tjänstepension|premiepension|retire/, "Pension and stocks",
      "In Sweden your pension comes from three parts: the state pension (with the PPM part you can pick funds for), your workplace pension (tjänstepension) and your own savings. The PPM and workplace pension are often already in stock funds. Check minpension.se to see everything in one place before deciding how much extra you need.",
      "How does pension fit in?", ["pension"]],
    [/withholding|källskatt|w-?8|us dividend tax|tax on (us|american) dividends/, "Tax on US dividends",
      "US companies hold back tax on dividends paid to foreign owners, usually 15 % for Swedes if your broker has your W-8BEN form (you sign it once at the broker). Without it, it can be 30 %.",
      "Tax on US dividends?", ["källskatt", "withholding"]],
    [/currency (fee|exchange fee)|valutaväxling|exchange fee|fx fee|cost to buy (us|american|foreign)/, "Currency exchange fees",
      "When you buy US stocks with kronor, the broker converts the money and usually takes a small fee each way (often around 0,25 %). Some brokers let you hold a dollar account to avoid converting back and forth.",
      "Is there a fee for US stocks?", ["valuta"]],
    [/(children|kids|child|barn)('s)? (saving|savings|sparande|account)|barnsparande|save for my (kid|child|son|daughter)/, "Saving for children",
      "Many parents use a broad index fund with a monthly saving, in an ISK in the parent's name or a KF in the child's name. Long time horizon, so stock funds often make sense. Gifts and tax rules differ by account type, so check with your bank.",
      "How do people save for kids?", ["barn", "children"]],

    // --- strategies
    [/lump sum|all at once|engångs|klumpsumma|at once or|(monthly|every month) or (all|everything|lump)|månadsspar\w* (eller|or)|dollar.?cost/, "All at once or every month?",
      "Putting it all in at once has historically won more often, because the market rises more often than it falls. Spreading it over a few months feels safer and avoids bad luck with timing. Saving a fixed amount every month is what most people do anyway, and it works well.",
      "All at once or monthly?", ["monthly", "månad"]],
    [/rebalanc|ombalanser|balance my portfolio/, "Rebalancing",
      "Rebalancing means bringing your portfolio back to the mix you planned. For example, if you wanted 80 % stocks and 20 % savings, and stocks grew to 90 %, you move some back. Many people do it once a year.",
      "What is rebalancing?", ["rebalans", "balans"]],
    [/how much (should|to) (have|put|keep) in stocks|how much of my (money|savings)|stocks vs savings|andel aktier|asset allocation|how (risky|safe) should (i|my portfolio) be/, "How much to have in stocks",
      "It depends on when you need the money. Money you need within a couple of years usually stays in a savings account. Money for 5+ years can go into stocks or stock funds. Many people go more careful as the goal gets closer.",
      "How much should be in stocks?", ["allocation", "andel"]],
    [/pay (off|down) (my )?(debt|loan|mortgage|lån)|debt or invest|amortera eller|invest or pay/, "Pay off debt or invest?",
      "Expensive debt first: credit cards and consumer loans often cost 10–20 % a year, more than stocks usually give. A mortgage is cheaper, so many do both: pay it down as planned and invest some on the side.",
      "Pay off debt or invest?", ["debt", "lån", "skuld"]],
    [/how many (stocks|companies|shares) should|hur många aktier|how many (to|should i) own/, "How many stocks to own",
      "With single stocks, many people aim for 10–20 in different kinds of companies to spread the risk. Fewer than 5 means one company can hit you hard. A single broad index fund already holds hundreds or thousands.",
      "How many stocks should I own?", []],
    [/how often should i (check|look)|check (my )?(stocks|portfolio) (every day|daily|often)|kolla (ofta|varje dag)/, "How often to check",
      "For long-term saving, checking once a week or month is plenty. Checking every day makes the normal ups and downs feel bigger and tempts you to act on noise. The app pings you when something real happens.",
      "How often should I check?", []],
    [/average down|buy more when (it|they|the price) (drops|falls|is down)|köpa (på mig )?mer när|snittkurs|lower my average/, "Buying more when it drops",
      "Buying more after a drop lowers your average price, and it can pay off if the company is still solid. The risk: if the drop is because something is really wrong, you're adding more to a problem. Check why it fell first (ask me \"why did X move?\").",
      "Should I buy more when it drops?", ["snitt"]],
    [/take (the )?profit|ta hem vinst|lock in (the )?(gain|profit)|sell (after|when) it (goes up|rises|has risen)/, "Taking profits",
      "Some people sell a part when a stock has risen a lot, to lock in some gain and keep it from becoming too big a part of their savings. Others let winners run for years. There's no right answer; selling the whole thing just because it went up can mean missing the rest of the climb.",
      "Should I take profits?", []],
    [/stop.?loss|stoploss|automatic (sell|sale)/, "Stop-loss",
      "A stop-loss is an order that sells automatically if the price drops to a level you set. It limits big losses, but it can also sell you out on a short dip right before the price bounces back. Long-term savers rarely use them.",
      "What is a stop-loss?", ["stop"]],
    [/day ?trad|daytrad|trade every day|short.?term trad|swing trad|scalp/, "Day trading",
      "Day trading means buying and selling within the same day to catch small moves. Studies of private day traders show that most lose money over time, because of fees, spreads and competing with professionals and computers. Long-term investing is much more forgiving.",
      "What about day trading?", ["trading", "trada"]],
    [/hype|fomo|meme stock|everyone is buying|alla köper|rocket|to the moon|get rich quick|snabba pengar/, "Hype and FOMO",
      "When everyone talks about a stock, a lot of the good news is often already in the price. Hyped stocks can rise fast and fall just as fast. If you buy, keep it to money you can afford to lose and know why you're buying.",
      "What about hyped stocks?", ["hype", "fomo"]],
    [/penny stock|cheap small (stock|compan)|small cap|småbolag|first north|tiny compan|microcap/, "Small and cheap companies",
      "Small companies can grow a lot, but they're riskier: fewer people trade them, prices jump more, and some never become profitable. Stocks on First North have looser rules than the main market. A low share price doesn't mean cheap (ask \"does the share price matter?\").",
      "What about small companies?", ["small", "småbolag"]],
    [/large cap|mid cap|big compan|stora bolag|blue chip/, "Large, mid and small cap",
      "Nasdaq Stockholm sorts companies by size: Large Cap (worth over about 1 billion euro), Mid Cap and Small Cap. Big companies are usually steadier and pay dividends; small ones can grow faster but swing more.",
      "What is Large Cap?", ["cap"]],
    [/tips (from|on) (social|tiktok|youtube|forum|reddit|flashback|instagram)|influencer|someone told me to buy|a friend (said|told)|pump and dump/, "Tips from social media",
      "Be careful. Some people push stocks they already own so the price rises and they can sell (\"pump and dump\"). Check what the company actually does, what the banks say and the latest news before you follow a tip. Ask me about the stock and I'll show you what the sources say.",
      "Can I trust tips online?", ["tiktok", "reddit", "forum", "influencer"]],
    [/(is|are) (it|investing|the stock market|stocks?|this) (just )?(like )?(gambling|a casino|a lottery)|är (det|aktier|börsen) (som )?(spel|lotteri)|isn'?t (this|it) (just )?gambling/, "Is it gambling?",
      "Short-term trading can work a lot like gambling. Long-term investing is different: you own parts of real companies that make money, and over decades the market has grown along with their profits. Spreading your money and holding for years is what separates the two.",
      "Is the stock market gambling?", []],
    [/what return|normal return|average return|how much can i (make|earn)|hur mycket kan (man|jag) tjäna|expected return|avkastning/, "What returns are normal?",
      "Over long periods, broad stock markets have grown roughly 7–10 % a year on average, before tax and fees. But single years swing a lot, from −40 % to +40 %. That's why the goal planner shows a weak, typical and strong scenario instead of one number.",
      "What returns are normal?", ["return", "avkastning"]],
    [/bubble|bubbla|overvalued|too expensive|övervärderad|ai bubble|tech bubble/, "Bubbles",
      "A bubble is when prices rise far above what the companies can realistically earn, driven by excitement. They're easy to spot afterwards and hard to time while they happen. Spreading across many kinds of companies is the usual protection.",
      "Is there a bubble?", ["bubbl"]],
    [/all.?time high|ath\b|too late to (buy|get in)|för sent att köpa|rekordnivå|at the top|buy at the (top|peak)|too late to buy/, "Buying at an all-time high",
      "Markets hit new all-time highs often, because over time they rise. Historically, buying at a record level hasn't been worse than buying on an average day over long periods. A single stock at a record is different: check whether there's a reason behind the rise.",
      "Is it bad to buy at a record high?", []],
    [/correction|korrektion|pullback|dip\b|dippen|buy the dip/, "Corrections and dips",
      "A correction is a fall of about 10 % from the top. They happen roughly once a year or two and usually recover. \"Buying the dip\" can work, but nobody knows if a dip is the bottom or the start of a bigger drop.",
      "What is a correction?", ["dip", "korrektion"]],
    [/sentiment|fear and greed|rädsla|girighet|market mood|stämning/, "Market mood",
      "Prices don't only follow numbers; mood matters too. When people are scared they sell even good companies, and when they're greedy they overpay. Many long-term investors try to stay calm and not follow the crowd.",
      "Does mood move the market?", []],

    // --- company numbers and events
    [/revenue|omsättning|sales vs profit|turnover|intäkter/, "Revenue vs profit",
      "Revenue (omsättning) is all the money a company takes in from sales. Profit (vinst) is what's left after costs. A company can grow sales and still lose money, so investors look at both.",
      "Revenue or profit?", ["omsätt", "revenue"]],
    [/eps\b|earnings per share|vinst per aktie/, "Earnings per share",
      "Earnings per share (EPS) is the profit divided by the number of shares. If it grows year after year, the share price usually follows over time.",
      "What is EPS?", ["eps"]],
    [/margin|marginal/, "Margins",
      "The margin is how much of each krona in sales the company keeps as profit. A 20 % margin means 20 öre profit per krona. Higher and stable margins often mean a strong business.",
      "What is a margin?", ["margin"]],
    [/(company|companies|bolag)('s)? debt|skuldsatt|net debt|leverage ratio|lots of debt|mycket skulder/, "Company debt",
      "Some debt is normal, but a lot of debt makes a company fragile when rates rise or sales drop. Property companies often carry a lot of debt, which is why they're sensitive to interest rates.",
      "Is company debt bad?", ["skuld", "debt"]],
    [/dividend yield|direktavkastning|yield\b/, "Dividend yield",
      "Dividend yield is the yearly dividend divided by the share price. A 4 % yield means 4 kr a year for every 100 kr invested. A very high yield can be a warning sign that the price has fallen or the dividend might be cut.",
      "What is dividend yield?", ["yield", "direktavk"]],
    [/ex.?dividend|ex.?dag|avstämningsdag|record date|when (do|will) i get (the )?dividend/, "When you get the dividend",
      "To get a dividend, you must own the share at the end of the day before the ex-dividend date. On the ex-date the price usually drops by about the dividend. The money lands in your account a few days later.",
      "When do I get the dividend?", ["exdag", "avstämning"]],
    [/buy ?back|återköp/, "Share buybacks",
      "A buyback is when the company buys its own shares on the market. Fewer shares means each remaining share owns a bigger slice of the profit. Companies do it when they have spare cash.",
      "What is a buyback?", ["buyback", "återköp"]],
    [/rights issue|nyemission|new shares|share issue|emission/, "New share issues",
      "A new share issue (nyemission) is when a company sells new shares to raise money. Existing owners often get the right to buy first. It can be a good sign (money to grow) or a warning (money to survive), so check why.",
      "What is a nyemission?", ["emission"]],
    [/\bipo\b|börsnotering|listing|go(es)? public|new on the (stock )?market|introduktion/, "IPOs",
      "An IPO is when a company lists its shares on the stock market for the first time. You can often sign up to buy before the first trading day. New listings can jump or flop, and there's less history to judge them by.",
      "What is an IPO?", ["ipo", "notering"]],
    [/takeover|bid for|bud på|uppköp|acquisition|merger|sammanslagning|buyout/, "Takeover bids",
      "When a company gets a takeover bid, the price usually jumps close to the offered price. You then choose whether to accept. If enough owners accept, the company is bought and leaves the stock market.",
      "What happens with a takeover bid?", ["bud", "uppköp", "takeover"]],
    [/a.?(and|or|vs|eller).?b.?(share|aktie)|a-aktie|b-aktie|class [ab] shares?|difference between a and b/, "A and B shares",
      "Many Swedish companies have A and B shares. They own the same slice of the profit, but A shares usually have more votes (often 10 times). B shares are traded more and are the ones most people buy.",
      "A or B shares?", []],
    [/preferensaktie|preference share|preferred stock/, "Preference shares",
      "Preference shares get their dividend before ordinary shares, often a fixed amount, but usually don't rise much in price. They're somewhere between a share and a bond.",
      "What is a preference share?", ["preferens"]],
    [/annual (general )?meeting|årsstämma|\bagm\b|vote|rösta|voting rights|rösträtt/, "Annual general meeting",
      "Once a year the owners meet at the annual general meeting (årsstämma) to vote on the dividend, the board and big decisions. As a shareholder you can go and vote; small owners rarely change the outcome, but it's your right.",
      "What is an årsstämma?", ["stämma"]],
    [/\bmoat\b|competitive advantage|konkurrensfördel|vallgrav/, "Competitive advantage",
      "A competitive advantage (a \"moat\") is what keeps rivals away: a strong brand, patents, a network everyone uses, or being cheapest. Companies with a wide moat can often keep good margins for many years.",
      "What is a moat?", ["moat"]],
    [/(does|do) (the )?(ceo|management|vd|ledning|leadership) matter|what does (a|the) (ceo|vd) do|why (does|is) the ceo|ceo (left|leaving|quit|resigned)|vd:?n? (avgår|slutar|lämnar)|who runs (the|a) company/, "Management",
      "The CEO and board decide where the company is going, so they matter a lot. Investors watch whether management owns shares themselves, keeps its promises, and how it handles bad times. A CEO leaving suddenly often moves the price.",
      "Does the CEO matter?", ["vd", "ceo"]],
    [/substansrabatt|net asset value discount|investmentbolag rabatt|discount to nav/, "Investment company discount",
      "Investment companies like Investor and Industrivärden own stakes in other companies. Their share price is often below the value of what they own (substansrabatt). A big discount can be a chance; a premium means you pay extra for the management.",
      "What is substansrabatt?", ["substans"]],
    [/cyclical|cykliska|defensive|defensiva/, "Cyclical vs defensive",
      "Cyclical companies, like industry, trucks and steel, do great in good times and poorly in bad. Defensive companies, like healthcare, food and telecom, are steadier because people need them anyway.",
      "Cyclical or defensive?", ["cykl", "defensiv"]],
    [/\besg\b|sustainab|hållbar|ethical|etisk|green fund|grön/, "Sustainable investing",
      "Sustainable (ESG) funds skip or limit companies in things like weapons, tobacco or fossil fuels, and favour ones with better environmental and social records. Labels vary a lot between funds, so check what a fund actually excludes.",
      "What are sustainable funds?", ["hållbar", "esg"]],

    // --- products and markets
    [/\bbonds?\b|obligation|räntefond|interest fund|fixed income/, "Bonds and interest funds",
      "A bond is a loan to a government or company that pays interest. Interest funds (räntefonder) hold many such loans. They move much less than stocks and give less over time, so people use them for money they want to keep stable.",
      "What are bonds?", ["obligation", "bond", "ränte"]],
    [/savings account|sparkonto|bank account (or|vs) stocks|keep (it|money) in the bank/, "Savings account vs stocks",
      "A savings account is safe (guaranteed by the state up to a limit) but grows slowly. Stocks grow more over long periods but can drop a lot on the way. Many keep their buffer and short-term money in the bank, and long-term money in stocks or funds.",
      "Bank account or stocks?", ["sparkonto"]],
    [/what is inflation|inflation (mean|do)|vad är inflation|prices (rising|going up) everywhere/, "Inflation",
      "Inflation is when prices in general rise, so each krona buys a bit less every year. Money that sits still slowly loses value. Over long periods, stocks have usually grown faster than inflation, while cash hasn't.",
      "What is inflation?", ["inflation"]],
    [/what is (a |the )?(stock market|stock exchange|börs(en)?)\??$|vad är (en )?börs|how does the stock (market|exchange) work|what is nasdaq stockholm/, "The stock exchange",
      "The stock exchange is a marketplace where shares are bought and sold. Swedish companies trade on Nasdaq Stockholm. Your broker sends your order there and matches it with someone who wants to sell.",
      "How does the stock market work?", ["exchange", "börs"]],
    [/opening hours|when (is|does) (the )?(\w+ )?(stock )?(market|exchange|börs\w*) (open|close)|(market|börsen) (opens?|closes?)|öppnar börsen|stänger börsen|öppettider|när öppnar|när stänger|trading hours|weekend/, "When the market is open",
      "Stockholm is open weekdays 09:00–17:30. US markets are open 15:30–22:00 Swedish time. Markets are closed on weekends and some holidays, so prices don't move then.",
      "When is the market open?", ["öppet", "hours"]],
    [/price (jump|gap)s? at (the )?open|why does it (jump|change) (in the morning|at open)|after hours|efterhandel/, "Jumps at the open",
      "News that comes out when the market is closed, like reports at 07:00, gets priced in the moment it opens. That's why a stock can start the day several percent up or down.",
      "Why do prices jump at the open?", []],
    [/option|warrant|certifikat|bull (cert|certifikat)|bear (cert|certifikat)|mini future|turbo|leveraged|hävstång/, "Options, certificates and leverage",
      "Options, warrants and bull/bear certificates use leverage: they move several times more than the stock, both up and down, and can go to zero fast. They're built for short-term trading, and most private users lose money on them.",
      "What are bull/bear certificates?", ["certifikat", "option", "hävstång"]],
    [/\bleverage\b|use leverage|belåning|margin loan|belån|borrow (money )?to (invest|buy)|låna (pengar )?(till|för att köpa) aktier|leverage (my|to)/, "Borrowing to invest",
      "Some brokers let you borrow against your shares. It makes gains bigger, but losses too, and if prices fall the broker can force you to sell at the worst moment. It's one of the most common ways people lose a lot.",
      "Should I borrow to invest?", ["belån", "låna"]],
    [/crypto|bitcoin|krypto|ethereum/, "Crypto vs stocks",
      "A share is a piece of a company with real profits. Crypto has no profits behind it; its price depends only on what others will pay, so it swings far more. The app doesn't follow crypto. If you own some, many keep it to a small part of their savings.",
      "Crypto or stocks?", ["crypto", "krypto", "bitcoin"]],
    [/real estate|property fund|fastighetsfond|buy (a )?(house|apartment) or|reit/, "Property investing",
      "You can own property through property company shares (like Sagax or Fabege) or property funds. They often pay dividends but are sensitive to interest rates, because property companies borrow a lot.",
      "What about property stocks?", ["fastighet", "property"]],
    [/active fund|aktiv fond|index (fund )?(vs|or) active|förvaltad|managed fund|fund manager/, "Index funds vs active funds",
      "Active funds have managers who pick stocks and usually charge 1–2 % a year. Index funds just follow a market for around 0,1–0,4 %. Over 10+ years, most active funds have done worse than their index after fees.",
      "Index fund or active fund?", ["aktiv", "active"]],
    [/fund fee|fondavgift|\bter\b|ongoing charge|yearly fee|årlig avgift|how much does a fund cost/, "Fund fees",
      "A fund takes a yearly fee from your money, shown as a percentage. 1 % sounds small, but over 30 years it can eat a big chunk of the gain compared to 0,2 %. Check the fee before you pick a fund.",
      "How much do fund fees matter?", ["fondavg"]],
    [/global fund|swedish fund|sverigefond|globalfond|home bias|world fund|only swedish|bara svenska/, "Swedish or global?",
      "Sweden is less than 1 % of the world's stock market, so a global fund spreads your money over thousands of companies in many countries. Many Swedes own both a global fund and some Swedish stocks they know.",
      "Swedish or global funds?", ["global"]],
    [/fund price|nav\b|fondkurs|why (can't|cant) i see (the )?fund price|fund (only )?updates once/, "How fund prices work",
      "Most funds get one price per day, set after the market closes. If you buy during the day, you get that evening's price. ETFs are the exception; they trade all day like shares.",
      "How are fund prices set?", ["fondkurs"]],
    [/what (is|does) volatil|volatility mean|volatilitet/, "Volatility",
      "Volatility is how much a price swings. The app shows it as \"usually moves ±X % in a month\". Higher volatility means bigger ups and downs, and a bumpier ride.",
      "What is volatility?", ["volatil"]],
    [/liquidity|likviditet|hard to sell|can't sell|no buyers/, "Liquidity",
      "Liquidity is how easily you can buy or sell without moving the price. Big companies trade millions of shares a day; small ones might trade a few, which means bigger spreads and harder exits.",
      "What is liquidity?", ["likvid"]],
    [/short squeeze|squeeze/, "Short squeeze",
      "A short squeeze is when a stock that many have bet against rises, so the short sellers rush to buy shares back to limit losses, which pushes the price even higher. It can be fast and wild, then fall back.",
      "What is a short squeeze?", ["squeeze"]],
    [/insider trading (illegal|crime|brott)|is insider trading|insiderbrott|illegal to trade/, "Insider trading vs insider reports",
      "Trading on secret information before it's public is a crime. What the app shows is different: insiders legally buying or selling and reporting it to Finansinspektionen, as they must.",
      "Is insider trading illegal?", []],
    [/consensus|konsensus|average (analyst|rating)|what most analysts/, "Analyst consensus",
      "Consensus is the average view of all analysts covering a stock. The app shows the ratings it has seen in the last 2 weeks; ask \"what do the banks say about X?\".",
      "What is consensus?", ["konsensus"]],
    [/technical analysis|teknisk analys|chart pattern|support (and|&) resistance|moving average|glidande medel|rsi\b|macd/, "Technical vs fundamental analysis",
      "Fundamental analysis looks at the business: profits, growth, debt and price. Technical analysis looks at price charts and patterns. Long-term investors mostly rely on fundamentals; studies give technical patterns a mixed record.",
      "What is technical analysis?", ["teknisk", "technical"]],
    [/read (a|the) (chart|graph)|candle|candlestick|ljusstake|how to read/, "Reading a price chart",
      "A price chart shows the price over time. Up means it got more expensive. Zoom out: a scary drop over a week can look tiny over 5 years. In the app you can drag the timeline under the graph and add markers.",
      "How do I read a chart?", ["chart", "graf"]],
    [/ticker|kortnamn|symbol\b|what does (b|sdb|st) mean/, "Tickers",
      "A ticker is a stock's short name on the exchange, like VOLV-B for Volvo B. \".ST\" means Stockholm. SDB is a Swedish depository receipt for a foreign company listed here, like Autoliv SDB.",
      "What is a ticker?", ["ticker"]],

    // --- feelings and habits
    [/scared|afraid|nervous|worried|anxious|rädd|orolig|nervös|stress|can't sleep|panic/, "Feeling nervous about the market",
      "That's really normal, especially when prices drop. A few things that help: only invest money you won't need for years, keep a buffer in the bank, spread your money, and check less often. If a drop keeps you up at night, it can be a sign to hold a bit less in stocks, and that's okay.",
      "What if I get nervous?", ["rädd", "orolig", "scared", "worried"]],
    [/regret|ångra|missed (out|the chance)|should have bought|borde ha köpt/, "Missed out?",
      "Everyone has a stock they wish they'd bought earlier. Chasing it now because it rose isn't a plan. What matters is having a plan you can stick to from here.",
      "I missed out on a stock, what now?", ["ångr", "regret"]],
    [/(how|can i) (get|become) rich|blir? (man |jag )?rik|bli rik|millionaire fast|double my money|dubbla/, "Getting rich",
      "There's no safe way to get rich quick in stocks. The boring way works best for most: save regularly, spread it out, keep fees low and give it many years. At 7 % a year, money roughly doubles every 10 years.",
      "How do people build wealth?", []],
    [/\b(too young|för ung|as a student|i'?m a student|i'?m young|i am young|ung|unga|teenager|in my (20s|twenties)|my age|at my age)\b/, "Investing when you're young",
      "Being young is a big advantage: time lets compound growth do the work. Even small monthly amounts add up over decades. Start with a buffer, then a simple fund, and learn as you go.",
      "Should I start young?", ["student"]]
  ];
  // a few specific explainers must win over general ones ("what is a stock split" is not "what is a stock")
  ["Stock splits", "When your stock drops", "Why prices move", "Putting a lot in one company"].forEach(function (t) {
    var i = BASICS.map(function (b) { return b[1]; }).indexOf(t); if (i > 0) BASICS.unshift(BASICS.splice(i, 1)[0]);
  });
  // the specific ready-made answers are checked first; they also feed the key-word fallback and the buttons
  for (var fi = FAQ.length - 1; fi >= 0; fi--) {
    BASICS.unshift([FAQ[fi][0], FAQ[fi][1], FAQ[fi][2]]);
    if (FAQ[fi][3]) BASIC_Q[FAQ[fi][1]] = FAQ[fi][3];
    if (FAQ[fi][4].length) CONCEPTS.push([FAQ[fi][4], [], FAQ[fi][1]]);
  }

  function basicsAnswer(q) {
    var hit = BASICS.filter(function (b) { return b[0].test(q); })[0];
    return hit ? '<div class="ag-title">' + esc(hit[1]) + "</div><p>" + esc(hit[2]) + "</p>" : null;
  }
  var TOPICS = [
    [/^(hi|hello|hey|hej|hallå|tjena|yo)\b/, function () { return '<div class="ag-title">Hey! 👋</div><p>Ask me about any stock, or two to compare. I can also tell you why something moved, what the banks think, how your portfolio is doing, what the market did today, or when you\'ll hit your savings goal. Typos are totally fine.</p>'; }],
    [/buffer|buffert|emergency|savings account|sparkonto|keep in savings|how much (cash|money) should i (keep|have)/, function () { return '<div class="ag-title">Money to keep aside</div><p>A common rule is to keep a buffer of about 3–6 months of your costs in a savings account before investing, so you never have to sell stocks after a drop to pay for something. Money you need within a few years is usually kept out of stocks for the same reason.</p>'; }],
    [/index ?fund|indexfond|(fund|fond)s? (or|vs|eller) (single |enskilda )?(stock|aktie)|single stocks|enskilda aktier|what is a fund|vad är en fond|spara i fond|good to save in fund|bra att spara i fond/, function () { return '<div class="ag-title">Funds and single stocks</div><p>A fund holds many companies at once. An index fund simply follows a whole market (for example the world or Sweden), usually with low fees around 0,1–0,4 % a year. If one company does badly, it is a small part of the fund.</p><p>A single stock can rise or fall much more, both ways, because everything rides on one company. Many long-term savers keep most of their money in broad funds and a smaller part in single stocks they follow closely.</p>'; }],
    [/dividend|utdelning/, function () { return '<div class="ag-title">Dividends</div><p>A dividend is part of the company\'s profit paid out to shareholders, usually once or a few times a year. On the day after the "X-day" the share price normally drops by about the same amount, so a dividend is not free money: it is value moved from the share to your account. Companies can cut it in bad years.</p>'; }],
    [/what (is|does|are)|mean|betyder|vad är|explain|förklara/, null], // marker: explanation requests (used below for short selling)
    [/crash|krasch|market (falls?|drops?)|börsen (rasar|faller)|what happens if .* (fall|drop)/, function () { return '<div class="ag-title">When the market falls</div><p>Big falls happen every few years. The Swedish market fell about 50 % in 2008 and around 30 % in early 2020, and both times it later climbed back, though it took months to years. People who had to sell during the fall locked in the loss.</p><p>That is why a buffer, a long time horizon and spreading money over many companies matter more than timing.</p>'; }],
    [/good time|right time|bra tid|rätt tid|timing|wait (for|until)|vänta/, function () { return '<div class="ag-title">Is now a good time?</div><p>Nobody can reliably tell, not even the banks. Studies show that time in the market has mattered far more than picking the moment. Saving the same amount every month is one way people avoid the question: you buy a bit at high prices and a bit at low prices.</p>'; }],
    [/interest rate|ränta|riksbank|styrränta/, function () { return '<div class="ag-title">Interest rates and stocks</div><p>When the Riksbank raises its policy rate, loans cost more and safe savings pay more, which often weighs on stock prices, especially for property companies and fast-growing firms. When rates are cut, the opposite tends to happen. Banks often earn more when rates are higher.</p>'; }],
    [/\bgold\b|\bguld\b/, function () { return '<div class="ag-title">Gold</div><p>Gold pays no dividend or interest; its price moves with fear, interest rates and the dollar. It has often held up when stocks fell, but it can also stand still for years. Some savers keep a small part in gold as a counterweight; the app doesn\'t follow its price.</p>'; }],
    [/sell (everything|all)|sälja allt|sell all my/, function (q, ctx) { return portfolioAnswer(q, ctx) + '<p class="ag-note">Selling everything is a big step that I can\'t decide for you. Selling after a fall locks in the loss, and selling with a profit can mean tax (unless it is an ISK). It can help to write down why you bought each holding and check if that reason still holds.</p>'; }],
    [/börs|\bmarket\b|marknaden|omx|stockholm (today|idag)|how are stocks|hur går/, marketAnswer],
    [/volatil|safe(st)? stock|säker|calm|stable|stabil|riskiest|move the most|svänger/, swingAnswer],
    [/sector|sektor|bransch|industries|(bank|health|tech|telecom|tele|property|industry|industrial|machine|car|truck|mining|steel|defen[cs]e|gaming|game|retail|shop|consumer|energy|oil|construction|shipping|media)\w*( \w+)? (stocks|companies|shares|sector|bolag|aktier)|kind of compan|type of compan/, sectorAnswer]
  ];
  function topicAnswer(q, ctx) {
    for (var i = 0; i < TOPICS.length; i++) if (TOPICS[i][1] && TOPICS[i][0].test(q)) return TOPICS[i][1](q, ctx);
    return null;
  }

  var EXAMPLES = ["Volvo or Atlas Copco?", "What are shares?", "How do I add a stock?", "How's my portfolio doing?", "How do I change sources?", "Put a marker today called Started", "What do the banks like right now?"];

  function candidatesFor(names, ctx) {
    var all = candidates(ctx);
    return names.map(function (n) { return all.filter(function (c) { return same(c.name, n); })[0]; }).filter(Boolean);
  }
  function reset() { memo.stocks = []; memo.amount = null; }
  function answer(question, ctx) {
    var raw = String(question || "").trim();
    if (!raw) return { html: "", examples: EXAMPLES };
    var q = informal(raw), ql = fixWords(q.toLowerCase());
    var stocks = findStocks(q, ctx), amt = numbers(noDates(q)).filter(function (n) { return n >= 100; })[0];
    if (amt && !has(ql, /\b(marker|markers|markör|markera)\b/)) memo.amount = amt;
    // follow-ups: "compare them", "why that one", "and Volvo?"
    var follow = has(ql, /\b(them|they|those|these|it|that one|this one|both|all of them|dem|dom|de|den|dessa|båda)\b|^(and|what about|how about|och|vad sägs om)\b/);
    var topical = TOPICS.some(function (t) { return t[1] && t[0].test(ql); }) || !!basicsAnswer(ql) || !!conceptAnswer(ql);
    if (!stocks.length && follow && memo.stocks.length && !topical && !has(ql, /split|fördela|dela upp|spread|sprid|good buy|bra köp|my portfolio|my stocks|portfölj/)) stocks = candidatesFor(memo.stocks, ctx);
    if (stocks.length) memo.stocks = stocks.map(function (c) { return c.name; });
    var stock = stocks[0] || null;
    var priceQ = has(ql, /\b(reasonable|good|fair|right|best|ok|smart|bra|rimlig|vettig|lagom|bästa)?\s*(price|prize|pris|kurs|level|nivå|point)\s+(to|för att|att)\s+(sell|buy|get in|get out|exit|take profit|sälja|köpa)|(sell|buy|sälja|köpa)\s+(\w+\s+){0,3}(at|for|på|vid)\s+(what|which|vilken|vilket|what kind of)\s*(price|prize|pris|kurs|level)?|what (price|prize|level) (should|would|to|do)|vilket pris|vilken kurs|till vilket pris|fair value|what('s| is) (\w+ ){1,3}worth|vad är (\w+ ){1,3}värd|how (high|low|far) (can|could|will|might)|hur (högt|lågt|långt) kan|price target|riktkurs(en)? (för|på)|target (price )?(for|on)|sell price|buy price|säljkurs|exit price|when (should|do) i sell (\w+ ){1,3}(at|price)/);
    if (priceQ && !stock && has(ql, /what('s| is| are) (a |the )?(price target|target price|riktkurs)|vad (är|betyder) (en )?riktkurs|price targets? mean/)) priceQ = false;
    var priceStock = stock || (priceQ && memo.stocks.length ? candidatesFor(memo.stocks, ctx)[0] : null);
    if (priceQ && priceStock) {
      memo.stocks = [priceStock.name];
      var pm = has(ql, /\b(buy|get in|köpa|köp|enter)\b/) && !has(ql, /\b(sell|sälja|exit|get out)\b/) ? "buy" : has(ql, /\b(sell|sälja|exit|get out|take profit)\b/) ? "sell" : "worth";
      return { html: priceAnswer(ql, ctx, priceStock, pm), examples: [pm === "sell" ? "What's a good price to buy " + short(priceStock.name) + "?" : "What's a reasonable price to sell " + short(priceStock.name) + "?", "What do the banks say about " + short(priceStock.name) + "?", "When do professionals sell?"] };
    }
    if (priceQ && !priceStock) return { html: '<p class="meta">Sure, which stock? For example "what\'s a reasonable price to sell Volvo?"</p>', examples: ["What's a reasonable price to sell Volvo?", "What is Saab worth?"] };
    if (!has(ql, /^(how|hur|what is|vad är)\b/) && has(ql, /\b(marker|markers|markör|markörer|markera)\b|\bmark (it|this|that|the|when|today|on)\b|\bput a mark/)) { memo.stocks = []; return markerAnswer(ql, raw, ctx); }
    var basic = basicsAnswer(ql);
    if (basic && /Can I buy for you\?|Is this advice\?/.test(basic)) return { html: basic };
    if (basic && stock && /When (professionals sell|to sell)|Putting a lot in one company|When your stock drops|Buying at an all-time high/.test(basic)) return { html: basic + '<hr class="ag-hr">' + decision(q, ctx, stock) };
    if (basic && (!stock || has(ql, /^(what|vad|does|is a|how do|can i|when should|why do)/))) return { html: basic, examples: ["Does the share price matter?", "What is an ISK?", "How do I get started?"] };
    if (has(ql, /insider|insyn|ledning|bought shares|köpt aktier|vd köp|ceo (buy|bought|sold)/)) return { html: insidersAnswer(ql, ctx, stock) };
    if (has(ql, /short|blank/)) return { html: (has(ql, /what (is|does|are)|mean|betyder|vad är|explain|förklara/) ? '<div class="ag-title">Short selling</div><p>Short selling means a fund borrows shares, sells them, and hopes to buy them back cheaper later. A high number (above about 2 % of the shares) means several big investors expect the price to fall. They are often wrong too, and when they buy back the price can jump.</p><hr class="ag-hr">' : "") + shortsAnswer(ql, ctx, stock) };
    var goodQ = !stock && has(ql, /good buy|bra köp|what makes .*good|how (do|should|would) i (pick|choose)|how to (pick|choose)|hur väljer|what (should|do) i look (for|at)|what to look for|good stock look|good buy look/);
    var splitQ = !has(ql, /stock splits?|share splits?|aktiesplit|splits? (mean|happen)|when (a|the) (stock|share|company) splits/) && has(ql, /\bsplit|fördela|dela upp|\bdivide\b|how much (in|into|on) each|spread (it|my|the|out)/) && !(stocks.length >= 2 && has(ql, /compare|vs|versus|\bor\b|eller/));
    if (goodQ && splitQ) return { html: goodBuyAnswer() + '<hr class="ag-hr">' + splitAnswer(q, ctx) };
    if (goodQ) return { html: goodBuyAnswer() };
    if (splitQ) return { html: splitAnswer(q, ctx) };
    if (!stock && has(ql, /highly|best stock|bästa|top stock|starkast rekommend|mest rekommend|what (should|to|can|do) i buy|which stocks? (should|to)|vad ska jag köpa|vilken aktie|vilka aktier|recommend|rekommend|banks? (like|love)|favou?rites/)) {
      var hr = highlyAnswer(ql, ctx); memo.stocks = hr.stocks; return { html: hr.html, examples: hr.examples };
    }
    if (!stock && has(ql, /goal|reach|save .* (a|per) month|a month|per month|spara|i månaden|mål|when will i|millionaire|miljonär/) && numbers(q).length && !has(ql, /should|buy|köpa|invest/)) return { html: goalAnswer(q, ctx) };
    if (!stock) { var t = topicAnswer(ql, ctx); if (t) return { html: t }; }
    if (has(ql, /goal|reach|spara|mål|when will i|\bsave\b|saving|sparande|millionaire|miljonär|get rich|bli rik/) && !stock) return { html: goalAnswer(q, ctx) };
    var whyQ = has(ql, /why|move|moved|happen|varför|hände|rasa|rusa|föll|steg|sjönk|stack|dippa|drop|jump|going (up|down)|go (up|down)|fell|rose|crash|tank|dump|plummet|pump|moon|skyrocket|soar|what is up with|going on with|wrong with|what is going on/);
    var anQ = has(ql, /analyst|analytiker|rating|riktkurs|target|\bbanks?\b|bankerna|experts?|what do .* (say|think)|vad säger|vad tycker|why (is|are) .* (recommended|liked)/);
    if (stocks.length >= 2 && !whyQ && !anQ) return { html: compare(q, ctx, stocks), examples: ["How should I split it?", "Why did " + short(stocks[0].name) + " move?"] };
    if (stock && whyQ) return { html: stocks.slice(0, 3).map(function (s) { return why(ql, ctx, s); }).join('<hr class="ag-hr">') };
    if (stock && anQ) return { html: stocks.slice(0, 3).map(function (s) { return analystsAnswer(ql, ctx, s); }).join('<hr class="ag-hr">') };
    if (stock) return { html: decision(q, ctx, stock), examples: ["What's a reasonable price to sell " + short(stock.name) + "?", "Why did " + short(stock.name) + " move?", "What do the banks say about " + short(stock.name) + "?"] };
    if (has(ql, /portfolio|portfölj|profit|vinst|my stocks|my stuff|my money|mina aktier|my holdings|how am i|how is my|how are my|am i doing|risk|spread|diversif|sprid|innehav|hur går det för mig/)) return { html: portfolioAnswer(ql, ctx) };
    if (has(ql, /compare|jämför|\bvs\b|versus/) || (follow && !memo.stocks.length)) return { html: '<p class="meta">Sure, which ones? Name 2 or 3 stocks, like "Volvo or Atlas Copco?"</p>', examples: ["Volvo or Atlas Copco?", "What do the banks like right now?"] };
    if (!stock) { var ca = conceptAnswer(ql); if (ca) return { html: ca, examples: ["When should I sell?", "What makes a good buy?", "Does the share price matter?"] }; }
    var near = nearest(q, ctx);
    if (near.length) return {
      html: '<p class="meta">Hmm, not 100 % sure which one you mean. ' + near.map(function (c) { return "<b>" + esc(short(c.name)) + "</b>"; }).join(" or ") + "?</p>",
      examples: near.map(function (c) { return (stocks.length ? "" : "Tell me about ") + short(c.name); }).concat(near.length >= 2 ? [short(near[0].name) + " or " + short(near[1].name) + "?"] : [])
    };
    var cb = closestBasics(ql);
    if (cb.length && cb[0].sc >= 2 && (cb.length === 1 || cb[0].sc > cb[1].sc)) return {
      html: '<p class="ag-open">I think you\'re asking about this:</p><div class="ag-title">' + esc(cb[0].b[1]) + "</div><p>" + esc(cb[0].b[2]) + "</p>",
      examples: cb.slice(1).map(function (x) { return BASIC_Q[x.b[1]]; }).filter(Boolean).concat(["Something else? Name a stock"]).slice(0, 3)
    };
    if (cb.length) return { html: '<p class="meta">Hmm, not 100 % sure what you mean 🤔 Is it one of these?</p>', examples: cb.map(function (x) { return BASIC_Q[x.b[1]]; }).filter(Boolean).concat(["What makes a good buy?"]) };
    return { html: '<p class="meta">Hmm, I didn\'t quite get that 🤔 Try naming a stock (typos are fine), or tap one of these:</p>', examples: EXAMPLES };
  }

  root.SNAgent = { answer: answer, examples: EXAMPLES, stockFacts: stockFacts, findStocks: findStocks, reset: reset };
})(window);
