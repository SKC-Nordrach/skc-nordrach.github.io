-- „Pächter“ als Amt (02.01.2027, Wunsch: in der Auswahl der Ämter vergeben wie Vorstand, Sportwart usw.)
--
-- Das Amt „paechter“ gibt KEINE Rechte im Verein: ist_vorstand(), ist_sportleitung(), ist_kassensicht() und darf_aemter()
-- zählen ihre Ämter einzeln auf und bleiben unverändert. Es erlaubt nur die Pflege des Kegelstüble (ist_paechter()).
-- Ein Mitglied mit diesem Amt bleibt Mitglied; ein Konto ohne Freigabe mit diesem Amt sieht weiter nichts vom Verein.
-- Die Spalte profiles.paechter aus der ersten Fassung gilt weiter, die App setzt ab v210 nur noch das Amt.

alter table public.profiles drop constraint profiles_amt_check;
alter table public.profiles add constraint profiles_amt_check check (amt = any (array['vorstand1', 'vorstand2', 'sportwart1', 'sportwart2',
  'kassierer', 'schriftfuehrer', 'eventmanager', 'kassenpruefer1', 'kassenpruefer2', 'paechter']));

create or replace function public.ist_paechter() returns boolean
language sql stable security definer set search_path = ''
as $$ select coalesce((select paechter or amt = 'paechter' from public.profiles where id = (select auth.uid())), false); $$;

-- RÜCKNAHME:
-- update public.profiles set amt = null where amt = 'paechter'; Prüfregel profiles_amt_check ohne 'paechter' neu anlegen;
-- ist_paechter() aus 20270102_kegelstueble.sql wieder anlegen.
