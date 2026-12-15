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

-- Feste Trainingsplätze: Sonntag ab 12 Uhr einmal eintragen (10:01 und 11:01 UTC, die Funktion prüft die deutsche Uhrzeit)
select cron.schedule('training-feste-plaetze', '1 10,11 * * 0', $$ select public.training_feste_eintragen(); $$);

-- Datensicherung: jeden Sonntag 02:17 UTC
select cron.schedule('sicherung-woechentlich', '17 2 * * 0', $$ select public.sicherung_anlegen(); $$);

-- Geburtstage und Vereinsjubiläen: 6 und 7 Uhr UTC, die Funktion sendet nur um 8 Uhr deutscher Zeit
select cron.schedule('geburtstag-jubilaeum', '0 6,7 * * *', $$
  select net.http_post(
    url := 'https://DEIN-PROJEKT.supabase.co/functions/v1/push',
    headers := jsonb_build_object('Content-Type','application/json','x-cron-secret','DEIN-CRON-GEHEIMNIS'),
    body := jsonb_build_object('typ','geburtstag')
  );
$$);

-- Der automatische Abruf von kegel-sport.info (Cron-Jobs tabellen-abruf-sa/-so/-mo) ist seit Dezember 2026 abgeschaltet.
-- Tabellen und Spielberichte werden wieder als PDF hochgeladen.

-- Trainingsergebnis eintragen: 18, 19, 20 und 21 Uhr deutscher Zeit (16 bis 20 Uhr UTC deckt Sommer- und Winterzeit ab),
-- jeweils an die Trainierenden der vorigen Stunde. Eigene Edge Function "training-erinnerung".
select cron.schedule('training-ergebnis', '0 16-20 * * *', $$
  select net.http_post(
    url := 'https://DEIN-PROJEKT.supabase.co/functions/v1/training-erinnerung',
    headers := jsonb_build_object('Content-Type','application/json','x-cron-secret','DEIN-CRON-GEHEIMNIS'),
    body := jsonb_build_object('typ','training_ergebnis')
  );
$$);
