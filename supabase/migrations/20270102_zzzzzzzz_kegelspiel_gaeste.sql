-- Migration „kegelspiel_gaeste“ (vorbereitet am 02.01.2027, noch nicht ausgeführt)
-- Gäste starten ein Kegelspiel am eigenen Handy (Seite spiel.html, QR-Code am Tisch), der Liveticker am Streaming-PC holt den Auftrag ab.
--
-- Rechte: Beide Tabellen liegen im Schema intern, niemand liest oder schreibt sie direkt. Gäste haben kein Konto, sie rufen nur
-- kegelspiel_lage, _starten, _stand und _griff auf. Starten geht nur mit dem Code, der gerade auf dem Fernseher steht. Danach gilt
-- die zufällige Nummer des Auftrags als Ausweis, sie steht nur auf dem Handy, das gestartet hat. kegelspiel_pc weist sich mit dem
-- Code des Liveticker-Geräts aus, wie alle anderen Meldungen des PCs.
-- Daten: Namen der Gäste sind freiwillig. Sie werden gelöscht, sobald der PC sie bestätigt hat, sonst nach drei Minuten beim
-- nächsten Aufruf, spätestens durch den stündlichen Lauf. Keine IP-Adresse. Aufträge ohne Namen sind nach zwölf Stunden weg.

create table intern.kegelspiel_pc (
  nur_eine boolean primary key default true check (nur_eine),
  codes text[] not null default '{}',               -- der Code am Fernseher und kurz noch der vorige
  lage jsonb not null default '{}',                 -- {"bahnen": ["frei", "training", ...], "spiele": ["tannenbaum"], "grund": ""}
  gesehen timestamptz not null default '-infinity', -- letzte Meldung des PCs
  gefragt timestamptz not null default '-infinity', -- letzter Aufruf der Seite, danach meldet sich der PC öfter
  falsch integer not null default 0,
  falsch_ab timestamptz not null default '-infinity'
);
insert into intern.kegelspiel_pc default values;

create table intern.kegelspiel_auftraege (
  id uuid primary key default gen_random_uuid(),
  am timestamptz not null default now(),
  status text not null default 'neu' check (status in ('neu', 'laeuft', 'abgelehnt', 'ende')),
  spiel text not null,
  bahnen smallint[] not null,
  programm text not null,
  spieler jsonb,                                    -- Namen je Team, null sobald der PC sie hat
  grund text,
  stand jsonb                                       -- Spielstand ohne Namen, vom PC
);
create table intern.kegelspiel_griffe (
  nr bigint generated always as identity primary key,
  am timestamptz not null default now(),
  auftrag uuid not null references intern.kegelspiel_auftraege(id) on delete cascade,
  was text not null,
  team smallint,
  kegel smallint
);
create index on intern.kegelspiel_griffe (auftrag);
alter table intern.kegelspiel_pc enable row level security;
alter table intern.kegelspiel_auftraege enable row level security;
alter table intern.kegelspiel_griffe enable row level security;
revoke all on table intern.kegelspiel_pc, intern.kegelspiel_auftraege, intern.kegelspiel_griffe from public, anon, authenticated, service_role;

create function intern.kegelspiel_raeume_auf() returns void
language sql security definer set search_path to '' as $$
  update intern.kegelspiel_auftraege set status = 'abgelehnt', spieler = null, grund = 'Der Fernseher hat nicht geantwortet. Bitte noch einmal versuchen.'
    where status = 'neu' and am < now() - interval '3 minutes';
  delete from intern.kegelspiel_auftraege where am < now() - interval '12 hours';
$$;

-- 1. Was ist gerade möglich? Der Code am Fernseher kommt hier nie heraus
create function public.kegelspiel_lage() returns jsonb
language plpgsql security definer set search_path to '' as $$
declare p intern.kegelspiel_pc;
begin
  update intern.kegelspiel_pc set gefragt = now() where gefragt < now() - interval '1 minute';
  select * into p from intern.kegelspiel_pc;
  return p.lage || jsonb_build_object('an', p.gesehen > now() - interval '45 seconds');
end $$;

