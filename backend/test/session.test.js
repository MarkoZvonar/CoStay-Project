import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { fileURLToPath } from "node:url";

const render = process.env.TEST_RENDER === "true";
Object.assign(process.env, {
  RENDER: String(render),
  SESSION_SECRET: "test-only",
  SUPABASE_URL: "https://test.invalid",
  SUPABASE_ANON_KEY: "test",
});
const { installSession } = await import("../src/config/session.js");
const app = express();
app.set("view engine", "ejs");
app.set("views", fileURLToPath(new URL("../../frontend/src/pages/", import.meta.url)));
app.use(express.json());
installSession(app);
for (const name of ["admin", "auth", "inbox", "discover", "search", "profile", "api", "pages"]) {
  app.use(name === "pages" ? "/" : "/" + name,
    (await import("../src/routes/" + name + ".js")).default);
}

const adminSections = ["korisnici", "prijave", "statistika"];
for (const [scenario, options, status, target] of [
  ["gost", null, 302, "/login"],
  ["bez profila", { missing: true }, 302, "/signup2"],
  ["običan korisnik", {}, 403],
  ["suspendirani administrator", { fields: { uloga: "admin", status_korisnickog_racuna: "suspendiran" } }, 403],
]) {
  test(`Administracija – ${scenario} nema pristup`, async t => {
    const s = await setup(t, options ?? {});
    if (options) await s.login();
    for (const path of ["/admin", ...adminSections.map(key => "/admin/" + key)]) {
      const res = await s.send("GET", path);
      assert.equal(res.status, status);
      if (target) assert.equal(res.headers.get("location"), target);
    }
    if (status === 403 && !options.fields) {
      const inbox = await s.send("GET", "/inbox");
      assert.equal(inbox.status, 200);
      assert.doesNotMatch(await inbox.text(), /href="\/admin"/);
    }
  });
}

test("Administracija – aktivni administrator i promjena uloge tijekom sesije", async t => {
  const fields = { uloga: "admin" };
  const s = await setup(t, { fields });
  await s.login();
  const inbox = await s.send("GET", "/inbox");
  assert.match(await inbox.text(), /href="\/admin"/);
  const entry = await s.send("GET", "/admin");
  assert.equal(entry.headers.get("location"), "/admin/korisnici");
  for (const key of adminSections) {
    const res = await s.send("GET", "/admin/" + key);
    assert.equal(res.status, 200);
    assert.match(res.headers.get("cache-control"), /no-store/);
    const html = await res.text();
    assert.ok(html.includes(`href="/admin/${key}" aria-current="page"`));
  }
  fields.uloga = "registrirani_korisnik";
  assert.equal((await s.send("GET", "/admin/korisnici")).status, 403);
});

const id = "11111111-1111-4111-8111-111111111111";
const user = { id, email: "test@example.org", email_confirmed_at: "2025-01-01" };
const profile = {
  id_korisnik: id, ime: "Ana", prezime: "Test", email: user.email,
  datum_rodenja: "1998-01-01", spol: "ženski", mjesto_stanovanja: "Zagreb",
  status_korisnickog_racuna: "aktivan", uloga: "registrirani_korisnik",
};
const actions = [
  ["POST", "/inbox/razgovori/" + id + "/poruke"],
  ["POST", "/inbox/razgovori"], ["GET", "/inbox/realtime-session"],
  ["GET", "/profile"], ["POST", "/api/posts"],
  ["GET", "/profile/troskovi"], ["POST", "/profile/troskovi/" + id + "/plati"],
  ["GET", "/inbox/razgovori/" + id + "/objava"],
  ["GET", "/inbox/razgovori/" + id + "/profil/" + id],
  ["POST", "/api/prijave"],
  ["POST", "/profile/edit/" + id],
  ["GET", "/profile/objave/" + id + "/odluka"],
  ["POST", "/profile/objave/" + id + "/odluka"],
  ...["discover", "search"].flatMap(area =>
    ["POST", "PATCH"].map(method => [method, "/" + area + "/pridruzi-se/" + id])),
];

