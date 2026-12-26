-- Migration „namen_im_spiel“ (vorbereitet am 26.12.2026)
-- Namen schon während des Heimspiels in der App zuordnen. Sie stehen bei der Zeile des Spiels in „liveticker“ (neue Spalte),
-- gelten damit für den Liveticker der App und gehen als Antwort auf jede Meldung an den Streaming-PC, der leere Plätze damit füllt.
-- Regel (Daniel, 26.12.2026): Steht am PC schon ein Name, gilt der.
-- Rechte wie beim Zuordnen von Durchgängen: jedes Mitglied, auch für andere; zurücknehmen nur die Person selbst, wer zugeordnet hat,
-- Vorstände, Sportwarte und Admin. Schreiben geht nur über die Funktionen. Ändert keine vorhandenen Daten.

-- 1. {"0": {"p": Person, "v": zugeordnet von}, …}, Schlüssel ist der Platz in der Aufstellung (0 bis 5).
-- Lesen dürfen wie bisher nur Mitglieder, gelöscht wird die Zeile wie bisher nach 14 Tagen.
alter table public.liveticker add column namen jsonb not null default '{}'::jsonb;

-- 2. Steht am PC ein Name? Namen, die er aus der App hat, meldet der PC nicht zurück, dort bleibt „n“ leer
create function public.liveticker_name_am_pc(stand jsonb, platz text) returns boolean
language sql immutable set search_path to '' as $$
  select coalesce(stand #>> array['paare', platz, 'h', 'n'], '') <> ''
$$;

-- 3. Platz zuordnen; leeres Profil nimmt die Zuordnung zurück
create function public.spiel_name_setzen(spiel bigint, platz integer, profil uuid) returns void
language plpgsql security definer set search_path to '' as $$
declare t public.liveticker; ich uuid := (select auth.uid()); alt jsonb; d record;
begin
  if not public.ist_mitglied() then raise exception 'Nur für Mitglieder.'; end if;
  select * into t from public.liveticker l where l.spiel_id = spiel and l.aktualisiert > now() - interval '12 hours' for update;
  if not found then raise exception 'Für dieses Spiel läuft kein Liveticker.'; end if;
  if platz is null or platz not between 0 and 5 or t.stand #> array['paare', platz::text] is null then raise exception 'Diesen Platz gibt es nicht.'; end if;
  alt := t.namen -> platz::text;
  if alt is not null and ich::text is distinct from alt ->> 'p' and ich::text is distinct from alt ->> 'v' and not public.ist_sportleitung() then
    raise exception 'Hier ist schon jemand zugeordnet.';
  end if;
  if profil is not null then
    if public.liveticker_name_am_pc(t.stand, platz::text) then raise exception 'Am Streaming-PC steht hier schon ein Name.'; end if;
    if not exists (select 1 from public.profiles p where p.id = profil and (p.freigegeben or not p.konto)) then raise exception 'Dieses Mitglied gibt es nicht.'; end if;
    if exists (select 1 from jsonb_each(t.namen) n where n.key <> platz::text and n.value ->> 'p' = profil::text) then
      raise exception 'Dieses Mitglied ist in diesem Spiel schon zugeordnet.';
    end if;
  end if;
  update public.liveticker l set namen = case when profil is null then l.namen - platz::text
      else l.namen || jsonb_build_object(platz::text, jsonb_build_object('p', profil, 'v', ich)) end where l.spiel_id = spiel;
  -- Ist der Durchgang schon da (nach einer Pause oder am Ende), gilt der Name gleich auch dort
  for d in select w.id from public.wurf_durchgaenge w where w.spiel_id = spiel and w.art = 'spiel' and split_part(w.quelle, '/', 2) = platz::text
             and (w.profile_id is null or w.profile_id::text = alt ->> 'p') loop
    perform public.wurf_verknuepfen(d.id, profil, ich, false);
  end loop;
end $$;

-- 4. Durchgang zuordnen, vorhandene Funktion. Neu: Bei einem Heimspiel gilt der Name auch im Liveticker, solange dort keiner vom PC steht
create or replace function public.wurf_zuordnen(durchgang bigint, profil uuid) returns void
language plpgsql security definer set search_path to '' as $$
declare d public.wurf_durchgaenge; ich uuid := (select auth.uid()); nr text;
begin
  if not public.ist_mitglied() then raise exception 'Nur für Mitglieder.'; end if;
  -- zuerst der Liveticker, dann der Durchgang: dieselbe Reihenfolge wie in spiel_name_setzen
  perform 1 from public.liveticker l where l.spiel_id = (select w.spiel_id from public.wurf_durchgaenge w where w.id = durchgang) for update;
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
  nr := split_part(d.quelle, '/', 2);
  if d.art = 'spiel' and nr ~ '^[0-5]$' then
    update public.liveticker l set namen = case when profil is null then l.namen - nr
        else l.namen || jsonb_build_object(nr, jsonb_build_object('p', profil, 'v', ich)) end
      where l.spiel_id = d.spiel_id and (profil is null or not public.liveticker_name_am_pc(l.stand, nr)
        and not exists (select 1 from jsonb_each(l.namen) n where n.key <> nr and n.value ->> 'p' = profil::text));
  end if;
end $$;

-- 5. Zwischenstand melden, vorhandene Funktion. Neu: Die Antwort nennt die Namen aus der App, {"0": "Nachname, Vorname"}.
-- Das bisherige Programm am PC beachtet die Antwort nicht. Für einen anderen Rückgabewert muss die Funktion neu angelegt werden
drop function public.liveticker_melden(text, bigint, jsonb);
create function public.liveticker_melden(code text, spiel bigint, neu jsonb) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare aus jsonb;
begin
  perform public.liveticker_code_pruefen(code);
  if jsonb_typeof(neu) is distinct from 'object' or octet_length(neu::text) > 8000 then raise exception 'Der Zwischenstand hat ein falsches Format.'; end if;
  if not exists (select 1 from public.spiele s where s.id = spiel and s.heim
                   and now() between s.anpfiff - interval '3 hours' and s.anpfiff + interval '12 hours') then
    raise exception 'Übertragen geht nur bei Heimspielen, ab 3 Stunden vor Beginn.';
  end if;
  insert into public.liveticker as l (spiel_id, stand) values (spiel, neu)
    on conflict (spiel_id) do update set stand = excluded.stand, aktualisiert = now(),
      -- der Name am PC gilt
      namen = (select coalesce(jsonb_object_agg(n.key, n.value), '{}'::jsonb) from jsonb_each(l.namen) n
                 where not public.liveticker_name_am_pc(excluded.stand, n.key));
  -- Alte Zwischenstände (mit Namen der Gegner) werden nicht aufgehoben
  delete from public.liveticker where aktualisiert < now() - interval '14 days';
  select coalesce(jsonb_object_agg(n.key, left(p.nachname || ', ' || p.vorname, 40)), '{}'::jsonb) into aus
    from public.liveticker l, jsonb_each(l.namen) n, public.profiles p where l.spiel_id = spiel and p.id::text = n.value ->> 'p';
  return aus;
end $$;

-- 6. Durchgang vom PC annehmen, vorhandene Funktion. Neu: Ohne Namen vom PC gilt der im Spiel gewählte, und wer zugeordnet hat, bleibt vermerkt
create or replace function public.wurf_melden(code text, neu jsonb) returns void
language plpgsql security definer set search_path to '' as $$
declare d public.wurf_durchgaenge; alt public.wurf_durchgaenge; pid uuid; treffer integer; tag date := (neu ->> 'datum')::date;
        heute date := (now() at time zone 'Europe/Berlin')::date; wahl uuid; wahl_von uuid;
begin
  perform public.liveticker_code_pruefen(code);
  if jsonb_typeof(neu -> 'saetze') is distinct from 'array' or octet_length(neu::text) > 40000 then raise exception 'Der Durchgang hat ein falsches Format.'; end if;
  if tag is null or tag not between heute - 14 and heute then raise exception 'Der Durchgang ist zu alt.'; end if;
  -- im Spiel gewählter Name. Wer sich selbst gewählt hat, bekommt trotzdem „Deine Würfe sind da“, deshalb bleibt „von“ dann leer
  if neu ->> 'art' = 'spiel' and neu ->> 'spiel' is not null and coalesce(neu ->> 'name', '') = '' then
    select p.id, nullif(n.w ->> 'v', p.id::text)::uuid into wahl, wahl_von
      from (select l.namen -> split_part(neu ->> 'quelle', '/', 2) as w from public.liveticker l where l.spiel_id = (neu ->> 'spiel')::bigint for update) n
      join public.profiles p on p.id::text = n.w ->> 'p' and (p.freigegeben or not p.konto);
    if not exists (select 1 from public.profiles p where p.id = wahl_von) then wahl_von := null; end if;
  end if;
  select * into alt from public.wurf_durchgaenge x where x.quelle = neu ->> 'quelle';
  insert into public.wurf_durchgaenge as w (quelle, art, datum, titel, name, wurf, ges, volle, abr, fw, spiel_id)
    values (neu ->> 'quelle', neu ->> 'art', tag, coalesce(neu ->> 'titel', ''), coalesce(neu ->> 'name', ''), (neu ->> 'wurf')::smallint,
            (neu ->> 'ges')::integer, (neu ->> 'volle')::integer, (neu ->> 'abr')::integer, (neu ->> 'fw')::integer,
            (select s.id from public.spiele s where s.id = (neu ->> 'spiel')::bigint and s.heim))
    on conflict (quelle) do update set name = excluded.name, wurf = excluded.wurf, ges = excluded.ges, volle = excluded.volle,
      abr = excluded.abr, fw = excluded.fw, spiel_id = coalesce(excluded.spiel_id, w.spiel_id), aktualisiert = now()
    returning * into d;
  insert into public.wurf_details (durchgang_id, saetze) values (d.id, neu -> 'saetze')
    on conflict (durchgang_id) do update set saetze = excluded.saetze;
  if wahl is not null then
    if d.profile_id is distinct from wahl then perform public.wurf_verknuepfen(d.id, wahl, wahl_von, false); end if;
  -- Ein in der App gewählter Name bleibt, bis am PC ein anderer eingetragen wird
  elsif d.name <> '' and d.name is distinct from alt.name then
    select count(*), min(p.id::text)::uuid into treffer, pid from public.profiles p
      where lower(p.nachname || ', ' || p.vorname) = lower(d.name) and (p.freigegeben or not p.konto);
    if treffer = 1 then perform public.wurf_verknuepfen(d.id, pid, null, coalesce(alt.wurf < 120, false)); end if;
  elsif d.profile_id is not null and d.wurf = 120 and alt.wurf < 120 then   -- schon vor dem letzten Wurf zugeordnet
    perform public.wurf_verknuepfen(d.id, d.profile_id, d.zugeordnet_von, true);
  elsif d.ergebnis_neu then
    -- Nur nachführen, solange dort noch genau das steht, was der PC zuletzt gemeldet hat; sonst wurde von Hand korrigiert
    update public.training_ergebnisse t set ges = d.ges, volle = d.volle, abr = d.abr, fw = d.fw
      where t.id = d.ergebnis_id and (t.ges, t.volle, t.abr, t.fw) is not distinct from (alt.ges, alt.volle, alt.abr, alt.fw);
  end if;
  -- Aufräumen: nicht zugeordnete nach 14 Tagen, einzelne Würfe nach einem Jahr
  delete from public.wurf_durchgaenge x where x.profile_id is null and x.datum < heute - 14;
  delete from public.wurf_details x using public.wurf_durchgaenge w where w.id = x.durchgang_id and w.datum < heute - 365;
end $$;

revoke all on function public.liveticker_name_am_pc(jsonb, text), public.spiel_name_setzen(bigint, integer, uuid),
  public.liveticker_melden(text, bigint, jsonb) from public, anon, authenticated, service_role;
grant execute on function public.spiel_name_setzen(bigint, integer, uuid) to authenticated;
-- anon: das Programm hat kein App-Konto, es weist sich mit dem Code aus
grant execute on function public.liveticker_melden(text, bigint, jsonb) to anon;

-- RÜCKNAHME (App vorher auf v174 zurückstellen):
-- drop function public.liveticker_melden(text, bigint, jsonb), dann aus 20261222_liveticker.sql neu anlegen, mit revoke und grant;
-- wurf_melden aus 20261227_pruefung_v174.sql und wurf_zuordnen aus 20261224_wurfauswertung.sql wieder anlegen (create or replace);
-- drop function public.spiel_name_setzen(bigint, integer, uuid), public.liveticker_name_am_pc(jsonb, text);
-- alter table public.liveticker drop column namen;
