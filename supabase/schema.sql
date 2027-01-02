-- SKC Nordrach App: vollständiges Datenbankschema (nur Struktur, keine Daten)
-- Ausgelesen am 18.12.2026 aus dem Live-Projekt (Supabase, Postgres 17), Stand nach Migration „rechte_profile_sicherungen“.
-- Erzeugt aus den Systemkatalogen (pg_get_functiondef, pg_get_constraintdef, pg_policies usw.), nicht von Hand geschrieben.
-- Enthält: Erweiterungen, Funktionen, Tabellen, Schlüssel, Prüfungen, Indizes, RLS, Rechte, Policies, Trigger.
-- Nicht enthalten: Daten (Spielorte siehe 02_spielorte.sql), Cron-Jobs (siehe cron_jobs.sql), Auth-Einstellungen,
--   Edge-Function-Secrets und Storage. Gedacht für ein NEUES, leeres Supabase-Projekt; nicht auf das Live-Projekt anwenden.
-- Die älteren Dateien 01_schema.sql bis 07_*.sql bleiben als Verlauf erhalten, sind aber unvollständig.

set check_function_bodies = false;
set search_path = public, extensions;

-- ========== Erweiterungen ==========
-- pgcrypto und uuid-ossp sind in Supabase-Projekten im Schema extensions vorinstalliert.
create extension if not exists pgcrypto with schema extensions;
create extension if not exists "uuid-ossp" with schema extensions;
create extension if not exists pg_cron;
-- Live liegt pg_net im Schema public (Supabase-Hinweis empfiehlt extensions); hier wie live:
create extension if not exists pg_net with schema public;

-- ========== Sequenzen (für bigserial-Spalten) ==========
create sequence if not exists public.abwesenheiten_id_seq;
create sequence if not exists public.aufgaben_id_seq;
create sequence if not exists public.fehler_log_id_seq;
create sequence if not exists public.material_id_seq;

-- ========== Funktionen ==========
CREATE OR REPLACE FUNCTION public.absage_melden(saison_ text, spieltag_ smallint, pid uuid, grund_ text, tag_ date DEFAULT NULL::date)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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

CREATE OR REPLACE FUNCTION public.abwesenheit_eintragen(pid uuid, von_ date, bis_ date, grund_ text)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare g text := btrim(coalesce(grund_, '')); nid bigint;
begin
  if not ((public.ist_mitglied() and pid = auth.uid()) or public.ist_sportleitung()) then raise exception 'Keine Berechtigung'; end if;
  if length(g) < 2 then raise exception 'Bitte einen Grund angeben'; end if;
  if bis_ < von_ then raise exception '„Bis“ liegt vor „Von“'; end if;
  insert into abwesenheiten (profile_id, von, bis, grund, erstellt_von) values (pid, von_, bis_, '', auth.uid()) returning id into nid;
  insert into abwesenheit_gruende (abwesenheit_id, grund) values (nid, left(g, 60));
  return nid;
end $function$;

CREATE OR REPLACE FUNCTION public.aenderung_merken()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare a jsonb; n jsonb; felder text[];
begin
  if pg_trigger_depth() > 1 or current_setting('app.kein_log', true) = '1' then return null; end if;
  if tg_op <> 'INSERT' then a := to_jsonb(old); end if;
  if tg_op <> 'DELETE' then n := to_jsonb(new); end if;
  if tg_table_name = 'profiles' then
    felder := array['id','vorname','nachname','amt','admin','rolle','freigegeben','mannschaft'];
    select jsonb_object_agg(k, a->k) into a from unnest(felder) k where a is not null;
    select jsonb_object_agg(k, n->k) into n from unnest(felder) k where n is not null;
  elsif tg_table_name = 'einstellungen' then a := a - 'geaendert' - 'geaendert_von'; n := n - 'geaendert' - 'geaendert_von';
  end if;
  if a is not distinct from n then return null; end if;
  insert into public.aenderungen(wer, tabelle, aktion, alt, neu)
    values ((select id from public.profiles where id = auth.uid()), tg_table_name, lower(tg_op), a, n);
  return null;
end $function$;

CREATE OR REPLACE FUNCTION public.aktueller_trainingstag()
 RETURNS date
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  select coalesce((select datum from public.training_tage where regeltag = public.regel_trainingstag() and not ausfall),
                  public.regel_trainingstag()) $function$;

CREATE OR REPLACE FUNCTION public.aufstellung_notiz(spiel bigint, text_ text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not public.ist_mitglied() then raise exception 'Nur für Mitglieder'; end if;
  if exists (select 1 from spiele where id = spiel and anpfiff < now()) then raise exception 'Das Spiel hat schon begonnen'; end if;
  update aufstellung set notiz = left(btrim(coalesce(text_, '')), 60)
   where spiel_id = spiel and profile_id = auth.uid();
  if not found then raise exception 'Du bist in diesem Spiel nicht aufgestellt'; end if;
end $function$;

CREATE OR REPLACE FUNCTION public.aufstellung_speichern(spiel bigint, zeilen jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
begin
  if not ist_sportleitung() then raise exception 'Nur Vorstände und Sportwarte dürfen die Aufstellung ändern.'; end if;
  if jsonb_typeof(zeilen) is distinct from 'array' then raise exception 'Aufstellung fehlt.'; end if;
  delete from aufstellung where spiel_id = spiel;
  insert into aufstellung (spiel_id, position, profile_id, notiz)
  select spiel, (z->>'position')::smallint, (z->>'profile_id')::uuid, left(btrim(coalesce(z->>'notiz', '')), 60)
  from jsonb_array_elements(zeilen) z;
end $function$;

CREATE OR REPLACE FUNCTION public.automatik_status()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not public.ist_admin() then raise exception 'Nur der Admin'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('name', j.jobname, 'plan', j.schedule, 'aktiv', j.active,
      'typ', substring(j.command from '''typ'',\s*''([a-z_]+)'''), 'http', j.command like '%http_post%',
      'start', r.start_time, 'status', r.status, 'meldung', case when r.status = 'failed' then left(r.return_message, 200) end,
      'lauf', to_jsonb(l)) order by j.jobname), '[]'::jsonb)
    from cron.job j
    left join lateral (select d.start_time, d.status, d.return_message from cron.job_run_details d where d.jobid = j.jobid order by d.runid desc limit 1) r on true
    left join public.automatik_lauf l on l.typ = substring(j.command from '''typ'',\s*''([a-z_]+)'''));
end $function$;

CREATE OR REPLACE FUNCTION public.bahn_melden(text_ text)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  t text := btrim(coalesce(text_, ''));
  nid bigint;
  wer text;
begin
  if not public.ist_mitglied() then raise exception 'Nur für Mitglieder'; end if;
  if length(t) < 3 then raise exception 'Bitte kurz beschreiben, was nicht passt'; end if;
  if (select count(*) from aufgaben where erstellt_von = auth.uid() and titel like '🔧 %' and erstellt > now() - interval '1 day') >= 5 then
    raise exception 'Heute schon 5 Meldungen, bitte morgen wieder';
  end if;
  select trim(vorname || ' ' || nachname) into wer from profiles where id = auth.uid();
  insert into aufgaben (titel, notiz, erstellt_von)
  values ('🔧 Bahn: ' || left(t, 140), 'Gemeldet von ' || coalesce(wer, '?') || case when length(t) > 140 then E'\n' || t else '' end, auth.uid())
  returning id into nid;
  return nid;
end $function$;

CREATE OR REPLACE FUNCTION public.darf_aemter()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select coalesce((select freigegeben and (admin or rolle = 'vorstand' or amt in ('vorstand1','vorstand2'))
    from public.profiles where id = auth.uid()), false) $function$;

CREATE OR REPLACE FUNCTION public.fahrten_speichern(spiel bigint, fahrer uuid[])
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
begin
  if not ist_sportleitung() then raise exception 'Nur Vorstände und Sportwarte dürfen Fahrer eintragen.'; end if;
  if fahrer is null then raise exception 'Fahrer fehlen.'; end if;
  delete from fahrten where spiel_id = spiel;
  insert into fahrten (spiel_id, profile_id) select spiel, f from unnest(fahrer) f;
end $function$;

CREATE OR REPLACE FUNCTION public.fehler_log_aufraeumen()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  delete from fehler_log where zeit < now() - interval '90 days';
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public.ist_admin()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists (select 1 from profiles where id = auth.uid() and admin and freigegeben);
$function$;

CREATE OR REPLACE FUNCTION public.ist_mitglied()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select coalesce((select freigegeben from public.profiles where id = auth.uid()), false) $function$;

CREATE OR REPLACE FUNCTION public.ist_sportleitung()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select coalesce((select freigegeben and (admin or rolle = 'vorstand'
    or amt in ('vorstand1','vorstand2','sportwart1','sportwart2'))
    from public.profiles where id = auth.uid()), false) $function$;

CREATE OR REPLACE FUNCTION public.ist_vorstand()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select coalesce((select freigegeben and (admin or rolle = 'vorstand'
    or amt in ('vorstand1','vorstand2','sportwart1','sportwart2','kassierer','schriftfuehrer','eventmanager'))
    from public.profiles where id = auth.uid()), false) $function$;

CREATE OR REPLACE FUNCTION public.konto_geloescht()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  delete from public.push_abos where profile_id = old.id;
  delete from public.lieder where profile_id = old.id;
  update public.profiles set konto = false, freigegeben = false, rolle = 'spieler', amt = null, admin = false where id = old.id;
  return old;
end $function$;

