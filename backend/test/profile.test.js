import { test } from "node:test";
import assert from "node:assert/strict";
import { pripremiPodatke, dohvatiTudiProfil, dodajTag, obrisiTag} from "../src/services/profileService.js";

const KORISNIK = "11111111-1111-1111-1111-111111111111";
const TAG = "22222222-2222-2222-2222-222222222222";

// Ispravni podaci obrasca za uređivanje profila
function ispravanProfil(izmjene = {}) {
  return {
    profilIme: "Ana",
    profilPrezime: "Horvat",
    profilLokacija: "Zagreb",
    profilOpis: "Volim putovati.",
    ...izmjene,
  };
}

// Lažni Supabase klijent za ispitivanje profila i interesa
function lazniKlijent({
  korisnik = null,
  tagovi = [],
  recenzije = [],
  tag = null,
} = {}) {
  const dodani = [];
  const obrisani = [];

  function from(tablica) {
    const podaci = {
      KORISNIK: korisnik,
      KORISNIK_TAGOVI: tagovi,
      RECENZIJA: recenzije,
      TAG: tag,
    };

    const uvjeti = {};
    let brisanje = false;

    const upit = {
      select: () => upit,
      eq(stupac, vrijednost) {
        uvjeti[stupac] = vrijednost;
        return upit;
      },

      maybeSingle: () => upit,
      order: () => upit,

      insert(zapis) {
        dodani.push({ tablica, zapis });
        return Promise.resolve({ data: null, error: null });
      },

      delete() {
        brisanje = true;
        return upit;
      },

      then(uspjeh, greska) {
        if (brisanje) {
          obrisani.push({ tablica, uvjeti });
        }

        return Promise.resolve({
          data: brisanje ? null : podaci[tablica],
          error: null,
        }).then(uspjeh, greska);
      },
    };

    return upit;
  }

  return { from, dodani, obrisani };
}

// P1 – Priprema i validacija podataka profila

test("P1 – Ispravna priprema podataka profila", () => {
  const podaci = pripremiPodatke(ispravanProfil());

  assert.deepEqual(podaci, {
    ime: "Ana",
    prezime: "Horvat",
    mjesto_stanovanja: "Zagreb",
    opis: "Volim putovati.",
  });
});

test("P1 – Uklanjanje suvišnih razmaka", () => {
  const podaci = pripremiPodatke(ispravanProfil({
    profilIme: "  Ana  ",
    profilPrezime: "  Horvat  ",
    profilLokacija: "  Zagreb  ",
    profilOpis: "  Volim putovati.  ",
  }));

  assert.deepEqual(podaci, {
    ime: "Ana",
    prezime: "Horvat",
    mjesto_stanovanja: "Zagreb",
    opis: "Volim putovati.",
  });
});

test("P1 – Nije dopušteno prazno ime", () => {
  const podaci = pripremiPodatke(ispravanProfil({
    profilIme: "   ",
  }));

  assert.equal(podaci, null);
});

test("P1 – Nije dopušteno prazno prezime", () => {
  const podaci = pripremiPodatke(ispravanProfil({
    profilPrezime: "",
  }));

  assert.equal(podaci, null);
});

test("P1 – Nije dopušteno prazno mjesto stanovanja", () => {
  const podaci = pripremiPodatke(ispravanProfil({
    profilLokacija: "",
  }));

  assert.equal(podaci, null);
});

test("P1 – Opis profila nije obavezan", () => {
  const podaci = pripremiPodatke(ispravanProfil({
    profilOpis: undefined,
  }));

  assert.deepEqual(podaci, {
    ime: "Ana",
    prezime: "Horvat",
    mjesto_stanovanja: "Zagreb",
    opis: "",
  });
});

// P2 – Pregled tuđeg korisničkog profila

test("P2 – Dohvat profila s interesima i recenzijama", async () => {
  const db = lazniKlijent({
    korisnik: {
      ime: "Ana",
      prezime: "Horvat",
      mjesto_stanovanja: "Zagreb",
      profilna_slika_url: "profilna.jpg",
      opis: "Volim putovati.",
    },
    tagovi: [
      { id_tag: TAG, TAG: { ime_tag: "Beach" } },
    ],
    recenzije: [
      { ocjena: 5, komentar: "Odlično putovanje." },
    ],
  });

  const profil = await dohvatiTudiProfil(db, KORISNIK);

  assert.equal(profil.ime, "Ana");
  assert.equal(profil.prezime, "Horvat");
  assert.equal(profil.mjestoStanovanja, "Zagreb");
  assert.equal(profil.profilnaSlikaUrl, "profilna.jpg");
  assert.equal(profil.opis, "Volim putovati.");

  assert.deepEqual(profil.tagovi, [
    { id_tag: TAG, ime_tag: "Beach" },
  ]);

  assert.equal(profil.brojRecenzija, 1);
  assert.equal(profil.prosjecnaOcjena, "5.00");
  assert.equal(profil.recenzije[0].komentar, "Odlično putovanje.");
});

test("P2 – Dohvat profila bez interesa i recenzija", async () => {
  const db = lazniKlijent({
    korisnik: {
      ime: "Ana",
      prezime: "Horvat",
      mjesto_stanovanja: "Zagreb",
      profilna_slika_url: null,
      opis: null,
    },
  });

  const profil = await dohvatiTudiProfil(db, KORISNIK);

  assert.deepEqual(profil.tagovi, []);
  assert.deepEqual(profil.recenzije, []);
  assert.equal(profil.brojRecenzija, 0);
  assert.equal(profil.prosjecnaOcjena, "0.00");
  assert.equal(profil.profilnaSlikaUrl, "");
  assert.equal(profil.opis, "");
});

test("P2 – Dohvat nepostojećeg korisničkog profila", async () => {
  const db = lazniKlijent();

  const profil = await dohvatiTudiProfil(db, KORISNIK);

  assert.equal(profil, null);
});

// P3 – Upravljanje interesima korisnika

test("P3 – Dodavanje postojećeg interesa na profil", async () => {
  const db = lazniKlijent({
    tag: {
      id_tag: TAG,
      ime_tag: "Beach",
    },
  });

  const rezultat = await dodajTag(db, KORISNIK, TAG);

  assert.deepEqual(rezultat, {
    id_tag: TAG,
    ime_tag: "Beach",
  });

  assert.deepEqual(db.dodani, [
    {
      tablica: "KORISNIK_TAGOVI",
      zapis: {
        id_korisnik: KORISNIK,
        id_tag: TAG,
      },
    },
  ]);
});

test("P3 – Dodavanje nepostojećeg interesa", async () => {
  const db = lazniKlijent();

  const rezultat = await dodajTag(db, KORISNIK, TAG);

  assert.equal(rezultat, null);
  assert.equal(db.dodani.length, 0);
});

test("P3 – Uklanjanje interesa s profila", async () => {
  const db = lazniKlijent();

  await obrisiTag(db, KORISNIK, TAG);

  assert.deepEqual(db.obrisani, [
    {
      tablica: "KORISNIK_TAGOVI",
      uvjeti: {
        id_korisnik: KORISNIK,
        id_tag: TAG,
      },
    },
  ]);
});