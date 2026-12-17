import { randomUUID } from "node:crypto";
async function izvrsi(upit) {
    const { data, error} = await upit;
    if(error) throw error;
    return data;
}

// Priprema odgovora u slučaju pogreške
function greska(poruka, status = 400) {
    return {
        uspjeh: false,
        status,
        poruka
    };
}

//Dohvat vlastite objave za uredivanje
export async function dohvatiObjavuZaUredivanje(db, idKorisnik, idObjava){
    const objava = await izvrsi(
        db.from("OBJAVA")
            .select(`
                id_objava,
                id_autor,
                check_in,
                check_out,
                ukupna_cijena,
                ukupni_kapacitet,
                preostalih_mjesta,
                rok_prijave,
                opis,
                booking_url,
                status_objave,
                id_lokacije (
                ime_lokacije,
                ime_drzave
                ),
                OBJAVA_SLIKA (
                id_slika,
                url_slika
                ),
                OBJAVA_TAG (
                id_tag,
                TAG (
                    ime_tag
                )
                )
            `)
            .eq("id_objava", idObjava)
            .eq("id_autor", idKorisnik)
            .maybeSingle()
    );

    //objava ne postoji ili korisnik nije njezin autor
    if(!objava) return null;

    const aktivniZahtjevi = await izvrsi(
        db.from("ZAHTJEV_ZA_PRIDRUZIVANJE")
        .select("id_zahtjev")
        .eq("id_objava", idObjava)
        .in("status_zahtjeva", ["na_cekanju", "prihvacen"])
        .limit(1)
    );

    const imaAktivnihZahtjeva = aktivniZahtjevi.length > 0;

    //priprema tagova za prikaz
    const tagovi = (objava.OBJAVA_TAG ?? []).map((zapis) => ({
        id_tag: zapis.id_tag,
        ime_tag: zapis.TAG?.ime_tag ?? ""
    }));

    //priprema fotografija za prikaz
    const slike = (objava.OBJAVA_SLIKA ?? []).filter((slika) => slika.url_slika);

    return {
        objava,
        tagovi,
        slike,
        imaAktivnihZahtjeva
    };
}

//Provjera ispravnosti datuma u obliku YYYY-MM-DD
function ispravanDatum(vrijednost) {
    if(typeof vrijednost !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(vrijednost)){
        return false;
    }
    const datum = new Date(vrijednost);
    return(!Number.isNaN(datum.getTime()) && datum.toISOString().slice(0,10) === vrijednost);
}