CREATE OR REPLACE FUNCTION public.mitfahrt_platz()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  perform pg_advisory_xact_lock(hashtext('mitfahrt' || new.spiel_id || new.fahrer_id));
  if (select count(*) from public.mitfahrer where spiel_id = new.spiel_id and fahrer_id = new.fahrer_id)
     >= (select plaetze from public.mitfahrt_angebote where spiel_id = new.spiel_id and fahrer_id = new.fahrer_id) then
    raise exception 'Das Auto ist schon voll.';
  end if;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public.name_norm(t text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$
  select replace(replace(replace(replace(lower(trim(coalesce(t,''))), 'ü','ue'), 'ö','oe'), 'ä','ae'), 'ß','ss') $function$;

CREATE OR REPLACE FUNCTION public.neues_profil()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
end $function$;

CREATE OR REPLACE FUNCTION public.nutzung_melden(version_ text, geraet_ text)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  insert into public.app_nutzung(profile_id, zuletzt, version, geraet)
    select id, now(), left(coalesce(version_,''), 10), left(coalesce(geraet_,''), 30) from public.profiles where id = auth.uid() and freigegeben
  on conflict (profile_id) do update set zuletzt = now(), version = excluded.version, geraet = excluded.geraet;
$function$;

CREATE OR REPLACE FUNCTION public.profil_loeschen_pruefen()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  -- Löschungen aus Triggern oder ohne Anmeldung (Supabase-Dashboard, Edge Functions) nicht einschränken
  if pg_trigger_depth() > 1 or auth.uid() is null then return old; end if;
  if old.id = auth.uid() then raise exception 'Das eigene Profil lässt sich hier nicht löschen.'; end if;
  if public.ist_admin() then return old; end if;
  if old.admin then raise exception 'Den Admin darf nur ein Admin löschen.'; end if;
  if public.darf_aemter() then return old; end if;
  if old.amt is not null or old.rolle = 'vorstand' then
    raise exception 'Amtsträger dürfen nur der Admin oder der 1./2. Vorstand löschen.';
  end if;
  if old.konto and old.freigegeben then
    raise exception 'Freigeschaltete Mitglieder mit App-Konto dürfen nur der Admin oder der 1./2. Vorstand löschen. Zum Sperren „Sperren“ benutzen.';
  end if;
  return old;
end $function$;

CREATE OR REPLACE FUNCTION public.profil_schutz()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  -- Änderungen aus anderen Triggern (Registrierung, Kontolöschung) nicht zurücksetzen
  if pg_trigger_depth() > 1 then return new; end if;
  if not public.ist_vorstand() then
    new.rolle := old.rolle; new.freigegeben := old.freigegeben; new.mannschaft := old.mannschaft;
    new.eintritt := old.eintritt; new.training_fest := old.training_fest;
    new.amt := old.amt; new.admin := old.admin;
  elsif not public.darf_aemter() then
    new.amt := old.amt; new.admin := old.admin;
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

CREATE OR REPLACE FUNCTION public.push_uebersicht()
 RETURNS TABLE(profile_id uuid, geraete integer, seit timestamp with time zone, typen text[])
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select a.profile_id, count(*)::int, min(a.created_at),
    array_agg(distinct case when a.endpoint like 'https://web.push.apple.com/%' then 'Apple'
      when a.endpoint like 'https://fcm.googleapis.com/%' then 'Android/Chrome'
      when a.endpoint like '%mozilla.com/%' then 'Firefox'
      when a.endpoint like '%.notify.windows.com/%' then 'Windows' else 'Sonstiges' end)
  from push_abos a where (select ist_admin()) group by a.profile_id;
$function$;

CREATE OR REPLACE FUNCTION public.regel_trainingstag()
 RETURNS date
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  with n as (select (now() at time zone 'Europe/Berlin') as t)
  select (case when extract(isodow from t) = 7 and t::time >= time '12:00'
               then t::date else date_trunc('week', t)::date - 1 end) + 2
  from n $function$;

CREATE OR REPLACE FUNCTION public.saison_von(d date)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$
  select case when extract(month from d) >= 7 then extract(year from d)::int || '/' || (extract(year from d)::int + 1)
              else (extract(year from d)::int - 1) || '/' || extract(year from d)::int end $function$;

CREATE OR REPLACE FUNCTION public.sicherung_anlegen()
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare t text; d jsonb := '{}'::jsonb; teil jsonb; neu bigint;
begin
  for t in select table_name from information_schema.tables
           where table_schema = 'public' and table_type = 'BASE TABLE'
             and table_name not in ('sicherungen','push_abos','kalender_token','training_fest_lauf','push_log','automatik_lauf','aenderungen','app_nutzung','liveticker','liveticker_geraet','wurf_durchgaenge','wurf_details')
           order by table_name loop
    execute format('select coalesce(jsonb_agg(to_jsonb(x)), ''[]''::jsonb) from public.%I x', t) into teil;
    d := d || jsonb_build_object(t, teil);
  end loop;
  insert into public.sicherungen(daten, groesse) values (d, length(d::text)) returning id into neu;
  delete from public.sicherungen where id not in (select id from public.sicherungen order by am desc limit 12);
  return neu;
end $function$;

CREATE OR REPLACE FUNCTION public.sicherung_bereich(b text)
 RETURNS text[]
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$
  select case b
    when 'aufstellung' then array['aufstellung']
    when 'spielplan' then array['spiele','aufstellung','fahrten','mitfahrt_angebote','mitfahrer','tipps']
    when 'fahrten' then array['fahrten']
    when 'kasse' then array['kasse_status']
    when 'berichte' then array['spielberichte','ergebnisse']
    when 'tabellen' then array['liga_tabellen']
    when 'trainingserg' then array['training_ergebnisse']
    when 'termine' then array['termine','termin_antworten']
    when 'einsaetze' then array['einsaetze','einsatz_personen','einsatz_vorlagen']
    when 'news' then array['news','reaktionen','umfragen','umfrage_stimmen']
    when 'aufgaben' then array['aufgaben','material'] end $function$;

CREATE OR REPLACE FUNCTION public.sicherung_diff(t text, alt jsonb)
 RETURNS TABLE(z jsonb, status text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare pk text; weg text[];
begin
  select string_agg(format('(n.z->>%L) = (b.z->>%L)', a.attname, a.attname), ' and ') into pk
    from pg_index i join pg_attribute a on a.attrelid = i.indrelid and a.attnum = any(i.indkey)
    where i.indrelid = format('public.%I', t)::regclass and i.indisprimary;
  select coalesce(array_agg(k), '{}') into weg from jsonb_object_keys(coalesce(alt->0, '{}'::jsonb)) k
    where k not in (select column_name from information_schema.columns where table_schema = 'public' and table_name = t);
  return query execute format('with b as materialized (select value - $2 z from jsonb_array_elements($1)), n as materialized (select to_jsonb(x) z from public.%I x)
    select b.z, case when n.z is null then ''fehlt'' else ''anders'' end from b left join n on %s where n.z is null or not n.z @> b.z', t, pk) using alt, weg;
end $function$;

CREATE OR REPLACE FUNCTION public.sicherung_jetzt()
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not public.ist_vorstand() then raise exception 'Nur der Vorstand darf sichern'; end if;
  if exists (select 1 from public.sicherungen where am > now() - interval '5 minutes') then
    return (select max(id) from public.sicherungen);
  end if;
  return public.sicherung_anlegen();
end $function$;

CREATE OR REPLACE FUNCTION public.sicherung_vergleich(p_id bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare d jsonb; b text; t text; f int; a int; l jsonb; sf int; sa int; sl jsonb; erg jsonb := '[]'::jsonb;
begin
  if not public.ist_admin() then raise exception 'Nur der Admin darf Sicherungen zurückspielen'; end if;
  select daten into d from public.sicherungen where id = p_id;
  if d is null then raise exception 'Sicherung nicht gefunden'; end if;
  foreach b in array array['aufstellung','spielplan','fahrten','kasse','berichte','tabellen','trainingserg','termine','einsaetze','news','aufgaben'] loop
    sf := 0; sa := 0; sl := '[]'::jsonb;
    foreach t in array public.sicherung_bereich(b) loop
      continue when d->t is null;
      select count(*) filter (where y.status = 'fehlt'), count(*) filter (where y.status = 'anders'),
        coalesce(jsonb_agg(jsonb_build_object('t', t, 's', y.status, 'z', y.z)) filter (where y.rn <= 15), '[]'::jsonb) into f, a, l
        from (select x.z, x.status, row_number() over (order by x.status desc) rn from public.sicherung_diff(t, d->t) x) y;
      sf := sf + f; sa := sa + a; sl := sl || l;
    end loop;
    erg := erg || jsonb_build_object('bereich', b, 'fehlt', sf, 'anders', sa, 'beispiele', sl);
  end loop;
  return erg;
end $function$;

CREATE OR REPLACE FUNCTION public.sicherung_zurueck(p_id bigint, p_bereich text, p_auch_geaendert boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare d jsonb; t text; r record; cols text; setz text; pk text; neu int := 0; geaendert int := 0; uebersprungen int := 0; vorher bigint;
begin
  if not public.ist_admin() then raise exception 'Nur der Admin darf Sicherungen zurückspielen'; end if;
  if public.sicherung_bereich(p_bereich) is null then raise exception 'Unbekannter Bereich'; end if;
  select daten into d from public.sicherungen where id = p_id;
  if d is null then raise exception 'Sicherung nicht gefunden'; end if;
  vorher := public.sicherung_anlegen();
  perform set_config('app.kein_log', '1', true);
  foreach t in array public.sicherung_bereich(p_bereich) loop
    continue when d->t is null or jsonb_array_length(d->t) = 0;
    select string_agg(format('%I', c.column_name), ', '),
           string_agg(format('%I = q.%I', c.column_name, c.column_name), ', ') filter (where not p.ist),
           string_agg(format('x.%I = q.%I', c.column_name, c.column_name), ' and ') filter (where p.ist)
      into cols, setz, pk
      from information_schema.columns c,
        lateral (select exists (select 1 from pg_index i join pg_attribute a on a.attrelid = i.indrelid and a.attnum = any(i.indkey)
          where i.indrelid = format('public.%I', t)::regclass and i.indisprimary and a.attname = c.column_name) ist) p
      where c.table_schema = 'public' and c.table_name = t and (d->t->0) ? c.column_name::text;
    if t = 'aufstellung' and p_auch_geaendert then
      with weg as (delete from public.aufstellung where spiel_id in
        (select (x.z->>'spiel_id')::bigint from public.sicherung_diff(t, d->t) x where x.status = 'anders') returning 1)
      select count(*) into geaendert from weg;
    end if;
    for r in select x.z, x.status from public.sicherung_diff(t, d->t) x loop
      if r.status = 'fehlt' then
        begin
          execute format('insert into public.%I (%s) overriding system value select %s from jsonb_populate_record(null::public.%I, $1)', t, cols, cols, t) using r.z;
          neu := neu + 1;
        exception when integrity_constraint_violation or raise_exception then uebersprungen := uebersprungen + 1;
        end;
      elsif p_auch_geaendert and setz is not null then
        begin
          execute format('update public.%I x set %s from jsonb_populate_record(null::public.%I, $1) q where %s', t, setz, t, pk) using r.z;
          geaendert := geaendert + 1;
        exception when integrity_constraint_violation or raise_exception then uebersprungen := uebersprungen + 1;
        end;
      end if;
    end loop;
  end loop;
  perform set_config('app.kein_log', '', true);
  insert into public.aenderungen(wer, tabelle, aktion, neu) values (auth.uid(), 'sicherung', 'zurueckgespielt',
    jsonb_build_object('bereich', p_bereich, 'sicherung', p_id, 'neu', neu, 'geaendert', geaendert, 'uebersprungen', uebersprungen));
  return jsonb_build_object('neu', neu, 'geaendert', geaendert, 'uebersprungen', uebersprungen, 'vorher', vorher);
end $function$;

CREATE OR REPLACE FUNCTION public.tipp_sieger()
 RETURNS TABLE(saison text, profile_id uuid, punkte integer)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
  order by 1 $function$;

CREATE OR REPLACE FUNCTION public.training_faellt_aus()
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  select coalesce((select ausfall from public.training_tage where regeltag = public.regel_trainingstag()), false) $function$;

CREATE OR REPLACE FUNCTION public.training_feste_eintragen(erzwingen boolean DEFAULT false)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare t timestamp := now() at time zone 'Europe/Berlin'; regel date; tag date; aus boolean; p record; n integer := 0;
begin
  if erzwingen then
    regel := public.regel_trainingstag();   -- laufende Umfrage, z. B. nach einer zurückgenommenen Absage
  elsif extract(isodow from t) = 7 and t::time >= time '11:55' then
    regel := t::date + 2;                   -- Dienstag der kommenden Woche, auch kurz vor dem Öffnen der Umfrage
  else
    return 0;
  end if;
  select datum, ausfall into tag, aus from public.training_tage where regeltag = regel;
  if aus then return 0; end if;
  tag := coalesce(tag, regel);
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
end $function$;

CREATE OR REPLACE FUNCTION public.training_max4()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare r jsonb := public.training_regel(); schon smallint;
begin
  if not (r->'zeiten' @> to_jsonb(new.uhrzeit::int)) then raise exception 'Um % Uhr ist kein Training.', new.uhrzeit; end if;
  -- jeder nur einmal pro Trainingstag
  perform pg_advisory_xact_lock(hashtext('training'||new.datum||new.profile_id));
  select uhrzeit into schon from public.training where datum = new.datum and profile_id = new.profile_id limit 1;
  if found then raise exception 'Für diesen Trainingstag schon um % Uhr eingetragen. Für eine andere Zeit bitte erst austragen.', schon; end if;
  perform pg_advisory_xact_lock(hashtext('training'||new.datum||new.uhrzeit));
  if (select count(*) from public.training where datum = new.datum and uhrzeit = new.uhrzeit) >= (r->>'max')::int then
    raise exception 'Um % Uhr sind schon % Spieler eingetragen.', new.uhrzeit, r->>'max';
  end if;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public.training_regel()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select jsonb_build_object('zeiten', coalesce(r->'zeiten', '[17,18,19,20]'::jsonb), 'max', coalesce((r->>'max')::int, 4))
  from (select (select wert->'training' from public.einstellungen where schluessel = 'regeln') r) x $function$;

CREATE OR REPLACE FUNCTION public.training_tag_setzen(p_regeltag date, p_datum date, p_ausfall boolean, p_hinweis text DEFAULT ''::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare alt date; neu date;
begin
  if not public.ist_vorstand() then raise exception 'Nur der Vorstand darf Trainingstage ändern.'; end if;
  if extract(isodow from p_regeltag) <> 2 then raise exception 'Kein Dienstag'; end if;
  select case when ausfall then null else datum end into alt from public.training_tage where regeltag = p_regeltag;
  alt := coalesce(alt, p_regeltag);
  if p_ausfall then
    insert into public.training_tage(regeltag, datum, ausfall, hinweis, geaendert_von) values (p_regeltag, null, true, coalesce(p_hinweis,''), auth.uid())
      on conflict (regeltag) do update set datum = null, ausfall = true, hinweis = excluded.hinweis, geaendert_von = excluded.geaendert_von, geaendert_am = now();
    delete from public.training where datum = alt;
    return;
  end if;
  neu := coalesce(p_datum, p_regeltag);
  if neu = p_regeltag and coalesce(p_hinweis,'') = '' then
    delete from public.training_tage where regeltag = p_regeltag;
  else
    insert into public.training_tage(regeltag, datum, ausfall, hinweis, geaendert_von) values (p_regeltag, neu, false, coalesce(p_hinweis,''), auth.uid())
      on conflict (regeltag) do update set datum = excluded.datum, ausfall = false, hinweis = excluded.hinweis, geaendert_von = excluded.geaendert_von, geaendert_am = now();
  end if;
  -- schon eingetragene Spieler ziehen mit um
  if alt <> neu then update public.training set datum = neu where datum = alt; end if;
end $function$;

CREATE OR REPLACE FUNCTION public.verfuegbarkeit_pruefen()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if tg_op in ('INSERT', 'UPDATE') and new.status = 'nein' and new.abwesenheit_id is null
     and not exists (select 1 from absage_gruende g where g.saison = new.saison and g.spieltag = new.spieltag and g.profile_id = new.profile_id) then
    raise exception 'Bitte einen Grund für die Absage angeben';
  end if;
  if tg_op = 'DELETE' or (tg_op = 'UPDATE' and new.status <> 'nein') then
    delete from absage_gruende g where g.saison = old.saison and g.spieltag = old.spieltag and g.profile_id = old.profile_id;
  end if;
  return coalesce(new, old);
end $function$;

-- ========== Tabellen ==========
create table public.absage_gruende (
  saison text not null,
  spieltag smallint not null,
  profile_id uuid not null,
  grund text not null,
  geaendert timestamp with time zone default now() not null
);

create table public.abwesenheit_gruende (
  abwesenheit_id bigint not null,
  grund text not null
);

create table public.abwesenheiten (
  id bigint default nextval('abwesenheiten_id_seq'::regclass) not null,
  profile_id uuid not null,
  von date not null,
  bis date not null,
  grund text default ''::text not null,
  erstellt_von uuid,
  erstellt timestamp with time zone default now() not null
);

create table public.aenderungen (
  id bigint generated always as identity,
  zeit timestamp with time zone default now() not null,
  wer uuid,
  tabelle text not null,
  aktion text not null,
  alt jsonb,
  neu jsonb
);

create table public.app_nutzung (
  profile_id uuid not null,
  zuletzt timestamp with time zone default now() not null,
  version text default ''::text not null,
  geraet text default ''::text not null
);

create table public.aufgaben (
  id bigint default nextval('aufgaben_id_seq'::regclass) not null,
  titel text not null,
  notiz text default ''::text not null,
  zustaendig uuid,
  faellig date,
  erledigt boolean default false not null,
  erledigt_am timestamp with time zone,
  erstellt_von uuid,
  erstellt timestamp with time zone default now() not null
);

create table public.aufstellung (
  spiel_id bigint not null,
  "position" smallint not null,
  profile_id uuid not null,
  faehrt boolean default false not null,
  notiz text default ''::text not null
);

create table public.automatik_lauf (
  typ text not null,
  aufruf timestamp with time zone default now() not null,
  ok boolean default true not null,
  zuletzt timestamp with time zone,
  ergebnis text default ''::text not null,
  fehler_am timestamp with time zone,
  fehler_text text default ''::text not null
);

create table public.einsaetze (
  id bigint generated always as identity,
  titel text not null,
  datum date not null,
  von time without time zone,
  bis time without time zone,
  ort text default ''::text not null,
  beschreibung text default ''::text not null,
  erinnerung_am timestamp with time zone,
  erinnert_am timestamp with time zone
);

create table public.einsatz_personen (
  einsatz_id bigint not null,
  profile_id uuid,
  aufgabe text default ''::text not null,
  id bigint generated always as identity,
  name_frei text default ''::text not null
);

create table public.einsatz_vorlagen (
  id bigint generated always as identity,
  name text not null,
  titel text default ''::text not null,
  von time without time zone,
  bis time without time zone,
  ort text default ''::text not null,
  beschreibung text default ''::text not null,
  personen jsonb default '[]'::jsonb not null,
  created_at timestamp with time zone default now() not null
);

create table public.einstellungen (
  schluessel text not null,
  wert jsonb default '{}'::jsonb not null,
  geaendert timestamp with time zone default now() not null,
  geaendert_von uuid
);

create table public.ergebnisse (
  id bigint generated always as identity,
  bericht_id bigint not null,
  name text not null,
  gewertet boolean default true not null,
  volle integer default 0 not null,
  abr integer default 0 not null,
  fw integer default 0 not null,
  ges integer default 0 not null,
  bahnen smallint default 4 not null
);

create table public.fahrten (
  spiel_id bigint not null,
  profile_id uuid not null
);

create table public.fehler_log (
  id bigint default nextval('fehler_log_id_seq'::regclass) not null,
  zeit timestamp with time zone default now() not null,
  meldung text not null,
  stack text default ''::text not null,
  seite text default ''::text not null,
  version text default ''::text not null,
  geraet text default ''::text not null,
  profile_id uuid
);

create table public.kalender_token (
  profile_id uuid not null,
  token uuid default gen_random_uuid() not null,
  created_at timestamp with time zone default now() not null
);

create table public.kasse_status (
  saison text not null,
  art text not null,
  name text not null,
  erledigt_am timestamp with time zone default now() not null
);

create table public.liga_spieler (
  saison text not null,
  liga text not null,
  name text not null,
  club text not null,
  sp smallint default 0 not null,
  schnitt numeric(6,2),
  min integer,
  max integer,
  l3 numeric(6,2),
  h_sp smallint default 0 not null,
  h_schnitt numeric(6,2),
  h_min integer,
  h_max integer,
  h_l3 numeric(6,2),
  a_sp smallint default 0 not null,
  a_schnitt numeric(6,2),
  a_min integer,
  a_max integer,
  a_l3 numeric(6,2),
  stand timestamp with time zone default now() not null,
  platz smallint
);

create table public.liga_tabellen (
  saison text not null,
  liga text not null,
  spieltag smallint not null,
  mannschaft smallint,
  stand text default ''::text not null,
  daten jsonb not null,
  hochgeladen_von uuid,
  hochgeladen_am timestamp with time zone default now() not null
);

create table public.material (
  id bigint default nextval('material_id_seq'::regclass) not null,
  name text not null,
  bestand integer default 0 not null,
  mindest integer default 0 not null,
  ort text default ''::text not null,
  notiz text default ''::text not null,
  geaendert timestamp with time zone default now() not null,
  geaendert_von uuid
);

create table public.meldungen (
  schluessel text not null,
  am timestamp with time zone default now() not null
);

create table public.mitfahrer (
  spiel_id bigint not null,
  fahrer_id uuid not null,
  profile_id uuid not null,
  kommentar text default ''::text not null
);

create table public.mitfahrt_angebote (
  spiel_id bigint not null,
  fahrer_id uuid not null,
  plaetze smallint not null,
  hinweis text default ''::text not null
);

create table public.news (
  id bigint generated always as identity,
  titel text not null,
  text text default ''::text not null,
  erstellt_von uuid,
  created_at timestamp with time zone default now() not null,
  art text,
  geplant timestamp with time zone,
  geplant_push boolean default false not null
);

create table public.profiles (
  id uuid default gen_random_uuid() not null,
  vorname text default ''::text not null,
  nachname text default ''::text not null,
  mannschaft smallint,
  rolle text default 'spieler'::text not null,
  freigegeben boolean default false not null,
  created_at timestamp with time zone default now() not null,
  konto boolean default true not null,
  freigabe_gemeldet timestamp with time zone,
  training_fest smallint,
  eintritt date,
  amt text,
  admin boolean default false not null,
  geschlecht text,
  push_aus text[] default '{}'::text[] not null,
  bestleistung integer,
  bestleistung_info text default ''::text not null,
  einfuehrung_gesehen boolean default false not null
);

create table public.push_abos (
  endpoint text not null,
  profile_id uuid not null,
  p256dh text not null,
  auth text not null,
  created_at timestamp with time zone default now() not null
);

create table public.push_log (
  id bigint generated always as identity,
  zeit timestamp with time zone default now() not null,
  art text default ''::text not null,
  titel text default ''::text not null,
  quelle text default 'app'::text not null,
  von uuid,
  gesendet integer default 0 not null,
  entfernt integer default 0 not null,
  fehler integer default 0 not null,
  empfaenger jsonb default '{}'::jsonb not null
);

create table public.reaktionen (
  news_id bigint not null,
  profile_id uuid not null,
  emoji text not null,
  erstellt timestamp with time zone default now() not null
);

create table public.saisonwechsel (
  saison text not null,
  punkt text not null,
  erledigt_von uuid,
  erledigt_am timestamp with time zone default now() not null
);

create table public.sicherungen (
  id bigint generated always as identity,
  am timestamp with time zone default now() not null,
  daten jsonb not null,
  groesse integer not null
);

create table public.spielberichte (
  id bigint generated always as identity,
  ks_spiel_id text not null,
  datum date not null,
  spieltag smallint not null,
  liga text default ''::text not null,
  mannschaft smallint,
  heim boolean not null,
  gegner text default ''::text not null,
  hochgeladen_von uuid,
  created_at timestamp with time zone default now() not null,
  holz_wir integer,
  holz_gegner integer,
  sp_wir numeric(4,1),
  sp_gegner numeric(4,1),
  mp_wir numeric(4,1),
  mp_gegner numeric(4,1),
  tp_wir smallint,
  tp_gegner smallint,
  hinweis text default ''::text not null
);

create table public.spiele (
  id bigint generated always as identity,
  spieltag smallint not null,
  anpfiff timestamp with time zone,
  mannschaft smallint not null,
  heim boolean not null,
  gegner text not null,
  spielort_id bigint,
  hinweis text default ''::text not null
);

create table public.spielorte (
  id bigint generated always as identity,
  name text not null,
  adresse text default ''::text not null,
  km_einfach numeric(6,1) default 0 not null,
  minuten_einfach integer default 0 not null,
  heim boolean default false not null,
  telefon text default ''::text not null,
  lat double precision,
  lon double precision
);

create table public.termin_antworten (
  termin_id bigint not null,
  profile_id uuid not null,
  status text not null,
  personen smallint default 1 not null,
  kommentar text default ''::text not null,
  geaendert timestamp with time zone default now() not null
);

create table public.termine (
  id bigint generated always as identity,
  titel text not null,
  beginn timestamp with time zone not null,
  ort text default ''::text not null,
  beschreibung text default ''::text not null,
  zusage_bis date,
  erstellt_von uuid,
  erstellt_am timestamp with time zone default now() not null,
  ende timestamp with time zone,
  erinnerung_am timestamp with time zone,
  erinnert_am timestamp with time zone
);

create table public.tipps (
  spiel_id bigint not null,
  profile_id uuid default auth.uid() not null,
  wir numeric(3,1) not null,
  gegner numeric(3,1) not null,
  geaendert timestamp with time zone default now() not null
);

create table public.training (
  id bigint generated always as identity,
  datum date default aktueller_trainingstag() not null,
  uhrzeit smallint not null,
  profile_id uuid not null,
  created_at timestamp with time zone default now() not null
);

create table public.training_ergebnisse (
  id bigint generated always as identity,
  datum date not null,
  profile_id uuid not null,
  wurf smallint default 120 not null,
  volle integer,
  abr integer,
  fw integer,
  ges integer not null,
  created_at timestamp with time zone default now() not null
);

create table public.training_fest_lauf (
  datum date not null,
  am timestamp with time zone default now() not null
);

create table public.training_tage (
  regeltag date not null,
  datum date,
  ausfall boolean default false not null,
  hinweis text default ''::text not null,
  geaendert_von uuid,
  geaendert_am timestamp with time zone default now() not null
);

create table public.umfrage_stimmen (
  umfrage_id bigint not null,
  profile_id uuid not null,
  option smallint not null
);

create table public.umfragen (
  id bigint generated always as identity,
  frage text not null,
  optionen text[] not null,
  mehrfach boolean default false not null,
  ende timestamp with time zone,
  erstellt_von uuid,
  created_at timestamp with time zone default now() not null
);

create table public.vereins_historie (
  saison text not null,
  name text not null,
  platz integer,
  sp integer default 0 not null,
  schnitt numeric(6,2),
  min integer,
  max integer,
  h_sp integer default 0 not null,
  h_schnitt numeric(6,2),
  h_min integer,
  h_max integer,
  a_sp integer default 0 not null,
  a_schnitt numeric(6,2),
  a_min integer,
  a_max integer
);

create table public.verfuegbarkeit (
  saison text not null,
  spieltag smallint not null,
  profile_id uuid not null,
  status text not null,
  notiz text default ''::text not null,
  geaendert timestamp with time zone default now() not null,
  abwesenheit_id bigint,
  nur_tag date
);

create table public.verkehr (
  spiel_id bigint not null,
  minuten integer not null,
  stand timestamp with time zone default now() not null
);
alter sequence public.abwesenheiten_id_seq owned by public.abwesenheiten.id;
alter sequence public.aufgaben_id_seq owned by public.aufgaben.id;
alter sequence public.fehler_log_id_seq owned by public.fehler_log.id;
alter sequence public.material_id_seq owned by public.material.id;

-- ========== Primärschlüssel ==========
alter table public.absage_gruende add constraint absage_gruende_pkey PRIMARY KEY (saison, spieltag, profile_id);
alter table public.abwesenheit_gruende add constraint abwesenheit_gruende_pkey PRIMARY KEY (abwesenheit_id);
alter table public.abwesenheiten add constraint abwesenheiten_pkey PRIMARY KEY (id);
alter table public.aenderungen add constraint aenderungen_pkey PRIMARY KEY (id);
alter table public.app_nutzung add constraint app_nutzung_pkey PRIMARY KEY (profile_id);
alter table public.aufgaben add constraint aufgaben_pkey PRIMARY KEY (id);
alter table public.aufstellung add constraint aufstellung_pkey PRIMARY KEY (spiel_id, "position");
alter table public.automatik_lauf add constraint automatik_lauf_pkey PRIMARY KEY (typ);
alter table public.einsaetze add constraint einsaetze_pkey PRIMARY KEY (id);
alter table public.einsatz_personen add constraint einsatz_personen_pkey PRIMARY KEY (id);
alter table public.einsatz_vorlagen add constraint einsatz_vorlagen_pkey PRIMARY KEY (id);
alter table public.einstellungen add constraint einstellungen_pkey PRIMARY KEY (schluessel);
alter table public.ergebnisse add constraint ergebnisse_pkey PRIMARY KEY (id);
alter table public.fahrten add constraint fahrten_pkey PRIMARY KEY (spiel_id, profile_id);
alter table public.fehler_log add constraint fehler_log_pkey PRIMARY KEY (id);
alter table public.kalender_token add constraint kalender_token_pkey PRIMARY KEY (profile_id);
alter table public.kasse_status add constraint kasse_status_pkey PRIMARY KEY (saison, art, name);
alter table public.liga_spieler add constraint liga_spieler_pkey PRIMARY KEY (saison, liga, name, club);
alter table public.liga_tabellen add constraint liga_tabellen_pkey PRIMARY KEY (saison, liga, spieltag);
alter table public.material add constraint material_pkey PRIMARY KEY (id);
alter table public.meldungen add constraint meldungen_pkey PRIMARY KEY (schluessel);
alter table public.mitfahrer add constraint mitfahrer_pkey PRIMARY KEY (spiel_id, profile_id);
alter table public.mitfahrt_angebote add constraint mitfahrt_angebote_pkey PRIMARY KEY (spiel_id, fahrer_id);
alter table public.news add constraint news_pkey PRIMARY KEY (id);
alter table public.profiles add constraint profiles_pkey PRIMARY KEY (id);
alter table public.push_abos add constraint push_abos_pkey PRIMARY KEY (endpoint);
alter table public.push_log add constraint push_log_pkey PRIMARY KEY (id);
alter table public.reaktionen add constraint reaktionen_pkey PRIMARY KEY (news_id, profile_id, emoji);
alter table public.saisonwechsel add constraint saisonwechsel_pkey PRIMARY KEY (saison, punkt);
alter table public.sicherungen add constraint sicherungen_pkey PRIMARY KEY (id);
alter table public.spielberichte add constraint spielberichte_pkey PRIMARY KEY (id);
alter table public.spiele add constraint spiele_pkey PRIMARY KEY (id);
alter table public.spielorte add constraint spielorte_pkey PRIMARY KEY (id);
alter table public.termin_antworten add constraint termin_antworten_pkey PRIMARY KEY (termin_id, profile_id);
alter table public.termine add constraint termine_pkey PRIMARY KEY (id);
alter table public.tipps add constraint tipps_pkey PRIMARY KEY (spiel_id, profile_id);
alter table public.training add constraint training_pkey PRIMARY KEY (id);
alter table public.training_ergebnisse add constraint training_ergebnisse_pkey PRIMARY KEY (id);
alter table public.training_fest_lauf add constraint training_fest_lauf_pkey PRIMARY KEY (datum);
alter table public.training_tage add constraint training_tage_pkey PRIMARY KEY (regeltag);
alter table public.umfrage_stimmen add constraint umfrage_stimmen_pkey PRIMARY KEY (umfrage_id, profile_id, option);
alter table public.umfragen add constraint umfragen_pkey PRIMARY KEY (id);
alter table public.vereins_historie add constraint vereins_historie_pkey PRIMARY KEY (saison, name);
alter table public.verfuegbarkeit add constraint verfuegbarkeit_pkey PRIMARY KEY (saison, spieltag, profile_id);
alter table public.verkehr add constraint verkehr_pkey PRIMARY KEY (spiel_id);

-- ========== Eindeutigkeit ==========
alter table public.aufstellung add constraint aufstellung_spiel_id_profile_id_key UNIQUE (spiel_id, profile_id);
alter table public.einsatz_vorlagen add constraint einsatz_vorlagen_name_key UNIQUE (name);
alter table public.kalender_token add constraint kalender_token_token_key UNIQUE (token);
alter table public.spielberichte add constraint spielberichte_ks_spiel_id_key UNIQUE (ks_spiel_id);
alter table public.spielorte add constraint spielorte_name_key UNIQUE (name);
alter table public.training add constraint training_datum_uhrzeit_profile_id_key UNIQUE (datum, uhrzeit, profile_id);

-- ========== Prüfungen ==========
alter table public.absage_gruende add constraint absage_gruende_grund_check CHECK (((length(btrim(grund)) >= 2) AND (length(btrim(grund)) <= 120)));
alter table public.abwesenheit_gruende add constraint abwesenheit_gruende_grund_check CHECK (((length(btrim(grund)) >= 2) AND (length(btrim(grund)) <= 60)));
alter table public.abwesenheiten add constraint abwesenheiten_check CHECK ((bis >= von));
alter table public.aufgaben add constraint aufgaben_titel_check CHECK (((length(titel) >= 1) AND (length(titel) <= 150)));
alter table public.aufstellung add constraint aufstellung_notiz_check CHECK ((length(notiz) <= 60));
alter table public.aufstellung add constraint aufstellung_position_check CHECK ((("position" >= 1) AND ("position" <= 7)));
alter table public.einsatz_personen add constraint einsatz_person_oder_name CHECK (((profile_id IS NOT NULL) OR (name_frei <> ''::text)));
alter table public.fehler_log add constraint fehler_log_geraet_check CHECK ((length(geraet) <= 200));
alter table public.fehler_log add constraint fehler_log_meldung_check CHECK ((length(meldung) <= 300));
alter table public.fehler_log add constraint fehler_log_seite_check CHECK ((length(seite) <= 80));
alter table public.fehler_log add constraint fehler_log_stack_check CHECK ((length(stack) <= 1500));
alter table public.fehler_log add constraint fehler_log_version_check CHECK ((length(version) <= 10));
alter table public.kasse_status add constraint kasse_status_art_check CHECK ((art = ANY (ARRAY['fehlwurf'::text, 'fahrgeld'::text, 'fahrgeld_hin'::text, 'fahrgeld_rueck'::text])));
alter table public.liga_tabellen add constraint liga_tabellen_mannschaft_check CHECK ((mannschaft = ANY (ARRAY[1, 2, 3])));
alter table public.material add constraint material_bestand_check CHECK ((bestand >= 0));
alter table public.material add constraint material_mindest_check CHECK ((mindest >= 0));
alter table public.material add constraint material_name_check CHECK (((length(name) >= 1) AND (length(name) <= 80)));
alter table public.mitfahrer add constraint mitfahrer_kommentar_check CHECK ((length(kommentar) <= 120));
alter table public.mitfahrt_angebote add constraint mitfahrt_angebote_plaetze_check CHECK (((plaetze >= 1) AND (plaetze <= 8)));
alter table public.profiles add constraint profiles_amt_check CHECK ((amt = ANY (ARRAY['vorstand1'::text, 'vorstand2'::text, 'sportwart1'::text, 'sportwart2'::text, 'kassierer'::text, 'schriftfuehrer'::text, 'eventmanager'::text, 'kassenpruefer1'::text, 'kassenpruefer2'::text])));
alter table public.profiles add constraint profiles_bestleistung_check CHECK (((bestleistung >= 1) AND (bestleistung <= 999)));
alter table public.profiles add constraint profiles_geschlecht_check CHECK ((geschlecht = ANY (ARRAY['m'::text, 'w'::text])));
alter table public.profiles add constraint profiles_mannschaft_check CHECK ((mannschaft = ANY (ARRAY[1, 2, 3])));
alter table public.profiles add constraint profiles_rolle_check CHECK ((rolle = ANY (ARRAY['spieler'::text, 'passiv'::text, 'vorstand'::text])));
alter table public.profiles add constraint profiles_training_fest_check CHECK (((training_fest >= 8) AND (training_fest <= 21)));
alter table public.reaktionen add constraint reaktionen_emoji_check CHECK ((emoji = ANY (ARRAY['👍'::text, '🎉'::text, '💪'::text, '😂'::text])));
alter table public.spielberichte add constraint spielberichte_mannschaft_check CHECK ((mannschaft = ANY (ARRAY[1, 2, 3])));
alter table public.spiele add constraint spiele_mannschaft_check CHECK ((mannschaft = ANY (ARRAY[1, 2, 3])));
alter table public.termin_antworten add constraint termin_antworten_kommentar_check CHECK ((length(kommentar) <= 120));
alter table public.termin_antworten add constraint termin_antworten_personen_check CHECK (((personen >= 1) AND (personen <= 10)));
alter table public.termin_antworten add constraint termin_antworten_status_check CHECK ((status = ANY (ARRAY['ja'::text, 'nein'::text, 'vielleicht'::text])));
alter table public.termine add constraint termine_ende_nach_beginn CHECK (((ende IS NULL) OR (ende >= beginn)));
alter table public.termine add constraint termine_titel_check CHECK (((length(titel) >= 1) AND (length(titel) <= 120)));
alter table public.tipps add constraint tipps_gegner_check CHECK (((gegner >= (0)::numeric) AND (gegner <= (8)::numeric)));
alter table public.tipps add constraint tipps_wir_check CHECK (((wir >= (0)::numeric) AND (wir <= (8)::numeric)));
alter table public.training add constraint training_uhrzeit_check CHECK (((uhrzeit >= 8) AND (uhrzeit <= 21)));
alter table public.training_ergebnisse add constraint training_ergebnisse_abr_check CHECK ((abr >= 0));
alter table public.training_ergebnisse add constraint training_ergebnisse_fw_check CHECK ((fw >= 0));
alter table public.training_ergebnisse add constraint training_ergebnisse_volle_check CHECK ((volle >= 0));
alter table public.training_ergebnisse add constraint training_ergebnisse_wurf_check CHECK (((wurf >= 10) AND (wurf <= 400)));
alter table public.training_ergebnisse add constraint training_ges_pos CHECK ((ges >= 0));
alter table public.training_tage add constraint training_tage_check CHECK (((datum >= (regeltag - 1)) AND (datum <= (regeltag + 4))));
alter table public.training_tage add constraint training_tage_check1 CHECK ((ausfall OR (datum IS NOT NULL)));
alter table public.training_tage add constraint training_tage_regeltag_check CHECK ((EXTRACT(isodow FROM regeltag) = (2)::numeric));
alter table public.verfuegbarkeit add constraint verfuegbarkeit_status_check CHECK ((status = ANY (ARRAY['ja'::text, 'nein'::text])));

-- ========== Fremdschlüssel ==========
alter table public.absage_gruende add constraint absage_gruende_profile_id_fkey FOREIGN KEY (profile_id) REFERENCES profiles(id) ON UPDATE CASCADE ON DELETE CASCADE;
alter table public.abwesenheit_gruende add constraint abwesenheit_gruende_abwesenheit_id_fkey FOREIGN KEY (abwesenheit_id) REFERENCES abwesenheiten(id) ON DELETE CASCADE;
alter table public.abwesenheiten add constraint abwesenheiten_erstellt_von_fkey FOREIGN KEY (erstellt_von) REFERENCES profiles(id) ON UPDATE CASCADE ON DELETE SET NULL;
alter table public.abwesenheiten add constraint abwesenheiten_profile_id_fkey FOREIGN KEY (profile_id) REFERENCES profiles(id) ON UPDATE CASCADE ON DELETE CASCADE;
alter table public.aenderungen add constraint aenderungen_wer_fkey FOREIGN KEY (wer) REFERENCES profiles(id) ON UPDATE CASCADE ON DELETE SET NULL;
alter table public.app_nutzung add constraint app_nutzung_profile_id_fkey FOREIGN KEY (profile_id) REFERENCES profiles(id) ON UPDATE CASCADE ON DELETE CASCADE;
alter table public.aufgaben add constraint aufgaben_erstellt_von_fkey FOREIGN KEY (erstellt_von) REFERENCES profiles(id) ON UPDATE CASCADE ON DELETE SET NULL;
alter table public.aufgaben add constraint aufgaben_zustaendig_fkey FOREIGN KEY (zustaendig) REFERENCES profiles(id) ON UPDATE CASCADE ON DELETE SET NULL;
alter table public.aufstellung add constraint aufstellung_profile_id_fkey FOREIGN KEY (profile_id) REFERENCES profiles(id) ON UPDATE CASCADE ON DELETE CASCADE;
alter table public.aufstellung add constraint aufstellung_spiel_id_fkey FOREIGN KEY (spiel_id) REFERENCES spiele(id) ON DELETE CASCADE;
alter table public.einsatz_personen add constraint einsatz_personen_einsatz_id_fkey FOREIGN KEY (einsatz_id) REFERENCES einsaetze(id) ON DELETE CASCADE;
alter table public.einsatz_personen add constraint einsatz_personen_profile_id_fkey FOREIGN KEY (profile_id) REFERENCES profiles(id) ON UPDATE CASCADE ON DELETE CASCADE;
alter table public.einstellungen add constraint einstellungen_geaendert_von_fkey FOREIGN KEY (geaendert_von) REFERENCES profiles(id) ON UPDATE CASCADE ON DELETE SET NULL;
alter table public.ergebnisse add constraint ergebnisse_bericht_id_fkey FOREIGN KEY (bericht_id) REFERENCES spielberichte(id) ON DELETE CASCADE;
alter table public.fahrten add constraint fahrten_profile_id_fkey FOREIGN KEY (profile_id) REFERENCES profiles(id) ON UPDATE CASCADE ON DELETE CASCADE;
alter table public.fahrten add constraint fahrten_spiel_id_fkey FOREIGN KEY (spiel_id) REFERENCES spiele(id) ON DELETE CASCADE;
alter table public.fehler_log add constraint fehler_log_profile_id_fkey FOREIGN KEY (profile_id) REFERENCES profiles(id) ON UPDATE CASCADE ON DELETE SET NULL;
alter table public.kalender_token add constraint kalender_token_profile_id_fkey FOREIGN KEY (profile_id) REFERENCES profiles(id) ON UPDATE CASCADE ON DELETE CASCADE;
alter table public.liga_tabellen add constraint liga_tabellen_hochgeladen_von_fkey FOREIGN KEY (hochgeladen_von) REFERENCES profiles(id) ON UPDATE CASCADE ON DELETE SET NULL;
alter table public.material add constraint material_geaendert_von_fkey FOREIGN KEY (geaendert_von) REFERENCES profiles(id) ON UPDATE CASCADE ON DELETE SET NULL;
alter table public.mitfahrer add constraint mitfahrer_profile_id_fkey FOREIGN KEY (profile_id) REFERENCES profiles(id) ON UPDATE CASCADE ON DELETE CASCADE;
alter table public.mitfahrer add constraint mitfahrer_spiel_id_fahrer_id_fkey FOREIGN KEY (spiel_id, fahrer_id) REFERENCES mitfahrt_angebote(spiel_id, fahrer_id) ON UPDATE CASCADE ON DELETE CASCADE;
alter table public.mitfahrt_angebote add constraint mitfahrt_angebote_fahrer_id_fkey FOREIGN KEY (fahrer_id) REFERENCES profiles(id) ON UPDATE CASCADE ON DELETE CASCADE;
alter table public.mitfahrt_angebote add constraint mitfahrt_angebote_spiel_id_fkey FOREIGN KEY (spiel_id) REFERENCES spiele(id) ON DELETE CASCADE;
alter table public.news add constraint news_erstellt_von_fkey FOREIGN KEY (erstellt_von) REFERENCES profiles(id) ON UPDATE CASCADE ON DELETE SET NULL;
alter table public.push_abos add constraint push_abos_profile_id_fkey FOREIGN KEY (profile_id) REFERENCES profiles(id) ON UPDATE CASCADE ON DELETE CASCADE;
alter table public.push_log add constraint push_log_von_fkey FOREIGN KEY (von) REFERENCES profiles(id) ON UPDATE CASCADE ON DELETE SET NULL;
alter table public.reaktionen add constraint reaktionen_news_id_fkey FOREIGN KEY (news_id) REFERENCES news(id) ON DELETE CASCADE;
alter table public.reaktionen add constraint reaktionen_profile_id_fkey FOREIGN KEY (profile_id) REFERENCES profiles(id) ON UPDATE CASCADE ON DELETE CASCADE;
alter table public.saisonwechsel add constraint saisonwechsel_erledigt_von_fkey FOREIGN KEY (erledigt_von) REFERENCES profiles(id) ON UPDATE CASCADE ON DELETE SET NULL;
alter table public.spielberichte add constraint spielberichte_hochgeladen_von_fkey FOREIGN KEY (hochgeladen_von) REFERENCES profiles(id) ON UPDATE CASCADE ON DELETE SET NULL;
alter table public.spiele add constraint spiele_spielort_id_fkey FOREIGN KEY (spielort_id) REFERENCES spielorte(id);
alter table public.termin_antworten add constraint termin_antworten_profile_id_fkey FOREIGN KEY (profile_id) REFERENCES profiles(id) ON UPDATE CASCADE ON DELETE CASCADE;
alter table public.termin_antworten add constraint termin_antworten_termin_id_fkey FOREIGN KEY (termin_id) REFERENCES termine(id) ON DELETE CASCADE;
alter table public.termine add constraint termine_erstellt_von_fkey FOREIGN KEY (erstellt_von) REFERENCES profiles(id) ON UPDATE CASCADE ON DELETE SET NULL;
alter table public.tipps add constraint tipps_profile_id_fkey FOREIGN KEY (profile_id) REFERENCES profiles(id) ON UPDATE CASCADE ON DELETE CASCADE;
alter table public.tipps add constraint tipps_spiel_id_fkey FOREIGN KEY (spiel_id) REFERENCES spiele(id) ON DELETE CASCADE;
alter table public.training add constraint training_profile_id_fkey FOREIGN KEY (profile_id) REFERENCES profiles(id) ON UPDATE CASCADE ON DELETE CASCADE;
alter table public.training_ergebnisse add constraint training_ergebnisse_profile_id_fkey FOREIGN KEY (profile_id) REFERENCES profiles(id) ON UPDATE CASCADE ON DELETE CASCADE;
alter table public.training_tage add constraint training_tage_geaendert_von_fkey FOREIGN KEY (geaendert_von) REFERENCES profiles(id) ON UPDATE CASCADE ON DELETE SET NULL;
alter table public.umfrage_stimmen add constraint umfrage_stimmen_profile_id_fkey FOREIGN KEY (profile_id) REFERENCES profiles(id) ON UPDATE CASCADE ON DELETE CASCADE;
alter table public.umfrage_stimmen add constraint umfrage_stimmen_umfrage_id_fkey FOREIGN KEY (umfrage_id) REFERENCES umfragen(id) ON DELETE CASCADE;
alter table public.umfragen add constraint umfragen_erstellt_von_fkey FOREIGN KEY (erstellt_von) REFERENCES profiles(id) ON UPDATE CASCADE ON DELETE SET NULL;
alter table public.verfuegbarkeit add constraint verfuegbarkeit_abwesenheit_id_fkey FOREIGN KEY (abwesenheit_id) REFERENCES abwesenheiten(id) ON DELETE CASCADE;
alter table public.verfuegbarkeit add constraint verfuegbarkeit_profile_id_fkey FOREIGN KEY (profile_id) REFERENCES profiles(id) ON UPDATE CASCADE ON DELETE CASCADE;
alter table public.verkehr add constraint verkehr_spiel_id_fkey FOREIGN KEY (spiel_id) REFERENCES spiele(id) ON DELETE CASCADE;

-- ========== Weitere Indizes ==========
CREATE INDEX absage_gruende_profil_idx ON public.absage_gruende USING btree (profile_id);
CREATE INDEX abwesenheiten_erstellt_von_fkey_idx ON public.abwesenheiten USING btree (erstellt_von);
CREATE INDEX abwesenheiten_profile_id_fkey_idx ON public.abwesenheiten USING btree (profile_id);
CREATE INDEX aenderungen_wer_idx ON public.aenderungen USING btree (wer);
CREATE INDEX aenderungen_zeit_idx ON public.aenderungen USING btree (zeit DESC);
CREATE INDEX aufgaben_erstellt_von_idx ON public.aufgaben USING btree (erstellt_von);
CREATE INDEX aufgaben_zustaendig_idx ON public.aufgaben USING btree (zustaendig);
CREATE INDEX aufstellung_profile_id_fkey_idx ON public.aufstellung USING btree (profile_id);
CREATE UNIQUE INDEX einsatz_personen_einmal ON public.einsatz_personen USING btree (einsatz_id, profile_id) WHERE (profile_id IS NOT NULL);
CREATE INDEX einsatz_personen_profile_id_fkey_idx ON public.einsatz_personen USING btree (profile_id);
CREATE INDEX einstellungen_geaendert_von_idx ON public.einstellungen USING btree (geaendert_von);
CREATE INDEX ergebnisse_bericht_id_fkey_idx ON public.ergebnisse USING btree (bericht_id);
CREATE INDEX fahrten_profile_id_fkey_idx ON public.fahrten USING btree (profile_id);
CREATE INDEX fehler_log_profil_idx ON public.fehler_log USING btree (profile_id);
CREATE INDEX fehler_log_zeit_idx ON public.fehler_log USING btree (zeit DESC);
CREATE INDEX liga_tabellen_hochgeladen_von_fkey_idx ON public.liga_tabellen USING btree (hochgeladen_von);
CREATE INDEX material_geaendert_von_idx ON public.material USING btree (geaendert_von);
CREATE INDEX mitfahrer_profile_id_fkey_idx ON public.mitfahrer USING btree (profile_id);
CREATE INDEX mitfahrer_spiel_id_fahrer_id_fkey_idx ON public.mitfahrer USING btree (spiel_id, fahrer_id);
CREATE INDEX mitfahrt_angebote_fahrer_id_fkey_idx ON public.mitfahrt_angebote USING btree (fahrer_id);
CREATE INDEX news_erstellt_von_fkey_idx ON public.news USING btree (erstellt_von);
CREATE UNIQUE INDEX profiles_amt_einmal ON public.profiles USING btree (amt) WHERE (amt IS NOT NULL);
CREATE INDEX push_abos_profile_id_fkey_idx ON public.push_abos USING btree (profile_id);
CREATE INDEX push_log_von_idx ON public.push_log USING btree (von);
CREATE INDEX push_log_zeit_idx ON public.push_log USING btree (zeit DESC);
CREATE INDEX reaktionen_profile_idx ON public.reaktionen USING btree (profile_id);
CREATE INDEX saisonwechsel_von_idx ON public.saisonwechsel USING btree (erledigt_von);
CREATE INDEX spielberichte_hochgeladen_von_fkey_idx ON public.spielberichte USING btree (hochgeladen_von);
CREATE INDEX spiele_spielort_id_fkey_idx ON public.spiele USING btree (spielort_id);
CREATE INDEX termin_antworten_profile_id_fkey_idx ON public.termin_antworten USING btree (profile_id);
CREATE INDEX termine_erstellt_von_fkey_idx ON public.termine USING btree (erstellt_von);
CREATE INDEX tipps_profile_id_fkey_idx ON public.tipps USING btree (profile_id);
CREATE INDEX training_ergebnisse_profile_id_fkey_idx ON public.training_ergebnisse USING btree (profile_id);
CREATE INDEX training_profile_id_fkey_idx ON public.training USING btree (profile_id);
CREATE INDEX training_tage_geaendert_von_fkey_idx ON public.training_tage USING btree (geaendert_von);
CREATE INDEX umfrage_stimmen_profile_id_fkey_idx ON public.umfrage_stimmen USING btree (profile_id);
CREATE INDEX umfragen_erstellt_von_fkey_idx ON public.umfragen USING btree (erstellt_von);
CREATE INDEX verfuegbarkeit_abwesenheit_id_fkey_idx ON public.verfuegbarkeit USING btree (abwesenheit_id);
CREATE INDEX verfuegbarkeit_profile_id_fkey_idx ON public.verfuegbarkeit USING btree (profile_id);

-- ========== Row Level Security ==========
alter table public.absage_gruende enable row level security;
alter table public.abwesenheit_gruende enable row level security;
alter table public.abwesenheiten enable row level security;
alter table public.aenderungen enable row level security;
alter table public.app_nutzung enable row level security;
alter table public.aufgaben enable row level security;
alter table public.aufstellung enable row level security;
alter table public.automatik_lauf enable row level security;
alter table public.einsaetze enable row level security;
alter table public.einsatz_personen enable row level security;
alter table public.einsatz_vorlagen enable row level security;
alter table public.einstellungen enable row level security;
alter table public.ergebnisse enable row level security;
alter table public.fahrten enable row level security;
alter table public.fehler_log enable row level security;
alter table public.kalender_token enable row level security;
alter table public.kasse_status enable row level security;
alter table public.liga_spieler enable row level security;
alter table public.liga_tabellen enable row level security;
alter table public.material enable row level security;
alter table public.meldungen enable row level security;
alter table public.mitfahrer enable row level security;
alter table public.mitfahrt_angebote enable row level security;
alter table public.news enable row level security;
alter table public.profiles enable row level security;
alter table public.push_abos enable row level security;
alter table public.push_log enable row level security;
alter table public.reaktionen enable row level security;
alter table public.saisonwechsel enable row level security;
alter table public.sicherungen enable row level security;
alter table public.spielberichte enable row level security;
alter table public.spiele enable row level security;
alter table public.spielorte enable row level security;
alter table public.termin_antworten enable row level security;
alter table public.termine enable row level security;
alter table public.tipps enable row level security;
alter table public.training enable row level security;
alter table public.training_ergebnisse enable row level security;
alter table public.training_fest_lauf enable row level security;
alter table public.training_tage enable row level security;
alter table public.umfrage_stimmen enable row level security;
alter table public.umfragen enable row level security;
alter table public.vereins_historie enable row level security;
alter table public.verfuegbarkeit enable row level security;
alter table public.verkehr enable row level security;

-- ========== Tabellenrechte (wie live; Supabase vergibt in neuen Projekten andere Vorgaben) ==========
revoke all on table public.absage_gruende from public, anon, authenticated, service_role;
grant truncate, references, trigger, maintain on table public.absage_gruende to anon;
grant select, truncate, references, trigger, maintain on table public.absage_gruende to authenticated;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public.absage_gruende to service_role;
revoke all on table public.abwesenheit_gruende from public, anon, authenticated, service_role;
grant truncate, references, trigger, maintain on table public.abwesenheit_gruende to anon;
grant select, truncate, references, trigger, maintain on table public.abwesenheit_gruende to authenticated;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public.abwesenheit_gruende to service_role;
revoke all on table public.abwesenheiten from public, anon, authenticated, service_role;
grant truncate, references, trigger, maintain on table public.abwesenheiten to anon;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public.abwesenheiten to authenticated;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public.abwesenheiten to service_role;
revoke all on table public.aenderungen from public, anon, authenticated, service_role;
grant select on table public.aenderungen to authenticated;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public.aenderungen to service_role;
revoke all on table public.app_nutzung from public, anon, authenticated, service_role;
grant select on table public.app_nutzung to authenticated;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public.app_nutzung to service_role;
revoke all on table public.aufgaben from public, anon, authenticated, service_role;
grant truncate, references, trigger, maintain on table public.aufgaben to anon;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public.aufgaben to authenticated;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public.aufgaben to service_role;
revoke all on table public.aufstellung from public, anon, authenticated, service_role;
grant truncate, references, trigger, maintain on table public.aufstellung to anon;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public.aufstellung to authenticated;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public.aufstellung to service_role;
revoke all on table public.automatik_lauf from public, anon, authenticated, service_role;
grant select on table public.automatik_lauf to authenticated;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public.automatik_lauf to service_role;
revoke all on table public.einsaetze from public, anon, authenticated, service_role;
grant truncate, references, trigger, maintain on table public.einsaetze to anon;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public.einsaetze to authenticated;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public.einsaetze to service_role;
revoke all on table public.einsatz_personen from public, anon, authenticated, service_role;
grant truncate, references, trigger, maintain on table public.einsatz_personen to anon;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public.einsatz_personen to authenticated;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public.einsatz_personen to service_role;
revoke all on table public.einsatz_vorlagen from public, anon, authenticated, service_role;
grant truncate, references, trigger, maintain on table public.einsatz_vorlagen to anon;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public.einsatz_vorlagen to authenticated;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public.einsatz_vorlagen to service_role;
revoke all on table public.einstellungen from public, anon, authenticated, service_role;
grant truncate, references, trigger, maintain on table public.einstellungen to anon;
grant insert, select, update, truncate, references, trigger, maintain on table public.einstellungen to authenticated;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public.einstellungen to service_role;
revoke all on table public.ergebnisse from public, anon, authenticated, service_role;
grant truncate, references, trigger, maintain on table public.ergebnisse to anon;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public.ergebnisse to authenticated;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public.ergebnisse to service_role;
revoke all on table public.fahrten from public, anon, authenticated, service_role;
grant truncate, references, trigger, maintain on table public.fahrten to anon;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public.fahrten to authenticated;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public.fahrten to service_role;
revoke all on table public.fehler_log from public, anon, authenticated, service_role;
grant truncate, references, trigger, maintain on table public.fehler_log to anon;
grant insert, select, delete, truncate, references, trigger, maintain on table public.fehler_log to authenticated;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public.fehler_log to service_role;
revoke all on table public.kalender_token from public, anon, authenticated, service_role;
grant truncate, references, trigger, maintain on table public.kalender_token to anon;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public.kalender_token to authenticated;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public.kalender_token to service_role;
revoke all on table public.kasse_status from public, anon, authenticated, service_role;
grant truncate, references, trigger, maintain on table public.kasse_status to anon;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public.kasse_status to authenticated;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public.kasse_status to service_role;
revoke all on table public.liga_spieler from public, anon, authenticated, service_role;
grant truncate, references, trigger, maintain on table public.liga_spieler to anon;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public.liga_spieler to authenticated;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public.liga_spieler to service_role;
revoke all on table public.liga_tabellen from public, anon, authenticated, service_role;
grant truncate, references, trigger, maintain on table public.liga_tabellen to anon;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public.liga_tabellen to authenticated;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public.liga_tabellen to service_role;
revoke all on table public.material from public, anon, authenticated, service_role;
grant truncate, references, trigger, maintain on table public.material to anon;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public.material to authenticated;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public.material to service_role;
revoke all on table public.meldungen from public, anon, authenticated, service_role;
grant truncate, references, trigger, maintain on table public.meldungen to anon;
grant insert, select, truncate, references, trigger, maintain on table public.meldungen to authenticated;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public.meldungen to service_role;
revoke all on table public.mitfahrer from public, anon, authenticated, service_role;
grant truncate, references, trigger, maintain on table public.mitfahrer to anon;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public.mitfahrer to authenticated;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public.mitfahrer to service_role;
revoke all on table public.mitfahrt_angebote from public, anon, authenticated, service_role;
grant truncate, references, trigger, maintain on table public.mitfahrt_angebote to anon;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public.mitfahrt_angebote to authenticated;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public.mitfahrt_angebote to service_role;
revoke all on table public.news from public, anon, authenticated, service_role;
grant truncate, references, trigger, maintain on table public.news to anon;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public.news to authenticated;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public.news to service_role;
revoke all on table public.profiles from public, anon, authenticated, service_role;
grant truncate, references, trigger, maintain on table public.profiles to anon;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public.profiles to authenticated;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public.profiles to service_role;
revoke all on table public.push_abos from public, anon, authenticated, service_role;
grant truncate, references, trigger, maintain on table public.push_abos to anon;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public.push_abos to authenticated;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public.push_abos to service_role;
revoke all on table public.push_log from public, anon, authenticated, service_role;
grant select on table public.push_log to authenticated;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public.push_log to service_role;
revoke all on table public.reaktionen from public, anon, authenticated, service_role;
grant truncate, references, trigger, maintain on table public.reaktionen to anon;
grant insert, select, delete, truncate, references, trigger, maintain on table public.reaktionen to authenticated;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public.reaktionen to service_role;
revoke all on table public.saisonwechsel from public, anon, authenticated, service_role;
grant truncate, references, trigger, maintain on table public.saisonwechsel to anon;
grant insert, select, delete, truncate, references, trigger, maintain on table public.saisonwechsel to authenticated;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public.saisonwechsel to service_role;
revoke all on table public.sicherungen from public, anon, authenticated, service_role;
grant truncate, references, trigger, maintain on table public.sicherungen to anon;
grant select, truncate, references, trigger, maintain on table public.sicherungen to authenticated;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public.sicherungen to service_role;
revoke all on table public.spielberichte from public, anon, authenticated, service_role;
grant truncate, references, trigger, maintain on table public.spielberichte to anon;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public.spielberichte to authenticated;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public.spielberichte to service_role;
revoke all on table public.spiele from public, anon, authenticated, service_role;
grant truncate, references, trigger, maintain on table public.spiele to anon;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public.spiele to authenticated;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public.spiele to service_role;
revoke all on table public.spielorte from public, anon, authenticated, service_role;
grant truncate, references, trigger, maintain on table public.spielorte to anon;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public.spielorte to authenticated;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public.spielorte to service_role;
revoke all on table public.termin_antworten from public, anon, authenticated, service_role;
grant truncate, references, trigger, maintain on table public.termin_antworten to anon;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public.termin_antworten to authenticated;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public.termin_antworten to service_role;
revoke all on table public.termine from public, anon, authenticated, service_role;
grant truncate, references, trigger, maintain on table public.termine to anon;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public.termine to authenticated;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public.termine to service_role;
revoke all on table public.tipps from public, anon, authenticated, service_role;
grant truncate, references, trigger, maintain on table public.tipps to anon;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public.tipps to authenticated;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public.tipps to service_role;
revoke all on table public.training from public, anon, authenticated, service_role;
grant truncate, references, trigger, maintain on table public.training to anon;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public.training to authenticated;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public.training to service_role;
revoke all on table public.training_ergebnisse from public, anon, authenticated, service_role;
grant truncate, references, trigger, maintain on table public.training_ergebnisse to anon;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public.training_ergebnisse to authenticated;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public.training_ergebnisse to service_role;
revoke all on table public.training_fest_lauf from public, anon, authenticated, service_role;
grant truncate, references, trigger, maintain on table public.training_fest_lauf to anon;
grant select, truncate, references, trigger, maintain on table public.training_fest_lauf to authenticated;
grant truncate, references, trigger, maintain on table public.training_fest_lauf to service_role;
revoke all on table public.training_tage from public, anon, authenticated, service_role;
grant select, truncate, references, trigger, maintain on table public.training_tage to authenticated;
grant truncate, references, trigger, maintain on table public.training_tage to service_role;
revoke all on table public.umfrage_stimmen from public, anon, authenticated, service_role;
grant truncate, references, trigger, maintain on table public.umfrage_stimmen to anon;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public.umfrage_stimmen to authenticated;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public.umfrage_stimmen to service_role;
revoke all on table public.umfragen from public, anon, authenticated, service_role;
grant truncate, references, trigger, maintain on table public.umfragen to anon;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public.umfragen to authenticated;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public.umfragen to service_role;
revoke all on table public.vereins_historie from public, anon, authenticated, service_role;
grant truncate, references, trigger, maintain on table public.vereins_historie to anon;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public.vereins_historie to authenticated;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public.vereins_historie to service_role;
revoke all on table public.verfuegbarkeit from public, anon, authenticated, service_role;
grant truncate, references, trigger, maintain on table public.verfuegbarkeit to anon;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public.verfuegbarkeit to authenticated;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public.verfuegbarkeit to service_role;
revoke all on table public.verkehr from public, anon, authenticated, service_role;
grant select on table public.verkehr to authenticated;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public.verkehr to service_role;
revoke all on sequence public.abwesenheiten_id_seq from public, anon, authenticated, service_role;
grant select, usage on sequence public.abwesenheiten_id_seq to authenticated;
revoke all on sequence public.aenderungen_id_seq from public, anon, authenticated, service_role;
revoke all on sequence public.aufgaben_id_seq from public, anon, authenticated, service_role;
grant select, usage on sequence public.aufgaben_id_seq to authenticated;
revoke all on sequence public.einsaetze_id_seq from public, anon, authenticated, service_role;
grant select, usage on sequence public.einsaetze_id_seq to authenticated;
grant select, usage on sequence public.einsaetze_id_seq to service_role;
revoke all on sequence public.einsatz_personen_id_seq from public, anon, authenticated, service_role;
grant select, usage on sequence public.einsatz_personen_id_seq to authenticated;
grant select, usage on sequence public.einsatz_personen_id_seq to service_role;
revoke all on sequence public.einsatz_vorlagen_id_seq from public, anon, authenticated, service_role;
grant select, usage on sequence public.einsatz_vorlagen_id_seq to authenticated;
grant select, usage on sequence public.einsatz_vorlagen_id_seq to service_role;
revoke all on sequence public.ergebnisse_id_seq from public, anon, authenticated, service_role;
grant select, usage on sequence public.ergebnisse_id_seq to authenticated;
grant select, usage on sequence public.ergebnisse_id_seq to service_role;
revoke all on sequence public.fehler_log_id_seq from public, anon, authenticated, service_role;
grant select, usage on sequence public.fehler_log_id_seq to authenticated;
revoke all on sequence public.material_id_seq from public, anon, authenticated, service_role;
grant select, usage on sequence public.material_id_seq to authenticated;
revoke all on sequence public.news_id_seq from public, anon, authenticated, service_role;
grant select, usage on sequence public.news_id_seq to authenticated;
grant select, usage on sequence public.news_id_seq to service_role;
revoke all on sequence public.push_log_id_seq from public, anon, authenticated, service_role;
revoke all on sequence public.sicherungen_id_seq from public, anon, authenticated, service_role;
revoke all on sequence public.spielberichte_id_seq from public, anon, authenticated, service_role;
grant select, usage on sequence public.spielberichte_id_seq to authenticated;
grant select, usage on sequence public.spielberichte_id_seq to service_role;
revoke all on sequence public.spiele_id_seq from public, anon, authenticated, service_role;
grant select, usage on sequence public.spiele_id_seq to authenticated;
grant select, usage on sequence public.spiele_id_seq to service_role;
revoke all on sequence public.spielorte_id_seq from public, anon, authenticated, service_role;
grant select, usage on sequence public.spielorte_id_seq to authenticated;
grant select, usage on sequence public.spielorte_id_seq to service_role;
revoke all on sequence public.termine_id_seq from public, anon, authenticated, service_role;
revoke all on sequence public.training_ergebnisse_id_seq from public, anon, authenticated, service_role;
grant select, usage on sequence public.training_ergebnisse_id_seq to authenticated;
grant select, usage on sequence public.training_ergebnisse_id_seq to service_role;
revoke all on sequence public.training_id_seq from public, anon, authenticated, service_role;
grant select, usage on sequence public.training_id_seq to authenticated;
grant select, usage on sequence public.training_id_seq to service_role;
revoke all on sequence public.umfragen_id_seq from public, anon, authenticated, service_role;
grant select, usage on sequence public.umfragen_id_seq to authenticated;
grant select, usage on sequence public.umfragen_id_seq to service_role;

-- ========== Funktionsrechte ==========
revoke all on function public.absage_melden(saison_ text, spieltag_ smallint, pid uuid, grund_ text, tag_ date) from public, anon, authenticated, service_role;
grant execute on function public.absage_melden(saison_ text, spieltag_ smallint, pid uuid, grund_ text, tag_ date) to authenticated, service_role;
revoke all on function public.abwesenheit_eintragen(pid uuid, von_ date, bis_ date, grund_ text) from public, anon, authenticated, service_role;
grant execute on function public.abwesenheit_eintragen(pid uuid, von_ date, bis_ date, grund_ text) to authenticated;
revoke all on function public.aenderung_merken() from public, anon, authenticated, service_role;
revoke all on function public.aktueller_trainingstag() from public, anon, authenticated, service_role;
grant execute on function public.aktueller_trainingstag() to public, authenticated;
revoke all on function public.aufstellung_notiz(spiel bigint, text_ text) from public, anon, authenticated, service_role;
grant execute on function public.aufstellung_notiz(spiel bigint, text_ text) to authenticated;
revoke all on function public.aufstellung_speichern(spiel bigint, zeilen jsonb) from public, anon, authenticated, service_role;
grant execute on function public.aufstellung_speichern(spiel bigint, zeilen jsonb) to authenticated;
revoke all on function public.automatik_status() from public, anon, authenticated, service_role;
grant execute on function public.automatik_status() to authenticated;
revoke all on function public.bahn_melden(text_ text) from public, anon, authenticated, service_role;
grant execute on function public.bahn_melden(text_ text) to authenticated;
revoke all on function public.darf_aemter() from public, anon, authenticated, service_role;
grant execute on function public.darf_aemter() to authenticated, service_role;
revoke all on function public.fahrten_speichern(spiel bigint, fahrer uuid[]) from public, anon, authenticated, service_role;
grant execute on function public.fahrten_speichern(spiel bigint, fahrer uuid[]) to authenticated;
revoke all on function public.fehler_log_aufraeumen() from public, anon, authenticated, service_role;
revoke all on function public.ist_admin() from public, anon, authenticated, service_role;
grant execute on function public.ist_admin() to authenticated;
revoke all on function public.ist_mitglied() from public, anon, authenticated, service_role;
grant execute on function public.ist_mitglied() to authenticated, service_role;
revoke all on function public.ist_sportleitung() from public, anon, authenticated, service_role;
grant execute on function public.ist_sportleitung() to authenticated, service_role;
revoke all on function public.ist_vorstand() from public, anon, authenticated, service_role;
grant execute on function public.ist_vorstand() to authenticated, service_role;
revoke all on function public.konto_geloescht() from public, anon, authenticated, service_role;
revoke all on function public.mitfahrt_platz() from public, anon, authenticated, service_role;
grant execute on function public.mitfahrt_platz() to authenticated, service_role;
revoke all on function public.name_norm(t text) from public, anon, authenticated, service_role;
grant execute on function public.name_norm(t text) to public;
revoke all on function public.neues_profil() from public, anon, authenticated, service_role;
revoke all on function public.nutzung_melden(version_ text, geraet_ text) from public, anon, authenticated, service_role;
grant execute on function public.nutzung_melden(version_ text, geraet_ text) to authenticated;
revoke all on function public.profil_loeschen_pruefen() from public, anon, authenticated, service_role;
revoke all on function public.profil_schutz() from public, anon, authenticated, service_role;
revoke all on function public.push_uebersicht() from public, anon, authenticated, service_role;
grant execute on function public.push_uebersicht() to authenticated;
revoke all on function public.regel_trainingstag() from public, anon, authenticated, service_role;
grant execute on function public.regel_trainingstag() to public, authenticated;
revoke all on function public.saison_von(d date) from public, anon, authenticated, service_role;
grant execute on function public.saison_von(d date) to public;
revoke all on function public.sicherung_anlegen() from public, anon, authenticated, service_role;
revoke all on function public.sicherung_bereich(b text) from public, anon, authenticated, service_role;
revoke all on function public.sicherung_diff(t text, alt jsonb) from public, anon, authenticated, service_role;
revoke all on function public.sicherung_jetzt() from public, anon, authenticated, service_role;
grant execute on function public.sicherung_jetzt() to authenticated;
revoke all on function public.sicherung_vergleich(p_id bigint) from public, anon, authenticated, service_role;
grant execute on function public.sicherung_vergleich(p_id bigint) to authenticated;
revoke all on function public.sicherung_zurueck(p_id bigint, p_bereich text, p_auch_geaendert boolean) from public, anon, authenticated, service_role;
grant execute on function public.sicherung_zurueck(p_id bigint, p_bereich text, p_auch_geaendert boolean) to authenticated;
revoke all on function public.tipp_sieger() from public, anon, authenticated, service_role;
grant execute on function public.tipp_sieger() to authenticated;
revoke all on function public.training_faellt_aus() from public, anon, authenticated, service_role;
grant execute on function public.training_faellt_aus() to public, authenticated;
revoke all on function public.training_feste_eintragen(erzwingen boolean) from public, anon, authenticated, service_role;
revoke all on function public.training_max4() from public, anon, authenticated, service_role;
grant execute on function public.training_max4() to public;
revoke all on function public.training_regel() from public, anon, authenticated, service_role;
grant execute on function public.training_regel() to authenticated, service_role;
revoke all on function public.training_tag_setzen(p_regeltag date, p_datum date, p_ausfall boolean, p_hinweis text) from public, anon, authenticated, service_role;
grant execute on function public.training_tag_setzen(p_regeltag date, p_datum date, p_ausfall boolean, p_hinweis text) to authenticated;
revoke all on function public.verfuegbarkeit_pruefen() from public, anon, authenticated, service_role;

-- ========== Policies ==========
create policy "selbst oder sportleitung lesen" on public.absage_gruende as permissive for select to authenticated
  using (((profile_id = ( SELECT auth.uid() AS uid)) OR ( SELECT ist_sportleitung() AS ist_sportleitung)));
create policy "selbst oder sportleitung lesen" on public.abwesenheit_gruende as permissive for select to authenticated
  using ((( SELECT ist_sportleitung() AS ist_sportleitung) OR (EXISTS ( SELECT 1
   FROM abwesenheiten a
  WHERE ((a.id = abwesenheit_gruende.abwesenheit_id) AND (a.profile_id = ( SELECT auth.uid() AS uid)))))));
create policy "mitglieder lesen" on public.abwesenheiten as permissive for select to authenticated
  using (( SELECT ist_mitglied() AS ist_mitglied));
create policy "selbst oder sportleitung (löschen)" on public.abwesenheiten as permissive for delete to authenticated
  using (((( SELECT ist_mitglied() AS ist_mitglied) AND (profile_id = ( SELECT auth.uid() AS uid))) OR ( SELECT ist_sportleitung() AS ist_sportleitung)));
create policy "selbst oder sportleitung (neu)" on public.abwesenheiten as permissive for insert to authenticated
  with check (((( SELECT ist_mitglied() AS ist_mitglied) AND (profile_id = ( SELECT auth.uid() AS uid))) OR ( SELECT ist_sportleitung() AS ist_sportleitung)));
create policy "selbst oder sportleitung (ändern)" on public.abwesenheiten as permissive for update to authenticated
  using (((( SELECT ist_mitglied() AS ist_mitglied) AND (profile_id = ( SELECT auth.uid() AS uid))) OR ( SELECT ist_sportleitung() AS ist_sportleitung)))
  with check (((( SELECT ist_mitglied() AS ist_mitglied) AND (profile_id = ( SELECT auth.uid() AS uid))) OR ( SELECT ist_sportleitung() AS ist_sportleitung)));
create policy "admin liest" on public.aenderungen as permissive for select to authenticated
  using (( SELECT ist_admin() AS ist_admin));
create policy "admin liest" on public.app_nutzung as permissive for select to authenticated
  using (( SELECT ist_admin() AS ist_admin));
create policy "mitglieder lesen bahnmeldungen" on public.aufgaben as permissive for select to authenticated
  using ((( SELECT ist_mitglied() AS ist_mitglied) AND (titel ~~ '🔧 %'::text)));
create policy "vorstand aendert" on public.aufgaben as permissive for update to authenticated
  using (( SELECT ist_vorstand() AS ist_vorstand))
  with check (( SELECT ist_vorstand() AS ist_vorstand));
create policy "vorstand legt an" on public.aufgaben as permissive for insert to authenticated
  with check (( SELECT ist_vorstand() AS ist_vorstand));
create policy "vorstand liest" on public.aufgaben as permissive for select to authenticated
  using (( SELECT ist_vorstand() AS ist_vorstand));
create policy "vorstand loescht" on public.aufgaben as permissive for delete to authenticated
  using (( SELECT ist_vorstand() AS ist_vorstand));
create policy "mitglieder lesen" on public.aufstellung as permissive for select to authenticated
  using (( SELECT ist_mitglied() AS ist_mitglied));
create policy "sportleitung schreibt (löschen)" on public.aufstellung as permissive for delete to authenticated
  using (( SELECT ist_sportleitung() AS ist_sportleitung));
create policy "sportleitung schreibt (neu)" on public.aufstellung as permissive for insert to authenticated
  with check (( SELECT ist_sportleitung() AS ist_sportleitung));
create policy "sportleitung schreibt (ändern)" on public.aufstellung as permissive for update to authenticated
  using (( SELECT ist_sportleitung() AS ist_sportleitung))
  with check (( SELECT ist_sportleitung() AS ist_sportleitung));
create policy "admin liest" on public.automatik_lauf as permissive for select to authenticated
  using (( SELECT ist_admin() AS ist_admin));
create policy "mitglieder lesen" on public.einsaetze as permissive for select to authenticated
  using (( SELECT ist_mitglied() AS ist_mitglied));
create policy "vorstand schreibt (löschen)" on public.einsaetze as permissive for delete to authenticated
  using (( SELECT ist_vorstand() AS ist_vorstand));
create policy "vorstand schreibt (neu)" on public.einsaetze as permissive for insert to authenticated
  with check (( SELECT ist_vorstand() AS ist_vorstand));
create policy "vorstand schreibt (ändern)" on public.einsaetze as permissive for update to authenticated
  using (( SELECT ist_vorstand() AS ist_vorstand))
  with check (( SELECT ist_vorstand() AS ist_vorstand));
create policy "mitglieder lesen" on public.einsatz_personen as permissive for select to authenticated
  using (( SELECT ist_mitglied() AS ist_mitglied));
create policy "vorstand schreibt (löschen)" on public.einsatz_personen as permissive for delete to authenticated
  using (( SELECT ist_vorstand() AS ist_vorstand));
create policy "vorstand schreibt (neu)" on public.einsatz_personen as permissive for insert to authenticated
  with check (( SELECT ist_vorstand() AS ist_vorstand));
create policy "vorstand schreibt (ändern)" on public.einsatz_personen as permissive for update to authenticated
  using (( SELECT ist_vorstand() AS ist_vorstand))
  with check (( SELECT ist_vorstand() AS ist_vorstand));
create policy "mitglieder lesen" on public.einsatz_vorlagen as permissive for select to authenticated
  using (( SELECT ist_mitglied() AS ist_mitglied));
create policy "vorstand schreibt (löschen)" on public.einsatz_vorlagen as permissive for delete to authenticated
  using (( SELECT ist_vorstand() AS ist_vorstand));
create policy "vorstand schreibt (neu)" on public.einsatz_vorlagen as permissive for insert to authenticated
  with check (( SELECT ist_vorstand() AS ist_vorstand));
create policy "vorstand schreibt (ändern)" on public.einsatz_vorlagen as permissive for update to authenticated
  using (( SELECT ist_vorstand() AS ist_vorstand))
  with check (( SELECT ist_vorstand() AS ist_vorstand));
create policy "admin aendert" on public.einstellungen as permissive for update to authenticated
  using (( SELECT ist_admin() AS ist_admin))
  with check (( SELECT ist_admin() AS ist_admin));
create policy "admin legt an" on public.einstellungen as permissive for insert to authenticated
  with check (( SELECT ist_admin() AS ist_admin));
create policy "mitglieder lesen" on public.einstellungen as permissive for select to authenticated
  using (( SELECT ist_mitglied() AS ist_mitglied));
create policy "mitglieder lesen" on public.ergebnisse as permissive for select to authenticated
  using (( SELECT ist_mitglied() AS ist_mitglied));
create policy "vorstand schreibt (löschen)" on public.ergebnisse as permissive for delete to authenticated
  using (( SELECT ist_vorstand() AS ist_vorstand));
create policy "vorstand schreibt (neu)" on public.ergebnisse as permissive for insert to authenticated
  with check (( SELECT ist_vorstand() AS ist_vorstand));
create policy "vorstand schreibt (ändern)" on public.ergebnisse as permissive for update to authenticated
  using (( SELECT ist_vorstand() AS ist_vorstand))
  with check (( SELECT ist_vorstand() AS ist_vorstand));
create policy "mitglieder lesen" on public.fahrten as permissive for select to authenticated
  using (( SELECT ist_mitglied() AS ist_mitglied));
create policy "sportleitung schreibt (löschen)" on public.fahrten as permissive for delete to authenticated
  using (( SELECT ist_sportleitung() AS ist_sportleitung));
create policy "sportleitung schreibt (neu)" on public.fahrten as permissive for insert to authenticated
  with check (( SELECT ist_sportleitung() AS ist_sportleitung));
create policy "sportleitung schreibt (ändern)" on public.fahrten as permissive for update to authenticated
  using (( SELECT ist_sportleitung() AS ist_sportleitung))
  with check (( SELECT ist_sportleitung() AS ist_sportleitung));
create policy "melden" on public.fehler_log as permissive for insert to authenticated
  with check (((profile_id IS NULL) OR (profile_id = ( SELECT auth.uid() AS uid))));
create policy "vorstand liest" on public.fehler_log as permissive for select to authenticated
  using (( SELECT ist_vorstand() AS ist_vorstand));
create policy "vorstand loescht" on public.fehler_log as permissive for delete to authenticated
  using (( SELECT ist_vorstand() AS ist_vorstand));
create policy "eigenes token" on public.kalender_token as permissive for all to authenticated
  using ((profile_id = ( SELECT auth.uid() AS uid)))
  with check (((profile_id = ( SELECT auth.uid() AS uid)) AND ( SELECT ist_mitglied() AS ist_mitglied)));
-- seit 19.12.2026 (migrations/20261219_kasse_nur_eigene.sql): eigene Einträge, alle nur ist_kassensicht()
create policy "kasse lesen" on public.kasse_status as permissive for select to authenticated
  using ((( SELECT ist_kassensicht() AS ist_kassensicht)) OR ((( SELECT ist_mitglied() AS ist_mitglied)) AND (name = ( SELECT TRIM(BOTH FROM ((COALESCE(profiles.nachname, ''::text) || ' '::text) || COALESCE(profiles.vorname, ''::text))) FROM profiles WHERE (profiles.id = ( SELECT auth.uid() AS uid))))));
create policy "vorstand schreibt (löschen)" on public.kasse_status as permissive for delete to authenticated
  using (( SELECT ist_vorstand() AS ist_vorstand));
create policy "vorstand schreibt (neu)" on public.kasse_status as permissive for insert to authenticated
  with check (( SELECT ist_vorstand() AS ist_vorstand));
create policy "vorstand schreibt (ändern)" on public.kasse_status as permissive for update to authenticated
  using (( SELECT ist_vorstand() AS ist_vorstand))
  with check (( SELECT ist_vorstand() AS ist_vorstand));
create policy "mitglieder lesen" on public.liga_spieler as permissive for select to authenticated
  using (( SELECT ist_mitglied() AS ist_mitglied));
create policy "vorstand schreibt (löschen)" on public.liga_spieler as permissive for delete to authenticated
  using (( SELECT ist_vorstand() AS ist_vorstand));
create policy "vorstand schreibt (neu)" on public.liga_spieler as permissive for insert to authenticated
  with check (( SELECT ist_vorstand() AS ist_vorstand));
create policy "vorstand schreibt (ändern)" on public.liga_spieler as permissive for update to authenticated
  using (( SELECT ist_vorstand() AS ist_vorstand))
  with check (( SELECT ist_vorstand() AS ist_vorstand));
create policy "mitglieder lesen" on public.liga_tabellen as permissive for select to authenticated
  using (( SELECT ist_mitglied() AS ist_mitglied));
create policy "vorstand schreibt (löschen)" on public.liga_tabellen as permissive for delete to authenticated
  using (( SELECT ist_vorstand() AS ist_vorstand));
create policy "vorstand schreibt (neu)" on public.liga_tabellen as permissive for insert to authenticated
  with check (( SELECT ist_vorstand() AS ist_vorstand));
create policy "vorstand schreibt (ändern)" on public.liga_tabellen as permissive for update to authenticated
  using (( SELECT ist_vorstand() AS ist_vorstand))
  with check (( SELECT ist_vorstand() AS ist_vorstand));
create policy "mitglieder lesen" on public.material as permissive for select to authenticated
  using (( SELECT ist_mitglied() AS ist_mitglied));
create policy "vorstand aendert" on public.material as permissive for update to authenticated
  using (( SELECT ist_vorstand() AS ist_vorstand))
  with check (( SELECT ist_vorstand() AS ist_vorstand));
create policy "vorstand legt an" on public.material as permissive for insert to authenticated
  with check (( SELECT ist_vorstand() AS ist_vorstand));
create policy "vorstand loescht" on public.material as permissive for delete to authenticated
  using (( SELECT ist_vorstand() AS ist_vorstand));
create policy "vorstand liest" on public.meldungen as permissive for select to authenticated
  using (( SELECT ist_vorstand() AS ist_vorstand));
create policy "vorstand merkt" on public.meldungen as permissive for insert to authenticated
  with check (( SELECT ist_vorstand() AS ist_vorstand));
create policy "mitglieder lesen" on public.mitfahrer as permissive for select to authenticated
  using (( SELECT ist_mitglied() AS ist_mitglied));
create policy "selbst oder sportleitung (löschen)" on public.mitfahrer as permissive for delete to authenticated
  using (((( SELECT ist_mitglied() AS ist_mitglied) AND (profile_id = ( SELECT auth.uid() AS uid))) OR ( SELECT ist_sportleitung() AS ist_sportleitung)));
create policy "selbst oder sportleitung (neu)" on public.mitfahrer as permissive for insert to authenticated
  with check (((( SELECT ist_mitglied() AS ist_mitglied) AND (profile_id = ( SELECT auth.uid() AS uid))) OR ( SELECT ist_sportleitung() AS ist_sportleitung)));
create policy "selbst oder sportleitung (ändern)" on public.mitfahrer as permissive for update to authenticated
  using (((( SELECT ist_mitglied() AS ist_mitglied) AND (profile_id = ( SELECT auth.uid() AS uid))) OR ( SELECT ist_sportleitung() AS ist_sportleitung)))
  with check (((( SELECT ist_mitglied() AS ist_mitglied) AND (profile_id = ( SELECT auth.uid() AS uid))) OR ( SELECT ist_sportleitung() AS ist_sportleitung)));
create policy "mitglieder lesen" on public.mitfahrt_angebote as permissive for select to authenticated
  using (( SELECT ist_mitglied() AS ist_mitglied));
create policy "selbst oder sportleitung (löschen)" on public.mitfahrt_angebote as permissive for delete to authenticated
  using (((( SELECT ist_mitglied() AS ist_mitglied) AND (fahrer_id = ( SELECT auth.uid() AS uid))) OR ( SELECT ist_sportleitung() AS ist_sportleitung)));
create policy "selbst oder sportleitung (neu)" on public.mitfahrt_angebote as permissive for insert to authenticated
  with check (((( SELECT ist_mitglied() AS ist_mitglied) AND (fahrer_id = ( SELECT auth.uid() AS uid))) OR ( SELECT ist_sportleitung() AS ist_sportleitung)));
create policy "selbst oder sportleitung (ändern)" on public.mitfahrt_angebote as permissive for update to authenticated
  using (((( SELECT ist_mitglied() AS ist_mitglied) AND (fahrer_id = ( SELECT auth.uid() AS uid))) OR ( SELECT ist_sportleitung() AS ist_sportleitung)))
  with check (((( SELECT ist_mitglied() AS ist_mitglied) AND (fahrer_id = ( SELECT auth.uid() AS uid))) OR ( SELECT ist_sportleitung() AS ist_sportleitung)));
create policy "mitglieder lesen" on public.news as permissive for select to authenticated
  using ((( SELECT ist_mitglied() AS ist_mitglied) AND ((geplant IS NULL) OR ( SELECT ist_vorstand() AS ist_vorstand))));
create policy "vorstand schreibt (löschen)" on public.news as permissive for delete to authenticated
  using (( SELECT ist_vorstand() AS ist_vorstand));
create policy "vorstand schreibt (neu)" on public.news as permissive for insert to authenticated
  with check (( SELECT ist_vorstand() AS ist_vorstand));
create policy "vorstand schreibt (ändern)" on public.news as permissive for update to authenticated
  using (( SELECT ist_vorstand() AS ist_vorstand))
  with check (( SELECT ist_vorstand() AS ist_vorstand));
create policy "profil lesen" on public.profiles as permissive for select to authenticated
  using (((id = ( SELECT auth.uid() AS uid)) OR ( SELECT ist_mitglied() AS ist_mitglied)));
create policy "profil löschen" on public.profiles as permissive for delete to authenticated
  using (( SELECT ist_vorstand() AS ist_vorstand));
create policy "profil ändern" on public.profiles as permissive for update to authenticated
  using (((id = ( SELECT auth.uid() AS uid)) OR ( SELECT ist_vorstand() AS ist_vorstand)));
create policy "vorstand legt spieler an" on public.profiles as permissive for insert to authenticated
  with check ((( SELECT ist_vorstand() AS ist_vorstand) AND (NOT konto)));
create policy "push eigene" on public.push_abos as permissive for all to authenticated
  using ((profile_id = ( SELECT auth.uid() AS uid)))
  with check (((profile_id = ( SELECT auth.uid() AS uid)) AND ( SELECT ist_mitglied() AS ist_mitglied)));
create policy "admin liest" on public.push_log as permissive for select to authenticated
  using (( SELECT ist_admin() AS ist_admin));
create policy "mitglieder lesen" on public.reaktionen as permissive for select to authenticated
  using (( SELECT ist_mitglied() AS ist_mitglied));
create policy "selbst reagieren" on public.reaktionen as permissive for insert to authenticated
  with check ((( SELECT ist_mitglied() AS ist_mitglied) AND (profile_id = ( SELECT auth.uid() AS uid))));
create policy "selbst zuruecknehmen" on public.reaktionen as permissive for delete to authenticated
  using ((profile_id = ( SELECT auth.uid() AS uid)));
create policy "vorstand hakt ab" on public.saisonwechsel as permissive for insert to authenticated
  with check (( SELECT ist_vorstand() AS ist_vorstand));
create policy "vorstand liest" on public.saisonwechsel as permissive for select to authenticated
  using (( SELECT ist_vorstand() AS ist_vorstand));
create policy "vorstand nimmt zurueck" on public.saisonwechsel as permissive for delete to authenticated
  using (( SELECT ist_vorstand() AS ist_vorstand));
create policy "sportleitung liest" on public.sicherungen as permissive for select to authenticated
  using (( SELECT ist_sportleitung() AS ist_sportleitung));
create policy "mitglieder lesen" on public.spielberichte as permissive for select to authenticated
  using (( SELECT ist_mitglied() AS ist_mitglied));
create policy "vorstand schreibt (löschen)" on public.spielberichte as permissive for delete to authenticated
  using (( SELECT ist_vorstand() AS ist_vorstand));
create policy "vorstand schreibt (neu)" on public.spielberichte as permissive for insert to authenticated
  with check (( SELECT ist_vorstand() AS ist_vorstand));
create policy "vorstand schreibt (ändern)" on public.spielberichte as permissive for update to authenticated
  using (( SELECT ist_vorstand() AS ist_vorstand))
  with check (( SELECT ist_vorstand() AS ist_vorstand));
create policy "mitglieder lesen" on public.spiele as permissive for select to authenticated
  using (( SELECT ist_mitglied() AS ist_mitglied));
create policy "sportleitung schreibt (löschen)" on public.spiele as permissive for delete to authenticated
  using (( SELECT ist_sportleitung() AS ist_sportleitung));
create policy "sportleitung schreibt (neu)" on public.spiele as permissive for insert to authenticated
  with check (( SELECT ist_sportleitung() AS ist_sportleitung));
create policy "sportleitung schreibt (ändern)" on public.spiele as permissive for update to authenticated
  using (( SELECT ist_sportleitung() AS ist_sportleitung))
  with check (( SELECT ist_sportleitung() AS ist_sportleitung));
create policy "mitglieder lesen" on public.spielorte as permissive for select to authenticated
  using (( SELECT ist_mitglied() AS ist_mitglied));
create policy "vorstand schreibt (löschen)" on public.spielorte as permissive for delete to authenticated
  using (( SELECT ist_vorstand() AS ist_vorstand));
create policy "vorstand schreibt (neu)" on public.spielorte as permissive for insert to authenticated
  with check (( SELECT ist_vorstand() AS ist_vorstand));
create policy "vorstand schreibt (ändern)" on public.spielorte as permissive for update to authenticated
  using (( SELECT ist_vorstand() AS ist_vorstand))
  with check (( SELECT ist_vorstand() AS ist_vorstand));
create policy "mitglieder lesen" on public.termin_antworten as permissive for select to authenticated
  using (( SELECT ist_mitglied() AS ist_mitglied));
create policy "selbst oder vorstand (löschen)" on public.termin_antworten as permissive for delete to authenticated
  using ((( SELECT ist_mitglied() AS ist_mitglied) AND ((profile_id = ( SELECT auth.uid() AS uid)) OR ( SELECT ist_vorstand() AS ist_vorstand))));
create policy "selbst oder vorstand (neu)" on public.termin_antworten as permissive for insert to authenticated
  with check ((( SELECT ist_mitglied() AS ist_mitglied) AND ((profile_id = ( SELECT auth.uid() AS uid)) OR ( SELECT ist_vorstand() AS ist_vorstand))));
create policy "selbst oder vorstand (ändern)" on public.termin_antworten as permissive for update to authenticated
  using ((( SELECT ist_mitglied() AS ist_mitglied) AND ((profile_id = ( SELECT auth.uid() AS uid)) OR ( SELECT ist_vorstand() AS ist_vorstand))))
  with check ((( SELECT ist_mitglied() AS ist_mitglied) AND ((profile_id = ( SELECT auth.uid() AS uid)) OR ( SELECT ist_vorstand() AS ist_vorstand))));
create policy "mitglieder lesen" on public.termine as permissive for select to authenticated
  using (( SELECT ist_mitglied() AS ist_mitglied));
create policy "vorstand schreibt (löschen)" on public.termine as permissive for delete to authenticated
  using (( SELECT ist_vorstand() AS ist_vorstand));
create policy "vorstand schreibt (neu)" on public.termine as permissive for insert to authenticated
  with check (( SELECT ist_vorstand() AS ist_vorstand));
create policy "vorstand schreibt (ändern)" on public.termine as permissive for update to authenticated
  using (( SELECT ist_vorstand() AS ist_vorstand))
  with check (( SELECT ist_vorstand() AS ist_vorstand));
create policy "tipp abgeben" on public.tipps as permissive for insert to authenticated
  with check ((( SELECT ist_mitglied() AS ist_mitglied) AND (profile_id = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1
   FROM spiele s
  WHERE ((s.id = tipps.spiel_id) AND (s.anpfiff > now()))))));
create policy "tipp aendern" on public.tipps as permissive for update to authenticated
  using (((profile_id = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1
   FROM spiele s
  WHERE ((s.id = tipps.spiel_id) AND (s.anpfiff > now()))))))
  with check (((profile_id = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1
   FROM spiele s
  WHERE ((s.id = tipps.spiel_id) AND (s.anpfiff > now()))))));
create policy "tipp loeschen" on public.tipps as permissive for delete to authenticated
  using (((profile_id = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1
   FROM spiele s
  WHERE ((s.id = tipps.spiel_id) AND (s.anpfiff > now()))))));
create policy "tipps lesen" on public.tipps as permissive for select to authenticated
  using ((( SELECT ist_mitglied() AS ist_mitglied) AND ((profile_id = ( SELECT auth.uid() AS uid)) OR (EXISTS ( SELECT 1
   FROM spiele s
  WHERE ((s.id = tipps.spiel_id) AND (s.anpfiff <= now())))))));
create policy "training austragen" on public.training as permissive for delete to authenticated
  using ((((profile_id = ( SELECT auth.uid() AS uid)) AND (datum = aktueller_trainingstag())) OR ( SELECT ist_vorstand() AS ist_vorstand)));
create policy "training lesen" on public.training as permissive for select to authenticated
  using (( SELECT ist_mitglied() AS ist_mitglied));
create policy "mitglieder lesen" on public.training_ergebnisse as permissive for select to authenticated
  using (( SELECT ist_mitglied() AS ist_mitglied));
create policy "selbst oder vorstand (löschen)" on public.training_ergebnisse as permissive for delete to authenticated
  using (((( SELECT ist_mitglied() AS ist_mitglied) AND (profile_id = ( SELECT auth.uid() AS uid))) OR ( SELECT ist_vorstand() AS ist_vorstand)));
create policy "selbst oder vorstand (neu)" on public.training_ergebnisse as permissive for insert to authenticated
  with check (((( SELECT ist_mitglied() AS ist_mitglied) AND (profile_id = ( SELECT auth.uid() AS uid)) AND (datum <= ((now() AT TIME ZONE 'Europe/Berlin'::text))::date)) OR ( SELECT ist_vorstand() AS ist_vorstand)));
create policy "selbst oder vorstand (ändern)" on public.training_ergebnisse as permissive for update to authenticated
  using (((( SELECT ist_mitglied() AS ist_mitglied) AND (profile_id = ( SELECT auth.uid() AS uid))) OR ( SELECT ist_vorstand() AS ist_vorstand)))
  with check (((( SELECT ist_mitglied() AS ist_mitglied) AND (profile_id = ( SELECT auth.uid() AS uid)) AND (datum <= ((now() AT TIME ZONE 'Europe/Berlin'::text))::date)) OR ( SELECT ist_vorstand() AS ist_vorstand)));
create policy "mitglieder lesen" on public.training_fest_lauf as permissive for select to authenticated
  using (( SELECT ist_mitglied() AS ist_mitglied));
create policy "trainingstage lesen" on public.training_tage as permissive for select to authenticated
  using (( SELECT ist_mitglied() AS ist_mitglied));
create policy "mitglieder lesen" on public.umfrage_stimmen as permissive for select to authenticated
  using (( SELECT ist_mitglied() AS ist_mitglied));
create policy "selbst abstimmen" on public.umfrage_stimmen as permissive for insert to authenticated
  with check ((( SELECT ist_mitglied() AS ist_mitglied) AND (profile_id = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1
   FROM umfragen u
  WHERE ((u.id = umfrage_stimmen.umfrage_id) AND ((u.ende IS NULL) OR (u.ende > now())))))));
create policy "selbst zurücknehmen" on public.umfrage_stimmen as permissive for delete to authenticated
  using ((((profile_id = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1
   FROM umfragen u
  WHERE ((u.id = umfrage_stimmen.umfrage_id) AND ((u.ende IS NULL) OR (u.ende > now())))))) OR ( SELECT ist_vorstand() AS ist_vorstand)));
