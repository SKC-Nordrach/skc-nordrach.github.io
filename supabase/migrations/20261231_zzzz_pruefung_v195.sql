-- Migration „pruefung_v195“ (eingespielt am 31.12.2026): Grenzen, Eindeutigkeit und Aufräumen nach einer Prüfung der App.
-- Ändert keine vorhandenen Daten.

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
