import { notice } from "../utils/notice.js";
import { clearSessionCookie } from "../config/cookie.js";
import { createUserClient } from "../config/supabase.js";
import { birthDateStatus } from "../utils/birthDate.js";

export async function requireRegistered(req, res, next) {
  if (!req.session.user?.id) {
    return res.redirect("/login");
  }
  const accessToken = req.session.accessToken;
  if (!accessToken) {
    return notice(res, 401, "Potrebna je nova prijava.", "/logout");
  }
  try {
    const korisnickiSupabase = createUserClient(accessToken);
    // Provjeravamo vrijedi li prijava.
    const {
      data: { user },
      error: authError,
    } = await korisnickiSupabase.auth.getUser(accessToken);
    if (authError) {
      if (![400, 401, 403, 404].includes(authError.status)) {
        return notice(res, 503, "Provjera prijave trenutačno nije dostupna.");
      }
      return notice(res, 401, "Prijava je istekla.", "/logout");
    }
    if (!user || user.id !== req.session.user.id) {
      return notice(res, 401, "Identitet nije potvrđen.", "/login");
    }
    if (!user.email || !user.email_confirmed_at) {
      return notice(res, 403, "Potrebna je potvrđena adresa.");
    }
    // Čitamo profil iz baze, ne iz nacrta u sesiji.
    const { data: korisnik, error } = await korisnickiSupabase
      .from("KORISNIK")
      .select(
        "id_korisnik,ime,prezime,profilna_slika_url,email,datum_rodenja,spol,mjesto_stanovanja,uloga,status_korisnickog_racuna",
      )
      .eq("id_korisnik", user.id)
      .maybeSingle();
    if (error) return next(error);
    if (!korisnik) {
      return res.redirect("/signup2");
    }
    if (
      korisnik.status_korisnickog_racuna !== "aktivan" ||
      !["registrirani_korisnik", "admin"].includes(korisnik.uloga)
    ) {
      // Aktivna sesija bi s početne stranice ponovno vodila na ovu provjeru.
      return req.session.destroy(error => {
        clearSessionCookie(res);
        if (error) return next(error);
        return notice(res, 403, "Račun nema dopušten pristup.");
      });
    }
    const tekstPopunjen = (vrijednost) =>
      typeof vrijednost === "string" && vrijednost.trim().length > 0;
    const obavezniTekstovi = [
      korisnik.ime,
      korisnik.prezime,
      korisnik.email,
      korisnik.mjesto_stanovanja,
    ];
    const dobStatus = birthDateStatus(korisnik.datum_rodenja);
    if (dobStatus === "invalid") {
      return notice(res, 403, "Spremljeni datum rođenja nije valjan.");
    }
    if (
      !obavezniTekstovi.every(tekstPopunjen) ||
      !["muški", "ženski", "ostalo"].includes(korisnik.spol) ||
      dobStatus !== "adult"
    ) {
      return notice(res, 403, "Spremljeni profil ne zadovoljava uvjete za pristup.");
    }
    // Provjereni profil dostupan je sljedećem handleru.
    req.korisnik = korisnik;
    res.locals.isAdmin = korisnik.uloga === "admin";
    res.locals.slikaProfila = korisnik.profilna_slika_url;
    return next();
  } catch (error) {
    next(error);
  }
}