create policy "mitglieder lesen" on public.umfragen as permissive for select to authenticated
  using (( SELECT ist_mitglied() AS ist_mitglied));
create policy "vorstand schreibt (löschen)" on public.umfragen as permissive for delete to authenticated
  using (( SELECT ist_vorstand() AS ist_vorstand));
create policy "vorstand schreibt (neu)" on public.umfragen as permissive for insert to authenticated
  with check (( SELECT ist_vorstand() AS ist_vorstand));
create policy "vorstand schreibt (ändern)" on public.umfragen as permissive for update to authenticated
  using (( SELECT ist_vorstand() AS ist_vorstand))
  with check (( SELECT ist_vorstand() AS ist_vorstand));
create policy "historie_lesen" on public.vereins_historie as permissive for select to authenticated
  using (( SELECT ist_mitglied() AS ist_mitglied));
create policy "historie_schreiben (löschen)" on public.vereins_historie as permissive for delete to authenticated
  using (( SELECT ist_vorstand() AS ist_vorstand));
create policy "historie_schreiben (neu)" on public.vereins_historie as permissive for insert to authenticated
  with check (( SELECT ist_vorstand() AS ist_vorstand));
create policy "historie_schreiben (ändern)" on public.vereins_historie as permissive for update to authenticated
  using (( SELECT ist_vorstand() AS ist_vorstand))
  with check (( SELECT ist_vorstand() AS ist_vorstand));
