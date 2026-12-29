## Upravljanje korisničkim profilom

| Datoteka | Opis |
| :--- | :--- |
| `profile.js` | Upravlja interesima korisnika, promjenom aktivne kartice profila i uklanjanjem spremljenih objava |
| `edit-profile.js` | Omogućuje odabir, pregled i uklanjanje profilne fotografije prije spremanja izmjena |
| `zahtjevi.js` | Upravlja slanjem, povlačenjem, prihvaćanjem i odbijanjem zahtjeva za pridruživanje na profilu |
| `tudiProfil.js` | Dohvaća podatke odabranog korisnika i prikazuje ih u dijaloškom prozoru |

### `profile.js`

Prilikom učitavanja stranice dohvaća dostupne ključne riječi te omogućuje njihovo dodavanje i uklanjanje s korisničkog profila. Prilikom dodavanja provjerava postoji li odabrana ključna riječ neovisno o velikim i malim slovima te sprječava njezino višestruko dodavanje. Promjena aktivne kartice profila ostvarena je pomoću URL fragmenta, čime je omogućen izravan pristup pojedinim karticama i navigacija kroz povijest preglednika.

### `zahtjevi.js`

Prilikom slanja ili povlačenja zahtjeva ažurira se status zahtjeva na svim karticama iste objave te se odgovarajuća objava dodaje u odjeljak Moji zahtjevi ili uklanja iz njega. Organizatoru putovanja omogućen je pregled pristiglih zahtjeva te njihovo prihvaćanje i odbijanje. Nakon obrade zahtjeva ažuriraju se prikaz statusa, broj zahtjeva na čekanju i broj preostalih mjesta prema podacima dobivenima s poslužitelja. Korisniku se prikazuje obavijest o uspješnosti provedene radnje.

### `tudiProfil.js`

Klikom na ime ili profilnu fotografiju korisnika dohvaćaju se podaci njegova profila i dinamički se prikazuju u dijaloškom prozoru. Za prekid prethodnog dohvata koristi se AbortController kako bi se spriječio prikaz podataka pogrešnog korisnika prilikom brzog otvaranja različitih profila. Prilikom prikaza profila postavlja se i identifikator korisnika potreban za prijavu neprimjerenog sadržaja.