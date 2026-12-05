# Test list – night of 4–5 December

Everything below is committed to master (4 new commits) but **not pushed** to GitHub.

## Step 0 – needs your OK first (2 minutes)

I wasn't allowed to change the live database or deploy while you slept, so prices and
the new search don't work until these run. Say "go" and I run them:

1. Apply 2 database changes: the price table, and the search improvements.
2. Deploy the `refresh-prices` server function, which fetches prices from Cardmarket via TCGdex.

Until then, the app works as before: values just don't show.

## Step 1 – Collection tab

- [ ] At the top: a box with **Total value**, how many cards you have, and how many are different.
      The first time, prices take a few seconds to show up.
- [ ] If you've entered purchase prices: **Paid** and **Gain/loss** (green or orange).
- [ ] Each row shows the card's value on the right, and gain/loss under it if you entered a purchase price.
- [ ] **Duplicates**: shows only cards you own more than 1 copy of.
- [ ] Sorting: **Newest**, **Value** (most valuable first) and **Name**.
- [ ] The search box "Find in your collection…" filters by name, set or number.
- [ ] Japanese cards show the English name first and the Japanese name under it.
- [ ] Pull down to refresh.

## Step 2 – Statistics (tap the value box at the top)

- [ ] Total value, the 10 most valuable cards, value by set.
- [ ] Best and worst buys (needs purchase prices on some cards).
- [ ] Tapping a card opens it.

## Step 3 – Open a card in the collection

- [ ] **Market value** at the top, with gain/loss when there's a purchase price.
- [ ] Switch to Holo or Reverse holo: the value changes if Cardmarket has a separate price for it.
- [ ] **Raw / Graded**: pick Graded → choose a company (PSA, BGS…) and enter a grade → Save.
      The card shows e.g. "PSA 10" in the list.
- [ ] Saving Graded without a company or grade gives a warning.
- [ ] **Location**: "+ New location" → write e.g. "Binder 1" → Add → Save. Open another card:
      "Binder 1" is ready to pick.
- [ ] **Notes**: write something → Save → open again: it's still there.

## Step 4 – Search

- [ ] The "All" chip says "Alle" in Danish.
- [ ] Tapping **+** (quick add): you can now pick Normal / Holo / Reverse holo before the condition.
- [ ] `charizard ex` also finds the Japanese リザードンex cards (only after step 0).
- [ ] `pikachu v` finds ピカチュウV (after step 0).
- [ ] `30th` lists the set sorted by card number 1, 2, 3… (after step 0).
- [ ] The card page shows **Market value** under the rarity, also before step 0, because it comes straight from TCGdex.

## Step 5 – Wishlist

- [ ] The price of each card on the right, and "Price for the whole list" at the top.
- [ ] Japanese cards with the English name first.

## Step 6 – Login (sign out under Profile)

- [ ] Wrong password → "Wrong email or password." in Danish.

## Step 7 – Your own photos (new)

Restart the app first (close Expo Go and scan again), because a new part was added.

- [ ] Open a card in your collection → **📷 Take photo** → allow the camera → take a picture → crop → it shows big at the top.
- [ ] **Choose photo** picks one from your phone instead.
- [ ] Small pictures under the big one: tap to switch between your photo and the official image.
- [ ] Press and hold your photo → **Delete** → it's gone.
- [ ] Back in the Collection list, the card shows your photo instead of the official image.
- [ ] Deleting the card from your collection also deletes its photos.

## Step 8 – Sets and better search (new)

Needs the database change applied first (I'll do it when you say yes).

- [ ] `mew 20` shows only Mew cards (numbers 205, 208…), no Mewtwo.
- [ ] `mew` shows only Mew. Typing `mewt` still finds Mewtwo.
- [ ] Search tab with an empty box: **Browse sets** → list of sets, newest first, with logos. No Pocket sets.
- [ ] Type in the set search box, e.g. `151` or `base` → the list narrows.
- [ ] Tap a set → all its cards in number order (1, 2, 3… 10, 11…). Cards you own are bright with ×N, the rest dimmed.
- [ ] "You have X / Y" at the top; **Missing** shows only the ones you don't have.
- [ ] Search tab: tap **All sets ▾** → pick a set → search `pikachu` → only cards from that set. ✕ removes the set filter.
- [ ] Picking EN or JA narrows the set picker to that language's sets.

## Step 9 – Forgot password (new)

Needs the email template change in Supabase first (see the chat).

- [ ] Sign out → **Glemt adgangskode?** → enter your email → **Send kode**.
- [ ] The email has a 6-digit code (check spam).
- [ ] Enter the code and a new password twice → **Gem ny adgangskode** → you're in the app.
- [ ] Sign out and sign in with the new password.
- [ ] A wrong code says it's wrong or expired; two different passwords say they don't match.

## Step 10 – Price source (new)

- [ ] Profile → **Price source**: Cardmarket (EUR) is chosen. Switch to TCGplayer (USD).
- [ ] Collection: the total value changes, and under it "Prices from TCGplayer" shows.
  If some cards have no TCGplayer price, it says how many are valued via Cardmarket.
- [ ] Open a card in your collection: under the value it says the source, the price in
  its own currency (e.g. "$12.34 (USD)") and when it was updated. A card the chosen source
  has no price for says so in orange and uses the other source.
- [ ] Open a card from Search and tap the value: one section per source (Cardmarket in €,
  TCGplayer in $), each with its update date, "Used for the value" on the one in use,
  and an "Open on …" link. Check the TCGplayer link opens a search for the card.
- [ ] Switch back to Cardmarket; close and reopen the app – the choice is remembered.



- Prices are Cardmarket's trend price for an **ungraded card in good condition**, in EUR
  converted to DKK (7.46). Condition and grading don't change the price yet.
- About 85% of cards have a price (91% English, 76% Japanese). The rest say "No price found yet".
- Prices refresh automatically when they're older than 20 hours and you open the
  collection or wishlist.

## Not done (needs a decision)

- **CSV export** and **price development over time**: the price history is now being
  saved every day, so a graph can be built later.
