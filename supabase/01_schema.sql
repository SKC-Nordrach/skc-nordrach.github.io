-- SKC Nordrach App: Datenbank
-- Im Supabase-Dashboard unter "SQL Editor" komplett einfügen und "Run" drücken.

-- ========== Mitglieder ==========
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  vorname text not null default '',
  nachname text not null default '',
  mannschaft smallint check (mannschaft in (1,2,3)),          -- Stammmannschaft für die Schnittliste (M.)
  rolle text not null default 'spieler' check (rolle in ('spieler','passiv','vorstand')),
  freigegeben boolean not null default false,
  created_at timestamptz not null default now()
);

-- Neues Konto -> Profil anlegen. Das allererste Konto wird automatisch Vorstand.
create function public.neues_profil() returns trigger
language plpgsql security definer set search_path = public as $$
declare erster boolean;
begin
  select not exists(select 1 from public.profiles) into erster;
  insert into public.profiles(id, vorname, nachname, rolle, freigegeben)
  values (new.id,
          coalesce(new.raw_user_meta_data->>'vorname',''),
          coalesce(new.raw_user_meta_data->>'nachname',''),
          case when erster then 'vorstand' else 'spieler' end,
          erster);
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.neues_profil();

create function public.ist_mitglied() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select freigegeben from public.profiles where id = auth.uid()), false) $$;

create function public.ist_vorstand() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select freigegeben and rolle = 'vorstand' from public.profiles where id = auth.uid()), false) $$;

-- Spieler dürfen nur ihren Namen ändern, nicht Rolle/Freigabe/Mannschaft
create function public.profil_schutz() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not public.ist_vorstand() then
    new.rolle := old.rolle; new.freigegeben := old.freigegeben; new.mannschaft := old.mannschaft;
    new.eintritt := old.eintritt; new.training_fest := old.training_fest;
  end if;
  return new;
end $$;
create trigger profil_schutz before update on public.profiles
  for each row execute function public.profil_schutz();

-- ========== Training dienstags ==========
-- Umfrage-Dienstag: der Dienstag nach dem letzten Sonntag 12:00 Uhr (deutsche Zeit)
create function public.aktueller_trainingstag() returns date
language sql stable as $$
  with n as (select (now() at time zone 'Europe/Berlin') as t)
  select (case when extract(isodow from t) = 7 and t::time >= time '12:00'
               then t::date
               else date_trunc('week', t)::date - 1 end) + 2
  from n $$;

create table public.training (
  id bigint generated always as identity primary key,
  datum date not null default public.aktueller_trainingstag(),
  uhrzeit smallint not null check (uhrzeit in (17,18,19,20)),
  profile_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (datum, uhrzeit, profile_id)
);

create function public.training_max4() returns trigger
language plpgsql as $$
begin
  perform pg_advisory_xact_lock(hashtext('training'||new.datum||new.uhrzeit));
  if (select count(*) from public.training where datum = new.datum and uhrzeit = new.uhrzeit) >= 4 then
    raise exception 'Um % Uhr sind schon 4 Spieler eingetragen.', new.uhrzeit;
  end if;
  return new;
end $$;
create trigger training_max4 before insert on public.training
  for each row execute function public.training_max4();

-- ========== Spielorte, Spielplan, Aufstellung ==========
create table public.spielorte (
  id bigint generated always as identity primary key,
  name text not null unique,
  adresse text not null default '',
  km_einfach numeric(6,1) not null default 0,
  minuten_einfach integer not null default 0,
  heim boolean not null default false,
  telefon text not null default ''
);

create table public.spiele (
  id bigint generated always as identity primary key,
  spieltag smallint not null,
  anpfiff timestamptz,
  mannschaft smallint not null check (mannschaft in (1,2,3)),
  heim boolean not null,
  gegner text not null,
  spielort_id bigint references public.spielorte(id),
  hinweis text not null default ''
);

create table public.aufstellung (
  spiel_id bigint not null references public.spiele(id) on delete cascade,
  position smallint not null check (position between 1 and 7),   -- 7 = Ersatz
  profile_id uuid not null references public.profiles(id) on delete cascade,
  faehrt boolean not null default false,                          -- Fahrer bekommt Fahrgeld
  primary key (spiel_id, position),
  unique (spiel_id, profile_id)
);

