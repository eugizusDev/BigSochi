"""Check railway map controls and reduced motion in Chrome phone emulation."""
import argparse
from pathlib import Path

from playwright.sync_api import sync_playwright


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("base")
    cli.add_argument("--shots", type=Path, default=Path("out/checks/rail-layer/mobile-map"))
    args = cli.parse_args()
    args.shots.mkdir(parents=True, exist_ok=True)
    url = (args.base.rstrip("/") + "/?meter=1&weather=clear&hour=13&tier=low&backend=webgl"
           "&at=39.7280116,43.5917093&heading=59&agl=.1&scale=1")

    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome", headless=True)
        context = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2,
                                      is_mobile=True, has_touch=True, reduced_motion="reduce")
        page = context.new_page()
        errors = []
        page.on("pageerror", lambda exc: errors.append(str(exc)))
        page.on("console", lambda msg: errors.append(msg.text) if msg.type == "error" else None)
        page.set_default_timeout(90000)
        page.goto(url, wait_until="domcontentloaded")
        page.wait_for_function("window.flightLab && flightLab.settled && !flightLab.requests && !flightLab.pending")
        page.locator("#editor").click()
        page.wait_for_function("panel.open && !atlas.hidden && +chart.dataset.railTrains>0")
        assert page.locator("#railMapPlay").get_attribute("aria-pressed") == "false"
        assert "на паузе" in page.locator("#railMapHint").inner_text()

        for width, height in ((390, 844), (350, 690), (320, 568), (844, 390), (568, 320)):
            page.set_viewport_size({"width": width, "height": height})
            page.locator("#railMapPlay").scroll_into_view_if_needed()
            sizes = page.evaluate("""() => ({
              overflow: panel.scrollWidth > panel.clientWidth,
              buttons: ['railMapLayer','railMapPlay'].map(id => {
                const r=document.getElementById(id).getBoundingClientRect();
                return {width:r.width,height:r.height};
              })
            })""")
            assert not sizes["overflow"], (width, height, sizes)
            assert all(b["width"] >= 44 and b["height"] >= 44 for b in sizes["buttons"]), sizes
            page.screenshot(path=args.shots / f"map-{width}x{height}.jpg", quality=88, scale="css")

        page.set_viewport_size({"width": 390, "height": 844})
        page.locator("#railMapPlay").click()
        assert page.locator("#railMapPlay").get_attribute("aria-pressed") == "true"
        before = page.locator("#railMapClock").inner_text()
        page.wait_for_function("before=>railMapClock.textContent!==before", arg=before)
        page.locator("#railMapPlay").click()
        page.locator("#railMapLayer").click()
        assert page.locator("#chart").get_attribute("data-rail-trains") == "0"
        assert page.locator("#railMapPlay").is_disabled()
        page.locator("#railMapLayer").click()
        assert int(page.locator("#chart").get_attribute("data-rail-trains")) > 0
        # A long route must not strand its launch control below the map.
        # On very small screens scrolling is allowed, but every control must
        # still be reachable without horizontal overflow or tiny tap targets.
        for fx, fy in ((.12, .14), (.75, .2), (.82, .6), (.2, .8)):
            box = page.locator("#chart").bounding_box()
            page.locator("#chart").click(position={"x": box["width"] * fx, "y": box["height"] * fy})
        assert page.locator("#pinList li").count() >= 4
        page.evaluate("panel.scrollTop = 0")
        assert page.evaluate("""() => panel.scrollTop === 0 &&
          launch.getBoundingClientRect().bottom <= panel.getBoundingClientRect().bottom - 4"""), \
            "long-route launch should fit with the reduced-motion preview paused"
        for width, height in ((390, 844), (350, 690), (320, 568), (844, 390), (568, 320)):
            page.set_viewport_size({"width": width, "height": height})
            for selector in ("#launch", "#railMapLayer", "#railMapPlay"):
                page.locator(selector).scroll_into_view_if_needed()
                rect = page.locator(selector).bounding_box()
                assert rect and rect["width"] >= 44 and rect["height"] >= 44, (selector, rect)
                assert rect["x"] >= 0 and rect["y"] >= 0, (selector, rect)
                assert rect["x"] + rect["width"] <= width and rect["y"] + rect["height"] <= height, (selector, rect)
            assert page.evaluate("panel.scrollWidth <= panel.clientWidth"), (width, height)
        assert not errors, errors
        print("Railway map: five viewports, long route, controls and reduced motion: ok", flush=True)
        context.close()
        browser.close()


if __name__ == "__main__":
    main()