async function setup(t, options = {}) {
  const server = app.listen(0, "127.0.0.1");
  t.after(() => server.close());
  await new Promise(resolve => server.once("listening", resolve));
  const localFetch = globalThis.fetch;
  let refreshes = 0;
  let cookie = "";
  // Samo Supabase je simuliran. HTTP zahtjevi aplikaciji idu na lokalni Express.
  t.mock.method(globalThis, "fetch", async (input, init) => {
    const req = new Request(input, init);
    const url = new URL(req.url);
    if (url.pathname === "/auth/v1/signup") return Response.json(user);
    if (url.pathname === "/auth/v1/recover") return Response.json({});
    if (url.pathname === "/auth/v1/token") {
      const refresh = url.searchParams.get("grant_type") === "refresh_token";
      if (refresh) refreshes++;
      if ((refresh && options.invalid) || options.badLogin) {
        return Response.json({ message: "Invalid credentials" }, { status: 400 });
      }
      return Response.json({
        user, access_token: refresh ? "new" : "old", refresh_token: "refresh",
        expires_in: 3600,
        expires_at: Math.floor(Date.now()/1000) + (options.expired && !refresh ? -5 : 3600),
        token_type: "bearer",
      });
    }
    assert.equal(req.headers.get("authorization"), options.expired ? "Bearer new" : "Bearer old");
    if (url.pathname === "/auth/v1/user") return Response.json(user);
    if (url.pathname === "/rest/v1/KORISNIK") {
      return Response.json(options.missing ? [] : [{ ...profile, ...options.fields }]);
    }
    if (options.db) return options.db.fetch(req, url);
    throw Error("Neočekivan upit " + url.pathname);
  });
  async function send(method, path, body, accept = "*/*") {
    return localFetch("http://127.0.0.1:" + server.address().port + path, {
      method, redirect: "manual", body: method === "GET" ? undefined : JSON.stringify(body),
      headers: { cookie, accept, "content-type": "application/json",
        "x-forwarded-proto": render ? "https" : "http" },
    });
  }
  async function login() {
    const res = await send("POST", "/auth/login", { email: user.email, password: "test" });
    assert.equal(res.status, options.badLogin ? 401 : 302);
    const header = res.headers.get("set-cookie");
    if (options.badLogin) return assert.equal(header, null);
    assert.match(header, /^app\.sid=.*HttpOnly.*SameSite=Lax/i);
    assert.equal(header.includes("Secure"), render);
    cookie = header.split(";")[0];
  }
  return { send, login, refreshes: () => refreshes };
}

// Simuliramo samo odgovore baze. Provjeru autora obavlja stvarni servis.
function requestDb(author = id) {
  const postId = "22222222-2222-4222-8222-222222222222";
  const post = { id_objava: postId, id_autor: author, preostalih_mjesta: 2 };
  const row = {
    id_zahtjev: "33333333-3333-4333-8333-333333333333",
    id_objava: postId, status_zahtjeva: "na_cekanju",
  };
  return {
    path: "/profile/zahtjevi/" + row.id_zahtjev,
    row,
    writes: 0,
    async fetch(req, url) {
      const filter = url.searchParams;
      if (url.pathname === "/rest/v1/OBJAVA") {
        assert.equal(req.method, "GET");
        assert.equal(filter.get("id_objava"), "eq." + postId);
        return Response.json(filter.get("select") === "preostalih_mjesta" ? post : [post]);
      }
      assert.equal(url.pathname, "/rest/v1/ZAHTJEV_ZA_PRIDRUZIVANJE");
      assert.equal(filter.get("id_zahtjev"), "eq." + row.id_zahtjev);
      if (req.method === "PATCH") {
        this.writes++;
        assert.equal(filter.get("id_objava"), "eq." + postId);
        assert.equal(filter.get("status_zahtjeva"), "eq.na_cekanju");
        row.status_zahtjeva = (await req.json()).status_zahtjeva;
      } else {
        assert.equal(req.method, "GET");
      }
      return Response.json([row]);
    },
  };
}

