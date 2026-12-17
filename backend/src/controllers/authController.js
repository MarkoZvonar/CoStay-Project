import { notice } from "../utils/notice.js";
import { clearSessionCookie } from "../config/cookie.js";
import "../config/env.js";
import { createAuthClient } from "../config/supabase.js";
import { createOAuthClient } from "../config/oauthClient.js";
import { randomBytes, timingSafeEqual } from "node:crypto";

const BASE_URL = process.env.BASE_URL || "http://localhost:3000";

// sprema express sesiju
const saveSession = (req) =>
  new Promise((resolve, reject) => {
    req.session.save((error) => {
      if (error) return reject(error);
      resolve();
    });
  });

// stvara novu sesiju sa novim ID-om
const regenerateSession = (req) =>
  new Promise((resolve, reject) => {
    req.session.regenerate((error) => {
      if (error) return reject(error);
      resolve();
    });
  });

// pokreće Google/Github prijavu
async function startOAuth(provider, req, res, next) {
  try {
    res.set("Cache-Control", "no-store"); // kaže pregledniku da ne prema odgovor(res) u cache
    // Za promjenu računa korisnik se prvo treba odjaviti.
    if (req.session.user?.id) {
      return res.redirect("/");
    }
    // Nova Express sesija za novi pokušaj prijave.
    await regenerateSession(req);
    req.session.oauthStartedAt = Date.now(); // vrijeme je bitno jer u authCallback gledamo je li prošlo 10 minuta
    const authClient = createOAuthClient(req); // šaljemo req jer createOAuthClient koristi req.session za pohranu privremenih podataka
    const { data, error } = await authClient.auth.signInWithOAuth({
      provider,
      options: {
        redirectTo: new URL("/auth/callback", BASE_URL).href,
        skipBrowserRedirect: true, // Supabase biblioteka neće sama preusmjeriti preglednik, nego dobimo URL i koristimo (data.url)
      },
    });
    if (error || !data?.url) {
      delete req.session.oauthStorage;
      delete req.session.oauthStartedAt;
      await saveSession(req);
      return notice(res, 503, "Prijavu trenutačno nije moguće pokrenuti. Pokušaj ponovno.", "/login");
    }
    // PKCE podatke moramo spremiti PRIJE odlaska na Google/GitHub.
    await saveSession(req);
    return res.redirect(data.url); // šaljemo korisnika na vanjsku prijavu (Google/GitHub)
  } catch (error) {
    next(error);
  }
}

// pozivaju startOAuth s odgovarajućim providerom
export const googleLogin = (req, res, next) =>
  startOAuth("google", req, res, next);
export const githubLogin = (req, res, next) =>
  startOAuth("github", req, res, next);

// dovršava OAuth prijavu nakon povratka s Google/GitHub
export const authCallback = async (req, res, next) => {
  try {
    res.set("Cache-Control", "no-store"); // kaže pregledniku da ne prema odgovor(res) u cache
    res.set("Referrer-Policy", "no-referrer"); // sprječava slanje adrese ove stranice u HTTP zaglavlju Referer prilikom odlaska na drugu
    if (req.session.user?.id) {
      return res.redirect("/");
    }
    const code = typeof req.query.code === "string" ? req.query.code : ""; // kod iz URL-a koji je poslao Google/GitHub, privremeni autorizacijski kod koji se razmjenjuje za sesiju
    const startedAt = req.session.oauthStartedAt;
    const elapsed = Date.now() - startedAt;
    const validAttempt =
      Number.isFinite(startedAt) &&
      elapsed >= 0 &&
      elapsed <= 10 * 60 * 1000 &&
      req.session.oauthStorage;
    if (req.query.error || !code || !validAttempt) {
      delete req.session.oauthStorage;
      delete req.session.oauthStartedAt;
      await saveSession(req);
      return notice(res, 400, "Prijava je otkazana, istekla ili nije pokrenuta u ovom pregledniku.", "/login");
    }
    // Preuzimamo PKCE podatke i uklanjamo ih iz Express sesije.
    const oauthStorage = req.session.oauthStorage;
    delete req.session.oauthStorage;
    delete req.session.oauthStartedAt;
    await saveSession(req);
    // Razmjena koristi samo podatke ovog pokušaja prijave.
    const authClient = createOAuthClient({
      session: { oauthStorage }, // ponovo stvaramo klijent ali mu sada šaljemo PKCE podatke
    });
    const { data, error } = await authClient.auth.exchangeCodeForSession(code); // razmjena code za session (access token, refresh token, user)
    if (error || !data?.session || !data?.user) {
      const temporaryError =
        error && (!error.status || error.status >= 500 || error.status === 429);
      return notice(res, temporaryError ? 503 : 401, "Prijavu nije moguće dovršiti.", "/login");
    }
    const { user, session: authSession } = data;
    if (!user.email || !user.email_confirmed_at) {
      return notice(res, 403, "Za prijavu je potrebna potvrđena adresa.", "/login");
    }
    // Nakon uspješne autentifikacije mijenjamo ID Express sesije.
    await regenerateSession(req);
    // nakon stvorene nove sesije spremamo podatke o korisniku i tokenima
    req.session.user = {
      id: user.id,
      email: user.email,
      provider: user.app_metadata?.provider,
      name:
        user.user_metadata?.full_name || user.user_metadata?.name || user.email,
      picture: user.user_metadata?.avatar_url || "",
    };
    req.session.accessToken = authSession.access_token;
    req.session.refreshToken = authSession.refresh_token;
    req.session.accessTokenExpiresAt = authSession.expires_at;
    // spremamo sesiju
    await saveSession(req);
    // Postojeća početna ruta odlučuje: signup2 ili discover.
    return res.redirect(303, "/"); // vracamo ga na početnu rutu koja provjerava postoji li profil i preusmjerava na /signup2 ili /discover
  } catch (error) {
    next(error);
  }
};

