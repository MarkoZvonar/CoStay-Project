import { notice } from "../utils/notice.js";
import { requireRegistered } from "./requireRegistered.js";

export async function optionalRegistered(req, res, next) {
  // Ako korisnik nema sesiju, tretiramo ga kao gosta.
  if (!req.session.user?.id) {
    req.korisnik = null;
    return next();
  }

  // Ako postoji sesija, ali nema access tokena,
  // ne tretiramo korisnika kao gosta.
  if (!req.session.accessToken) {
    return notice(res, 401, "Potrebna je nova prijava.", "/logout");
  }

  // Ako postoji sesija i access token, provjeravamo
  // korisnika kroz postojeći middleware.
  return requireRegistered(req, res, next);
}