for (const status of ["prihvacen", "odbijen"]) {
  for (const [scenario, options, code, location] of [
    ["gost", {}, 302, "/login"],
    ["bez profila", { missing: true }, 302, "/signup2"],
    ["nepotpun profil", { fields: { ime: " " } }, 403],
    ["tuđa objava", { author: "drugi-autor" }, 403],
    ["nakon odjave", {}, 302, "/login"],
  ]) {
    test(`Zahtjev ${status} – ${scenario} ne može promijeniti status`, async t => {
      const db = requestDb(options.author);
      const s = await setup(t, { ...options, db });
      if (scenario !== "gost") await s.login();
      if (scenario === "nakon odjave") assert.equal((await s.send("POST", "/logout")).status, 303);
      const res = await s.send("PATCH", db.path, { status });
      assert.equal(res.status, code);
      if (location) assert.equal(res.headers.get("location"), location);
      assert.equal(db.writes, 0);
      assert.equal(db.row.status_zahtjeva, "na_cekanju");
    });
  }

  test(`Autor može postaviti status ${status} samo jednom nakon obnove tokena`, async t => {
    const db = requestDb();
    const s = await setup(t, { db, expired: true });
    await s.login();
    const res = await s.send("PATCH", db.path, { status });
    assert.equal(res.status, 200);
    assert.equal((await res.json()).zahtjev.status_zahtjeva, status);
    assert.equal(s.refreshes(), 1);
    const opposite = status === "prihvacen" ? "odbijen" : "prihvacen";
    assert.equal((await s.send("PATCH", db.path, { status: opposite })).status, 409);
    assert.equal(db.writes, 1);
    assert.equal(db.row.status_zahtjeva, status);
  });
}

async function denied(send, location) {
  for (const [method, path] of actions) {
    const res = await send(method, path, {});
    assert.equal(res.status, 302, path);
    assert.equal(res.headers.get("location"), location, path);
  }
}

test("A1 gost", async t => denied((await setup(t)).send, "/login"));
test("A2 profil ne postoji", async t => {
  const s = await setup(t, { missing: true });
  await s.login();
  await denied(s.send, "/signup2");
});
test("A3 nepotpun profil", async t => {
  const s = await setup(t, { fields: { ime: " " } });
  await s.login();
  for (const [method, path] of actions) assert.equal((await s.send(method, path, {})).status, 403);
});
test("A4 obnova i ponovna uporaba tokena", async t => {
  const s = await setup(t, { expired: true });
  await s.login();
  for (let i = 0; i < 2; i++) {
    const res = await s.send("GET", "/inbox/realtime-session");
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { accessToken: "new" });
  }
  assert.equal(s.refreshes(), 1);
});
test("A5 nevaljana obnova", async t => {
  const s = await setup(t, { expired: true, invalid: true });
  await s.login();
  const res = await s.send("GET", "/profile");
  assert.equal(res.status, 401);
  assert.match(res.headers.get("set-cookie"), /^app\.sid=;/);
  await denied(s.send, "/login");
});
test("A6 prijava i odjava, ponavljanje sa starim kolačićem", async t => {
  const s = await setup(t);
  await s.login();
  assert.equal((await s.send("GET", "/inbox/realtime-session")).status, 200);
  const res = await s.send("POST", "/logout");
  assert.equal(res.status, 303);
  const header = res.headers.get("set-cookie");
  assert.match(header, /^app\.sid=;/);
  assert.equal(header.includes("Secure"), render);
  await denied(s.send, "/login");
});
test("Odjava iz kartice vraća potvrdu tek nakon brisanja sesije", async t => {
  const s = await setup(t);
  await s.login();
  const page = await s.send("GET", "/inbox");
  assert.equal(page.status, 200);
  assert.match(page.headers.get("cache-control"), /no-store/);
  assert.match(await page.text(), /src="\/services\/session\.js"/);
  const res = await s.send("POST", "/logout", undefined, "application/json");
  assert.equal(res.status, 204);
  assert.match(res.headers.get("set-cookie"), /^app\.sid=;/);
  await denied(s.send, "/login");
});
test("A7 pogrešna lozinka", async t => {
  const s = await setup(t, { badLogin: true });
  await s.login();
  await denied(s.send, "/login");
});

test("Obavijesti o registraciji i oporavku računa", async t => {
  const s = await setup(t);
  for (const path of ["/signup1", "/auth/forgot-password"]) {
    const res = await s.send("POST", path, { email: user.email, password: "example-password" });
    assert.equal(res.status, 200);
    const html = await res.text();
    assert.match(html, /<h1>Provjeri e-poštu<\/h1>/);
    assert.match(html, /istom pregledniku/);
    assert.match(html, /href="\/login"/);
    assert.equal(html.includes("već imaš potvrđen račun"), path === "/signup1");
  }
});

test("Nevaljana adresa prikazuje povratak na registraciju", async t => {
  const s = await setup(t);
  const res = await s.send("POST", "/signup1", { email: "test" });
  assert.equal(res.status, 400);
  assert.match(await res.text(), /class="noticeAction" href="\/signup1"/);
});