-- ========== Spielberichte und Ergebnisse ==========
create table public.spielberichte (
  id bigint generated always as identity primary key,
  ks_spiel_id text not null unique,                 -- Spiel-ID von kegel-sport.info
  datum date not null,
  spieltag smallint not null,
  liga text not null default '',
  mannschaft smallint check (mannschaft in (1,2,3)),
  heim boolean not null,
  gegner text not null default '',
  hochgeladen_von uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.ergebnisse (
  id bigint generated always as identity primary key,
  bericht_id bigint not null references public.spielberichte(id) on delete cascade,
  name text not null,                               -- "Nachname Vorname" wie im Spielbericht
  gewertet boolean not null default true,           -- false = Auswechslung, zählt nur für Fehlwürfe
  volle integer not null default 0,
  abr integer not null default 0,
  fw integer not null default 0,
  ges integer not null default 0,
  bahnen smallint not null default 4
);

-- ========== News und Arbeitseinsatz ==========
create table public.news (
  id bigint generated always as identity primary key,
  titel text not null,
  text text not null default '',
  erstellt_von uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.einsaetze (
  id bigint generated always as identity primary key,
  titel text not null,
  datum date not null,
  von time, bis time,
  ort text not null default '',
  beschreibung text not null default ''
);

create table public.einsatz_personen (
  id bigint generated always as identity primary key,
  einsatz_id bigint not null references public.einsaetze(id) on delete cascade,
  profile_id uuid references public.profiles(id) on delete cascade,   -- leer = Helfer von außerhalb
  name_frei text not null default '',                                 -- Name des Helfers ohne Profil
  aufgabe text not null default '',
  constraint einsatz_person_oder_name check (profile_id is not null or name_frei <> '')
);
create unique index einsatz_personen_einmal on public.einsatz_personen (einsatz_id, profile_id) where profile_id is not null;

-- ========== Push ==========
create table public.push_abos (
  endpoint text primary key,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);

-- ========== Rechte (Row Level Security) ==========
alter table public.profiles enable row level security;
alter table public.training enable row level security;
alter table public.spielorte enable row level security;
alter table public.spiele enable row level security;
alter table public.aufstellung enable row level security;
alter table public.spielberichte enable row level security;
alter table public.ergebnisse enable row level security;
alter table public.news enable row level security;
alter table public.einsaetze enable row level security;
alter table public.einsatz_personen enable row level security;
alter table public.push_abos enable row level security;

-- Profile: eigenes immer sichtbar (für "wartet auf Freigabe"), alle für Mitglieder
create policy "profil lesen" on public.profiles for select using (id = auth.uid() or public.ist_mitglied());
create policy "profil ändern" on public.profiles for update using (id = auth.uid() or public.ist_vorstand());
create policy "profil löschen" on public.profiles for delete using (public.ist_vorstand());

-- Lesen für alle freigegebenen Mitglieder, Schreiben nur Vorstand
do $$
declare t text;
begin
  foreach t in array array['spielorte','spiele','aufstellung','spielberichte','ergebnisse','news','einsaetze','einsatz_personen'] loop
    execute format('create policy "mitglieder lesen" on public.%I for select using (public.ist_mitglied())', t);
    execute format('create policy "vorstand schreibt" on public.%I for all using (public.ist_vorstand()) with check (public.ist_vorstand())', t);
  end loop;
end $$;

-- Training: alle lesen, jeder trägt nur sich selbst ein und nur für den aktuellen Dienstag
create policy "training lesen" on public.training for select using (public.ist_mitglied());
create policy "training eintragen" on public.training for insert
  with check (public.ist_mitglied() and profile_id = auth.uid() and datum = public.aktueller_trainingstag());
create policy "training austragen" on public.training for delete
  using ((profile_id = auth.uid() and datum = public.aktueller_trainingstag()) or public.ist_vorstand());

-- Push-Abos: nur die eigenen
create policy "push eigene" on public.push_abos for all
  using (profile_id = auth.uid()) with check (profile_id = auth.uid() and public.ist_mitglied());

-- ========== Tabellenrechte ==========
-- Neue Supabase-Projekte vergeben diese nicht mehr automatisch. Was jemand wirklich darf, regeln die Policies oben.
grant usage on schema public to authenticated;
grant select, insert, update, delete on
  public.profiles, public.training, public.spielorte, public.spiele, public.aufstellung,
  public.spielberichte, public.ergebnisse, public.news, public.einsaetze, public.einsatz_personen, public.push_abos
to authenticated;
grant usage, select on all sequences in schema public to authenticated;
grant execute on function public.ist_mitglied(), public.ist_vorstand(), public.aktueller_trainingstag() to authenticated;

-- Die Push-Funktion arbeitet mit der service_role und braucht ebenfalls Rechte.
grant usage on schema public to service_role;
grant select, insert, update, delete on
  public.profiles, public.training, public.spielorte, public.spiele, public.aufstellung,
  public.spielberichte, public.ergebnisse, public.news, public.einsaetze, public.einsatz_personen, public.push_abos
to service_role;
grant usage, select on all sequences in schema public to service_role;

-- ========== Fahrten (Fahrgeld) ==========
-- Wer ist zu einem Auswärtsspiel gefahren? Trägt der Vorstand ein, meist nach dem Spieltag.
create table public.fahrten (
  spiel_id bigint not null references public.spiele(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  primary key (spiel_id, profile_id)
);
alter table public.fahrten enable row level security;
create policy "mitglieder lesen" on public.fahrten for select using (public.ist_mitglied());
create policy "vorstand schreibt" on public.fahrten for all using (public.ist_vorstand()) with check (public.ist_vorstand());
grant select, insert, update, delete on public.fahrten to authenticated, service_role;

-- ========== Spieler ohne App-Konto ==========
-- Spieler können vom Vorstand ohne Konto angelegt werden (Aufstellung, Fahrgeld).
-- Registriert sich später jemand mit genau diesem Vor- und Nachnamen, wird er verknüpft.
alter table public.profiles add column if not exists konto boolean not null default true;
alter table public.profiles drop constraint if exists profiles_id_fkey;
alter table public.profiles alter column id set default gen_random_uuid();
do $$
declare r record;
begin
  for r in select c.conname, c.conrelid::regclass as tab, a.attname as col, c.confdeltype
           from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
           where c.contype = 'f' and c.confrelid = 'public.profiles'::regclass loop
    execute format('alter table %s drop constraint %I', r.tab, r.conname);
    execute format('alter table %s add constraint %I foreign key (%I) references public.profiles(id) on update cascade on delete %s',
      r.tab, r.conname, r.col, case r.confdeltype when 'n' then 'set null' else 'cascade' end);
  end loop;
end $$;
create or replace function public.name_norm(t text) returns text
language sql immutable set search_path = public as $$
  select replace(replace(replace(replace(lower(trim(coalesce(t,''))), 'ü','ue'), 'ö','oe'), 'ä','ae'), 'ß','ss') $$;
create or replace function public.neues_profil() returns trigger
language plpgsql security definer set search_path = public as $$
declare erster boolean; v text; n text; platzhalter uuid;
begin
  v := trim(coalesce(new.raw_user_meta_data->>'vorname',''));
  n := trim(coalesce(new.raw_user_meta_data->>'nachname',''));
  select not exists(select 1 from public.profiles where konto) into erster;
  -- Umlaute egal: "Spitzmueller" findet "Spitzmüller"; der Name aus dem Spielbericht bleibt erhalten
  select id into platzhalter from public.profiles
    where not konto and name_norm(vorname) = name_norm(v) and name_norm(nachname) = name_norm(n);
  if platzhalter is not null and (select count(*) from public.profiles where not konto and name_norm(vorname) = name_norm(v) and name_norm(nachname) = name_norm(n)) = 1 then
    update public.profiles set id = new.id, konto = true, freigegeben = erster,
      rolle = case when erster then 'vorstand' else rolle end
    where id = platzhalter;
  else
    insert into public.profiles(id, vorname, nachname, rolle, freigegeben, konto)
    values (new.id, v, n, case when erster then 'vorstand' else 'spieler' end, erster, true);
  end if;
  return new;
end $$;
create or replace function public.konto_geloescht() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  delete from public.push_abos where profile_id = old.id;
  update public.profiles set konto = false, freigegeben = false, rolle = 'spieler' where id = old.id;
  return old;
end $$;
drop trigger if exists on_auth_user_deleted on auth.users;
create trigger on_auth_user_deleted after delete on auth.users
  for each row execute function public.konto_geloescht();
drop policy if exists "vorstand legt spieler an" on public.profiles;
create policy "vorstand legt spieler an" on public.profiles for insert with check (public.ist_vorstand() and not konto);

-- ========== Zu- und Absagen pro Spieltag ==========
create table public.verfuegbarkeit (
  saison text not null,
  spieltag smallint not null,
  profile_id uuid not null references public.profiles(id) on update cascade on delete cascade,
  status text not null check (status in ('ja','nein')),
  notiz text not null default '',
  geaendert timestamptz not null default now(),
  primary key (saison, spieltag, profile_id)
);
alter table public.verfuegbarkeit enable row level security;
create policy "mitglieder lesen" on public.verfuegbarkeit for select using (public.ist_mitglied());
create policy "selbst oder vorstand" on public.verfuegbarkeit for all
  using ((public.ist_mitglied() and profile_id = auth.uid()) or public.ist_vorstand())
  with check ((public.ist_mitglied() and profile_id = auth.uid()) or public.ist_vorstand());
grant select, insert, update, delete on public.verfuegbarkeit to authenticated, service_role;

-- ========== Bezahlt-Haken (Fehlwurf-Geld, Fahrgeld) ==========
create table public.kasse_status (
  saison text not null,
  art text not null check (art in ('fehlwurf','fahrgeld')),
  name text not null,
  erledigt_am timestamptz not null default now(),
  primary key (saison, art, name)
);
alter table public.kasse_status enable row level security;
create policy "mitglieder lesen" on public.kasse_status for select using (public.ist_mitglied());
create policy "vorstand schreibt" on public.kasse_status for all using (public.ist_vorstand()) with check (public.ist_vorstand());
grant select, insert, update, delete on public.kasse_status to authenticated, service_role;

-- ========== Mannschaftsergebnis je Spielbericht ==========
alter table public.spielberichte
  add column if not exists holz_wir integer, add column if not exists holz_gegner integer,
  add column if not exists sp_wir numeric(4,1), add column if not exists sp_gegner numeric(4,1),
  add column if not exists mp_wir numeric(4,1), add column if not exists mp_gegner numeric(4,1),
  add column if not exists tp_wir smallint, add column if not exists tp_gegner smallint;

-- ========== Abstimmungen ==========
create table public.umfragen (
  id bigint generated always as identity primary key,
  frage text not null,
  optionen text[] not null,
  mehrfach boolean not null default false,
  ende timestamptz,
  erstellt_von uuid references public.profiles(id) on update cascade on delete set null,
  created_at timestamptz not null default now()
);
create table public.umfrage_stimmen (
  umfrage_id bigint not null references public.umfragen(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on update cascade on delete cascade,
  option smallint not null,
  primary key (umfrage_id, profile_id, option)
);
alter table public.umfragen enable row level security;
alter table public.umfrage_stimmen enable row level security;
create policy "mitglieder lesen" on public.umfragen for select using (public.ist_mitglied());
create policy "vorstand schreibt" on public.umfragen for all using (public.ist_vorstand()) with check (public.ist_vorstand());
create policy "mitglieder lesen" on public.umfrage_stimmen for select using (public.ist_mitglied());
create policy "selbst abstimmen" on public.umfrage_stimmen for insert with check (
  public.ist_mitglied() and profile_id = auth.uid()
  and exists (select 1 from public.umfragen u where u.id = umfrage_id and (u.ende is null or u.ende > now())));
create policy "selbst zurücknehmen" on public.umfrage_stimmen for delete using (
  (profile_id = auth.uid() and exists (select 1 from public.umfragen u where u.id = umfrage_id and (u.ende is null or u.ende > now())))
  or public.ist_vorstand());
grant select, insert, update, delete on public.umfragen, public.umfrage_stimmen to authenticated, service_role;
grant usage, select on all sequences in schema public to authenticated, service_role;

-- ========== Mitfahrbörse ==========
create table public.mitfahrt_angebote (
  spiel_id bigint not null references public.spiele(id) on delete cascade,
  fahrer_id uuid not null references public.profiles(id) on update cascade on delete cascade,
  plaetze smallint not null check (plaetze between 1 and 8),
  hinweis text not null default '',
  primary key (spiel_id, fahrer_id)
);
create table public.mitfahrer (
  spiel_id bigint not null,
  fahrer_id uuid not null,
  profile_id uuid not null references public.profiles(id) on update cascade on delete cascade,
  primary key (spiel_id, profile_id),
  foreign key (spiel_id, fahrer_id) references public.mitfahrt_angebote(spiel_id, fahrer_id) on update cascade on delete cascade
);
alter table public.mitfahrt_angebote enable row level security;
alter table public.mitfahrer enable row level security;
create policy "mitglieder lesen" on public.mitfahrt_angebote for select using (public.ist_mitglied());
create policy "selbst oder vorstand" on public.mitfahrt_angebote for all
  using ((public.ist_mitglied() and fahrer_id = auth.uid()) or public.ist_vorstand())
  with check ((public.ist_mitglied() and fahrer_id = auth.uid()) or public.ist_vorstand());
create policy "mitglieder lesen" on public.mitfahrer for select using (public.ist_mitglied());
create policy "selbst oder vorstand" on public.mitfahrer for all
  using ((public.ist_mitglied() and profile_id = auth.uid()) or public.ist_vorstand())
  with check ((public.ist_mitglied() and profile_id = auth.uid()) or public.ist_vorstand());
grant select, insert, update, delete on public.mitfahrt_angebote, public.mitfahrer to authenticated, service_role;
create function public.mitfahrt_platz() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform pg_advisory_xact_lock(hashtext('mitfahrt' || new.spiel_id || new.fahrer_id));
  if (select count(*) from public.mitfahrer where spiel_id = new.spiel_id and fahrer_id = new.fahrer_id)
     >= (select plaetze from public.mitfahrt_angebote where spiel_id = new.spiel_id and fahrer_id = new.fahrer_id) then
    raise exception 'Das Auto ist schon voll.';
  end if;
  return new;
end $$;
create trigger mitfahrt_platz before insert on public.mitfahrer for each row execute function public.mitfahrt_platz();

-- ========== Trainingsergebnisse (eigene Schnittliste) ==========
create table public.training_ergebnisse (
  id bigint generated always as identity primary key,
  datum date not null,
  profile_id uuid not null references public.profiles(id) on update cascade on delete cascade,
  wurf smallint not null default 120 check (wurf between 10 and 400),
  ges integer not null check (ges >= 0),          -- Gesamt wird eingetragen
  volle integer check (volle >= 0),                -- optional
  abr integer check (abr >= 0),                    -- optional
  fw integer check (fw >= 0),                      -- optional
  created_at timestamptz not null default now()
);
alter table public.training_ergebnisse enable row level security;
create policy "mitglieder lesen" on public.training_ergebnisse for select using (public.ist_mitglied());
create policy "selbst oder vorstand" on public.training_ergebnisse for all
  using ((public.ist_mitglied() and profile_id = auth.uid()) or public.ist_vorstand())
  with check ((public.ist_mitglied() and profile_id = auth.uid() and datum <= (now() at time zone 'Europe/Berlin')::date) or public.ist_vorstand());
grant select, insert, update, delete on public.training_ergebnisse to authenticated, service_role;
grant usage, select on all sequences in schema public to authenticated, service_role;

-- ========== Liga-Schnittlisten für den Taktik-Rechner ==========
create table if not exists public.liga_spieler (
  saison text not null, liga text not null, name text not null, club text not null,
  sp integer, schnitt numeric(6,2), min integer, max integer, l3 numeric(6,2),
  h_sp integer, h_schnitt numeric(6,2), h_min integer, h_max integer, h_l3 numeric(6,2),
  a_sp integer, a_schnitt numeric(6,2), a_min integer, a_max integer, a_l3 numeric(6,2),
  stand timestamptz not null default now(),
  primary key (saison, liga, name, club)
);
alter table public.liga_spieler enable row level security;
create policy liga_lesen on public.liga_spieler for select using (public.ist_mitglied());
create policy liga_schreiben on public.liga_spieler for all using (public.ist_vorstand()) with check (public.ist_vorstand());
grant select, insert, update, delete on public.liga_spieler to authenticated, service_role;

-- ========== Vorlagen für Arbeitseinsätze ==========
create table if not exists public.einsatz_vorlagen (
  id bigint generated always as identity primary key,
  name text not null unique,
  titel text not null default '',
  von time, bis time,
  ort text not null default '',
  beschreibung text not null default '',
  personen jsonb not null default '[]',   -- [{profile_id, name_frei, aufgabe}]
  created_at timestamptz not null default now()
);
alter table public.einsatz_vorlagen enable row level security;
create policy "mitglieder lesen" on public.einsatz_vorlagen for select using (public.ist_mitglied());
create policy "vorstand schreibt" on public.einsatz_vorlagen for all using (public.ist_vorstand()) with check (public.ist_vorstand());
grant select, insert, update, delete on public.einsatz_vorlagen to authenticated, service_role;

-- ========== Kalender-Abo: persönlicher Link je Mitglied ==========
create table if not exists public.kalender_token (
  profile_id uuid primary key references public.profiles(id) on delete cascade on update cascade,
  token uuid not null unique default gen_random_uuid(),
  created_at timestamptz not null default now()
);
alter table public.kalender_token enable row level security;
create policy "eigenes token" on public.kalender_token for all
  using (profile_id = auth.uid()) with check (profile_id = auth.uid() and public.ist_mitglied());
grant select, insert, update, delete on public.kalender_token to authenticated, service_role;

-- Zeitpunkt, zu dem der Vorstand über eine neue Registrierung benachrichtigt wurde (gegen Mehrfach-Push)
alter table public.profiles add column if not exists freigabe_gemeldet timestamptz;

-- Hinweis zu einem Spiel ohne Spielbericht, z. B. "Nordrach nicht angetreten"
alter table public.spielberichte add column if not exists hinweis text not null default '';

-- ========== Liga-Tabellen (PDF vom Verband, je Liga und Spieltag) ==========
create table if not exists public.liga_tabellen (
  saison text not null,
  liga text not null,
  spieltag smallint not null,
  mannschaft smallint check (mannschaft in (1,2,3)),
  stand text not null default '',
  daten jsonb not null,               -- {begegnungen, tabelle, naechster}
  hochgeladen_von uuid references public.profiles(id) on delete set null,
  hochgeladen_am timestamptz not null default now(),
  primary key (saison, liga, spieltag)
);
alter table public.liga_tabellen enable row level security;
create policy "mitglieder lesen" on public.liga_tabellen for select using (public.ist_mitglied());
create policy "vorstand schreibt" on public.liga_tabellen for all using (public.ist_vorstand()) with check (public.ist_vorstand());
grant select, insert, update, delete on public.liga_tabellen to authenticated, service_role;

-- ========== Vereins-Historie (Einzelschnittlisten früherer Saisons) ==========
create table if not exists public.vereins_historie (
  saison text not null, name text not null, platz integer,
  sp integer not null default 0, schnitt numeric(6,2), min integer, max integer,
  h_sp integer not null default 0, h_schnitt numeric(6,2), h_min integer, h_max integer,
  a_sp integer not null default 0, a_schnitt numeric(6,2), a_min integer, a_max integer,
  primary key (saison, name)
);
alter table public.vereins_historie enable row level security;
create policy historie_lesen on public.vereins_historie for select using (public.ist_mitglied());
create policy historie_schreiben on public.vereins_historie for all using (public.ist_vorstand()) with check (public.ist_vorstand());
grant select, insert, update, delete on public.vereins_historie to authenticated, service_role;

-- Mitfahrbörse: Kommentar der Mitfahrer (z. B. „warte am Sonnenparkplatz“)
alter table public.mitfahrer add column if not exists kommentar text not null default '' check (length(kommentar) <= 120);

-- ========== Fester Trainingsplatz ==========
-- Der Vorstand legt pro Mitglied eine feste Uhrzeit fest; jeden Sonntag ab 12 Uhr wird es einmal automatisch eingetragen.
alter table public.profiles add column if not exists training_fest smallint check (training_fest in (17,18,19,20));
create table if not exists public.training_fest_lauf (datum date primary key, am timestamptz not null default now());
alter table public.training_fest_lauf enable row level security;
grant select on public.training_fest_lauf to authenticated;
create policy "mitglieder lesen" on public.training_fest_lauf for select using (public.ist_mitglied());
create or replace function public.training_feste_eintragen(erzwingen boolean default false) returns integer
language plpgsql security definer set search_path = public as $$
declare t timestamp := now() at time zone 'Europe/Berlin'; tag date := public.aktueller_trainingstag(); p record; n integer := 0;
begin
  if not erzwingen and not (extract(isodow from t) = 7 and extract(hour from t) >= 12) then return 0; end if;
  if exists (select 1 from public.training_fest_lauf where datum = tag) then return 0; end if;
  insert into public.training_fest_lauf(datum) values (tag);
  for p in select pr.id, pr.training_fest from public.profiles pr
           where pr.training_fest is not null and pr.rolle <> 'passiv' and (pr.freigegeben or not pr.konto)
             and not exists (select 1 from public.training tr where tr.datum = tag and tr.profile_id = pr.id) loop
    begin
      insert into public.training(datum, uhrzeit, profile_id) values (tag, p.training_fest, p.id) on conflict do nothing;
      if found then n := n + 1; end if;
    exception when others then null;  -- Uhrzeit schon voll: überspringen
    end;
  end loop;
  return n;
end $$;
revoke all on function public.training_feste_eintragen(boolean) from public, anon, authenticated;

-- Fahrgeld wird nach Hin- und Rückrunde getrennt ausgezahlt
alter table public.kasse_status drop constraint if exists kasse_status_art_check;
alter table public.kasse_status add constraint kasse_status_art_check check (art in ('fehlwurf','fahrgeld','fahrgeld_hin','fahrgeld_rueck'));

-- ========== Geburtstag (pflegt jeder selbst) und Eintrittsdatum (nur Vorstand, siehe profil_schutz) ==========
alter table public.profiles add column if not exists geburtstag date;
alter table public.profiles add column if not exists eintritt date;

-- ========== Vereinstermine mit Zusage ==========
create table if not exists public.termine (
  id bigint generated always as identity primary key,
  titel text not null check (length(titel) between 1 and 120),
  beginn timestamptz not null,
  ort text not null default '',
  beschreibung text not null default '',
  zusage_bis date,
  erstellt_von uuid references public.profiles(id) on delete set null,
  erstellt_am timestamptz not null default now()
);
create table if not exists public.termin_antworten (
  termin_id bigint not null references public.termine(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on update cascade on delete cascade,
  status text not null check (status in ('ja','nein','vielleicht')),
  personen smallint not null default 1 check (personen between 1 and 10),
  kommentar text not null default '' check (length(kommentar) <= 120),
  geaendert timestamptz not null default now(),
  primary key (termin_id, profile_id)
);
alter table public.termine enable row level security;
alter table public.termin_antworten enable row level security;
create policy "mitglieder lesen" on public.termine for select using (public.ist_mitglied());
create policy "vorstand schreibt" on public.termine for all using (public.ist_vorstand()) with check (public.ist_vorstand());
create policy "mitglieder lesen" on public.termin_antworten for select using (public.ist_mitglied());
create policy "selbst oder vorstand" on public.termin_antworten for all
  using (public.ist_mitglied() and (profile_id = auth.uid() or public.ist_vorstand()))
  with check (public.ist_mitglied() and (profile_id = auth.uid() or public.ist_vorstand()));
grant select, insert, update, delete on public.termine, public.termin_antworten to authenticated, service_role;

-- ========== Automatische Datensicherung ==========
-- Jeden Sonntag eine Kopie aller Tabellen als JSON (siehe 03_cron.sql), die letzten 12 bleiben erhalten.
create table if not exists public.sicherungen (
  id bigint generated always as identity primary key,
  am timestamptz not null default now(),
  daten jsonb not null,
  groesse integer not null
);
alter table public.sicherungen enable row level security;
create policy "vorstand liest" on public.sicherungen for select using (public.ist_vorstand());
grant select on public.sicherungen to authenticated;
grant all on public.sicherungen to service_role;
create or replace function public.sicherung_anlegen() returns bigint
language plpgsql security definer set search_path = public as $$
declare t text; d jsonb := '{}'::jsonb; teil jsonb; neu bigint;
begin
  for t in select table_name from information_schema.tables
           where table_schema = 'public' and table_type = 'BASE TABLE'
             and table_name not in ('sicherungen','push_abos','kalender_token','training_fest_lauf')
           order by table_name loop
    execute format('select coalesce(jsonb_agg(to_jsonb(x)), ''[]''::jsonb) from public.%I x', t) into teil;
    d := d || jsonb_build_object(t, teil);
  end loop;
  insert into public.sicherungen(daten, groesse) values (d, length(d::text)) returning id into neu;
  delete from public.sicherungen where id not in (select id from public.sicherungen order by am desc limit 12);
  return neu;
end $$;
revoke all on function public.sicherung_anlegen() from public, anon, authenticated;
create or replace function public.sicherung_jetzt() returns bigint
language plpgsql security definer set search_path = public as $$
begin
  if not public.ist_vorstand() then raise exception 'Nur der Vorstand darf sichern'; end if;
  if exists (select 1 from public.sicherungen where am > now() - interval '5 minutes') then
    return (select max(id) from public.sicherungen);
  end if;
  return public.sicherung_anlegen();
end $$;
revoke all on function public.sicherung_jetzt() from public, anon;
grant execute on function public.sicherung_jetzt() to authenticated;

-- ---------- Tippspiel ----------
create or replace function public.saison_von(d date) returns text language sql immutable as $$
  select case when extract(month from d) >= 7 then extract(year from d)::int || '/' || (extract(year from d)::int + 1)
              else (extract(year from d)::int - 1) || '/' || extract(year from d)::int end $$;
create table if not exists public.tipps (
  spiel_id bigint not null references public.spiele(id) on delete cascade,
  profile_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  wir numeric(3,1) not null check (wir between 0 and 8),
  gegner numeric(3,1) not null check (gegner between 0 and 8),
  geaendert timestamptz not null default now(),
  primary key (spiel_id, profile_id)
);
alter table public.tipps enable row level security;
-- Eigene Tipps immer, fremde erst ab Spielbeginn sichtbar
create policy "tipps lesen" on public.tipps for select using (public.ist_mitglied() and (profile_id = auth.uid()
  or exists (select 1 from public.spiele s where s.id = spiel_id and s.anpfiff <= now())));
create policy "tipp abgeben" on public.tipps for insert with check (public.ist_mitglied() and profile_id = auth.uid()
  and exists (select 1 from public.spiele s where s.id = spiel_id and s.anpfiff > now()));
create policy "tipp aendern" on public.tipps for update using (profile_id = auth.uid()
  and exists (select 1 from public.spiele s where s.id = spiel_id and s.anpfiff > now()))
  with check (profile_id = auth.uid() and exists (select 1 from public.spiele s where s.id = spiel_id and s.anpfiff > now()));
create policy "tipp loeschen" on public.tipps for delete using (profile_id = auth.uid()
  and exists (select 1 from public.spiele s where s.id = spiel_id and s.anpfiff > now()));
grant select, insert, update, delete on public.tipps to authenticated;
grant all on public.tipps to service_role;

-- Sieger abgeschlossener Saisons (letztes Spiel mindestens 3 Tage vorbei): 3 Punkte exakt, 1 Punkt Tendenz
create or replace function public.tipp_sieger() returns table (saison text, profile_id uuid, punkte int)
language sql stable security definer set search_path = public as $$
  with erg as (
    select s.id, public.saison_von((s.anpfiff at time zone 'Europe/Berlin')::date) sa, b.mp_wir, b.mp_gegner
    from spiele s join spielberichte b on b.mannschaft = s.mannschaft and b.spieltag = s.spieltag
      and public.saison_von(b.datum) = public.saison_von((s.anpfiff at time zone 'Europe/Berlin')::date)
    where b.mp_wir is not null and b.mp_gegner is not null),
  pkt as (
    select e.sa, t.profile_id, sum(case when t.wir = e.mp_wir and t.gegner = e.mp_gegner then 3
      when sign(t.wir - t.gegner) = sign(e.mp_wir - e.mp_gegner) then 1 else 0 end)::int p
    from tipps t join erg e on e.id = t.spiel_id group by 1, 2),
  fertig as (
    select public.saison_von((anpfiff at time zone 'Europe/Berlin')::date) sa from spiele where anpfiff is not null
    group by 1 having max(anpfiff) < now() - interval '3 days')
  select p.sa, p.profile_id, p.p from pkt p join fertig f on f.sa = p.sa
  where public.ist_mitglied() and p.p > 0 and p.p = (select max(p2.p) from pkt p2 where p2.sa = p.sa)
  order by 1 $$;
revoke all on function public.tipp_sieger() from public, anon;
grant execute on function public.tipp_sieger() to authenticated;

-- ---------- Automatisch geholte Spielbericht-PDFs (Edge Function tabellen-abruf) ----------
create table if not exists public.bericht_pdfs (
  ks_spiel_id text primary key,
  mannschaft smallint,
  spieltag smallint,
  spiel text not null default '',
  dateiname text not null default '',
  pdf_base64 text not null,
  geholt_am timestamptz not null default now(),
  verworfen boolean not null default false
);
alter table public.bericht_pdfs enable row level security;
create policy "vorstand liest" on public.bericht_pdfs for select using (public.ist_vorstand());
create policy "vorstand loescht" on public.bericht_pdfs for delete using (public.ist_vorstand());
create policy "vorstand verwirft" on public.bericht_pdfs for update using (public.ist_vorstand()) with check (public.ist_vorstand());
grant select, delete on public.bericht_pdfs to authenticated;
grant update (verworfen, pdf_base64) on public.bericht_pdfs to authenticated;
grant all on public.bericht_pdfs to service_role;
-- ========== Ämter und Admin ==========
-- rolle = aktiv ('spieler') oder 'passiv'; 'vorstand' ist nur noch Altbestand bis das Amt vergeben ist
alter table public.profiles add column if not exists amt text
  check (amt in ('vorstand1','vorstand2','sportwart1','sportwart2','kassierer','schriftfuehrer','eventmanager','kassenpruefer1','kassenpruefer2'));
alter table public.profiles add column if not exists admin boolean not null default false;
create unique index if not exists profiles_amt_einmal on public.profiles(amt) where amt is not null;

-- Amtsträger mit Rechten (Upload, Freischalten, News, Kasse, Einsatz, Verwaltung): alle Ämter außer Kassenprüfer
create or replace function public.ist_vorstand() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select freigegeben and (admin or rolle = 'vorstand'
    or amt in ('vorstand1','vorstand2','sportwart1','sportwart2','kassierer','schriftfuehrer','eventmanager'))
    from public.profiles where id = auth.uid()), false) $$;
-- Aufstellung, Spielplan, Fahrer, Zu-/Absagen für andere: Vorstände und Sportwarte
create or replace function public.ist_sportleitung() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select freigegeben and (admin or rolle = 'vorstand'
    or amt in ('vorstand1','vorstand2','sportwart1','sportwart2'))
    from public.profiles where id = auth.uid()), false) $$;
-- Ämter und Admin vergeben: Admin, 1. und 2. Vorstand
create or replace function public.darf_aemter() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select freigegeben and (admin or rolle = 'vorstand' or amt in ('vorstand1','vorstand2'))
    from public.profiles where id = auth.uid()), false) $$;
