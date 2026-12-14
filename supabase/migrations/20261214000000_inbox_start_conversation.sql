begin;

-- Stvaranje razgovora i članstava je jedna transakcija. Obični korisnici
-- i dalje ne trebaju izravan INSERT pristup tablicama RAZGOVOR/SUGOVORNIK.
create or replace function public.otvori_izravan_razgovor(p_id_objava uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  korisnik_id uuid := auth.uid();
  autor_id uuid;
  razgovor_id uuid;
begin
  if korisnik_id is null or not exists (
    select 1 from public."KORISNIK" k
    join auth.users u on u.id = k.id_korisnik
    where k.id_korisnik = korisnik_id
      and u.email_confirmed_at is not null
      and k.status_korisnickog_racuna::text = 'aktivan'
      and k.uloga::text in ('registrirani_korisnik', 'admin')
      and nullif(pg_catalog.btrim(k.ime), '') is not null
      and nullif(pg_catalog.btrim(k.prezime), '') is not null
      and nullif(pg_catalog.btrim(k.email), '') is not null
      and nullif(pg_catalog.btrim(k.mjesto_stanovanja), '') is not null
      and k.spol::text in ('muški', 'ženski', 'ostalo')
      and k.datum_rodenja <= (current_date - interval '18 years')::date
  ) then
    raise exception 'Za razgovor je potrebna valjana prijava i dovršen profil.' using errcode = '42501';
  end if;

  -- Zaključavanje objave serijalizira istodobne pokušaje otvaranja razgovora.
  select o.id_autor into autor_id
  from public."OBJAVA" o
  where o.id_objava = p_id_objava
    and o.status_objave::text not in ('izbrisana', 'otkazana')
  for update;

  if not found then
    raise exception 'Objava nije dostupna.' using errcode = 'P0002';
  end if;
  if autor_id = korisnik_id then
    raise exception 'Ne možeš pokrenuti razgovor sa samim sobom.' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public."KORISNIK" k
    where k.id_korisnik = autor_id
      and k.status_korisnickog_racuna::text = 'aktivan'
      and k.uloga::text in ('registrirani_korisnik', 'admin')
  ) then
    raise exception 'Autor objave nije dostupan za razgovor.' using errcode = 'P0002';
  end if;

  -- Uključuje i ranije ručno pripremljene razgovore s točno ta dva člana.
  select r.id_razgovor into razgovor_id
  from public."RAZGOVOR" r
  where r.id_objava = p_id_objava
    and coalesce(r.razgovor_tip::text, 'izravan') = 'izravan'
    and exists (select 1 from public."SUGOVORNIK" s
                where s.id_razgovor = r.id_razgovor and s.id_sugovornik = korisnik_id)
    and exists (select 1 from public."SUGOVORNIK" s
                where s.id_razgovor = r.id_razgovor and s.id_sugovornik = autor_id)
    and (select count(*) from public."SUGOVORNIK" s where s.id_razgovor = r.id_razgovor) = 2
  order by r.id_razgovor
  limit 1;

  if razgovor_id is not null then
    return razgovor_id;
  end if;

  insert into public."RAZGOVOR" (id_objava, razgovor_tip)
  values (p_id_objava, 'izravan') returning id_razgovor into razgovor_id;
  insert into public."SUGOVORNIK" (id_razgovor, id_sugovornik)
  values (razgovor_id, korisnik_id), (razgovor_id, autor_id);
  return razgovor_id;
end;
$$;

alter function public.otvori_izravan_razgovor(uuid) owner to postgres;
revoke all on function public.otvori_izravan_razgovor(uuid) from public, anon, authenticated;
grant execute on function public.otvori_izravan_razgovor(uuid) to authenticated;

commit;
