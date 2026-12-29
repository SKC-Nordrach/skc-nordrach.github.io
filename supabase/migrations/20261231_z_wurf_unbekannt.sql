-- Migration „wurf_unbekannt“ (vorbereitet am 29.12.2026)
-- Hat der Streaming-PC den 15. Wurf eines Satzes nicht gesehen und danach weitergelesen, ist nicht zu trennen, wie viele Kegel Volle
-- und wie viele Abräumen waren. Bisher zählte alles Fehlende als Abräumen. Künftig meldet der PC dann keine Zahl, die App zeigt einen Strich.
-- Die Funktionen wurf_melden() und wurf_verknuepfen() kommen damit schon zurecht, auch training_ergebnisse erlaubt leere Werte.

-- 1. Leere Werte erlauben. Rechte und Regeln (RLS) bleiben, wie sie sind
alter table public.wurf_durchgaenge alter column volle drop not null, alter column abr drop not null;

-- 2. Schon gespeicherte Durchgänge berichtigen: am 29.12.2026 drei vom Training am 28.12., je 30 Wurf. Gesamt und Fehlwürfe bleiben.
-- Durchgänge, aus denen ein Trainingsergebnis wurde, sind nicht betroffen und bleiben unberührt
update public.wurf_durchgaenge w set volle = null, abr = null
  from public.wurf_details d
  where d.durchgang_id = w.id and w.ergebnis_id is null and exists (
    select 1 from jsonb_array_elements(d.saetze) s
      where exists (select 1 from jsonb_array_elements(s) x where (x ->> 'n')::int > 15)
        and not exists (select 1 from jsonb_array_elements(s) x where (x ->> 'n')::int = 15));

-- RÜCKNAHME: update public.wurf_durchgaenge set volle = coalesce(volle, 0), abr = coalesce(abr, ges - coalesce(volle, 0));
-- alter table public.wurf_durchgaenge alter column volle set not null, alter column abr set not null;
-- Vorher am PC auf Fassung 7 zurück, die nächste Fassung meldet leere Werte
