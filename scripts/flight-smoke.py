"""Exercise a running full flight build in Chrome with Playwright for Python.

python scripts/flight-smoke.py http://127.0.0.1:3001/
"""

import argparse
import re
from collections import Counter
from pathlib import Path
from urllib.parse import parse_qs, urlparse

from playwright.sync_api import Page, Route, sync_playwright


def start(page: Page, base: str, query: str, hour: int = 13):
    page.goto(f"{base}?meter=1&hour={hour}&{query}")
    page.wait_for_function("window.flightLab && flightLab.settled && !flightLab.pending && !flightLab.requests")
    assert page.evaluate("flightLab.model === 'Yaraltay' && !flightLab.failed")
    page.locator("#play").click()
    page.wait_for_function("flightLab.mode === 'flying'")


def summit(page: Page, base: str):
    start(page, base, "at=39.844,43.5503&heading=232&agl=.28&tier=high")
    assert page.evaluate("flightLab.site") == "Большой Ахун"
    page.keyboard.press("e")
    page.wait_for_function("flightLab.perch === 'sitting'")
    assert page.evaluate("flightLab.speed === 0 && flightLab.agl === 0")
    page.keyboard.down("d")
    page.wait_for_function("flightLab.survey === 12")
    page.keyboard.up("d")
    page.wait_for_function("document.querySelector('#chapter').textContent.includes('12/12')")
    page.keyboard.press("v")
    page.wait_for_function("flightLab.view === 'eye'")
    page.keyboard.press("e")
    page.wait_for_function("!flightLab.perch && flightLab.speed > 0 && flightLab.agl >= .12")
    for mode in ["wide", "bird"]:
        page.keyboard.press("v")
        page.wait_for_function("m=>flightLab.view === m", arg=mode)
    page.locator("#play").click()
    page.wait_for_function("flightLab.mode === 'paused'")
    elapsed = page.evaluate("flightLab.elapsed")
    page.keyboard.press("r")
    page.keyboard.press("v")
    page.wait_for_function("flightLab.view === 'eye'")
    assert page.evaluate("!flightLab.figure && flightLab.elapsed") == elapsed
    page.reload()
    page.wait_for_function("window.flightLab")
    page.keyboard.press("j")
    assert "Большой Ахун" in page.locator("#log p").filter(has_text="Большой Ахун").last.inner_text()


def dance(page: Page, base: str):
    start(page, base, "trial=dance&tier=high")
    assert parse_qs(urlparse(page.url).query)["trial"] == ["dance"]
    for key, figure in [("f", "pirouette"), ("r", "roll"), ("w+f", "loop")]:
        previous = page.evaluate("flightLab.score")
        page.keyboard.press(key)
        page.wait_for_function("kind=>flightLab.figure===kind", arg=figure, timeout=4000)
        page.wait_for_function("!flightLab.figure")
        assert page.evaluate("flightLab.run.points === flightLab.score && flightLab.score") > previous


def dive(page: Page, base: str):
    start(page, base, "trial=dive&tier=high")
    page.keyboard.down("s")
    page.wait_for_function("flightLab.stoop > .9 && flightLab.speed > 200")
    page.wait_for_function("flightLab.run.deepM >= 1500")
    page.keyboard.up("s")
    page.keyboard.down("w")
    page.wait_for_function("flightLab.mode === 'done'")
    page.keyboard.up("w")
    page.wait_for_function("document.getElementById('readout').textContent.includes('3/3')")
    page.reload()
    page.wait_for_function("window.flightLab")
    page.keyboard.press("j")
    assert "Пике над Чёрным морем · 3/3" in page.locator("#log").inner_text()


def low(page: Page, base: str):
    start(page, base, "trial=low&tier=low&backend=webgl")
    assert page.evaluate("flightLab.backend") == "WebGL 2"
    page.wait_for_function("flightLab.run.lowS > 15")
    page.keyboard.down("w")
    page.wait_for_function("flightLab.mode === 'done'")
    page.keyboard.up("w")
    assert page.evaluate("flightLab.run.lowS") >= 15


