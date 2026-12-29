"""Read-only regression checks on a populated Number Plate Reader library. Stop our own process tree on exit."""

import re
import subprocess
import sys
import time
import zipfile

from playwright.sync_api import expect, sync_playwright

from browser_check import BLUR, evidence, review

STATES = ("confirmed", "uncertain", "unreadable")


def policy(browser, url, routes):
    """Load every page with the content security policy enforced and report violations."""
    p = browser.new_page()
    errors = []
    p.on("console", lambda m: m.type == "error" and errors.append(m.text))
    for route in routes:
        p.goto(url + "/#" + route)
        p.wait_for_timeout(900)
    assert not errors, errors
    p.close()
    print("Content security policy clean", flush=True)


def interactions(p, url, jobs):
    """Removed features stay gone; sorting, preview, layout, zoom and steady tabs work."""
    p.goto(url + "/#overview")
    p.locator(".flow canvas").wait_for()
    assert p.locator(".flow-from a").count() > 0 and p.locator(".flow-to a").count() > 0
    # Pointing at a line of light shows its plate and pressing it opens the sighting.
    light = p.locator(".flow canvas").bounding_box()
    p.mouse.move(light["x"] + light["width"] * 0.8, light["y"] + light["height"] * 0.15)
    expect(p.locator(".flow-card .tag")).to_be_visible()
    p.mouse.down()
    p.mouse.up()
    expect(p.get_by_role("heading", name="Detection frame")).to_be_visible()
    p.goto(url + "/#overview")
    p.locator(".flow canvas").wait_for()
    for name in ("Dataset", "Insights", "System"):
        assert p.get_by_role("link", name=name).count() == 0
    for name in ("Search", "Blur", "Keyboard shortcuts"):
        assert p.locator("header.topbar").get_by_role("button", name=name).count() == 0
    for title in ("Recognition outcome", "System health", "Activity", "Processing time"):
        assert p.get_by_role("heading", name=title).count() == 0
    # A solid plate appears only when a registration is pressed, and closes again.
    assert p.locator(".embossed").count() == 0
    key = p.locator(".hits .plate-key").first
    text = key.inner_text()
    key.click()
    pop = p.get_by_role("dialog", name="Number plate")
    expect(pop.locator(".plate")).to_contain_text(text)
    p.keyboard.press("Escape")
    expect(pop).to_have_count(0)
    p.keyboard.press("Control+k")
    assert p.get_by_role("dialog").count() == 0
    p.goto(url + "/#sightings")
    p.locator("tbody img").first.wait_for()
    for label in ("Status", "Sort", "Uploaded from", "Minimum OCR %"):
        assert p.locator(".filters").get_by_label(label).count() == 0
    with p.expect_response(lambda r: "sort=plate" in r.url):
        p.get_by_role("button", name="Registration", exact=True).click()
    p.locator("tbody tr").first.locator("td").nth(3).click()
    drawer = p.get_by_role("dialog", name="Sighting preview")
    expect(drawer.get_by_role("link", name="Review")).to_be_visible()
    assert drawer.get_by_role("link", name="Full evidence").count() == 0
    p.screenshot(path=evidence / "drawer.png", animations="disabled")
    p.keyboard.press("Escape")

    # The section tabs must not move when moving between Sightings and Review.
    tabs = p.get_by_role("navigation", name="Plates")
    before = tabs.bounding_box()
    tabs.get_by_role("link", name="Review").click()
    for _ in range(12):
        assert tabs.bounding_box() == before, (tabs.bounding_box(), before)
        p.wait_for_timeout(100)
    p.locator(".review-form").wait_for()
    assert tabs.bounding_box() == before

    # Every reading has a Use button, and pressing one visibly fills the form.
    for title in ("Why this outcome", "Frame evidence"):
        assert p.get_by_role("heading", name=title).count() == 0
    assert p.locator(".review-form input[type=checkbox]").count() == 0
    expect(p.get_by_role("heading", name="Detection frame")).to_be_visible()
    # Red brackets lock on to the plate and its crop opens as a solid plate.
    p.locator(".detection").scroll_into_view_if_needed()
    expect(p.locator(".detection .bracket")).to_have_count(4)
    p.locator(".detection .pull").click()
    expect(pop).to_be_visible()
    pop.get_by_role("button", name="Close").click()
    expect(pop).to_have_count(0)
    readings = p.locator("main table tbody tr")
    buttons = readings.get_by_role("button", name="Use")
    assert buttons.count() == readings.count() > 0
    for i in range(buttons.count()):
        text = readings.nth(i).locator("code").inner_text()
        buttons.nth(i).scroll_into_view_if_needed()
        buttons.nth(i).click()
        field = p.locator(".review-form .plate-input")
        expect(field).to_have_value(text)
        expect(field).to_be_focused()
        expect(field).to_be_in_viewport()
    for route in ("overview", "videos", "investigate", "sightings", "vehicles", "review"):
        p.goto(url + "/#" + route)
        p.wait_for_timeout(900)
        shown = p.locator("body").inner_text()
        assert not re.search(r"\bframes?\b", shown.replace("Detection frame", ""), re.I), route

    p.goto(url + "/#videos")
    assert p.get_by_label("Processing status").count() == 0
    p.get_by_role("button", name="Grid").click()
    expect(p.locator(".library.grid-view .job")).to_have_count(len(jobs))
    p.wait_for_function("Array.from(document.images).every(i=>i.complete)")
    p.screenshot(path=evidence / "videos-grid.png")
    p.get_by_role("button", name="List").click()
    p.goto(url + "/#investigate")
    p.get_by_label("Timeline zoom").fill("4")
    for name in ("3D map", "Annotated render"):
        assert p.get_by_role("button", name=name).count() == 0
    assert p.locator(".inspector").get_by_role("link", name="Full evidence").count() == 0
    assert p.locator(".scroller").evaluate("e=>e.scrollWidth>e.clientWidth*3")
    timeline = p.locator(".timeline-panel").bounding_box()
    assert timeline["width"] > 1000 and timeline["y"] < 900
    p.screenshot(path=evidence / "investigate.png")
    p.get_by_role("button", name="Dark theme").click()
    assert p.evaluate("document.documentElement.dataset.theme") == "dark"
    p.goto(url + "/#overview")
    p.locator(".flow canvas").wait_for()
    p.screenshot(path=evidence / "dark.png", animations="disabled", full_page=True)
    p.get_by_role("button", name="Dark theme").click()
    print("Interactions PASS", flush=True)


