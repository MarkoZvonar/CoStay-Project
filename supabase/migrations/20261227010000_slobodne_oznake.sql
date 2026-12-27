-- Slobodan upis oznaka (tagova) pri stvaranju objave.
-- RLS na tablici TAG dopušta INSERT samo administratoru, pa registrirani korisnik
-- ne može izravno dodati novu oznaku (npr. "History"). Ova funkcija vraća postojeću
-- oznaku (bez obzira na velika i mala slova) ili stvara novu, uz istu provjeru
-- oblika kao backend: slova, brojke, razmak i crtica, bez razmaka/crtice na rubovima.
-- Pokrenuti jednom u Supabase SQL Editoru.
begin;

create or replace function public.dohvati_ili_stvori_tag(p_ime text)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  ime text;
  id uuid;
begin
  if not exists (
    select 1 from public."KORISNIK" k
    where k.id_korisnik = auth.uid() and k.status_korisnickog_racuna = 'aktivan'
  ) then
    raise exception using errcode = 'CS403', message = 'Vaš račun trenutačno ne može dodavati oznake.';
  end if;

  ime := regexp_replace(btrim(coalesce(p_ime, '')), '\s+', ' ', 'g');

  if ime !~ '^[[:alnum:]]([[:alnum:] -]*[[:alnum:]])?$' or ime ~ '_' then
    raise exception using errcode = 'CS400',
      message = 'Oznaka smije sadržavati samo slova, brojke, razmak i crticu.';
  end if;

  -- Isti naziv s drugačijim velikim/malim slovima ne smije postati nova oznaka,
  -- pa istodobne upise istog naziva serijaliziramo.
  perform pg_advisory_xact_lock(hashtext('TAG:' || lower(ime)));

  select t.id_tag into id from public."TAG" t
  where lower(t.ime_tag) = lower(ime)
  order by t.ime_tag
  limit 1;

  if id is null then
    insert into public."TAG" (ime_tag) values (ime)
    on conflict (ime_tag) do nothing
    returning id_tag into id;

    if id is null then
      select t.id_tag into id from public."TAG" t where t.ime_tag = ime;
    end if;
  end if;

  return id;
end;
$$;

revoke all on function public.dohvati_ili_stvori_tag(text) from public, anon;
grant execute on function public.dohvati_ili_stvori_tag(text) to authenticated;

commit;