test("Troškovi koriste prijavljeni račun, zbrajaju samo dug i ne prihvaćaju iznos od klijenta", async t => {
  let placeno = false;
  const db = {
    async fetch(req, url) {
      if (url.pathname === "/rest/v1/TROSKOVI") {
        assert.equal(url.searchParams.get("id_korisnik"), "eq." + id);
        assert.equal(url.searchParams.get("objava.status_objave"), "eq.dogovorena");
        return Response.json([
          { iznos: 33.34, status_placanja: placeno ? "podmiren" : "nepodmiren" },
          { iznos: 12.01, status_placanja: "nepodmiren" },
          { iznos: 90, status_placanja: "podmiren" },
        ]);
      }
      assert.equal(url.pathname, "/rest/v1/rpc/simuliraj_placanje");
      assert.deepEqual(await req.json(), { p_id_trosak: id });
      if (placeno) return Response.json(false);
      placeno = true;
      return Response.json(true);
    },
  };
  const s = await setup(t, { db });
  await s.login();
  const ukupno = async () => (await (await s.send("GET", "/profile/troskovi")).json()).ukupnoCenti;
  assert.equal(await ukupno(), 4535);
  assert.equal((await s.send("POST", "/profile/troskovi/krivo/plati", {})).status, 400);
  const plati = () => s.send("POST", "/profile/troskovi/" + id + "/plati", { iznos: 1, id_korisnik: "drugi" });
  assert.equal((await plati()).status, 200);
  assert.equal((await plati()).status, 409);
  assert.equal(await ukupno(), 1201);
});

test("Grupa prikazuje termin i objavu, a pristup ovisi o članstvu", async t => {
  const drugi = "22222222-2222-4222-8222-222222222222";
  const put = { check_in: "2027-07-01", check_out: "2027-07-04", lokacija: { ime_lokacije: "Zadar" } };
  const objava = { ...put, status_objave: "dogovorena", latitude: 44.12, longitude: 15.23 };
  const db = {
    async fetch(req, url) {
      const upit = url.searchParams;
      switch (url.pathname) {
        case "/rest/v1/SUGOVORNIK":
          if (upit.get("id_sugovornik") !== "eq." + id || upit.get("id_razgovor") === "eq." + drugi) {
            return Response.json([]);
          }
          return Response.json([{ id_razgovor: id, id_sugovornik: id }]);
        case "/rest/v1/RAZGOVOR":
          return Response.json([{ id_razgovor: id, id_objava: drugi, razgovor_tip: "grupni",
            sudionici: [{ id_sugovornik: id, korisnik: profile }], objava: put, zadnja: [] }]);
        case "/rest/v1/OBJAVA":
          assert.equal(upit.get("id_objava"), "eq." + drugi);
          assert.ok(upit.get("select").includes("autor:KORISNIK!id_autor(ime,prezime)"));
          assert.ok(upit.get("select").includes("latitude,longitude"));
          return Response.json([objava]);
        case "/rest/v1/KORISNIK_TAGOVI":
          assert.equal(upit.get("id_korisnik"), "eq." + id);
          return Response.json([{ id_tag: drugi, TAG: { ime_tag: "More" } }]);
        case "/rest/v1/RECENZIJA":
          assert.equal(upit.get("id_primatelj"), "eq." + id);
          return Response.json([{ ocjena: 4, komentar: "Sve po dogovoru." }]);
        case "/rest/v1/PORUKA":
          if (req.method === "POST") {
            assert.deepEqual(await req.json(), { id_razgovor: id, id_posiljatelj: id, poruka: "Bok" });
            return new Response(null, { status: 201 });
          }
          assert.equal(upit.get("id_razgovor"), "eq." + id);
          return Response.json([]);
        default: throw Error(url.pathname);
      }
    },
  };
  const s = await setup(t, { db });
  await s.login();
  const baza = "/inbox/razgovori/";
  const { razgovori } = await (await s.send("GET", "/inbox/razgovori")).json();
  assert.match(razgovori[0].naziv, /Zadar.*2027/);
  assert.deepEqual(await (await s.send("GET", baza + id + "/objava")).json(), objava);
  objava.status_objave = "otvorena";
  assert.deepEqual(await (await s.send("GET", baza + id + "/objava")).json(), { ...put, status_objave: "otvorena" });
  assert.equal((await s.send("GET", baza + id + "/profil/" + drugi)).status, 404);
  const clan = await (await s.send("GET", baza + id + "/profil/" + id)).json();
  assert.equal(clan.tagovi[0].ime_tag, "More");
  assert.equal(clan.prosjecnaOcjena, "4.00");
  assert.equal(clan.recenzije[0].komentar, "Sve po dogovoru.");
  assert.equal(clan.email, undefined);
  assert.equal((await s.send("GET", baza + id + "/poruke")).status, 200);
  assert.equal((await s.send("POST", baza + id + "/poruke", { sadrzaj: "Bok" })).status, 201);
  for (const putanja of ["/objava", "/profil/" + id, "/poruke"]) {
    assert.equal((await s.send("GET", baza + drugi + putanja)).status, 404);
  }
  assert.equal((await s.send("POST", baza + drugi + "/poruke", { sadrzaj: "Bok" })).status, 404);
});