def soar(page: Page, base: str):
    start(page, base, "trial=soar&tier=high")
    page.wait_for_function("flightLab.columns > 0 && flightLab.lift > 2")
    page.wait_for_function("flightLab.run.bestM > 3")
    best = page.evaluate("flightLab.run.bestM")
    page.keyboard.down("Shift")
    page.wait_for_function("flightLab.run.liftedM === 0")
    page.keyboard.up("Shift")
    assert page.evaluate("flightLab.run.bestM") >= best


def circuit(page: Page, base: str):
    # One quarter stick gives ~12.7 degrees/second at cruise. This exercises
    # both the real drag calibration and the fine keyboard turn across north.
    start(page, base, "trial=round&tier=high&backend=webgl")
    assert page.evaluate("flightLab.aa === 'msaa' && flightLab.streets > 0")
    page.mouse.move(640, 380)
    page.mouse.down()
    try:
        page.mouse.move(620, 380)
        page.wait_for_function("flightLab.run?.sumDeg < -180")
    finally:
        page.mouse.up()
    page.keyboard.down("z")
    try:
        page.wait_for_function("flightLab.mode === 'done'", timeout=24000)
    finally:
        page.keyboard.up("z")
    assert page.evaluate("flightLab.run.sumDeg <= -358 && flightLab.elapsed <= 35")
    assert "3/3" in page.locator("#readout").inner_text()


def photograph(page: Page, base: str):
    start(page, base, "trial=photo&tier=high", hour=9)
    with page.expect_download():
        page.keyboard.press("p")
    assert "вне кадра" in page.locator("#event").inner_text()
    page.wait_for_function("flightLab.elapsed > 4.8")
    page.locator("#play").click()
    page.wait_for_function("flightLab.mode === 'paused' && flightLab.settled")
    elapsed = page.evaluate("flightLab.elapsed")
    with page.expect_download() as shot:
        page.locator("#photo").click()
    assert shot.value.path().read_bytes().startswith(b"\xff\xd8\xff")
    page.wait_for_function("flightLab.mode === 'done'")
    assert page.evaluate("flightLab.elapsed") == elapsed
    assert "3/3" in page.locator("#readout").inner_text()
    page.reload()
    page.wait_for_function("window.flightLab")
    page.keyboard.press("j")
    assert "Утро в порту · 3/3" in page.locator("#log").inner_text()


def postcard(page: Page, base: str):
    """Choose the daily flight on a fixed Sochi morning; invite a fresh browser."""
    page.goto(f"{base}?meter=1&weather=fog&hour=21&tier=high&trip=shore")
    page.wait_for_function("window.flightLab")
    # Date.now controls the calendar, never the game's animation clock.
    page.evaluate("""() => {
        Date.now = () => Date.parse('2026-12-14T06:00:00Z');
        Object.defineProperties(navigator, {
            clipboard: {value: undefined},
            canShare: {value: data => data.files[0].type === 'image/jpeg'},
            share: {value: async data => { window.sentCard = [data.url, data.files[0].size]; }}
        });
    }""")
    page.locator("#missions").click()
    daily = page.locator("#routes .daily")
    assert "Утро в порту" in daily.inner_text()
    daily.click()
    page.wait_for_function("flightLab.trial === 'photo' && flightLab.settled && !flightLab.pending")
    assert page.locator("#hour").input_value() == "9" and page.locator("#weather").input_value() == "clear"
    page.locator("#play").click()
    page.wait_for_function("flightLab.elapsed > 5")
    page.locator("#play").click()
    with page.expect_download():
        page.keyboard.press("p")
    page.wait_for_function("flightLab.mode === 'done'")
    assert "серия дней: 1" in page.locator("#readout").inner_text()
    page.locator("#share").click()
    page.wait_for_function("document.querySelector('#preview').naturalWidth === 1280")
    page.locator("#send").click()
    link, size = page.evaluate("window.sentCard")
    assert size > 10000 and urlparse(link).path == urlparse(base).path
    assert parse_qs(urlparse(link).query) == {"trial": ["photo"], "beat": ["3"], "hour": ["9"]}
    page.locator("#copy").click()
    assert page.locator("#address").is_visible() and page.locator("#address").input_value() == link
    page.locator("#close").click()
    page.keyboard.press("j")
    assert "Сегодня: 3/3 · серия дней: 1" in page.locator("#log").inner_text()
    # The invitation must never award the sender's feathers to the recipient.
    friend = page.context.browser.new_page()
    try:
        friend.goto(link)
        friend.locator("body[data-state=ready] #chapter").filter(has_text="Вызов друга").wait_for()
        assert "Утро в порту" in friend.locator("#mission").inner_text()
        friend.keyboard.press("j")
        assert "Утро в порту · 0/3" in friend.locator("#log").inner_text()
    finally:
        friend.close()


