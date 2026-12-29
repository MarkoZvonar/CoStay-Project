document.querySelectorAll(".reportPhotos").forEach(gallery => {
  const photos = gallery.querySelectorAll("a");
  if (photos.length < 2) return;
  let index = 0;
  function move(step) {
    photos[index].hidden = true;
    index = (index + step + photos.length) % photos.length;
    photos[index].hidden = false;
    gallery.querySelector("span").textContent = (index + 1) + " / " + photos.length;
  }
  gallery.querySelectorAll("button").forEach(button => {
    button.addEventListener("click", () => move(Number(button.value)));
  });
  gallery.closest("dialog").addEventListener("keydown", event => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    move(event.key === "ArrowLeft" ? -1 : 1);
  });
});

document.querySelectorAll(".reportOpen").forEach(button => {
  button.addEventListener("click", () => {
    button.closest(".reportCard").querySelector(".reportDetail").showModal();
  });
});

document.querySelectorAll(".reportDecision").forEach(form => {
  form.addEventListener("submit", async event => {
    event.preventDefault();
    const reason = form.elements.reason.value.trim();
    const feedback = form.querySelector('[role="alert"]');
    if (!reason) {
      feedback.textContent = "Unesi obrazloženje odluke.";
      return;
    }
    const decision = event.submitter?.value;
    if (!decision) return;
    const question = decision === "prihvacena" ? "Prihvatiti prijavu?" : "Odbiti prijavu?";
    if (!window.confirm(question + " Odluka će biti spremljena bez uklanjanja sadržaja.")) return;
    const buttons = form.querySelectorAll("button");
    buttons.forEach(button => button.disabled = true);
    try {
      const response = await fetch("/admin/prijave/" + encodeURIComponent(form.dataset.id), {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ decision, reason, status: form.dataset.status || null }),
      });
      if (response.status === 204) {
        const result = document.createElement("p");
        result.setAttribute("role", "status");
        result.textContent = decision === "prihvacena" ? "Prijava je prihvaćena." : "Prijava je odbijena.";
        form.closest("article").replaceWith(result);
      } else if (response.redirected || [401, 403].includes(response.status)) {
        feedback.textContent = "Provjeri prijavu i administratorske ovlasti.";
      } else {
        feedback.textContent = (await response.json()).message;
      }
    } catch {
      feedback.textContent = "Spremanje nije potvrđeno. Osvježi popis i provjeri odluku.";
    } finally {
      buttons.forEach(button => button.disabled = false);
    }
  });
});