// prijavljuje korisnika emailom i lozinkom
export const emailLogin = async (req, res, next) => {
  const email = typeof req.body.email === "string" ? req.body.email.trim() : "";
  // Lozinku ne trimamo jer razmaci mogu biti njezin dio.
  const password = req.body.password;
  if (
    !email ||
    email.length > 320 ||
    typeof password !== "string" ||
    !password ||
    password.length > 128
  ) {
    return notice(res, 400, "Unesi adresu e-pošte i lozinku.", "/login");
  }
  try {
    // Zaseban klijent za ovaj pokušaj prijave.
    const authClient = createAuthClient();
    const { data, error } = await authClient.auth.signInWithPassword({
      email,
      password,
    });
    if (error) {
      if (!error.status || error.status >= 500) {
        return notice(res, 503, "Prijava trenutačno nije dostupna. Pokušaj ponovno.", "/login");
      }
      return notice(res, 401, "Provjeri adresu e-pošte i lozinku te je li adresa potvrđena.", "/login", { title: "Prijava nije uspjela", showRecovery: true });
    }
    if (!data.user || !data.session) {
      return notice(res, 401, "Prijava nije dovršena.", "/login");
    }
    await regenerateSession(req);
    // Spremamo potvrđeni identitet, ne lozinku.
    req.session.user = {
      id: data.user.id,
      email: data.user.email,
      provider: "email",
      name: data.user.user_metadata?.full_name || "",
      picture: data.user.user_metadata?.avatar_url || "",
    };
    req.session.accessToken = data.session.access_token;
    req.session.refreshToken = data.session.refresh_token;
    req.session.accessTokenExpiresAt = data.session.expires_at;
    await saveSession(req);
    // Početna ruta provjerava postoji li CoStay profil.
    return res.redirect("/");
  } catch (error) {
    next(error);
  }
};

// šalje zahtjev za oporavak lozinke
export const forgotPassword = async (req, res, next) => {
  const email = typeof req.body.email === "string" ? req.body.email.trim() : "";
  if (email.length > 320 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return notice(res, 400, "Unesi ispravnu adresu.", "/forgot-password");
  }
  try {
    res.set("Cache-Control", "no-store");
    // Odvojeno od privremenih podataka Google/GitHub prijave.
    const recoveryRequest = {
      startedAt: Date.now(),
      oauthStorage: {},
    };
    const authClient = createOAuthClient({
      session: recoveryRequest,
    });
    const { error } = await authClient.auth.resetPasswordForEmail(email, {
      redirectTo: new URL("/auth/recovery-callback", BASE_URL).href,
    });
    if (error) {
      // Ne ispisujemo email, tokene ili sadržaj poveznice.
      console.error("Oporavak lozinke — kod:", error.code || "UNKNOWN");
      if (error.status === 429) {
        return notice(res, 429, "Previše pokušaja. Pričekaj prije ponovnog slanja zahtjeva.", "/forgot-password");
      }
      if (!error.status || error.status >= 500) {
        return notice(res, 503, "Slanje trenutačno nije dostupno. Pokušaj ponovno kasnije.", "/forgot-password");
      }
      // Za ostale odgovore ne otkrivamo postoji li račun.
    } else {
      // Čuvamo PKCE podatke potrebne pri povratku iz emaila.
      req.session.recoveryRequest = recoveryRequest;
      await saveSession(req);
    }
    return notice(res, 200,
      "Ako je za ovu adresu moguć oporavak računa, stići će ti poveznica za novu lozinku. Otvori je u istom pregledniku iz kojeg je poslan zahtjev.",
      "/login", {
        title: "Provjeri e-poštu",
        detail: "Ako poruka ne stigne za nekoliko minuta, provjeri mapu neželjene pošte.",
      },
    );
  } catch (error) {
    next(error);
  }
};

