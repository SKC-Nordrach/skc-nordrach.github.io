-- v109: Admin-Funktionen (Push-Protokoll, Automatik-Status, Änderungsprotokoll, Wiederherstellung, App-Nutzung, Trainingsregeln)

-- 1) Push-Protokoll: schreibt nur die Edge Function (service_role), liest nur der Admin; 90 Tage
create table if not exists public.push_log (
  id bigint generated always as identity primary key,
  zeit timestamptz not null default now(),
  art text not null default '', titel text not null default '',
  quelle text not null default 'app',               -- automatisch | manuell | app
  von uuid references public.profiles(id) on update cascade on delete set null,
  gesendet int not null default 0, entfernt int not null default 0, fehler int not null default 0,
  empfaenger jsonb not null default '{}'::jsonb     -- {erreicht:[ids], ohne:[ids], abgewaehlt:[ids], fehler:[ids]}
);
create index if not exists push_log_zeit_idx on public.push_log(zeit desc);
create index if not exists push_log_von_idx on public.push_log(von);
alter table public.push_log enable row level security;
create policy "admin liest" on public.push_log for select to authenticated using ((select ist_admin()));
revoke all on public.push_log from anon, authenticated;
grant select on public.push_log to authenticated; grant all on public.push_log to service_role;

-- 2) Letzter Lauf der automatischen Edge-Function-Aufrufe
create table if not exists public.automatik_lauf (
  typ text primary key, aufruf timestamptz not null default now(), ok boolean not null default true,
  zuletzt timestamptz, ergebnis text not null default '', fehler_am timestamptz, fehler_text text not null default ''
);
alter table public.automatik_lauf enable row level security;
create policy "admin liest" on public.automatik_lauf for select to authenticated using ((select ist_admin()));
revoke all on public.automatik_lauf from anon, authenticated;
grant select on public.automatik_lauf to authenticated; grant all on public.automatik_lauf to service_role;

create or replace function public.automatik_status() returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
begin
  if not public.ist_admin() then raise exception 'Nur der Admin'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('name', j.jobname, 'plan', j.schedule, 'aktiv', j.active,
      'typ', substring(j.command from '''typ'',\s*''([a-z_]+)'''), 'http', j.command like '%http_post%',
      'start', r.start_time, 'status', r.status, 'meldung', case when r.status = 'failed' then left(r.return_message, 200) end,
      'lauf', to_jsonb(l)) order by j.jobname), '[]'::jsonb)
    from cron.job j
    left join lateral (select d.start_time, d.status, d.return_message from cron.job_run_details d where d.jobid = j.jobid order by d.runid desc limit 1) r on true
    left join public.automatik_lauf l on l.typ = substring(j.command from '''typ'',\s*''([a-z_]+)'''));
end $$;
revoke all on function public.automatik_status() from public, anon;
grant execute on function public.automatik_status() to authenticated;

-- 3) Änderungsprotokoll: Aufstellung, Spielplan, Kasse, Fahrer, Rechte, Einstellungen; 12 Monate
create table if not exists public.aenderungen (
  id bigint generated always as identity primary key,
  zeit timestamptz not null default now(),
  wer uuid references public.profiles(id) on update cascade on delete set null,
  tabelle text not null, aktion text not null, alt jsonb, neu jsonb
);
create index if not exists aenderungen_zeit_idx on public.aenderungen(zeit desc);
create index if not exists aenderungen_wer_idx on public.aenderungen(wer);
alter table public.aenderungen enable row level security;
create policy "admin liest" on public.aenderungen for select to authenticated using ((select ist_admin()));
revoke all on public.aenderungen from anon, authenticated;
grant select on public.aenderungen to authenticated; grant all on public.aenderungen to service_role;

create or replace function public.aenderung_merken() returns trigger
language plpgsql security definer set search_path to 'public' as $$
declare a jsonb; n jsonb; felder text[];
begin
  -- Folgeänderungen (Kaskaden) und Wiederherstellungen nicht einzeln protokollieren
  if pg_trigger_depth() > 1 or current_setting('app.kein_log', true) = '1' then return null; end if;
  if tg_op <> 'INSERT' then a := to_jsonb(old); end if;
  if tg_op <> 'DELETE' then n := to_jsonb(new); end if;
  if tg_table_name = 'profiles' then   -- nur Rechte und Status, keine persönlichen Daten
    felder := array['id','vorname','nachname','amt','admin','rolle','freigegeben','mannschaft'];
    select jsonb_object_agg(k, a->k) into a from unnest(felder) k where a is not null;
    select jsonb_object_agg(k, n->k) into n from unnest(felder) k where n is not null;
  elsif tg_table_name = 'einstellungen' then a := a - 'geaendert' - 'geaendert_von'; n := n - 'geaendert' - 'geaendert_von';
  end if;
  if a is not distinct from n then return null; end if;
  insert into public.aenderungen(wer, tabelle, aktion, alt, neu)
    values ((select id from public.profiles where id = auth.uid()), tg_table_name, lower(tg_op), a, n);
  return null;