create policy "mitglieder lesen" on public.verfuegbarkeit as permissive for select to authenticated
  using (( SELECT ist_mitglied() AS ist_mitglied));
create policy "selbst oder sportleitung (löschen)" on public.verfuegbarkeit as permissive for delete to authenticated
  using (((( SELECT ist_mitglied() AS ist_mitglied) AND (profile_id = ( SELECT auth.uid() AS uid))) OR ( SELECT ist_sportleitung() AS ist_sportleitung)));
create policy "selbst oder sportleitung (neu)" on public.verfuegbarkeit as permissive for insert to authenticated
  with check (((( SELECT ist_mitglied() AS ist_mitglied) AND (profile_id = ( SELECT auth.uid() AS uid))) OR ( SELECT ist_sportleitung() AS ist_sportleitung)));
create policy "selbst oder sportleitung (ändern)" on public.verfuegbarkeit as permissive for update to authenticated
  using (((( SELECT ist_mitglied() AS ist_mitglied) AND (profile_id = ( SELECT auth.uid() AS uid))) OR ( SELECT ist_sportleitung() AS ist_sportleitung)))
  with check (((( SELECT ist_mitglied() AS ist_mitglied) AND (profile_id = ( SELECT auth.uid() AS uid))) OR ( SELECT ist_sportleitung() AS ist_sportleitung)));