// obrađuje povratak iz emaila za oporavak lozinke
export const recoveryCallback = async (req, res, next) => {
  try {
    res.set("Cache-Control", "no-store");
    res.set("Referrer-Policy", "no-referrer");
    const code = typeof req.query.code === "string" ? req.query.code : "";
    const recoveryRequest = req.session.recoveryRequest;
    const startedAt = recoveryRequest?.startedAt;
    const elapsed = Date.now() - startedAt;
    const validRequest =
      Number.isFinite(startedAt) &&
      elapsed >= 0 &&
      elapsed <= 30 * 60 * 1000 &&
      recoveryRequest?.oauthStorage;
    if (req.query.error || !code || !validRequest) {
      return notice(res, 400, "Poveznica nije valjana, pokušaj je istekao ili je otvoren u drugom pregledniku.", "/forgot-password", { title: "Oporavak lozinke" });
    }
    // Pokušaj oporavka trošimo prije razmjene koda.
    delete req.session.recoveryRequest;
    await saveSession(req);
    const authClient = createOAuthClient({
      session: recoveryRequest,
    });
    const { data, error } = await authClient.auth.exchangeCodeForSession(code);
    if (
      error ||
      !data?.session ||
      !data?.user ||
      data.redirectType !== "recovery"
    ) {
      const unavailable =
        error && (!error.status || error.status >= 500 || error.status === 429);
      return notice(res, unavailable ? 503 : 400, "Oporavak nije moguće potvrditi.", "/forgot-password", { title: "Oporavak lozinke" });
    }
    const tokenExpiresAt = data.session.expires_at;
    if (
      !Number.isFinite(tokenExpiresAt) ||
      tokenExpiresAt * 1000 <= Date.now()
    ) {
      return notice(res, 400, "Poveznica je istekla.", "/forgot-password", { title: "Oporavak lozinke" });
    }
    // Nova Express sesija: ne prenosimo eventualnu staru prijavu.
    await regenerateSession(req);
    req.session.passwordRecovery = {
      userId: data.user.id,
      accessToken: data.session.access_token,
      refreshToken: data.session.refresh_token,
      expiresAt: Math.min(Date.now() + 15 * 60 * 1000, tokenExpiresAt * 1000),
      formToken: randomBytes(32).toString("hex"),
    };
    await saveSession(req);
    // Uklanjamo autorizacijski kod iz adrese preusmjeravanjem.
    return res.redirect(303, "/auth/reset-password");
  } catch (error) {
    next(error);
  }
};

// prikazuje obrazac za postavljanje nove lozinke
export const showResetPassword = (req, res) => {
  res.set("Cache-Control", "no-store");
  res.set("Referrer-Policy", "no-referrer");
  const recovery = req.session.passwordRecovery;
  if (
    !recovery?.userId ||
    !recovery.accessToken ||
    !recovery.formToken ||
    !Number.isFinite(recovery.expiresAt) ||
    recovery.expiresAt <= Date.now()
  ) {
    return notice(res, 401, "Za postavljanje lozinke potrebna je valjana poveznica iz emaila.", "/forgot-password", { title: "Oporavak lozinke" });
  }
  return res.render("reset-password", {
    formToken: recovery.formToken,
  });
};
// Sprječava paralelno slanje istog obrasca u jednom Node procesu.
const passwordUpdatesInProgress = new Set();

