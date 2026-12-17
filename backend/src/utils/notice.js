const actions = {
  "/": "Na početnu",
  "/login": "Prijavi se",
  "/logout": "Odjavi se",
  "/signup1": "Natrag na registraciju",
  "/signup2": "Natrag na obrazac",
  "/signup3": "Natrag na obrazac",
  "/forgot-password": "Zatraži novu poveznicu",
  "/auth/reset-password": "Natrag na obrazac",
  "/profile/edit": "Natrag na uređivanje",
  "/search": "Natrag na pretragu",
};

const titles = {
  400: "Provjeri podatke",
  401: "Potrebna je prijava",
  403: "Pristup nije dopušten",
  404: "Stranica nije pronađena",
  409: "Zahtjev je u obradi",
  429: "Previše pokušaja",
  500: "Nešto je pošlo po zlu",
  503: "Usluga je privremeno nedostupna",
};

export function notice(res, status, message, href = "/", options = {}) {
  res.status(status).set("Cache-Control", "no-store");
  if (!res.req.accepts("html")) return res.type("text").send(message);
  return res.render("notice", {
    title: options.title ?? titles[status] ?? "Obavijest",
    message,
    detail: options.detail,
    href,
    label: actions[href],
    showRecovery: options.showRecovery ?? false,
  });
}