create policy "mitglieder lesen" on public.verkehr as permissive for select to authenticated
  using (( SELECT ist_mitglied() AS ist_mitglied));

-- ========== Trigger ==========
CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION neues_profil();
CREATE TRIGGER on_auth_user_deleted AFTER DELETE ON auth.users FOR EACH ROW EXECUTE FUNCTION konto_geloescht();
CREATE TRIGGER aenderung_merken AFTER INSERT OR DELETE OR UPDATE ON public.aufstellung FOR EACH ROW EXECUTE FUNCTION aenderung_merken();
CREATE TRIGGER aenderung_merken AFTER INSERT OR DELETE OR UPDATE ON public.einstellungen FOR EACH ROW EXECUTE FUNCTION aenderung_merken();
CREATE TRIGGER aenderung_merken AFTER INSERT OR DELETE OR UPDATE ON public.fahrten FOR EACH ROW EXECUTE FUNCTION aenderung_merken();
CREATE TRIGGER fehler_log_aufraeumen AFTER INSERT ON public.fehler_log FOR EACH STATEMENT EXECUTE FUNCTION fehler_log_aufraeumen();
CREATE TRIGGER aenderung_merken AFTER INSERT OR DELETE OR UPDATE ON public.kasse_status FOR EACH ROW EXECUTE FUNCTION aenderung_merken();
CREATE TRIGGER mitfahrt_platz BEFORE INSERT ON public.mitfahrer FOR EACH ROW EXECUTE FUNCTION mitfahrt_platz();
CREATE TRIGGER aenderung_merken AFTER INSERT OR DELETE OR UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION aenderung_merken();
CREATE TRIGGER profil_loeschen_pruefen BEFORE DELETE ON public.profiles FOR EACH ROW EXECUTE FUNCTION profil_loeschen_pruefen();
CREATE TRIGGER profil_schutz BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION profil_schutz();
CREATE TRIGGER aenderung_merken AFTER INSERT OR DELETE OR UPDATE ON public.spiele FOR EACH ROW EXECUTE FUNCTION aenderung_merken();
CREATE TRIGGER training_max4 BEFORE INSERT ON public.training FOR EACH ROW EXECUTE FUNCTION training_max4();
CREATE TRIGGER verfuegbarkeit_pruefen BEFORE INSERT OR DELETE OR UPDATE ON public.verfuegbarkeit FOR EACH ROW EXECUTE FUNCTION verfuegbarkeit_pruefen();

-- Ergänzt am 18.12.2026: Geburtstage mit Einwilligung (siehe migrations/20261218_geburtstag_einwilligung.sql)
create table if not exists public.geburtstage (
  profile_id uuid primary key references public.profiles(id) on delete cascade on update cascade,
  datum date not null,
  sichtbar boolean not null default false,
  gefragt boolean not null default false,
  geaendert timestamptz not null default now()
);
alter table public.geburtstage enable row level security;
revoke all on public.geburtstage from anon;
grant select, insert, update, delete on public.geburtstage to authenticated;

drop policy if exists "geburtstag lesen" on public.geburtstage;
create policy "geburtstag lesen" on public.geburtstage for select to authenticated
  using (profile_id = auth.uid() or (public.ist_mitglied() and (sichtbar or public.ist_vorstand())));
drop policy if exists "geburtstag eintragen" on public.geburtstage;
create policy "geburtstag eintragen" on public.geburtstage for insert to authenticated
  with check (profile_id = auth.uid() or public.ist_vorstand());
drop policy if exists "geburtstag aendern" on public.geburtstage;
create policy "geburtstag aendern" on public.geburtstage for update to authenticated
  using (profile_id = auth.uid() or public.ist_vorstand())
  with check (profile_id = auth.uid() or public.ist_vorstand());
drop policy if exists "geburtstag loeschen" on public.geburtstage;
create policy "geburtstag loeschen" on public.geburtstage for delete to authenticated
  using (profile_id = auth.uid() or public.ist_vorstand());

-- Nur das Mitglied selbst entscheidet über "sichtbar" und "gefragt"
create or replace function public.geburtstag_einwilligung() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and auth.uid() is distinct from new.profile_id then
    if tg_op = 'INSERT' then new.sichtbar := false; new.gefragt := false;
    else new.sichtbar := old.sichtbar; new.gefragt := old.gefragt; end if;
  end if;
  new.geaendert := now();
  return new;
end $$;
revoke all on function public.geburtstag_einwilligung() from public, anon, authenticated;
drop trigger if exists geburtstag_einwilligung on public.geburtstage;
create trigger geburtstag_einwilligung before insert or update on public.geburtstage
  for each row execute function public.geburtstag_einwilligung();

-- Ergänzt am 18.12.2026: Umfrageschluss in der Datenbank (siehe migrations/20261218_umfrageschluss.sql)
create or replace function public.training_umfrage_offen(jetzt timestamptz default now())
returns boolean language sql stable set search_path = public as $$
  with n as (select (jetzt at time zone 'Europe/Berlin') as t),
  r as (select (case when extract(isodow from t) = 7 and t::time >= time '12:00'
                     then t::date else date_trunc('week', t)::date - 1 end) + 2 as regeltag from n),
  d as (select coalesce((select datum from public.training_tage tt, r where tt.regeltag = r.regeltag and not tt.ausfall),
                        (select regeltag from r)) as tag),
  z as (select coalesce((select max(x::int) from jsonb_array_elements_text(public.training_regel() -> 'zeiten') x), 20) as letzte)
  select n.t::date < d.tag or (n.t::date = d.tag and extract(hour from n.t) < z.letzte) from n, d, z
$$;
revoke all on function public.training_umfrage_offen(timestamptz) from public, anon;
grant execute on function public.training_umfrage_offen(timestamptz) to authenticated;

drop policy if exists "training eintragen" on public.training;
create policy "training eintragen" on public.training as permissive for insert to authenticated
  with check ((( select ist_mitglied() as ist_mitglied) and (profile_id = ( select auth.uid() as uid))
    and (datum = aktueller_trainingstag()) and (not training_faellt_aus()) and public.training_umfrage_offen()));

-- Ergänzt am 18.12.2026 (nachgetragen): Freigabe mit Verknüpfung (siehe migrations/20261218_freigabe_verknuepfung.sql)
-- Migration „freigabe_verknuepfung“ (18.12.2026)
-- Registriert sich jemand mit dem Namen eines Spielers ohne App-Konto, wird das neue Konto nicht mehr
-- automatisch mit diesem Spieler verknüpft. Es bekommt ein eigenes Profil und merkt sich den möglichen
-- Spieler in uebernahme_von. Beim Freigeben entscheidet ein Amtsträger:
--   „Ja“   -> registrierung_verknuepfen(neu): das neue Konto übernimmt den bestehenden Spieler (mit Verlauf)
--   „Nein“ -> normale Freigabe als neues Mitglied (uebernahme_von wird geleert)
-- Gehört zur App-Version mit der neuen Freigabe-Karte (v127). Erst zusammen mit ihr live anwenden.

-- Möglicher bestehender Spieler zu einer neuen Registrierung
alter table public.profiles add column if not exists uebernahme_von uuid
  references public.profiles(id) on update cascade on delete set null;
create index if not exists profiles_uebernahme_von_idx on public.profiles(uebernahme_von);

-- Neues Konto: immer eigenes Profil; erstes Konto wird Admin; gleichnamigen Spieler ohne Konto nur vormerken
create or replace function public.neues_profil() returns trigger
language plpgsql security definer set search_path to 'public' as $$
declare erster boolean; v text; n text; kandidat uuid;
begin
  v := trim(coalesce(new.raw_user_meta_data->>'vorname',''));
  n := trim(coalesce(new.raw_user_meta_data->>'nachname',''));
  select not exists(select 1 from public.profiles where konto) into erster;
  if (select count(*) from public.profiles
      where not konto and name_norm(vorname) = name_norm(v) and name_norm(nachname) = name_norm(n)) = 1 then
    select id into kandidat from public.profiles
      where not konto and name_norm(vorname) = name_norm(v) and name_norm(nachname) = name_norm(n);
  end if;
  insert into public.profiles(id, vorname, nachname, rolle, freigegeben, konto, admin, uebernahme_von)
  values (new.id, v, n, 'spieler', erster, true, erster, case when erster then null else kandidat end);
  return new;
end $$;

-- uebernahme_von darf nur die Datenbank selbst setzen, Amtsträger dürfen es leeren
create or replace function public.profil_schutz() returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  if pg_trigger_depth() > 1 then return new; end if;
  if new.uebernahme_von is not null and new.uebernahme_von is distinct from old.uebernahme_von then
    new.uebernahme_von := old.uebernahme_von;
  end if;
  if not public.ist_vorstand() then
    new.rolle := old.rolle; new.freigegeben := old.freigegeben; new.mannschaft := old.mannschaft;
    new.eintritt := old.eintritt; new.training_fest := old.training_fest;
    new.amt := old.amt; new.admin := old.admin; new.uebernahme_von := old.uebernahme_von;
    if old.freigegeben then
      new.vorname := old.vorname; new.nachname := old.nachname;
    end if;
  elsif not public.darf_aemter() then
    new.amt := old.amt; new.admin := old.admin;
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
end $$;

-- „Ja, dieselbe Person“: neues Konto übernimmt den bestehenden Spieler ohne Konto und wird freigegeben
create or replace function public.registrierung_verknuepfen(neu uuid) returns void
language plpgsql security definer set search_path to 'public' as $$
declare r public.profiles; alt public.profiles;
begin
  if not public.ist_vorstand() then raise exception 'Nur Amtsträger dürfen Registrierungen freigeben.'; end if;
  select * into r from public.profiles where id = neu for update;
  if not found or not r.konto or r.freigegeben then raise exception 'Diese Registrierung wartet nicht mehr auf Freigabe.'; end if;
  if r.uebernahme_von is null then raise exception 'Zu dieser Registrierung gibt es keinen Spieler ohne Konto.'; end if;
  select * into alt from public.profiles where id = r.uebernahme_von for update;
  if not found or alt.konto then raise exception 'Der Spieler ohne Konto ist nicht mehr vorhanden oder schon verknüpft.'; end if;
  if name_norm(alt.vorname) <> name_norm(r.vorname) or name_norm(alt.nachname) <> name_norm(r.nachname) then
    raise exception 'Die Namen passen nicht mehr zusammen. Bitte als neues Mitglied freigeben.';
  end if;
  if alt.admin or alt.amt is not null or alt.rolle = 'vorstand' then
    raise exception 'Der Spieler ohne Konto hat ein Amt. Bitte vom Admin klären lassen.';
  end if;
  -- leeres neues Profil entfernen, dann den bestehenden Spieler auf das neue Konto umschreiben
  delete from public.profiles where id = neu;
  update public.profiles set id = neu, konto = true, freigegeben = true, uebernahme_von = null where id = alt.id;
end $$;
revoke all on function public.registrierung_verknuepfen(uuid) from public, anon;
grant execute on function public.registrierung_verknuepfen(uuid) to authenticated;

-- Ergänzt am 19.12.2026: Kassensicht (Amtsträger und Kassenprüfer)
create or replace function public.ist_kassensicht() returns boolean
language sql stable security definer set search_path to 'public' as $$
  select public.ist_vorstand() or coalesce((select freigegeben and amt in ('kassenpruefer1', 'kassenpruefer2')
    from public.profiles where id = auth.uid()), false) $$;
revoke all on function public.ist_kassensicht() from public, anon, authenticated, service_role;
grant execute on function public.ist_kassensicht() to authenticated, service_role;


-- Ergänzt am 21.12.2026: Rechte der Edge Functions (live seit 19.12.2026, siehe migrations/20261219_*_service_role_*.sql)
grant select, insert, update, delete on public.geburtstage to service_role;
grant select on public.training_tage to service_role;
grant select on public.training_fest_lauf to service_role;

