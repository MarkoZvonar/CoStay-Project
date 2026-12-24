-- Pokrenuti jednom nakon pregleda. Ne mijenja već dogovorena putovanja.
begin;

-- Ako u starim podacima postoje duplikati, zaustavi migraciju bez brisanja.
create unique index if not exists jedna_grupa_po_objavi
  on public."RAZGOVOR" (id_objava) where razgovor_tip = 'grupni';
create unique index if not exists jedan_trosak_po_sudioniku
  on public."TROSKOVI" (id_objava, id_korisnik);

-- Članovi i iznosi nastaju u istoj transakciji kao i potvrda putovanja.
create or replace function public.pripremi_dogovoreno_putovanje()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  clanovi uuid[];
  grupa uuid;
  broj integer;
  centi bigint;
  rok timestamptz;
  iznosi numeric[];
begin
  if new.status_objave is distinct from 'dogovorena'
     or (tg_op = 'UPDATE' and old.status_objave = 'dogovorena') then
    return new;
  end if;

  clanovi := array(
    select new.id_autor
    union
    select z.id_podnositelja from public."ZAHTJEV_ZA_PRIDRUZIVANJE" z
    where z.id_objava = new.id_objava and z.status_zahtjeva = 'prihvacen'
    order by 1
  );
  broj := cardinality(clanovi);
  if broj < 2 or broj > new.ukupni_kapacitet then
    raise exception 'Za potvrdu je potreban barem jedan suputnik i dovoljan kapacitet smještaja.';
  end if;

  insert into public."RAZGOVOR" (id_objava, razgovor_tip)
  values (new.id_objava, 'grupni')
  on conflict (id_objava) where razgovor_tip = 'grupni' do nothing
  returning id_razgovor into grupa;

  if grupa is null then
    select id_razgovor into strict grupa from public."RAZGOVOR"
    where id_objava = new.id_objava and razgovor_tip = 'grupni' for update;

    -- Ne otkrivaj staru prepisku novim članovima niti ostavljaj druge osobe u grupi.
    if exists (select 1 from public."SUGOVORNIK" where id_razgovor = grupa
               and not (id_sugovornik = any(clanovi)))
       or (exists (select 1 from public."PORUKA" where id_razgovor = grupa)
           and (select count(*) from public."SUGOVORNIK" where id_razgovor = grupa) <> broj) then
      raise exception 'Prije potvrde provjerite članove postojeće grupe za ovu objavu.';
    end if;
  end if;

  insert into public."SUGOVORNIK" (id_razgovor, id_sugovornik)
  select grupa, id from unnest(clanovi) as c(id)
  on conflict (id_razgovor, id_sugovornik) do nothing;

  -- Rok je kraj dana dolaska. Ostatak u centima dijeli se po redoslijedu UUID-a.
  centi := round(new.ukupna_cijena * 100);
  if centi < 0 then raise exception 'Cijena smještaja ne može biti negativna.'; end if;
  rok := ((new.check_in + time '23:59:59') at time zone 'Europe/Zagreb');
  iznosi := array(
    select round((centi / broj + case when i <= centi % broj then 1 else 0 end) / 100.0, 2)
    from generate_series(1, broj) as red(i) order by i
  );
  insert into public."TROSKOVI" (id_objava, id_korisnik, iznos, rok_placanja, status_placanja)
  select new.id_objava, id, iznos, rok, 'nepodmiren'
  from unnest(clanovi, iznosi) as c(id, iznos)
  on conflict (id_objava, id_korisnik) do nothing;

  -- Pri ponovnoj potvrdi ne prepisuj uplate ni ranije dogovorene iznose.
  if exists (
    select 1 from public."TROSKOVI" t
    where t.id_objava = new.id_objava
      and t.iznos is distinct from iznosi[array_position(clanovi, t.id_korisnik)]
  ) then
    raise exception 'Postojeći troškovi ne odgovaraju potvrđenim sudionicima i cijeni.';
  end if;
  return new;
end;
$$;
revoke all on function public.pripremi_dogovoreno_putovanje() from public, anon, authenticated;

create or replace trigger pripremi_dogovoreno_putovanje
after insert or update on public."OBJAVA"
for each row execute function public.pripremi_dogovoreno_putovanje();

-- Zadržavamo postojeće politike iz db/Readme.md (vlasnik SELECT, admin ALL).
alter table public."TROSKOVI" enable row level security;

-- Simulacija bez kartičnih podataka. Paralelni drugi zahtjev vraća false.
create or replace function public.simuliraj_placanje(p_id_trosak uuid)
returns boolean language plpgsql security definer set search_path = ''
as $$
begin
  update public."TROSKOVI" t
     set status_placanja = 'podmiren', datum_placanja = now()
   where t.id_trosak = p_id_trosak and t.id_korisnik = auth.uid()
     and t.status_placanja = 'nepodmiren'
     and exists (select 1 from public."KORISNIK" k
                 where k.id_korisnik = t.id_korisnik
                   and k.status_korisnickog_racuna = 'aktivan'
                   and k.uloga in ('registrirani_korisnik', 'admin'))
     and exists (select 1 from public."OBJAVA" o
                 where o.id_objava = t.id_objava and o.status_objave = 'dogovorena');
  return found;
end;
$$;
revoke all on function public.simuliraj_placanje(uuid) from public, anon;
grant execute on function public.simuliraj_placanje(uuid) to authenticated;
commit;
