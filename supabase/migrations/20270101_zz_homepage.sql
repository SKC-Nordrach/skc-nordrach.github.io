-- Öffentliche Homepage (skcnordrach.github.io), 01.01.2027
--
-- 1. Nachrichten bekommen den Schalter „Auch auf der Homepage zeigen“. Er ist aus, auch bei allen
--    bisherigen Nachrichten. Setzen darf ihn, wer Nachrichten schreiben darf (Regeln der Tabelle news, unverändert).
-- 2. homepage_daten() liefert in einem Aufruf alles, was die Homepage zeigt, und sonst nichts:
--    freigegebene Nachrichten, Spieltermine, Mannschaftsergebnisse und die aktuellen Tabellen.
--    Keine Namen einzelner Spieler, keine Einzelergebnisse, keine Hinweise zu Spielen, keine Verfasser.
--    Eine GitHub Action ruft sie einmal je Stunde ohne Anmeldung auf und legt das Ergebnis als Datei zur Homepage.
--    Besucher der Homepage fragen die Datenbank nie selbst ab.

alter table public.news add column if not exists homepage boolean not null default false;
comment on column public.news.homepage is 'true: Titel, Text und Datum erscheinen auch auf der öffentlichen Homepage';

create or replace function public.homepage_daten()
returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'stand', to_char(now() at time zone 'Europe/Berlin', 'YYYY-MM-DD"T"HH24:MI'),
    'news', coalesce((
      select jsonb_agg(jsonb_build_object('id', n.id, 'datum', to_char(n.created_at at time zone 'Europe/Berlin', 'YYYY-MM-DD'),
               'titel', n.titel, 'text', n.text) order by n.created_at desc)
      from (select id, created_at, titel, text from public.news
            where homepage and geplant is null order by created_at desc limit 30) n), '[]'::jsonb),
    'spiele', coalesce((
      select jsonb_agg(jsonb_build_object('m', s.mannschaft, 'tag', s.spieltag,
               'anpfiff', to_char(s.anpfiff at time zone 'Europe/Berlin', 'YYYY-MM-DD HH24:MI'),
               'heim', s.heim, 'gegner', s.gegner, 'ort', o.name,
               'mp', case when b.id is null then null else jsonb_build_array(b.mp_wir, b.mp_gegner) end,
               'kegel', case when b.holz_wir is null then null else jsonb_build_array(b.holz_wir, b.holz_gegner) end)
             order by s.anpfiff, s.mannschaft)
      from public.spiele s
      left join public.spielorte o on o.id = s.spielort_id
      left join public.spielberichte b on b.mannschaft = s.mannschaft and b.spieltag = s.spieltag and b.heim = s.heim
                                       and b.datum between (s.anpfiff at time zone 'Europe/Berlin')::date - 200 and (s.anpfiff at time zone 'Europe/Berlin')::date + 200), '[]'::jsonb),
    'tabellen', coalesce((
      select jsonb_agg(jsonb_build_object('m', t.mannschaft, 'liga', t.liga, 'stand', t.stand, 'zeilen', (
               select jsonb_agg(jsonb_build_object('pl', r->'pl', 'team', r->'team', 'sp', r#>'{gesamt,sp}',
                        'tp', r#>'{gesamt,tp}', 'mp', r#>'{gesamt,mp}', 'kegel', r#>'{gesamt,kegel}') order by (r->>'pl')::int)
               from jsonb_array_elements(t.daten->'tabelle') r)) order by t.mannschaft)
      from (select distinct on (mannschaft) mannschaft, liga, stand, daten
            from public.liga_tabellen order by mannschaft, saison desc, spieltag desc) t), '[]'::jsonb));
$$;

-- Aufrufen darf sie jeder, auch ohne Anmeldung: Sie gibt nur heraus, was ohnehin auf der Homepage steht.
revoke all on function public.homepage_daten() from public;
grant execute on function public.homepage_daten() to anon, authenticated;

-- RÜCKNAHME:
-- drop function public.homepage_daten();
-- alter table public.news drop column homepage;
