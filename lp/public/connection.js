(() => {
  "use strict";

  const section = document.querySelector(".connection");
  const stage = section.querySelector(".connection-stage");
  const reveal = section.querySelector(".connection-reveal");
  const header = document.querySelector(".site-header");
  const motion = matchMedia("(prefers-reduced-motion: no-preference) and (min-height: 34rem)");
  let frame = 0;
  let stickyTop = 0;
  let travel = 1;

  const clamp = (value) => Math.max(0, Math.min(1, value));
  const smooth = (value) => value * value * (3 - 2 * value);

  function update() {
    frame = 0;
    if (!motion.matches) return;

    const top = section.getBoundingClientRect().top;
    const approachStart = Math.max(stickyTop + 180, innerHeight * .84);
    const afterPin = stickyTop - top;
    const contactAt = travel * .28;
    const holdUntil = travel * .37;
    const finishAt = travel * .92;
    const touch = smooth(clamp((approachStart - top) / (approachStart - stickyTop + contactAt)));
    const opening = clamp((afterPin - holdUntil) / (finishAt - holdUntil));
    const pulse = smooth(clamp((afterPin - contactAt) / Math.max(1, holdUntil - contactAt)));

    section.style.setProperty("--touch", touch);
    section.style.setProperty("--title-opacity", 1 - smooth(clamp(opening / .3)));
    section.style.setProperty("--hands-opacity", 1 - smooth(clamp(opening / .48)));
    section.style.setProperty("--contact-glow", pulse * (1 - smooth(clamp(opening / .52))) * .65);
    section.style.setProperty("--screen-open", smooth(opening));
    section.style.setProperty("--screen-opacity", smooth(clamp((opening - .22) / .71)));
    section.style.setProperty("--ui-opacity", smooth(clamp((opening - .42) / .55)));
    reveal.inert = opening < .88 && !reveal.contains(document.activeElement);
  }

  function scheduleUpdate() {
    if (!frame && motion.matches) frame = requestAnimationFrame(update);
  }

  function measure() {
    section.classList.toggle("is-ready", motion.matches);
    if (!motion.matches) {
      reveal.inert = false;
      return;
    }
    const headerHeight = header.offsetHeight;
    const stageHeight = stage.offsetHeight;
    stickyTop = Math.max(headerHeight, (innerHeight + headerHeight - stageHeight) / 2);
    travel = Math.max(1, section.offsetHeight - stageHeight);
    section.style.setProperty("--stage-top", stickyTop + "px");
    scheduleUpdate();
  }

  motion.addEventListener("change", measure);
  window.addEventListener("resize", measure, { passive: true });
  window.addEventListener("scroll", scheduleUpdate, { passive: true });
  window.addEventListener("pageshow", measure);
  new ResizeObserver(measure).observe(header);
  measure();
})();
