-- „Bahn mieten“ auf der Homepage (02.01.2027)
--
-- Gäste fragen auf skcnordrach.github.io Bahnen an: Tag, Uhrzeit, Personen, Zahl der Bahnen, Anlass, Name, Telefon oder E-Mail.
-- Die Pächterin bekommt einen Push und sieht die Anfragen in der App im Bereich „Kegelstüble“.
--
-- Rechte: Lesen und löschen darf nur die Pächterin (ist_paechter()), auch Vorstand und Admin nicht. Besucher können nur
-- bahn_anfrage_senden() aufrufen, das die Angaben prüft und die Menge begrenzt, und bekommen nie etwas über die Belegung gesagt.
-- Keine IP-Adresse. Die Tabelle liegt wie intern.bahn_notiz im Schema „intern“: nicht über die Schnittstelle erreichbar und
-- nicht in der wöchentlichen Datensicherung, sonst blieben Name und Telefon dort länger liegen als die 30 Tage.

create table intern.bahn_anfragen (
  id bigint generated always as identity primary key,
  am timestamptz not null default now(),
  datum date not null,
  von time not null,
  bis time not null,
  personen smallint not null check (personen between 1 and 200),
  bahnen smallint not null check (bahnen between 1 and 4),
  anlass text not null check (char_length(anlass) between 1 and 60),
  name text not null check (char_length(name) between 2 and 80),
  kontakt text not null check (char_length(kontakt) between 5 and 120),
  nachricht text not null default '' check (char_length(nachricht) <= 500),
  check (bis > von)
);
alter table intern.bahn_anfragen enable row level security;
revoke all on table intern.bahn_anfragen from public, anon, authenticated;

-- Aufruf von der Homepage, ohne Anmeldung. „p_web“ ist ein für Menschen unsichtbares Feld: Ist es ausgefüllt, war es ein Automat.
create function public.bahn_anfrage_senden(p_datum date, p_von time, p_bis time, p_personen int, p_bahnen int, p_anlass text,
  p_name text, p_kontakt text, p_nachricht text default '', p_web text default '') returns text
language plpgsql security definer set search_path = ''
as $$
declare a text := btrim(coalesce(p_anlass, '')); n text := btrim(coalesce(p_name, '')); k text := btrim(coalesce(p_kontakt, ''));
  t text := btrim(coalesce(p_nachricht, '')); heute date := (now() at time zone 'Europe/Berlin')::date;
begin
  if coalesce(p_web, '') <> '' then return 'ok'; end if;
  if p_datum is null or p_datum < heute then raise exception 'Bitte wähle einen Tag, der noch kommt.'; end if;
  if p_datum > heute + 365 then raise exception 'Der Tag liegt zu weit in der Zukunft.'; end if;
  if p_von is null or p_bis is null or p_bis <= p_von then raise exception 'Das Ende muss nach dem Beginn liegen.'; end if;
  if p_personen is null or p_personen not between 1 and 200 then raise exception 'Bitte gib an, wie viele Personen ihr seid.'; end if;
  if p_bahnen is null or p_bahnen not between 1 and 4 then raise exception 'Bitte wähle 1 bis 4 Bahnen.'; end if;
  if char_length(a) not between 1 and 60 or a ~ '[[:cntrl:]]' then raise exception 'Bitte gib einen kurzen Anlass an.'; end if;
  if char_length(n) not between 2 and 80 or n ~ '[[:cntrl:]]' then raise exception 'Bitte gib deinen Namen an.'; end if;
  if char_length(k) > 120 or not (k ~ '^[^@[:space:]]+@[^@[:space:]]+\.[A-Za-z]{2,}$'
       or (k ~ '^[+0-9 ()/.-]+$' and char_length(regexp_replace(k, '[^0-9]', '', 'g')) between 5 and 16)) then
    raise exception 'Die Telefonnummer oder E-Mail-Adresse stimmt nicht.'; end if;
  if char_length(t) > 500 then raise exception 'Die Nachricht ist zu lang.'; end if;
  -- Dieselbe Anfrage noch einmal (doppelt getippt): nicht doppelt speichern
  if exists (select 1 from intern.bahn_anfragen x where x.kontakt = k and x.datum = p_datum and x.von = p_von and x.am > now() - interval '1 hour') then return 'ok'; end if;
  -- Obergrenzen gegen Missbrauch, für alle Besucher zusammen
  if (select count(*) from intern.bahn_anfragen x where x.am > now() - interval '1 hour') >= 5
     or (select count(*) from intern.bahn_anfragen x where x.am > now() - interval '1 day') >= 20 then
    raise exception 'Gerade kommen zu viele Anfragen an. Bitte ruf im Kegelstüble an.';
  end if;
  insert into intern.bahn_anfragen (datum, von, bis, personen, bahnen, anlass, name, kontakt, nachricht)
    values (p_datum, p_von, p_bis, p_personen, p_bahnen, a, n, k, t);
  perform public.cron_senden('kontakt-push', '{"typ":"bahn"}');
  return 'ok';