-- Ergänzt am 22.12.2026: Liveticker (migrations/20261222_liveticker.sql)
-- 1. Zwischenstand, eine Zeile je Spiel
create table public.liveticker (
  spiel_id bigint primary key references public.spiele(id) on delete cascade,
  stand jsonb not null,
  aktualisiert timestamptz not null default now()
);
alter table public.liveticker enable row level security;
revoke all on table public.liveticker from public, anon, authenticated, service_role;
grant select, delete on table public.liveticker to authenticated;
grant select, insert, update, delete on table public.liveticker to service_role;
create policy "mitglieder lesen" on public.liveticker for select to authenticated using ((select public.ist_mitglied()));
create policy "sportleitung löscht" on public.liveticker for delete to authenticated using ((select public.ist_sportleitung()));
-- Kein Recht zum Schreiben: das geht nur über liveticker_melden

-- 2. Der eine gültige Code. Gespeichert ist nur die Prüfsumme, sie ist für niemanden lesbar
create table public.liveticker_geraet (
  id boolean primary key default true check (id),
  pruefsumme bytea not null,
  erzeugt timestamptz not null default now(),
  zuletzt timestamptz
);
alter table public.liveticker_geraet enable row level security;
revoke all on table public.liveticker_geraet from public, anon, authenticated, service_role;
grant select (id, erzeugt, zuletzt), delete on table public.liveticker_geraet to authenticated;
create policy "sportleitung liest" on public.liveticker_geraet for select to authenticated using ((select public.ist_sportleitung()));
create policy "sportleitung löscht" on public.liveticker_geraet for delete to authenticated using ((select public.ist_sportleitung()));

-- 3. Neuen Code erzeugen (der alte gilt dann nicht mehr). Er wird nur dieses eine Mal angezeigt
create function public.liveticker_code() returns text
language plpgsql security definer set search_path to '' as $$
declare zeichen constant text := '0123456789ABCDEFGHJKMNPQRSTVWXYZ'; zufall bytea := extensions.gen_random_bytes(16); code text := '';
begin
  if not public.ist_sportleitung() then raise exception 'Nur Vorstände und Sportwarte dürfen den Streaming-PC verbinden.'; end if;
  for i in 0..15 loop code := code || substr(zeichen, (get_byte(zufall, i) & 31) + 1, 1); end loop;
  insert into public.liveticker_geraet (id, pruefsumme) values (true, sha256(convert_to(code, 'UTF8')))
    on conflict (id) do update set pruefsumme = excluded.pruefsumme, erzeugt = now(), zuletzt = null;
  return regexp_replace(code, '(.{4})(?=.)', '\1-', 'g');
end $$;

-- Prüft den Code, nur für die beiden Funktionen darunter
create function public.liveticker_code_pruefen(code text) returns void
language plpgsql security definer set search_path to '' as $$
begin
  update public.liveticker_geraet set zuletzt = now()
   where pruefsumme = sha256(convert_to(regexp_replace(upper(left(code, 40)), '[^0-9A-Z]', '', 'g'), 'UTF8'));
  if not found then raise exception 'Der Code ist nicht gültig. Bitte in der App einen neuen erzeugen.'; end if;
end $$;

-- 4. Die nächsten Heimspiele zur Auswahl am Streaming-PC (stehen so auch im öffentlichen Spielplan)
create function public.liveticker_spiele(code text) returns table (id bigint, mannschaft smallint, gegner text, anpfiff timestamptz)
language plpgsql security definer set search_path to '' as $$
begin
  perform public.liveticker_code_pruefen(code);
  return query select s.id, s.mannschaft, s.gegner, s.anpfiff from public.spiele s
    where s.heim and s.anpfiff between now() - interval '12 hours' and now() + interval '21 days' order by s.anpfiff, s.mannschaft;
end $$;

-- 5. Zwischenstand melden
create function public.liveticker_melden(code text, spiel bigint, neu jsonb) returns void
language plpgsql security definer set search_path to '' as $$
begin
  perform public.liveticker_code_pruefen(code);
  if jsonb_typeof(neu) is distinct from 'object' or octet_length(neu::text) > 8000 then raise exception 'Der Zwischenstand hat ein falsches Format.'; end if;
  if not exists (select 1 from public.spiele s where s.id = spiel and s.heim
                   and now() between s.anpfiff - interval '3 hours' and s.anpfiff + interval '12 hours') then
    raise exception 'Übertragen geht nur bei Heimspielen, ab 3 Stunden vor Beginn.';
  end if;
  insert into public.liveticker (spiel_id, stand) values (spiel, neu)
    on conflict (spiel_id) do update set stand = excluded.stand, aktualisiert = now();
  -- Alte Zwischenstände (mit Namen der Gegner) werden nicht aufgehoben
  delete from public.liveticker where aktualisiert < now() - interval '14 days';
end $$;

revoke all on function public.liveticker_code(), public.liveticker_code_pruefen(text), public.liveticker_spiele(text),
  public.liveticker_melden(text, bigint, jsonb) from public, anon, authenticated, service_role;
grant execute on function public.liveticker_code() to authenticated;
-- anon: das Programm hat kein App-Konto, es weist sich mit dem Code aus
grant execute on function public.liveticker_spiele(text), public.liveticker_melden(text, bigint, jsonb) to anon;

-- ========== Wurfauswertung (Migration 20261224_wurfauswertung.sql) ==========
-- Migration „wurfauswertung“ (vorbereitet am 24.12.2026)
-- Durchgänge aus Training und Heimspielen, vom Programm am Streaming-PC gemeldet (mit dem vorhandenen Liveticker-Code).
-- Jedes Mitglied kann einen Durchgang aus dem Training einem Namen zuordnen, auch für andere. Danach steht er bei den Trainingsergebnissen.
-- Die einzelnen Würfe sieht nur die Person selbst. Videos kommen nie in die App.
-- Ändert keine vorhandenen Daten.

-- 1. Summen je Durchgang
create table public.wurf_durchgaenge (
  id bigint generated always as identity primary key,
  quelle text not null unique check (length(quelle) <= 80),        -- Kennung vom Streaming-PC, damit nichts doppelt ankommt
  art text not null check (art in ('training', 'spiel')),
  datum date not null,
  titel text not null default '' check (length(titel) <= 80),
  name text not null default '' check (length(name) <= 60),         -- am PC eingetragener Name, „Nachname, Vorname“
  wurf smallint not null check (wurf between 1 and 120),
  ges integer not null check (ges between 0 and 1080),
  volle integer check (volle >= 0),                                  -- volle und abr leer: Würfe rund um den Wechsel zum Abräumen nicht gesehen
  abr integer check (abr >= 0),
  fw integer not null check (fw between 0 and 120),
  profile_id uuid references public.profiles(id) on update cascade on delete cascade,
  zugeordnet_von uuid references public.profiles(id) on update cascade on delete set null,
  ergebnis_id bigint references public.training_ergebnisse(id) on delete set null,
  ergebnis_neu boolean not null default false,                       -- Trainingsergebnis wurde durch die Zuordnung angelegt
  aktualisiert timestamptz not null default now()
);
create index wurf_durchgaenge_profile_idx on public.wurf_durchgaenge (profile_id, datum desc);
create index wurf_durchgaenge_von_idx on public.wurf_durchgaenge (zugeordnet_von);
create index wurf_durchgaenge_ergebnis_idx on public.wurf_durchgaenge (ergebnis_id);
create index wurf_durchgaenge_datum_idx on public.wurf_durchgaenge (datum desc);
alter table public.wurf_durchgaenge enable row level security;
revoke all on table public.wurf_durchgaenge from public, anon, authenticated, service_role;
grant select on table public.wurf_durchgaenge to authenticated;
grant select, insert, update, delete on table public.wurf_durchgaenge to service_role;
create policy "mitglieder lesen" on public.wurf_durchgaenge for select to authenticated using ((select public.ist_mitglied()));
-- Kein Recht zum Schreiben: das geht nur über die Funktionen unten

-- 2. Die einzelnen Würfe, nur für die zugeordnete Person
create table public.wurf_details (
  durchgang_id bigint primary key references public.wurf_durchgaenge(id) on delete cascade,
  saetze jsonb not null
);
alter table public.wurf_details enable row level security;
revoke all on table public.wurf_details from public, anon, authenticated, service_role;
grant select on table public.wurf_details to authenticated;
grant select, insert, update, delete on table public.wurf_details to service_role;
create policy "nur eigene lesen" on public.wurf_details for select to authenticated using (
  (select public.ist_mitglied()) and exists (
    select 1 from public.wurf_durchgaenge d where d.id = durchgang_id and d.profile_id = (select auth.uid())));

-- 3. Setzt die Person eines Durchgangs und führt das Trainingsergebnis mit. Nur für die beiden Funktionen darunter
create function public.wurf_verknuepfen(durchgang bigint, profil uuid, von uuid, gerade_fertig boolean) returns void
language plpgsql security definer set search_path to '' as $$
declare d public.wurf_durchgaenge; e bigint; neu boolean := false;
begin
  select * into d from public.wurf_durchgaenge where id = durchgang for update;
  if d.profile_id is distinct from profil then
    if d.ergebnis_neu then delete from public.training_ergebnisse where id = d.ergebnis_id; end if;
    d.ergebnis_id := null; d.ergebnis_neu := false;
  end if;
  e := d.ergebnis_id; neu := d.ergebnis_neu;
  -- Trainingsergebnisse zählen je 120 Wurf
  if d.art = 'training' and profil is not null and d.wurf = 120 and e is null and (gerade_fertig or d.profile_id is distinct from profil) then
    -- Schon von Hand eingetragen? Dann nur ergänzen, nicht doppelt zählen
    select t.id into e from public.training_ergebnisse t
      where t.profile_id = profil and t.datum = d.datum and t.ges = d.ges
        and not exists (select 1 from public.wurf_durchgaenge x where x.ergebnis_id = t.id)
      order by t.id limit 1;
    if e is null then
      insert into public.training_ergebnisse (datum, profile_id, ges, volle, abr, fw)
        values (d.datum, profil, d.ges, d.volle, d.abr, d.fw) returning id into e;
      neu := true;
    else
      update public.training_ergebnisse t set volle = coalesce(t.volle, d.volle), abr = coalesce(t.abr, d.abr), fw = coalesce(t.fw, d.fw) where t.id = e;
    end if;
  end if;
  update public.wurf_durchgaenge set profile_id = profil, zugeordnet_von = von, ergebnis_id = e, ergebnis_neu = neu where id = durchgang;
end $$;

-- 4. Durchgang vom Streaming-PC annehmen. Ist dort ein Name eingetragen, wird er gleich zugeordnet
create function public.wurf_melden(code text, neu jsonb) returns void
language plpgsql security definer set search_path to '' as $$
declare d public.wurf_durchgaenge; alt_name text; alt_wurf smallint; pid uuid; treffer integer; tag date := (neu ->> 'datum')::date;
        heute date := (now() at time zone 'Europe/Berlin')::date;
begin
  perform public.liveticker_code_pruefen(code);
  if jsonb_typeof(neu -> 'saetze') is distinct from 'array' or octet_length(neu::text) > 40000 then raise exception 'Der Durchgang hat ein falsches Format.'; end if;
  if tag is null or tag not between heute - 14 and heute then raise exception 'Der Durchgang ist zu alt.'; end if;
  select x.name, x.wurf into alt_name, alt_wurf from public.wurf_durchgaenge x where x.quelle = neu ->> 'quelle';
  insert into public.wurf_durchgaenge as w (quelle, art, datum, titel, name, wurf, ges, volle, abr, fw)
    values (neu ->> 'quelle', neu ->> 'art', tag, coalesce(neu ->> 'titel', ''), coalesce(neu ->> 'name', ''), (neu ->> 'wurf')::smallint,
            (neu ->> 'ges')::integer, (neu ->> 'volle')::integer, (neu ->> 'abr')::integer, (neu ->> 'fw')::integer)
    on conflict (quelle) do update set name = excluded.name, wurf = excluded.wurf, ges = excluded.ges, volle = excluded.volle,
      abr = excluded.abr, fw = excluded.fw, aktualisiert = now()
    returning * into d;
  insert into public.wurf_details (durchgang_id, saetze) values (d.id, neu -> 'saetze')
    on conflict (durchgang_id) do update set saetze = excluded.saetze;
  -- Ein in der App gewählter Name bleibt, bis am PC ein anderer eingetragen wird
  if d.name <> '' and d.name is distinct from alt_name then
    select count(*), min(p.id::text)::uuid into treffer, pid from public.profiles p
      where lower(p.nachname || ', ' || p.vorname) = lower(d.name) and (p.freigegeben or not p.konto);
    if treffer = 1 then perform public.wurf_verknuepfen(d.id, pid, null, coalesce(alt_wurf < 120, false)); end if;
  elsif d.profile_id is not null and d.wurf = 120 and alt_wurf < 120 then   -- schon vor dem letzten Wurf zugeordnet
    perform public.wurf_verknuepfen(d.id, d.profile_id, d.zugeordnet_von, true);
  elsif d.ergebnis_neu then
    update public.training_ergebnisse t set ges = d.ges, volle = d.volle, abr = d.abr, fw = d.fw where t.id = d.ergebnis_id;
  end if;
  -- Aufräumen: nicht zugeordnete nach 14 Tagen, einzelne Würfe nach einem Jahr
  delete from public.wurf_durchgaenge x where x.profile_id is null and x.datum < heute - 14;
  delete from public.wurf_details x using public.wurf_durchgaenge w where w.id = x.durchgang_id and w.datum < heute - 365;
end $$;

-- 5. Zuordnen in der App: jedes Mitglied, auch für andere. Leeres Profil nimmt die Zuordnung zurück
create function public.wurf_zuordnen(durchgang bigint, profil uuid) returns void
language plpgsql security definer set search_path to '' as $$
declare d public.wurf_durchgaenge; ich uuid := (select auth.uid());
begin
  if not public.ist_mitglied() then raise exception 'Nur für Mitglieder.'; end if;
  select * into d from public.wurf_durchgaenge where id = durchgang for update;
  if not found then raise exception 'Diesen Durchgang gibt es nicht mehr.'; end if;
  -- Ändern dürfen eine Zuordnung nur die Person selbst, wer sie gemacht hat, Vorstand und Sportwarte
  if d.profile_id is not null and ich is distinct from d.profile_id and ich is distinct from d.zugeordnet_von and not public.ist_sportleitung() then
    raise exception 'Dieser Durchgang ist schon zugeordnet.';
  end if;
  if profil is not null and not exists (select 1 from public.profiles p where p.id = profil and (p.freigegeben or not p.konto)) then
    raise exception 'Dieses Mitglied gibt es nicht.';
  end if;
  perform public.wurf_verknuepfen(durchgang, profil, ich, false);
end $$;

