const { supabaseUrl, supabaseKey } = document.querySelector(".inboxTijelo").dataset;
const lista = document.getElementById("razgovoriLista");
const poruke = document.getElementById("porukeLista");
const naslov = document.getElementById("chatNaslov");
const sudionici = document.getElementById("chatSudionici");
const status = document.getElementById("inboxStatus");
const veza = document.getElementById("inboxVeza");
const slanjeStatus = document.getElementById("slanjeStatus");
const unos = document.getElementById("sadrzaj");
const posalji = document.getElementById("posalji");
let odabrani = null;
const parametri = new URLSearchParams(window.location.search);
let objavaZaOtvaranje = parametri.get("objava");
let razgovorZaOtvaranje = parametri.get("razgovor");
let otvaranjeRazgovora = false;
let ucitavanje = false;
let cekaOsvjezenje = false;
let salje = false;
let zadnjePoruke = "";
let zadnjiPopis = "";
let realtimeKanal = null;
let povezivanjeRealtime = false;

async function api(url, options = {}) {
  const odgovor = await fetch(url, { ...options, headers: { "Content-Type": "application/json", ...options.headers } });
  if (odgovor.redirected) {
    window.location.replace(odgovor.url);
    throw new Error("Za pristup inboxu prijavi se i dovrši profil.");
  }
  if (odgovor.status === 401) {
    window.location.replace("/login");
    throw new Error("Prijava je istekla. Ponovno se prijavi za pristup porukama.");
  }
  if (!odgovor.ok) {
    const podaci = odgovor.headers.get("content-type")?.includes("application/json")
      ? await odgovor.json()
      : {};
    throw new Error(podaci.error || "Zahtjev nije uspio. Pokušaj ponovno.");
  }
  return odgovor.json();
}

function prazno(element, tekst) {
  const p = document.createElement("p");
  p.className = "prazno";
  p.textContent = tekst;
  element.replaceChildren(p);
}

const raspored = document.querySelector(".inboxRaspored");
document.getElementById("natrag").addEventListener("click", () => {
  raspored.classList.remove("opened");
  window.history.replaceState(null, "", "/inbox");
});

function slikaRazgovora(razgovor) {
  const avatar = document.createElement("span");
  avatar.className = "avatar";
  avatar.setAttribute("aria-hidden", "true");
  avatar.textContent = razgovor.grupni ? "👥" : razgovor.naziv.slice(0, 1).toUpperCase();
  if (razgovor.slika) {
    const img = new Image();
    img.alt = "";
    img.onload = () => avatar.replaceChildren(img);
    img.src = razgovor.slika;
  }
  return avatar;
}

function prikaziZaglavlje() {
  const slika = document.getElementById("chatSlika");
  slika.replaceChildren();
  slika.hidden = !odabrani;
  if (odabrani) slika.append(slikaRazgovora(odabrani));
  naslov.textContent = odabrani?.naziv || "Odaberi razgovor";
  otvoriObjavu.hidden = !odabrani?.imaObjavu;
  sudionici.hidden = !odabrani || (!odabrani.grupni && !odabrani.sudionici.some(s => !s.ja));
  sudionici.textContent = odabrani?.grupni ? `Članovi (${odabrani.sudionici.length})` : "Profil";
}

const otvoriObjavu = document.getElementById("chatObjava");
const detalji = document.getElementById("chatDetalji");
const sadrzaj = document.getElementById("detaljiSadrzaj");

function otvoriDetaljeChata(naziv) {
  document.getElementById("detaljiNaslov").textContent = naziv;
  sadrzaj.replaceChildren();
  if (!detalji.open) detalji.showModal();
}

function dodajTekst(oznaka, tekst) {
  const element = document.createElement(oznaka);
  element.textContent = tekst;
  sadrzaj.append(element);
  return element;
}

