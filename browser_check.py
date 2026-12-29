"""Local Edge QA. Run after pytest and a production build, from the repository root."""

import os
import socket
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

evidence = Path(".local/evidence")
evidence.mkdir(parents=True, exist_ok=True)

# Screenshots of the real library must not show readable registrations or faces.
BLUR = """addEventListener('DOMContentLoaded', () => {
  const s = document.createElement('style');
  s.textContent = 'img,video,.plate,.lanes span,.readings code,table code,.glyphs,'
    + '.plate-input{filter:blur(7px)!important}.stage svg text{display:none}';
  document.head.append(s);
})"""


def delete_recording(page, navigate):
    """Remove one uploaded recording through the typed confirmation."""
    navigate("Videos")
    page.get_by_role("button", name="Delete second.mp4").click()
    box = page.get_by_role("dialog")
    expect(box.get_by_role("button", name="Delete permanently")).to_be_disabled()
    box.locator("input").fill("second.mp4")
    box.get_by_role("button", name="Delete permanently").click()
    expect(page.get_by_role("link", name="second.mp4", exact=True)).to_have_count(0)


def review(browser, url, upload=False):
    errors = []
    page = browser.new_page(bypass_csp=True, viewport={"width": 1440, "height": 980})
    if not upload:
        page.add_init_script(BLUR)
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.set_default_timeout(18000)
    page.goto(url)

    def navigate(name):
        sections = {"Vehicles": "Plates", "Sightings": "Plates", "Review": "Plates"}
        section = sections.get(name, name)
        page.get_by_role("navigation", name="Main").get_by_role("link", name=section, exact=True).click()
        if name in sections:
            page.get_by_role("navigation", name=section).get_by_role(
                "link", name=name, exact=True
            ).click()

    expect(page.get_by_text("API connected", exact=False)).to_be_visible()
    expect(page.get_by_role("heading", name="Latest sightings")).to_be_visible()
    if upload:
        navigate("Videos")
        chooser = page.locator("input[type=file]")
        chooser.set_input_files({"name": "invalid.mp4", "mimeType": "video/mp4", "buffer": b"invalid"})
        expect(page.get_by_role("alert").filter(has_text="Unreadable or unsupported")).to_be_visible()
        # A trailing MP4 "free" box keeps the clip playable and unique on every run.
        clip = Path(".local/test0.mp4").read_bytes()
        clip += (24).to_bytes(4, "big") + b"free" + os.urandom(16)
        video = {"name": "edge-demo.mp4", "mimeType": "video/mp4", "buffer": clip}
        with page.expect_response(
            lambda r: r.url.endswith("/api/videos") and r.request.method == "POST"
        ) as response:
            chooser.set_input_files(
                [video, dict(video, name="second.mp4", buffer=clip[:-16] + os.urandom(16))]
            )
        assert response.value.status == 202
        jid = response.value.json()["id"]
        expect(page.get_by_text("Uploaded", exact=True)).to_have_count(2)
        page.locator('a[href="#video/' + jid + '"]').first.click()
        page.locator("video").wait_for(timeout=90000)
        navigate("Videos")
        page.locator("input[type=file]").set_input_files(video)
        expect(page.get_by_role("alert").filter(has_text="already uploaded")).to_be_visible()
        navigate("Overview")
    page.locator("table img").first.wait_for()
    page.evaluate("Promise.all(Array.from(document.images).slice(0,3).map(x=>x.decode()))")
    if not upload:
        page.screenshot(path=evidence / "overview.png", full_page=True)
    navigate("Sightings")
    confirmed = page.request.get(url + "/api/sightings?status=confirmed").json()
    plate = next(h["plate"] for h in confirmed if h["vehicle_id"])
    with page.expect_response(lambda r: "plate=" in r.url or "q=" in r.url):
        page.get_by_placeholder("Search registration").fill(plate)
    expect(page.locator("tbody tr")).not_to_have_count(0)
    expect(page.locator("tbody .plate").first).to_be_visible()
    page.locator("tbody a.link").first.click()
    expect(page.get_by_role("heading", name="Detection frame")).to_be_visible()
    page.go_back()
    expect(page.get_by_placeholder("Search registration")).to_have_value(plate)
    page.go_forward()
    expect(page.get_by_role("heading", name="Detection frame")).to_be_visible()
    if not upload:
        expect(page.get_by_text("Next to review")).to_be_visible()
    page.wait_for_function("document.querySelector('video')?.readyState>=1")
    page.locator("video").evaluate("async v=>{v.muted=true; await v.play()}")
    page.wait_for_function("document.querySelector('video').readyState>=2")
    page.wait_for_timeout(450)
    page.locator("video").evaluate("v=>v.pause()")
    assert page.locator("video").evaluate("v=>v.played.length>0 && v.videoWidth>0")
    page.wait_for_function(
        "document.querySelector('.frame').naturalWidth>0 && document.querySelector('.crop').naturalWidth>0"
    )
    if not upload:
        page.screenshot(path=evidence / "sighting.png", full_page=True)
    if upload:
        page.get_by_text("Review identity", exact=True).first.click()
        page.get_by_label("Reviewer", exact=True).fill("QA")
        page.get_by_label("Reason", exact=True).fill("Evidence checked in isolated library")
        page.get_by_text("Save decision").click()
        expect(page.get_by_text("Evidence checked in isolated library")).to_be_visible()
    page.get_by_text("Open vehicle history", exact=False).click()
    expect(page.get_by_text("Linked sightings")).to_be_visible()
    navigate("Vehicles")
    page.get_by_placeholder("Search registration").fill(plate)
    expect(page.locator("tbody .plate")).to_have_count(1)
    if upload:
        delete_recording(page, navigate)
    navigate("Videos")
    page.set_viewport_size({"width": 390, "height": 844})
    expect(page.get_by_text("Processing queue")).to_be_visible()
    assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
    if not upload:
        page.screenshot(path=evidence / "mobile.png", full_page=True)
    page.close()
    assert not errors, errors
    print("Edge PASS", url, "uploaded" if upload else "reviewed", flush=True)


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="msedge", headless=True)
        try:
            if "--upload" in sys.argv:
                with socket.socket() as s:
                    s.bind(("127.0.0.1", 8011))
                env = dict(os.environ, PLATEREADER_SCHEMA="platereader_test")
                srv = subprocess.Popen([sys.executable, "launch.py", "8011"], env=env)
                try:
                    for _ in range(60):
                        if srv.poll() is not None:
                            raise RuntimeError("Test server stopped")
                        try:
                            urllib.request.urlopen("http://127.0.0.1:8011/api/jobs", timeout=2).close()
                            break
                        except OSError:
                            time.sleep(0.5)
                    review(browser, "http://127.0.0.1:8011", True)
                finally:
                    if srv.poll() is None:
                        subprocess.run(["taskkill", "/PID", str(srv.pid), "/T", "/F"], check=True)
                    srv.wait(timeout=15)
            else:
                review(browser, "http://127.0.0.1:8010")
        finally:
            browser.close()
