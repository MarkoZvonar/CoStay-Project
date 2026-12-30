# 5. Ispitivanje

## 5.1 Pristup ispitivanju

[Integracijski testovi prijave](../backend/test/session.test.js) pokreću lokalni Express s aplikacijskim rutama i sesijama. Odgovori Supabasea su simulirani kako bi se istek tokena mogao ponoviti bez čekanja ili promjene stvarnih računa. Testovi ne slijede preusmjeravanja pa razlikuju odbijenu radnju od uspješno učitane stranice prijave.

Skup od 17 zaštićenih radnji obuhvaća razgovore, poruke i Realtime, pregled profila i povezane objave, prijavu sadržaja, troškove i simulaciju plaćanja, izradu i uređivanje objave, pregled i donošenje odluke o putovanju te slanje i povlačenje zahtjeva kroz Discover i Search.

[Komponentni testovi objava](../backend/test/postValidation.test.js) provjeravaju obvezna polja, datume, rok prijave, cijenu, kapacitet, koordinate i lokalni datum.

[Komponentni testovi korisničkog profila](../backend/test/profile.test.js) provjeravaju pripremu i validaciju podataka profila, dohvat podataka drugih korisnika te dodavanje i uklanjanje interesa.

[Komponentni testovi recenzija](../backend/test/reviews.test.js) provjeravaju izračun prosječne ocjene, dohvat završenih putovanja i suputnika, uvjete dopuštenosti ocjenjivanja te spremanje recenzija s komentarom i bez njega.

Za ispitivanje poslovne logike koristi se simulirani Supabase klijent koji omogućuje ponavljanje različitih scenarija bez pristupa stvarnoj bazi podataka i izmjene postojećih korisničkih podataka.

## 5.2 Ispitni slučajevi

