let map;
let marker;
let selectedCoordinates = null;

// Iz Googleovih dijelova adrese izvlači grad i državu.
// Podržava oba oblika: Place (longText) i Geocoder (long_name).
function izvuciGradIDrzavu(dijeloviAdrese) {
    const dijelovi = dijeloviAdrese || [];

    const nadiDio = (tipovi) => {
        for (const tip of tipovi) {
            const dio = dijelovi.find((d) => d.types && d.types.includes(tip));
            if (dio) {
                return dio.longText || dio.long_name || "";
            }
        }
        return "";
    };

    return {
        grad: nadiDio([
            "locality",
            "postal_town",
            "administrative_area_level_3",
            "administrative_area_level_2"
        ]),
        drzava: nadiDio(["country"])
    };
}

// Prikazuje poruku ispod karte (prazan tekst je skriva).
function prikaziPorukuLokacije(tekst) {
    const poruka = document.getElementById("lokacijaPoruka");
    if (!poruka) return;
    poruka.textContent = tekst;
    poruka.style.display = tekst ? "block" : "none";
}

// Upisuje grad, državu i koordinate u obrazac.
// Ako grad nije poznat, sve se briše da se ne bi poslala nepovezana lokacija.
function upisiLokacijuUObrazac(grad, drzava, lat, lng) {
    const imaGrad = Boolean(grad);

    // Potvrda odabira ispod tražilice (jedino polje za upis mjesta)
    const odabrano = document.getElementById("odabranaLokacija");
    if (odabrano) {
        odabrano.textContent = imaGrad
            ? `Odabrano: ${drzava ? `${grad}, ${drzava}` : grad}`
            : "";
        odabrano.hidden = !imaGrad;
    }
    document.getElementById("grad").value = imaGrad ? grad : "";
    document.getElementById("drzava").value = imaGrad ? drzava : "";
    document.getElementById("latitude").value = imaGrad ? lat : "";
    document.getElementById("longitude").value = imaGrad ? lng : "";

    prikaziPorukuLokacije(imaGrad
        ? ""
        : "Za odabranu točku nije pronađen grad. Odaberite drugu točku ili potražite mjesto u tražilici.");
}

async function initMap() {
    const mapElement = document.getElementById("map");
    const autocompleteContainer = document.getElementById("autocomplete-container");

    if (!mapElement || !autocompleteContainer) {
        console.error("Nedostaje element za kartu ili pretraživanje.");
        return;
    }

    const { Map } = await google.maps.importLibrary("maps");
    const { PlaceAutocompleteElement } =
        await google.maps.importLibrary("places");
    const { AdvancedMarkerElement } =
        await google.maps.importLibrary("marker");
    const { Geocoder } = await google.maps.importLibrary("geocoding");

    const geocoder = new Geocoder();

    map = new Map(mapElement, {
        center: { lat: 45.8150, lng: 15.9819 },
        zoom: 12,
        mapId: "DEMO_MAP_ID",
        mapTypeControl: false,
        streetViewControl: false
    });

    const autocomplete = new PlaceAutocompleteElement();
    // Jedino polje za upis mjesta, pa mu dajemo opis i uputu
    autocomplete.setAttribute("aria-labelledby", "odredisteOznaka");
    autocomplete.setAttribute("placeholder", "Pronađi mjesto ili klikni na kartu");
    autocomplete.placeholder = "Pronađi mjesto ili klikni na kartu";

    autocompleteContainer.appendChild(autocomplete);


    autocomplete.addEventListener("gmp-select", async (event) => {
        try {
            // Dohvati odabrani prijedlog
            const placePrediction = event.placePrediction;

            if (!placePrediction) {
                console.error("Nije pronađena odabrana lokacija.");
                return;
            }

            // Pretvori prijedlog u Place objekt
            const place = placePrediction.toPlace();

            // Dohvati potrebne podatke (uključujući dijelove adrese za grad i državu)
            await place.fetchFields({
                fields: [
                    "displayName",
                    "location",
                    "viewport",
                    "addressComponents"
                ]
            });

            if (!place.location) {
                console.error("Lokacija nema dostupne koordinate.");
                return;
            }

            const { grad, drzava } = izvuciGradIDrzavu(place.addressComponents);

            // Postavi marker i upiši lokaciju u obrazac
            selectLocation(place.location, grad, drzava, place.displayName);

            // Ako postoji viewport, prilagodi prikaz karte
            if (place.viewport) {
                map.fitBounds(place.viewport);
            }

        } catch (error) {
            console.error("Greška pri odabiru lokacije:", error);
            prikaziPorukuLokacije("Greška pri odabiru lokacije. Pokušajte ponovno.");
        }
    });

    map.addListener("click", async function(event) {
        try {
            // Za kliknutu točku dohvati adresu kako bi znali u kojem je gradu
            const { results } = await geocoder.geocode({ location: event.latLng });
            const { grad, drzava } = izvuciGradIDrzavu(
                results && results[0] ? results[0].address_components : []
            );

            selectLocation(event.latLng, grad, drzava);
        } catch (error) {
            console.error("Greška pri dohvaćanju adrese za točku:", error);
            selectLocation(event.latLng, "", "");
        }
    });

    function selectLocation(position, grad, drzava, title = "Odabrana lokacija") {

        const lat = typeof position.lat === "function"
            ? position.lat()
            : position.lat;

        const lng = typeof position.lng === "function"
            ? position.lng()
            : position.lng;

        // Spremi koordinate
        selectedCoordinates = { lat, lng };

        // Ažuriraj polje lokacije i skrivene inpute
        upisiLokacijuUObrazac(grad, drzava, lat, lng);

        // Pomakni kartu
        map.setCenter({ lat, lng });

        // Ukloni stari marker
        if (marker) {
            marker.map = null;
        }

        // Postavi novi marker
        marker = new AdvancedMarkerElement({
            map,
            position: { lat, lng },
            title
        });
    }
}
