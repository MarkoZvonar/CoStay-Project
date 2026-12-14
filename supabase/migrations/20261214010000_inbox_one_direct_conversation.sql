begin;

-- Pokrenuti kao postgres. Spajamo samo izravne razgovore s točno dva člana.
-- Sve poruke zadržavaju ID, pošiljatelja, sadržaj i vrijeme slanja.
lock table public."RAZGOVOR", public."SUGOVORNIK", public."PORUKA"
  in share row exclusive mode;

create temporary table costay_inbox_spajanje on commit drop as
with parovi as (
  select r.id_razgovor,
         min(s.id_sugovornik::text) as prvi,
         max(s.id_sugovornik::text) as drugi
  from public."RAZGOVOR" r
  join public."SUGOVORNIK" s on s.id_razgovor = r.id_razgovor
  where coalesce(r.razgovor_tip::text, 'izravan') = 'izravan'
  group by r.id_razgovor
  having count(*) = 2
), odabir as (
  select id_razgovor,
         first_value(id_razgovor) over (
           partition by prvi, drugi order by id_razgovor
         ) as zadrzani_id
  from parovi
)
select id_razgovor as stari_id, zadrzani_id
from odabir
where id_razgovor <> zadrzani_id;

update public."PORUKA" p
set id_razgovor = s.zadrzani_id
from pg_temp.costay_inbox_spajanje s
where p.id_razgovor = s.stari_id;

delete from public."SUGOVORNIK" p
using pg_temp.costay_inbox_spajanje s
where p.id_razgovor = s.stari_id;

delete from public."RAZGOVOR" r
using pg_temp.costay_inbox_spajanje s
where r.id_razgovor = s.stari_id;

-- Zadržani razgovor ostaje povezan s izvornom objavom. Ta veza više
-- ne određuje koji se izravni razgovor otvara za isti par korisnika.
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

  -- Provjera objave određuje autora kojem se korisnik želi javiti.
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

  -- Isti ključ za A → B i B → A, neovisno o odabranoj objavi.
  -- Drugi zahtjev čeka završetak prvoga pa vidi njegov razgovor.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    least(korisnik_id::text, autor_id::text) || ':' ||
    greatest(korisnik_id::text, autor_id::text), 0
  ));

  -- Tražimo par korisnika među svim izravnim razgovorima.
  select r.id_razgovor into razgovor_id
  from public."RAZGOVOR" r
  where coalesce(r.razgovor_tip::text, 'izravan') = 'izravan'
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
