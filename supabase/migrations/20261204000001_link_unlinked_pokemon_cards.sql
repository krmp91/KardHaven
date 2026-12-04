-- About 550 Pokémon cards (mostly ex, V and VSTAR) came from TCGdex without a dex
-- number, so search couldn't find them across languages ("zoroark" didn't find
-- "Nのゾロアークex"). This links each of them to the Pokémon whose name appears in the
-- card's name: the Japanese name for Japanese cards, the English name otherwise.
-- The longest matching name wins, so "Nのゾロアークex" is Zoroark, not Zorua, and
-- "Mewtwo" isn't Mew. Cards that name no Pokémon (fossil cards) stay unlinked.
-- Only touches cards that have no dex number; TCGdex's own links are left alone.

update public.cards c
set dex_ids = array[m.dex_id]
from (
  select
    c2.id,
    (
      select s.dex_id
      from public.species s
      where (c2.catalog_language = 'ja' and s.name_ja is not null and position(s.name_ja in c2.name) > 0)
         or (c2.catalog_language <> 'ja' and s.name_en is not null
             and position(lower(s.name_en) in lower(c2.name)) > 0)
      order by length(case when c2.catalog_language = 'ja' then s.name_ja else s.name_en end) desc, s.dex_id
      limit 1
    ) as dex_id
  from public.cards c2
  where c2.category = 'Pokemon' and c2.dex_ids is null
) m
where c.id = m.id
  and m.dex_id is not null;
