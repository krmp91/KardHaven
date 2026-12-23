# Later iterations

Ideas we've agreed on but not built yet.

## Prices from more places than Cardmarket

Today every price is Cardmarket's (via TCGdex), in EUR converted to DKK. Later, also show
prices from other places, so you can compare and get a fairer value:

- TCGplayer (US market, USD): done – stored next to Cardmarket, used when Cardmarket has
  no price, and a ⚠ shows when the two are 3× or more apart.
- eBay: **next, as an experimental comparison source only.** Waiting for Production
  Browse API access (developer.ebay.com; App ID + Cert ID go in as Supabase secrets, set
  by the owner). Rules agreed on 2026-12-05:
  - Label it "eBay asking-price estimate" – never "market price" or "sold price". The
    Browse API only shows current listings (asking prices), not sales.
  - Show it as its own section in the price details (`kind: 'comparison'` in
    components/PriceDetails.tsx), with median / lowest / highest, number of listings and
    a link to the eBay search.
  - Filter out graded, lots, proxies etc. (PSA, BGS, CGC, lot, bundle, proxy, custom) and
    use the median.
  - Fetch when a card page is opened, not nightly for every card (free limit: 5,000
    calls a day).
  - **Never** use it for the collection value (don't add it to `VALUE_PROVIDERS` in
    lib/prices.ts) until we've tested on real cards that the estimates are reliable.
  - eBay's sold prices (Marketplace Insights API) need partner approval; unlikely for now.
- PriceCharting, for graded values (PSA, BGS, CGC) and older or Japanese cards.
- Danish shops, if any have a usable price list.

Decided: the user picks the source under Profile → Price source (Cardmarket is the
default, TCGplayer the alternative); when the chosen one has no price, the other is used,
and the app shows which source, its currency and its update date.
Each price should also have a link to the card on that site (e.g. its Cardmarket page),
so you can open it and check the price and listings yourself. TCGdex may return
Cardmarket/TCGplayer product ids we can build the links from; otherwise link to a search
for the card's name and set on the site.

`price_history` already has a `source` column; `card_prices` would need one (today it only holds Cardmarket).

## Price quality

- A Near Mint price: Cardmarket's numbers from TCGdex cover all conditions together.
  A price per condition needs another source (Cardmarket's own API, PriceCharting).
- TCGdex's data is sometimes off: Southern Islands Mew #1 is listed only as "Reverse
  holo", and its Cardmarket normal trend is €1,034 while holo is €72. Show where a
  price comes from, and maybe flag prices that differ a lot between sources.

## Other open items

- Own email sending (e.g. Resend) in Supabase: the built-in email only reaches the
  project's team and about 2 emails an hour, so friends can't get sign-up or reset emails.
- ~~CSV export of the collection.~~ Done (Profile → Export collection).
- ~~A price graph over time, from `price_history`.~~ Done: on card pages and as
  collection value under Statistics. Needs the daily server refresh
  (migration 20261220000000 + Vault secret `refresh_prices_secret`) to have a point for
  every day; without it, only days someone opened the app have a price.
- Collection value by purchase date (what you actually owned each day), instead of
  today's cards back in time – needs purchase dates on most cards.
