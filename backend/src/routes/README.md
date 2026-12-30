U pages.js:
implementirala sam registraciju emailom i lozinkom. Korisničke podatke dohvaćam iz obrasca i provjeravam njihovu valjanost. Zatim pomoću Supabase Auth funkcije signUp() pokrećem stvaranje autentifikacijskog računa. Korisnik mora potvrditi email i prijaviti se, a tek zatim na signup2 unosi obavezne podatke koji se spremaju u tablicu KORISNIK. Tako odvajam autentifikaciju od dovršavanja korisničkog profila.

    signup3 služi za nadopunu već registriranog korisničkog profila. Koristi requireRegistered za zaštitu pristupa, dohvaća dostupne tagove iz baze, provjerava i normalizira podatke iz obrasca, ažurira opis pomoću update() te sprema veze korisnika i tagova pomoću upsert(). Pristup podacima dodatno je ograničen RLS pravilima.

## `profile.js`

Datoteka definira rute za upravljanje korisničkim profilom, interesima, zahtjevima za pridruživanje, objavama, recenzijama i troškovima putovanja. Sve rute koriste middleware `requireRegistered` kojim se pristup ograničava na prijavljene korisnike s dovršenom registracijom.

| HTTP metoda | Ruta | Opis |
| :--- | :--- | :--- |
| GET | `/profile` | Prikaz vlastitog korisničkog profila |
| GET | `/profile/korisnik/:id` | Dohvat podataka drugog korisnika |
| GET | `/profile/troskovi` | Dohvat troškova putovanja |
| POST | `/profile/troskovi/:id/plati` | Simulacija plaćanja odabranog troška |
| GET | `/profile/reviews` | Prikaz primljenih recenzija i prosječne ocjene |
| GET | `/profile/completed-trips` | Prikaz završenih dogovorenih putovanja |
| GET | `/profile/completed-trips/:idObjava/participants` | Dohvat suputnika završenog putovanja i statusa ocjenjivanja |
| POST | `/profile/completed-trips/:idObjava/reviews` | Spremanje recenzije odabranog suputnika |
| GET | `/profile/tags` | Dohvat svih dostupnih ključnih riječi |
| POST | `/profile/tags` | Dodavanje ključne riječi na profil |
| DELETE | `/profile/tags/:id` | Uklanjanje ključne riječi s profila |
| GET | `/profile/edit` | Prikaz obrasca za uređivanje profila |
| POST | `/profile/edit` | Spremanje izmjena korisničkog profila |
| PATCH | `/profile/zahtjevi/:id` | Prihvaćanje ili odbijanje zahtjeva za pridruživanje |
| GET | `/profile/objave/:idObjava/odluka` | Dohvat podataka potrebnih za donošenje odluke o putovanju |
| POST | `/profile/objave/:idObjava/odluka` | Potvrda ili otkazivanje putovanja |
| GET | `/profile/edit/:idObjava` | Prikaz obrasca za uređivanje vlastite objave |
| POST | `/profile/edit/:idObjava` | Spremanje izmjena vlastite objave |
