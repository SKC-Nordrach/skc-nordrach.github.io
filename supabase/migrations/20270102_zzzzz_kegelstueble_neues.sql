-- Neues aus dem Kegelstüble (02.01.2027)
--
-- Die Pächterin schreibt kurze Meldungen mit Ablaufdatum. Sie stehen auf der Homepage (Seite „Kegelstüble“ und Startseite)
-- und in der App unter „Verein“, auf Wunsch geht ein Push an die Mitglieder (neue, abschaltbare Push-Art „kegelstueble“).
--
-- Rechte: Lesen dürfen freigegebene Mitglieder und die Pächterin. Schreiben und ändern darf nur die Pächterin, und nur über
-- kegelstueble_neues_speichern(), das die Angaben prüft. Löschen dürfen die Pächterin und Amtsträger (falls etwas Falsches im Netz steht).
-- Ohne Anmeldung ist die Tabelle nicht erreichbar, homepage_daten() gibt nur die drei neuesten laufenden Meldungen heraus.

create table public.kegelstueble_neues (
  id bigint generated always as identity primary key,
  am timestamptz not null default now(),
  titel text not null check (char_length(titel) between 3 and 60),
  text text not null default '' check (char_length(text) <= 300),
  bis date not null
);
alter table public.kegelstueble_neues enable row level security;
revoke all on table public.kegelstueble_neues from public, anon, authenticated;
grant select, delete on table public.kegelstueble_neues to authenticated;
create policy "kegelstueble neues lesen" on public.kegelstueble_neues for select to authenticated
  using ((select public.ist_mitglied()) or (select public.ist_paechter()));
create policy "kegelstueble neues löschen" on public.kegelstueble_neues for delete to authenticated
  using ((select public.ist_paechter()) or (select public.ist_vorstand()));
-- Anlegen und Ändern: keine Regel, kein Recht, nur über die Funktion.

-- Wann zuletzt ein Push zu einer Meldung ging. Steht hier und nicht bei der Meldung, damit Löschen die Tagesgrenze nicht aufhebt
alter table public.kegelstueble add column neues_push_am timestamptz;

-- p_id leer: neue Meldung, sonst ändern (nie mit Push). Antwort: 'push' oder 'ok'
create function public.kegelstueble_neues_speichern(p_id bigint, p_titel text, p_text text, p_bis date, p_push boolean default false) returns text
language plpgsql security definer set search_path = ''
as $$
declare t text := btrim(coalesce(p_titel, '')); x text := btrim(coalesce(p_text, '')); heute date := (now() at time zone 'Europe/Berlin')::date;
  neu bigint; zuletzt timestamptz;
begin
  if not public.ist_paechter() then raise exception 'Neues aus dem Kegelstüble schreibt nur die Pächterin.'; end if;
  if char_length(t) not between 3 and 60 or t ~ '[[:cntrl:]]' then raise exception 'Bitte gib eine Überschrift mit 3 bis 60 Zeichen an.'; end if;
  if char_length(x) > 300 then raise exception 'Der Text ist zu lang, höchstens 300 Zeichen.'; end if;
  if p_bis is null or p_bis < heute then raise exception 'Bitte wähle bei „Zeigen bis“ einen Tag, der noch kommt.'; end if;
  if p_bis > heute + 90 then raise exception 'Eine Meldung kann höchstens 90 Tage stehen.'; end if;
  -- Zeile sperren: zwei gleichzeitige Aufrufe laufen nacheinander, die Grenzen unten gelten dann sicher
  select k.neues_push_am into zuletzt from public.kegelstueble k where k.id = 1 for update;
  if p_id is not null then
    update public.kegelstueble_neues n set titel = t, text = x, bis = p_bis where n.id = p_id;
    if not found then raise exception 'Diese Meldung gibt es nicht mehr.'; end if;
    return 'ok';
  end if;
  -- doppelt getippt
  if exists (select 1 from public.kegelstueble_neues n where n.titel = t and n.text = x and n.bis = p_bis) then return 'ok'; end if;
  if (select count(*) from public.kegelstueble_neues n where n.bis >= heute) >= 3 then
    raise exception 'Es stehen schon drei Meldungen da. Bitte lösche zuerst eine.'; end if;
  if p_push and (zuletzt at time zone 'Europe/Berlin')::date = heute then
    raise exception 'Heute ging schon eine Nachricht an die Mitglieder. Bitte veröffentliche ohne Nachricht oder warte bis morgen.'; end if;
  insert into public.kegelstueble_neues (titel, text, bis) values (t, x, p_bis) returning id into neu;
  if not coalesce(p_push, false) then return 'ok'; end if;
  update public.kegelstueble k set neues_push_am = now() where k.id = 1;
  perform public.cron_senden('kontakt-push', jsonb_build_object('typ', 'neues', 'id', neu));
  return 'push';
