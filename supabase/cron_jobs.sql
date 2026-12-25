-- SKC Nordrach App: Cron-Jobs (Stand 22.12.2026, aus cron.job ausgelesen)
-- Vor dem Ausführen ersetzen: <PROJEKT> (Teil vor .supabase.co) und <CRON_SECRET> (gleicher Wert wie das Edge-Function-Secret CRON_SECRET).
-- Voraussetzung: Erweiterungen pg_cron und pg_net (siehe schema.sql). Zeiten in UTC; die Funktionen prüfen selbst die deutsche Uhrzeit.
-- Ersetzt 03_cron.sql, dem mehrere dieser Jobs fehlen.


select cron.schedule('aufgaben-erinnerung', '5 6,7 * * *', $cron$
select net.http_post(
    url := 'https://<PROJEKT>.supabase.co/functions/v1/push',
    headers := jsonb_build_object('Content-Type','application/json','x-cron-secret','<CRON_SECRET>'),
    body := jsonb_build_object('typ','aufgaben')
  );
$cron$);

select cron.schedule('geburtstag-jubilaeum', '0 6,7 * * *', $cron$
select net.http_post(
    url := 'https://<PROJEKT>.supabase.co/functions/v1/push',
    headers := jsonb_build_object('Content-Type','application/json','x-cron-secret','<CRON_SECRET>'),
    body := jsonb_build_object('typ','geburtstag')
  );
$cron$);

select cron.schedule('protokolle-aufraeumen', '37 2 * * 0', $cron$
delete from public.push_log where zeit < now() - interval '90 days'; delete from public.aenderungen where zeit < now() - interval '12 months'; delete from cron.job_run_details where start_time < now() - interval '30 days';
$cron$);

select cron.schedule('rueckmelde-erinnerung', '0 16,17 * * 1', $cron$
select net.http_post(
    url := 'https://<PROJEKT>.supabase.co/functions/v1/push',
    headers := jsonb_build_object('Content-Type','application/json','x-cron-secret','<CRON_SECRET>'),
    body := jsonb_build_object('typ','rueckmeldung')
  );
$cron$);

select cron.schedule('sicherung-woechentlich', '17 2 * * 0', $cron$
select public.sicherung_anlegen();
$cron$);

select cron.schedule('spiel-erinnerung', '0 16,17 * * *', $cron$
select net.http_post(
    url := 'https://<PROJEKT>.supabase.co/functions/v1/push',
    headers := jsonb_build_object('Content-Type','application/json','x-cron-secret','<CRON_SECRET>'),
    body := jsonb_build_object('typ','erinnerung')
  );
$cron$);

select cron.schedule('spieltag-ansage', '30 5,6 * * *', $cron$
select net.http_post(
    url := 'https://<PROJEKT>.supabase.co/functions/v1/push',
    headers := jsonb_build_object('Content-Type','application/json','x-cron-secret','<CRON_SECRET>'),
    body := jsonb_build_object('typ','spieltag')
  );
$cron$);

select cron.schedule('stau-check', '*/15 * * * *', $cron$
select net.http_post(
    url := 'https://<PROJEKT>.supabase.co/functions/v1/push',
    headers := jsonb_build_object('Content-Type','application/json','x-cron-secret','<CRON_SECRET>'),
    body := jsonb_build_object('typ','stau')
  );
$cron$);

select cron.schedule('termin-erinnerung', '*/15 * * * *', $cron$
select net.http_post(
    url := 'https://<PROJEKT>.supabase.co/functions/v1/push',
    headers := jsonb_build_object('Content-Type','application/json','x-cron-secret','<CRON_SECRET>'),
    body := jsonb_build_object('typ','termin_erinnerung')
  );
$cron$);

select cron.schedule('wurf-nachricht', '*/2 * * * *', $cron$
select net.http_post(
    url := 'https://<PROJEKT>.supabase.co/functions/v1/push',
    headers := jsonb_build_object('Content-Type','application/json','x-cron-secret','<CRON_SECRET>'),
    body := jsonb_build_object('typ','wuerfe')
  ) where exists (select 1 from public.wurf_faellig());
$cron$);

select cron.schedule('training-ergebnis', '0 7-21 * * *', $cron$
select net.http_post(
    url := 'https://<PROJEKT>.supabase.co/functions/v1/training-erinnerung',
    headers := jsonb_build_object('Content-Type','application/json','x-cron-secret','<CRON_SECRET>'),
    body := jsonb_build_object('typ','training_ergebnis')
  );
$cron$);

select cron.schedule('training-feste-plaetze', '1 10,11 * * 0', $cron$
select public.training_feste_eintragen();
$cron$);

select cron.schedule('trainingsumfrage', '0 10,11 * * 0', $cron$
select net.http_post(
    url := 'https://<PROJEKT>.supabase.co/functions/v1/push',
    headers := jsonb_build_object('Content-Type','application/json','x-cron-secret','<CRON_SECRET>'),
    body := jsonb_build_object('typ','training')
  );
$cron$);
