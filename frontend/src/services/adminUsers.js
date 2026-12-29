const accountDialog = document.querySelector("#accountDialog");
const confirmAction = accountDialog.querySelector("#confirmAction");
const feedback = accountDialog.querySelector('[role="alert"]');
const cancelAction = accountDialog.querySelector("[autofocus]");
const details = {
  suspendiraj: "Korisnik gubi pristup zaštićenim radnjama dok se suspenzija ne ukloni.",
  aktiviraj: "Korisniku će ponovno biti dostupne zaštićene radnje.",
  obrisi: "Račun će biti označen kao obrisan. Zapis ostaje u bazi, a račun se ovdje ne može ponovno aktivirati.",
};

document.querySelectorAll(".accountActions button").forEach(button => {
  button.addEventListener("click", () => {
    const { id, status, email } = button.parentElement.dataset;
    const action = button.value;
    accountDialog.querySelector("h2").textContent = button.textContent + " – potvrda";
    accountDialog.querySelector("#accountEmail").textContent = email;
    accountDialog.querySelector("#accountDetail").textContent = details[action];
    feedback.textContent = "";
    confirmAction.textContent = button.textContent;
    confirmAction.onclick = async () => {
      confirmAction.disabled = cancelAction.disabled = true;
      try {
        const response = await fetch("/admin/korisnici/" + encodeURIComponent(id), {
          method: "PATCH",
          headers: { "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify({ action, status }),
        });
        if (response.status === 204) return window.location.reload();
        if (response.redirected || [401, 403].includes(response.status)) {
          feedback.textContent = "Provjeri prijavu i administratorske ovlasti.";
        } else {
          feedback.textContent = (await response.json()).message;
        }
      } catch {
        feedback.textContent = "Promjena nije potvrđena. Osvježi popis i provjeri status.";
      } finally {
        confirmAction.disabled = cancelAction.disabled = false;
      }
    };
    accountDialog.showModal();
  });
});

accountDialog.addEventListener("cancel", event => {
  if (confirmAction.disabled) event.preventDefault();
});