end $$;

create function public.bahn_anfragen() returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.ist_paechter() then raise exception 'Die Anfragen sieht nur die Pächterin.'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'am', x.am, 'datum', x.datum, 'von', to_char(x.von, 'HH24:MI'), 'bis', to_char(x.bis, 'HH24:MI'),
    'personen', x.personen, 'bahnen', x.bahnen, 'anlass', x.anlass, 'name', x.name, 'kontakt', x.kontakt, 'nachricht', x.nachricht) order by x.datum, x.von, x.id)
    from intern.bahn_anfragen x), '[]'::jsonb);
end $$;

create function public.bahn_anfrage_loeschen(p_id bigint) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.ist_paechter() then raise exception 'Anfragen löscht nur die Pächterin.'; end if;
  delete from intern.bahn_anfragen where id = p_id;
end $$;

revoke all on function public.bahn_anfrage_senden(date, time, time, int, int, text, text, text, text, text) from public;
revoke all on function public.bahn_anfragen() from public, anon;
revoke all on function public.bahn_anfrage_loeschen(bigint) from public, anon;
grant execute on function public.bahn_anfrage_senden(date, time, time, int, int, text, text, text, text, text) to anon, authenticated;
grant execute on function public.bahn_anfragen() to authenticated;
grant execute on function public.bahn_anfrage_loeschen(bigint) to authenticated;

-- Push auch für eine Pächterin, die kein Mitglied ist (bisher nur freigegebene Mitglieder). Vereinsnachrichten bekommt sie
-- trotzdem nicht: Die Funktion „push“ sendet nur an freigegebene Konten.
alter policy "push eigene" on public.push_abos
  with check (profile_id = (select auth.uid()) and ((select public.ist_mitglied()) or (select public.ist_paechter())));

-- Jede Nacht: Anfragen 30 Tage nach dem Wunschtag löschen
select cron.schedule('bahnanfragen-aufraeumen', '57 2 * * *', $cron$
delete from intern.bahn_anfragen where datum < current_date - 30;
$cron$);

-- Der Text über dem Formular endet bisher mit „Am besten vorher anrufen.“ Nur ändern, wenn er noch so dasteht
update public.kegelstueble set text_bahn = replace(text_bahn, ' Am besten vorher anrufen.', '') where text_bahn like '% Am besten vorher anrufen.';

-- RÜCKNAHME:
-- select cron.unschedule('bahnanfragen-aufraeumen');
-- alter policy "push eigene" on public.push_abos with check (profile_id = (select auth.uid()) and (select public.ist_mitglied()));
-- drop function public.bahn_anfrage_senden(date, time, time, int, int, text, text, text, text, text);
-- drop function public.bahn_anfragen(); drop function public.bahn_anfrage_loeschen(bigint); drop table intern.bahn_anfragen;
