const mreza = document.querySelector(".tijelo");
const hero = document.querySelector(".hero");
const kontrole = hero.querySelector(".slideCtrl");
const filterProzor = document.querySelector(".filterModal");
const filterForma = filterProzor.querySelector("form");
let izdvojene = [];
let indeks = 0;
let cijena = Infinity;
let mjesta = 0;

function prikaziIzdvojeno() {
  const kartica = izdvojene[indeks];
  hero.hidden = !kartica;
  if (!kartica) return;
  const tekst = (selector) => kartica.querySelector(selector)?.textContent.trim();
  hero.querySelector("img").src = kartica.querySelector(".openpic img").src;
  hero.querySelector("h1 span").textContent = tekst(".place");
  const podaci = [tekst(".when span"), tekst(".when time"), tekst(".avail")];
  hero.querySelectorAll(".meta b").forEach((el, i) => {
    el.textContent = podaci[i] || "";
    el.parentElement.hidden = !podaci[i];
  });
  kontrole.hidden = izdvojene.length < 2;
  kontrole.querySelector("b").textContent = "0" + (indeks + 1);
  kontrole.querySelector("span").textContent = "0" + izdvojene.length;
  kontrole.querySelector(".progress div").style.width = ((indeks + 1) * 100) / izdvojene.length + "%";
}

function filtriraj() {
  const filter = document.querySelector(".scroller .picked").dataset.filter;
  const vidljive = [];
  for (const kartica of mreza.querySelectorAll(".kartica")) {
    const tagovi = kartica.dataset.tags.toLowerCase().split(",");
    const odgovara = !filter || filter.split(",").some((tag) => tagovi.includes(tag));
    kartica.hidden =
      !odgovara || Number(kartica.dataset.price) > cijena || Number(kartica.dataset.seats) < mjesta;
    if (!kartica.hidden) vidljive.push(kartica);
  }
  const separator = document.getElementById("separatorObjava");
  if (separator)
    separator.hidden =
      !mreza.querySelector("#ostaleObjave .kartica:not([hidden])") ||
      !mreza.querySelector("#objaveSTagovima .kartica:not([hidden])");
  document.getElementById("nemaRezultata").hidden =
    vidljive.length > 0 || !!document.getElementById("ucitavanjeOstalih");
  izdvojene = vidljive.slice(0, 3);
  if (indeks >= izdvojene.length) indeks = 0;
  prikaziIzdvojeno();
}

kontrole.querySelectorAll("button").forEach((button, i) => {
  button.onclick = () => {
    indeks = (indeks + (i ? 1 : -1) + izdvojene.length) % izdvojene.length;
    prikaziIzdvojeno();
  };
});
document.getElementById("izdvojeno").onclick = () => otvoriDetalje(izdvojene[indeks]);
document.querySelectorAll("[data-filter]").forEach((button) => {
  button.onclick = () => {
    const stari = document.querySelector(".scroller .picked");
    stari.classList.remove("picked");
    stari.setAttribute("aria-pressed", "false");
    button.classList.add("picked");
    button.setAttribute("aria-pressed", "true");
    indeks = 0;
    filtriraj();
  };
});
const filtri = document.querySelector(".adjust");
filtri.onclick = () => {
  filterForma.elements.price.value = Number.isFinite(cijena) ? cijena : "";
  filterForma.elements.seats.value = mjesta || "";
  filterProzor.showModal();
};
filterForma.querySelector(".close").onclick = () => filterProzor.close();
filterForma.onsubmit = () => {
  cijena = Number(filterForma.elements.price.value || Infinity);
  mjesta = Number(filterForma.elements.seats.value);
  filtri.classList.toggle("picked", Number.isFinite(cijena) || mjesta > 0);
  filtriraj();
};

// Uključi i objave koje postojeće beskonačno pomicanje naknadno učita.
new MutationObserver((promjene) => {
  if (promjene.some((p) => p.target.matches("#ostaleObjave, #objaveSTagovima, .tijelo"))) filtriraj();
}).observe(mreza, { childList: true, subtree: true });
filtriraj();
