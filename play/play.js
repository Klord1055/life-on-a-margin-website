"use strict";

// Loads The First Trade only when the player presses Start, so the page stays light.
(() => {
  const stage = document.querySelector(".play-stage");
  const start = document.getElementById("play-start");
  const fullscreen = document.getElementById("play-fullscreen");
  const status = document.getElementById("play-status");
  const note = document.getElementById("device-note");
  if (!stage || !start) return;

  if (window.matchMedia("(hover: none) and (pointer: coarse)").matches && note) note.hidden = false;

  function supportsWebGL2() {
    try {
      return Boolean(document.createElement("canvas").getContext("webgl2"));
    } catch (error) {
      return false;
    }
  }

  function frame() {
    return stage.querySelector(".play-frame");
  }

  // Puts the keyboard on the game itself, so the arrow keys and E work without a click.
  // Focusing the iframe alone leaves focus on the game page's body, and the engine
  // listens for keys on its canvas. Returns true once the canvas has focus.
  function focusGame() {
    const game = frame();
    if (!game) return false;
    game.focus({ preventScroll: true });
    try {
      const canvas = game.contentDocument && game.contentDocument.querySelector("canvas");
      if (!canvas) return false;
      if (!canvas.hasAttribute("tabindex")) canvas.setAttribute("tabindex", "-1");
      canvas.focus({ preventScroll: true });
      return game.contentDocument.activeElement === canvas;
    } catch (error) {
      return false;
    }
  }

  // The canvas appears and the engine starts a few seconds after the iframe loads.
  // Keep focus on it while it starts, and stop if the player moves focus elsewhere
  // on this page, for example to the Full screen button.
  function holdFocusWhileLoading(game) {
    const started = Date.now();
    const timer = window.setInterval(() => {
      const away = document.activeElement !== game && document.activeElement !== document.body;
      let booted = false;
      try {
        booted = !game.contentDocument.getElementById("status");
      } catch (error) {
        booted = true;
      }
      const focused = away ? false : focusGame();
      if (away || (booted && focused) || Date.now() - started > 90000) window.clearInterval(timer);
    }, 250);
  }

  const fullscreenElement = () => document.fullscreenElement || document.webkitFullscreenElement || null;
  // Says how to leave full screen whenever the stage fills the screen, even if the game finishes loading after.
  const runningMessage = () => fullscreenElement() === stage
    ? "Full screen. Press Esc to leave."
    : "The First Trade is running. Click the game if the keyboard stops responding.";

  function launch() {
    if (stage.dataset.state !== "idle") return;
    if (!supportsWebGL2()) {
      stage.dataset.state = "unsupported";
      const message = "This browser can't run The First Trade yet. It needs WebGL 2: try the latest Chrome, Edge, Firefox or Safari with hardware acceleration turned on.";
      const hint = stage.querySelector(".play-start p");
      if (hint) hint.textContent = message;
      status.textContent = message;
      return;
    }
    stage.dataset.state = "loading";
    status.textContent = "Loading The First Trade.";
    // Bring the whole stage into view below the header. On a phone it grows to the screen
    // height, and on a laptop the Start button sits low enough that the game would open
    // partly below the fold.
    if (!fullscreenElement()) {
      const box = stage.getBoundingClientRect();
      const coarse = window.matchMedia("(pointer: coarse), (max-width: 640px)").matches;
      if (coarse || box.top < 0 || box.bottom > window.innerHeight) stage.scrollIntoView({ block: "start" });
    }
    const game = document.createElement("iframe");
    game.className = "play-frame";
    game.title = "The First Trade";
    game.allow = "fullscreen; autoplay; gamepad";
    game.src = stage.dataset.src;
    game.addEventListener("load", () => {
      stage.dataset.state = "running";
      status.textContent = runningMessage();
      focusGame();
      holdFocusWhileLoading(game);
    }, { once: true });
    stage.appendChild(game);
  }

  start.addEventListener("click", launch);

  // Full screen works before and after Start: it fills the screen with the stage,
  // which holds the start screen and then the game, and starts the game if needed.
  const canFullscreen = Boolean(stage.requestFullscreen || stage.webkitRequestFullscreen);
  if (!canFullscreen) {
    fullscreen.hidden = true;
  } else {
    fullscreen.disabled = false;
    fullscreen.addEventListener("click", () => {
      if (fullscreenElement()) {
        (document.exitFullscreen || document.webkitExitFullscreen).call(document);
        return;
      }
      const request = stage.requestFullscreen || stage.webkitRequestFullscreen;
      let result;
      try {
        result = request.call(stage);
      } catch (error) {
        result = Promise.reject(error);
      }
      Promise.resolve(result).catch(() => {
        status.textContent = "This browser blocked full screen. Use Open in its own tab, then your browser's full screen key.";
      });
      launch();
    });
    const changed = () => {
      const on = fullscreenElement() === stage;
      stage.classList.toggle("is-fullscreen", on);
      fullscreen.textContent = on ? "Exit full screen" : "Full screen";
      if (on || stage.dataset.state === "running") status.textContent = runningMessage();
      focusGame();
    };
    document.addEventListener("fullscreenchange", changed);
    document.addEventListener("webkitfullscreenchange", changed);
  }

  start.hidden = false;
})();
