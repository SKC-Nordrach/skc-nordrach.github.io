-- Foto zu einer Nachricht (01.01.2027, Entscheidung: ein Foto, sichtbar in App und Homepage)
--
-- news.foto ist der Dateiname im neuen Speicher „news-fotos“. Das Handy verkleinert das Foto vor dem Hochladen
-- auf rund 300 KB; der Speicher nimmt nur JPEG bis 500 KB an.
--
-- Rechte am Speicher:
--   lesen:      freigeschaltete Mitglieder alle Fotos; ohne Anmeldung nur das Foto einer veröffentlichten Nachricht
--               mit Haken „Auch auf der Homepage zeigen“ (das holt die stündliche Kopie der Homepage einmal ab)
--   hochladen, ersetzen, löschen: Amtsträger (ist_vorstand()), dieselben, die Nachrichten schreiben dürfen

alter table public.news add column if not exists foto text
  check (foto is null or foto ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.jpg$');

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('news-fotos', 'news-fotos', false, 512000, array['image/jpeg'])
on conflict (id) do nothing;

-- Sagt nur, ob ein Dateiname zu einer für die Homepage freigegebenen Nachricht gehört (für die Regel unten)
create function public.news_foto_oeffentlich(datei text) returns boolean
language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.news n where n.foto = datei and n.homepage and n.geplant is null); $$;
revoke all on function public.news_foto_oeffentlich(text) from public;
grant execute on function public.news_foto_oeffentlich(text) to anon, authenticated;

create policy "news-fotos: mitglieder lesen" on storage.objects for select to authenticated
  using (bucket_id = 'news-fotos' and (select public.ist_mitglied()));
create policy "news-fotos: homepage liest freigegebene" on storage.objects for select to anon
  using (bucket_id = 'news-fotos' and public.news_foto_oeffentlich(name));
create policy "news-fotos: vorstand lädt hoch" on storage.objects for insert to authenticated
  with check (bucket_id = 'news-fotos' and (select public.ist_vorstand()));
create policy "news-fotos: vorstand ersetzt" on storage.objects for update to authenticated
  using (bucket_id = 'news-fotos' and (select public.ist_vorstand())) with check (bucket_id = 'news-fotos' and (select public.ist_vorstand()));
create policy "news-fotos: vorstand löscht" on storage.objects for delete to authenticated
  using (bucket_id = 'news-fotos' and (select public.ist_vorstand()));

-- Die Homepage bekommt den Dateinamen mit (einzige Änderung: Feld „foto“)
create or replace function public.homepage_daten()
returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'stand', to_char(now() at time zone 'Europe/Berlin', 'YYYY-MM-DD"T"HH24:MI'),
    'news', coalesce((
      select jsonb_agg(jsonb_build_object('id', n.id, 'datum', to_char(n.created_at at time zone 'Europe/Berlin', 'YYYY-MM-DD'),
               'titel', n.titel, 'text', n.text, 'foto', n.foto) order by n.created_at desc)
      from (select id, created_at, titel, text, foto from public.news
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

-- RÜCKNAHME:
-- die fünf Regeln „news-fotos: …“ an storage.objects löschen, den Speicher news-fotos im Dashboard leeren und löschen,
-- drop function public.news_foto_oeffentlich(text); alter table public.news drop column foto;
-- homepage_daten() aus 20270101_zz_homepage.sql wieder anlegen.
