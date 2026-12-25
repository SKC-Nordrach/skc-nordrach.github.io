-- Migration „pruefung_v174“ (vorbereitet am 25.12.2026)
-- Absagen: mehrere Abwesenheiten und eine eigene Absage am selben Spieltag überschreiben sich nicht mehr, und
-- bei einer Spielverlegung werden die Absagen aus Abwesenheiten neu berechnet. Dazu Automatik-Seite, feste
-- Trainingsplätze nach Absage und Wiederansetzen, Sicherung mit Durchgängen der Wurfauswertung.
-- Rechte bleiben unverändert: Die neuen Funktionen sind nur intern, niemand kann sie über die App aufrufen.

-- 1. Eigene Absage merkt sich ihren Tag (leer = alle Tage des Spieltags), unabhängig von Abwesenheiten
alter table public.absage_gruende add column tag date;
update public.absage_gruende g set tag = v.nur_tag from public.verfuegbarkeit v
  where v.saison = g.saison and v.spieltag = g.spieltag and v.profile_id = g.profile_id and v.abwesenheit_id is null and v.nur_tag is not null;

-- 2. Was gilt für eine Person an einem Spieltag? Eigene Absage und alle Abwesenheiten zusammen.
--    nur_tag ist gesetzt, wenn genau ein Tag von mehreren betroffen ist, sonst gilt die Absage für den ganzen Spieltag
create function public.absage_stand(p_saison text, p_spieltag smallint, p_pid uuid, out abgesagt boolean, out nur_tag date, out abwesenheit_id bigint)
language plpgsql stable security definer set search_path to 'public' as $$
declare alle date[]; weg date[]; eigene absage_gruende; hat boolean;
begin
  select coalesce(array_agg(distinct x.d), '{}') into alle
    from (select (s.anpfiff at time zone 'Europe/Berlin')::date as d from spiele s where s.spieltag = p_spieltag and s.anpfiff is not null) x
    where saison_von(x.d) = p_saison;
  select * into eigene from absage_gruende g where g.saison = p_saison and g.spieltag = p_spieltag and g.profile_id = p_pid;
  hat := found;
  select coalesce(array_agg(distinct t.d), '{}'), min(a.id) into weg, abwesenheit_id
    from unnest(alle) t(d) join abwesenheiten a on a.profile_id = p_pid and t.d between a.von and a.bis;
  abgesagt := hat or cardinality(weg) > 0;
  if hat then
    abwesenheit_id := null;   -- eigene Absage bleibt, auch wenn eine Abwesenheit gelöscht wird
    if eigene.tag is null then return; end if;
    if cardinality(weg) = 0 then nur_tag := eigene.tag; return; end if;
    if eigene.tag = any (alle) and not eigene.tag = any (weg) then weg := weg || eigene.tag; end if;
  end if;
  if cardinality(weg) = 1 and cardinality(alle) > 1 then nur_tag := weg[1]; end if;
end $$;

create function public.absage_neu_berechnen(p_saison text, p_spieltag smallint, p_pid uuid) returns void
language plpgsql security definer set search_path to 'public' as $$
declare x record;
begin
  select * into x from absage_stand(p_saison, p_spieltag, p_pid);
  if x.abgesagt then
    insert into verfuegbarkeit as v (saison, spieltag, profile_id, status, notiz, abwesenheit_id, nur_tag, geaendert)
      values (p_saison, p_spieltag, p_pid, 'nein', '', x.abwesenheit_id, x.nur_tag, now())
      on conflict (saison, spieltag, profile_id) do update set status = 'nein', notiz = '', abwesenheit_id = excluded.abwesenheit_id, nur_tag = excluded.nur_tag, geaendert = now()
      where (v.status, v.abwesenheit_id, v.nur_tag) is distinct from ('nein', excluded.abwesenheit_id, excluded.nur_tag);
  else
    delete from verfuegbarkeit v where v.saison = p_saison and v.spieltag = p_spieltag and v.profile_id = p_pid and v.abwesenheit_id is not null;
  end if;
end $$;

-- 3. Eigene Absage: Tag merken, dann neu berechnen (vorher überschrieb sie eine Abwesenheit am anderen Tag)
create or replace function public.absage_melden(saison_ text, spieltag_ smallint, pid uuid, grund_ text, tag_ date default null) returns void
language plpgsql security definer set search_path to 'public' as $$
declare g text := btrim(coalesce(grund_, ''));
begin
  if not ((public.ist_mitglied() and pid = auth.uid()) or public.ist_sportleitung()) then raise exception 'Keine Berechtigung'; end if;
  if length(g) < 2 then raise exception 'Bitte einen Grund für die Absage angeben'; end if;
  insert into absage_gruende (saison, spieltag, profile_id, grund, tag) values (saison_, spieltag_, pid, left(g, 120), tag_)
    on conflict (saison, spieltag, profile_id) do update set grund = excluded.grund, tag = excluded.tag, geaendert = now();
  perform absage_neu_berechnen(saison_, spieltag_, pid);
