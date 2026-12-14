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

  start.addEventListener("click", () => {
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
    const game = document.createElement("iframe");
    game.className = "play-frame";
    game.title = "The First Trade";
    game.allow = "fullscreen; autoplay; gamepad";
    game.src = stage.dataset.src;
    game.addEventListener("load", () => {
      stage.dataset.state = "running";
      status.textContent = "The First Trade is running. Click the game if the keyboard stops responding.";
      fullscreen.disabled = false;
      game.focus();
    }, { once: true });
    stage.appendChild(game);
  });

  fullscreen.addEventListener("click", () => {
    const target = frame() || stage;
    const request = target.requestFullscreen || target.webkitRequestFullscreen;
    if (request) request.call(target);
    if (frame()) frame().focus();
  });

  start.hidden = false;
})();
