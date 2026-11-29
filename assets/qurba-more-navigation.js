(() => {
  "use strict";

  const toggle = document.getElementById("bottomNavMoreBtn");
  const bar = document.getElementById("bottomNav");
  const menu = document.getElementById("qurbaMoreNavigation");
  const destinations = Array.from(menu.querySelectorAll("button[data-page]"));

  function positionMenu() {
    const menuBottom = Math.max(0, window.innerHeight - bar.getBoundingClientRect().top) + 8;
    menu.style.setProperty("--more-menu-bottom", `${menuBottom}px`);
  }

  function close(restoreFocus = false) {
    if (menu.hidden) return false;
    menu.hidden = true;
    toggle.setAttribute("aria-expanded", "false");
    if (restoreFocus) toggle.focus({ preventScroll: true });
    return true;
  }

  function outsideMenu(event) {
    if (!toggle.contains(event.target) && !menu.contains(event.target)) close();
  }

  toggle.addEventListener("click", () => {
    if (close()) return;
    positionMenu();
    menu.hidden = false;
    toggle.setAttribute("aria-expanded", "true");
    (destinations.find(button => button.hasAttribute("aria-current")) || destinations[0])
      .focus({ preventScroll: true });
  });

  menu.addEventListener("click", (event) => {
    if (event.target.closest("button[data-page]")) close(true);
  }, true);

  document.addEventListener("pointerdown", outsideMenu);
  document.addEventListener("focusin", outsideMenu);
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && close(true)) event.preventDefault();
  });
  window.addEventListener("resize", () => {
    if (menu.hidden) return;
    if (!bar.getClientRects().length) close();
    else positionMenu();
  });

  window.qurbaMoreNavigation = {
    close,
    updatePage(page) {
      close(menu.contains(document.activeElement));
      toggle.classList.toggle("active", destinations.some(button => button.dataset.page === page));
      destinations.forEach(button => {
        if (button.dataset.page === page) button.setAttribute("aria-current", "page");
        else button.removeAttribute("aria-current");
      });
    },
  };
})();