// provjerava zahtjev i mijenja lozinku
export const resetPassword = async (req, res, next) => {
  res.set("Cache-Control", "no-store");
  const recovery = req.session.passwordRecovery;
  if (
    !recovery?.userId ||
    !recovery.accessToken ||
    !recovery.refreshToken ||
    !Number.isFinite(recovery.expiresAt) ||
    recovery.expiresAt <= Date.now()
  ) {
    return notice(res, 401, "Oporavak je istekao.", "/forgot-password", { title: "Oporavak lozinke" });
  }
  const receivedToken = req.body?.recoveryFormToken;
  const validTokenFormat = (value) =>
    typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
  if (
    !validTokenFormat(receivedToken) ||
    !validTokenFormat(recovery.formToken) ||
    !timingSafeEqual(
      Buffer.from(receivedToken, "hex"),
      Buffer.from(recovery.formToken, "hex"),
    )
  ) {
    return notice(res, 403, "Zahtjev nije potvrđen. Osvježi obrazac i pokušaj ponovno.", "/auth/reset-password");
  }
  const password = req.body?.password;
  const passwordConfirm = req.body?.passwordConfirm;
  // Lozinke ne trimamo i ne spremamo u Express sesiju.
  if (
    typeof password !== "string" ||
    password.length < 12 ||
    password.length > 128
  ) {
    return notice(res, 400, "Lozinka mora imati između 12 i 128 znakova. Vrati se na obrazac.", "/auth/reset-password");
  }

  if (typeof passwordConfirm !== "string" || password !== passwordConfirm) {
    return notice(res, 400, "Lozinke se ne podudaraju. Vrati se na obrazac.", "/auth/reset-password");
  }
  const sessionId = req.sessionID;
  if (passwordUpdatesInProgress.has(sessionId)) {
    return notice(res, 409, "Promjena lozinke već je u tijeku. Pričekaj.", "/auth/reset-password");
  }
  passwordUpdatesInProgress.add(sessionId);
  try {
    const authClient = createAuthClient();
    // Prije promjene ponovno potvrđujemo identitet tokenom.
    const {
      data: { user },
      error: userError,
    } = await authClient.auth.getUser(recovery.accessToken);
    if (userError) {
      const unavailable =
        !userError.status ||
        userError.status >= 500 ||
        userError.status === 429;
      return notice(res, unavailable ? 503 : 401, unavailable
            ? "Provjera trenutačno nije dostupna. Pokušaj ponovno."
            : "Oporavak više nije valjan. Zatraži novu poveznicu.", "/auth/reset-password");
    }
    if (!user || user.id !== recovery.userId) {
      return notice(res, 401, "Identitet za oporavak nije potvrđen.", "/forgot-password", { title: "Oporavak lozinke" });
    }
    // Sesiju postavljamo samo na ovaj zasebni Supabase klijent.
    const { error: sessionError } = await authClient.auth.setSession({
      access_token: recovery.accessToken,
      refresh_token: recovery.refreshToken,
    });
    if (sessionError) {
      return notice(res, 401, "Sesiju oporavka nije moguće pripremiti. Zatraži novu poveznicu.", "/forgot-password", { title: "Oporavak lozinke" });
    }
    const { data, error } = await authClient.auth.updateUser({
      password,
    });
    if (error) {
      console.error("Promjena lozinke — kod:", error.code || "UNKNOWN");
      const unavailable =
        !error.status || error.status >= 500 || error.status === 429;
      return notice(res, unavailable ? 503 : 400, unavailable
            ? "Promjena trenutačno nije dostupna. Pokušaj ponovno kasnije."
            : "Lozinka nije promijenjena. Odaberi novu lozinku koja zadovoljava pravila računa.", "/auth/reset-password");
    }
    if (!data.user || data.user.id !== recovery.userId) {
      return notice(res, 500, "Rezultat promjene nije moguće potvrditi. Pokušaj se prijaviti.", "/login");
    }
    // Lozinka je promijenjena; uklanjamo lokalnu sesiju oporavka.
    return req.session.destroy((destroyError) => {
      passwordUpdatesInProgress.delete(sessionId);
      clearSessionCookie(res);
      if (destroyError) {
        console.error("Brisanje sesije oporavka nije uspjelo.");
        return notice(res, 500, "Lozinka je promijenjena, ali završetak sesije nije uspio.", "/login");
      }
      return notice(res, 200, "Sada se možeš prijaviti novom lozinkom.", "/login", { title: "Lozinka je promijenjena" });
    });
  } catch (error) {
    next(error);
  } finally {
    passwordUpdatesInProgress.delete(sessionId);
  }
};
