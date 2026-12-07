# Stock Notifier

Website for Stock Notifier, a free Windows app that shows a calm weekly summary of your stocks and the market, from trusted Swedish, US and global sources, as a popup in the corner of your screen.

- `index.html` is the website (served with GitHub Pages).
- `Stock-Notifier.zip` is the app download. It contains the full source code; Windows builds the app on the user's own PC.

General information, not financial advice.

## Weekly feed

Every Friday at 09:00 (Swedish time) a new update is published to `feed/latest.json` (with a copy in `feed/history/`). Every installed app downloads it from
`https://mrbossman14.github.io/Stock-Notifier/feed/latest.json` and shows only the items that match its user's topics, sources and holdings.

Item fields: `category` (summary, holdings, bigMoves, market, upcoming), `text`, `source`, `sourceId`, `url`, optional `movePercent` and `companies`.
