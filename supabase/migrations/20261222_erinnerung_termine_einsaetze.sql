-- Erinnerung an Vereinstermine (wer noch nicht geantwortet hat) und Arbeitseinsätze (Eingeteilte), Zeitpunkt vom Vorstand änderbar
-- Rechte: keine neuen Regeln nötig, es gelten die vorhandenen der Tabellen (Mitglieder lesen, Amtsträger außer Kassenprüfer ändern)

-- 1. Zwei neue Felder je Tabelle: wann erinnert werden soll (leer = keine Erinnerung) und wann zuletzt erinnert wurde
alter table public.termine   add column erinnerung_am timestamptz, add column erinnert_am timestamptz;
alter table public.einsaetze add column erinnerung_am timestamptz, add column erinnert_am timestamptz;

-- 2. Schon angelegte, kommende Einträge bekommen den Standard, wenn er noch in der Zukunft liegt
update public.termine t set erinnerung_am = s.am
  from (select id, (coalesce(zusage_bis - 2, (beginn at time zone 'Europe/Berlin')::date - 3) + time '18:00') at time zone 'Europe/Berlin' as am from public.termine) s
  where s.id = t.id and t.beginn > now() and s.am > now();
update public.einsaetze e set erinnerung_am = s.am
  from (select id, (datum - 1 + time '18:00') at time zone 'Europe/Berlin' as am from public.einsaetze) s
  where s.id = e.id and s.am > now();

-- 3. Alle 15 Minuten prüfen. Adresse und Geheimnis werden vom vorhandenen Job „stau-check“ übernommen und stehen deshalb nicht hier
select cron.schedule('termin-erinnerung', '*/15 * * * *', replace(command, '''stau''', '''termin_erinnerung'''))
  from cron.job where jobname = 'stau-check';
