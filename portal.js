"use strict"

const views = new Map([...document.querySelectorAll("[data-panel]")].map(view => [view.dataset.panel, view]))
const navigationLinks = document.querySelectorAll(".launcher-tabs [data-view], .portal-sidebar [data-view]")

function showView(focusHeading = false) {
  const requested = location.hash.slice(1)
  const active = views.get(requested) || views.get("home")
  for (const view of views.values()) view.hidden = view !== active
  for (const link of navigationLinks) {
    if (link.dataset.view === active.dataset.panel) link.setAttribute("aria-current", "page")
    else link.removeAttribute("aria-current")
  }
  const heading = active.querySelector("h1")
  document.title = "Survival Project: Einherjar｜" + heading.textContent
  if (focusHeading) heading.focus({ preventScroll: !matchMedia("(max-width: 640px)").matches })
}

window.addEventListener("hashchange", () => showView(true))
showView()