def boundary(page: Page, base: str):
    start(page, base, "at=44.69,43.6&heading=90&agl=.75&tier=high")
    assert page.evaluate("flightLab.trip === 'free' && !flightLab.auto && flightLab.photos > 0")
    page.keyboard.down("Shift")
    page.wait_for_function("flightLab.radius > 399.9")
    page.wait_for_function("document.querySelector('#event').textContent.includes('400')")
    page.keyboard.up("Shift")
    page.wait_for_function("flightLab.radius < 399")
    assert page.evaluate("flightLab.beacons === 0 && !flightLab.failed")
    page.locator("#editor").click()
    page.locator("#region").click()
    page.locator("#clear").click()
    page.locator("#placeQuery").fill("Моздок")
    page.locator("#placeQuery").press("Enter")
    page.locator("#matches button").first.click()
    page.locator("#launch").click()
    page.wait_for_function("flightLab.regional > 0 && flightLab.radius < 386 && !flightLab.pending")
    assert page.evaluate("flightLab.mode === 'flying' && flightLab.trip === 'free'")


def crossing(page: Page, base: str):
    """Cross the old map edge and stream the full six-beacon Caucasus flight."""
    start(page, base, "trip=caucasus&tier=high")
    assert page.evaluate("flightLab.masks > 0 && flightLab.photos > 0")
    page.evaluate("""() => {
        window.crossing = {requests:0, failed:0, minAgl:Infinity, peak:0, frames:0};
        const stats = window.crossing;
        const collect = () => {
            const s = window.flightLab;
            stats.requests = Math.max(stats.requests, s.requests);
            stats.failed = Math.max(stats.failed, s.failed);
            stats.minAgl = Math.min(stats.minAgl, s.agl);
            stats.peak = Math.max(stats.peak, s.ground);
            stats.frames++;
            if (s.mode === 'flying') requestAnimationFrame(collect);
        };
        collect();
    }""")
    page.keyboard.down("Shift")
    page.wait_for_function("flightLab.mode === 'done' && flightLab.settled && !flightLab.pending", timeout=175000)
    page.keyboard.up("Shift")
    stats = page.evaluate("window.crossing")
    assert stats["requests"] <= 4 and stats["failed"] == 0
    assert stats["minAgl"] >= .11999 and stats["peak"] > 5
    assert page.evaluate("flightLab.beacons === 6 && flightLab.regional > 0 && Math.abs(flightLab.radius - 385) < 1")
    print(f"  {page.evaluate('flightLab.backend')}, {stats['frames']} frames, peak {stats['peak']:.2f} km")


def quality(page: Page, base: str):
    start(page, base, "at=39.955,43.3945&heading=7&agl=.125&tier=high")
    assert page.evaluate("flightLab.masks > 0 && flightLab.streets > 0 && flightLab.buildings > 1000")
    page.locator("#settings").click()
    page.select_option("#camera", "wide")
    page.select_option("#scale", "1")
    page.locator("#toggleRadar").click()
    page.locator("#trees").uncheck()
    page.select_option("#quality", "low")
    page.locator("#saveSky").click()
    page.wait_for_function("window.flightLab && flightLab.tier === 'low' && flightLab.settled && !flightLab.pending")
    assert page.evaluate("flightLab.trip === 'free' && Math.abs(flightLab.lng - 39.955) < .00001")
    assert page.evaluate("flightLab.view === 'wide' && !flightLab.trees && !flightLab.masks && !flightLab.streets && !flightLab.failed")
    link = parse_qs(urlparse(page.url).query)
    assert link["camera"] == ["wide"] and link["scale"] == ["1"]
    assert page.locator("#radar").is_hidden() and page.locator("#scale").input_value() == "1"


