refreshTokens.js:

    Datoteka sadrži funkciju refreshTokens() koja omogućuje obnovu Supabase autentifikacijskih tokena bez ponovne prijave korisnika.

    Funkcija prima refreshToken i expectedUserId, a zatim pomoću Supabase Autha pokušava obnoviti sesiju i provjerava pripada li ona očekivanom korisniku.

    Mogući rezultati:

    ok – obnova je uspješna; vraćaju se novi access token, refresh token i vrijeme isteka.

    invalid – token ili obnovljena sesija nisu valjani.

    unavailable – privremena pogreška ili nedostupnost usluge.

    Funkciju poziva middleware refreshSession.js, koji odlučuje kada je obnova potrebna i sprema nove tokene u Express sesiju.

    Izdvojena je u services radi razdvajanja komunikacije sa Supabase Authom od obrade HTTP zahtjeva.

## `profileService.js`

Datoteka sadrži poslovnu logiku upravljanja korisničkim profilom i funkcije za komunikaciju sa Supabase bazom podataka.

| Funkcija | Opis |
| :--- | :--- |
| `izvrsi()` | Izvršava upit prema bazi i obrađuje pogreške |
| `osnovniPodaci()` | Dohvaća osnovne podatke korisnika |
| `dohvatiProfil()` | Dohvaća podatke potrebne za prikaz vlastitog profila |
| `dohvatiTudiProfil()` | Dohvaća osnovne podatke, interese i recenzije drugog korisnika |
| `dohvatiObjavePoId()` | Dohvaća objave prema njihovim identifikatorima |
| `dohvatiIntereseKorisnika()` | Dohvaća ključne riječi povezane s korisnikom |
| `dohvatiTagove()`, `dodajTag()`, `obrisiTag()` | Omogućuju pregled, dodavanje i uklanjanje interesa |
| `pripremiPodatke()`, `tekst()` | Obrađuju i provjeravaju podatke unesene u obrazac |
| `azurirajProfil()` | Ažurira podatke korisnika i upravlja profilnom fotografijom |
| `obradiPristigliZahtjev()` | Provjerava uvjete za prihvaćanje ili odbijanje zahtjeva i ažurira njegov status |
| `dohvatiRecenzije()`, `statistika()` | Dohvaćaju primljene recenzije i izračunavaju prosječnu ocjenu |
| `dohvatiZavrsenaPutovanja()` | Dohvaća završena dogovorena putovanja korisnika |
| `dohvatiSuputnike()` | Dohvaća suputnike završenog putovanja i podatak o tome je li ih korisnik već ocijenio |
| `spremiRecenziju()` | Provjerava mogućnost ocjenjivanja odabranog suputnika i sprema recenziju u bazu podataka |
| `dohvatiPregledOdluke()`, `donesiOdlukuOPutovanju()` | Omogućuju pregled i donošenje odluke o nastavku ili otkazivanju putovanja |
| `dohvatiTroskove()`, `simulirajPlacanje()` | Dohvaćaju troškove putovanja i omogućuju simulaciju plaćanja |

Ocjenjivanje suputnika omogućeno je nakon završetka dogovorenog putovanja. Sudionici putovanja utvrđuju se na temelju članstva u grupnom razgovoru povezanom s objavom. Korisnik može ostaviti ocjenu od 1 do 5 uz opcionalni komentar. Prilikom spremanja provjerava se pripadaju li autor i primatelj recenzije istom putovanju te je li autor već ocijenio odabranog suputnika za to putovanje. Dodatnim ograničenjima u bazi spriječeno je dvostruko ocjenjivanje i ocjenjivanje samoga sebe.