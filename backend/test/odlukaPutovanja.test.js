import { test } from "node:test";
import assert from "node:assert/strict";
import {
  dohvatiPregledOdluke,
  donesiOdlukuOPutovanju,
} from "../src/services/profileService.js";

const AUTOR = "11111111-1111-1111-1111-111111111111";
const OBJAVA = "22222222-2222-2222-2222-222222222222";

// Lažni Supabase klijent: svaki upit vraća podatke prema imenu tablice
function lazniKlijent({ objava, zahtjevi = [], rpc } = {}) {
  const pozivi = [];
  const upit = (tablica) => {
    const graditelj = {
      select: () => graditelj,
      eq: () => graditelj,
      in: () => graditelj,
      maybeSingle: () => graditelj,
      then: (ok, greska) =>
        Promise.resolve({
          data: tablica === "OBJAVA" ? objava ?? null : zahtjevi,
          error: null,
        }).then(ok, greska),
    };
    return graditelj;
  };
  return {
    pozivi,
    from: upit,
    rpc: async (ime, argumenti) => {
      pozivi.push({ ime, argumenti });
      return rpc ? rpc(argumenti) : { data: "dogovorena", error: null };
    },
  };
}

const objava = (izmjene = {}) => ({
  id_objava: OBJAVA,
  id_autor: AUTOR,
  ukupna_cijena: 500,
  ukupni_kapacitet: 4,
  status_objave: "otvorena",
  ...izmjene,
});

test("pregled odluke: broj sudionika uključuje autora i prihvaćene", async () => {
  const db = lazniKlijent({
    objava: objava(),
    zahtjevi: [
      { status_zahtjeva: "prihvacen" },
      { status_zahtjeva: "na_cekanju" },
      { status_zahtjeva: "na_cekanju" },
    ],
  });
  const { uspjeh, pregled } = await dohvatiPregledOdluke(db, AUTOR, OBJAVA);
  assert.equal(uspjeh, true);
  assert.deepEqual(pregled, {
    status: "otvorena",
    mozeOdluciti: true,
    ukupnoCenti: 50000,
    kapacitet: 4,
    brojSudionika: 2,
    brojNaCekanju: 2,
  });
});

test("pregled odluke: tuđa objava se ne prikazuje", async () => {
  const db = lazniKlijent({ objava: objava({ id_autor: "drugi" }) });
  const rezultat = await dohvatiPregledOdluke(db, AUTOR, OBJAVA);
  assert.equal(rezultat.uspjeh, false);
  assert.equal(rezultat.status, 404);
});

test("pregled odluke: o dogovorenom putovanju se više ne odlučuje", async () => {
  const db = lazniKlijent({ objava: objava({ status_objave: "dogovorena" }) });
  const { pregled } = await dohvatiPregledOdluke(db, AUTOR, OBJAVA);
  assert.equal(pregled.mozeOdluciti, false);
});

test("odluka: nepoznata odluka ne poziva bazu", async () => {
  const db = lazniKlijent();
  const rezultat = await donesiOdlukuOPutovanju(db, OBJAVA, "obrisi");
  assert.equal(rezultat.status, 400);
  assert.equal(db.pozivi.length, 0);
});

test("odluka: nastavak i otkazivanje pozivaju funkciju u bazi", async () => {
  const db = lazniKlijent({ rpc: ({ p_odluka }) => ({
    data: p_odluka === "nastavi" ? "dogovorena" : "otkazana",
    error: null,
  }) });

  const nastavak = await donesiOdlukuOPutovanju(db, OBJAVA, "nastavi");
  assert.equal(nastavak.uspjeh, true);
  assert.equal(nastavak.status, "dogovorena");

  const otkazivanje = await donesiOdlukuOPutovanju(db, OBJAVA, "otkazi");
  assert.equal(otkazivanje.status, "otkazana");

  assert.deepEqual(db.pozivi.map((p) => p.ime), ["odluci_o_putovanju", "odluci_o_putovanju"]);
  assert.deepEqual(db.pozivi[0].argumenti, { p_id_objava: OBJAVA, p_odluka: "nastavi" });
});

test("odluka: greške iz baze pretvaraju se u poruke za korisnika", async () => {
  for (const [kod, status] of [["CS403", 403], ["CS409", 409], ["P0001", 409]]) {
    const db = lazniKlijent({ rpc: () => ({ data: null, error: { code: kod, message: "Poruka" } }) });
    const rezultat = await donesiOdlukuOPutovanju(db, OBJAVA, "nastavi");
    assert.deepEqual(rezultat, { uspjeh: false, status, poruka: "Poruka" });
  }

  // Neočekivana greška ide globalnom handleru
  const db = lazniKlijent({ rpc: () => ({ data: null, error: { code: "XX000", message: "x" } }) });
  await assert.rejects(donesiOdlukuOPutovanju(db, OBJAVA, "otkazi"));
});
