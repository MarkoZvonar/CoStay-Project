import { notice } from "../utils/notice.js";

// requireRegistered prethodno provjerava aktivan profil u bazi.
export function requireAdmin(req, res, next) {
  if (req.korisnik?.uloga !== "admin") {
    return notice(res, 403, "Ova stranica dostupna je samo administratorima.");
  }
  return next();
}