revoke all on function public.wurf_verknuepfen(bigint, uuid, uuid, boolean), public.wurf_melden(text, jsonb), public.wurf_zuordnen(bigint, uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.wurf_zuordnen(bigint, uuid) to authenticated;
-- anon: das Programm hat kein App-Konto, es weist sich mit dem Code aus
grant execute on function public.wurf_melden(text, jsonb) to anon;

-- ========== Freigabe der einzelnen Würfe (Migration 20261224_wurf_freigaben.sql) ==========
-- Migration „wurf_freigaben“ (vorbereitet am 24.12.2026)
-- Die einzelnen Würfe sieht bisher nur die zugeordnete Person. Neu: der Admin sieht alle, um Erkennungsfehler zu prüfen,
-- und jeder kann seine Würfe für alle Mitglieder freigeben und das jederzeit zurücknehmen. Ändert keine vorhandenen Daten.

-- 1. Wer seine Würfe freigegeben hat. Kein Eintrag heißt: nicht freigegeben
create table public.wurf_freigaben (
  profile_id uuid primary key references public.profiles(id) on update cascade on delete cascade,
  seit timestamptz not null default now()
);
alter table public.wurf_freigaben enable row level security;
revoke all on table public.wurf_freigaben from public, anon, authenticated, service_role;
grant select, delete on table public.wurf_freigaben to authenticated;
grant insert (profile_id) on table public.wurf_freigaben to authenticated;
grant select, insert, update, delete on table public.wurf_freigaben to service_role;
create policy "mitglieder lesen" on public.wurf_freigaben for select to authenticated using ((select public.ist_mitglied()));
-- Freigeben und zurücknehmen kann nur die Person selbst, auch kein Amt und kein Admin für andere
create policy "selbst freigeben" on public.wurf_freigaben for insert to authenticated with check ((select public.ist_mitglied()) and profile_id = (select auth.uid()));
create policy "selbst zurücknehmen" on public.wurf_freigaben for delete to authenticated using ((select public.ist_mitglied()) and profile_id = (select auth.uid()));

-- 2. Einzelne Würfe lesen: die Person selbst, der Admin und bei Freigabe alle Mitglieder
drop policy "nur eigene lesen" on public.wurf_details;
create policy "eigene, freigegebene und admin lesen" on public.wurf_details for select to authenticated using (
  (select public.ist_mitglied()) and ((select public.ist_admin()) or exists (
    select 1 from public.wurf_durchgaenge d where d.id = durchgang_id
      and (d.profile_id = (select auth.uid()) or exists (select 1 from public.wurf_freigaben f where f.profile_id = d.profile_id)))));

-- RÜCKNAHME:
-- drop policy "eigene, freigegebene und admin lesen" on public.wurf_details;
-- create policy "nur eigene lesen" on public.wurf_details for select to authenticated using (
--   (select public.ist_mitglied()) and exists (select 1 from public.wurf_durchgaenge d where d.id = durchgang_id and d.profile_id = (select auth.uid())));
-- drop table public.wurf_freigaben;

-- Ergänzt am 25.12.2026: Grenzen für Profile, die aus der App angelegt oder geändert werden (Migration „profile_absichern“)
-- Bewusst ohne „security definer“: sonst wäre current_user immer der Eigentümer
create or replace function public.profil_grenzen() returns trigger
language plpgsql set search_path to 'public' as $$
begin
  if current_user <> 'authenticated' then return new; end if;
  if tg_op = 'INSERT' then
    if new.konto or new.admin or new.freigegeben or new.amt is not null or new.rolle = 'vorstand' then
      raise exception 'Neue Spieler werden ohne Konto, Amt und Freigabe angelegt.';
    end if;
    return new;
  end if;
  if new.id is distinct from old.id then raise exception 'Die Kennung eines Profils lässt sich nicht ändern.'; end if;
  if new.konto is distinct from old.konto and (new.konto or old.freigegeben or not public.ist_vorstand()) then
    raise exception 'Das Konto lässt sich hier nicht ändern.';
  end if;
  return new;
end $$;
revoke all on function public.profil_grenzen() from public, anon, authenticated, service_role;

drop trigger if exists profil_grenzen on public.profiles;
create trigger profil_grenzen before insert or update on public.profiles
  for each row execute function public.profil_grenzen();

-- ========== Nachricht nach dem Durchgang (Migration 20261225_wurf_nachricht.sql, Cron-Job in cron_jobs.sql) ==========
-- Migration „wurf_nachricht“ (vorbereitet am 25.12.2026)
-- Nachricht nach dem Durchgang: „Deine Würfe sind da“. Steht der Name fest, geht sie an diese Person. Im Training ohne Namen geht sie an alle,
-- die für die Uhrzeit in der Trainingsumfrage stehen, mit der Bitte, den Durchgang zuzuordnen.
-- Keine neuen Rechte für Mitglieder, ändert keine vorhandenen Daten.

-- 1. Merken, was schon gemeldet ist
alter table public.wurf_durchgaenge
  add column gemeldet_an uuid,               -- diese Person hat die Nachricht bekommen; wird anders zugeordnet, bekommt sie die richtige Person
  add column umfrage_am timestamptz;         -- ohne Namen: Nachricht an die Eingetragenen der Trainingsumfrage

-- 2. Was ist jetzt fällig? Fertig heißt 120 Wurf oder seit 20 Minuten kein neuer Stand (ein Satz dauert höchstens 12 Minuten).
create function public.wurf_faellig() returns setof public.wurf_durchgaenge
language sql stable security definer set search_path to '' as $$
  select d.* from public.wurf_durchgaenge d, (select (now() at time zone 'Europe/Berlin')::date as heute) h
  where (d.wurf = 120 or d.aktualisiert < now() - interval '20 minutes')
    and case when d.profile_id is not null
      -- wer sich selbst zugeordnet hat, weiß es schon
      then d.datum >= h.heute - 1 and d.gemeldet_an is distinct from d.profile_id and d.zugeordnet_von is distinct from d.profile_id
      else d.art = 'training' and d.datum = h.heute and d.umfrage_am is null end
    and not exists (select 1 from public.einstellungen e where e.schluessel = 'push_aus' and e.wert @> '["wuerfe"]')
$$;

-- 3. Fällige Nachrichten abholen und gleich als gemeldet vermerken, damit nichts doppelt ankommt. ges leer heißt: Name fehlt noch
create function public.wurf_nachrichten() returns table (an uuid[], ges integer, titel text)
language plpgsql security definer set search_path to '' as $$
declare d public.wurf_durchgaenge; ende timestamp; zeit smallint;
begin
  perform pg_advisory_xact_lock(hashtext('wurf_nachrichten'));
  for d in select * from public.wurf_faellig() f order by f.id loop
    if d.profile_id is not null then
      update public.wurf_durchgaenge w set gemeldet_an = d.profile_id where w.id = d.id;
      an := array[d.profile_id]; ges := d.ges; titel := case when d.art = 'spiel' then d.titel else 'im Training' end;
      return next;
    else
      update public.wurf_durchgaenge w set umfrage_am = now() where w.id = d.id;
      -- Uhrzeit der Umfrage, zu der dieser Durchgang passt: die letzte, die 30 Minuten bis 2 Stunden vor dem Ende begann
      ende := d.aktualisiert at time zone 'Europe/Berlin';
      select max(t.uhrzeit) into zeit from public.training t
        where t.datum = d.datum and t.datum + make_interval(hours => t.uhrzeit) between ende - interval '2 hours' and ende - interval '30 minutes';
      -- je Person und Tag nur einmal, und nicht an Leute, deren Durchgang schon einen Namen hat
      with neu as (
        insert into public.meldungen (schluessel)
          select 'wuerfe-' || d.datum || '-' || t.profile_id from public.training t
          where t.datum = d.datum and t.uhrzeit = zeit
            and not exists (select 1 from public.wurf_durchgaenge x where x.profile_id = t.profile_id and x.datum = d.datum)
          on conflict do nothing returning right(schluessel, 36)::uuid as p)
      select array_agg(neu.p) into an from neu;
      if an is not null then ges := null; titel := ''; return next; end if;
    end if;
  end loop;
end $$;

-- Nur für die Push-Funktion, nicht aus der App aufrufbar
revoke all on function public.wurf_faellig(), public.wurf_nachrichten() from public, anon, authenticated, service_role;
grant execute on function public.wurf_nachrichten() to service_role;

-- Ergänzt am 25.12.2026: Spielprotokolle (migrations/20261225_spiel_protokolle.sql)
create table public.spiel_protokolle (
  spiel_id bigint primary key references public.spiele(id) on delete cascade,
  daten jsonb not null,
  aktualisiert timestamptz not null default now()
);
alter table public.spiel_protokolle enable row level security;
revoke all on table public.spiel_protokolle from public, anon, authenticated, service_role;
grant select on table public.spiel_protokolle to authenticated;
grant select, insert, update, delete on table public.spiel_protokolle to service_role;
create policy "mitglieder lesen" on public.spiel_protokolle for select to authenticated using ((select public.ist_mitglied()));
-- Kein Recht zum Schreiben: das geht nur über die Funktion darunter

create function public.spiel_protokoll_melden(code text, spiel bigint, neu jsonb) returns void
language plpgsql security definer set search_path to '' as $$
begin
  perform public.liveticker_code_pruefen(code);
  if jsonb_typeof(neu -> 'teams') is distinct from 'array' or jsonb_array_length(neu -> 'teams') <> 2 or octet_length(neu::text) > 30000 then
    raise exception 'Das Spielprotokoll hat ein falsches Format.';
  end if;
  if not exists (select 1 from public.spiele s where s.id = spiel and s.heim and s.anpfiff < now() + interval '3 hours') then
    raise exception 'Dieses Heimspiel gibt es nicht.';
  end if;
  if not exists (select 1 from public.spiele s where s.id = spiel and s.anpfiff > now() - interval '14 days') then
    raise exception 'Das Spiel ist zu alt.';
  end if;
  insert into public.spiel_protokolle (spiel_id, daten) values (spiel, neu)
    on conflict (spiel_id) do update set daten = excluded.daten, aktualisiert = now();
end $$;
revoke all on function public.spiel_protokoll_melden(text, bigint, jsonb) from public, anon, authenticated, service_role;
-- anon: das Programm hat kein App-Konto, es weist sich mit dem Code aus
grant execute on function public.spiel_protokoll_melden(text, bigint, jsonb) to anon;

--
-- Ergänzt am 26.12.2026: Pokal (migrations/20261226_pokal.sql)
--
-- 1. Pokalspiele
create table public.pokalspiele (
  id bigint generated always as identity primary key,
  anpfiff timestamptz not null,
  runde text not null default '' check (length(runde) <= 40),
  ort text not null default '' check (length(ort) <= 60),
  mannschaften smallint[] not null default '{1}' check (mannschaften in ('{1}', '{2}', '{1,2}')),   -- unsere Pokal-Mannschaften, beide zusammen gibt es nur im Finale
  gegner jsonb not null default '[]' check (octet_length(gegner::text) <= 1000 and coalesce(jsonb_path_match(gegner,   -- bis zu drei: [{"n": Mannschaft, "l": Liga}]
    'strict $.type() == "array" && $.size() <= 3 && !exists($[*] ? (!(@.n.type() == "string" && @.l.type() == "string") || (@.n.type() == "string" && @.l.type() == "string") is unknown))', '{}', true), false)),
  test boolean not null default false,
  stand jsonb,
  aktualisiert timestamptz
);
alter table public.pokalspiele enable row level security;
revoke all on table public.pokalspiele from public, anon, authenticated, service_role;
-- stand und aktualisiert schreibt nur pokal_melden, test lässt sich nachträglich nicht ändern
grant select, delete, insert (anpfiff, runde, ort, mannschaften, gegner, test), update (anpfiff, runde, ort, mannschaften, gegner) on table public.pokalspiele to authenticated;
grant select, insert, update, delete on table public.pokalspiele to service_role;
create policy "mitglieder lesen, test nur admin" on public.pokalspiele for select to authenticated
  using ((not test and (select public.ist_mitglied())) or (select public.ist_admin()));
create policy "sportleitung legt an" on public.pokalspiele for insert to authenticated
  with check ((not test and (select public.ist_sportleitung())) or (select public.ist_admin()));
create policy "sportleitung ändert" on public.pokalspiele for update to authenticated
  using ((not test and (select public.ist_sportleitung())) or (select public.ist_admin()))
  with check ((not test and (select public.ist_sportleitung())) or (select public.ist_admin()));
create policy "sportleitung löscht" on public.pokalspiele for delete to authenticated
  using ((not test and (select public.ist_sportleitung())) or (select public.ist_admin()));

-- 2. Die nächsten Pokalspiele zur Auswahl am Streaming-PC. Dabei verschwinden die Namen der anderen Vereine aus alten Ständen (nach 14 Tagen)
create function public.pokal_spiele(code text) returns table (id bigint, anpfiff timestamptz, runde text, test boolean, mannschaften smallint[], gegner jsonb)
language plpgsql security definer set search_path to '' as $$
begin
  perform public.liveticker_code_pruefen(code);
  update public.pokalspiele p set stand = jsonb_set(p.stand, '{namenlos}', 'true') || jsonb_build_object('vereine', (
      select jsonb_agg(case when v.x ->> 'n' ilike '%nordrach%' then v.x
                            else jsonb_set(v.x, '{s}', (select coalesce(jsonb_agg(s.x - 'n' order by s.nr), '[]') from jsonb_array_elements(v.x -> 's') with ordinality s(x, nr))) end order by v.nr)
        from jsonb_array_elements(p.stand -> 'vereine') with ordinality v(x, nr)))
   where p.aktualisiert < now() - interval '14 days' and p.stand is not null and not p.stand ? 'namenlos';
  return query select p.id, p.anpfiff, p.runde, p.test, p.mannschaften, p.gegner from public.pokalspiele p
    where p.anpfiff between now() - interval '12 hours' and now() + interval '21 days' order by p.anpfiff, p.id;
end $$;

-- 3. Zwischenstand melden
create function public.pokal_melden(code text, spiel bigint, neu jsonb) returns void
language plpgsql security definer set search_path to '' as $$
begin
  perform public.liveticker_code_pruefen(code);
  if octet_length(neu::text) > 8000 or not coalesce(jsonb_path_match(neu,
       'strict $.vereine.type() == "array" && $.vereine.size() >= 1 && $.vereine.size() <= 4 && !exists($.vereine[*] ? (@.type() != "object" || @.s.type() != "array")) && !exists($.vereine[*].s[*] ? (@.type() != "object"))',
       '{}', true), false) then
    raise exception 'Der Zwischenstand hat ein falsches Format.';
  end if;
  update public.pokalspiele p set stand = neu, aktualisiert = now()
   where p.id = spiel and now() between p.anpfiff - interval '3 hours' and p.anpfiff + interval '12 hours';
  if not found then raise exception 'Übertragen geht nur bei Pokalspielen, ab 3 Stunden vor Beginn.'; end if;
end $$;

revoke all on function public.pokal_spiele(text), public.pokal_melden(text, bigint, jsonb) from public, anon, authenticated, service_role;
-- anon: das Programm hat kein App-Konto, es weist sich mit dem Code aus
grant execute on function public.pokal_spiele(text), public.pokal_melden(text, bigint, jsonb) to anon;

-- Ergänzt am 27.12.2026: Lieder für die Probewürfe (migrations/20261231_lieder.sql, seit 28.12.2026 ohne Kennung von Spotify: 20261231_z_lieder_ohne_link.sql)
-- 1. Ein Lied je Mitglied
create table public.lieder (
  profile_id uuid primary key references public.profiles(id) on update cascade on delete cascade,
  titel text check (length(titel) between 1 and 100 and titel = btrim(titel) and titel !~ '[[:cntrl:]]'),
  -- Für diesen Spieltag ist die Frage auf der Startseite beantwortet oder weggetippt, z. B. 2026/2027-12
  gefragt text check (gefragt ~ '^\d{4}/\d{4}-\d{1,2}$'),
  geaendert timestamptz not null default now()
);
alter table public.lieder enable row level security;
revoke all on table public.lieder from public, anon, authenticated, service_role;
grant select, insert, update, delete on table public.lieder to authenticated;
grant select, insert, update, delete on table public.lieder to service_role;
create policy "mitglieder lesen" on public.lieder for select to authenticated using ((select public.ist_mitglied()));
create policy "eigenes eintragen" on public.lieder for insert to authenticated
  with check ((select public.ist_mitglied()) and profile_id = (select auth.uid()));
create policy "eigenes ändern" on public.lieder for update to authenticated
  using ((select public.ist_mitglied()) and profile_id = (select auth.uid()))
  with check ((select public.ist_mitglied()) and profile_id = (select auth.uid()));
create policy "eigenes entfernen, sportleitung jedes" on public.lieder for delete to authenticated
  using (((select public.ist_mitglied()) and profile_id = (select auth.uid())) or (select public.ist_sportleitung()));

-- 2. Lieder für den Streaming-PC: [{"n": "Nachname, Vorname", "p": Platz in der Aufstellung (0 bis 5) oder null, "t": Name des Liedes}]
-- Nur mit gültigem Code und nur rund um ein Heimspiel (wie liveticker_melden), sonst null.
-- Auch Mitglieder ohne Platz, falls kurzfristig jemand einspringt: Am PC gilt der Name, der dort steht
create function public.liveticker_lieder(code text, spiel bigint) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare aus jsonb;
begin
  perform public.liveticker_code_pruefen(code);
  if not exists (select 1 from public.spiele s where s.id = spiel and s.heim
                   and now() between s.anpfiff - interval '3 hours' and s.anpfiff + interval '12 hours') then return null; end if;
  select coalesce(jsonb_agg(jsonb_build_object('n', left(p.nachname || ', ' || p.vorname, 40), 'p', a.position - 1, 't', l.titel)
                            order by a.position nulls last, p.nachname, p.vorname), '[]'::jsonb) into aus
    from public.lieder l join public.profiles p on p.id = l.profile_id and p.freigegeben
    left join public.aufstellung a on a.spiel_id = spiel and a.profile_id = l.profile_id and a.position between 1 and 6
    where l.titel is not null;
  return aus;
end $$;
revoke all on function public.liveticker_lieder(text, bigint) from public, anon, authenticated, service_role;
-- anon: das Programm hat kein App-Konto, es weist sich mit dem Code aus
grant execute on function public.liveticker_lieder(text, bigint) to anon;

-- Aufstellung aus der App für den Streaming-PC (Migration 20261231_z_liveticker_aufstellung.sql): {"1": "Nachname, Vorname", ..., "7": Ersatz}
create function public.liveticker_aufstellung(code text, spiel bigint) returns jsonb
language plpgsql security definer set search_path to '' as $$
begin
  perform public.liveticker_code_pruefen(code);
  -- dieselben Spiele, die der PC auch zur Auswahl bekommt (liveticker_spiele)
  if not exists (select 1 from public.spiele s where s.id = spiel and s.heim
                   and s.anpfiff between now() - interval '12 hours' and now() + interval '21 days') then return null; end if;
  return (select coalesce(jsonb_object_agg(a.position::text, left(p.nachname || ', ' || p.vorname, 40)), '{}'::jsonb)
            from public.aufstellung a join public.profiles p on p.id = a.profile_id where a.spiel_id = spiel);
end $$;

revoke all on function public.liveticker_aufstellung(text, bigint) from public, anon, authenticated, service_role;
-- anon: das Programm hat kein App-Konto, es weist sich mit dem Code aus
grant execute on function public.liveticker_aufstellung(text, bigint) to anon;

-- Verbandsdaten für den Streaming-PC (Migration 20261231_z_liveticker_verband.sql), Inhalt nie im Repository
create schema intern;
revoke all on schema intern from public, anon, authenticated, service_role;

create table intern.verband (
  art    text primary key check (art in ('spieler', 'spielplan')),
  inhalt text not null,          -- eine Zeile je Spieler oder Spiel
  am     timestamptz not null default now()
);
alter table intern.verband enable row level security;   -- ohne Regel: niemand liest direkt
revoke all on intern.verband from public, anon, authenticated, service_role;

-- bekannt: {"spieler": Pruefsumme, "spielplan": Pruefsumme} vom PC. Zurueck kommt nur, was sich geaendert hat: {"spieler": {"stand", "inhalt"}}
create function public.liveticker_verband(code text, bekannt jsonb) returns jsonb
language plpgsql security definer set search_path to '' as $$
begin
  perform public.liveticker_code_pruefen(code);
  return (select coalesce(jsonb_object_agg(v.art, jsonb_build_object('stand', md5(v.inhalt), 'inhalt', v.inhalt)), '{}'::jsonb)
            from intern.verband v where md5(v.inhalt) is distinct from bekannt->>v.art);
end $$;
revoke all on function public.liveticker_verband(text, jsonb) from public, anon, authenticated, service_role;
-- anon: das Programm hat kein App-Konto, es weist sich mit dem Code aus
grant execute on function public.liveticker_verband(text, jsonb) to anon;

-- Trainings-Duelle (Migration 20261231_trainings_duell.sql, dort auch der Zeitplan für die Nachrichten)
create table public.duelle (
  id bigint generated always as identity primary key,
  von uuid not null references public.profiles(id) on update cascade on delete cascade,
  an uuid not null references public.profiles(id) on update cascade on delete cascade,
  erstellt timestamptz not null default now(),
  angenommen timestamptz,
  abgelehnt timestamptz,
  gemeldet smallint not null default 0,          -- schon verschickte Nachricht: 1 Anfrage, 2 angenommen, 3 Ergebnis
  check (von <> an),
  check (angenommen is null or abgelehnt is null)
);
create index duelle_von_idx on public.duelle (von);
create index duelle_an_idx on public.duelle (an);
alter table public.duelle enable row level security;
revoke all on table public.duelle from public, anon, authenticated, service_role;
grant select on table public.duelle to authenticated;
grant select, insert, update, delete on table public.duelle to service_role;
create policy "angenommene alle, anfragen nur beteiligte" on public.duelle for select to authenticated using (
  (select public.ist_mitglied()) and (angenommen is not null or (select auth.uid()) in (von, an)));

-- Stand jedes Duells, immer frisch aus den Trainingsergebnissen: Wird ein Ergebnis berichtigt, stimmt auch das Duell.
-- Es zählt der erste Durchgang des Tages, der nach dem Annehmen eingetragen wurde. security_invoker: Es gelten die Rechte dessen, der fragt.
create view public.duell_stand with (security_invoker = true) as
select d.id, d.von, d.an, d.erstellt, d.angenommen, d.gemeldet, t.datum as tag, t.ges_von, t.ges_an,
       case when d.angenommen is null then (d.erstellt at time zone 'Europe/Berlin')::date + 7 else f.ab + 14 end as frist,
       case when d.abgelehnt is not null then 'abgelehnt'
            when d.angenommen is null then case when d.erstellt > now() - interval '7 days' then 'angefragt' else 'abgelaufen' end
            when t.datum is not null then 'fertig'
            when (now() at time zone 'Europe/Berlin')::date <= f.ab + 14 then 'laeuft' else 'ohne' end as stand
  from public.duelle d
  cross join lateral (select (d.angenommen at time zone 'Europe/Berlin')::date as ab) f
  left join lateral (
    select a.datum, a.ges as ges_von, b.ges as ges_an
      from public.training_ergebnisse a join public.training_ergebnisse b on b.datum = a.datum
     where a.profile_id = d.von and b.profile_id = d.an and a.wurf = 120 and b.wurf = 120
       and a.datum between f.ab and f.ab + 14 and a.created_at >= d.angenommen and b.created_at >= d.angenommen
     order by a.datum, a.id, b.id limit 1) t on true;
revoke all on table public.duell_stand from public, anon, authenticated, service_role;
grant select on table public.duell_stand to authenticated, service_role;

create function public.duell_fordern(gegner uuid) returns void
language plpgsql security definer set search_path to '' as $$
declare ich uuid := (select auth.uid());
begin
  if not public.ist_mitglied() then raise exception 'Nur für Mitglieder.'; end if;
  if gegner is null or gegner = ich or not exists (select 1 from public.profiles p where p.id = gegner and p.konto and p.freigegeben) then
    raise exception 'Dieses Mitglied kannst du nicht herausfordern.';
  end if;
  perform pg_advisory_xact_lock(hashtext('duell'), hashtext(least(ich, gegner)::text || greatest(ich, gegner)::text));
  -- Eine Ablehnung gilt bis zum Ende der 7 Tage, damit niemand gleich noch einmal gefragt wird
  if exists (select 1 from public.duell_stand d where least(d.von, d.an) = least(ich, gegner) and greatest(d.von, d.an) = greatest(ich, gegner)
               and (d.stand in ('angefragt', 'laeuft') or d.stand = 'abgelehnt' and d.erstellt > now() - interval '7 days')) then
    raise exception 'Zwischen euch gibt es schon eine Anfrage oder ein laufendes Duell.';
  end if;
  insert into public.duelle (von, an) values (ich, gegner);
end $$;

create function public.duell_antworten(duell bigint, ja boolean) returns void
language plpgsql security definer set search_path to '' as $$
begin
  if not public.ist_mitglied() then raise exception 'Nur für Mitglieder.'; end if;
  if ja is null then raise exception 'Die Antwort fehlt.'; end if;
  update public.duelle d set angenommen = case when ja then now() end, abgelehnt = case when not ja then now() end
   where d.id = duell and d.an = (select auth.uid()) and d.angenommen is null and d.abgelehnt is null and d.erstellt > now() - interval '7 days';
  if not found then raise exception 'Diese Anfrage ist nicht mehr offen.'; end if;
end $$;

create function public.duell_zurueckziehen(duell bigint) returns void
language plpgsql security definer set search_path to '' as $$
begin
  if not public.ist_mitglied() then raise exception 'Nur für Mitglieder.'; end if;
  delete from public.duelle d where d.id = duell and d.von = (select auth.uid()) and d.angenommen is null and d.abgelehnt is null;
  if not found then raise exception 'Diese Anfrage ist nicht mehr offen.'; end if;
end $$;

revoke all on function public.duell_fordern(uuid), public.duell_antworten(bigint, boolean), public.duell_zurueckziehen(bigint) from public, anon, authenticated, service_role;
grant execute on function public.duell_fordern(uuid), public.duell_antworten(bigint, boolean), public.duell_zurueckziehen(bigint) to authenticated;

-- Nachrichten: Anfrage an den Gefragten, Zusage an den Herausforderer, Ergebnis an beide. Jede nur einmal.
create function public.duell_faellig() returns setof public.duell_stand
language sql stable security definer set search_path to '' as $$
  select d.* from public.duell_stand d
   where (d.stand = 'angefragt' and d.gemeldet < 1 or d.stand = 'laeuft' and d.gemeldet < 2 or d.stand = 'fertig' and d.gemeldet < 3)
     and not exists (select 1 from public.einstellungen e where e.schluessel = 'push_aus' and e.wert @> '["duell"]')
$$;
create function public.duell_nachrichten() returns table (art text, an uuid, gegner text, eigen integer, fremd integer)
language plpgsql security definer set search_path to '' as $$
declare d public.duell_stand; v text; a text;
begin
  perform pg_advisory_xact_lock(hashtext('duell_nachrichten'));
  for d in select * from public.duell_faellig() f order by f.id loop
    update public.duelle x set gemeldet = case d.stand when 'angefragt' then 1 when 'laeuft' then 2 else 3 end where x.id = d.id;
    select trim(p.vorname || ' ' || p.nachname) into v from public.profiles p where p.id = d.von;
    select trim(p.vorname || ' ' || p.nachname) into a from public.profiles p where p.id = d.an;
    if d.stand = 'angefragt' then return query select 'anfrage', d.an, v, null::integer, null::integer;
    elsif d.stand = 'laeuft' then return query select 'zusage', d.von, a, null::integer, null::integer;
    else return query values ('ergebnis', d.von, a, d.ges_von, d.ges_an), ('ergebnis', d.an, v, d.ges_an, d.ges_von); end if;
  end loop;
end $$;
revoke all on function public.duell_faellig(), public.duell_nachrichten() from public, anon, authenticated, service_role;
grant execute on function public.duell_nachrichten() to service_role;

-- Bestwerte aus Ligaspielen für den Streaming-PC (Migration 20261231_liveticker_bestwerte.sql)
create function public.liveticker_bestwerte(code text) returns jsonb
language plpgsql security definer set search_path to '' as $$
begin
  perform public.liveticker_code_pruefen(code);
  return jsonb_build_object(
    -- je Spieler: höchstes Ergebnis über 120 Wurf und Zahl der Ligaspiele
    'spieler', (select coalesce(jsonb_object_agg(x.name, jsonb_build_array(x.best, x.spiele)), '{}'::jsonb) from (
        select a.name, max(a.best) as best, greatest(sum(a.frueher), sum(a.jetzt)) as spiele from (
          select h.name, max(h.max) as best, sum(h.sp) as frueher, 0 as jetzt from public.vereins_historie h group by h.name
          union all
          select e.name, max(e.ges), 0, count(*) from public.ergebnisse e where e.gewertet and e.bahnen = 4 group by e.name) a
        group by a.name having max(a.best) > 0) x),
    -- je Mannschaft und Größe („1-6“, „3-4“), eine 4er-Mannschaft wird nie mit einer 6er verglichen
    'mannschaft', (select coalesce(jsonb_object_agg(y.art, y.best), '{}'::jsonb) from (
        select b.mannschaft || '-' || case when g.n <= 4 then 4 else 6 end as art, max(b.holz_wir) as best
        from public.spielberichte b
        join (select e.bericht_id, count(*) as n from public.ergebnisse e where e.gewertet group by e.bericht_id) g on g.bericht_id = b.id
        where b.mannschaft is not null and b.holz_wir > 0 group by 1) y));
end $$;

revoke all on function public.liveticker_bestwerte(text) from public, anon, authenticated, service_role;
-- anon: das Programm hat kein App-Konto, es weist sich mit dem Code aus
grant execute on function public.liveticker_bestwerte(text) to anon;

-- Durchgänge ohne Namen löschen (Migration 20261231_z_wurf_loeschen.sql, dort auch die aktuelle Fassung von wurf_melden)
-- 1. Merkzettel, damit der Streaming-PC einen gelöschten Durchgang nicht noch einmal anlegt. Keine Namen und keine Ergebnisse,
-- nur Kennung, Wurfzahl und Tag; nach 14 Tagen räumt wurf_melden() auf
create table public.wurf_geloescht (
  quelle text primary key,
  wurf smallint not null,
  datum date not null
);
alter table public.wurf_geloescht enable row level security;
-- Keine Policy und keine Rechte: nur die beiden Funktionen hier greifen darauf zu
revoke all on table public.wurf_geloescht from public, anon, authenticated, service_role;

-- 2. Löschen, nur Admin und nur ohne Namen. Die einzelnen Würfe (wurf_details) gehen durch die Kaskade mit
create function public.wurf_loeschen(durchgang bigint) returns void
language plpgsql security definer set search_path to '' as $$
declare d public.wurf_durchgaenge; q text;
begin
  if not public.ist_admin() then raise exception 'Nur der Admin darf Durchgänge löschen.'; end if;
  select w.quelle into q from public.wurf_durchgaenge w where w.id = durchgang;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(q, 0));   -- wie in wurf_melden()
  select * into d from public.wurf_durchgaenge w where w.id = durchgang for update;
  if not found then raise exception 'Diesen Durchgang gibt es nicht mehr.'; end if;
  if d.profile_id is not null then raise exception 'Dieser Durchgang hat inzwischen einen Namen und bleibt.'; end if;
  insert into public.wurf_geloescht as g (quelle, wurf, datum) values (d.quelle, d.wurf, d.datum)
    on conflict (quelle) do update set wurf = excluded.wurf, datum = excluded.datum;
  delete from public.wurf_durchgaenge w where w.id = durchgang;
end $$;
revoke all on function public.wurf_loeschen(bigint) from public, anon, authenticated, service_role;
grant execute on function public.wurf_loeschen(bigint) to authenticated;

-- Beginn, Ende und Startbahn je Durchgang (Migration 20261231_z_wurf_zeit.sql, dort auch die aktuelle Fassung von wurf_melden)
alter table public.wurf_durchgaenge
  add column beginn timestamptz,                                      -- erster gewerteter Wurf
  add column ende timestamptz,                                        -- letzter Wurf
  add column bahn smallint check (bahn between 1 and 4);              -- Bahn des ersten Satzes, nur im Training

-- Von Hand gelöste Kegel je Bahn und Tag (Migration 20261231_zzz_haenger.sql)
create table public.bahn_haenger (
  datum date primary key,
  wuerfe integer[] not null check (cardinality(wuerfe) = 4 and 0 <= all (wuerfe)),   -- gespielte Würfe auf Bahn 1 bis 4
  haenger jsonb not null check (jsonb_typeof(haenger) = 'array'),                    -- [{"b": Bahn, "z": Unixzeit, "d": Sekunden, "n": Wurf, "hand": true, "a": "t" Training oder "w" Wettkampf, "s": Spiel}]
  aktualisiert timestamptz not null default now()
);
alter table public.bahn_haenger enable row level security;
revoke all on table public.bahn_haenger from public, anon, authenticated, service_role;
grant select on table public.bahn_haenger to authenticated;
grant select, insert, update, delete on table public.bahn_haenger to service_role;
create policy "mitglieder lesen" on public.bahn_haenger for select to authenticated using ((select public.ist_mitglied()));
-- Kein Recht zum Schreiben: das geht nur über haenger_melden

-- 2. Einen Tag vom Streaming-PC annehmen. Er meldet immer den ganzen Tag, so kommen auch Berichtigungen an
create function public.haenger_melden(code text, neu jsonb) returns void
language plpgsql security definer set search_path to '' as $$
declare tag date; heute date := (now() at time zone 'Europe/Berlin')::date; liste jsonb;
begin
  perform public.liveticker_code_pruefen(code);
  if jsonb_typeof(neu -> 'haenger') is distinct from 'array' or jsonb_typeof(neu -> 'wuerfe') is distinct from 'array'
     or octet_length(neu::text) > 20000 then raise exception 'Die Hänger haben ein falsches Format.'; end if;
  tag := (neu ->> 'tag')::date;
  if tag is null or tag not between heute - 14 and heute then raise exception 'Der Tag ist zu alt.'; end if;
  -- nur die bekannten Felder, alles als Zahl
  select coalesce(jsonb_agg(jsonb_build_object('b', (h ->> 'b')::smallint, 'z', (h ->> 'z')::bigint, 'd', (h ->> 'd')::integer,
      'n', (h ->> 'n')::smallint, 'hand', coalesce((h ->> 'hand')::boolean, false),
      'a', case when h ->> 'a' in ('t', 'w') then h ->> 'a' end, 's', (h ->> 's')::bigint) order by (h ->> 'z')::bigint), '[]'::jsonb)
    into liste from jsonb_array_elements(neu -> 'haenger') h;
  if exists (select 1 from jsonb_array_elements(liste) h where (h ->> 'b')::smallint not between 1 and 4 or h ->> 'b' is null or h ->> 'z' is null) then
    raise exception 'Die Hänger haben ein falsches Format.'; end if;
  insert into public.bahn_haenger (datum, wuerfe, haenger)
    values (tag, array(select w::integer from jsonb_array_elements_text(neu -> 'wuerfe') with ordinality x(w, nr) order by nr), liste)
    on conflict (datum) do update set wuerfe = excluded.wuerfe, haenger = excluded.haenger, aktualisiert = now();
