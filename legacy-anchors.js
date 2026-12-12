"use strict";

// The player guide and Financial Academy moved to their own pages.
// Older links to sections of the home page still land in the right place.
(() => {
  const moved = {
    "#guide": "guide.html",
    "#first-session": "guide.html#first-session",
    "#save-backups": "guide.html#save-backups",
    "#academy": "academy.html",
    "#payday-lesson": "academy.html#payday-lesson",
    "#supplier-lesson": "academy.html#supplier-lesson"
  };
  const target = moved[window.location.hash];
  if (target) window.location.replace(target);
})();