end $$;

-- 4. Ältere App-Versionen schreiben die Absagen einer Abwesenheit noch selbst: Tag und Bezug kommen trotzdem aus der Berechnung
create or replace function public.verfuegbarkeit_pruefen() returns trigger
language plpgsql security definer set search_path to 'public' as $$
declare x record;
begin
  if tg_op in ('INSERT', 'UPDATE') and new.status = 'nein' and new.abwesenheit_id is not null then
    select * into x from absage_stand(new.saison, new.spieltag, new.profile_id);
    if x.abgesagt then new.nur_tag := x.nur_tag; new.abwesenheit_id := x.abwesenheit_id; end if;
  end if;
  if tg_op in ('INSERT', 'UPDATE') and new.status = 'nein' and new.abwesenheit_id is null
     and not exists (select 1 from absage_gruende g where g.saison = new.saison and g.spieltag = new.spieltag and g.profile_id = new.profile_id) then
    raise exception 'Bitte einen Grund für die Absage angeben';
  end if;
  if tg_op = 'DELETE' or (tg_op = 'UPDATE' and new.status <> 'nein') then
    delete from absage_gruende g where g.saison = old.saison and g.spieltag = old.spieltag and g.profile_id = old.profile_id;
  end if;
  return coalesce(new, old);
end $$;

-- 5. Abwesenheit eingetragen, geändert oder gelöscht: alle Spieltage im Zeitraum neu berechnen (neu nur für kommende Spiele)
create function public.abwesenheit_geaendert() returns trigger
language plpgsql security definer set search_path to 'public' as $$
declare r record;
begin
  if tg_op in ('UPDATE', 'DELETE') then
    for r in select distinct saison_von(x.d) as saison, x.spieltag from (select s.spieltag, (s.anpfiff at time zone 'Europe/Berlin')::date as d from spiele s where s.anpfiff is not null) x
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
end $$;
create trigger abwesenheit_geaendert after insert or update of von, bis or delete on public.abwesenheiten
  for each row execute function public.abwesenheit_geaendert();

-- 6. Spiel neu, verlegt oder gelöscht: Absagen aller Personen neu berechnen, die am alten oder neuen Tag abwesend sind
create function public.spiel_verlegt() returns trigger
language plpgsql security definer set search_path to 'public' as $$
declare alt date; neu date; p uuid;
begin
  if tg_op <> 'INSERT' then alt := (old.anpfiff at time zone 'Europe/Berlin')::date; end if;
  if tg_op <> 'DELETE' then neu := (new.anpfiff at time zone 'Europe/Berlin')::date; end if;
  if tg_op = 'UPDATE' and alt is not distinct from neu and old.spieltag = new.spieltag then return null; end if;   -- nur andere Uhrzeit
  if greatest(alt, neu) < (now() at time zone 'Europe/Berlin')::date then return null; end if;                       -- vergangene Spiele
  for p in select distinct a.profile_id from abwesenheiten a where alt between a.von and a.bis or neu between a.von and a.bis loop
    -- wer trotz Abwesenheit „Ich kann doch“ gesagt hat, bleibt eingeplant, solange kein Spiel neu in seine Abwesenheit fällt
    if alt is not null and exists (select 1 from verfuegbarkeit v where v.saison = saison_von(alt) and v.spieltag = old.spieltag and v.profile_id = p and v.status = 'nein') then
      perform absage_neu_berechnen(saison_von(alt), old.spieltag, p);
    end if;
    if neu is not null and exists (select 1 from abwesenheiten a where a.profile_id = p and neu between a.von and a.bis) then
      perform absage_neu_berechnen(saison_von(neu), new.spieltag, p);
    end if;
  end loop;
  return null;
end $$;
create trigger spiel_verlegt after insert or update of anpfiff, spieltag or delete on public.spiele
  for each row execute function public.spiel_verlegt();

-- 7. Vorhandene Abwesenheiten einmal für die kommenden Spieltage neu berechnen
do $$ declare r record; begin
  for r in select distinct saison_von(x.d) as saison, x.spieltag, a.profile_id
             from (select s.spieltag, (s.anpfiff at time zone 'Europe/Berlin')::date as d from public.spiele s where s.anpfiff > now()) x
             join public.abwesenheiten a on x.d between a.von and a.bis
             join public.verfuegbarkeit v on v.saison = saison_von(x.d) and v.spieltag = x.spieltag and v.profile_id = a.profile_id and v.status = 'nein' loop
    perform public.absage_neu_berechnen(r.saison, r.spieltag, r.profile_id);
  end loop;
