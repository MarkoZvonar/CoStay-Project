# Početni inbox

Implementirani su popis postojećih izravnih i grupnih razgovora, pregled zadnjih 100 poruka i slanje tekstualne poruke (do 2000 znakova). Grupa prikazuje sudionike i ime autora uz svaku poruku. Supabase Realtime preko WebSocketa javlja pregledniku kad je dodana nova poruka. Klik na „Message” na objavi otvara razgovor s autorom. Isti par korisnika koristi jedan izravni razgovor, neovisno o objavi s koje je otvoren. Automatsko stvaranje grupa još nije implementirano.

## Raspored koda prema timskom tutorijalu

- `backend/src/routes/inbox.js` je izravno izvezeni router za cijelu karticu. `GET /inbox` prikazuje EJS, `GET /inbox/razgovori` vraća razgovore, a GET i POST na `/inbox/razgovori/:id/poruke` čitaju i spremaju poruke.
- `app.js` uključuje router jednom pod `/inbox`, nakon sesije i `refreshSession`. Ruta je premještena iz `pages.js`, a inbox je uklonjen iz `api.js`.
- Svaka zaštićena ruta koristi postojeći `requireRegistered`. Profil dolazi iz `req.korisnik`, a token iz `req.session.accessToken`.
- Rute koje čitaju ili pišu bazu izravno stvaraju `korisnickiSupabase` pozivom bibliotečnog `createClient`. Nakon svakog upita provjerava se `error`, koji se prosljeđuje zajedničkoj obradi grešaka inboxa. Ponovljene provjere identiteta i pomoćni `createUserClient` uklonjeni su iz inbox implementacije.
- `frontend/src/pages/inbox.ejs` sadrži strukturu prikaza, `inbox.css` izgled, a `frontend/src/services/inbox.js` događaje obrasca i HTTP pozive prema `/inbox/...`.

## Priprema baze

1. Tablica `PORUKA` treba imati `vrijeme_slanja timestamptz not null default now()`. Postojeća SELECT pravila za razgovore, sudionike i poruke moraju dopuštati pristup članovima, a INSERT pravilo za poruke mora provjeravati pošiljatelja i članstvo.
2. Identifikator `KORISNIK.id_korisnik` treba odgovarati `auth.users.id`. Korisnik mora imati potvrđenu adresu e-pošte i dovršen, aktivan profil.
3. U Supabase SQL Editoru kao postgres pokreni cijelu datoteku [`20261214000000_inbox_start_conversation.sql`](../supabase/migrations/20261214000000_inbox_start_conversation.sql). Funkcija u jednoj transakciji provjerava korisnika, pronalazi autora objave i ponovno koristi ili stvara izravni razgovor s dva članstva. Ta početna verzija traži razgovor po objavi; zato zatim pokreni i dopunu iz sljedeće točke. Postojeći izravni razgovori s točno ta dva člana također se ponovno koriste; grupni razgovori ostaju zasebni.
4. Zatim kao postgres pokreni cijelu datoteku [`20261214010000_inbox_one_direct_conversation.sql`](../supabase/migrations/20261214010000_inbox_one_direct_conversation.sql). Ako je prva migracija već pokrenuta, potrebna je samo ova dopuna. Ona spaja postojeće izravne razgovore s točno ista dva člana i prenosi sve njihove poruke u jedan razgovor. ID-jevi poruka, sadržaj, pošiljatelji i vremena ostaju sačuvani. Grupe se ne spajaju. Nova verzija funkcije traži razgovor prema paru korisnika, a zaključavanje para sprečava stvaranje dva razgovora i pri istodobnim klikovima na različite objave. Sve se izvršava u jednoj transakciji. Zadržava se razgovor s najmanjim UUID-jem i njegova izvorna veza na objavu; veza više ne određuje jedinstvenost razgovora. Nakon izvršavanja osvježi Inbox jer stari URL uklonjenog duplikata više ne vrijedi.
5. Poziv funkcije dopušten je samo ulozi `authenticated`. Običnim korisnicima ne treba dodavati izravne INSERT politike na `RAZGOVOR` i `SUGOVORNIK`. Postojeća RLS pravila za čitanje i slanje poruka ostaju na snazi. Bez SQL dopune pokretanje novog razgovora vraća jasnu poruku o potrebnoj pripremi baze.
6. Pokreni aplikaciju iz backend mape naredbom `npm start`. Ponovno se prijavi kako bi nova sesija sadržavala pristupni token pa otvori `/inbox`.
7. Prijavi drugog sudionika u zasebnom pregledniku ili privatnom prozoru. Provjeri slanje u oba smjera i pojavu novih poruka bez ručnog osvježavanja. Treći korisnik ne smije vidjeti razgovor niti dohvatiti poruke poznatim ID-jem razgovora.

## Postojeći grupni razgovor

- U RAZGOVOR treba postojati grupni redak povezan s objavom. Tip različit od `izravan` označava grupu; prazna vrijednost tipa prikazuje se kao izravni razgovor radi kompatibilnosti.
- Za svakog člana, uključujući autora putovanja, u SUGOVORNIK mora postojati redak s istim `id_razgovor` i njegovim `id_sugovornik`. Sam redak u RAZGOVOR ne daje članstvo.
- Naziv se sastavlja iz imena ostalih sudionika uz oznaku „Grupa”. Zaglavlje prikazuje sve dostupne sudionike, a poruke ime pošiljatelja. Postojeća shema nema stupac za vlastiti naziv grupe.
- Čitanje i slanje provjeravaju članstvo za obje vrste razgovora. Ista postojeća RLS pravila vrijede i za grupe. KORISNIK SELECT treba omogućiti čitanje imena autora poruka.
- Za testiranje otvori isti grupni razgovor s računima članova u odvojenim preglednicima. Poruka jednog člana treba automatski postati vidljiva ostalima. Korisnik bez članstva ne smije dohvatiti grupu ni poslati poruku.

