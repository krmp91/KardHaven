# Later iterations

Ideas we've agreed on but not built yet.

## Prices from more places than Cardmarket

Today every price is Cardmarket's (via TCGdex), in EUR converted to DKK. Later, also show
prices from other places, so you can compare and get a fairer value:

- TCGplayer (US market, USD): done – stored next to Cardmarket, used when Cardmarket has
  no price, and a ⚠ shows when the two are 3× or more apart.
- eBay sold listings (what cards actually sold for), especially for graded cards.
- PriceCharting, for graded values (PSA, BGS, CGC) and older or Japanese cards.
- Danish shops, if any have a usable price list.

Things to decide: which price counts as "the" value (one source, an average, or let the
user pick), how to convert currencies, and keep showing where each price comes from.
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
- CSV export of the collection.
- A price graph over time, from `price_history`.
