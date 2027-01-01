-- Migration „funktionen_v199“ (vorbereitet am 01.01.2027)
-- Fünf neue Funktionen der App v199. Zuerst diese Migration ausführen, danach die App übernehmen.
--   1. Punktesammler: Satz- und Mannschaftspunkte je Spieler in den Einzelergebnissen
--   2. Saisonziele: Tabelle ziele, jeder sieht und ändert nur die eigenen
--   3. Wünsche an die App: Tabellen wuensche und wunsch_stimmen, alle Mitglieder lesen, Antwort nur vom Admin
--   4. Auswärts-Ticker von Hand: Funktion auswaerts_melden
-- Löscht nichts und ändert keine vorhandenen Werte.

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
    on conflict (spiel_id) do update set stand = excluded.stand, aktualisiert = excluded.aktualisiert, namen = null;
end $$;
revoke all on function public.auswaerts_melden(bigint, integer, jsonb) from public, anon, service_role;
grant execute on function public.auswaerts_melden(bigint, integer, jsonb) to authenticated;

-- RÜCKNAHME:
-- drop function public.auswaerts_melden(bigint, integer, jsonb);
-- drop table public.wunsch_stimmen; drop table public.wuensche; drop table public.ziele;
-- alter table public.ergebnisse drop column sp, drop column mp;   (spielberichte_speichern danach wieder in der Fassung vom 25.12.2026 anlegen)