// Priprema i validacija podataka za uređivanje objave
function pripremiPodatkeObjave(forma, objava, imaAktivnihZahtjeva) {
    const opis = typeof forma.opis === "string"
        ? forma.opis.trim()
        : "";

    const poveznica = typeof forma.vanjskiOglas === "string"
        ? forma.vanjskiOglas.trim()
        : "";

    const datumDolaska = forma.datumDolaska;
    const datumOdlaska = forma.datumOdlaska;
    const krajnjiRok = forma.krajnjiRok;

    const ukupnaCijena = Number(forma.ukupnaCijena);
    const brojOsoba = Number(forma.brojOsoba);

    // Provjera opisa
    if (!opis) {
        return greska("Opis objave je obavezan.");
    }

    // Provjera datuma
    if (
        !ispravanDatum(datumDolaska) ||
        !ispravanDatum(datumOdlaska) ||
        !ispravanDatum(krajnjiRok)
    ) {
        return greska("Unesite ispravne datume.");
    }

    if (datumOdlaska <= datumDolaska) {
        return greska("Datum odlaska mora biti nakon datuma dolaska.");
    }

    if (krajnjiRok > datumDolaska) {
        return greska("Rok za prijavu ne može biti nakon datuma dolaska.");
    }

    // Provjera ukupne cijene
    if (
        !Number.isFinite(ukupnaCijena) ||
        ukupnaCijena <= 0 ||
        !/^\d+(\.\d{1,2})?$/.test(forma.ukupnaCijena)
    ) {
        return greska("Unesite ispravnu cijenu veću od nule.");
    }

    // Provjera ukupnog kapaciteta
    if (!Number.isSafeInteger(brojOsoba) || brojOsoba < 2) {
        return greska("Ukupan broj osoba mora biti najmanje 2.");
    }

    // Provjera poveznice na smještaj
    if (poveznica) {
        try {
            const url = new URL(poveznica);

            if (!["http:", "https:"].includes(url.protocol)) {
                throw new Error();
            }
        } catch {
            return greska("Unesite ispravnu poveznicu na smještaj.");
        }
    }

    const formatDatuma = new Intl.DateTimeFormat("sv-SE", {
        timeZone: "Europe/Zagreb"
    });

    const postojeciRok = formatDatuma.format(
        new Date(objava.rok_prijave)
    );

    const danas = formatDatuma.format(new Date());

    // Novi datumi ne smiju biti u prošlosti
    if (datumDolaska !== objava.check_in && datumDolaska < danas) {
        return greska("Datum dolaska ne može biti u prošlosti.");
    }

    if (datumOdlaska !== objava.check_out && datumOdlaska < danas) {
        return greska("Datum odlaska ne može biti u prošlosti.");
    }

    if (krajnjiRok !== postojeciRok && krajnjiRok < danas) {
        return greska("Rok za prijavu ne može biti u prošlosti.");
    }

    // Ograničenja kod aktivnih zahtjeva
    if (imaAktivnihZahtjeva) {
        if (
            datumDolaska !== objava.check_in ||
            datumOdlaska !== objava.check_out ||
            ukupnaCijena !== Number(objava.ukupna_cijena) ||
            brojOsoba !== Number(objava.ukupni_kapacitet)
        ) {
            return greska(
                "Nije moguće mijenjati datume, cijenu i kapacitet dok postoje aktivni zahtjevi."
            );
        }

        if (krajnjiRok < postojeciRok) {
            return greska("Rok za prijavu moguće je samo produljiti.");
        }
    }

    // Podaci koje je uvijek moguće uređivati
    const promjene = {
        opis,
        booking_url: poveznica || null
    };

    if (krajnjiRok !== postojeciRok) {
        promjene.rok_prijave = krajnjiRok;
    }

    // Podaci koje je moguće uređivati bez aktivnih zahtjeva
    if (!imaAktivnihZahtjeva) {
        promjene.check_in = datumDolaska;
        promjene.check_out = datumOdlaska;
        promjene.ukupna_cijena = ukupnaCijena;

        if (brojOsoba !== Number(objava.ukupni_kapacitet)) {
            promjene.ukupni_kapacitet = brojOsoba;
            promjene.preostalih_mjesta = brojOsoba - 1;
        }
    }

    return {
        uspjeh: true,
        promjene
    };
} 

// Pretvaranje JSON vrijednosti iz obrasca u polje identifikatora
function procitajIdentifikatore(vrijednost) {
    try {
        const ids = JSON.parse(vrijednost);
        if (!Array.isArray(ids)) return null;
        const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
        
        if (ids.some(id => typeof id !== "string" || !uuid.test(id))) {
            return null;
        }

        // Uklanjanje eventualnih duplikata
        return [...new Set(ids.map(id => id.toLowerCase()))];
    } catch {
        return null;
    }
}

// Provjera tagova i priprema izmjena
async function pripremiTagoveObjave(db, postojeciTagovi, odabraniIds) {
    const postojeciIds = postojeciTagovi.map(tag => tag.id_tag);

    // Tagovi koje treba dodati
    const zaDodavanje = odabraniIds.filter(
        id => !postojeciIds.includes(id)
    );

    // Tagovi koje treba ukloniti
    const zaBrisanje = postojeciIds.filter(
        id => !odabraniIds.includes(id)
    );

    // Provjera postoje li svi novi tagovi u bazi
    if (zaDodavanje.length > 0) {
        const dostupniTagovi = await izvrsi(
            db.from("TAG")
                .select("id_tag")
                .in("id_tag", zaDodavanje)
        );
        if (dostupniTagovi.length !== zaDodavanje.length) {
            return greska("Odabrani tag nije dostupan.");
        }
    }

    return {
        uspjeh: true,
        zaDodavanje,
        zaBrisanje
    };
}

// Postavke pohrane fotografija
const bucketSlika = "slike objava";

const formatiSlika = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp"
};