grant execute on function public.ist_sportleitung(), public.darf_aemter() to authenticated;

create or replace function public.profil_schutz() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not public.ist_vorstand() then
    new.rolle := old.rolle; new.freigegeben := old.freigegeben; new.mannschaft := old.mannschaft;
    new.eintritt := old.eintritt; new.training_fest := old.training_fest;
    new.amt := old.amt; new.admin := old.admin;
  elsif not public.darf_aemter() then
    new.amt := old.amt; new.admin := old.admin;
    if new.rolle = 'vorstand' or old.rolle = 'vorstand' then new.rolle := old.rolle; end if;
  end if;
  return new;
end $$;

-- Erstes Konto wird Admin
create or replace function public.neues_profil() returns trigger
language plpgsql security definer set search_path = public as $$
declare erster boolean; v text; n text; platzhalter uuid;
begin
  v := trim(coalesce(new.raw_user_meta_data->>'vorname',''));
  n := trim(coalesce(new.raw_user_meta_data->>'nachname',''));
  select not exists(select 1 from public.profiles where konto) into erster;
  select id into platzhalter from public.profiles
    where not konto and name_norm(vorname) = name_norm(v) and name_norm(nachname) = name_norm(n);
  if platzhalter is not null and (select count(*) from public.profiles where not konto and name_norm(vorname) = name_norm(v) and name_norm(nachname) = name_norm(n)) = 1 then
    update public.profiles set id = new.id, konto = true, freigegeben = erster, admin = erster where id = platzhalter;
  else
    insert into public.profiles(id, vorname, nachname, rolle, freigegeben, konto, admin)
    values (new.id, v, n, 'spieler', erster, true, erster);
  end if;
  return new;
