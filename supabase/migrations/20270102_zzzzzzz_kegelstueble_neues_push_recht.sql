-- Neues aus dem Kegelstüble: Leserecht für die Push-Funktion (02.01.2027)
--
-- kontakt-push liest Überschrift und Text der Meldung mit dem Serverkonto (service_role). Ohne dieses Recht käme keine Nachricht an.
-- Nur Lesen. Für Mitglieder, Pächterin und Besucher der Homepage ändert sich nichts.
grant select on table public.kegelstueble_neues to service_role;

-- RÜCKNAHME:
-- revoke select on table public.kegelstueble_neues from service_role;