## Potrebna RLS pravila

Pregledana su četiri pravila sa slika:

- PORUKA INSERT provjerava članstvo i `id_posiljatelj = auth.uid()`; izraz odgovara potrebama inboxa.
- PORUKA SELECT i RAZGOVOR SELECT provjeravaju članstvo kroz SUGOVORNIK; izrazi odgovaraju potrebama inboxa nakon ispravka rekurzije.
- SUGOVORNIK SELECT izravno čita istu tablicu, zbog čega nastaje RLS rekurzija. Pripremljena migracija mijenja samo to pravilo da poziva pomoćnu funkciju iz sheme `costay_private`. Funkcija koristi identitet trenutačnog korisnika, vraća samo boolean i izvodi provjeru s pravima vlasnika postgres. `search_path` je prazan, objekti imaju pune nazive, a izvršavanje je dopušteno samo ulozi authenticated. Tu shemu ne dodavati u Supabase Exposed schemas.
- KORISNIK SELECT još nije pregledan. Mora omogućiti čitanje vlastitog profila i imena sugovornika. Ako se razgovor prikazuje kao „Korisnik”, provjeriti to pravilo.
- Administratorska ALL pravila nisu pregledana niti promijenjena. Ako sama uključuju rekurzivne upite, trebaju zaseban pregled.
- Stvaranje izravnog razgovora provodi funkcija `otvori_izravan_razgovor`, koja provjerava identitet i profil pozivatelja te autora objave. Izravne INSERT politike na RAZGOVOR/SUGOVORNIK i UPDATE/DELETE politike na PORUKA nisu potrebne za ovu funkcionalnost.

Rješenje s pomoćnom funkcijom u neizloženoj shemi slijedi [Supabase dokumentaciju za RLS](https://supabase.com/docs/guides/database/postgres/row-level-security).

Za pregled izraza može se koristiti ovaj upit (nema korisničkih poruka ni ključeva):

```sql
select tablename, policyname, cmd, qual, with_check
from pg_policies
where schemaname = 'public'
  and tablename in ('KORISNIK', 'RAZGOVOR', 'SUGOVORNIK', 'PORUKA');
```

## Realtime i sesija

- U Supabase publikaciji `supabase_realtime` uključi `public."PORUKA"`. Postgres Changes šalje INSERT događaje prema postojećem SELECT RLS pravilu za `PORUKA`. Uključi RLS i primijeni ispravak rekurzije za `SUGOVORNIK` prije testiranja pristupa.
- `/inbox/supabase.js` poslužuje već instaliranu Supabase biblioteku za preglednik. `inbox.ejs` učitava je prije inbox skripte i predaje adresu projekta te javni ključ.
- `/inbox/realtime-session` koristi `requireRegistered` i vraća samo korisnikov trenutačni pristupni token. `refreshSession` po potrebi obnavlja token prije te rute. Token za obnovu ostaje u sesiji, a preglednik drži pristupni token u memoriji dok je veza otvorena.
- Događaj o novoj poruci poziva postojeći dohvat razgovora i poruka. Isto se dogodi nakon ponovne pretplate, kako bi se dohvatilo što je stiglo tijekom prekida. Gumb „Osvježi” i povratak na karticu također pokreću dohvat.
- U DevTools → Network → WS možeš provjeriti vezu i INSERT događaj. Testiraj s dva člana razgovora i računom koji mu ne pripada. Dostava događaja u zajedničkoj bazi ovisi o ispravnom RLS-u i publikaciji.

## Pokretanje razgovora s objave

- „Message” na zajedničkoj kartici (Discover i Search, uključujući naknadno učitane kartice) i na profilnim karticama spremljenih objava/zahtjeva vodi na `/inbox?objava=ID_OBJAVE`. Gost se upućuje na prijavu.
- Skripta Inboxa šalje `POST /inbox/razgovori` s JSON tijelom `{ "idObjava": "UUID" }`. Backend koristi korisnikov token i RPC `otvori_izravan_razgovor`; identitet pošiljatelja i autora ne prihvaća iz tijela zahtjeva.
- Nakon uspjeha URL postaje `/inbox?razgovor=ID_RAZGOVORA`, taj se razgovor automatski odabire i učitavaju se poruke. Gumb „Osvježi” ponavlja pokušaj ako početno otvaranje nije uspjelo.
- Različite objave istog autora otvaraju isti izravni razgovor s tom osobom. Isto vrijedi kada autor pokrene razgovor s drugom osobom preko njezine objave. Klik na vlastitu objavu, nedostupnu objavu ili objavu neaktivnog autora odbija se.
- Ručno provjeri: prvi klik stvara jedan razgovor i dva članstva; klik na drugu objavu istog autora otvara isti ID i zadržava poruke; dva istodobna klika na različite objave istog autora ne stvaraju duplikat; grupni razgovor ne koristi se umjesto izravnog; treći korisnik dobiva vlastiti razgovor s autorom i nema pristup tuđem.