def inspect(browser, url):
    p = browser.new_page(bypass_csp=True, viewport={"width": 1440, "height": 960})
    p.set_default_timeout(12000)
    errors = []
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.on("console", lambda m: m.type == "error" and errors.append(m.text))
    p.add_init_script(BLUR)

    def get(path):
        return p.request.get(url + "/api/" + path).json()

    hits = get("sightings")
    jobs = get("jobs")
    vs = get("vehicles")
    stats = get("summary")
    print(stats, flush=True)
    assert (
        len(jobs) == stats["videos"] and len(vs) == stats["vehicles"] and len(hits) == stats["sightings"]
    )
    assert sum(h["reads"] for h in hits) == stats["reads"]
    linked = next(h for h in hits if h["vehicle_id"])
    pending = sum(h["status"] != "confirmed" and not h["reviewed"] for h in hits)
    visited = []
    for route, selector in [
        ("overview", ".flow canvas"),
        ("videos", ".job"),
        ("investigate/" + linked["job_id"], ".lanes .span"),
        ("vehicles", "tbody .plate"),
        ("vehicle/" + str(linked["vehicle_id"]), ".appearances img"),
        ("sightings", "tbody img"),
        ("detail/" + str(linked["id"]), ".frame"),
        ("review", ".review-form"),
    ]:
        name = route.split("/")[0]
        visited.append(route)
        p.goto(url + "/#" + route)
        p.locator(selector).first.wait_for()
        p.wait_for_function(
            "Array.from(document.images).slice(0,4).every(i=>i.complete && i.naturalWidth>0)"
        )
        if name == "overview":
            expected = [len(jobs), len(hits)] + [stats[s] for s in STATES]
            expected.append(sum(h["reviewed"] for h in hits))
            assert list(map(int, p.locator(".stat strong").all_inner_texts())) == expected
        if name == "review":
            assert p.locator(".queue-list li").count() == pending
        if name == "sightings":
            with p.expect_download() as dl:
                p.get_by_text("Export CSV", exact=False).click()
            assert len(dl.value.path().read_text().splitlines()) == len(hits) + 1
            expect(p.get_by_text("Page 1 of")).to_be_visible()
            p.get_by_role("button", name="Next", exact=True).click()
            expect(p.get_by_text("Page 2 of")).to_be_visible()
            p.get_by_role("button", name="Clear filters").click()
            p.locator("tbody input[type=checkbox]").first.check()
            with p.expect_download() as dl:
                p.get_by_text("Export evidence (up to 40)").click()
            with zipfile.ZipFile(dl.value.path()) as z:
                names = z.namelist()
                assert {"report.html", "metadata.json", "SHA256SUMS.txt"} <= set(names), names
                assert any(n.endswith("clip.mp4") for n in names), names
        if name == "investigate":
            p.wait_for_function("document.querySelector('video')?.readyState>=1")
            p.locator(".lanes .span").last.click()
            p.wait_for_function(
                "document.querySelector('video').readyState>=2 && !document.querySelector('video').seeking "
                "&& document.querySelector('video').currentTime>0"
            )
            p.locator(".stage rect").first.wait_for()
            before = p.locator("video").evaluate("v=>v.currentTime")
            p.get_by_role("button", name="Step forward").click()
            p.wait_for_function(f"document.querySelector('video').currentTime>{before}")
            expect(p.locator(".inspector .plate").first).to_be_visible()
        p.evaluate("window.scrollTo(0,0)")
        for w in (1440, 390):
            p.set_viewport_size({"width": w, "height": 960})
            p.wait_for_timeout(150)
            assert p.evaluate("document.documentElement.scrollWidth<=innerWidth"), (name, w)
            p.screenshot(path=evidence / f"{name}-{w}.png", full_page=True)
        p.set_viewport_size({"width": 1440, "height": 960})
        print(name, flush=True)
    interactions(p, url, jobs)
    assert not errors, errors
    p.close()
    policy(browser, url, visited)


if __name__ == "__main__":
    url = "http://127.0.0.1:8010"
    with open(".local/server.log", "w") as log:
        proc = subprocess.Popen([sys.executable, "launch.py"], stdout=log, stderr=log)
        try:
            with sync_playwright() as pw:
                browser = pw.chromium.launch(channel="msedge")
                for _ in range(60):
                    if proc.poll() is not None:
                        raise RuntimeError("Launch failed")
                    if "Worker ready" in open(".local/server.log").read():
                        break
                    time.sleep(0.5)
                else:
                    raise TimeoutError()
                inspect(browser, url)
                review(browser, url)
                browser.close()
        finally:
            if proc.poll() is None:
                subprocess.run(["taskkill", "/PID", str(proc.pid), "/T", "/F"], check=True)
            proc.wait(timeout=15)
