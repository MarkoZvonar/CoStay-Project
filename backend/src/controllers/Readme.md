## `authController.js`

| Metoda                           | Opis                                            |
| :------------------------------- | :---------------------------------------------- |
| `saveSession()`                  | Sprema Express sesiju                           |
| `regenerateSession()`            | Stvara novi ID sesije                           |
| `startOAuth()`                   | Pokreće Google/GitHub prijavu                   |
| `googleLogin()`, `githubLogin()` | Pozivaju `startOAuth()` za odabranog pružatelja |
| `authCallback()`                 | Dovršava OAuth prijavu nakon povratka korisnika |
| `emailLogin()`                   | Prijavljuje korisnika emailom i lozinkom        |
| `forgotPassword()`               | Šalje zahtjev za oporavak lozinke               |
| `recoveryCallback()`             | Obrađuje povratak putem poveznice iz emaila     |
| `showResetPassword()`            | Prikazuje obrazac za novu lozinku               |
| `resetPassword()`                | Provjerava zahtjev i mijenja lozinku            |

Funkcija startOAuth() pokreće prijavu putem Googlea ili GitHuba. Prvo provjerava je li korisnik već prijavljen, zatim stvara novu Express sesiju i sprema vrijeme početka prijave. Pomoću posebno konfiguriranog OAuth klijenta pokreće PKCE postupak. Privremene PKCE podatke spremamo u Express sesiju prije preusmjeravanja na vanjskog pružatelja identiteta. Nakon prijave korisnik se vraća na authCallback(), gdje se postupak dovršava.

Kada se korisnik vrati s Googlea ili GitHuba, funkcija authCallback() preuzima autorizacijski kod i provjerava postoji li valjan, nedavno pokrenut pokušaj prijave. Zatim pomoću spremljenih PKCE podataka razmjenjuje kod za Supabase sesiju. Ako je autentifikacija uspješna i email adresa potvrđena, generira novi ID Express sesije, sprema podatke korisnika i njegove tokene te ga preusmjerava na početnu rutu koja provjerava je li dovršio CoStay registraciju.

Funkcija emailLogin() preuzima email i lozinku iz obrasca i provjerava osnovnu valjanost podataka. Zatim pomoću Supabase Auth funkcije signInWithPassword() provjerava korisničke vjerodajnice. Ako je prijava uspješna, stvara novu Express sesiju i u nju sprema identitet korisnika, access token i refresh token. Na kraju preusmjerava korisnika na početnu rutu koja provjerava ima li dovršen profil. Tokene spremam u Express sesiju kako bih omogućila autentificirane zahtjeve prema Supabaseu i obnovu pristupnog tokena bez ponovne prijave korisnika.

## `profileController.js`

| Metoda | Opis |
| :----- | :--- |
| `klijent()` | Kreira Supabase klijent za prijavljenog korisnika |
| `prikaziProfil()` | Prikazuje profil prijavljenog korisnika |
| `prikaziTudiProfil()` | Dohvaća podatke odabranog korisnika za prikaz tuđeg profila |
| `prikaziTroskove()` | Dohvaća troškove putovanja prijavljenog korisnika |
| `platiTrosak()` | Simulira plaćanje odabranog troška |
| `prikaziRecenzije()` | Prikazuje primljene recenzije i prosječnu ocjenu korisnika |
| `prikaziZavrsenaPutovanja()` | Prikazuje završena dogovorena putovanja korisnika |
| `prikaziSuputnike()` | Dohvaća popis suputnika odabranog završenog putovanja i vraća ga u JSON formatu |
| `spremiRecenziju()` | Provjerava ispravnost unesene ocjene i komentara te prosljeđuje podatke servisu za spremanje recenzije |
| `popisTagova()` | Dohvaća sve dostupne ključne riječi |
| `dodajTag()` | Dodaje odabranu ključnu riječ na korisnički profil |
| `obrisiTag()` | Uklanja odabranu ključnu riječ s korisničkog profila |
| `prikaziUredivanje()` | Prikazuje obrazac za uređivanje korisničkog profila |
| `spremiProfil()` | Provjerava i sprema izmjene korisničkog profila |
| `obradiPristigliZahtjev()` | Obrađuje prihvaćanje ili odbijanje zahtjeva za pridruživanje |
| `prikaziPregledOdluke()` | Dohvaća podatke potrebne za donošenje odluke o putovanju |
| `donesiOdlukuOPutovanju()` | Obrađuje odluku organizatora o nastavku ili otkazivanju putovanja |
| `prikaziUredivanjeObjave()` | Prikazuje obrazac za uređivanje vlastite objave |
| `spremiIzmjeneObjave()` | Prosljeđuje izmijenjene podatke objave i nove fotografije na obradu |

Funkcija prikaziProfil() dohvaća podatke prijavljenog korisnika pozivom funkcije dohvatiProfil() iz servisa profileService.js. Za komunikaciju s bazom podataka koristi se Supabase klijent. Dohvaćeni podaci uključuju osobne podatke korisnika, interese, vlastite i spremljene objave, poslane i pristigle zahtjeve za pridruživanje te prosječnu ocjenu i broj primljenih recenzija. Podaci se zatim prosljeđuju EJS predlošku profile.ejs koji ih prikazuje korisniku.

Funkcija prikaziTudiProfil() preuzima identifikator korisnika iz URL-a i provjerava njegovu ispravnost. Zatim dohvaća osnovne podatke odabranog korisnika, njegove interese i dostupne recenzije. Podaci se vraćaju u JSON formatu kako bi se profil mogao prikazati u dijaloškom prozoru bez ponovnog učitavanja stranice.

Funkcija spremiProfil() preuzima podatke iz obrasca za uređivanje profila i provjerava jesu li uneseni svi obavezni podaci. Zatim prosljeđuje obrađene podatke i odabranu profilnu fotografiju funkciji azurirajProfil(). Korisnik također može ukloniti postojeću profilnu fotografiju. Nakon uspješnog spremanja izmjena ažuriraju se podaci u Express sesiji i korisnik se preusmjerava na vlastiti profil.

Funkcija obradiPristigliZahtjev() omogućuje organizatoru putovanja prihvaćanje ili odbijanje pristiglog zahtjeva za pridruživanje. Iz URL-a preuzima identifikator zahtjeva, a iz tijela HTTP zahtjeva novi status. Prikupljene podatke zajedno s identifikatorom prijavljenog korisnika prosljeđuje servisu koji provjerava ima li korisnik pravo obraditi zahtjev i jesu li ispunjeni uvjeti za promjenu statusa. Nakon uspješne obrade vraća ažurirane podatke o zahtjevu i trenutačni broj slobodnih mjesta na objavi.