end $$;
revoke all on function public.haenger_melden(text, jsonb) from public, anon, authenticated, service_role;
-- anon: das Programm hat kein App-Konto, es weist sich mit dem Code aus
grant execute on function public.haenger_melden(text, jsonb) to anon;

-- Training im Video (Migration 20261231_zz_training_stream.sql)
-- 1. Videos: Kennung bei YouTube, Beginn und Ende. Mitglieder lesen sie 14 Tage lang, schreiben kann nur der Streaming-PC über die Funktion unten
create table public.training_videos (
  id text primary key check (id ~ '^[A-Za-z0-9_-]{11}$'),
  datum date not null,
  beginn timestamptz not null,
  ende timestamptz
);
create index training_videos_datum on public.training_videos (datum);
alter table public.training_videos enable row level security;
revoke all on public.training_videos from anon, authenticated;
grant select on public.training_videos to authenticated;
create policy "mitglieder lesen" on public.training_videos for select to authenticated
  using ((select public.ist_mitglied()) and datum >= (now() at time zone 'Europe/Berlin')::date - 14);

-- 2. Der Streaming-PC meldet Videos. Er erfährt, wie viele heute angemeldet sind (keine Namen) und welche Videos er löschen soll
create function public.training_stream(code text, neu jsonb) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare heute date := (now() at time zone 'Europe/Berlin')::date;
begin
  perform public.liveticker_code_pruefen(code);
  if octet_length(neu::text) > 8000 or jsonb_typeof(coalesce(neu -> 'videos', '[]')) <> 'array' or jsonb_typeof(coalesce(neu -> 'geloescht', '[]')) <> 'array' then
    raise exception 'Die Meldung hat ein falsches Format.'; end if;
  insert into public.training_videos as v (id, datum, beginn, ende)
    select x ->> 'id', (to_timestamp((x ->> 'von')::bigint) at time zone 'Europe/Berlin')::date, to_timestamp((x ->> 'von')::bigint), to_timestamp((x ->> 'bis')::bigint)
      from jsonb_array_elements(coalesce(neu -> 'videos', '[]')) x
      where (x ->> 'von')::bigint between extract(epoch from now()) - 15 * 86400 and extract(epoch from now()) + 600
    on conflict (id) do update set beginn = excluded.beginn, datum = excluded.datum, ende = coalesce(excluded.ende, v.ende);
  delete from public.training_videos v where v.id in (select jsonb_array_elements_text(coalesce(neu -> 'geloescht', '[]')));
  return jsonb_build_object(
    'angemeldet', (select count(*) from public.training t where t.datum = heute),
    'weg', (select coalesce(jsonb_agg(v.id), '[]') from public.training_videos v where v.datum < heute - 14));
end $$;
revoke all on function public.training_stream(text, jsonb) from public, authenticated;
grant execute on function public.training_stream(text, jsonb) to anon;   -- der PC meldet sich nur mit dem Code an

-- Grenzen, Eindeutigkeit und Aufräumen (Migration 20261231_zzzz_pruefung_v195.sql); ersetzt die älteren Fassungen von profil_schutz, cron_senden, mitfahrt_platz und abwesenheit_geaendert weiter oben

-- Wann eine Registrierung gemeldet wurde, setzt nur die Push-Funktion.
create or replace function public.profil_schutz()
 returns trigger language plpgsql security definer set search_path to 'public'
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
    if old.freigegeben then
      new.vorname := old.vorname; new.nachname := old.nachname;
    end if;
  elsif not public.darf_aemter() then
    new.amt := old.amt; new.admin := old.admin;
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

-- Längengrenzen für Namen und „Bestleistung wann / wo“ (längster Wert heute: 12 und 40 Zeichen)
alter table public.profiles
  add constraint profiles_vorname_laenge check (length(vorname) <= 40),
  add constraint profiles_nachname_laenge check (length(nachname) <= 40),
  add constraint profiles_bestleistung_info_laenge check (length(bestleistung_info) <= 80);

-- Fehlerprotokoll: je Konto höchstens 30 Einträge am Tag, insgesamt höchstens 300 am Tag
create or replace function public.fehler_log_frei()
 returns boolean language sql stable security definer set search_path to 'public'
as $function$
  select (select count(*) from fehler_log where profile_id = auth.uid() and zeit > now() - interval '1 day') < 30
     and (select count(*) from fehler_log where zeit > now() - interval '1 day') < 300 $function$;
revoke all on function public.fehler_log_frei() from public, anon;
grant execute on function public.fehler_log_frei() to authenticated;
alter policy "melden" on public.fehler_log
  with check ((profile_id is null or profile_id = (select auth.uid())) and (select public.fehler_log_frei()));

-- Je Saison, Mannschaft und Spieltag nur ein Spiel
create unique index spiele_saison_mannschaft_spieltag_key
  on public.spiele (public.saison_von((anpfiff at time zone 'Europe/Berlin')::date), mannschaft, spieltag);

-- Ändert die Vorstandschaft einen Namen, gehen Ergebnisse, Historie und Bezahlt-Haken auf den neuen Namen über.
-- Nicht bei Namensvettern (ein zweites Profil mit dem alten Namen) und nicht, wenn die Person ihren Namen vor der Freigabe selbst ändert.
create or replace function public.profil_umbenannt()
 returns trigger language plpgsql security definer set search_path to 'public'
as $function$
declare alt text := trim(coalesce(old.nachname, '') || ' ' || coalesce(old.vorname, ''));
        neu text := trim(coalesce(new.nachname, '') || ' ' || coalesce(new.vorname, ''));
begin
  if alt = neu or alt = '' or neu = '' or not public.ist_vorstand() then return null; end if;
  if exists (select 1 from profiles p where p.id <> new.id and trim(coalesce(p.nachname, '') || ' ' || coalesce(p.vorname, '')) in (alt, neu)) then return null; end if;
  update ergebnisse set name = neu where name = alt;
  update vereins_historie h set name = neu where h.name = alt
    and not exists (select 1 from vereins_historie x where x.name = neu and x.saison = h.saison);
  update kasse_status k set name = neu where k.name = alt
    and not exists (select 1 from kasse_status x where x.name = neu and x.saison = k.saison and x.art = k.art);
  return null;
end $function$;
revoke all on function public.profil_umbenannt() from public, anon, authenticated;
create trigger profil_umbenannt after update of vorname, nachname on public.profiles
  for each row execute function public.profil_umbenannt();

-- Die Automatik wartet 15 statt 5 Sekunden auf die Antwort der Funktion
create or replace function public.cron_senden(ziel text, inhalt jsonb)
 returns bigint language sql security definer set search_path to ''
as $function$
  select net.http_post(
    url := 'https://ceernszwvpddpexnjmuj.supabase.co/functions/v1/' || ziel,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret',
      (select decrypted_secret from vault.decrypted_secrets where name = 'cron_schluessel')),
    body := inhalt,
    timeout_milliseconds := 15000);
$function$;

-- Obergrenzen für Trainingsergebnisse: je Wurf höchstens 9 Kegel, nicht mehr Fehlwürfe als Würfe
alter table public.training_ergebnisse
  add constraint training_ergebnisse_grenzen check (ges <= wurf * 9 and volle <= ges and abr <= ges and fw <= wurf);

-- Die Platzprüfung gilt auch, wenn ein Mitfahrer auf ein anderes Auto wechselt
create or replace function public.mitfahrt_platz()
 returns trigger language plpgsql security definer set search_path to 'public'
as $function$
begin
  if tg_op = 'UPDATE' and new.spiel_id = old.spiel_id and new.fahrer_id = old.fahrer_id then return new; end if;
  perform pg_advisory_xact_lock(hashtext('mitfahrt' || new.spiel_id || new.fahrer_id));
  if (select count(*) from public.mitfahrer where spiel_id = new.spiel_id and fahrer_id = new.fahrer_id)
     >= (select plaetze from public.mitfahrt_angebote where spiel_id = new.spiel_id and fahrer_id = new.fahrer_id) then
    raise exception 'Das Auto ist schon voll.';
  end if;
  return new;
end $function$;
drop trigger mitfahrt_platz on public.mitfahrer;
create trigger mitfahrt_platz before insert or update of spiel_id, fahrer_id on public.mitfahrer
  for each row execute function public.mitfahrt_platz();

-- Wird eine Abwesenheit gekürzt oder entfernt, bleiben vergangene Spieltage unverändert
create or replace function public.abwesenheit_geaendert()
 returns trigger language plpgsql security definer set search_path to 'public'
as $function$
declare r record;
begin
  if tg_op in ('UPDATE', 'DELETE') then
    for r in select distinct saison_von(x.d) as saison, x.spieltag from (select s.spieltag, (s.anpfiff at time zone 'Europe/Berlin')::date as d from spiele s where s.anpfiff > now()) x
             where x.d between old.von and old.bis loop
      perform absage_neu_berechnen(r.saison, r.spieltag, old.profile_id);
    end loop;
  end if;
  if tg_op in ('INSERT', 'UPDATE') then
    for r in select distinct saison_von(x.d) as saison, x.spieltag from (select s.spieltag, (s.anpfiff at time zone 'Europe/Berlin')::date as d from spiele s where s.anpfiff > now()) x
             where x.d between new.von and new.bis loop
      perform absage_neu_berechnen(r.saison, r.spieltag, new.profile_id);
    end loop;
  end if;
  return null;
end $function$;


-- Eigene Tipps und Trainingseinträge ändert oder entfernt nur, wer freigegeben ist (wie beim Anlegen)
alter policy "tipp aendern" on public.tipps
  using ((select public.ist_mitglied()) and profile_id = (select auth.uid()) and exists (select 1 from public.spiele s where s.id = tipps.spiel_id and s.anpfiff > now()))
  with check ((select public.ist_mitglied()) and profile_id = (select auth.uid()) and exists (select 1 from public.spiele s where s.id = tipps.spiel_id and s.anpfiff > now()));
alter policy "tipp loeschen" on public.tipps
  using ((select public.ist_mitglied()) and profile_id = (select auth.uid()) and exists (select 1 from public.spiele s where s.id = tipps.spiel_id and s.anpfiff > now()));
alter policy "training austragen" on public.training
  using (((select public.ist_mitglied()) and profile_id = (select auth.uid()) and datum = public.aktueller_trainingstag()) or (select public.ist_vorstand()));

-- Das wöchentliche Aufräumen entfernt auch Merkzeilen für verschickte Hinweise (Tabelle meldungen), die älter als ein Jahr sind
select cron.alter_job(
  (select jobid from cron.job where jobname = 'protokolle-aufraeumen'),
  command := $$ delete from public.push_log where zeit < now() - interval '90 days'; delete from public.aenderungen where zeit < now() - interval '12 months'; delete from cron.job_run_details where start_time < now() - interval '30 days'; delete from public.meldungen where am < now() - interval '1 year'; $$);


-- ===== App v199 (01.01.2027): Punktesammler, Saisonziele, Wünsche an die App, Auswärts-Ticker von Hand =====
-- ---------- 1. Punktesammler ----------
-- sp: gewonnene Sätze (0 bis 4, halbe bei Gleichstand), mp: Mannschaftspunkt (0, 0,5 oder 1). Leer bei alten Berichten und bei Auswechslung.
alter table public.ergebnisse
  add column sp numeric check (sp between 0 and 4),
  add column mp numeric check (mp in (0, 0.5, 1));

-- Wie bisher, nimmt jetzt sp und mp je Spieler mit
create or replace function public.spielberichte_speichern(berichte jsonb) returns void
language plpgsql set search_path to 'public' as $$
declare b jsonb; neu bigint;
begin
  if not ist_vorstand() then raise exception 'Nur Amtsträger dürfen Spielberichte speichern.'; end if;
  if jsonb_typeof(berichte) is distinct from 'array' or jsonb_array_length(berichte) = 0 then raise exception 'Spielberichte fehlen.'; end if;
  for b in select * from jsonb_array_elements(berichte) loop
    if jsonb_typeof(b->'ergebnisse') is distinct from 'array' or jsonb_array_length(b->'ergebnisse') = 0 then
      raise exception 'Im Spielbericht fehlen die Einzelergebnisse.';
    end if;
    delete from spielberichte where ks_spiel_id = b->>'ks_spiel_id';   -- Einzelergebnisse werden mitgelöscht
    insert into spielberichte (ks_spiel_id, datum, spieltag, liga, mannschaft, heim, gegner, hochgeladen_von,
        holz_wir, holz_gegner, sp_wir, sp_gegner, mp_wir, mp_gegner, tp_wir, tp_gegner)
      select r.ks_spiel_id, r.datum, r.spieltag, coalesce(r.liga, ''), r.mannschaft, r.heim, coalesce(r.gegner, ''), auth.uid(),
        r.holz_wir, r.holz_gegner, r.sp_wir, r.sp_gegner, r.mp_wir, r.mp_gegner, r.tp_wir, r.tp_gegner
      from jsonb_populate_record(null::spielberichte, b) r
      returning id into neu;
    insert into ergebnisse (bericht_id, name, gewertet, volle, abr, fw, ges, bahnen, sp, mp)
      select neu, r.name, r.gewertet, r.volle, r.abr, r.fw, r.ges, r.bahnen, r.sp, r.mp
      from jsonb_populate_recordset(null::ergebnisse, b->'ergebnisse') r;
  end loop;
end $$;

-- ---------- 2. Saisonziele ----------
-- Bis zu drei Ziele je Saison (eins je Art). Privat: Auch Vorstand und Admin lesen sie über die App nicht.
create table public.ziele (
  profile_id uuid not null references public.profiles(id) on update cascade on delete cascade,
  saison text not null check (saison ~ '^\d{4}/\d{4}$'),
  art text not null check (art in ('schnitt', 'trainings', 'fehlwuerfe')),
  wert numeric not null check (wert between 0 and 700),
  geaendert timestamptz not null default now(),
  primary key (profile_id, saison, art)
);
alter table public.ziele enable row level security;
revoke all on table public.ziele from public, anon, authenticated, service_role;
grant select, insert, update, delete on table public.ziele to authenticated;
create policy "eigene lesen" on public.ziele for select to authenticated
  using ((select public.ist_mitglied()) and profile_id = (select auth.uid()));
create policy "eigene eintragen" on public.ziele for insert to authenticated
  with check ((select public.ist_mitglied()) and profile_id = (select auth.uid()));
create policy "eigene ändern" on public.ziele for update to authenticated
  using ((select public.ist_mitglied()) and profile_id = (select auth.uid()))
  with check ((select public.ist_mitglied()) and profile_id = (select auth.uid()));
create policy "eigene entfernen" on public.ziele for delete to authenticated
  using ((select public.ist_mitglied()) and profile_id = (select auth.uid()));

-- ---------- 3. Wünsche an die App ----------
create table public.wuensche (
  id bigint generated always as identity primary key,
  profile_id uuid references public.profiles(id) on update cascade on delete set null,
  text text not null check (length(text) between 5 and 500 and text = btrim(text)),
  erstellt timestamptz not null default now(),
  status text not null default 'offen' check (status in ('offen', 'geplant', 'erledigt', 'abgelehnt')),
  antwort text check (length(antwort) between 1 and 300)
);
create index wuensche_profile_id on public.wuensche (profile_id);
alter table public.wuensche enable row level security;
revoke all on table public.wuensche from public, anon, authenticated, service_role;
grant select, insert, delete on table public.wuensche to authenticated;
grant update (status, antwort) on table public.wuensche to authenticated;   -- Text und Verfasser sind nachträglich nicht änderbar
create policy "mitglieder lesen" on public.wuensche for select to authenticated using ((select public.ist_mitglied()));
-- Neu nur unter eigenem Namen, ohne Stand und Antwort, höchstens 5 am Tag
create policy "eigenen eintragen" on public.wuensche for insert to authenticated
  with check ((select public.ist_mitglied()) and profile_id = (select auth.uid()) and status = 'offen' and antwort is null
    and (select count(*) from public.wuensche w where w.profile_id = (select auth.uid()) and w.erstellt > now() - interval '1 day') < 5);
create policy "admin antwortet" on public.wuensche for update to authenticated
  using ((select public.ist_admin())) with check ((select public.ist_admin()));
create policy "eigenen offenen zurückziehen, admin jeden" on public.wuensche for delete to authenticated
  using (((select public.ist_mitglied()) and profile_id = (select auth.uid()) and status = 'offen') or (select public.ist_admin()));

-- „Finde ich auch“: eine Stimme je Mitglied und Wunsch
create table public.wunsch_stimmen (
  wunsch_id bigint not null references public.wuensche(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on update cascade on delete cascade,
  primary key (wunsch_id, profile_id)
);
create index wunsch_stimmen_profile_id on public.wunsch_stimmen (profile_id);
alter table public.wunsch_stimmen enable row level security;
revoke all on table public.wunsch_stimmen from public, anon, authenticated, service_role;
grant select, insert, delete on table public.wunsch_stimmen to authenticated;
create policy "mitglieder lesen" on public.wunsch_stimmen for select to authenticated using ((select public.ist_mitglied()));
create policy "eigene stimme" on public.wunsch_stimmen for insert to authenticated
  with check ((select public.ist_mitglied()) and profile_id = (select auth.uid()));
create policy "eigene stimme zurück" on public.wunsch_stimmen for delete to authenticated
  using ((select public.ist_mitglied()) and profile_id = (select auth.uid()));

-- ---------- 4. Auswärts-Ticker von Hand ----------
-- Ein Aufgestellter des Spiels oder die Sportleitung meldet je Durchgang zwei Paare: Kegel beider Spieler und den Mannschaftspunkt.
-- paare: [{"n": "Nachname, Vorname", "g": Name des Gegners oder leer, "k": Kegel Nordrach, "gk": Kegel Gegner, "p": 1, 0.5 oder 0}]
-- Schreibt in die Tabelle liveticker (dort darf sonst nur der Streaming-PC schreiben), deshalb „security definer“ mit allen Prüfungen hier.
-- Nur Auswärtsspiele, von einer Stunde vor dem Anpfiff bis zwölf Stunden danach, und nur solange kein Spielbericht da ist.
create function public.auswaerts_melden(spiel bigint, durchgang integer, paare jsonb) returns void
language plpgsql security definer set search_path to '' as $$
declare s public.spiele%rowtype; n integer; jahr integer; alt jsonb; liste jsonb; p jsonb; e jsonb; platz integer;
  hw integer := 0; hg integer := 0; pw numeric := 0; pg numeric := 0; fertig integer := 0;
begin
  if not public.ist_mitglied() then raise exception 'Nur für Mitglieder.'; end if;
  select * into s from public.spiele where id = spiel;
  if not found then raise exception 'Das Spiel gibt es nicht.'; end if;
  if s.heim then raise exception 'Heimspiele kommen vom Streaming-PC.'; end if;
  if s.anpfiff is null or now() < s.anpfiff - interval '1 hour' or now() > s.anpfiff + interval '12 hours' then
    raise exception 'Melden geht von einer Stunde vor dem Anpfiff bis zwölf Stunden danach.';
  end if;
  if not (public.ist_sportleitung() or exists (select 1 from public.aufstellung a where a.spiel_id = spiel and a.profile_id = auth.uid())) then
    raise exception 'Melden können die Aufgestellten dieses Spiels und die Sportleitung.';
  end if;
  jahr := extract(year from (s.anpfiff at time zone 'Europe/Berlin') - interval '6 months');
  if exists (select 1 from public.spielberichte b where b.mannschaft = s.mannschaft and b.spieltag = s.spieltag
      and b.datum >= make_date(jahr, 7, 1) and b.datum < make_date(jahr + 1, 7, 1)) then
    raise exception 'Der Spielbericht ist schon da.';
  end if;
  n := case when s.mannschaft = 3 then 4 else 6 end;   -- Mannschaft 3 spielt mit vier
  if durchgang is null or durchgang < 1 or durchgang > n / 2 then raise exception 'Diesen Durchgang gibt es nicht.'; end if;
  if jsonb_typeof(paare) is distinct from 'array' or jsonb_array_length(paare) <> 2 then raise exception 'Es braucht genau zwei Paare.'; end if;

  select l.stand into alt from public.liveticker l where l.spiel_id = spiel for update;
  if alt is not null and alt->'hand' is distinct from 'true'::jsonb and now() - (select l.aktualisiert from public.liveticker l where l.spiel_id = spiel) < interval '12 hours' then
    raise exception 'Für dieses Spiel läuft schon ein Ticker.';
  end if;
  if alt->'hand' = 'true'::jsonb and jsonb_typeof(alt->'paare') = 'array' and jsonb_array_length(alt->'paare') = n then liste := alt->'paare';
  else select jsonb_agg(jsonb_build_object('z', 'offen')) into liste from generate_series(1, n); end if;

  for i in 0..1 loop
    p := paare->i; platz := (durchgang - 1) * 2 + i;
    if jsonb_typeof(p) is distinct from 'object' or coalesce(p->>'k', '') !~ '^\d{1,3}$' or coalesce(p->>'gk', '') !~ '^\d{1,3}$' then raise exception 'Die Kegel fehlen oder stimmen nicht.'; end if;
    if coalesce(p->>'p', '') not in ('0', '0.5', '1') then raise exception 'Der Mannschaftspunkt fehlt.'; end if;
    if length(btrim(coalesce(p->>'n', ''))) not between 1 and 40 or length(coalesce(p->>'g', '')) > 40 or concat(p->>'n', p->>'g') ~ '[[:cntrl:]]' then raise exception 'Ein Name fehlt oder ist zu lang.'; end if;
    liste := jsonb_set(liste, array[platz::text], jsonb_build_object(
      'h', jsonb_build_object('n', btrim(p->>'n'), 'k', (p->>'k')::integer, 'w', 120),
      'g', jsonb_build_object('n', coalesce(nullif(btrim(p->>'g'), ''), 'Gegner ' || (platz + 1)), 'k', (p->>'gk')::integer, 'w', 120),
      'z', 'fertig', 'mp', (p->>'p')::numeric));
  end loop;

  for e in select * from jsonb_array_elements(liste) loop
    if e->>'z' = 'fertig' then
      hw := hw + (e->'h'->>'k')::integer; hg := hg + (e->'g'->>'k')::integer;
      pw := pw + (e->>'mp')::numeric; pg := pg + 1 - (e->>'mp')::numeric; fertig := fertig + 1;
    end if;
  end loop;
  if fertig = n then   -- Endstand: zwei Punkte für die Mannschaft mit mehr Kegeln, bei Gleichstand je einer
    if hw > hg then pw := pw + 2; elsif hg > hw then pg := pg + 2; else pw := pw + 1; pg := pg + 1; end if;
  end if;
  insert into public.liveticker (spiel_id, stand, aktualisiert)
    values (spiel, jsonb_build_object('hand', true, 'von', auth.uid(), 'holz', jsonb_build_array(hw, hg),
      'punkte', jsonb_build_array(pw, pg), 'paare', liste, 'ende', fertig = n), now())
    on conflict (spiel_id) do update set stand = excluded.stand, aktualisiert = excluded.aktualisiert, namen = '{}'::jsonb;
end $$;
revoke all on function public.auswaerts_melden(bigint, integer, jsonb) from public, anon, service_role;
grant execute on function public.auswaerts_melden(bigint, integer, jsonb) to authenticated;


-- Ergänzt am 02.01.2027: Ehrungsliste (siehe migrations/20270102_zzzzz_ehrungen.sql)
create table public.ehrungen (
  profile_id uuid not null references public.profiles(id) on update cascade on delete cascade,
  jahr smallint not null check (jahr between 2020 and 2100),
  art text not null check (art in ('urkunde', 'ueberreicht')),
  erledigt_von uuid default auth.uid() references public.profiles(id) on update cascade on delete set null,
  erledigt_am timestamptz not null default now(),
  primary key (profile_id, jahr, art)
);
create index ehrungen_von_idx on public.ehrungen (erledigt_von);
alter table public.ehrungen enable row level security;
revoke all on table public.ehrungen from public, anon, authenticated;
grant select, delete on table public.ehrungen to authenticated;
grant insert (profile_id, jahr, art) on table public.ehrungen to authenticated;   -- wer und wann setzt die Datenbank
grant select, insert, update, delete on table public.ehrungen to service_role;
create policy "vorstand liest" on public.ehrungen for select to authenticated using ((select public.ist_vorstand()));
create policy "vorstand hakt ab" on public.ehrungen for insert to authenticated with check ((select public.ist_vorstand()));
create policy "vorstand nimmt zurueck" on public.ehrungen for delete to authenticated using ((select public.ist_vorstand()));
