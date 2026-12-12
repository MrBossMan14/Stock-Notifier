// Stock Notifier: the news sources people can switch on and off (same list on the phone and the PC).
// idOf() works out which source a news line or update line came from; isOn() says if the user wants it.
(function (root) {
  "use strict";
  var LIST = [
    { id: "di", region: "Sweden", name: "Dagens Industri", mono: "DI", color: "#d6246e", desc: "Fast, serious Swedish business news." },
    { id: "placera", region: "Sweden", name: "Placera", mono: "PL", color: "#00a86b", desc: "Avanza's newsroom and the Finwire news feed." },
    { id: "affarsvarlden", region: "Sweden", name: "Affärsvärlden", mono: "AFV", color: "#0b3d91", desc: "Stock analyses and bank ratings." },
    { id: "aktiespararna", region: "Sweden", name: "Aktiespararna", mono: "AS", color: "#d71f26", desc: "The savers' association: analyses for private investors." },
    { id: "borsvarlden", region: "Sweden", name: "Börsvärlden", mono: "BV", color: "#12355b", desc: "Quick news on Stockholm stocks." },
    { id: "privataaffarer", region: "Sweden", name: "Privata Affärer", mono: "PA", color: "#e5801e", desc: "Personal finance: funds, savings and pensions." },
    { id: "cnbc", region: "USA", name: "CNBC", mono: "CN", color: "#005594", desc: "Fast US market news." },
    { id: "yahoo", region: "USA", name: "Yahoo Finance", mono: "Y!", color: "#6001d2", desc: "News on US and global companies." },
    { id: "marketwatch", region: "USA", name: "MarketWatch", mono: "MW", color: "#1b8a43", desc: "US market news and prices." },
    { id: "wsj", region: "USA", name: "The Wall Street Journal", mono: "WSJ", color: "#222222", desc: "In-depth US business news." },
    { id: "barrons", region: "USA", name: "Barron's", mono: "B", color: "#0d2a4a", desc: "Weekly US market analysis." },
    { id: "fool", region: "USA", name: "The Motley Fool", mono: "MF", color: "#6a2c91", desc: "Long-term investing in plain language." },
    { id: "seekingalpha", region: "USA", name: "Seeking Alpha", mono: "SA", color: "#e8710a", desc: "Analyses with both the bull and the bear case." },
    { id: "finviz", region: "USA", name: "Finviz", mono: "FV", color: "#2f3542", desc: "Stock screener, mostly US." },
    { id: "stocktwits", region: "USA", name: "Stocktwits", mono: "ST", color: "#1a9fe0", desc: "What investors are talking about right now." },
    { id: "reuters", region: "Global", name: "Reuters", mono: "R", color: "#f26b21", desc: "Neutral world and market news." },
    { id: "bloomberg", region: "Global", name: "Bloomberg", mono: "BB", color: "#1a1a1a", desc: "Global markets and economics." },
    { id: "ft", region: "Global", name: "Financial Times", mono: "FT", color: "#990f3d", desc: "Global business news from London." },
    { id: "morningstar", region: "Global", name: "Morningstar", mono: "MS", color: "#c8102e", desc: "Fund and stock ratings." },
    { id: "investing", region: "Global", name: "Investing.com", mono: "IN", color: "#e8a317", desc: "Prices and economic calendars." },
    { id: "tradingview", region: "Global", name: "TradingView", mono: "TV", color: "#2962ff", desc: "Charts and traders' ideas." },
    { id: "other", region: "Other", name: "Other news sites", mono: "+", color: "#6f7488", desc: "Realtid, EFN, SvD and other sites found through Google News." }
  ];
  var REGIONS = [["Sweden", "Swedish news sites"], ["USA", "US news sites"], ["Global", "World news sites"], ["Other", "Everything else"]];
  var BY = {};
  LIST.forEach(function (s) { BY[s.id] = s; });
  // Names as they appear on news lines ("DI" from Google News, "Placera (Finwire)" from the news feed)
  var NAMES = { "di": "di", "di.se": "di", "dagens industri": "di", "placera": "placera", "placera (finwire)": "placera",
    "affärsvärlden": "affarsvarlden", "affarsvarlden": "affarsvarlden", "aktiespararna": "aktiespararna", "börsvärlden": "borsvarlden",
    "borsvarlden": "borsvarlden", "privata affärer": "privataaffarer", "cnbc": "cnbc", "yahoo finance": "yahoo", "yahoo": "yahoo",
    "marketwatch": "marketwatch", "the wall street journal": "wsj", "wall street journal": "wsj", "wsj": "wsj", "barron's": "barrons",
    "barrons": "barrons", "the motley fool": "fool", "motley fool": "fool", "seeking alpha": "seekingalpha", "finviz": "finviz",
    "stocktwits": "stocktwits", "reuters": "reuters", "bloomberg": "bloomberg", "financial times": "ft", "ft": "ft",
    "morningstar": "morningstar", "investing.com": "investing", "tradingview": "tradingview" };

  function idOf(it) {
    if (!it) return "other";
    var sid = String(it.sourceId || "").toLowerCase();
    if (BY[sid] && sid !== "other") return sid;
    if (/^placera/.test(sid)) return "placera";
    var nm = String(it.source || "").toLowerCase().trim();
    if (NAMES[nm]) return NAMES[nm];
    return "other";
  }
  // off: { sourceId: false } for the ones switched off. Everything is on until the user turns it off.
  function isOn(off, it) {
    if (!off) return true;
    // an analyst line counts if any of its ratings comes from a source that is on
    if (it && Array.isArray(it.views) && it.views.length) return it.views.some(function (v) { return isOn(off, v); });
    if (it && !it.sourceId && !it.source) return true; // e.g. your own plan lines
    return off[idOf(it)] !== false;
  }
  function offList(off) { return Object.keys(off || {}).filter(function (k) { return off[k] === false; }); }
  function countOn(off) { return LIST.filter(function (s) { return !off || off[s.id] !== false; }).length; }

  root.SNSources = { list: LIST, regions: REGIONS, byId: BY, idOf: idOf, isOn: isOn, offList: offList, countOn: countOn };
})(typeof window !== "undefined" ? window : globalThis);
