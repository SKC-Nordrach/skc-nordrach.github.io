-- Kontaktformular: Der Push geht nur an den Admin (Entscheidung 01.01.2027) und kommt aus der eigenen kleinen
-- Edge Function "kontakt-push" statt aus "push". Einzige Änderung an kontakt_senden(): das Ziel in der vorletzten Zeile.
create or replace function public.kontakt_senden(name text, email text, nachricht text, web text default '')
returns text
language plpgsql security definer
set search_path = ''
as $$
declare n text := btrim(coalesce(name, '')); m text := lower(btrim(coalesce(email, ''))); t text := btrim(coalesce(nachricht, ''));
begin
  if coalesce(web, '') <> '' then return 'ok'; end if;
  if char_length(n) not between 2 and 80 or n ~ '[[:cntrl:]]' then raise exception 'Bitte gib deinen Namen an.'; end if;
  if char_length(m) > 120 or m !~ '^[^@[:space:]]+@[^@[:space:]]+\.[a-z]{2,}$' then raise exception 'Die E-Mail-Adresse stimmt nicht.'; end if;
  if char_length(t) not between 10 and 2000 then raise exception 'Die Nachricht ist zu kurz oder zu lang.'; end if;
  if exists (select 1 from public.kontakt_anfragen k where k.email = m and k.nachricht = t and k.am > now() - interval '1 hour') then return 'ok'; end if;
  if (select count(*) from public.kontakt_anfragen k where k.am > now() - interval '1 hour') >= 5
     or (select count(*) from public.kontakt_anfragen k where k.am > now() - interval '1 day') >= 20 then
    raise exception 'Gerade kommen zu viele Anfragen an. Bitte schreib uns eine E-Mail.';
  end if;
  insert into public.kontakt_anfragen (name, email, nachricht) values (n, m, t);
  perform public.cron_senden('kontakt-push', '{}');
  return 'ok';
end $$;
