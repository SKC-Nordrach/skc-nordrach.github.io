-- Kegelstüble auf der Homepage, Pflege in der App (02.01.2027)
--
-- 1. Neues Recht „Pächter“ (profiles.paechter). Ein Pächter-Konto ist NICHT freigegeben: Es sieht keine Mitglieder,
--    keine Kasse, keine Aufstellungen, nichts vom Verein (alle Regeln dort hängen an ist_mitglied()).
--    Es darf nur die eine Zeile der Tabelle „kegelstueble“ lesen und ändern und Dateien im Speicher „kegelstueble“ verwalten.
--    Vergeben und entziehen dürfen das Recht nur Admin und 1./2. Vorstand (wie Ämter).
-- 2. Tabelle „kegelstueble“ (genau eine Zeile): Öffnungszeiten, Hinweis, Telefon, zwei Texte, Speisekarte, Fotos.
-- 3. Speicher „kegelstueble“ (nicht öffentlich, nur JPEG bis 500 KB; die App verkleinert vor dem Hochladen).
--    Ohne Anmeldung ist nur lesbar, was in der Zeile als Speisekarte oder Foto eingetragen ist (holt die Kopie der Homepage).
-- 4. homepage_daten() liefert zusätzlich den Block „kegelstueble“.

alter table public.profiles add column if not exists paechter boolean not null default false;
comment on column public.profiles.paechter is 'true: darf die Angaben des Kegelstüble für die Homepage pflegen (kein Mitgliedsrecht)';

create function public.ist_paechter() returns boolean
language sql stable security definer set search_path = ''
as $$ select coalesce((select paechter from public.profiles where id = (select auth.uid())), false); $$;
revoke all on function public.ist_paechter() from public;
grant execute on function public.ist_paechter() to authenticated;

-- Schutz der Profile: unverändert bis auf die zwei Zeilen mit „paechter“
create or replace function public.profil_schutz() returns trigger
language plpgsql security definer set search_path to 'public'
as $function$
begin
  if pg_trigger_depth() > 1 then return new; end if;
  -- Nur die Push-Funktion (ohne angemeldete Person) setzt, wann die Registrierung gemeldet wurde
  if auth.uid() is not null then
    new.freigabe_gemeldet := old.freigabe_gemeldet; new.created_at := old.created_at;
  end if;
  if new.uebernahme_von is not null and new.uebernahme_von is distinct from old.uebernahme_von then
    new.uebernahme_von := old.uebernahme_von;
  end if;
  if not public.ist_vorstand() then
    new.rolle := old.rolle; new.freigegeben := old.freigegeben; new.mannschaft := old.mannschaft;
    new.eintritt := old.eintritt; new.training_fest := old.training_fest;
    new.amt := old.amt; new.admin := old.admin; new.uebernahme_von := old.uebernahme_von;
    new.paechter := old.paechter;
    if old.freigegeben then
      new.vorname := old.vorname; new.nachname := old.nachname;
    end if;
  elsif not public.darf_aemter() then
    new.amt := old.amt; new.admin := old.admin;
    new.paechter := old.paechter;
    if new.rolle = 'vorstand' or old.rolle = 'vorstand' then new.rolle := old.rolle; end if;
    if new.freigegeben is distinct from old.freigegeben and (old.admin or old.amt is not null or old.rolle = 'vorstand') then
      raise exception 'Amtsträger und Admin dürfen nur der Admin oder der 1./2. Vorstand sperren oder freigeben.';
    end if;
  end if;
  if old.admin and not public.ist_admin()
     and (new.freigegeben is distinct from old.freigegeben or new.admin is distinct from old.admin) then
    raise exception 'Den Admin darf nur ein Admin sperren oder den Admin-Haken entfernen.';
  end if;
  return new;
end $function$;

create table public.kegelstueble (
  id smallint primary key default 1 check (id = 1),
  -- sieben Einträge, Montag zuerst: null = Ruhetag, sonst {"von":"17:30","bis":"23:00"}
  zeiten jsonb not null check (jsonb_typeof(zeiten) = 'array' and jsonb_array_length(zeiten) = 7 and length(zeiten::text) <= 600),
  zeiten_zusatz text not null default '' check (length(zeiten_zusatz) <= 200),
  hinweis text not null default '' check (length(hinweis) <= 400),
  telefon text not null default '' check (telefon ~ '^[0-9 +/()-]{0,30}$'),
  text_bahn text not null default '' check (length(text_bahn) <= 800),
  text_essen text not null default '' check (length(text_essen) <= 800),
  karte text[] not null default '{}' check (cardinality(karte) <= 4
    and array_to_string(karte, ',') ~ '^([0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.jpg(,|$))*$'),
  fotos text[] not null default '{}' check (cardinality(fotos) <= 6
    and array_to_string(fotos, ',') ~ '^([0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.jpg(,|$))*$'),
  geaendert_am timestamptz not null default now(),
  geaendert_von uuid references public.profiles(id) on delete set null
);
alter table public.kegelstueble enable row level security;
revoke all on public.kegelstueble from anon, authenticated;
grant select on public.kegelstueble to authenticated;
grant update (zeiten, zeiten_zusatz, hinweis, telefon, text_bahn, text_essen, karte, fotos) on public.kegelstueble to authenticated;
create policy "kegelstueble lesen" on public.kegelstueble for select to authenticated
  using ((select public.ist_paechter()) or (select public.ist_vorstand()));
