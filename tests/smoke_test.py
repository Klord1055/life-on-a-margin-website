"""Check the self-contained site pages with Python's standard library."""

from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urlsplit
import re
import unittest

ROOT = Path(__file__).resolve().parents[1]
PAGES = (
    "index.html",
    "guide.html",
    "academy.html",
    "play/index.html",
    "editions/first-trade.html",
    "editions/life-on-a-margin.html",
)
EDITION_PAGES = ("editions/first-trade.html", "editions/life-on-a-margin.html")
GAME = ROOT / "play" / "game"
READING_SOURCES = {
    "https://www.sec.gov/about/reports-publications/beginners-guide-financial-statements",
    "https://www.investor.gov/financial-tools-calculators/calculators/compound-interest-calculator",
    "https://www.investor.gov/introduction-investing/investing-basics/glossary/diversification",
}
# The developer credit lives on the website repository's GitHub page.
DEVELOPER_CREDIT = "https://github.com/Klord1055/life-on-a-margin-website"
# Kilobytes a first visit to the home page may download, game excluded.
HOME_BUDGET_KB = 540  # includes the six lazy loaded demo screenshots, about 190 KB
# GitHub Pages refuses files of 100 MB or more.
GAME_FILE_LIMIT_MB = 95


class Page(HTMLParser):
    def __init__(self):
        super().__init__()
        self.ids = []
        self.links = []
        self.assets = []
        self.headings = []
        self.details = 0
        self.summaries = 0
        self.images = []
        self.update_dates = []

    def handle_starttag(self, tag, attributes):
        attrs = dict(attributes)
        if "id" in attrs:
            self.ids.append(attrs["id"])
        if tag == "a":
            self.links.append(attrs.get("href"))
        if tag == "link" and attrs.get("rel") in {"stylesheet", "icon", "preload"}:
            self.assets.append(attrs["href"])
        if tag == "script" and "src" in attrs:
            self.assets.append(attrs["src"])
        if tag == "img":
            self.assets.append(attrs["src"])
            self.images.append(attrs)
        if tag in {"h1", "h2", "h3", "h4", "h5", "h6"}:
            self.headings.append(int(tag[1]))
        if tag == "details":
            self.details += 1
        if tag == "summary":
            self.summaries += 1
        if tag == "time":
            self.update_dates.append(attrs.get("datetime"))


