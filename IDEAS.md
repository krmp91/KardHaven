# Later iterations

Ideas we've agreed on but not built yet.

## Prices from more places than Cardmarket

Today every price is Cardmarket's (via TCGdex), in EUR converted to DKK. Later, also show
prices from other places, so you can compare and get a fairer value:

- TCGplayer (US market, USD). TCGdex already returns `pricing.tcgplayer` for many cards.
- eBay sold listings (what cards actually sold for), especially for graded cards.
- PriceCharting, for graded values (PSA, BGS, CGC) and older or Japanese cards.
- Danish shops, if any have a usable price list.

Things to decide: which price counts as "the" value (one source, an average, or let the
user pick), how to convert currencies, and keep showing where each price comes from.
`price_history` already has a `source` column; `card_prices` would need one (today it only holds Cardmarket).

## Other open items

- Forgot password: needs an email template change in Supabase (a code instead of a link).
- Your own photos of cards: an image picker package and upload to storage.
- CSV export of the collection.
- A price graph over time, from `price_history`.
