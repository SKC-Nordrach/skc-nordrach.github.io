-- Migration „wurf_nachricht“ (vorbereitet am 25.12.2026)
-- Nachricht nach dem Durchgang: „Deine Würfe sind da“. Steht der Name fest, geht sie an diese Person. Im Training ohne Namen geht sie an alle,
-- die für die Uhrzeit in der Trainingsumfrage stehen, mit der Bitte, den Durchgang zuzuordnen.
-- Keine neuen Rechte für Mitglieder, ändert keine vorhandenen Daten.

-- 1. Merken, was schon gemeldet ist
alter table public.wurf_durchgaenge
  add column gemeldet_an uuid,               -- diese Person hat die Nachricht bekommen; wird anders zugeordnet, bekommt sie die richtige Person
  add column umfrage_am timestamptz;         -- ohne Namen: Nachricht an die Eingetragenen der Trainingsumfrage

-- 2. Was ist jetzt fällig? Fertig heißt 120 Wurf oder seit 20 Minuten kein neuer Stand (ein Satz dauert höchstens 12 Minuten).
create function public.wurf_faellig() returns setof public.wurf_durchgaenge
language sql stable security definer set search_path to '' as $$
  select d.* from public.wurf_durchgaenge d, (select (now() at time zone 'Europe/Berlin')::date as heute) h
  where (d.wurf = 120 or d.aktualisiert < now() - interval '20 minutes')
    and case when d.profile_id is not null
      -- wer sich selbst zugeordnet hat, weiß es schon
      then d.datum >= h.heute - 1 and d.gemeldet_an is distinct from d.profile_id and d.zugeordnet_von is distinct from d.profile_id
      else d.art = 'training' and d.datum = h.heute and d.umfrage_am is null end
    and not exists (select 1 from public.einstellungen e where e.schluessel = 'push_aus' and e.wert @> '["wuerfe"]')
$$;

-- 3. Fällige Nachrichten abholen und gleich als gemeldet vermerken, damit nichts doppelt ankommt. ges leer heißt: Name fehlt noch
create function public.wurf_nachrichten() returns table (an uuid[], ges integer, titel text)
language plpgsql security definer set search_path to '' as $$
declare d public.wurf_durchgaenge; ende timestamp; zeit smallint;
begin
  perform pg_advisory_xact_lock(hashtext('wurf_nachrichten'));
  for d in select * from public.wurf_faellig() f order by f.id loop
    if d.profile_id is not null then
      update public.wurf_durchgaenge w set gemeldet_an = d.profile_id where w.id = d.id;
      an := array[d.profile_id]; ges := d.ges; titel := case when d.art = 'spiel' then d.titel else 'im Training' end;
      return next;
    else
      update public.wurf_durchgaenge w set umfrage_am = now() where w.id = d.id;
      -- Uhrzeit der Umfrage, zu der dieser Durchgang passt: die letzte, die 30 Minuten bis 2 Stunden vor dem Ende begann
      ende := d.aktualisiert at time zone 'Europe/Berlin';
      select max(t.uhrzeit) into zeit from public.training t
        where t.datum = d.datum and t.datum + make_interval(hours => t.uhrzeit) between ende - interval '2 hours' and ende - interval '30 minutes';
      -- je Person und Tag nur einmal, und nicht an Leute, deren Durchgang schon einen Namen hat
      with neu as (
        insert into public.meldungen (schluessel)
          select 'wuerfe-' || d.datum || '-' || t.profile_id from public.training t
          where t.datum = d.datum and t.uhrzeit = zeit
            and not exists (select 1 from public.wurf_durchgaenge x where x.profile_id = t.profile_id and x.datum = d.datum)
          on conflict do nothing returning right(schluessel, 36)::uuid as p)
      select array_agg(neu.p) into an from neu;
      if an is not null then ges := null; titel := ''; return next; end if;
    end if;
  end loop;
end $$;

-- Nur für die Push-Funktion, nicht aus der App aufrufbar
revoke all on function public.wurf_faellig(), public.wurf_nachrichten() from public, anon, authenticated, service_role;
grant execute on function public.wurf_nachrichten() to service_role;

-- 4. Alle 2 Minuten nachsehen, die Push-Funktion aber nur aufrufen, wenn etwas fällig ist.
-- Adresse und Geheimnis werden vom vorhandenen Job „stau-check“ übernommen und stehen deshalb nicht hier
select cron.schedule('wurf-nachricht', '*/2 * * * *',
    regexp_replace(replace(command, '''stau''', '''wuerfe'''), ';\s*$', ' where exists (select 1 from public.wurf_faellig());'))
  from cron.job where jobname = 'stau-check';

-- RÜCKNAHME:
-- select cron.unschedule('wurf-nachricht');
-- drop function public.wurf_nachrichten(), public.wurf_faellig();
-- alter table public.wurf_durchgaenge drop column gemeldet_an, drop column umfrage_am;
