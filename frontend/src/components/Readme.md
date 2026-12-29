## Komponente korisničkog profila

| Komponenta | Opis |
| :--- | :--- |
| `profileposts.ejs` | Prikazuje vlastite i spremljene objave korisnika te objave za koje je poslao zahtjev za pridruživanje |
| `tudiProfil.ejs` | Definira dijaloški prozor za pregled profila drugog korisnika |
| `potvrdaPovlacenja.ejs` | Prikazuje dijaloški prozor za potvrdu povlačenja zahtjeva za pridruživanje |

Komponenta `profileposts.ejs` koristi zajedničku komponentu `objavaKartica.ejs` za prikaz pojedinačnih objava. Ovisno o odabranoj kartici profila korisniku su dostupne različite radnje. Za vlastite objave prikazuje se i dijaloški prozor s popisom pristiglih zahtjeva te mogućnostima njihova prihvaćanja i odbijanja.

Komponenta `tudiProfil.ejs` omogućuje prikaz profilne fotografije, imena i prezimena, mjesta stanovanja, opisa, interesa i dostupnih recenzija odabranog korisnika. Koristi se za pregled profila podnositelja zahtjeva, autora objava i sudionika razgovora. Unutar komponente dostupna je i mogućnost prijavljivanja korisnika.