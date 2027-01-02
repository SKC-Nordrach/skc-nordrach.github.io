-- SKC Nordrach App: Cron-Jobs (Stand 26.12.2026)
-- Kann jederzeit nochmal ausgeführt werden, cron.schedule ersetzt den Job mit demselben Namen.
-- Voraussetzung: Erweiterungen pg_cron und pg_net (siehe schema.sql) und Migration 20261225_cron_schluessel.sql.
-- Darin steht auch die Adresse des Projekts, bei einem neuen Projekt dort anpassen.
-- Zeiten in UTC; die Funktionen prüfen selbst die deutsche Uhrzeit.
-- Ersetzt 03_cron.sql, dem mehrere dieser Jobs fehlen.


select cron.schedule('aufgaben-erinnerung', '5 6,7 * * *', $cron$
select public.cron_senden('push', '{"typ":"aufgaben"}');
$cron$);

select cron.schedule('bahnbelegung-aufraeumen', '52 2 * * *', $cron$
delete from intern.bahn_notiz n using public.bahn_belegung b where b.id = n.belegung_id
  and case when b.woechentlich then b.serie_bis else b.datum end < current_date - 30;
delete from public.bahn_belegung b where case when b.woechentlich then b.serie_bis else b.datum end < current_date - 365;
$cron$);

select cron.schedule('geburtstag-jubilaeum', '0 6,7 * * *', $cron$
select public.cron_senden('push', '{"typ":"geburtstag"}');
$cron$);

select cron.schedule('kontakt-aufraeumen', '47 2 * * 0', $cron$
delete from public.kontakt_anfragen where am < now() - interval '6 months';
$cron$);

select cron.schedule('nachricht-geplant', '*/5 * * * *', $cron$
select public.cron_senden('push', '{"typ":"news_geplant"}') where exists (select 1 from public.news where geplant <= now());
$cron$);

select cron.schedule('protokolle-aufraeumen', '37 2 * * 0', $cron$
delete from public.push_log where zeit < now() - interval '90 days'; delete from public.aenderungen where zeit < now() - interval '12 months'; delete from cron.job_run_details where start_time < now() - interval '30 days'; delete from public.meldungen where am < now() - interval '1 year';
$cron$);

select cron.schedule('rueckmelde-erinnerung', '0 16,17 * * 1', $cron$
select public.cron_senden('push', '{"typ":"rueckmeldung"}');
$cron$);

select cron.schedule('sicherung-woechentlich', '17 2 * * 0', $cron$
select public.sicherung_anlegen();
$cron$);

select cron.schedule('spiel-erinnerung', '0 16,17 * * *', $cron$
select public.cron_senden('push', '{"typ":"erinnerung"}');
$cron$);

select cron.schedule('spieltag-ansage', '30 5,6 * * *', $cron$
select public.cron_senden('push', '{"typ":"spieltag"}');
$cron$);

select cron.schedule('stau-check', '*/15 * * * *', $cron$
select public.cron_senden('push', '{"typ":"stau"}');
$cron$);

select cron.schedule('termin-erinnerung', '*/15 * * * *', $cron$
select public.cron_senden('push', '{"typ":"termin_erinnerung"}');
$cron$);

select cron.schedule('wurf-nachricht', '*/2 * * * *', $cron$
select public.cron_senden('push', '{"typ":"wuerfe"}') where exists (select 1 from public.wurf_faellig());
$cron$);

select cron.schedule('training-ergebnis', '0 7-21 * * *', $cron$
select public.cron_senden('training-erinnerung', '{"typ":"training_ergebnis"}');
$cron$);

select cron.schedule('training-feste-plaetze', '1,59 9,10,11 * * 0', $cron$
select public.training_feste_eintragen();
$cron$);

select cron.schedule('trainingsumfrage', '0 10,11 * * 0', $cron$
select public.cron_senden('push', '{"typ":"training"}');
$cron$);
