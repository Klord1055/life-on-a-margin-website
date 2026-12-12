"use strict";

// Reveal sections as they scroll into view and mark the matching nav link.
// Content stays visible without JavaScript or when the visitor prefers less motion.
(() => {
  if (!("IntersectionObserver" in window)) return;

  const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
  if (!calm.matches) {
    const targets = document.querySelectorAll(
      ".section-intro, .moment, .edition, .compare, .player-paths a, .guide-list > div, .session-steps li, .academy-grid article, .academy-payday, .academy-supplier, .update-list li, .support-grid article, .questions details"
    );
    const reveal = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          entry.target.classList.add("is-visible");
          reveal.unobserve(entry.target);
        }
      }
    }, { rootMargin: "0px 0px -8% 0px", threshold: 0.08 });
    for (const target of targets) {
      if (target.getBoundingClientRect().top < window.innerHeight) continue;
      target.classList.add("reveal");
      reveal.observe(target);
    }
    document.documentElement.classList.add("motion");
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
