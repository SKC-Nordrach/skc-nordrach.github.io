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
  volle integer not null check (volle >= 0),
  abr integer not null check (abr >= 0),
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

-- 6. Einzelne Würfe gehören nicht in die Sicherungen (Trainingsergebnisse sind weiter drin): vorhandene Funktion, nur die Ausnahmeliste ist länger
create or replace function public.sicherung_anlegen() returns bigint
language plpgsql security definer set search_path to 'public' as $function$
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

-- RÜCKNAHME:
-- drop function public.wurf_zuordnen(bigint, uuid), public.wurf_melden(text, jsonb), public.wurf_verknuepfen(bigint, uuid, uuid, boolean);
-- drop table public.wurf_details, public.wurf_durchgaenge;