end $$;

create or replace function public.konto_geloescht() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  delete from public.push_abos where profile_id = old.id;
  update public.profiles set konto = false, freigegeben = false, rolle = 'spieler', amt = null, admin = false where id = old.id;
  return old;
end $$;

-- Sportleitung statt alle Amtsträger
drop policy "vorstand schreibt" on public.spiele;
create policy "sportleitung schreibt" on public.spiele for all using (public.ist_sportleitung()) with check (public.ist_sportleitung());
drop policy "vorstand schreibt" on public.aufstellung;
create policy "sportleitung schreibt" on public.aufstellung for all using (public.ist_sportleitung()) with check (public.ist_sportleitung());
drop policy "vorstand schreibt" on public.fahrten;
create policy "sportleitung schreibt" on public.fahrten for all using (public.ist_sportleitung()) with check (public.ist_sportleitung());
drop policy "selbst oder vorstand" on public.verfuegbarkeit;
create policy "selbst oder sportleitung" on public.verfuegbarkeit for all
  using ((public.ist_mitglied() and profile_id = auth.uid()) or public.ist_sportleitung())
  with check ((public.ist_mitglied() and profile_id = auth.uid()) or public.ist_sportleitung());
drop policy "selbst oder vorstand" on public.mitfahrt_angebote;
create policy "selbst oder sportleitung" on public.mitfahrt_angebote for all
  using ((public.ist_mitglied() and fahrer_id = auth.uid()) or public.ist_sportleitung())
  with check ((public.ist_mitglied() and fahrer_id = auth.uid()) or public.ist_sportleitung());