end $$;
revoke all on function public.kegelstueble_neues_speichern(bigint, text, text, date, boolean) from public, anon;
grant execute on function public.kegelstueble_neues_speichern(bigint, text, text, date, boolean) to authenticated;

-- Jede Nacht: abgelaufene Meldungen löschen (ausgeblendet werden sie schon vorher, am Tag nach „Zeigen bis“)
select cron.schedule('kegelstueble-neues-aufraeumen', '3 3 * * *', $cron$
delete from public.kegelstueble_neues where bis < current_date - 1;
$cron$);

-- homepage_daten(): nur das Feld „neues“ im Block „kegelstueble“ kommt dazu
create or replace function public.homepage_daten()
returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'stand', to_char(now() at time zone 'Europe/Berlin', 'YYYY-MM-DD"T"HH24:MI'),
    'kegelstueble', (select jsonb_build_object('zeiten', k.zeiten, 'zusatz', k.zeiten_zusatz, 'hinweis', k.hinweis,
               'telefon', k.telefon, 'bahn', k.text_bahn, 'essen', k.text_essen, 'karte', to_jsonb(k.karte), 'fotos', to_jsonb(k.fotos), 'karte_pdf', k.karte_pdf,
               'neues', coalesce((select jsonb_agg(jsonb_build_object('datum', to_char(n.am at time zone 'Europe/Berlin', 'YYYY-MM-DD'), 'titel', n.titel, 'text', n.text, 'bis', n.bis) order by n.am desc)
                 from public.kegelstueble_neues n where n.bis >= (now() at time zone 'Europe/Berlin')::date), '[]'::jsonb))
      from public.kegelstueble k where k.id = 1),
    'news', coalesce((
      select jsonb_agg(jsonb_build_object('id', n.id, 'datum', to_char(n.created_at at time zone 'Europe/Berlin', 'YYYY-MM-DD'),
               'titel', n.titel, 'text', n.text, 'foto', n.foto) order by n.created_at desc)
      from (select id, created_at, titel, text, foto from public.news
            where homepage and geplant is null order by created_at desc limit 30) n), '[]'::jsonb),
    'spiele', coalesce((
      select jsonb_agg(jsonb_build_object('m', s.mannschaft, 'tag', s.spieltag,
               'anpfiff', to_char(s.anpfiff at time zone 'Europe/Berlin', 'YYYY-MM-DD HH24:MI'),
               'heim', s.heim, 'gegner', s.gegner, 'ort', o.name,
               'mp', case when b.id is null then null else jsonb_build_array(b.mp_wir, b.mp_gegner) end,
               'kegel', case when b.holz_wir is null then null else jsonb_build_array(b.holz_wir, b.holz_gegner) end)
             order by s.anpfiff, s.mannschaft)
      from public.spiele s
      left join public.spielorte o on o.id = s.spielort_id
      left join public.spielberichte b on b.mannschaft = s.mannschaft and b.spieltag = s.spieltag and b.heim = s.heim
                                       and b.datum between (s.anpfiff at time zone 'Europe/Berlin')::date - 200 and (s.anpfiff at time zone 'Europe/Berlin')::date + 200), '[]'::jsonb),
    'tabellen', coalesce((
      select jsonb_agg(jsonb_build_object('m', t.mannschaft, 'liga', t.liga, 'stand', t.stand, 'zeilen', (
               select jsonb_agg(jsonb_build_object('pl', r->'pl', 'team', r->'team', 'sp', r#>'{gesamt,sp}',
                        'tp', r#>'{gesamt,tp}', 'mp', r#>'{gesamt,mp}', 'kegel', r#>'{gesamt,kegel}') order by (r->>'pl')::int)
               from jsonb_array_elements(t.daten->'tabelle') r)) order by t.mannschaft)
      from (select distinct on (mannschaft) mannschaft, liga, stand, daten
            from public.liga_tabellen order by mannschaft, saison desc, spieltag desc) t), '[]'::jsonb));
$$;

-- RÜCKNAHME:
-- select cron.unschedule('kegelstueble-neues-aufraeumen');
-- homepage_daten() aus 20270102_z_kegelstueble_pdf.sql wieder anlegen;
-- drop function public.kegelstueble_neues_speichern(bigint, text, text, date, boolean);
-- drop table public.kegelstueble_neues; alter table public.kegelstueble drop column neues_push_am;