test("Inbox – prijava poruke koristi stvarnog pošiljatelja i odbija vlastite i nedostupne poruke", async t => {
  const drugaOsoba = "22222222-2222-4222-8222-222222222222";
  const poruka = "33333333-3333-4333-8333-333333333333";
  const prijave = [];
  const db = {
    async fetch(req, url) {
      if (url.pathname === "/rest/v1/PORUKA") {
        const filter = url.searchParams.get("id_poruka");
        if (filter === "eq." + poruka) return Response.json([{ id_posiljatelj: drugaOsoba }]);
        if (filter === "eq." + id) return Response.json([{ id_posiljatelj: id }]);
        return Response.json([]); // Skriveno pravilima pristupa.
      }
      assert.equal(url.pathname, "/rest/v1/PRIJAVA_NEPRIMJERENOG_SADRZAJA");
      assert.equal(req.method, "POST");
      prijave.push(await req.json());
      return new Response(null, { status: 201 });
    },
  };
  const s = await setup(t, { db });
  await s.login();
  const prijavi = (cilj, razlog = "Spam") => s.send("POST", "/api/prijave", {
    tip_prijave: "poruka", id_prijavljenog_sadrzaja: cilj,
    id_prijavljenog_korisnika: id, razlog, opis: "  Reklama  ",
  });
  assert.equal((await prijavi(id)).status, 400);
  assert.equal((await prijavi(drugaOsoba)).status, 404);
  assert.equal((await prijavi(poruka, "")).status, 400);
  assert.equal((await prijavi(poruka)).status, 201);
  assert.deepEqual(prijave, [{
    id_autor_prijave: id, tip_prijave: "poruka", id_prijavljenog_sadrzaja: poruka,
    id_prijavljenog_korisnika: drugaOsoba, razlog: "Spam", opis: "Reklama",
  }]);
});

