-- Kontaktformular der Homepage (skcnordrach.github.io), 01.01.2027
--
-- Besucher der Homepage können dem Verein schreiben. Die Anfrage landet in kontakt_anfragen,
-- der Vorstand bekommt einen Push und liest und beantwortet sie in der App (Verein → Vorstand).
--
-- Rechte: Lesen, als erledigt markieren und löschen dürfen nur Amtsträger (ist_vorstand()).
-- Besucher können die Tabelle weder lesen noch direkt beschreiben. Sie rufen nur kontakt_senden() auf,
-- das die Angaben prüft und die Menge begrenzt. Gespeichert werden Name, E-Mail-Adresse und Nachricht,
-- keine IP-Adresse. Nach sechs Monaten werden Anfragen automatisch gelöscht.

create table public.kontakt_anfragen (
  id bigint generated always as identity primary key,
  am timestamptz not null default now(),
  name text not null check (char_length(name) between 2 and 80),
  email text not null check (char_length(email) <= 120),
  nachricht text not null check (char_length(nachricht) between 10 and 2000),
  erledigt_am timestamptz,
  erledigt_von uuid references public.profiles(id) on delete set null
);
alter table public.kontakt_anfragen enable row level security;
revoke all on table public.kontakt_anfragen from public, anon, authenticated;
grant select, delete on table public.kontakt_anfragen to authenticated;
grant update (erledigt_am, erledigt_von) on table public.kontakt_anfragen to authenticated;
create policy "vorstand liest" on public.kontakt_anfragen for select to authenticated using ((select public.ist_vorstand()));
create policy "vorstand erledigt" on public.kontakt_anfragen for update to authenticated
  using ((select public.ist_vorstand())) with check ((select public.ist_vorstand()));
create policy "vorstand löscht" on public.kontakt_anfragen for delete to authenticated using ((select public.ist_vorstand()));

-- Aufruf von der Homepage, ohne Anmeldung. „web“ ist ein für Menschen unsichtbares Feld: Ist es ausgefüllt,
-- war es ein Automat, dann wird nichts gespeichert und trotzdem „ok“ gemeldet.
create function public.kontakt_senden(name text, email text, nachricht text, web text default '')
returns text
language plpgsql security definer
set search_path = ''
as $$
declare n text := btrim(coalesce(name, '')); m text := lower(btrim(coalesce(email, ''))); t text := btrim(coalesce(nachricht, ''));
begin
  if coalesce(web, '') <> '' then return 'ok'; end if;
  if char_length(n) not between 2 and 80 or n ~ '[[:cntrl:]]' then raise exception 'Bitte gib deinen Namen an.'; end if;
  if char_length(m) > 120 or m !~ '^[^@[:space:]]+@[^@[:space:]]+\.[a-z]{2,}$' then raise exception 'Die E-Mail-Adresse stimmt nicht.'; end if;
  if char_length(t) not between 10 and 2000 then raise exception 'Die Nachricht ist zu kurz oder zu lang.'; end if;
  -- Dieselbe Nachricht noch einmal (doppelt getippt): nicht doppelt speichern
  if exists (select 1 from public.kontakt_anfragen k where k.email = m and k.nachricht = t and k.am > now() - interval '1 hour') then return 'ok'; end if;
  -- Obergrenzen gegen Missbrauch, für alle Besucher zusammen
  if (select count(*) from public.kontakt_anfragen k where k.am > now() - interval '1 hour') >= 5
     or (select count(*) from public.kontakt_anfragen k where k.am > now() - interval '1 day') >= 20 then
    raise exception 'Gerade kommen zu viele Anfragen an. Bitte schreib uns eine E-Mail.';
  end if;
  insert into public.kontakt_anfragen (name, email, nachricht) values (n, m, t);
  perform public.cron_senden('push', '{"typ":"kontakt"}');
  return 'ok';
end $$;
revoke all on function public.kontakt_senden(text, text, text, text) from public;
grant execute on function public.kontakt_senden(text, text, text, text) to anon, authenticated;

select cron.schedule('kontakt-aufraeumen', '47 2 * * 0', $cron$
delete from public.kontakt_anfragen where am < now() - interval '6 months';
$cron$);

-- RÜCKNAHME:
-- select cron.unschedule('kontakt-aufraeumen');
-- drop function public.kontakt_senden(text, text, text, text);
-- drop table public.kontakt_anfragen;
