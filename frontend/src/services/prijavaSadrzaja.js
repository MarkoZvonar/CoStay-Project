const prijavaProzor = document.getElementById("prijavaSadrzaja");
const prijavaObrazac = document.getElementById("prijavaObrazac");

if (prijavaProzor && prijavaObrazac) {

    let ciljPrijave = null;

    const naslovi = {
        objava: "Prijavi objavu",
        poruka: "Prijavi poruku",
        korisnicki_profil: "Prijavi korisnički profil"
    };

    // Aktiviranje gumba
    function aktivirajGumbePrijave() {
        document.querySelectorAll(
            "[data-prijavi-tip][data-prijavi-id]"
        ).forEach(gumb => {
            gumb.hidden = false;
        });
    }

    aktivirajGumbePrijave();

    // Podrška za naknadno učitane kartice
    const observerPrijava = new MutationObserver(
        aktivirajGumbePrijave
    );

    observerPrijava.observe(document.body, {
        childList: true,
        subtree: true
    });

    // Otvaranje obrasca
    document.addEventListener("click", event => {

        const gumb = event.target.closest(
            "[data-prijavi-tip][data-prijavi-id]"
        );

        if (!gumb) return;

        const tip = gumb.dataset.prijaviTip;
        const id = gumb.dataset.prijaviId;

        if (!naslovi[tip] || !id) return;

        ciljPrijave = {
            tip_prijave: tip,
            id_prijavljenog_sadrzaja: id
        };

        prijavaObrazac.reset();

        document.getElementById("prijavaNaslov")
            .textContent = naslovi[tip];

        prijavaProzor.showModal();
    });

    // Zatvaranje obrasca
    document.getElementById("prijavaZatvori")
        .addEventListener("click", () => {
            prijavaProzor.close();
        });

    document.getElementById("prijavaOdustani")
        .addEventListener("click", () => {
            prijavaProzor.close();
        });

    // Slanje prijave u bazu
    prijavaObrazac.addEventListener("submit", async event => {
        event.preventDefault();

        if (!ciljPrijave) return;

        const gumb = prijavaObrazac.querySelector(
            ".prijavaPosalji"
        );

        if (gumb.disabled) return;

        gumb.disabled = true;

        try {
            const podaci = {
                ...ciljPrijave,
                razlog: document.getElementById("prijavaRazlog").value,
                opis: document.getElementById("prijavaOpis").value
            };

            const odgovor = await fetch("/api/prijave", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify(podaci)
            });

            if (odgovor.redirected) {
                throw new Error("Ponovno se prijavi.");
            }

            const rezultat = await odgovor.json().catch(() => ({}));

            if (odgovor.status === 409) {
                prijavaProzor.close();
                prijavaObrazac.reset();

                prikaziObavijest(
                    rezultat.poruka,
                    "info",
                    "Objava već prijavljena"
                );

                return;
            }

            if (!odgovor.ok || !rezultat.uspjeh) {
                throw new Error(
                    rezultat.poruka || "Slanje prijave nije uspjelo."
                );
            }

            prijavaProzor.close();
            prijavaObrazac.reset();

            prikaziObavijest(rezultat.poruka,"uspjeh","Prijava poslana");

        } catch (error) {
            prijavaProzor.close();
            prikaziObavijest(
                error.message,
                "greska"
            );
        } finally {
            gumb.disabled = false;
        }
    });
}