end $$;
revoke all on function public.aenderung_merken() from public, anon, authenticated;
do $$ declare t text; begin
  foreach t in array array['aufstellung','spiele','kasse_status','fahrten','profiles','einstellungen'] loop
    execute format('drop trigger if exists aenderung_merken on public.%I', t);
    execute format('create trigger aenderung_merken after insert or update or delete on public.%I for each row execute function public.aenderung_merken()', t);
  end loop; end $$;

-- 4) App-Nutzung: letzter Aufruf je Mitglied
create table if not exists public.app_nutzung (
  profile_id uuid primary key references public.profiles(id) on update cascade on delete cascade,
  zuletzt timestamptz not null default now(), version text not null default '', geraet text not null default ''
);
alter table public.app_nutzung enable row level security;
create policy "admin liest" on public.app_nutzung for select to authenticated using ((select ist_admin()));
revoke all on public.app_nutzung from anon, authenticated;
grant select on public.app_nutzung to authenticated; grant all on public.app_nutzung to service_role;
create or replace function public.nutzung_melden(version_ text, geraet_ text) returns void
language sql security definer set search_path to 'public' as $$
  insert into public.app_nutzung(profile_id, zuletzt, version, geraet)
    select id, now(), left(coalesce(version_,''), 10), left(coalesce(geraet_,''), 30) from public.profiles where id = auth.uid() and freigegeben
  on conflict (profile_id) do update set zuletzt = now(), version = excluded.version, geraet = excluded.geraet;
$$;
revoke all on function public.nutzung_melden(text, text) from public, anon;
grant execute on function public.nutzung_melden(text, text) to authenticated;

-- 5) Trainingszeiten und Plätze aus den Einstellungen (Schlüssel regeln), sonst 17-20 Uhr mit 4 Plätzen
alter table public.training drop constraint if exists training_uhrzeit_check;
alter table public.training add constraint training_uhrzeit_check check (uhrzeit between 8 and 21);
alter table public.profiles drop constraint if exists profiles_training_fest_check;
alter table public.profiles add constraint profiles_training_fest_check check (training_fest between 8 and 21);
create or replace function public.training_regel() returns jsonb
language sql stable security definer set search_path to 'public' as $$
  select jsonb_build_object('zeiten', coalesce(r->'zeiten', '[17,18,19,20]'::jsonb), 'max', coalesce((r->>'max')::int, 4))
  from (select (select wert->'training' from public.einstellungen where schluessel = 'regeln') r) x $$;
revoke all on function public.training_regel() from public, anon;
grant execute on function public.training_regel() to authenticated, service_role;
create or replace function public.training_max4() returns trigger
language plpgsql set search_path to 'public' as $$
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
end $$;

-- 6) Sicherung: Protokolle nicht mitsichern
create or replace function public.sicherung_anlegen() returns bigint
language plpgsql security definer set search_path to 'public' as $$
declare t text; d jsonb := '{}'::jsonb; teil jsonb; neu bigint;
begin
  for t in select table_name from information_schema.tables
           where table_schema = 'public' and table_type = 'BASE TABLE'
             and table_name not in ('sicherungen','push_abos','kalender_token','training_fest_lauf','push_log','automatik_lauf','aenderungen','app_nutzung')
           order by table_name loop
    execute format('select coalesce(jsonb_agg(to_jsonb(x)), ''[]''::jsonb) from public.%I x', t) into teil;
    d := d || jsonb_build_object(t, teil);
  end loop;
  insert into public.sicherungen(daten, groesse) values (d, length(d::text)) returning id into neu;
  delete from public.sicherungen where id not in (select id from public.sicherungen order by am desc limit 12);
  return neu;
end $$;

-- Bereiche, die sich zurückspielen lassen (Reihenfolge: erst übergeordnete Tabellen)
create or replace function public.sicherung_bereich(b text) returns text[]
language sql immutable set search_path to 'public' as $$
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
    when 'aufgaben' then array['aufgaben','material'] end $$;
revoke all on function public.sicherung_bereich(text) from public, anon, authenticated;

