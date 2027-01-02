-- „Mitglied werden“ auf der Homepage (02.01.2027): nur Interesse melden, kein Aufnahmeantrag
--
-- Das Formular fragt: mitspielen oder unterstützen, Name, Telefon oder E-Mail, freiwillig eine Nachricht.
-- Die Meldung landet bei den Anfragen aus dem Kontaktformular (kontakt_anfragen). Damit gelten deren Regeln unverändert:
-- lesen, erledigen und löschen nur Amtsträger (ist_vorstand()), Löschung nach sechs Monaten, keine IP-Adresse.
-- Im Feld „email“ kann dadurch auch eine Telefonnummer stehen. Keine neue Tabelle, keine neuen Leserechte.

create function public.interesse_senden(p_art text, p_name text, p_kontakt text, p_nachricht text default '', p_web text default '') returns text
language plpgsql security definer set search_path = ''
as $$
declare n text := btrim(coalesce(p_name, '')); k text := btrim(coalesce(p_kontakt, '')); t text := btrim(coalesce(p_nachricht, ''));
begin
  if coalesce(p_web, '') <> '' then return 'ok'; end if;
  if p_art is null or p_art not in ('mitspielen', 'unterstützen') then raise exception 'Bitte wähle, ob du mitspielen oder unterstützen möchtest.'; end if;
  if char_length(n) not between 2 and 80 or n ~ '[[:cntrl:]]' then raise exception 'Bitte gib deinen Namen an.'; end if;
  if char_length(k) > 120 or not (k ~ '^[^@[:space:]]+@[^@[:space:]]+\.[A-Za-z]{2,}$'
       or (k ~ '^[+0-9 ()/.-]+$' and char_length(regexp_replace(k, '[^0-9]', '', 'g')) between 5 and 16)) then
    raise exception 'Die Telefonnummer oder E-Mail-Adresse stimmt nicht.'; end if;
  if char_length(t) > 500 then raise exception 'Die Nachricht ist zu lang.'; end if;
  t := 'Mitglied werden: möchte ' || case p_art when 'mitspielen' then 'mitspielen.' else 'den Verein unterstützen.' end || case when t = '' then '' else E'\n\n' || t end;
  if exists (select 1 from public.kontakt_anfragen a where a.email = k and a.nachricht = t and a.am > now() - interval '1 hour') then return 'ok'; end if;
  -- Obergrenzen gegen Missbrauch, gemeinsam mit dem Kontaktformular
  if (select count(*) from public.kontakt_anfragen a where a.am > now() - interval '1 hour') >= 5
     or (select count(*) from public.kontakt_anfragen a where a.am > now() - interval '1 day') >= 20 then
    raise exception 'Gerade kommen zu viele Anfragen an. Bitte schreib uns eine E-Mail.';
  end if;
  insert into public.kontakt_anfragen (name, email, nachricht) values (n, k, t);
  perform public.cron_senden('kontakt-push', '{"typ":"mitglied"}');
  return 'ok';
end $$;
revoke all on function public.interesse_senden(text, text, text, text, text) from public;
grant execute on function public.interesse_senden(text, text, text, text, text) to anon, authenticated;

-- RÜCKNAHME:
-- drop function public.interesse_senden(text, text, text, text, text);