create policy "kegelstueble ändern" on public.kegelstueble for update to authenticated
  using ((select public.ist_paechter()) or (select public.ist_vorstand()))
  with check ((select public.ist_paechter()) or (select public.ist_vorstand()));
-- Anlegen und Löschen gibt es nicht: keine Regel, kein Recht.

create function public.kegelstueble_geaendert() returns trigger
language plpgsql set search_path = ''
as $$ begin new.geaendert_am := now(); new.geaendert_von := (select auth.uid()); return new; end $$;
create trigger kegelstueble_geaendert before update on public.kegelstueble
  for each row execute function public.kegelstueble_geaendert();

-- Startwerte: Öffnungszeiten laut Instagram-Profil des Kegelstüble (02.01.2027), Telefon laut nordrach.de
insert into public.kegelstueble (id, zeiten, zeiten_zusatz, telefon, text_bahn, text_essen) values (1,
  '[null, null, {"von":"17:30","bis":"23:00"}, {"von":"17:30","bis":"23:00"}, {"von":"17:30","bis":"23:30"}, {"von":"17:30","bis":"23:30"}, null]',
  'Sonntage und Feiertage nach Absprache.', '07838 511',
  'Geburtstag, Firmenabend oder Stammtisch: Die Bahnen kannst du für deine Gruppe mieten. Kugeln sind da, saubere Sportschuhe bringst du mit. Am besten vorher anrufen.',
  'Getränke und etwas zu essen gibt es direkt an der Bahn.');

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('kegelstueble', 'kegelstueble', false, 512000, array['image/jpeg'])
on conflict (id) do nothing;

-- Sagt nur, ob ein Dateiname gerade als Speisekarte oder Foto eingetragen ist (für die Regel unten)
create function public.kegelstueble_datei_oeffentlich(datei text) returns boolean
language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.kegelstueble k where datei = any(k.karte) or datei = any(k.fotos)); $$;
revoke all on function public.kegelstueble_datei_oeffentlich(text) from public;
grant execute on function public.kegelstueble_datei_oeffentlich(text) to anon, authenticated;

create policy "kegelstueble: pflege liest" on storage.objects for select to authenticated
  using (bucket_id = 'kegelstueble' and ((select public.ist_paechter()) or (select public.ist_vorstand())));
create policy "kegelstueble: homepage liest eingetragene" on storage.objects for select to anon
  using (bucket_id = 'kegelstueble' and public.kegelstueble_datei_oeffentlich(name));
create policy "kegelstueble: pflege lädt hoch" on storage.objects for insert to authenticated
  with check (bucket_id = 'kegelstueble' and ((select public.ist_paechter()) or (select public.ist_vorstand())));
create policy "kegelstueble: pflege löscht" on storage.objects for delete to authenticated
  using (bucket_id = 'kegelstueble' and ((select public.ist_paechter()) or (select public.ist_vorstand())));

-- Die Homepage bekommt den Block „kegelstueble“ dazu (sonst unverändert)
create or replace function public.homepage_daten()
returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'stand', to_char(now() at time zone 'Europe/Berlin', 'YYYY-MM-DD"T"HH24:MI'),
    'kegelstueble', (select jsonb_build_object('zeiten', k.zeiten, 'zusatz', k.zeiten_zusatz, 'hinweis', k.hinweis,
               'telefon', k.telefon, 'bahn', k.text_bahn, 'essen', k.text_essen, 'karte', to_jsonb(k.karte), 'fotos', to_jsonb(k.fotos))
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
-- die vier Regeln „kegelstueble: …“ an storage.objects löschen, den Speicher kegelstueble im Dashboard leeren und löschen;
-- drop function public.kegelstueble_datei_oeffentlich(text); drop table public.kegelstueble; drop function public.kegelstueble_geaendert();
-- profil_schutz() aus 20261225_profile_absichern.sql bzw. dem Stand davor wieder anlegen (ohne die zwei Zeilen „paechter“);
-- drop function public.ist_paechter(); alter table public.profiles drop column paechter;
-- homepage_daten() aus 20270101_zzzzz_news_foto.sql wieder anlegen.
