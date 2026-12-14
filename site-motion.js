"use strict";

// Reveals sections as they scroll into view, firms up the header once the page
// scrolls, gently drifts the hero street, and marks the matching nav link.
// Content stays visible without JavaScript or when the visitor prefers less motion.
(() => {
  const header = document.querySelector(".site-header");
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)");

  if (header) {
    const firm = () => header.classList.toggle("is-solid", window.scrollY > 12);
    firm();
    window.addEventListener("scroll", firm, { passive: true });
  }

  if (!("IntersectionObserver" in window)) return;

  if (!calm.matches) {
    const targets = document.querySelectorAll(
      ".section-intro, .moment, .play-cta, .edition, .compare, .player-paths a, .guide-list > div, .session-steps li, .academy-grid article, .academy-payday, .academy-supplier, .update-list li, .support-grid article, .questions details, .facts, .play-grid article, .edition-detail-info > *"
    );
    const pending = new Set();
    const show = (target) => {
      target.classList.add("is-visible");
      reveal.unobserve(target);
      pending.delete(target);
    };
    const reveal = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) show(entry.target);
      }
    }, { rootMargin: "0px 0px -6% 0px", threshold: 0.06 });
    for (const target of targets) {
      if (target.getBoundingClientRect().top < window.innerHeight) continue;
      target.classList.add("reveal");
      pending.add(target);
      reveal.observe(target);
    }
    // A fast scroll or a jump to an anchor can carry a section past the viewport
    // between two frames, so the observer never sees it. Show anything that has
    // reached or passed the bottom of the screen once the scroll settles.
    let sweepQueued = false;
    const sweep = () => {
      sweepQueued = false;
      for (const target of pending) {
        if (target.getBoundingClientRect().top < window.innerHeight) show(target);
      }
    };
    window.addEventListener("scroll", () => {
      if (pending.size && !sweepQueued) {
        sweepQueued = true;
        window.setTimeout(() => window.requestAnimationFrame(sweep), 120);
      }
    }, { passive: true });
    document.documentElement.classList.add("motion");

    const hero = document.querySelector(".hero");
    const street = document.querySelector(".hero-media img");
    if (hero && street) {
      let queued = false;
      const drift = () => {
        queued = false;
        const height = hero.offsetHeight;
        const y = Math.min(window.scrollY, height);
        street.style.transform = `translate3d(0, ${(y * 0.18).toFixed(1)}px, 0) scale(${(1 + y / height * 0.05).toFixed(4)})`;
      };
      window.addEventListener("scroll", () => {
        if (!queued) {
          queued = true;
          window.requestAnimationFrame(drift);
        }
      }, { passive: true });
    }
  }

  const links = new Map();
  for (const link of document.querySelectorAll("#site-nav a[href^='#']")) {
    const section = document.getElementById(link.getAttribute("href").slice(1));
    if (section) links.set(section, link);
  }
  const spy = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      for (const link of links.values()) link.removeAttribute("aria-current");
      links.get(entry.target).setAttribute("aria-current", "true");
    }
  }, { rootMargin: "-40% 0px -55% 0px" });
  for (const section of links.keys()) spy.observe(section);
})();