| ID | Scenarij | Ulaz | Očekivanje | Stvarni rezultat | Ishod | Koraci |
| --- | --- | --- | --- | --- | --- | --- |
| A1 | Gost | Bez kolačića | Preusmjeravanje na prijavu | 17 × 302 /login | Prošlo | Pozvati svih 17 radnji |
| A2 | Nedovršena registracija | Potvrđen račun bez retka u KORISNIK | Nastavak registracije | 17 × 302 /signup2 | Prošlo | Prijaviti se i pozvati sve radnje |
| A3 | Nepotpun spremljeni profil | Ime sadrži samo razmak | Odbijen pristup | 17 × 403 | Prošlo | Prijaviti se i pozvati sve radnje |
| A4 | Istek pristupnog tokena | Valjan token za obnovu | Rad se nastavlja nakon jedne obnove | 2 × 200 s novim tokenom, jedna obnova | Prošlo | Dvaput dohvatiti /inbox/realtime-session u istoj sesiji |
| A5 | Neuspjela obnova | Supabase odbija obnovu | Prekid sesije | 401, brisanje kolačića, zatim 17 × 302 /login | Prošlo | Otvoriti profil i ponoviti radnje sa starim kolačićem |
| A6 | Prijava i odjava | Potpun aktivan profil | Pristup prestaje nakon odjave | 200, zatim 303 i 17 × 302 /login | Prošlo | Prijaviti se, dohvatiti Realtime token, poslati POST /logout i ponoviti radnje sa starim kolačićem |
| A7 | Pogrešna lozinka | Odbijena prijava | Bez nove sesije | 401 bez kolačića, zatim 17 × 302 /login | Prošlo | Poslati POST /auth/login i pozvati sve radnje |
| A8 | Prihvaćanje i odbijanje zahtjeva | Zahtjev na čekanju, šest stanja prijave i ovlasti | Samo autor objave može odlučiti, i to jednom | Gost, odjavljen korisnik i račun bez profila dobili su 302, nepotpun profil i drugi korisnik 403, bez upisa. Autor nakon obnove tokena dobiva 200, a ponovni pokušaj 409. | Prošlo (12/12) | Za oba statusa poslati PATCH /profile/zahtjevi/:id i provjeriti broj upisa i konačni status u simuliranoj bazi. |
| A9 | Oporavak lozinke | Adresa testnog računa | Prikaz upute za otvaranje poveznice u istom pregledniku | 200, prikazana uputa i poveznica za prijavu | Prošlo | Poslati POST /auth/forgot-password uz simulirani odgovor Supabasea |
| A10 | Ograničenja pristupa administraciji | Gost, račun bez profila, običan korisnik, suspendirani administrator | Pristup odbijen | Redom 302 na `/login`, 302 na `/signup2`, 403 i 403 | Prošlo (4/4) | Otvoriti administratorske rute za svaki račun |
| A11 | Promjena uloge tijekom sesije | Aktivni administrator | Pristup prestaje nakon ukidanja ovlasti | Sve tri kartice vratile su 200, nakon promjene uloge Korisnici vraćaju 403 | Prošlo | Otvoriti kartice, ukinuti ulogu `admin` i ponovno otvoriti Korisnike |
| A12 | Pretraga računa i prijelaz po stranicama | Administrator, 21 simulirani zapis | Najviše 20 računa po stranici, upit se zadržava | Prikazano 20 računa, druga stranica zadržala oba pojma, stranica −1 vratila 400 | Prošlo | Pretražiti „Ana Horvat”, otvoriti drugu stranicu i zatražiti stranicu −1 |
| A13 | Upravljanje računima | Simulirani računi i baza | Samo administrator može mijenjati status drugog računa | Dopuštene promjene vratile su 204, zastarjeli zahtjev 409. Suspendirani i obrisani računi dobili su 403 na zaštićenim radnjama. | Prošlo (3/3) | Provjeriti suspenziju, povrat pristupa, logičko brisanje i nedopuštene izmjene. |
| A14 | Obrada prijave poruke | Simulirana prijava | Samo administrator odlučuje, jednom i uz obrazloženje | Odluka spremljena (204), prazan unos 400, običan korisnik 403, ponovni pokušaj 409 | Prošlo (2/2) | Zasebno prihvatiti i odbiti prijavu te provjeriti zapis u obrađenim prijavama. |
| I1 | Članstvo u grupi | Član i osoba izvan grupe | Samo član ima pristup | Prikazani su termin, objava, interesi i recenzije člana. Nedostupni razgovor i profil osobe izvan grupe vraćaju 404. | Prošlo lokalno | U `session.test.js` pokrenuti test grupe |
| I2 | Prijava poruke | Primljena, vlastita, nedostupna poruka i prazan razlog | Sprema se samo valjana prijava | Redom 201, 400, 404 i 400. Autor prijavljene poruke određen je iz zapisa poruke. | Prošlo uz simulirani Supabase | Pokrenuti test prijave poruke u `session.test.js` |
| I3 | Potvrda putovanja | 100 €, pet mjesta, autor i dva prihvaćena suputnika | Jedna grupa i tri troška ukupne vrijednosti 100 € | Tri člana i iznosi 33,34 €, 33,33 € i 33,33 €. Ponovljena odluka odbijena. Nespojivo staro članstvo zaustavilo je potvrdu bez novih troškova. | Prošlo u lokalnom PostgreSQL-u | [Priprema i provjere](../db/INBOX.md#provjera-s-testnim-računima) |
| I4 | Pregled i plaćanje | Vlastiti, tuđi i već podmireni trošak | Korisnik može podmiriti samo vlastiti dug, jednom | Samo prva simulacija vlastitog plaćanja uspjela je. U zbroj ulaze samo nepodmireni iznosi. | Prošlo lokalno | Pokrenuti test troškova i [provjeru simulacije](../db/INBOX.md#provjera-s-testnim-računima) |
| P1 | Priprema i validacija podataka profila | Ispravni podaci, suvišni razmaci, prazna obvezna polja i izostavljen opis | Prihvaćaju se valjani podaci, uklanjaju suvišni razmaci i odbijaju prazna obvezna polja | Valjani podaci ispravno su obrađeni, prazna obvezna polja odbijena su, a izostanak opisa dopušten je. | Prošlo (6/6) | Pokrenuti testove P1 u `profile.test.js`. |
| P2 | Pregled tuđeg korisničkog profila | Profil s interesima i recenzijama, profil bez njih i nepostojeći profil | Dohvaćaju se dostupni podaci postojećeg korisnika, a nepostojeći profil vraća `null` | Podaci profila, interesi i recenzije ispravno su dohvaćeni. Nepostojeći profil vratio je `null`. | Prošlo (3/3) | Pokrenuti testove P2 u `profile.test.js`. |
| P3 | Upravljanje interesima korisnika | Postojeći i nepostojeći interes te zahtjev za uklanjanje interesa | Dopušteno je dodavanje postojećeg i uklanjanje odabranog interesa | Simulirani upis i brisanje sadržavali su ispravne identifikatore. Nepostojeći interes nije dodan. | Prošlo (3/3) | Pokrenuti testove P3 u `profile.test.js`. |
| P4 | Izračun prosječne ocjene | Bez ocjena, jedna ocjena i više različitih ocjena | Ispravan broj recenzija i prosjek zaokružen na dvije decimale | Dobivene su očekivane vrijednosti 0,00, 5,00, 3,50 i 4,67. | Prošlo (4/4) | Pokrenuti testove P4 u `reviews.test.js`. |
| P5 | Dohvat završenih putovanja i suputnika | Završeno dogovoreno putovanje s organizatorom i jednim suputnikom | Organizator vidi završeno putovanje i ostale sudionike | Dohvaćeno je završeno putovanje, a prijavljeni korisnik izostavljen je s popisa osoba za ocjenjivanje. | Prošlo (2/2) | Pokrenuti testove P5 u `reviews.test.js`. |
| P6 | Provjera dopuštenosti ocjenjivanja | Nezavršeno i otkazano putovanje, osobe izvan putovanja, ocjenjivanje samoga sebe i ponovljeno ocjenjivanje | Nedopuštene recenzije ne spremaju se | Odbijeni su svi nedopušteni pokušaji ocjenjivanja. Pri ponovljenom ocjenjivanju evidentiran je samo prvi upis. | Prošlo (6/6) | Pokrenuti testove P6 u `reviews.test.js`. |
| P7 | Spremanje recenzija | Valjana ocjena s komentarom i bez njega | Recenzija se sprema s odgovarajućim identifikatorima, ocjenom i neobaveznim komentarom | Oba simulirana upisa sadržavala su očekivane podatke. Prazan komentar zamijenjen je vrijednošću `null`. | Prošlo (2/2) | Pokrenuti testove P7 u `reviews.test.js`. |

## 5.3 Provedena ispitivanja i rezultati

**30. 12. 2026.** Lokalno je provedeno 26 komponentnih testova korisničkog profila i recenzija. Svih 12 testova iz `profile.test.js` i 14 testova iz `reviews.test.js` uspješno je završeno. Provjerene su validacija podataka profila, upravljanje interesima, dohvat tuđih profila, izračun prosječne ocjene, dohvat završenih putovanja i suputnika te pravila ocjenjivanja i spremanja recenzija. Odgovori Supabasea bili su simulirani.

**28. 12. 2026.** Svih 66 testova prošlo je lokalno i uz `TEST_RENDER=true`. U Chromiumu na širinama 375 i 1280 px provjereni su otvaranje profila, povratak na članove, poveznice na lokaciju i troškove te prijava primljene poruke u oba tipa razgovora. Odgovori poslužitelja i Realtime događaj bili su simulirani. U zasebnoj probnoj bazi provjerene su migracije za odluku o putovanju i stvaranje grupe i troškova s testnim podacima i simuliranim identitetom korisnika. Provjera dostave između različitih računa na Renderu ostaje otvorena.

**17. 12. 2026.** Na Windowsu uz Node.js v24.16.0 prošlo je svih 30 lokalnih testova. Sva 22 testa iz `session.test.js` prošla su i uz simulaciju Rendera. Ispitani kod objavljen je u [PR-u #154](https://github.com/MarkoZvonar/CoStay-Project/pull/154).

Nakon [PR-a #158](https://github.com/MarkoZvonar/CoStay-Project/pull/158) prošao je 41 od 41 lokalnog testa, uključujući svih pet provjera administratorskog pristupa. Uz simulaciju Rendera prošla su sva 33 testa iz `session.test.js`.

| ID | Okruženje i postupak | Rezultat |
| --- | --- | --- |
| R4 | Lokalno otvoriti poruke i profil u dvije kartice, odjaviti se i pritisnuti Natrag. | Prvi put poruke su ostale na učitavanju, a povratak je prikazao stari profil. Nakon popravka kartice su se vratile na početnu bez osvježavanja i profil više nije bio vidljiv. |
| R5 | Lokalno se prijaviti bez dovršenog profila, otvoriti sedam zaštićenih ruta i ponoviti prijavu. | Svaki pokušaj vratio je korisnicu na obrazac Osobni podaci (`/signup2`). |
| R6 | Na [Renderu](https://costayx.onrender.com/) kao gost otvoriti zaštićene stranice, zatim se prijaviti, otvoriti profil i poruke, odjaviti se i pritisnuti Natrag. | Gost je preusmjeren na prijavu. Prijavljena korisnica otvorila je profil i poruke. Nakon odjave prethodni profil ostao je skriven. |
| R7 | Lokalno kao administrator otvoriti Korisnike i pretražiti ime i prezime u oba redoslijeda. | Popis računa se učitao. Obje pretrage pronašle su istog korisnika. |
| R8 | Lokalno pregledati i obraditi prijave objave, poruke i profila. U dvije kartice pokušati obraditi istu prijavu. | Odluke i obrazloženja spremljeni su među obrađenim prijavama. Sustav je odbio odluku bez obrazloženja i ponovnu obradu iste prijave. |
| R9 | Suspendirati testni račun, pokušati prijavu i potom ukloniti suspenziju. | Pristup je odbijen, a povratak na početnu prekida petlju preusmjeravanja. Nakon uklanjanja suspenzije ponovna prijava uspijeva. Logičko brisanje provjereno je samo automatizirano (A13). |
| R10 | Lokalno provjeriti uređivanje osobnih podataka, promjenu i uklanjanje profilne fotografije, odustajanje od uređivanja te unos praznih obveznih polja i samih razmaka. | Promjene su uspješno spremljene i vidljive nakon ponovnog učitavanja stranice. Odustajanjem su zadržani prethodni podaci. Neispravni unosi spriječili su spremanje uz prikaz odgovarajuće poruke ispod polja. |
| R11 | Lokalno provjeriti dodavanje i uklanjanje interesa, unos neovisno o velikim i malim slovima te pokušati dodati nepostojeći ili već dodani interes. | Postojeći interesi uspješno su dodani neovisno o velikim i malim slovima. Dvostruko dodavanje je spriječeno, a za nepostojeći interes prikazana je odgovarajuća poruka. Promjene su ostale vidljive nakon ponovnog učitavanja stranice. |
| R12 | Lokalno otvoriti profile drugih korisnika putem stranica Discover i Search, pristiglih zahtjeva, izravnih i grupnih razgovora. Provjeriti prikaz profila s interesima i recenzijama i bez njih te otvaranje obrasca za prijavu korisnika. | Profili su uspješno otvoreni iz svih predviđenih dijelova aplikacije. Podaci korisnika prikazani su dosljedno, uključujući interese, prosječnu ocjenu i recenzije kada postoje. Obrazac za prijavu korisnika uspješno je otvoren i zatvoren bez slanja prijave. |
| R13 | Lokalno s dva korisnička računa provjeriti slanje, prihvaćanje, odbijanje i povlačenje zahtjeva za pridruživanje te ponovno slanje povučenog zahtjeva. | Sve promjene statusa uspješno su provedene i dosljedno prikazane na oba korisnička računa nakon ponovnog učitavanja stranice. Ponovnim slanjem zahtjeva ažuriran je datum prijave. |
| R14 | Lokalno pokušati ocijeniti suputnika prije završetka dogovorenog putovanja te pokušati ocijeniti samoga sebe. | Oba pokušaja ocjenjivanja uspješno su odbijena uz prikaz odgovarajućih poruka o pogrešci. |

U zasebnoj anonimnoj sesiji na Renderu potvrđene su oznake `Secure`, `HttpOnly` i `SameSite=Lax` pri izdavanju i brisanju kolačića `app.sid`. Na lokalnom HTTP-u kolačić se izdaje bez oznake `Secure`.

Za ponavljanje iz korijena projekta u PowerShellu uz instalirane ovisnosti poslužitelja pokrenuti

```powershell
Set-Location backend
node --test
$env:TEST_RENDER = "true"
node --test test/session.test.js
Remove-Item Env:TEST_RENDER
```

## 5.4 Poznati nedostaci i ograničenja ispitivanja

| Ograničenje | Što ostaje provjeriti | Poveznica |
| --- | --- | --- |
| Opseg provjere na Renderu | Zasebno provjeriti OAuth prijavu, dovršetak oporavka lozinke, dostavu poruka i odjavu u više kartica. | A9, R4, R6 |
| Obrada zahtjeva | Potrebno je dodatno provjeriti ispravno ažuriranje broja slobodnih mjesta nakon prihvaćanja i povlačenja zahtjeva te sprječavanje negativnog broja slobodnih mjesta. | A8, R13 |
| Sesije u memoriji procesa | Ponovno pokretanje poslužitelja prekida sesije. Rad s više instanci nije ispitan. | [Postavke sesije](../backend/src/config/session.js) |
| Ponovljene prijave poruke | Isti korisnik može više puta prijaviti istu poruku. | [Slanje prijava](../backend/src/controllers/reportController.js) |
| Ispitivanje korisničkog profila i recenzija | Komponentni testovi koriste simulirani Supabase klijent. Potrebno je dodatno provjeriti spremanje recenzija u stvarnu bazu podataka, primjenu RLS pravila i ažuriranje prosječne ocjene nakon završetka putovanja. | P2–P7 |
