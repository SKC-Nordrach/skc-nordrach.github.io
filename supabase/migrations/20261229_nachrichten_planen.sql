-- Nachrichten später veröffentlichen.
-- geplant: Zeitpunkt der Veröffentlichung, null = schon veröffentlicht (gilt für alle bisherigen Nachrichten).
-- geplant_push: beim Veröffentlichen einen Push an alle senden.
alter table public.news
  add column geplant timestamptz,
  add column geplant_push boolean not null default false;

-- Geplante Nachrichten sehen nur Amtsträger (ohne Kassenprüfer), veröffentlichte wie bisher alle Mitglieder.
-- Schreiben dürfen weiterhin nur Amtsträger, diese Regeln bleiben unverändert.
alter policy "mitglieder lesen" on public.news
  using ((select public.ist_mitglied()) and (geplant is null or (select public.ist_vorstand())));

-- Alle 5 Minuten: nur wenn etwas fällig ist, veröffentlicht die Funktion „push“ die Nachricht und verschickt den Push
select cron.schedule('nachricht-geplant', '*/5 * * * *', $cron$
select public.cron_senden('push', '{"typ":"news_geplant"}') where exists (select 1 from public.news where geplant <= now());
$cron$);
