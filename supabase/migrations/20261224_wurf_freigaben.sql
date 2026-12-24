-- Migration „wurf_freigaben“ (vorbereitet am 24.12.2026)
-- Die einzelnen Würfe sieht bisher nur die zugeordnete Person. Neu: der Admin sieht alle, um Erkennungsfehler zu prüfen,
-- und jeder kann seine Würfe für alle Mitglieder freigeben und das jederzeit zurücknehmen. Ändert keine vorhandenen Daten.

-- 1. Wer seine Würfe freigegeben hat. Kein Eintrag heißt: nicht freigegeben
create table public.wurf_freigaben (
  profile_id uuid primary key references public.profiles(id) on update cascade on delete cascade,
  seit timestamptz not null default now()
);
alter table public.wurf_freigaben enable row level security;
revoke all on table public.wurf_freigaben from public, anon, authenticated, service_role;
grant select, delete on table public.wurf_freigaben to authenticated;
grant insert (profile_id) on table public.wurf_freigaben to authenticated;
grant select, insert, update, delete on table public.wurf_freigaben to service_role;
create policy "mitglieder lesen" on public.wurf_freigaben for select to authenticated using ((select public.ist_mitglied()));
-- Freigeben und zurücknehmen kann nur die Person selbst, auch kein Amt und kein Admin für andere
create policy "selbst freigeben" on public.wurf_freigaben for insert to authenticated with check ((select public.ist_mitglied()) and profile_id = (select auth.uid()));
create policy "selbst zurücknehmen" on public.wurf_freigaben for delete to authenticated using ((select public.ist_mitglied()) and profile_id = (select auth.uid()));

-- 2. Einzelne Würfe lesen: die Person selbst, der Admin und bei Freigabe alle Mitglieder
drop policy "nur eigene lesen" on public.wurf_details;
create policy "eigene, freigegebene und admin lesen" on public.wurf_details for select to authenticated using (
  (select public.ist_mitglied()) and ((select public.ist_admin()) or exists (
    select 1 from public.wurf_durchgaenge d where d.id = durchgang_id
      and (d.profile_id = (select auth.uid()) or exists (select 1 from public.wurf_freigaben f where f.profile_id = d.profile_id)))));

-- RÜCKNAHME:
-- drop policy "eigene, freigegebene und admin lesen" on public.wurf_details;
-- create policy "nur eigene lesen" on public.wurf_details for select to authenticated using (
--   (select public.ist_mitglied()) and exists (select 1 from public.wurf_durchgaenge d where d.id = durchgang_id and d.profile_id = (select auth.uid())));
-- drop table public.wurf_freigaben;
