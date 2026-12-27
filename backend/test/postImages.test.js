import { test } from "node:test";
import assert from "node:assert/strict";
import { provjeriNoveSlike } from "../src/services/postService.js";

// Prvi bajtovi pravih datoteka pojedinog formata
const POTPISI = {
  "image/jpeg": Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]),
  "image/png": Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]),
  "image/webp": Buffer.concat([
    Buffer.from("RIFF"),
    Buffer.from([0, 0, 0, 0]),
    Buffer.from("WEBP"),
  ]),
};

function slika(izmjene = {}) {
  const mimetype = izmjene.mimetype ?? "image/jpeg";
  return {
    mimetype,
    size: 1024,
    buffer: POTPISI[mimetype] ?? Buffer.alloc(12),
    ...izmjene,
  };
}

test("fotografije: ispravne fotografije prolaze", () => {
  assert.equal(provjeriNoveSlike([]), null);
  assert.equal(
    provjeriNoveSlike([slika(), slika({ mimetype: "image/png" })]),
    null,
  );
  assert.equal(provjeriNoveSlike([slika({ mimetype: "image/webp" })], 9), null);
});

test("fotografije: najviše 10 ukupno, uključujući postojeće", () => {
  assert.ok(provjeriNoveSlike(Array.from({ length: 11 }, () => slika())));
  assert.ok(provjeriNoveSlike([slika(), slika()], 9));
});

test("fotografije: nedopušten format, prazna i prevelika datoteka", () => {
  assert.ok(provjeriNoveSlike([slika({ mimetype: "image/gif" })]));
  assert.ok(provjeriNoveSlike([slika({ size: 0 })]));
  assert.ok(provjeriNoveSlike([slika({ size: 4 * 1024 * 1024 + 1 })]));
  assert.equal(provjeriNoveSlike([slika({ size: 4 * 1024 * 1024 })]), null);
});

test("fotografije: sadržaj mora odgovarati formatu", () => {
  // Tekstna datoteka preimenovana u .jpg
  assert.ok(
    provjeriNoveSlike([slika({ buffer: Buffer.from("<html>nije slika</html>") })]),
  );
  // PNG sadržaj poslan kao JPEG
  assert.ok(provjeriNoveSlike([slika({ buffer: POTPISI["image/png"] })]));
  // Bez sadržaja
  assert.ok(provjeriNoveSlike([slika({ buffer: undefined })]));
});
