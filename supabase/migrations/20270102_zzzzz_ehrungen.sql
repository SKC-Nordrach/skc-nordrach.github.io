-- Ehrungsliste für den Vorstand (v219)
--
-- Wer wann ein rundes Jubiläum hat, rechnet die App aus dem Eintrittsdatum. Gespeichert werden nur die Haken
-- „Urkunde da“ und „Überreicht“, je Mitglied und Jahr eine Zeile pro Haken, mit Datum und wer ihn gesetzt hat.
--
-- Rechte: lesen, abhaken und zurücknehmen nur Amtsträger (ist_vorstand, wie beim Saisonwechsel). Kassenprüfer und
-- Mitglieder sehen nichts. Ändern gibt es nicht. Jeder Haken trägt das eigene Konto. Verlässt ein Mitglied den Verein, gehen seine Haken mit.

create table public.ehrungen (
  profile_id uuid not null references public.profiles(id) on update cascade on delete cascade,
  jahr smallint not null check (jahr between 2020 and 2100),
  art text not null check (art in ('urkunde', 'ueberreicht')),
  erledigt_von uuid default auth.uid() references public.profiles(id) on update cascade on delete set null,
  erledigt_am timestamptz not null default now(),
  primary key (profile_id, jahr, art)
);
create index ehrungen_von_idx on public.ehrungen (erledigt_von);
alter table public.ehrungen enable row level security;
revoke all on table public.ehrungen from public, anon, authenticated;
grant select, delete on table public.ehrungen to authenticated;
grant insert (profile_id, jahr, art) on table public.ehrungen to authenticated;   -- wer und wann setzt die Datenbank
grant select, insert, update, delete on table public.ehrungen to service_role;
create policy "vorstand liest" on public.ehrungen for select to authenticated using ((select public.ist_vorstand()));
create policy "vorstand hakt ab" on public.ehrungen for insert to authenticated with check ((select public.ist_vorstand()));
create policy "vorstand nimmt zurueck" on public.ehrungen for delete to authenticated using ((select public.ist_vorstand()));
