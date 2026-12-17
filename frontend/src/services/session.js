(() => {
  const channel = "BroadcastChannel" in window
    ? new BroadcastChannel("costay-session")
    : null;

  function leave() {
    document.documentElement.hidden = true;
    location.replace("/start");
  }

  channel?.addEventListener("message", event => {
    if (event.data === "logout") leave();
  });
  window.addEventListener("storage", event => {
    if (event.key === "costay-logout") leave();
  });

  const form = document.querySelector('form[action="/logout"]');
  form?.addEventListener("submit", async event => {
    event.preventDefault();
    try {
      const response = await fetch("/logout", {
        method: "POST",
        headers: { Accept: "application/json" },
      });
      if (response.status !== 204) throw new Error();
    } catch {
      let error = form.querySelector('[role="alert"]');
      if (!error) {
        error = document.createElement("p");
        error.setAttribute("role", "alert");
        form.append(error);
      }
      error.textContent = "Odjavu nije moguće potvrditi. Pokušaj ponovno.";
      return;
    }
    if (channel) channel.postMessage("logout");
    else {
      try {
        localStorage.setItem("costay-logout", String(Date.now()));
      } catch {
        // Preglednik može zabraniti lokalnu pohranu.
      }
    }
    leave();
  });

  // Zamrznuta kartica može propustiti obavijest o odjavi.
  window.addEventListener("pagehide", event => {
    channel?.close();
    if (event.persisted) document.documentElement.hidden = true;
  });
  window.addEventListener("pageshow", event => {
    if (!event.persisted) return;
    // Rezultati pretrage mogu biti odgovor na POST. Ne šalji obrazac ponovno.
    if (location.pathname === "/search") location.replace("/search");
    else location.reload();
  });
})();