class SiteSmokeTest(unittest.TestCase):
    def setUp(self):
        self.pages = {}
        self.copy = {}
        for relative_path in PAGES:
            path = ROOT / relative_path
            self.copy[path] = path.read_text(encoding="utf-8")
            self.pages[path] = Page()
            self.pages[path].feed(self.copy[path])
        self.page = self.pages[ROOT / "index.html"]
        self.html = self.copy[ROOT / "index.html"]
        self.guide = self.copy[ROOT / "guide.html"]
        self.academy = self.copy[ROOT / "academy.html"]

    def _local_asset(self, page: Path, url_path: str) -> Path:
        relative_path = Path(unquote(url_path))
        self.assertFalse(relative_path.is_absolute())
        target = (page.parent / relative_path).resolve()
        self.assertTrue(target.is_relative_to(ROOT))
        return target

    def test_local_links_resolve(self):
        for path, page in self.pages.items():
            self.assertEqual(len(page.ids), len(set(page.ids)), path.name)
            for link in page.links:
                with self.subTest(page=str(path.relative_to(ROOT)), link=link):
                    self.assertTrue(link)
                    destination = urlsplit(link)
                    if destination.netloc:
                        self.assertEqual(destination.scheme, "https")
                        self.assertIn(link, READING_SOURCES | {DEVELOPER_CREDIT})
                        continue
                    self.assertFalse(destination.scheme)
                    if destination.path:
                        target = self._local_asset(path, destination.path)
                        if target.is_dir():
                            target /= "index.html"
                        if target.is_relative_to(GAME):
                            self.assertTrue(target.is_file())
                            continue
                        self.assertIn(target, self.pages)
                    else:
                        target = path
                    if destination.fragment and destination.fragment != "top":
                        self.assertIn(unquote(destination.fragment), self.pages[target].ids)

    def test_no_preview_or_test_wording_ships(self):
        banned = re.compile(r"redesign preview|not the live site|preview-ribbon|prerelease|test website|placeholder text|lorem ipsum", re.I)
        for path, copy in self.copy.items():
            with self.subTest(page=path.name):
                self.assertNotRegex(copy, banned)
        self.assertFalse((ROOT / "assets" / "preview").exists())

    def test_every_page_shares_the_header_footer_and_fonts(self):
        for path, page in self.pages.items():
            with self.subTest(page=str(path.relative_to(ROOT))):
                copy = self.copy[path]
                self.assertIn('class="skip-link" href="#main"', copy)
                self.assertIn('id="site-nav"', copy)
                self.assertIn('class="nav-play"', copy)
                self.assertIn('class="site-footer"', copy)
                self.assertIn('rel="canonical"', copy)
                self.assertTrue(any(asset.endswith("styles.css") for asset in page.assets))
        css = (ROOT / "styles.css").read_text(encoding="utf-8")
        for font in ("big-shoulders-display", "inter", "pixelify-sans"):
            with self.subTest(font=font):
                self.assertIn(f"assets/fonts/{font}-latin-wght-normal.woff2", css)
                self.assertTrue((ROOT / "assets" / "fonts" / f"{font}-latin-wght-normal.woff2").is_file())
                self.assertTrue((ROOT / "assets" / "fonts" / f"LICENSE-{font}.txt").is_file())
        self.assertNotRegex(css, r"fonts\.googleapis|fonts\.gstatic|@import")

    def test_old_home_page_anchors_move_to_their_new_pages(self):
        script = (ROOT / "legacy-anchors.js").read_text(encoding="utf-8")
        self.assertIn("legacy-anchors.js", self.page.assets)
        for anchor, page in (("guide", "guide.html"), ("first-session", "guide.html"), ("save-backups", "guide.html"),
                             ("academy", "academy.html"), ("payday-lesson", "academy.html"), ("supplier-lesson", "academy.html")):
            with self.subTest(anchor=anchor):
                self.assertNotIn(anchor, self.page.ids)
                self.assertIn(f'"#{anchor}"', script)
                self.assertIn(anchor, self.pages[ROOT / page].ids)

    def test_guide_and_academy_have_their_own_pages(self):
        for link in ("guide.html", "academy.html", "guide.html#first-session", "guide.html#save-backups"):
            self.assertIn(link, self.page.links)
        self.assertTrue(READING_SOURCES.issubset(self.pages[ROOT / "academy.html"].links))
        self.assertIn("guide-search.js", self.pages[ROOT / "guide.html"].assets)
        self.assertIn("academy-supplies.js", self.pages[ROOT / "academy.html"].assets)

    def test_backup_guide_is_linked_from_both_editions(self):
        self.assertIn("Import a save into an empty slot", self.guide)
        for path in EDITION_PAGES:
            self.assertIn("../guide.html#save-backups", self.pages[ROOT / path].links)
            self.assertIn("../guide.html#first-session", self.pages[ROOT / path].links)

    def test_bulk_purchase_example_works_without_the_calculator(self):
        self.assertIn("supplier-example", self.pages[ROOT / "academy.html"].ids)
        self.assertIn("buying as needed costs $288 and leaves $62", self.academy)

    def test_development_updates_and_help_are_linked(self):
        for fragment in ("#updates", "#support", "#engineering", "#fact-sheet", "#faq"):
            self.assertIn(fragment, self.page.links)
        self.assertGreaterEqual(len(self.page.update_dates), 1)
        self.assertTrue(all(self.page.update_dates))
        self.assertEqual(self.page.update_dates, sorted(self.page.update_dates, reverse=True))
        self.assertIn("Internal save and resume test", self.html)
        self.assertIn("The First Trade is playable in your browser", self.html)

    def test_engineering_notes_cite_verifiable_scope(self):
        self.assertIn('id="engineering-title"', self.html)
        self.assertIn("developer leads the product direction", self.html)
        self.assertIn("The full game is still in development.", self.html)

    def test_assets_exist_and_have_text_alternatives(self):
        for path, page in self.pages.items():
            for asset in page.assets:
                with self.subTest(page=str(path.relative_to(ROOT)), asset=asset):
                    self.assertTrue(self._local_asset(path, asset).is_file())
            for image in page.images:
                self.assertIn("alt", image)
                self.assertGreater(int(image["width"]), 0)
                self.assertGreater(int(image["height"]), 0)
                if image["alt"] != "":
                    self.assertTrue(image["alt"].strip())

    def test_semantics(self):
        for path, page in self.pages.items():
            with self.subTest(page=str(path.relative_to(ROOT))):
                self.assertEqual(1, page.headings.count(1))
                self.assertEqual(1, page.headings[0])
                self.assertTrue(all(right <= left + 1 for left, right in zip(page.headings, page.headings[1:])))
                self.assertEqual(page.details, page.summaries)
        self.assertGreater(self.page.details, 0)

    def test_captures_and_screen_art_are_labeled(self):
        self.assertIn("Game screen art", self.html)
        for path in (ROOT / "index.html", ROOT / "editions/first-trade.html"):
            with self.subTest(page=path.name):
                self.assertIn("In game capture", self.copy[path])
                self.assertTrue(any("captures/" in image["src"] for image in self.pages[path].images))

    def test_no_retired_images_are_used(self):
        """The old street captures, district captures and concept painting were replaced."""
        for path, page in self.pages.items():
            for image in page.images:
                with self.subTest(page=str(path.relative_to(ROOT)), src=image["src"]):
                    self.assertNotRegex(image["src"], r"gameplay/|west-loop-street|market-at-dusk|kiln-street-bakery\.webp")

    def test_home_page_shows_labeled_demo_screenshots(self):
        """The screenshots section shows six captures from the demo, each labeled as a screenshot."""
        section = re.search(r'<section class="band" id="screenshots".*?</section>', self.html, re.S)
        self.assertIsNotNone(section)
        shots = re.findall(r'<img src="(assets/screenshots/[a-z-]+\.webp)" alt="([^"]+)"', section.group(0))
        self.assertEqual(6, len(shots))
        self.assertEqual(6, section.group(0).count('<span class="capture-label">In game screenshot</span>'))
        for src, alt in shots:
            with self.subTest(src=src):
                self.assertTrue((ROOT / src).is_file())
                self.assertGreater(len(alt), 30)

    def test_pages_credit_the_game_not_a_person(self):
        """The developer is credited on GitHub only; site pages carry the game's name."""
        for path, page in self.pages.items():
            text = path.read_text(encoding="utf-8")
            with self.subTest(page=str(path.relative_to(ROOT))):
                self.assertNotRegex(text, r"(?i)fernandez|cayetano")
                self.assertIn("&copy; 2026 Life on a Margin. All rights reserved.", text)

    def test_release_state_matches_the_build_on_the_site(self):
        """The First Trade is released and its build is on the site. The full game
        is unreleased, so no page offers a download or links to an installer."""
        release = dict(re.findall(r'data-edition="([a-z-]+)" data-release="([a-z]+)"', self.html))
        self.assertEqual({"first-trade": "released", "life-on-a-margin": "unreleased"}, release)
        self.assertTrue((GAME / "index.html").is_file(), "the demo build must be in play/game/")
        self.assertIn("play/", self.page.links)
        self.assertIn("Available now", self.copy[ROOT / "editions/first-trade.html"])
        self.assertIn("In development", self.copy[ROOT / "editions/life-on-a-margin.html"])
        blocked_text = re.compile(r"\b(download game|download now|install)\b", re.I)
        blocked_href = re.compile(r"(\.exe|\.msi|\.zip|\.dmg|itch\.io|steampowered|/download\b)", re.I)
        for path, copy in self.copy.items():
            with self.subTest(page=str(path.relative_to(ROOT))):
                for href, label in re.findall(r'<a\b[^>]*href="([^"]*)"[^>]*>(.*?)</a>', copy, re.S):
                    self.assertNotRegex(label, blocked_text)
                    self.assertNotRegex(href, blocked_href)
                self.assertNotRegex(copy, r"<button[^>]*>\s*Download")

    def test_edition_comparison(self):
        self.assertIn("Compare the editions", self.html)
        self.assertEqual(1, self.html.count('<span class="table-status is-live">Available now</span>'))
        self.assertEqual(1, self.html.count('<span class="table-status">In development</span>'))

    def test_demo_page_describes_the_west_loop_scope(self):
        demo = self.copy[ROOT / "editions/first-trade.html"]
        self.assertIn("commercial credit case at Mercantile", demo)
        self.assertIn("supplier order with Inez", demo)
        self.assertIn("../play/", self.pages[ROOT / "editions/first-trade.html"].links)

    def test_play_page_loads_the_game_only_on_request(self):
        play = self.copy[ROOT / "play/index.html"]
        self.assertIn('data-src="game/index.html"', play)
        self.assertNotRegex(play, r"<iframe")
        self.assertIn("play.js", " ".join(self.pages[ROOT / "play/index.html"].assets))
        script = (ROOT / "play" / "play.js").read_text(encoding="utf-8")
        self.assertIn('createElement("iframe")', script)

    def test_game_build_fits_github_pages(self):
        files = [path for path in GAME.rglob("*") if path.is_file()]
        self.assertTrue(files)
        for path in files:
            with self.subTest(file=str(path.relative_to(ROOT))):
                self.assertLess(path.stat().st_size, GAME_FILE_LIMIT_MB * 1024 * 1024)
                self.assertNotRegex(path.name, r"\.(gd|tscn|tres|import|godot|cs)$")
        html = (GAME / "index.html").read_text(encoding="utf-8", errors="replace")
        self.assertNotRegex(html, r"https?://(?!www\.w3\.org)")

    def test_home_page_stays_light(self):
        total = len(self.html.encode("utf-8"))
        for asset in self.page.assets:
            total += self._local_asset(ROOT / "index.html", asset).stat().st_size
        self.assertLess(total / 1024, HOME_BUDGET_KB)

    def test_missing_pages_get_a_way_back(self):
        """GitHub Pages serves 404.html at any depth, so every link starts at the site root."""
        page = Page()
        html = (ROOT / "404.html").read_text(encoding="utf-8")
        page.feed(html)
        self.assertIn('name="robots" content="noindex"', html)
        for target in page.links + page.assets:
            with self.subTest(target=target):
                if target.startswith("#"):
                    self.assertIn(target[1:], page.ids)
                    continue
                self.assertTrue(target.startswith("/life-on-a-margin-website/"), target)
                path = ROOT / unquote(urlsplit(target).path).removeprefix("/life-on-a-margin-website/")
                if target.endswith("/") or not path.suffix:
                    path = path / "index.html"
                self.assertTrue(path.exists(), target)


if __name__ == "__main__":
    unittest.main(verbosity=2)
