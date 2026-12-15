async function izvrsi(upit) {
    const { data, error} = await upit;
    if(error) throw error;
    return data;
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