drop policy "selbst oder vorstand" on public.mitfahrer;
create policy "selbst oder sportleitung" on public.mitfahrer for all
  using ((public.ist_mitglied() and profile_id = auth.uid()) or public.ist_sportleitung())
  with check ((public.ist_mitglied() and profile_id = auth.uid()) or public.ist_sportleitung());

-- Mehrtägige Vereinstermine: optionales Ende
alter table public.termine add column if not exists ende timestamptz;
do $$ begin
  alter table public.termine add constraint termine_ende_nach_beginn check (ende is null or ende >= beginn);
exception when duplicate_object then null; end $$;

-- ========== Abwesenheiten (Urlaub o. Ä.): sagt alle Spieltage im Zeitraum automatisch ab ==========
create table if not exists public.abwesenheiten (
  id bigserial primary key,
  profile_id uuid not null references public.profiles(id) on update cascade on delete cascade,
  von date not null,
  bis date not null,
  grund text not null default '',
  erstellt_von uuid references public.profiles(id) on delete set null,
  erstellt timestamptz not null default now(),
  check (bis >= von)
);
alter table public.abwesenheiten enable row level security;
create policy "mitglieder lesen" on public.abwesenheiten for select using (public.ist_mitglied());
create policy "selbst oder sportleitung" on public.abwesenheiten for all
  using ((public.ist_mitglied() and profile_id = auth.uid()) or public.ist_sportleitung())
  with check ((public.ist_mitglied() and profile_id = auth.uid()) or public.ist_sportleitung());
