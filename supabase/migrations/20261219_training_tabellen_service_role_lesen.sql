-- Migration „training_tabellen_service_role_lesen“ (19.12.2026, live; Datei am 21.12.2026 nachgetragen)
-- Edge Functions laufen als service_role und brauchen Lesezugriff
grant select on public.training_tage to service_role;
grant select on public.training_fest_lauf to service_role;