end $$;

-- 8. Automatik-Seite: Die Aufträge laufen seit „cron_schluessel“ über cron_senden, ihre Art steht jetzt im JSON
create or replace function public.automatik_status() returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
begin
  if not public.ist_admin() then raise exception 'Nur der Admin'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('name', j.jobname, 'plan', j.schedule, 'aktiv', j.active,
      'typ', t.typ, 'http', j.command like '%cron_senden%',
      'start', r.start_time, 'status', r.status, 'meldung', case when r.status = 'failed' then left(r.return_message, 200) end,
      'lauf', to_jsonb(l)) order by j.jobname), '[]'::jsonb)
    from cron.job j
    cross join lateral (select substring(j.command from '"typ"\s*:\s*"([a-z_]+)"') as typ) t
    left join lateral (select d.start_time, d.status, d.return_message from cron.job_run_details d where d.jobid = j.jobid order by d.runid desc limit 1) r on true
    left join public.automatik_lauf l on l.typ = t.typ);
end $$;

-- 9. Training abgesagt und wieder angesetzt: Feste Plätze werden neu eingetragen; beim Verlegen zieht auch der Vermerk mit um
create or replace function public.training_tag_setzen(p_regeltag date, p_datum date, p_ausfall boolean, p_hinweis text default '') returns void
language plpgsql security definer set search_path to 'public' as $$
declare alt date; neu date; fiel_aus boolean;
begin
  if not public.ist_vorstand() then raise exception 'Nur der Vorstand darf Trainingstage ändern.'; end if;
  if extract(isodow from p_regeltag) <> 2 then raise exception 'Kein Dienstag'; end if;
  select case when ausfall then null else datum end, ausfall into alt, fiel_aus from public.training_tage where regeltag = p_regeltag;
  alt := coalesce(alt, p_regeltag);
  if p_ausfall then
    insert into public.training_tage(regeltag, datum, ausfall, hinweis, geaendert_von) values (p_regeltag, null, true, coalesce(p_hinweis,''), auth.uid())
      on conflict (regeltag) do update set datum = null, ausfall = true, hinweis = excluded.hinweis, geaendert_von = excluded.geaendert_von, geaendert_am = now();
    delete from public.training where datum = alt;
    delete from public.training_fest_lauf where datum = alt;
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
  if alt <> neu then
    update public.training set datum = neu where datum = alt;
    if exists (select 1 from public.training_fest_lauf where datum = alt) then
      delete from public.training_fest_lauf where datum = alt;
      insert into public.training_fest_lauf(datum) values (neu) on conflict do nothing;
    end if;
  end if;
  -- wieder angesetzt, nachdem die Umfrage schon läuft: feste Plätze gleich eintragen, sonst macht es der Sonntagslauf
  if fiel_aus and p_regeltag = public.regel_trainingstag() and neu >= (now() at time zone 'Europe/Berlin')::date then
    perform public.training_feste_eintragen(true);
  end if;
end $$;

-- 10. Sicherung: Durchgänge der Wurfauswertung (Ergebnis, Spieler, Datum) kommen dazu, einzelne Würfe weiterhin nicht
create or replace function public.sicherung_anlegen() returns bigint
language plpgsql security definer set search_path to 'public' as $$
declare t text; d jsonb := '{}'::jsonb; teil jsonb; neu bigint;
begin
  for t in select table_name from information_schema.tables
           where table_schema = 'public' and table_type = 'BASE TABLE'
             and table_name not in ('sicherungen','push_abos','kalender_token','training_fest_lauf','push_log','automatik_lauf','aenderungen','app_nutzung','liveticker','liveticker_geraet','wurf_details')
           order by table_name loop
    execute format('select coalesce(jsonb_agg(to_jsonb(x)), ''[]''::jsonb) from public.%I x', t) into teil;
    d := d || jsonb_build_object(t, teil);
  end loop;
  insert into public.sicherungen(daten, groesse) values (d, length(d::text)) returning id into neu;
  delete from public.sicherungen where id not in (select id from public.sicherungen order by am desc limit 12);
  return neu;
end $$;

-- 11. Neue Funktionen sind nur intern
revoke all on function public.absage_stand(text, smallint, uuid), public.absage_neu_berechnen(text, smallint, uuid), public.abwesenheit_geaendert(), public.spiel_verlegt() from public, anon, authenticated, service_role;
