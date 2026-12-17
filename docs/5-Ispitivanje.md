# 5. Ispitivanje

## 5.1 Pristup ispitivanju

[Integracijski testovi prijave](../backend/test/session.test.js) pokreću lokalni Express s aplikacijskim rutama i sesijama. Odgovori Supabasea su simulirani kako bi se istek tokena mogao ponoviti bez čekanja ili promjene stvarnih računa. Testovi ne slijede preusmjeravanja pa razlikuju odbijenu radnju od uspješno učitane stranice prijave.

Skup od devet zaštićenih radnji obuhvaća otvaranje razgovora, slanje poruke, dohvat tokena za Realtime, pregled profila, izradu objave te slanje i povlačenje zahtjeva za pridruživanje kroz Discover i Search.

[Komponentni testovi objava](../backend/test/postValidation.test.js) provjeravaju obvezna polja, datume, rok prijave, cijenu, kapacitet, koordinate i lokalni datum.

## 5.2 Ispitni slučajevi

| ID | Scenarij | Ulaz | Očekivanje | Stvarni rezultat | Ishod | Koraci |
| --- | --- | --- | --- | --- | --- | --- |
| A1 | Gost | Bez kolačića | Preusmjeravanje na prijavu | 9 × 302 /login | Prošlo | Pozvati svih devet radnji |
| A2 | Nedovršena registracija | Potvrđen račun bez retka u KORISNIK | Nastavak registracije | 9 × 302 /signup2 | Prošlo | Prijaviti se i pozvati sve radnje |
| A3 | Nepotpun spremljeni profil | Ime sadrži samo razmak | Odbijen pristup | 9 × 403 | Prošlo | Prijaviti se i pozvati sve radnje |
| A4 | Istek pristupnog tokena | Valjan token za obnovu | Rad se nastavlja nakon jedne obnove | 2 × 200 s novim tokenom, jedna obnova | Prošlo | Dvaput dohvatiti /inbox/realtime-session u istoj sesiji |
| A5 | Neuspjela obnova | Supabase odbija obnovu | Prekid sesije | 401, brisanje kolačića, zatim 9 × 302 /login | Prošlo | Otvoriti profil i ponoviti radnje sa starim kolačićem |
| A6 | Prijava i odjava | Potpun aktivan profil | Pristup prestaje nakon odjave | 200, zatim 303 i 9 × 302 /login | Prošlo | Prijaviti se, dohvatiti Realtime token, poslati POST /logout i ponoviti radnje sa starim kolačićem |
| A7 | Pogrešna lozinka | Odbijena prijava | Bez nove sesije | 401 bez kolačića, zatim 9 × 302 /login | Prošlo | Poslati POST /auth/login i pozvati sve radnje |
| A8 | Prihvaćanje i odbijanje zahtjeva | Zahtjev na čekanju, šest stanja prijave i ovlasti | Samo autor objave može odlučiti, i to jednom | Gost, odjavljen korisnik i račun bez profila dobili su 302, nepotpun profil i drugi korisnik 403, bez upisa. Autor nakon obnove tokena dobiva 200, a ponovni pokušaj 409. | Prošlo (12/12) | Za oba statusa poslati PATCH /profile/zahtjevi/:id i provjeriti broj upisa i konačni status u simuliranoj bazi. |

## 5.3 Provedena ispitivanja i rezultati

**Završna lokalna provjera (17. 12. 2026.)** Na reviziji `dae660f` s dodanim slučajem A8 prošlo je 30/30 lokalnih testova i 22/22 testa u simulaciji Rendera.

**R4 – ručna provjera odjave u dvije kartice, 17. 12. 2026. (djelomično prošlo).** Prema bilješci ispitivačice u lokalnom pregledniku, nakon odjave nestao je kolačić `app.sid`. U kartici s porukama pisalo je „Učitavanje poruka…” do osvježavanja, nakon čega se prikazala početna stranica. Gumb Natrag otvorio je Discover s prethodno prikazanim profilom. Pokušane zaštićene radnje preusmjerile su korisnicu na prijavu. Pojedinačne adrese nisu zasebno evidentirane.

Dana 17. 12. 2026. na Windowsu uz Node.js v24.16.0 ispitana je radna kopija revizije `87123a7` s izmjenama sesija i testova. Nakon ispravka slanja tijela u GET zahtjevima testnog klijenta prošlo je svih 15 lokalnih testova (8 za objave i 7 za sesije). U simulaciji Rendera prošlo je svih 7 testova sesije. Pri prijavi je kolačić imao HttpOnly i SameSite=Lax u oba okruženja. Secure je bio prisutan pri izdavanju i brisanju nakon odjave samo u simulaciji HTTPS-a.

Za ponavljanje iz korijena projekta u PowerShellu uz instalirane ovisnosti poslužitelja pokrenuti

```powershell
Set-Location backend
node --test
$env:TEST_RENDER = "true"
node --test test/session.test.js
Remove-Item Env:TEST_RENDER
```

**R4 – izmjene nakon prvog izvođenja.** Nakon potvrđene odjave aplikacija obavještava ostale kartice. Pri povratku iz predmemorije preglednika skripta skriva prethodni sadržaj i ponovno učitava stranicu. Dana 17. 12. 2026. na radnoj kopiji nakon izmjena prošlo je 18/18 lokalnih testova i 10/10 testova uz simulaciju Rendera. [Test odjave iz kartice](../backend/test/session.test.js) provjerava zabranu predmemoriranja poruka, učitavanje skripte, potvrdu odjave i odbijanje starog kolačića. Slanje obavijesti i povratak kroz povijest dodatno su provjereni simulacijom događaja u Node.js.

**R4 – ponovljena ručna provjera, 17. 12. 2026. (prošlo za oba prijavljena problema).** Nakon odjave aplikacija se odmah vratila na početnu stranicu bez ručnog osvježavanja. Povratak gumbom Natrag više nije prikazao prethodni profil.

**R5 – nedovršena registracija, 17. 12. 2026. (prošlo).** Nakon potvrde adrese e-pošte i prijave testnim računom ispitivačica je ostavila obrazac Osobni podaci neispunjen. Otvaranje svake od sedam ruta (`/inbox`, `/profile`, `/discover`, `/create`, `/profile/edit`, `/signup3` i `/`) vratilo ju je na `/signup2`. Nakon odjave i ponovne prijave istim računom aplikacija je ponovno prikazala obrazac Osobni podaci.

## 5.4 Poznati nedostaci i ograničenja ispitivanja

| Ograničenje | Što ostaje provjeriti | Poveznica |
| --- | --- | --- |
| Simulirani HTTPS i Supabase | Na Renderu provjeriti prijavu u pregledniku, OAuth, stvarnu dostavu poruke, prava nad podacima i odjavu u više kartica. | [Postavke sesije](../backend/src/config/session.js) |
| Obrada zahtjeva | Autor je vidio zahtjev drugog testnog računa. Prikazano je −1 slobodnih mjesta pa prihvaćanje nije bilo dostupno. Spremanje odluka u stvarnoj bazi nije potvrđeno. | A8 |
| Sesije u memoriji procesa | Ponovno pokretanje poslužitelja prekida sesije. Rad s više instanci nije ispitan. | [Postavke sesije](../backend/src/config/session.js) |