// Dodavanje novih fotografija u Supabase Storage
async function dodajSlikeObjave(
    db,
    idKorisnik,
    idObjava,
    noveSlike,
    dodanePutanje
) {
    const urlovi = [];

    for (const slika of noveSlike) {
        const nastavak = formatiSlika[slika.mimetype];

        const putanja =
            `${idKorisnik}/${idObjava}/${randomUUID()}.${nastavak}`;

        await izvrsi(
            db.storage
                .from(bucketSlika)
                .upload(putanja, slika.buffer, {
                    contentType: slika.mimetype,
                    upsert: false
                })
        );

        dodanePutanje.push(putanja);

        const { data } = db.storage
            .from(bucketSlika)
            .getPublicUrl(putanja);

        urlovi.push(data.publicUrl);
    }
    return urlovi;
}

// Dohvat putanje fotografije iz javnog URL-a
function dohvatiPutanjuSlike(db, url, idKorisnik, idObjava) {
    if (!url) return null;

    try {
        const { data } = db.storage
            .from(bucketSlika)
            .getPublicUrl("primjer.jpg");

        const osnovniUrl = new URL(data.publicUrl);
        const slikaUrl = new URL(url);

        if (slikaUrl.origin !== osnovniUrl.origin) {
            return null;
        }

        const pocetak = osnovniUrl.pathname.slice(0, osnovniUrl.pathname.lastIndexOf("/") + 1);

        if (!slikaUrl.pathname.startsWith(pocetak)) {
            return null;
        }

        const putanja = decodeURIComponent(
            slikaUrl.pathname.slice(pocetak.length)
        );

        const mapa = `${idKorisnik}/${idObjava}/`;

        if (!putanja.startsWith(mapa)) return null;

        const naziv = putanja.slice(mapa.length);

        if (!/^[a-f0-9-]{36}\.(jpg|png|webp)$/i.test(naziv)) {
            return null;
        }

        return putanja;
    } catch {
        return null;
    }
}

// Uklanjanje fotografija iz Supabase Storagea
async function ukloniSlikeIzStoragea(db, putanje) {
    if (putanje.length === 0) return;
    await izvrsi(
        db.storage
            .from(bucketSlika)
            .remove(putanje)
    );
}