for (const dio of ["discover", "search"]) {
  test(dio + " povlači samo vlastiti aktivni zahtjev", async t => {
    const objava = "22222222-2222-4222-8222-222222222222";
    let status = "prihvacen";
    const db = {
      async fetch(req, url) {
        assert.equal(req.method, "PATCH");
        assert.equal(url.pathname, "/rest/v1/ZAHTJEV_ZA_PRIDRUZIVANJE");
        assert.equal(url.searchParams.get("id_podnositelja"), "eq." + id);
        assert.equal(url.searchParams.get("id_objava"), "eq." + objava);
        assert.equal(url.searchParams.get("status_zahtjeva"), "in.(na_cekanju,prihvacen)");
        assert.deepEqual(await req.json(), { status_zahtjeva: "povucen" });
        if (status === "povucen") return Response.json([]);
        status = "povucen";
        return Response.json([{ status_zahtjeva: status }]);
      },
    };
    const s = await setup(t, { db });
    await s.login();
    const povuci = () => s.send("PATCH", "/" + dio + "/pridruzi-se/" + objava, {});
    assert.equal((await povuci()).status, 200);
    assert.equal((await povuci()).status, 409);
  });

  test(dio + " traži novu suglasnost za aktualnu cijenu i kapacitet pri svakoj prijavi", async t => {
    const objava = {
      id_objava: id, id_autor: "drugi", status_objave: "otvorena",
      preostalih_mjesta: 4, ukupna_cijena: "1000.01", ukupni_kapacitet: 5,
      rok_prijave: new Date(Date.now() + 86400000).toISOString(),
    };
    let status;
    const upisi = [];
    const db = {
      async fetch(req, url) {
        if (url.pathname === "/rest/v1/OBJAVA") {
          assert.equal(url.searchParams.get("id_objava"), "eq." + id);
          return Response.json([objava]);
        }
        assert.equal(url.pathname, "/rest/v1/ZAHTJEV_ZA_PRIDRUZIVANJE");
        if (req.method === "GET") return Response.json(status ? [{ status_zahtjeva: status }] : []);
        upisi.push(req.method);
        status = "na_cekanju";
        return Response.json({ status_zahtjeva: status });
      },
    };
    const s = await setup(t, { db });
    await s.login();
    const posalji = podaci => s.send("POST", "/" + dio + "/pridruzi-se/" + id, podaci);
    const uvjeti = { ukupnoCenti: 100001, kapacitet: 5, prihvacamCijenu: true };
    for (const prihvacamCijenu of [undefined, false, "true"]) {
      assert.equal((await posalji({ ...uvjeti, prihvacamCijenu })).status, 400);
    }
    assert.equal((await posalji({ ...uvjeti, ukupnoCenti: 100000 })).status, 409);
    assert.equal((await posalji({ ...uvjeti, kapacitet: 4 })).status, 409);
    assert.deepEqual(upisi, []);
    assert.equal((await posalji(uvjeti)).status, 201);
    assert.equal((await posalji(uvjeti)).status, 409);
    status = "povucen";
    assert.equal((await posalji({})).status, 400);
    assert.deepEqual(upisi, ["POST"]);
    assert.equal((await posalji(uvjeti)).status, 200);
    assert.deepEqual(upisi, ["POST", "PATCH"]);
  });
}

// ---------------- Uređivanje vlastite objave ----------------
// Simulirana baza filtrira po autoru kao stvarni upit (eq.id_autor),
// a pravila uređivanja provodi stvarni servis.
function editDb({ author = id, active = false } = {}) {
  const postId = "44444444-4444-4444-8444-444444444444";
  const post = {
    id_objava: postId, id_autor: author,
    check_in: "2027-01-10", check_out: "2027-01-15",
    rok_prijave: "2027-01-05T00:00:00+00:00",
    ukupna_cijena: 500, ukupni_kapacitet: 4, preostalih_mjesta: 3,
    opis: "Putovanje u Split", booking_url: null, status_objave: "otvorena",
    id_lokacije: { ime_lokacije: "Split", ime_drzave: "Hrvatska" },
    OBJAVA_SLIKA: [], OBJAVA_TAG: [],
  };
  return {
    path: "/profile/edit/" + postId,
    post,
    writes: [],
    async fetch(req, url) {
      const filter = url.searchParams;
      if (url.pathname === "/rest/v1/OBJAVA") {
        assert.equal(filter.get("id_objava"), "eq." + postId);
        const vlastita = filter.get("id_autor") === "eq." + post.id_autor;
        if (req.method === "PATCH") {
          assert.ok(vlastita, "izmjena mora biti ograničena na autora");
          this.writes.push(await req.json());
          return Response.json([{ id_objava: postId }]);
        }
        return Response.json(vlastita ? [post] : []);
      }
      assert.equal(url.pathname, "/rest/v1/ZAHTJEV_ZA_PRIDRUZIVANJE");
      assert.equal(filter.get("status_zahtjeva"), "in.(na_cekanju,prihvacen)");
      return Response.json(active ? [{ id_zahtjev: id }] : []);
    },
  };
}

// Obrazac koji odgovara postojećoj objavi; izmjene se zadaju po testu
function editForm(izmjene = {}) {
  return {
    datumDolaska: "2027-01-10", datumOdlaska: "2027-01-15", krajnjiRok: "2027-01-05",
    ukupnaCijena: "500", brojOsoba: "4", opis: "Putovanje u Split",
    vanjskiOglas: "", odabraniTagovi: "[]", uklonjeneSlike: "[]",
    ...izmjene,
  };
}

test("Uređivanje – tuđi račun ne može mijenjati objavu", async t => {
  const db = editDb({ author: "55555555-5555-4555-8555-555555555555" });
  const s = await setup(t, { db });
  await s.login();
  const res = await s.send("POST", db.path, editForm({ opis: "Tuđa izmjena opisa" }));
  assert.equal(res.status, 404);
  assert.equal((await res.json()).uspjeh, false);
  assert.deepEqual(db.writes, []);
});

