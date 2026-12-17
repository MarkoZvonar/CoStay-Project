import { notice } from "../utils/notice.js";
import { clearSessionCookie } from "../config/cookie.js";
import { refreshTokens } from "../services/refreshTokens.js";

// Red zahtjeva za svaku sesiju.
// Namijenjeno trenutačnoj aplikaciji s jednim Node procesom.
const sessionQueues = new Map();
// Mora biti postavljeno PRIJE express-session middlewarea.
// Express-session zatim omota ovu funkciju i prije njezina
// poziva dovršava automatsko spremanje sesije.
export function trackSessionResponseEnd(req, res, next) {
  const originalEnd = res.end;

  res.end = function (...args) {
    try {
      return originalEnd.apply(this, args);
    } finally {
      // Poziva se i kada ruta završi odgovor nakon prekida veze.
      req.releaseSessionQueue?.();
    }
  };

  next();
}
export async function refreshSession(req, res, next) {
  if (!req.session.user?.id) {
    return next();
  }
  const sessionId = req.sessionID;
  const previous = sessionQueues.get(sessionId) || Promise.resolve();
  let release;
  const current = new Promise((resolve) => {
    release = resolve;
  });
  sessionQueues.set(sessionId, current);
  // Čekamo da prethodni zahtjev iste sesije završi.
  await previous;
  let released = false;
  function finish() {
    if (released) return;
    released = true;
    if (sessionQueues.get(sessionId) === current) {
      sessionQueues.delete(sessionId);
    }
    release();
  }
  // Funkcija finish već ima zaštitu od višestrukog pozivanja.
  req.releaseSessionQueue = finish;
  res.once("finish", finish);
  // Zahtjev je prekinut dok je čekao svoj red.
  // Još nismo pokrenuli obradu niti promijenili sesiju.
  if (res.destroyed) {
    req.session = null;
    finish();
    return;
  }
  // Ponovno čitamo sesiju jer je prethodni zahtjev
  // možda spremio nove tokene ili odjavio korisnika.
  req.sessionStore.get(sessionId, async (storeError, storedSession) => {
    if (storeError) {
      // Ne dopuštamo da ovaj zahtjev spremi staru kopiju sesije.
      // Uz postojeću zadanu postavku unset: "keep",
      // spremljena sesija ostaje sačuvana.
      req.session = null;

      return notice(res, 503, "Sesiju trenutačno nije moguće učitati. Pokušaj ponovno.");
    }

    if (!storedSession) {
      // Sesija je uklonjena ili je istekla.
      req.session = null;

      return notice(res, 401, "Sesija više nije dostupna.", "/login");
    }

    try {
      // Obnavljamo Express Session objekt iz aktualnih podataka.
      // Ne dodjeljujemo običan objekt izravno u req.session.
      req.sessionStore.createSession(req, storedSession);
    } catch (error) {
      req.session = null;
      return next(error);
    }

    // Odjava mora raditi i kada Supabase nije dostupan.
    if (req.path === "/logout" || !req.session.user?.id) {
      return next();
    }
    const expiresAt = req.session.accessTokenExpiresAt;
    const now = Math.floor(Date.now() / 1000);

    // Token vrijedi još više od jedne minute.
    if (
      req.session.accessToken &&
      Number.isFinite(expiresAt) &&
      expiresAt > now + 60
    ) {
      return next();
    }

    try {
      const result = await refreshTokens(
        req.session.refreshToken,
        req.session.user.id,
      );

      if (result.status === "unavailable") {
        return notice(res, 503, "Provjera prijave trenutačno nije dostupna. Pokušaj ponovno.");
      }

      if (result.status === "invalid") {
        return req.session.destroy((error) => {
          if (error) return next(error);

          clearSessionCookie(res);

          return notice(res, 401, "Prijava više nije valjana.", "/login");
        });
      }

      req.session.accessToken = result.accessToken;
      req.session.refreshToken = result.refreshToken;
      req.session.accessTokenExpiresAt = result.accessTokenExpiresAt;

      req.session.save((error) => {
        if (error) return next(error);
        return next();
      });
    } catch (error) {
      next(error);
    }
  });
}
