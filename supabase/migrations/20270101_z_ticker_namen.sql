-- Auswärts-Ticker: Die zweite Meldung zu einem Spiel scheiterte, weil die Spalte namen nicht leer (null) sein darf.
-- Einzige Änderung an der Funktion: namen wird auf ein leeres Objekt gesetzt statt auf null. Rechte bleiben, wie sie sind.
create or replace function public.auswaerts_melden(spiel bigint, durchgang integer, paare jsonb) returns void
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
