import { createUserClient } from "../config/supabase.js";

const vrstePrijave = {
    objava: {
        tablica: "OBJAVA",
        id: "id_objava",
        autor: "id_autor"
    },
    poruka: {
        tablica: "PORUKA",
        id: "id_poruka",
        autor: "id_posiljatelj"
    },
    korisnicki_profil: {
        tablica: "KORISNIK",
        id: "id_korisnik",
        autor: "id_korisnik"
    }
};

const dopusteniRazlozi = [
    "Neprimjeren sadržaj",
    "Prijevara ili lažna informacija",
    "Uznemiravanje ili vrijeđanje",
    "Spam",
    "Ostalo"
];

export async function prijaviSadrzaj(req, res) {
    try {
        const korisnickiSupabase = createUserClient(
            req.session.accessToken
        );

        const idKorisnik = req.korisnik.id_korisnik;

        const {
            tip_prijave,
            id_prijavljenog_sadrzaja,
            razlog,
            opis
        } = req.body || {};

        // 1. Provjera vrste prijave
        if (!Object.hasOwn(vrstePrijave, tip_prijave)) {
            return res.status(400).json({
                uspjeh: false,
                poruka: "Neispravna vrsta prijave."
            });
        }

        // 2. Provjera ID-a sadržaja
        const uuidRegex =
            /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

        if (
            typeof id_prijavljenog_sadrzaja !== "string" ||
            !uuidRegex.test(id_prijavljenog_sadrzaja)
        ) {
            return res.status(400).json({
                uspjeh: false,
                poruka: "Neispravan ID sadržaja."
            });
        }

        // 3. Provjera razloga
        if (!dopusteniRazlozi.includes(razlog)) {
            return res.status(400).json({
                uspjeh: false,
                poruka: "Odaberi valjani razlog prijave."
            });
        }

        // 4. Provjera opcionalnog opisa
        if (
            opis != null &&
            (typeof opis !== "string" || opis.length > 1000)
        ) {
            return res.status(400).json({
                uspjeh: false,
                poruka: "Opis prijave nije valjan."
            });
        }

        // 5. Dohvat sadržaja i njegovog autora
        const konfiguracija = vrstePrijave[tip_prijave];

        const { data: sadrzaj, error: sadrzajError } =
            await korisnickiSupabase
                .from(konfiguracija.tablica)
                .select(konfiguracija.autor)
                .eq(
                    konfiguracija.id,
                    id_prijavljenog_sadrzaja
                )
                .maybeSingle();

        if (sadrzajError) throw sadrzajError;

        if (!sadrzaj) {
            return res.status(404).json({
                uspjeh: false,
                poruka: "Sadržaj ne postoji ili nije dostupan."
            });
        }

        const idPrijavljenogKorisnika =
            sadrzaj[konfiguracija.autor];

        // 6. Zabrana prijavljivanja vlastitog sadržaja
        if (idPrijavljenogKorisnika === idKorisnik) {
            return res.status(400).json({
                uspjeh: false,
                poruka: "Ne možeš prijaviti vlastiti sadržaj."
            });
        }

        // Provjera je li korisnik već prijavio ovu objavu
        if (tip_prijave === "objava") {

            const { data: postojecaPrijava, error: provjeraError } =
                await korisnickiSupabase
                    .from("PRIJAVA_NEPRIMJERENOG_SADRZAJA")
                    .select("id_prijava")
                    .eq("id_autor_prijave", idKorisnik)
                    .eq("tip_prijave", "objava")
                    .eq(
                        "id_prijavljenog_sadrzaja",
                        id_prijavljenog_sadrzaja
                    )
                    .limit(1)
                    .maybeSingle();

            if (provjeraError) throw provjeraError;

            if (postojecaPrijava) {
                return res.status(409).json({
                    uspjeh: false,
                    poruka: "Već si prijavio ovu objavu."
                });
            }
        }

        // 7. Spremanje prijave u bazu
        const { error } = await korisnickiSupabase
            .from("PRIJAVA_NEPRIMJERENOG_SADRZAJA")
            .insert({
                id_autor_prijave: idKorisnik,
                tip_prijave: tip_prijave,
                id_prijavljenog_sadrzaja:
                    id_prijavljenog_sadrzaja,
                id_prijavljenog_korisnika:
                    idPrijavljenogKorisnika,
                razlog: razlog,
                opis: opis?.trim() || null
            });
            
        if (error?.code === "23505" && tip_prijave === "objava") {
            return res.status(409).json({
                uspjeh: false,
                poruka: "Već si prijavio ovu objavu."
            });
        }


        if (error) throw error;

        return res.status(201).json({
            uspjeh: true,
            poruka: "Prijava je uspješno poslana."
        });

    } catch (error) {
        console.error("Greška pri prijavljivanju:", error);

        return res.status(500).json({
            uspjeh: false,
            poruka: "Došlo je do greške pri slanju prijave."
        });
    }
}