function dodajSliku(url, klasa) {
  if (!url || !/^https?:\/\//i.test(url)) return;
  const slika = new Image();
  slika.className = klasa;
  slika.alt = "";
  slika.loading = "lazy";
  slika.src = url;
  sadrzaj.append(slika);
}

function prikaziClanove() {
  otvoriDetaljeChata("Članovi grupe");
  for (const clan of odabrani.sudionici) {
    if (clan.ja) {
      const poveznica = dodajTekst("a", clan.ime + " (ti)");
      poveznica.href = "/profile";
      poveznica.className = "clanGrupe"; 
      continue;
    }
    const gumb = dodajTekst("button", clan.ime);
    gumb.setAttribute("aria-haspopup", "dialog");
    gumb.className = "clanGrupe";
    gumb.onclick = () => otvoriTudiProfil(clan.id, odabrani.id);
  }
}

sudionici.onclick = () => {
  if (odabrani.grupni) prikaziClanove();
  else otvoriTudiProfil(odabrani.sudionici.find(s => !s.ja)?.id, odabrani.id);
};

otvoriObjavu.onclick = async () => {
  otvoriDetaljeChata("Objava putovanja");
  const poruka = dodajTekst("p", "Učitavanje…");
  try {
    const objava = await api(`/inbox/razgovori/${odabrani.id}/objava`);
    if (!poruka.isConnected || !detalji.open) return;
    poruka.remove();
    const datum = d => new Date(d).toLocaleDateString("hr-HR", { timeZone: "UTC" });
    const lokacija = objava.lokacija;
    dodajTekst("h3", [lokacija?.ime_lokacije, lokacija?.ime_drzave].filter(Boolean).join(", "));
    dodajTekst("p", `${datum(objava.check_in)} – ${datum(objava.check_out)}`);
    const { latitude, longitude } = objava;
    if (Number.isFinite(latitude) && Math.abs(latitude) <= 90 &&
        Number.isFinite(longitude) && Math.abs(longitude) <= 180) {
      const karta = dodajTekst("a", "Otvori lokaciju na Google kartama ↗");
      karta.href = `https://www.google.com/maps/search/?api=1&query=${latitude},${longitude}`;
      karta.target = "_blank";
      karta.rel = "noopener noreferrer";
    }
    if (objava.autor) dodajTekst("p", `Autor: ${objava.autor.ime} ${objava.autor.prezime}`);
    const cijena = Number(objava.ukupna_cijena).toLocaleString("hr-HR", { style: "currency", currency: "EUR" });
    dodajTekst("strong", `Ukupno ${cijena} · Kapacitet: ${objava.ukupni_kapacitet}`);
    if (objava.status_objave === "dogovorena") {
      dodajTekst("a", "Moji troškovi").href = "/profile#troskovi";
    } else {
      dodajTekst("p", "Objava nema status dogovorenog putovanja. Članstvo u grupi ne potvrđuje sudjelovanje.");
    }
    dodajTekst("p", objava.opis);
    const oznake = objava.oznake.map(o => o.TAG?.ime_tag).filter(Boolean);
    if (oznake.length) dodajTekst("p", oznake.join(" · "));
    if (/^https:\/\//i.test(objava.booking_url)) {
      const link = dodajTekst("a", "Otvori smještaj ↗");
      link.href = objava.booking_url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
    }
    for (const slika of objava.slike) dodajSliku(slika.url_slika, "slikaSmjestaja");
  } catch (error) {
    if (detalji.open && poruka.isConnected) poruka.textContent = error.message;
  }
};

function prikaziRazgovore(razgovori) {
  const potpis = JSON.stringify([razgovori, odabrani?.id]);
  if (potpis === zadnjiPopis) return;
  zadnjiPopis = potpis;
  lista.replaceChildren();
  if (!razgovori.length) return prazno(lista, "Još nemaš razgovora. Razgovori u kojima sudjeluješ prikazat će se ovdje.");
  for (const razgovor of razgovori) {
    const gumb = document.createElement("button");
    gumb.type = "button";
    gumb.className = "razgovor";
    gumb.setAttribute("aria-current", String(odabrani?.id === razgovor.id));
    const tekst = document.createElement("span");
    tekst.className = "razgovorTekst";
    const ime = document.createElement("strong");
    ime.textContent = razgovor.naziv;
    const pregled = document.createElement("small");
    pregled.textContent = razgovor.zadnjaPoruka || "Započni razgovor";
    tekst.append(ime, pregled);
    gumb.append(slikaRazgovora(razgovor), tekst);
    gumb.addEventListener("click", async () => {
      if (salje) return;
      raspored.classList.add("opened");
      window.history.replaceState(null, "", "/inbox?razgovor=" + encodeURIComponent(razgovor.id));
      if (odabrani?.id === razgovor.id) return;
      odabrani = razgovor;
      unos.value = "";
      unos.disabled = true;
      posalji.disabled = true;
      slanjeStatus.textContent = "";
      prikaziZaglavlje();
      zadnjePoruke = "";
      prikaziRazgovore(razgovori);
      prazno(poruke, "Učitavanje poruka…");
      try {
        await ucitajPoruke();
      } catch (error) {
        if (odabrani?.id === razgovor.id) prazno(poruke, error.message);
      }
    });
    lista.append(gumb);
  }
}

async function ucitajPoruke() {
  if (!odabrani) return;
  const id = odabrani.id;
  const podaci = await api(`/inbox/razgovori/${encodeURIComponent(id)}/poruke`);
  // Spor odgovor prethodnog razgovora ne smije prepisati trenutačni razgovor.
  if (odabrani?.id !== id) return;
  const potpis = JSON.stringify([podaci.grupni, podaci.poruke]);
  if (potpis !== zadnjePoruke) {
    const priDnu = poruke.scrollHeight - poruke.scrollTop - poruke.clientHeight < 70;
    const prviPrikaz = !zadnjePoruke;
    poruke.replaceChildren();
    for (const poruka of podaci.poruke) {
      const element = document.createElement("article");
      element.className = poruka.moja ? "poruka moja" : "poruka";
      element.setAttribute("aria-label", poruka.moja ? "Tvoja poruka" : "Primljena poruka");
      if (podaci.grupni) {
        const autor = document.createElement("strong");
        autor.className = "porukaAutor";
        autor.textContent = poruka.moja ? "Ti" : poruka.posiljatelj;
        element.append(autor);
      }
      const tekst = document.createElement("p");
      tekst.textContent = poruka.sadrzaj;
      const vrijeme = document.createElement("time");
      vrijeme.dateTime = poruka.vrijeme;
      vrijeme.textContent = new Date(poruka.vrijeme).toLocaleString("hr-HR", { day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" });
      const podnozje = document.createElement("div");
      podnozje.className = "porukaPodaci";
      podnozje.append(vrijeme);
      if (!poruka.moja) {
        const prijava = document.createElement("button");
        prijava.type = "button";
        prijava.textContent = "Prijavi";
        prijava.setAttribute("aria-label", "Prijavi poruku");
        prijava.setAttribute("aria-haspopup", "dialog");
        prijava.dataset.prijaviTip = "poruka";
        prijava.dataset.prijaviId = poruka.id;
        podnozje.append(prijava);
      }
      element.append(tekst, podnozje);
      poruke.append(element);
    }
    if (!podaci.poruke.length) prazno(poruke, "Nema poruka. Pošalji prvu poruku!");
    if (priDnu || prviPrikaz) poruke.scrollTop = poruke.scrollHeight;
    zadnjePoruke = potpis;
  }
  unos.disabled = salje;
  posalji.disabled = salje;
  status.textContent = "";
}

async function osvjezi() {
  if (document.hidden) return;
  if (ucitavanje) {
    cekaOsvjezenje = true;
    return;
  }
  ucitavanje = true;
  try {
    const podaci = await api("/inbox/razgovori");
    if (razgovorZaOtvaranje) {
      odabrani = podaci.razgovori.find((r) => r.id === razgovorZaOtvaranje) || null;
      if (!odabrani) throw new Error("Razgovor nije dostupan.");
      raspored.classList.add("opened");
      razgovorZaOtvaranje = null;
    }
    const odabraniRazgovor = podaci.razgovori.find((r) => r.id === odabrani?.id);
    if (odabrani && !odabraniRazgovor) {
      raspored.classList.remove("opened");
      detalji.close();
      odabrani = null;
      unos.value = "";
      unos.disabled = true;
      posalji.disabled = true;
      prazno(poruke, "Razgovor više nije dostupan.");
    } else if (odabraniRazgovor) {
      odabrani = odabraniRazgovor;
    }
    prikaziZaglavlje();
    prikaziRazgovore(podaci.razgovori);
    await ucitajPoruke();
    status.textContent = "";
  } catch (error) {
    status.textContent = error.message;
    if (!lista.querySelector("button")) prazno(lista, "Razgovore trenutačno nije moguće učitati.");
  } finally {
    ucitavanje = false;
    if (cekaOsvjezenje) {
      cekaOsvjezenje = false;
      void osvjezi();
    }
  }
}

document.getElementById("porukaObrazac").addEventListener("submit", async (event) => {
  event.preventDefault();
  const sadrzaj = unos.value.trim();
  if (!odabrani || salje || !sadrzaj) return;
  salje = true;
  unos.disabled = true;
  posalji.disabled = true;
  slanjeStatus.textContent = "Slanje…";
  try {
    await api(`/inbox/razgovori/${encodeURIComponent(odabrani.id)}/poruke`, {
      method: "POST", body: JSON.stringify({ sadrzaj }),
    });
    unos.value = "";
    slanjeStatus.textContent = "Poruka je poslana.";
    await osvjezi();
  } catch (error) { slanjeStatus.textContent = error.message; }
  finally {
    salje = false;
    unos.disabled = !odabrani;
    posalji.disabled = !odabrani;
    if (odabrani) unos.focus();
  }
});
async function pokreniRealtime() {
  if (realtimeKanal || povezivanjeRealtime) return;
  povezivanjeRealtime = true;

  try {
    const klijent = window.supabase.createClient(supabaseUrl, supabaseKey, {
      accessToken: async () => {
        const { accessToken } = await api("/inbox/realtime-session");
        return accessToken;
      },
    });
    await klijent.realtime.setAuth();

    realtimeKanal = klijent.channel("inbox-poruke", {
      config: { postgres_changes_options: { wait: true } },
    });
    realtimeKanal
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "PORUKA" },
        () => void osvjezi(),
      )
      .subscribe((stanje) => {
        veza.hidden = stanje === "SUBSCRIBED";
        if (stanje === "SUBSCRIBED") void osvjezi();
        if (stanje === "CLOSED") {
          realtimeKanal = null;
          klijent.realtime.disconnect();
        }
      });
  } catch {
    realtimeKanal = null;
    veza.hidden = false;
  } finally {
    povezivanjeRealtime = false;
  }
}

async function osvjeziInbox() {
  if (document.hidden || otvaranjeRazgovora) return;
  if (objavaZaOtvaranje) {
    otvaranjeRazgovora = true;
    status.textContent = "Otvaranje razgovora…";
    try {
      const { id } = await api("/inbox/razgovori", {
        method: "POST", body: JSON.stringify({ idObjava: objavaZaOtvaranje }),
      });
      razgovorZaOtvaranje = id;
      objavaZaOtvaranje = null;
      const url = new URL(window.location.href);
      url.searchParams.delete("objava");
      url.searchParams.set("razgovor", id);
      window.history.replaceState(null, "", url);
    } catch (error) {
      status.textContent = error.message;
      return;
    } finally {
      otvaranjeRazgovora = false;
    }
  }
  void pokreniRealtime();
  void osvjezi();
}

document.getElementById("osvjezi").addEventListener("click", osvjeziInbox);
document.addEventListener("visibilitychange", osvjeziInbox);
window.addEventListener("online", osvjeziInbox);
osvjeziInbox();