// Spremanje izmjena vlastite objave
export async function azurirajObjavu(
    db,
    idKorisnik,
    idObjava,
    forma,
    noveSlike = []
) {
    const dodanePutanje = [];
    let zapocetUpisSlika = false;

    try {
        // Provjera vlasništva i dohvat postojećih podataka
        const podaci = await dohvatiObjavuZaUredivanje(
            db,
            idKorisnik,
            idObjava
        );

        if (!podaci) {
            return greska(
                "Objava nije pronađena ili nemate pravo uređivanja.",
                404
            );
        }

        const {
            objava,
            tagovi,
            slike,
            imaAktivnihZahtjeva
        } = podaci;

        // Validacija podataka obrasca
        const rezultat = pripremiPodatkeObjave(
            forma,
            objava,
            imaAktivnihZahtjeva
        );

        if (!rezultat.uspjeh) return rezultat;

        // Dohvat odabranih tagova i uklonjenih fotografija
        const odabraniIds = procitajIdentifikatore(
            forma.odabraniTagovi
        );

        const uklonjeneIds = procitajIdentifikatore(
            forma.uklonjeneSlike
        );

        if (!odabraniIds || !uklonjeneIds) {
            return greska(
                "Neispravni podaci o tagovima ili fotografijama."
            );
        }

        // Provjera pripadaju li uklonjene fotografije ovoj objavi
        const slikeZaBrisanje = slike.filter(
            slika => uklonjeneIds.includes(slika.id_slika)
        );

        if (slikeZaBrisanje.length !== uklonjeneIds.length) {
            return greska(
                "Odabrana fotografija ne pripada ovoj objavi."
            );
        }

        // Provjera ukupnog broja fotografija
        const ukupanBrojSlika =
            slike.length - slikeZaBrisanje.length + noveSlike.length;

        if (ukupanBrojSlika > 10) {
            return greska("Moguće je dodati najviše 10 fotografija.");
        }

        // Provjera formata i veličine fotografija
        for (const slika of noveSlike) {
            if (!Object.hasOwn(formatiSlika, slika.mimetype)) {
                return greska(
                    "Dozvoljene su samo JPG, PNG i WEBP fotografije."
                );
            }

            if (slika.size > 4 * 1024 * 1024) {
                return greska(
                    "Fotografija ne smije biti veća od 4 MB."
                );
            }
        }

        // Priprema izmjena tagova
        const izmjeneTagova = await pripremiTagoveObjave(
            db,
            tagovi,
            odabraniIds
        );

        if (!izmjeneTagova.uspjeh) {
            return izmjeneTagova;
        }

        // Dodavanje novih fotografija u Supabase Storage
        const noviUrlovi = await dodajSlikeObjave(
            db,
            idKorisnik,
            idObjava,
            noveSlike,
            dodanePutanje
        );

        // Ažuriranje osnovnih podataka objave
        const azuriranaObjava = await izvrsi(
            db.from("OBJAVA")
                .update(rezultat.promjene)
                .eq("id_objava", idObjava)
                .eq("id_autor", idKorisnik)
                .select("id_objava")
                .maybeSingle()
        );

        if (!azuriranaObjava) {
            throw new Error("Ažuriranje objave nije dopušteno.");
        }

        // Dodavanje novih tagova objavi
        if (izmjeneTagova.zaDodavanje.length > 0) {
            const noviTagovi = izmjeneTagova.zaDodavanje.map(
                idTag => ({
                    id_objava: idObjava,
                    id_tag: idTag
                })
            );

            await izvrsi(
                db.from("OBJAVA_TAG")
                    .insert(noviTagovi)
            );
        }

        // Uklanjanje tagova koji više nisu odabrani
        if (izmjeneTagova.zaBrisanje.length > 0) {
            const obrisaniTagovi = await izvrsi(
                db.from("OBJAVA_TAG")
                    .delete()
                    .eq("id_objava", idObjava)
                    .in("id_tag", izmjeneTagova.zaBrisanje)
                    .select("id_tag")
            );

            if (
                obrisaniTagovi.length !==
                izmjeneTagova.zaBrisanje.length
            ) {
                throw new Error("Uklanjanje tagova nije uspjelo.");
            }
        }

        // Spremanje URL-ova novih fotografija u bazu
        if (noviUrlovi.length > 0) {
            const noviZapisiSlika = noviUrlovi.map(url => ({
                id_objava: idObjava,
                url_slika: url
            }));

            zapocetUpisSlika = true;

            await izvrsi(
                db.from("OBJAVA_SLIKA")
                    .insert(noviZapisiSlika)
            );
        }

        // Uklanjanje odabranih fotografija iz baze
        if (uklonjeneIds.length > 0) {
            const obrisaneSlike = await izvrsi(
                db.from("OBJAVA_SLIKA")
                    .delete()
                    .eq("id_objava", idObjava)
                    .in("id_slika", uklonjeneIds)
                    .select("id_slika")
            );

            if (obrisaneSlike.length !== uklonjeneIds.length) {
                throw new Error("Uklanjanje fotografija nije uspjelo.");
            }

            // Dohvat putanja fotografija iz Storagea
            const putanjeZaBrisanje = slikeZaBrisanje
                .map(slika => dohvatiPutanjuSlike(
                    db,
                    slika.url_slika,
                    idKorisnik,
                    idObjava
                ))
                .filter(Boolean);

            // Uklanjanje fotografija iz Storagea
            try {
                await ukloniSlikeIzStoragea(db, putanjeZaBrisanje);
            } catch (error) {
                console.error(
                    "Brisanje fotografija iz Storagea nije uspjelo:",
                    error.message
                );
            }
        }

        return {
            uspjeh: true
        };

    } catch (error) {
        console.error("Greška pri uređivanju objave:", error);

        // Uklanjanje novih fotografija ako njihov upis u bazu
        // još nije započeo
        if (!zapocetUpisSlika && dodanePutanje.length > 0) {
            try {
                await ukloniSlikeIzStoragea(db, dodanePutanje);
            } catch (greskaBrisanja) {
                console.error(
                    "Uklanjanje novih fotografija nije uspjelo:",
                    greskaBrisanja.message
                );
            }
        }

        return greska(
            "Spremanje izmjena objave nije uspjelo. Osvježite stranicu i provjerite podatke.",
            500
        );
    }
}