-- Push am Sonntag um 12 Uhr: "Neue Trainingsumfrage"
-- Vorher in Supabase unter Database -> Extensions "pg_cron" und "pg_net" aktivieren.
-- DEIN-PROJEKT, DEIN-ANON-KEY und DEIN-CRON-GEHEIMNIS ersetzen (siehe ANLEITUNG.md, Schritt 6).
-- Cron läuft in UTC: 10:00 und 11:00 UTC decken Sommer- und Winterzeit ab,
-- die Funktion sendet nur, wenn es in Deutschland gerade 12 Uhr ist.
select cron.schedule('trainingsumfrage', '0 10,11 * * 0', $$
  select net.http_post(
    url := 'https://DEIN-PROJEKT.supabase.co/functions/v1/push',
    headers := jsonb_build_object('Content-Type','application/json','x-cron-secret','DEIN-CRON-GEHEIMNIS'),
    body := jsonb_build_object('typ','training')
  );
$$);

-- Erinnerung am Vortag um 18 Uhr an alle Aufgestellten (16 und 17 Uhr UTC, die Funktion prüft die deutsche Uhrzeit)
select cron.schedule('spiel-erinnerung', '0 16,17 * * *', $$
  select net.http_post(
    url := 'https://DEIN-PROJEKT.supabase.co/functions/v1/push',
    headers := jsonb_build_object('Content-Type','application/json','x-cron-secret','DEIN-CRON-GEHEIMNIS'),
    body := jsonb_build_object('typ','erinnerung')
  );
$$);

-- Erinnerung an die Rückmeldung: Montag 18 Uhr an alle ohne Zu-/Absage für den kommenden Spieltag
select cron.schedule('rueckmelde-erinnerung', '0 16,17 * * 1', $$
  select net.http_post(
    url := 'https://DEIN-PROJEKT.supabase.co/functions/v1/push',
    headers := jsonb_build_object('Content-Type','application/json','x-cron-secret','DEIN-CRON-GEHEIMNIS'),
    body := jsonb_build_object('typ','rueckmeldung')
  );
$$);

-- Erinnerung an den Vorstand: Sonntag 19 Uhr, wenn Tabellen vom Wochenende noch fehlen
select cron.schedule('tabellen-erinnerung', '0 17,18 * * 0', $$
  select net.http_post(
    url := 'https://DEIN-PROJEKT.supabase.co/functions/v1/push',
    headers := jsonb_build_object('Content-Type','application/json','x-cron-secret','DEIN-CRON-GEHEIMNIS'),
    body := jsonb_build_object('typ','tabellen')
  );
$$);