-- Hilfsteil: Vergleich einer Tabelle mit der Sicherung; liefert je Zeile der Sicherung Status fehlt/anders
create or replace function public.sicherung_diff(t text, alt jsonb) returns table (z jsonb, status text)
language plpgsql stable security definer set search_path to 'public' as $$
declare pk text; weg text[];
begin
  select string_agg(format('(n.z->>%L) = (b.z->>%L)', a.attname, a.attname), ' and ') into pk
    from pg_index i join pg_attribute a on a.attrelid = i.indrelid and a.attnum = any(i.indkey)
    where i.indrelid = format('public.%I', t)::regclass and i.indisprimary;
  select coalesce(array_agg(k), '{}') into weg from jsonb_object_keys(coalesce(alt->0, '{}'::jsonb)) k
    where k not in (select column_name from information_schema.columns where table_schema = 'public' and table_name = t);
  return query execute format('with b as materialized (select value - $2 z from jsonb_array_elements($1)), n as materialized (select to_jsonb(x) z from public.%I x)
    select b.z, case when n.z is null then ''fehlt'' else ''anders'' end from b left join n on %s where n.z is null or not n.z @> b.z', t, pk) using alt, weg;
end $$;
revoke all on function public.sicherung_diff(text, jsonb) from public, anon, authenticated;

create or replace function public.sicherung_vergleich(p_id bigint) returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
declare d jsonb; b text; t text; f int; a int; l jsonb; sf int; sa int; sl jsonb; erg jsonb := '[]'::jsonb;
begin
  if not public.ist_admin() then raise exception 'Nur der Admin darf Sicherungen zurückspielen'; end if;
  select daten into d from public.sicherungen where id = p_id;
  if d is null then raise exception 'Sicherung nicht gefunden'; end if;
  foreach b in array array['aufstellung','spielplan','fahrten','kasse','berichte','tabellen','trainingserg','termine','einsaetze','news','aufgaben'] loop
    sf := 0; sa := 0; sl := '[]'::jsonb;
    foreach t in array public.sicherung_bereich(b) loop
      continue when d->t is null;
      select count(*) filter (where status = 'fehlt'), count(*) filter (where status = 'anders'),
        coalesce(jsonb_agg(jsonb_build_object('t', t, 's', status, 'z', z)) filter (where rn <= 15), '[]'::jsonb) into f, a, l
        from (select x.z, x.status, row_number() over (order by x.status desc) rn from public.sicherung_diff(t, d->t) x) y;
      sf := sf + f; sa := sa + a; sl := sl || l;
    end loop;
    erg := erg || jsonb_build_object('bereich', b, 'fehlt', sf, 'anders', sa, 'beispiele', sl);
  end loop;
  return erg;
end $$;
revoke all on function public.sicherung_vergleich(bigint) from public, anon;
grant execute on function public.sicherung_vergleich(bigint) to authenticated;

-- Fehlende Einträge wieder anlegen; mit p_auch_geaendert zusätzlich geänderte auf den alten Stand setzen. Neuere Einträge bleiben stehen.
create or replace function public.sicherung_zurueck(p_id bigint, p_bereich text, p_auch_geaendert boolean default false) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare d jsonb; t text; r record; cols text; setz text; pk text; neu int := 0; geaendert int := 0; uebersprungen int := 0; vorher bigint;
begin
  if not public.ist_admin() then raise exception 'Nur der Admin darf Sicherungen zurückspielen'; end if;
  if public.sicherung_bereich(p_bereich) is null then raise exception 'Unbekannter Bereich'; end if;
  select daten into d from public.sicherungen where id = p_id;
  if d is null then raise exception 'Sicherung nicht gefunden'; end if;
  vorher := public.sicherung_anlegen();   -- jetzigen Stand immer zuerst sichern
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
      -- geänderte Aufstellungen als Ganzes ersetzen (sonst stören sich getauschte Positionen)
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
end $$;
revoke all on function public.sicherung_zurueck(bigint, text, boolean) from public, anon;
grant execute on function public.sicherung_zurueck(bigint, text, boolean) to authenticated;

-- 7) Alte Protokolle löschen (sonntags) und Trainingsergebnis-Erinnerung für alle möglichen Trainingszeiten
select cron.schedule('protokolle-aufraeumen', '37 2 * * 0', $$ delete from public.push_log where zeit < now() - interval '90 days'; delete from public.aenderungen where zeit < now() - interval '12 months'; delete from cron.job_run_details where start_time < now() - interval '30 days'; $$);
select cron.alter_job((select jobid from cron.job where jobname = 'training-ergebnis'), schedule := '0 7-21 * * *');