test("Uređivanje – autor mijenja dopuštena polja, lokacija i autor ostaju isti", async t => {
  const db = editDb();
  const s = await setup(t, { db });
  await s.login();
  const res = await s.send("POST", db.path, editForm({
    opis: "Novi opis putovanja", ukupnaCijena: "600", brojOsoba: "5",
    datumOdlaska: "2027-01-16", krajnjiRok: "2027-01-07",
    // Polja koja se ne smiju mijenjati, čak ni ako ih netko pošalje
    id_lokacije: "66666666-6666-4666-8666-666666666666", id_autor: "drugi", lokacija: "Zagreb",
  }));
  assert.equal(res.status, 200);
  assert.equal(db.writes.length, 1);
  assert.deepEqual(db.writes[0], {
    opis: "Novi opis putovanja", booking_url: null, rok_prijave: "2027-01-07",
    check_in: "2027-01-10", check_out: "2027-01-16", ukupna_cijena: 600,
    ukupni_kapacitet: 5, preostalih_mjesta: 4,
  });
});

test("Uređivanje – neispravni datumi i kapacitet se odbijaju", async t => {
  const db = editDb();
  const s = await setup(t, { db });
  await s.login();
  for (const izmjene of [
    { datumOdlaska: "2027-01-10" },                       // odlazak na dan dolaska
    { krajnjiRok: "2027-01-10" },                         // rok na dan dolaska
    { datumDolaska: "2020-01-01", krajnjiRok: "2019-12-01" }, // dolazak u prošlosti
    { datumDolaska: "2027-02-30" },                       // nepostojeći datum
    { brojOsoba: "1" },
    { brojOsoba: "2.5" },
  ]) {
    const res = await s.send("POST", db.path, editForm(izmjene));
    assert.equal(res.status, 400, JSON.stringify(izmjene));
  }
  assert.deepEqual(db.writes, []);
});

test("Uređivanje – s aktivnim zahtjevima mijenja se samo opis, poveznica i produljenje roka", async t => {
  const db = editDb({ active: true });
  const s = await setup(t, { db });
  await s.login();
  for (const izmjene of [
    { ukupnaCijena: "600" },
    { brojOsoba: "5" },
    { datumDolaska: "2027-01-11" },
    { datumOdlaska: "2027-01-16" },
    { krajnjiRok: "2027-01-04" },                         // skraćivanje roka
  ]) {
    const res = await s.send("POST", db.path, editForm(izmjene));
    assert.equal(res.status, 400, JSON.stringify(izmjene));
  }
  assert.deepEqual(db.writes, []);

  const res = await s.send("POST", db.path, editForm({
    opis: "Ažurirani opis", vanjskiOglas: "https://www.booking.com/hotel", krajnjiRok: "2027-01-08",
  }));
  assert.equal(res.status, 200);
  assert.deepEqual(db.writes, [{
    opis: "Ažurirani opis", booking_url: "https://www.booking.com/hotel", rok_prijave: "2027-01-08",
  }]);
});

test("Uređivanje – slobodno upisane oznake stvaraju se u bazi i dodaju objavi", async t => {
  const db = editDb();
  const postojeci = { id_tag: "88888888-8888-4888-8888-888888888888", ime_tag: "Plaža" };
  const novi = "99999999-9999-4999-8999-999999999999";
  const osnovni = db.fetch;
  db.rpcCalls = [];
  db.tagLinks = [];
  db.fetch = async function (req, url) {
    if (url.pathname === "/rest/v1/TAG") {
      const ilike = url.searchParams.get("ime_tag");
      if (ilike) {
        const naziv = ilike.replace(/^ilike\./, "");
        return Response.json(naziv.toLowerCase() === "plaža" ? [postojeci] : []);
      }
      // Provjera postoje li odabrani tagovi
      return Response.json([postojeci, { id_tag: novi }]);
    }
    if (url.pathname === "/rest/v1/rpc/dohvati_ili_stvori_tag") {
      this.rpcCalls.push(await req.json());
      return Response.json(novi);
    }
    if (url.pathname === "/rest/v1/OBJAVA_TAG") {
      assert.equal(req.method, "POST");
      this.tagLinks.push(...[].concat(await req.json()));
      return new Response(null, { status: 201 });
    }
    return osnovni.call(this, req, url);
  };
  const s = await setup(t, { db });
  await s.login();

  // Neispravan naziv odbija se prije bilo kakvog upisa
  let res = await s.send("POST", db.path, editForm({ noviTagovi: JSON.stringify(["<script>"]) }));
  assert.equal(res.status, 400);
  assert.deepEqual(db.rpcCalls, []);
  assert.deepEqual(db.writes, []);

  res = await s.send("POST", db.path, editForm({
    noviTagovi: JSON.stringify(["History", "history", "  plaža "]),
  }));
  assert.equal(res.status, 200);
  // Postojeća oznaka se ne stvara ponovno, a duplikat po velikim slovima se zanemaruje
  assert.deepEqual(db.rpcCalls, [{ p_ime: "History" }]);
  assert.deepEqual(
    db.tagLinks.map(v => v.id_tag).sort(),
    [postojeci.id_tag, novi].sort(),
  );
});