def atlas(page: Page, base: str):
    start(page, base, "trip=shore&tier=high")
    assert page.evaluate("flightLab.quays > 0 && flightLab.masks > 0")
    page.keyboard.press("m")
    page.wait_for_function("flightLab.mode === 'paused'")
    assert page.locator("#profile").is_visible()
    assert page.locator("#chart").bounding_box()["y"] + page.locator("#chart").bounding_box()["height"] <= page.locator("#zoomIn").bounding_box()["y"]
    page.locator("#region").click()
    page.locator("#pinList li").nth(1).locator("button").first.click()
    page.wait_for_function("!+chart.dataset.regional && +chart.dataset.local > 0 && chart.dataset.loading === 'false'")
    page.locator("[data-map=terrain]").click()
    page.locator("#clear").click()
    page.locator("#placeQuery").fill("Эльбрус")
    page.locator("#placeQuery").press("Enter")
    page.locator("#matches button").first.click()
    page.wait_for_function("+chart.dataset.regional > 0 && !+chart.dataset.local && chart.dataset.loading === 'false'")
    assert page.locator("#launch").inner_text() == "Взлететь здесь"
    page.locator("#close").click()
    page.wait_for_function("flightLab.mode === 'flying' && !flightLab.requests")
    assert page.evaluate("flightLab.radius < 8 && flightLab.trip === 'shore'")


def journey(page: Page, base: str):
    start(page, base, "trip=shore&tier=high")
    page.keyboard.down("q")
    page.wait_for_function("flightLab.sight === 1 && document.querySelector('.landmark.unfound:not([hidden]), .landmark.air:not([hidden]), .landmark.river:not([hidden])')")
    page.keyboard.up("q")
    page.wait_for_function("flightLab.beacons === 1 && flightLab.sight === 0")
    page.reload()
    page.wait_for_function("window.flightLab")
    page.keyboard.press("j")
    page.locator("#log .resume").filter(has_text="Морской вокзал").click()
    page.wait_for_function("flightLab.mode === 'flying' && flightLab.beacons === 1")
    assert page.evaluate("flightLab.score === 150 && flightLab.elapsed > 3 && Math.abs(flightLab.lng - 39.718525) < .02")
    # East-southeast towards Akhun, not back along the initial leg from the sea.
    assert page.evaluate("flightLab.auto && flightLab.heading > 90 && flightLab.heading < 125")
    page.wait_for_function("flightLab.lng > 39.727 && flightLab.lat < 43.58")
    page.keyboard.press("n")
    assert page.locator("#radar").is_hidden()
    page.keyboard.press("n")
    assert page.locator("#radar").is_visible()


def outage(page: Page, base: str):
    # A bad image may be an HTML error page with HTTP 200 on a shared host.
    # Fail one DEM permanently; the overview must still support manual flight.
    attempts: Counter[str] = Counter()
    raster = re.compile(r"/(region|satellite)/\d+-\d+\.(png|jpg|webp)\?")
    broken = "/region/52-28.png"

    def interrupt(route: Route):
        path = urlparse(route.request.url).path
        attempts[path] += 1
        if path.endswith(broken) or ("/satellite/" in path and attempts[path] == 1):
            route.fulfill(status=200, content_type="text/html", body="Unavailable")
        else:
            route.continue_()

    page.route(raster, interrupt)
    try:
        page.goto(f"{base}?meter=1&hour=13&tier=high&at=42.448,43.285&heading=352&agl=.45")
        page.wait_for_function("window.flightLab && flightLab.settled && !flightLab.pending && !flightLab.requests")
        assert page.evaluate("flightLab.failed === 1 && flightLab.photos > 0 && flightLab.ground > 1")
        assert any(p.endswith(broken) and n == 2 for p, n in attempts.items())
        assert all(n == 2 for p, n in attempts.items() if "/satellite/" in p)
        page.locator("#play").click()
        page.wait_for_function("flightLab.lat > 43.287 && flightLab.agl >= .12")
    finally:
        page.unroute(raster, interrupt)


