-- Migration „geburtstage_service_role_rechte“ (19.12.2026, live; Datei am 21.12.2026 nachgetragen)
-- Edge Function "push" (typ geburtstag) läuft als service_role und braucht Lesezugriff
grant select, insert, update, delete on public.geburtstage to service_role;
