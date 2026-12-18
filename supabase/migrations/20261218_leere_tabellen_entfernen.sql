-- Ungenutzte, leere Tabellen entfernen (Roadmap P4.5).
-- hallen_notizen: nie benutzt. bericht_pdfs: nur von der abgeschalteten Funktion tabellen-abruf beschrieben.
do $$ begin
  if to_regclass('public.hallen_notizen') is not null and (select count(*) from public.hallen_notizen) = 0 then drop table public.hallen_notizen; end if;
  if to_regclass('public.bericht_pdfs') is not null and (select count(*) from public.bericht_pdfs) = 0 then drop table public.bericht_pdfs; end if;
end $$;
