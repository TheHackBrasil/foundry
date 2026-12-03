(() => {
  "use strict";
  const sections = Array.from(document.querySelectorAll("[data-nav]"));
  const navHtml = sections.map((section, index) => `<a href="#${section.id}" data-nav-link="${section.id}"><span>${String(index + 1).padStart(2, "0")}</span><b>${section.dataset.nav}</b></a>`).join("");
  document.querySelectorAll("[data-companion-nav]").forEach((node) => { node.innerHTML = navHtml; });
  const links = Array.from(document.querySelectorAll("[data-nav-link]"));
  const activate = (id) => links.forEach((link) => {
      const active = link.dataset.navLink === id;
      link.classList.toggle("active", active);
      if (active) link.setAttribute("aria-current", "location"); else link.removeAttribute("aria-current");
    });
  if (sections.length) activate(sections[0].id);
  if ("IntersectionObserver" in window) {
    const navObserver = new IntersectionObserver((entries) => {
      entries.forEach((entry) => { if (entry.isIntersecting) activate(entry.target.id); });
    }, { rootMargin: "-20% 0px -65% 0px", threshold: 0 });
    sections.forEach((section) => navObserver.observe(section));
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const reveal = document.querySelectorAll(".content-section, .step-timeline, .cta-hero");
      const io = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-revealed");
            io.unobserve(entry.target);
          }
        });
      }, { threshold: 0.08 });
      reveal.forEach((el) => { el.classList.add("will-reveal"); io.observe(el); });
      setTimeout(() => document.querySelectorAll(".will-reveal:not(.is-revealed)").forEach((el) => el.classList.add("is-revealed")), 1200);
    }
  }
})();
