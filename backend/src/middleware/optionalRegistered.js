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
    return res
      .status(401)
      .send(
        'Potrebna je nova prijava. <a href="/logout">Odjavi se</a> pa se ponovno prijavi.'
      );
  }

  // Ako postoji sesija i access token, provjeravamo
  // korisnika kroz postojeći middleware.
  return requireRegistered(req, res, next);
}