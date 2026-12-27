-- Odluka autora o putovanju: nastavak (s manjom ili punom grupom) ili otkazivanje.
-- Pokrenuti jednom u Supabase SQL Editoru, nakon 20261224000000_inbox_trip_costs.sql
-- (oslanja se na okidač pripremi_dogovoreno_putovanje koji stvara grupu i troškove).
begin;

create or replace function public.odluci_o_putovanju(p_id_objava uuid, p_odluka text)
returns text language plpgsql security definer set search_path = ''
as $$
declare
  objava public."OBJAVA"%rowtype;
  prihvaceni integer;
begin
  if p_odluka is null or p_odluka not in ('nastavi', 'otkazi') then
    raise exception using errcode = 'CS400', message = 'Nepoznata odluka o putovanju.';
  end if;

  -- Zaključavanje objave sprječava istodobnu odluku i obradu zahtjeva.
  select * into objava from public."OBJAVA"
  where id_objava = p_id_objava
  for update;

  if not found or objava.id_autor is distinct from auth.uid() then
    raise exception using errcode = 'CS403', message = 'Nemate pravo odlučivati o ovom putovanju.';
  end if;

  if not exists (
    select 1 from public."KORISNIK" k
    where k.id_korisnik = auth.uid() and k.status_korisnickog_racuna = 'aktivan'
  ) then
    raise exception using errcode = 'CS403', message = 'Vaš račun trenutačno ne može donositi odluke.';
  end if;

  if objava.status_objave::text not in ('otvorena', 'popunjena', 'ceka_odluku') then
    raise exception using errcode = 'CS409', message = 'O ovom putovanju je već donesena odluka.';
  end if;

  if p_odluka = 'nastavi' then
    select count(*) into prihvaceni
    from public."ZAHTJEV_ZA_PRIDRUZIVANJE"
    where id_objava = p_id_objava and status_zahtjeva = 'prihvacen';

    if prihvaceni < 1 then
      raise exception using errcode = 'CS409',
        message = 'Za nastavak putovanja potreban je barem jedan prihvaćeni suputnik.';
    end if;

    -- Zahtjevi na čekanju više se ne mogu prihvatiti.
    update public."ZAHTJEV_ZA_PRIDRUZIVANJE"
       set status_zahtjeva = 'odbijen'
     where id_objava = p_id_objava and status_zahtjeva = 'na_cekanju';

    -- Okidač pripremi_dogovoreno_putovanje stvara grupni razgovor i troškove;
    -- ukupna cijena dijeli se na stvarni broj sudionika (autor + prihvaćeni).
    update public."OBJAVA"
       set status_objave = 'dogovorena'
     where id_objava = p_id_objava;

    return 'dogovorena';
  end if;

  -- Otkazivanje: objava se više ne prikazuje i na nju se nitko ne može prijaviti,
  -- a dosadašnji podnositelji više nisu prijavljeni na putovanje.
  update public."OBJAVA"
     set status_objave = 'otkazana'
   where id_objava = p_id_objava;

  delete from public."ZAHTJEV_ZA_PRIDRUZIVANJE"
   where id_objava = p_id_objava;

  return 'otkazana';
end;
$$;

revoke all on function public.odluci_o_putovanju(uuid, text) from public, anon;
grant execute on function public.odluci_o_putovanju(uuid, text) to authenticated;
commit;
