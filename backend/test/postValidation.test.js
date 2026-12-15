import { test } from "node:test";
import assert from "node:assert/strict";
import {
  provjeriObjavu,
  danasnjiDatum,
} from "../src/utils/postValidation.js";

const DANAS = "2026-12-15";

function ispravnaObjava(izmjene = {}) {
  return {
    lokacija: "Split",
    drzava: "Hrvatska",
    latitude: "43.5081",
    longitude: "16.4402",
    datumDolaska: "2027-01-10",
    datumOdlaska: "2027-01-15",
    krajnjiRok: "2027-01-05",
    ukupnaCijena: "500",
    brojOsoba: "4",
    opis: "  Putovanje u Split  ",
    ...izmjene,
  };
}

test("ispravna objava prolazi i autor zauzima jedno mjesto", () => {
  const { error, podaci } = provjeriObjavu(ispravnaObjava(), DANAS);
  assert.equal(error, undefined);
  assert.equal(podaci.ukupniKapacitet, 4);
  assert.equal(podaci.preostalihMjesta, 3);
  assert.equal(podaci.latitude, 43.5081);
  assert.equal(podaci.ukupnaCijena, 500);
  assert.equal(podaci.opis, "Putovanje u Split");
});

test("nedostaju obavezna polja", () => {
  for (const polje of ["lokacija", "datumDolaska", "opis", "ukupnaCijena", "brojOsoba"]) {
    const { error } = provjeriObjavu(ispravnaObjava({ [polje]: "" }), DANAS);
    assert.ok(error, `očekivana greška za prazno polje ${polje}`);
  }
});

test("datumi: dolazak u prošlosti, odlazak prije ili na dan dolaska, nepostojeći datum", () => {
  assert.ok(provjeriObjavu(ispravnaObjava({ datumDolaska: "2026-12-14", krajnjiRok: "2026-12-14" }), DANAS).error);
  assert.ok(provjeriObjavu(ispravnaObjava({ datumOdlaska: "2027-01-10" }), DANAS).error);
  assert.ok(provjeriObjavu(ispravnaObjava({ datumOdlaska: "2027-01-09" }), DANAS).error);
  assert.ok(provjeriObjavu(ispravnaObjava({ datumOdlaska: "2027-02-30" }), DANAS).error);
  // dolazak danas je dopušten
  assert.equal(
    provjeriObjavu(ispravnaObjava({ datumDolaska: DANAS, krajnjiRok: DANAS }), DANAS).error,
    undefined,
  );
});

test("rok prijave: ne u prošlosti i ne nakon dolaska", () => {
  assert.ok(provjeriObjavu(ispravnaObjava({ krajnjiRok: "2026-12-01" }), DANAS).error);
  assert.ok(provjeriObjavu(ispravnaObjava({ krajnjiRok: "2027-01-11" }), DANAS).error);
  assert.equal(provjeriObjavu(ispravnaObjava({ krajnjiRok: "2027-01-10" }), DANAS).error, undefined);
});

test("cijena mora biti broj veći od 0", () => {
  for (const cijena of ["0", "-10", "abc"]) {
    assert.ok(provjeriObjavu(ispravnaObjava({ ukupnaCijena: cijena }), DANAS).error);
  }
  assert.equal(provjeriObjavu(ispravnaObjava({ ukupnaCijena: "99.5" }), DANAS).error, undefined);
});

test("kapacitet mora biti cijeli broj, najmanje 2", () => {
  for (const broj of ["1", "0", "2.5", "abc"]) {
    assert.ok(provjeriObjavu(ispravnaObjava({ brojOsoba: broj }), DANAS).error);
  }
  assert.equal(provjeriObjavu(ispravnaObjava({ brojOsoba: "2" }), DANAS).podaci.preostalihMjesta, 1);
});

test("koordinate moraju postojati i biti u rasponu", () => {
  assert.ok(provjeriObjavu(ispravnaObjava({ latitude: "" }), DANAS).error);
  assert.ok(provjeriObjavu(ispravnaObjava({ latitude: "91" }), DANAS).error);
  assert.ok(provjeriObjavu(ispravnaObjava({ longitude: "-181" }), DANAS).error);
  assert.ok(provjeriObjavu(ispravnaObjava({ longitude: "abc" }), DANAS).error);
});

test("današnji datum je u hrvatskoj zoni", () => {
  // 23:30 UTC 31.12. je već 1.1. u Zagrebu
  assert.equal(danasnjiDatum(new Date("2026-12-31T23:30:00Z")), "2027-01-01");
});