-- Automatische Absagen gehören zur Abwesenheit und verschwinden mit ihr
alter table public.verfuegbarkeit add column if not exists abwesenheit_id bigint references public.abwesenheiten(id) on delete cascade;
grant select, insert, update, delete on public.abwesenheiten to authenticated;
grant usage, select on sequence public.abwesenheiten_id_seq to authenticated;

-- Anrede für weibliche Amtsbezeichnungen (Kassiererin, Schriftführerin …)
alter table public.profiles add column if not exists geschlecht text check (geschlecht in ('m','w'));

-- ========== Aufräumen (Dez. 2026): Policies nur für angemeldete Nutzer, Prüffunktionen per (select …), Schreibregeln getrennt, Fremdschlüssel-Indizes ==========
-- ========== Aufräumen: Policies nur für angemeldete Nutzer, Prüffunktionen einmal pro Abfrage,
-- „für alle“-Schreibregeln in einzelne Regeln aufteilen (keine doppelten Leseregeln) ==========
do $$
declare p record; q text; c text; hat_lesen boolean;
begin
  for p in select * from pg_policies where schemaname = 'public' loop
    q := p.qual; c := p.with_check;
    q := replace(replace(replace(replace(q, 'auth.uid()', '(select auth.uid())'), 'ist_mitglied()', '(select ist_mitglied())'), 'ist_vorstand()', '(select ist_vorstand())'), 'ist_sportleitung()', '(select ist_sportleitung())');
    c := replace(replace(replace(replace(c, 'auth.uid()', '(select auth.uid())'), 'ist_mitglied()', '(select ist_mitglied())'), 'ist_vorstand()', '(select ist_vorstand())'), 'ist_sportleitung()', '(select ist_sportleitung())');
    select exists(select 1 from pg_policies x where x.schemaname = 'public' and x.tablename = p.tablename and x.cmd = 'SELECT') into hat_lesen;
    execute format('drop policy %I on public.%I', p.policyname, p.tablename);
    if p.cmd = 'ALL' and hat_lesen then
      execute format('create policy %I on public.%I for insert to authenticated with check (%s)', p.policyname || ' (neu)', p.tablename, coalesce(c, q));
      execute format('create policy %I on public.%I for update to authenticated using (%s) with check (%s)', p.policyname || ' (ändern)', p.tablename, q, coalesce(c, q));
      execute format('create policy %I on public.%I for delete to authenticated using (%s)', p.policyname || ' (löschen)', p.tablename, q);
    elsif p.cmd = 'INSERT' then
      execute format('create policy %I on public.%I for insert to authenticated with check (%s)', p.policyname, p.tablename, c);
    elsif p.cmd in ('SELECT', 'DELETE') then
      execute format('create policy %I on public.%I for %s to authenticated using (%s)', p.policyname, p.tablename, lower(p.cmd), q);
    else -- UPDATE oder ALL ohne eigene Leseregel
      execute format('create policy %I on public.%I for %s to authenticated using (%s)%s', p.policyname, p.tablename, lower(p.cmd), q,
        case when c is null then '' else format(' with check (%s)', c) end);
    end if;
  end loop;
end $$;

-- Prüffunktionen: nicht ohne Anmeldung aufrufbar; Trigger-Funktionen gar nicht direkt
revoke execute on function public.ist_mitglied(), public.ist_vorstand(), public.ist_sportleitung(), public.darf_aemter(),
  public.mitfahrt_platz(), public.konto_geloescht(), public.neues_profil(), public.profil_schutz() from public, anon;
grant execute on function public.ist_mitglied(), public.ist_vorstand(), public.ist_sportleitung(), public.darf_aemter(), public.mitfahrt_platz() to authenticated, service_role;
-- feste Suchpfade
alter function public.aktueller_trainingstag() set search_path = public;
alter function public.training_max4() set search_path = public;
alter function public.saison_von(date) set search_path = public;
alter function public.regel_trainingstag() set search_path = public;
alter function public.training_faellt_aus() set search_path = public;

-- Indizes für alle Fremdschlüssel ohne passenden Index
do $$
declare f record;
begin
  for f in
    select c.conrelid::regclass as tab, c.conname, array_agg(a.attname order by k.ord) as spalten
    from pg_constraint c
    join lateral unnest(c.conkey) with ordinality k(attnum, ord) on true
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = k.attnum
    where c.contype = 'f' and c.connamespace = 'public'::regnamespace
      and not exists (select 1 from pg_index i where i.indrelid = c.conrelid and (i.indkey::int2[])[0:array_length(c.conkey, 1) - 1] = c.conkey)
    group by c.conrelid, c.conname
  loop
    execute format('create index if not exists %I on %s (%s)', left(f.conname, 55) || '_idx', f.tab,
      (select string_agg(quote_ident(x), ', ') from unnest(f.spalten) x));
  end loop;
end $$;

