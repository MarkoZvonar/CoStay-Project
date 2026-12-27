import multer from "multer";

// Formati fotografija koje dopuštamo (isti kao u Supabase Storageu)
export const dozvoljeniFormati = ["image/jpeg", "image/png", "image/webp"];

// Najveći broj fotografija po objavi i najveća veličina fotografije objave
export const MAKS_SLIKA_OBJAVE = 10;
export const MAKS_MB_SLIKE_OBJAVE = 4;

// Konfiguracija učitavanja fotografija u memoriju
export function kreirajUpload(maksimalnaVelicinaMB) {
  return multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: maksimalnaVelicinaMB * 1024 * 1024,
    },
    fileFilter(req, file, cb) {
      if (!dozvoljeniFormati.includes(file.mimetype)) {
        return cb(new Error("Dozvoljene su samo JPG, PNG i WEBP fotografije."));
      }

      cb(null, true);
    },
  });
}

const uploadObjave = kreirajUpload(MAKS_MB_SLIKE_OBJAVE);

// Prevodi grešku multera u poruku za korisnika
function porukaGreske(error) {
  if (error instanceof multer.MulterError) {
    if (error.code === "LIMIT_FILE_SIZE") {
      return `Fotografija ne smije biti veća od ${MAKS_MB_SLIKE_OBJAVE} MB.`;
    }
    if (error.code === "LIMIT_UNEXPECTED_FILE" || error.code === "LIMIT_FILE_COUNT") {
      return `Moguće je dodati najviše ${MAKS_SLIKA_OBJAVE} fotografija.`;
    }
    return "Učitavanje fotografija nije uspjelo.";
  }
  return error.message || "Učitavanje fotografija nije uspjelo.";
}

// Middleware za fotografije objave (polje "slikeSmjestaja").
// Greške vraća kao JSON kako bi ih frontend mogao prikazati korisniku,
// umjesto da završe u globalnom handleru kao HTML stranica.
export function primiSlikeObjave(req, res, next) {
  uploadObjave.array("slikeSmjestaja", MAKS_SLIKA_OBJAVE)(req, res, (error) => {
    if (!error) return next();

    const poruka = porukaGreske(error);
    return res.status(400).json({ uspjeh: false, poruka, error: poruka });
  });
}