-- 2. Spiel starten. Fehler kommen als {"fehler": ...} zurück: Eine Ausnahme würde den Zähler der falschen Codes zurückdrehen
create function public.kegelspiel_starten(tv text, spiel text, bahnen integer[], programm text, spieler jsonb) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare p intern.kegelspiel_pc; neu uuid; namen jsonb;
begin
  perform intern.kegelspiel_raeume_auf();
  select * into p from intern.kegelspiel_pc for update;
  if p.gesehen <= now() - interval '45 seconds' then return '{"fehler": "Der Liveticker an der Bahn ist gerade aus."}'; end if;
  if p.falsch_ab < now() - interval '10 minutes' then
    p.falsch := 0;
    update intern.kegelspiel_pc set falsch = 0, falsch_ab = now();
  end if;
  if p.falsch >= 20 then return '{"fehler": "Zu viele falsche Codes. Bitte in zehn Minuten noch einmal versuchen."}'; end if;
  if tv is null or not btrim(tv) = any (p.codes) then
    update intern.kegelspiel_pc set falsch = falsch + 1;
    return '{"fehler": "Der Code stimmt nicht. Er steht oben auf dem Fernseher."}';
  end if;
  if spiel is null or spiel !~ '^[a-z0-9_-]{1,30}$' or programm is null or programm !~ '^[a-z]{1,10}$'
     or bahnen is null or cardinality(bahnen) not between 1 and 4 or array_position(bahnen, null) is not null or not (1 <= all (bahnen) and 4 >= all (bahnen))
     or jsonb_typeof(spieler) is distinct from 'array' or octet_length(spieler::text) > 6000 then
    return '{"fehler": "Diese Angaben passen nicht zusammen."}';
  end if;
  if jsonb_array_length(spieler) <> cardinality(bahnen)
     or exists (select 1 from jsonb_array_elements(spieler) t where jsonb_typeof(t) <> 'array') then
    return '{"fehler": "Diese Angaben passen nicht zusammen."}';
  end if;
  -- nur kurze Texte ohne Steuerzeichen, höchstens zwölf je Team
  select jsonb_agg((select coalesce(jsonb_agg(n order by nr), '[]') from (
      select left(btrim(regexp_replace(x.v, '[[:cntrl:][:space:]]+', ' ', 'g')), 20) n, x.nr
      from jsonb_array_elements_text(t.v) with ordinality x(v, nr)) y where n <> '' and nr <= 12) order by t.nr)
    into namen from jsonb_array_elements(spieler) with ordinality t(v, nr);
  if (select count(*) from intern.kegelspiel_auftraege a where a.status = 'neu') >= 4
     or (select count(*) from intern.kegelspiel_auftraege a where a.am > now() - interval '1 hour') >= 40 then
    return '{"fehler": "Gerade starten zu viele Spiele. Bitte kurz warten."}';
  end if;
  insert into intern.kegelspiel_auftraege (spiel, bahnen, programm, spieler) values (spiel, bahnen, programm, namen) returning id into neu;
  return jsonb_build_object('id', neu);
end $$;

-- 3. Das eigene Spiel ansehen
create function public.kegelspiel_stand(auftrag uuid) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare a intern.kegelspiel_auftraege;
begin
  perform intern.kegelspiel_raeume_auf();
  update intern.kegelspiel_pc set gefragt = now() where gefragt < now() - interval '1 minute';
  select * into a from intern.kegelspiel_auftraege x where x.id = auftrag;
  if not found then return '{"status": "ende"}'; end if;
  return jsonb_build_object('status', a.status, 'grund', a.grund, 'spiel', a.spiel, 'bahnen', a.bahnen, 'stand', a.stand,
    'an', (select gesehen > now() - interval '45 seconds' from intern.kegelspiel_pc));
end $$;

-- 4. Eingreifen: Wurf nachtragen oder streichen, überspringen, noch einmal, beenden
create function public.kegelspiel_griff(auftrag uuid, was text, team integer default null, kegel integer default null) returns jsonb
language plpgsql security definer set search_path to '' as $$
begin
  if was is null or was not in ('wurf', 'streichen', 'weiter', 'nochmal', 'ende') or team not between 0 and 3 or kegel not between 0 and 9
     or was in ('wurf', 'streichen', 'weiter') and team is null or was = 'wurf' and kegel is null then
    return '{"fehler": "Diese Angabe passt nicht."}';
  end if;
  perform 1 from intern.kegelspiel_auftraege a where a.id = auftrag and a.status = 'laeuft' for update;
  if not found then return '{"fehler": "Dieses Spiel läuft nicht mehr."}'; end if;
  if (select count(*) from intern.kegelspiel_griffe g where g.auftrag = kegelspiel_griff.auftrag) >= 10 then
    return '{"fehler": "Bitte kurz warten, der Fernseher ist noch nicht so weit."}';
  end if;
  insert into intern.kegelspiel_griffe (auftrag, was, team, kegel) values (auftrag, was, team, kegel);
  return '{"ok": true}';
