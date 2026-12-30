import { test } from "node:test";
import assert from "node:assert/strict";
import {statistika, dohvatiZavrsenaPutovanja, dohvatiSuputnike, spremiRecenziju} from "../src/services/profileService.js";

const AUTOR = "ana";
const SUPUTNIK = "ivo";
const ID = "osijek";

// Lažni Supabase klijent za ispitivanje recenzija
function lazniKlijent({
  status = "dogovorena",
  datum = "2020-01-01",
  clanovi = [AUTOR, SUPUTNIK],
  recenzije = [],
} = {}) {
  const tablice = {
    OBJAVA: [{
      id_objava: ID,
      id_autor: AUTOR,
      status_objave: status,
      check_out: datum,
    }],
    ZAHTJEV_ZA_PRIDRUZIVANJE: [],
    RAZGOVOR: [{
      id_objava: ID,
      razgovor_tip: "grupni",
      sudionici: clanovi.map(id => ({
        id_sugovornik: id,
      })),
    }],
    RECENZIJA: [...recenzije],
  };

  const upisi = [];

  function from(tablica) {
    let redovi = tablice[tablica];

    return {
      select() {
        return this;
      },

      eq(stupac, vrijednost) {
        redovi = redovi.filter(r => r[stupac] === vrijednost);
        return this;
      },

      lt(stupac, vrijednost) {
        redovi = redovi.filter(r => r[stupac] < vrijednost);
        return this;
      },

      order() {
        return this;
      },

      maybeSingle() {
        return { data: redovi[0] ?? null };
      },

      get data() {
        return redovi;
      },

      insert(zapis) {
        assert.equal(tablica, "RECENZIJA");
        upisi.push(zapis);
        tablice.RECENZIJA.push(zapis);
        return { data: null };
      },
    };
  }

  return { from, upisi };
}

// P4 – Izračun prosječne ocjene

for (const [ocjene, prosjek] of [
  [[], "0.00"],
  [[5], "5.00"],
  [[3, 4], "3.50"],
  [[4, 5, 5], "4.67"],
]) {
  test("P4 – Prosjek za ocjene: " +
    (ocjene.join(", ") || "bez ocjena"), () => {

    const rezultat = statistika(
      ocjene.map(ocjena => ({ ocjena }))
    );

    assert.deepEqual(rezultat, {
      brojRecenzija: ocjene.length,
      prosjecnaOcjena: prosjek,
    });
  });
}

// P5 – Dohvat završenih putovanja i suputnika

test("P5 – Organizator vidi završeno putovanje", async () => {
  const db = lazniKlijent();

  const rezultat = await dohvatiZavrsenaPutovanja(db, AUTOR);

  assert.deepEqual(
    rezultat.map(p => p.id_objava),
    [ID]
  );
});

test("P5 – Popis suputnika izostavlja prijavljenog korisnika", async () => {
  const db = lazniKlijent();

  const osobe = await dohvatiSuputnike(db, AUTOR, ID);

  assert.deepEqual(
    osobe.map(o => o.id_korisnik),
    [SUPUTNIK]
  );

  assert.equal(osobe[0].ocijenjen, false);
});

// P6 – Provjera dopuštenosti ocjenjivanja

for (const [naziv, opcije, primatelj] of [
  ["Putovanje nije završilo", { datum: "2099-01-01" }, SUPUTNIK],
  ["Putovanje je otkazano", { status: "otkazana" }, SUPUTNIK],
  ["Autor nije sudionik", { clanovi: [SUPUTNIK] }, SUPUTNIK],
  ["Primatelj nije sudionik", {}, "petra"],
  ["Ocjenjivanje samoga sebe", {}, AUTOR],
]) {
  test("P6 – " + naziv, async () => {
    const db = lazniKlijent(opcije);

    const rezultat = await spremiRecenziju(
      db, AUTOR, ID, primatelj, 4, ""
    );

    assert.equal(rezultat, null);
    assert.equal(db.upisi.length, 0);
  });
}

test("P6 – Ponovno ocjenjivanje istog suputnika", async () => {
  const db = lazniKlijent();

  await spremiRecenziju(db, AUTOR, ID, SUPUTNIK, 4, "");

  const rezultat = await spremiRecenziju(
    db, AUTOR, ID, SUPUTNIK, 5, ""
  );

  assert.deepEqual(rezultat, {
    vecOcijenjen: true,
  });

  assert.equal(db.upisi.length, 1);
});

// P7 – Spremanje recenzija

for (const komentar of ["Odlično putovanje.", ""]) {
  test("P7 – Spremanje " +
    (komentar ? "s komentarom" : "bez komentara"), async () => {

    const db = lazniKlijent();

    const rezultat = await spremiRecenziju(
      db, AUTOR, ID, SUPUTNIK, 5, komentar
    );

    assert.deepEqual(rezultat, {
      uspjeh: true,
    });

    assert.deepEqual(db.upisi, [{
      id_autor: AUTOR,
      id_objava: ID,
      id_primatelj: SUPUTNIK,
      ocjena: 5,
      komentar: komentar || null,
    }]);
  });
}