import asyncio
import shutil
import tempfile
import threading
import unittest
from datetime import timedelta
from pathlib import Path

from werkzeug.serving import make_server

from workbench.app import create_app
from workbench.store import Store, today

try:
    from playwright.async_api import async_playwright
except ImportError:
    async_playwright = None

BROWSER = shutil.which("chromium") or shutil.which("google-chrome") or shutil.which("google-chrome-stable")


@unittest.skipUnless(async_playwright and BROWSER, "Playwright and a local Chromium are required")
class InspectorRace(unittest.TestCase):
    def setUp(self):
        tmp = self.enterContext(tempfile.TemporaryDirectory())
        store = Store(Path(tmp))
        published = (today()-timedelta(days=5)).isoformat()
        self.ids = {}
        for n, title in enumerate(["Alpha record", "Beta record"]):
            self.ids[title] = store.ingest(dict(platform="TikTok", account="Race test", title=title,
                published=published, rights="Test fixture",
                url=f"https://www.tiktok.com/@race/video/{n+1}"))
        self.server = make_server("127.0.0.1", 0, create_app(store), threaded=True)
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.addCleanup(self.server.shutdown)
        self.base = f"http://127.0.0.1:{self.server.server_port}/"

    def test_late_detail_after_save_cannot_replace_new_selection(self):
        asyncio.run(self.race())

    async def race(self):
        alpha = self.ids["Alpha record"]
        async with async_playwright() as p:
            browser = await p.chromium.launch(executable_path=BROWSER, args=["--no-sandbox"])
            page = await browser.new_page()
            page.on("dialog", lambda dialog: asyncio.ensure_future(dialog.accept()))
            patched = asyncio.Event()

            async def slow_alpha(route):
                if route.request.method == "PATCH":
                    patched.set()
                elif patched.is_set():
                    await asyncio.sleep(1.5)
                await route.continue_()

            await page.route(f"**/api/videos/{alpha}", slow_alpha)
            await page.goto(self.base)
            await page.locator(".queue-row", has_text="Alpha record").click()
            await page.locator(".detail-head h2", has_text="Alpha record").wait_for()
            await page.get_by_role("button", name="Review", exact=True).click()
            await page.locator("[name=hypothesis]").fill("Saved for alpha")
            async with page.expect_response(lambda r: r.request.method == "PATCH"):
                await page.get_by_role("button", name="Save review").click()
            await asyncio.wait_for(patched.wait(), 5)
            await page.locator("#pane .badge").wait_for()
            await page.locator(".queue-row", has_text="Beta record").click()
            await page.locator(".detail-head h2", has_text="Beta record").wait_for()
            await page.wait_for_timeout(2500)
            self.assertEqual(await page.locator(".detail-head h2").inner_text(), "Beta record")
            self.assertIn(self.ids["Beta record"], await page.locator(".record-id").inner_text())
            await browser.close()


if __name__ == "__main__":
    unittest.main()