// ---------------- Odluka o putovanju ----------------
function decisionDb({ author = id, rpcError = null } = {}) {
  const postId = "77777777-7777-4777-8777-777777777777";
  return {
    path: "/profile/objave/" + postId + "/odluka",
    postId,
    rpcCalls: [],
    async fetch(req, url) {
      if (url.pathname === "/rest/v1/rpc/odluci_o_putovanju") {
        assert.equal(req.method, "POST");
        this.rpcCalls.push(await req.json());
        if (rpcError) return Response.json(rpcError, { status: 400 });
        return Response.json("dogovorena");
      }
      if (url.pathname === "/rest/v1/OBJAVA") {
        return Response.json([{
          id_objava: postId, id_autor: author, ukupna_cijena: 500,
          ukupni_kapacitet: 4, status_objave: "otvorena",
        }]);
      }
      assert.equal(url.pathname, "/rest/v1/ZAHTJEV_ZA_PRIDRUZIVANJE");
      return Response.json([{ status_zahtjeva: "prihvacen" }, { status_zahtjeva: "na_cekanju" }]);
    },
  };
}

test("Odluka – tuđi račun ne vidi pregled niti može odlučiti", async t => {
  const db = decisionDb({
    author: "55555555-5555-4555-8555-555555555555",
    // Baza odbija tuđi poziv (provjera auth.uid() u odluci_o_putovanju)
    rpcError: { code: "CS403", message: "Nemate pravo odlučivati o ovom putovanju." },
  });
  const s = await setup(t, { db });
  await s.login();
  assert.equal((await s.send("GET", db.path)).status, 404);
  for (const odluka of ["nastavi", "otkazi"]) {
    const res = await s.send("POST", db.path, { odluka });
    assert.equal(res.status, 403);
    assert.equal((await res.json()).poruka, "Nemate pravo odlučivati o ovom putovanju.");
  }
});

test("Odluka – autor vidi novu raspodjelu i potvrđuje putovanje", async t => {
  const db = decisionDb();
  const s = await setup(t, { db });
  await s.login();

  const pregled = await s.send("GET", db.path);
  assert.equal(pregled.status, 200);
  assert.match(pregled.headers.get("cache-control"), /no-store/);
  assert.deepEqual(await pregled.json(), {
    uspjeh: true, status: "otvorena", mozeOdluciti: true,
    ukupnoCenti: 50000, kapacitet: 4, brojSudionika: 2, brojNaCekanju: 1,
  });

  // Neispravan zahtjev ne dolazi do baze
  assert.equal((await s.send("POST", db.path, { odluka: "obrisi" })).status, 400);
  assert.equal((await s.send("POST", "/profile/objave/nije-uuid/odluka", { odluka: "nastavi" })).status, 400);
  assert.deepEqual(db.rpcCalls, []);

  const res = await s.send("POST", db.path, { odluka: "nastavi" });
  assert.equal(res.status, 200);
  assert.equal((await res.json()).status, "dogovorena");
  assert.deepEqual(db.rpcCalls, [{ p_id_objava: db.postId, p_odluka: "nastavi" }]);
});

test("Odluka – već odlučeno putovanje vraća sukob", async t => {
  const db = decisionDb({ rpcError: { code: "CS409", message: "O ovom putovanju je već donesena odluka." } });
  const s = await setup(t, { db });
  await s.login();
  const res = await s.send("POST", db.path, { odluka: "otkazi" });
  assert.equal(res.status, 409);
});