end $$;

-- 5. Der PC meldet sich und holt ab. „spiele“: [{"id", "status", "grund", "stand"}], „bis“: letzter erledigter Griff
create function public.kegelspiel_pc(code text, codes text[], lage jsonb, spiele jsonb, bis bigint) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare gefragt_am timestamptz;
begin
  perform public.liveticker_code_pruefen(code);
  if codes is null or cardinality(codes) > 2 or exists (select 1 from unnest(codes) c where c is null or c !~ '^[0-9]{4}$')
     or jsonb_typeof(lage) is distinct from 'object' or octet_length(lage::text) > 2000
     or jsonb_typeof(spiele) is distinct from 'array' or octet_length(spiele::text) > 20000 then raise exception 'Die Kegelspiele haben ein falsches Format.'; end if;
  update intern.kegelspiel_pc p set codes = kegelspiel_pc.codes, lage = kegelspiel_pc.lage, gesehen = now() returning p.gefragt into gefragt_am;
  -- Sobald der PC einen Auftrag kennt, sind die Namen hier weg
  update intern.kegelspiel_auftraege a set status = s.status, spieler = null, grund = left(s.grund, 200), stand = s.stand
    from jsonb_to_recordset(spiele) as s(id uuid, status text, grund text, stand jsonb)
    where a.id = s.id and s.status in ('laeuft', 'abgelehnt', 'ende') and a.status in ('neu', 'laeuft');
  delete from intern.kegelspiel_griffe g where g.nr <= bis
    or exists (select 1 from intern.kegelspiel_auftraege a where a.id = g.auftrag and a.status <> 'laeuft');
  perform intern.kegelspiel_raeume_auf();
  return jsonb_build_object(
    'auftraege', (select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'spiel', a.spiel, 'bahnen', a.bahnen, 'programm', a.programm, 'spieler', a.spieler) order by a.am), '[]')
                  from intern.kegelspiel_auftraege a where a.status = 'neu'),
    'griffe', (select coalesce(jsonb_agg(jsonb_build_object('nr', g.nr, 'id', g.auftrag, 'was', g.was, 'team', g.team, 'kegel', g.kegel) order by g.nr), '[]')
               from intern.kegelspiel_griffe g),
    'schnell', gefragt_am > now() - interval '5 minutes');
end $$;

revoke all on function intern.kegelspiel_raeume_auf() from public, anon, authenticated, service_role;
revoke all on function public.kegelspiel_lage(), public.kegelspiel_starten(text, text, integer[], text, jsonb), public.kegelspiel_stand(uuid),
  public.kegelspiel_griff(uuid, text, integer, integer), public.kegelspiel_pc(text, text[], jsonb, jsonb, bigint) from public, anon, authenticated, service_role;
-- anon: Gäste und der PC haben kein App-Konto. authenticated: Mitglieder, die auf demselben Handy angemeldet sind
grant execute on function public.kegelspiel_lage(), public.kegelspiel_starten(text, text, integer[], text, jsonb), public.kegelspiel_stand(uuid),
  public.kegelspiel_griff(uuid, text, integer, integer) to anon, authenticated;
grant execute on function public.kegelspiel_pc(text, text[], jsonb, jsonb, bigint) to anon;

select cron.schedule('kegelspiel-aufraeumen', '23 * * * *', $cron$ select intern.kegelspiel_raeume_auf(); $cron$);

-- RÜCKNAHME:
-- select cron.unschedule('kegelspiel-aufraeumen');
-- drop function public.kegelspiel_pc(text, text[], jsonb, jsonb, bigint), public.kegelspiel_griff(uuid, text, integer, integer),
--   public.kegelspiel_stand(uuid), public.kegelspiel_starten(text, text, integer[], text, jsonb), public.kegelspiel_lage(), intern.kegelspiel_raeume_auf();
-- drop table intern.kegelspiel_griffe, intern.kegelspiel_auftraege, intern.kegelspiel_pc;