def touch(page: Page, base: str):
    cdp = page.context.new_cdp_session(page)
    cdp.send("Emulation.setTouchEmulationEnabled", {"enabled": True, "maxTouchPoints": 2})
    page.set_viewport_size({"width": 390, "height": 844})

    def dispatch(kind: str, *points):
        cdp.send("Input.dispatchTouchEvent", {
            "type": kind, "touchPoints": [{"x": x, "y": y, "id": i} for i, (x, y) in enumerate(points)],
        })

    try:
        start(page, base, "trip=ridge&backend=webgl")
        assert page.evaluate("flightLab.tier === 'low' && flightLab.backend === 'WebGL 2'")
        dispatch("touchStart", (130, 450))
        dispatch("touchMove", (221, 404))
        page.wait_for_function("!flightLab.auto && flightLab.bank > .35")
        boost = page.locator("#boost").bounding_box()
        dispatch("touchStart", (221, 404), (boost["x"] + boost["width"]/2, boost["y"] + boost["height"]/2))
        page.wait_for_function("flightLab.speed > 160 && flightLab.bank > .35")
        dispatch("touchEnd")
        page.wait_for_function("Math.abs(flightLab.bank) < .1 && flightLab.speed < 150")
        page.locator("#settings").click()
        for layer in ("trees", "streams", "buildings"):
            page.locator(f"#{layer}").uncheck()
        page.locator("#saveSky").click()
        page.wait_for_function("flightLab.mode === 'flying' && !flightLab.trees && !flightLab.streams")
        page.locator("#editor").click()
        # A map intercepts drag gestures. If it fills the entire short screen,
        # landscape phone users cannot scroll down to reach the zoom controls.
        page.set_viewport_size({"width": 567, "height": 320})
        page.wait_for_function("""() => {
            const map = chart.getBoundingClientRect(), tools = zoomIn.getBoundingClientRect();
            return map.top >= 0 && map.bottom <= tools.top &&
                tools.bottom <= panel.getBoundingClientRect().bottom && panel.scrollWidth <= panel.clientWidth;
        }""")
        page.set_viewport_size({"width": 390, "height": 844})
        page.locator("#pinList li").nth(1).locator("button").first.click()
        page.wait_for_function("+chart.dataset.local > 0 && chart.dataset.loading === 'false'")
        chart = page.locator("#chart").bounding_box()
        x, y = chart["x"] + chart["width"]/2, chart["y"] + chart["height"]/2
        dispatch("touchStart", (x-40, y), (x+40, y))
        dispatch("touchMove", (x-80, y), (x+80, y))
        dispatch("touchEnd")
        assert page.locator("#pinList li").count() == 5
        dispatch("touchStart", (x, y))
        dispatch("touchMove", (x+64, y))
        dispatch("touchEnd")
        link = page.locator("#routeLink").get_attribute("href")
        points = parse_qs(urlparse(link).query)["wp"][0].split("_")
        lat, lng = map(float, points[1].split(","))
        # A doubled zoom halves the geographic displacement for the same drag.
        assert len(points) == 5 and abs(lat - 43.72744) < .0005
        assert abs(lng - 40.1244 - (1.4/16)*64/chart["width"]) < .0008
        assert page.evaluate("panel.scrollTop === 0 && launch.getBoundingClientRect().bottom <= innerHeight")
        page.locator("#launch").click()
        page.wait_for_function("flightLab.mode === 'flying' && flightLab.trip === 'plan'")
        assert parse_qs(urlparse(page.url).query)["wp"][0] == "_".join(points)
    finally:
        cdp.send("Emulation.setTouchEmulationEnabled", {"enabled": False})
        cdp.detach()
        page.set_viewport_size({"width": 1280, "height": 760})


def main():
    cases = {case.__name__: case for case in (summit, dance, dive, low, soar, circuit, photograph, postcard, boundary,
                                             outage, touch, quality, atlas, journey, crossing)}
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("base")
    cli.add_argument("--cases", choices=cases, nargs="+", default=list(cases))
    cli.add_argument("--shots", type=Path)
    args = cli.parse_args()
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome", headless=True)
        page = browser.new_page(viewport={"width": 1280, "height": 760})
        errors: list[str] = []
        page.on("pageerror", lambda exc: errors.append(str(exc)))
        page.on("console", lambda msg: errors.append(msg.text) if msg.type in ("error", "warning") else None)
        for name in args.cases:
            try:
                cases[name](page, args.base)
                assert not errors, errors[:3]
                print(f"{name}: ok", flush=True)
            except Exception:
                print(page.evaluate("window.flightLab"), errors[:3], flush=True)
                raise
            finally:
                if args.shots:
                    page.screenshot(path=args.shots / f"{name}.jpg", quality=92)
        browser.close()


if __name__ == "__main__":
    main()
