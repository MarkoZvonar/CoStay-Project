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
for (const name of ["auth", "inbox", "discover", "search", "profile", "api", "pages"]) {
  app.use(name === "pages" ? "/" : "/" + name,
    (await import("../src/routes/" + name + ".js")).default);
}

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
