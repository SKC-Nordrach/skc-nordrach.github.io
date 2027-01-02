-- Speisekarte des Kegelstüble auch als PDF (02.01.2027)
--
-- Neben bis zu vier Fotos kann eine PDF-Datei als Speisekarte eingetragen werden (kegelstueble.karte_pdf).
-- Der Speicher „kegelstueble“ nimmt dafür zusätzlich PDF an, Dateien bis 2 MB (bisher nur JPEG bis 500 KB).
-- Rechte bleiben gleich: hochladen Pächter und Amtsträger, ohne Anmeldung lesbar nur die eingetragene Datei.

alter table public.kegelstueble add column karte_pdf text
  check (karte_pdf is null or karte_pdf ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.pdf$');
grant update (karte_pdf) on public.kegelstueble to authenticated;

update storage.buckets set file_size_limit = 2097152, allowed_mime_types = array['image/jpeg', 'application/pdf'] where id = 'kegelstueble';

create or replace function public.kegelstueble_datei_oeffentlich(datei text) returns boolean
language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.kegelstueble k where datei = any(k.karte) or datei = any(k.fotos) or datei = k.karte_pdf); $$;

-- homepage_daten(): nur das Feld „karte_pdf“ im Block „kegelstueble“ kommt dazu
create or replace function public.homepage_daten()
returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'stand', to_char(now() at time zone 'Europe/Berlin', 'YYYY-MM-DD"T"HH24:MI'),
    'kegelstueble', (select jsonb_build_object('zeiten', k.zeiten, 'zusatz', k.zeiten_zusatz, 'hinweis', k.hinweis,
               'telefon', k.telefon, 'bahn', k.text_bahn, 'essen', k.text_essen, 'karte', to_jsonb(k.karte), 'fotos', to_jsonb(k.fotos), 'karte_pdf', k.karte_pdf)
      from public.kegelstueble k where k.id = 1),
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
-- kegelstueble_datei_oeffentlich(text) und homepage_daten() aus 20270102_kegelstueble.sql wieder anlegen;
-- update storage.buckets set file_size_limit = 512000, allowed_mime_types = array['image/jpeg'] where id = 'kegelstueble';
-- alter table public.kegelstueble drop column karte_pdf;