-- ========== Push-Einstellungen, Reaktionen, Bestleistung im Profil, Einführung, Saisonwechsel (Dez. 2026) ==========
alter table public.profiles add column if not exists push_aus text[] not null default '{}';
alter table public.profiles add column if not exists bestleistung int check (bestleistung between 1 and 999);
alter table public.profiles add column if not exists bestleistung_info text not null default '';
alter table public.profiles add column if not exists einfuehrung_gesehen boolean not null default false;
alter table public.news add column if not exists art text;
create table if not exists public.reaktionen (
  news_id bigint not null references public.news(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on update cascade on delete cascade,
  emoji text not null check (emoji in ('👍','🎉','💪','😂')),
  erstellt timestamptz not null default now(),
  primary key (news_id, profile_id, emoji)
);
create index if not exists reaktionen_profile_idx on public.reaktionen(profile_id);
alter table public.reaktionen enable row level security;
create policy "mitglieder lesen" on public.reaktionen for select to authenticated using ((select ist_mitglied()));
create policy "selbst reagieren" on public.reaktionen for insert to authenticated with check ((select ist_mitglied()) and profile_id = (select auth.uid()));
create policy "selbst zuruecknehmen" on public.reaktionen for delete to authenticated using (profile_id = (select auth.uid()));
grant select, insert, delete on public.reaktionen to authenticated;
create table if not exists public.saisonwechsel (
  saison text not null,
  punkt text not null,
  erledigt_von uuid references public.profiles(id) on update cascade on delete set null,
  erledigt_am timestamptz not null default now(),
  primary key (saison, punkt)
);
create index if not exists saisonwechsel_von_idx on public.saisonwechsel(erledigt_von);
alter table public.saisonwechsel enable row level security;
create policy "vorstand liest" on public.saisonwechsel for select to authenticated using ((select ist_vorstand()));
create policy "vorstand hakt ab" on public.saisonwechsel for insert to authenticated with check ((select ist_vorstand()));
create policy "vorstand nimmt zurueck" on public.saisonwechsel for delete to authenticated using ((select ist_vorstand()));
grant select, insert, delete on public.saisonwechsel to authenticated;

-- ===== Hallen-Tipps, Aufgaben, einmalige Meldungen (v84) =====
create table if not exists public.hallen_notizen (
  id bigserial primary key,
  spielort_id int not null references public.spielorte(id) on delete cascade,
  text text not null check (length(text) between 1 and 300),
  profile_id uuid references public.profiles(id) on update cascade on delete set null,
  erstellt timestamptz not null default now()
);
create index if not exists hallen_notizen_ort_idx on public.hallen_notizen(spielort_id);
create index if not exists hallen_notizen_profil_idx on public.hallen_notizen(profile_id);
alter table public.hallen_notizen enable row level security;
create policy "mitglieder lesen" on public.hallen_notizen for select to authenticated using ((select ist_mitglied()));
create policy "selbst schreiben" on public.hallen_notizen for insert to authenticated with check ((select ist_mitglied()) and profile_id = (select auth.uid()));
create policy "selbst oder vorstand loeschen" on public.hallen_notizen for delete to authenticated using (profile_id = (select auth.uid()) or (select ist_vorstand()));
grant select, insert, delete on public.hallen_notizen to authenticated;
grant usage, select on sequence public.hallen_notizen_id_seq to authenticated;
grant all on public.hallen_notizen to service_role;

create table if not exists public.aufgaben (
  id bigserial primary key,
  titel text not null check (length(titel) between 1 and 150),
  notiz text not null default '',
  zustaendig uuid references public.profiles(id) on update cascade on delete set null,
  faellig date,
  erledigt boolean not null default false,
  erledigt_am timestamptz,
  erstellt_von uuid references public.profiles(id) on update cascade on delete set null,
  erstellt timestamptz not null default now()
);
create index if not exists aufgaben_zustaendig_idx on public.aufgaben(zustaendig);
create index if not exists aufgaben_erstellt_von_idx on public.aufgaben(erstellt_von);
alter table public.aufgaben enable row level security;
create policy "vorstand liest" on public.aufgaben for select to authenticated using ((select ist_vorstand()));
create policy "vorstand legt an" on public.aufgaben for insert to authenticated with check ((select ist_vorstand()));
create policy "vorstand aendert" on public.aufgaben for update to authenticated using ((select ist_vorstand())) with check ((select ist_vorstand()));
create policy "vorstand loescht" on public.aufgaben for delete to authenticated using ((select ist_vorstand()));
grant select, insert, update, delete on public.aufgaben to authenticated;
grant usage, select on sequence public.aufgaben_id_seq to authenticated;
grant all on public.aufgaben to service_role;

-- Merker für einmalige Pushs (z. B. Wochenend-Rückblick)
create table if not exists public.meldungen (schluessel text primary key, am timestamptz not null default now());
alter table public.meldungen enable row level security;
create policy "vorstand liest" on public.meldungen for select to authenticated using ((select ist_vorstand()));
create policy "vorstand merkt" on public.meldungen for insert to authenticated with check ((select ist_vorstand()));
grant select, insert on public.meldungen to authenticated;
grant all on public.meldungen to service_role;

-- Cron-Job für Aufgaben-Erinnerungen (8 Uhr deutscher Zeit, Geheimnis wie bei den anderen Jobs):
-- select cron.schedule('aufgaben-erinnerung', '5 6,7 * * *', $$ select net.http_post(url := '<URL>/functions/v1/push',
--   headers := jsonb_build_object('Content-Type','application/json','x-cron-secret','<CRON_SECRET>'),
--   body := jsonb_build_object('typ','aufgaben')); $$);

-- ===== Stau-Hinweis (TomTom) =====
alter table public.spielorte add column if not exists lat double precision, add column if not exists lon double precision;
-- Edge-Function-Secret TOMTOM_KEY anlegen; Cron-Job alle 15 Minuten wie oben mit body {'typ':'stau'}:
-- select cron.schedule('stau-check', '*/15 * * * *', $$ ... jsonb_build_object('typ','stau') ... $$);
-- Letzte Verkehrsprüfung je Auswärtsspiel (Anzeige unter „Aufstellung“); geschrieben nur von der Push-Funktion
create table if not exists public.verkehr (
  spiel_id bigint primary key references public.spiele(id) on delete cascade,
  minuten int not null,
  stand timestamptz not null default now()
);
alter table public.verkehr enable row level security;
create policy "mitglieder lesen" on public.verkehr for select to authenticated using ((select ist_mitglied()));
revoke all on public.verkehr from anon, authenticated;
grant select on public.verkehr to authenticated;
grant all on public.verkehr to service_role;

-- ===== Bahnzustand melden (v85): Mitglieder legen über diese Funktion eine Aufgabe für den Vorstand an =====
create or replace function public.bahn_melden(text_ text)
returns bigint language plpgsql security definer set search_path = public as $$
declare t text := btrim(coalesce(text_, '')); nid bigint; wer text;
begin
  if not public.ist_mitglied() then raise exception 'Nur für Mitglieder'; end if;
  if length(t) < 3 then raise exception 'Bitte kurz beschreiben, was nicht passt'; end if;
  if (select count(*) from aufgaben where erstellt_von = auth.uid() and titel like '🔧 %' and erstellt > now() - interval '1 day') >= 5 then
    raise exception 'Heute schon 5 Meldungen, bitte morgen wieder'; end if;
  select trim(vorname || ' ' || nachname) into wer from profiles where id = auth.uid();
  insert into aufgaben (titel, notiz, erstellt_von)
  values ('🔧 Bahn: ' || left(t, 140), 'Gemeldet von ' || coalesce(wer, '?') || case when length(t) > 140 then E'\n' || t else '' end, auth.uid())
  returning id into nid;
  return nid;
end $$;
revoke all on function public.bahn_melden(text) from public, anon;
grant execute on function public.bahn_melden(text) to authenticated;
-- Cron-Job Spieltags-Ansage um 7 Uhr: select cron.schedule('spieltag-ansage', '30 5,6 * * *', $$ ... jsonb_build_object('typ','spieltag') ... $$);

-- ===== Bahnmeldungen für alle lesbar, Materialverwaltung (v86) =====
create policy "mitglieder lesen bahnmeldungen" on public.aufgaben for select to authenticated
  using ((select ist_mitglied()) and titel like '🔧 %');
create table if not exists public.material (
  id bigserial primary key,
  name text not null check (length(name) between 1 and 80),
  bestand int not null default 0 check (bestand >= 0),
  mindest int not null default 0 check (mindest >= 0),
  ort text not null default '',
  notiz text not null default '',
  geaendert timestamptz not null default now(),
  geaendert_von uuid references public.profiles(id) on update cascade on delete set null
);
create index if not exists material_geaendert_von_idx on public.material(geaendert_von);
alter table public.material enable row level security;
create policy "mitglieder lesen" on public.material for select to authenticated using ((select ist_mitglied()));
create policy "vorstand legt an" on public.material for insert to authenticated with check ((select ist_vorstand()));
create policy "vorstand aendert" on public.material for update to authenticated using ((select ist_vorstand())) with check ((select ist_vorstand()));
create policy "vorstand loescht" on public.material for delete to authenticated using ((select ist_vorstand()));
grant select, insert, update, delete on public.material to authenticated;
grant usage, select on sequence public.material_id_seq to authenticated;
grant all on public.material to service_role;

-- ===== Fehlerprotokoll (v87) =====
create table if not exists public.fehler_log (
  id bigserial primary key,
  zeit timestamptz not null default now(),
  meldung text not null check (length(meldung) <= 300),
  stack text not null default '' check (length(stack) <= 1500),
  seite text not null default '' check (length(seite) <= 80),
  version text not null default '' check (length(version) <= 10),
  geraet text not null default '' check (length(geraet) <= 200),
  profile_id uuid references public.profiles(id) on update cascade on delete set null
);
create index if not exists fehler_log_zeit_idx on public.fehler_log(zeit desc);
create index if not exists fehler_log_profil_idx on public.fehler_log(profile_id);
alter table public.fehler_log enable row level security;
create policy "melden" on public.fehler_log for insert to authenticated with check (profile_id is null or profile_id = (select auth.uid()));
create policy "vorstand liest" on public.fehler_log for select to authenticated using ((select ist_vorstand()));
create policy "vorstand loescht" on public.fehler_log for delete to authenticated using ((select ist_vorstand()));
grant select, insert, delete on public.fehler_log to authenticated;
grant usage, select on sequence public.fehler_log_id_seq to authenticated;
grant all on public.fehler_log to service_role;
create or replace function public.fehler_log_aufraeumen() returns trigger language plpgsql security definer set search_path = public as $$
begin delete from fehler_log where zeit < now() - interval '90 days'; return new; end $$;
revoke all on function public.fehler_log_aufraeumen() from public, anon, authenticated;
create trigger fehler_log_aufraeumen after insert on public.fehler_log for each statement execute function public.fehler_log_aufraeumen();

-- ===== Notiz je Position in der Aufstellung (v90) =====
alter table public.aufstellung add column if not exists notiz text not null default '' check (length(notiz) <= 60);
-- Aufgestellte setzen ihre eigene Notiz (nur bei sich, nur bis Spielbeginn)
create or replace function public.aufstellung_notiz(spiel bigint, text_ text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.ist_mitglied() then raise exception 'Nur für Mitglieder'; end if;
  if exists (select 1 from spiele where id = spiel and anpfiff < now()) then raise exception 'Das Spiel hat schon begonnen'; end if;
  update aufstellung set notiz = left(btrim(coalesce(text_, '')), 60) where spiel_id = spiel and profile_id = auth.uid();
  if not found then raise exception 'Du bist in diesem Spiel nicht aufgestellt'; end if;
end $$;
revoke all on function public.aufstellung_notiz(bigint, text) from public, anon;
grant execute on function public.aufstellung_notiz(bigint, text) to authenticated;

-- ===== Vereinsweite Einstellungen, z. B. vom Admin abgeschaltete Push-Arten (v94) =====
create or replace function public.ist_admin() returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and admin and freigegeben);
$$;
revoke all on function public.ist_admin() from public, anon;
grant execute on function public.ist_admin() to authenticated;
create table if not exists public.einstellungen (
  schluessel text primary key,
  wert jsonb not null default '{}'::jsonb,
  geaendert timestamptz not null default now(),
  geaendert_von uuid references public.profiles(id) on update cascade on delete set null
);
create index if not exists einstellungen_geaendert_von_idx on public.einstellungen(geaendert_von);
alter table public.einstellungen enable row level security;
create policy "mitglieder lesen" on public.einstellungen for select to authenticated using ((select ist_mitglied()));
create policy "admin legt an" on public.einstellungen for insert to authenticated with check ((select ist_admin()));
create policy "admin aendert" on public.einstellungen for update to authenticated using ((select ist_admin())) with check ((select ist_admin()));
grant select, insert, update on public.einstellungen to authenticated;
grant all on public.einstellungen to service_role;
insert into public.einstellungen (schluessel, wert) values ('push_aus', '[]'::jsonb) on conflict do nothing;

-- ===== Automatische Zusage, Absage nur mit Grund, Gründe nur für Betroffene und Sportleitung (v96) =====
-- (vollständig wie in der Migration „absage_mit_grund“ angewendet)
create table if not exists public.absage_gruende (
  saison text not null, spieltag smallint not null,
  profile_id uuid not null references public.profiles(id) on update cascade on delete cascade,
  grund text not null check (length(btrim(grund)) between 2 and 120),
  geaendert timestamptz not null default now(),
  primary key (saison, spieltag, profile_id)
);
create index if not exists absage_gruende_profil_idx on public.absage_gruende(profile_id);
alter table public.absage_gruende enable row level security;
create policy "selbst oder sportleitung lesen" on public.absage_gruende for select to authenticated
  using (profile_id = (select auth.uid()) or (select ist_sportleitung()));
grant select on public.absage_gruende to authenticated;
grant all on public.absage_gruende to service_role;
create table if not exists public.abwesenheit_gruende (
  abwesenheit_id bigint primary key references public.abwesenheiten(id) on delete cascade,
  grund text not null check (length(btrim(grund)) between 2 and 60)
);
alter table public.abwesenheit_gruende enable row level security;
create policy "selbst oder sportleitung lesen" on public.abwesenheit_gruende for select to authenticated
  using ((select ist_sportleitung()) or exists (select 1 from public.abwesenheiten a where a.id = abwesenheit_id and a.profile_id = (select auth.uid())));
grant select on public.abwesenheit_gruende to authenticated;
grant all on public.abwesenheit_gruende to service_role;
-- Funktionen absage_melden(saison, spieltag, pid, grund) und abwesenheit_eintragen(pid, von, bis, grund) (security definer, Grund Pflicht)
-- sowie Trigger verfuegbarkeit_pruefen: „nein“ ohne Grund (und ohne Abwesenheit) wird abgelehnt, beim Zurücknehmen verschwindet der Grund.
-- Die Spalten abwesenheiten.grund und verfuegbarkeit.notiz bleiben leer (für alle lesbar).

-- v99: Hallen-Tipps aus der App entfernt; die (leere) Tabelle hallen_notizen bleibt bestehen.

-- v108: Admin-Tab, wer hat Push eingeschaltet (nur Admin; gibt keine Endpunkte oder Schlüssel heraus)
create or replace function public.push_uebersicht()
returns table (profile_id uuid, geraete integer, seit timestamptz, typen text[])
language sql stable security definer set search_path to 'public' as $$
  select a.profile_id, count(*)::int, min(a.created_at),
    array_agg(distinct case when a.endpoint like 'https://web.push.apple.com/%' then 'Apple'
      when a.endpoint like 'https://fcm.googleapis.com/%' then 'Android/Chrome'
      when a.endpoint like '%mozilla.com/%' then 'Firefox'
      when a.endpoint like '%.notify.windows.com/%' then 'Windows' else 'Sonstiges' end)
  from push_abos a where (select ist_admin()) group by a.profile_id;
$$;
revoke all on function public.push_uebersicht() from public, anon;
grant execute on function public.push_uebersicht() to authenticated;

-- Absage pro Tag (Dezember 2026): nur_tag = Absage nur an diesem Tag, leer = ganzes Spielwochenende
alter table public.verfuegbarkeit add column if not exists nur_tag date;
drop function if exists public.absage_melden(text, smallint, uuid, text);
create or replace function public.absage_melden(saison_ text, spieltag_ smallint, pid uuid, grund_ text, tag_ date default null)
 returns void language plpgsql security definer set search_path to 'public'
as $function$
declare g text := btrim(coalesce(grund_, ''));
begin
  if not ((public.ist_mitglied() and pid = auth.uid()) or public.ist_sportleitung()) then raise exception 'Keine Berechtigung'; end if;
  if length(g) < 2 then raise exception 'Bitte einen Grund für die Absage angeben'; end if;
  insert into absage_gruende (saison, spieltag, profile_id, grund) values (saison_, spieltag_, pid, left(g, 120))
    on conflict (saison, spieltag, profile_id) do update set grund = excluded.grund, geaendert = now();
  insert into verfuegbarkeit (saison, spieltag, profile_id, status, notiz, abwesenheit_id, nur_tag, geaendert)
    values (saison_, spieltag_, pid, 'nein', '', null, tag_, now())
    on conflict (saison, spieltag, profile_id) do update set status = 'nein', notiz = '', abwesenheit_id = null, nur_tag = excluded.nur_tag, geaendert = now();
end $function$;
grant execute on function public.absage_melden(text, smallint, uuid, text, date) to authenticated;
