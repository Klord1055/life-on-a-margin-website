# Life on a Margin

**You can beat the market. You can't beat time.**

Life on a Margin is an open world financial career and life simulation in development by Klord Fernandez Cayetano. This repository holds its public website: https://klord1055.github.io/life-on-a-margin-website/

| Edition | Distribution | Status |
| --- | --- | --- |
| Life on a Margin: The First Trade | Free browser demo, played on the site | Available now |
| Life on a Margin | Downloadable game, Windows first | In development |

## What is on the site

- `index.html`: the home page, with the West Loop hero, the Chicago district showcase, both editions, updates, how the game is built, FAQ and fact sheet.
- `play/`: the play page. The exported web build of The First Trade lives in `play/game/` and loads in a frame only when the player presses Start.
- `guide.html`: the player guide, with topic search, the first session walkthrough and save backups.
- `academy.html`: the Financial Academy, with three fictional worked examples and a bulk purchase calculator that works in whole cents.
- `editions/`: one page per edition.
- `assets/captures/`: in game captures from the playable build.
- `assets/art/`: original pixel art drawn for the game's title, menu, character creator and start screens, labeled "Game screen art" wherever it appears.
- `assets/fonts/`: self hosted fonts under the SIL Open Font License (Big Shoulders Display, Inter, Pixelify Sans).

Old links to `#guide`, `#first-session`, `#save-backups`, `#academy`, `#payday-lesson` and `#supplier-lesson` on the home page forward to the new pages.

Only the exported game build is published here. The game's source and unpublished assets stay private.

## Local preview

Run `python3 -m http.server 8000` in this folder and open `http://localhost:8000/`. There is no build step.

## Website checks

```sh
python3 tests/smoke_test.py
npm ci
npx playwright install chromium
npm test
```

The smoke tests check every link, the release state, the size of the game build (under 95 MB, no source files) and the home page weight. The browser suite runs at desktop, tablet and narrow phone sizes. It covers navigation, the phone menu, editions, FAQ, guide search, the Academy calculator, old link forwarding, pages without JavaScript, reduced motion, page width, axe accessibility scans and a play test that starts the demo, holds the movement keys and measures load time and frame rate.

Set `WEBSITE_URL` to the deployed address to run the browser suite against the live site.

## Project record

- Updated: Jan. 1, 2027
- Live site: https://klord1055.github.io/life-on-a-margin-website/
- LinkedIn: Life on a Margin – Financial Simulation RPG (Nov 2026 – Present), lively street screenshot as the only project picture, verified Jan. 1, 2027.
- Duplicates check Jan. 1, 2027: single LinkedIn project entry; this repository is the newest public website record (game source remains private).
