"""Exercise a running full flight build in Chrome with Playwright for Python.

python scripts/flight-smoke.py http://127.0.0.1:3001/
"""

import argparse
import re
from collections import Counter
from contextlib import contextmanager
from pathlib import Path
from urllib.parse import parse_qs, urlparse

from playwright.sync_api import Browser, Page, Route, sync_playwright


@contextmanager
def flight_page(browser: Browser):
    # Each case owns its storage and releases the previous scene's GPU resources.
    with browser.new_page(viewport={"width": 1280, "height": 760}) as page:
        errors: list[str] = []
        page.on("pageerror", lambda exc: errors.append(str(exc)))
        page.on("console", lambda msg: errors.append(msg.text) if msg.type in ("error", "warning") else None)
        try:
            yield page
            assert not errors, errors[:3]
        except Exception:
            if not page.is_closed():
                print(page.evaluate("window.flightLab"), errors[:3], flush=True)
            raise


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
    assert page.evaluate("flightLab.area > 400")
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


def ledge(page: Page, base: str):
    """Track the actual ankle pair and its point on the rock through a full orbit."""
    start(page, base, "at=40.110036,43.734284&heading=125&agl=.15&tier=high")
    assert page.evaluate("flightLab.site") == "Скальный уступ"
    page.click("#land")
    page.wait_for_function("flightLab.perch === 'sitting'")
    page.evaluate("""() => {
        window.orbit = [];
        function record() {
            const {heading,anchor,lng,lat} = flightLab;
            orbit.push({heading,anchor,lng,lat});
            if (heading < orbit[0].heading + 360) requestAnimationFrame(record);
        }
        record();
    }""")
    page.keyboard.down("d")
    page.keyboard.down("w")
    page.wait_for_function("flightLab.heading > orbit[0].heading + 90")
    page.keyboard.up("w")
    page.keyboard.down("s")
    page.wait_for_function("flightLab.heading > orbit[0].heading + 225")
    page.keyboard.up("s")
    page.wait_for_function("orbit.at(-1).heading >= orbit[0].heading + 360")
    page.keyboard.up("d")
    assert page.evaluate("""orbit.every(({anchor:a,lng,lat}) =>
        lng === orbit[0].lng && lat === orbit[0].lat && a.errorM < .01 &&
        a.at.every((v,i)=>v===orbit[0].anchor.at[i]) &&
        Math.abs(a.u-.5)<.01 && a.v>.4 && a.v<.95)""")
    assert page.evaluate("Math.max(...orbit.map(r=>r.anchor.v))-Math.min(...orbit.map(r=>r.anchor.v)) > .08")
    page.click("#settings")
    for scale in ("1", "3", "5"):
        page.select_option("#scale", scale)
        page.wait_for_function("""s => flightLab.anchor.errorM < .01 &&
            Math.abs(flightLab.anchor.at[1]-.014 - (orbit[0].anchor.at[1]-.014)*s/1.7)<1e-5""", arg=int(scale))
    page.select_option("#camera", "wide")
    page.click("#saveSky")
    page.wait_for_function("flightLab.view === 'wide' && flightLab.mode === 'flying' && flightLab.anchor.errorM < .01")
    page.keyboard.press("p")
    with page.expect_download() as shot:
        page.locator("#photoShutter").click()
    assert shot.value.path().stat().st_size > 10000
    page.locator("#photoClose").click()
    page.keyboard.press("q")
    page.wait_for_function("flightLab.anchor.errorM < .01 && flightLab.perch === 'sitting'")


def sight(page: Page, base: str):
    start(page, base, "at=40.19,43.67&heading=86&agl=.29&tier=high&weather=clear")
    page.wait_for_function("flightLab.settlement === 'Красная Поляна' && flightLab.surveyed === 0")
    page.keyboard.down("q")
    page.wait_for_function("flightLab.sight === 1 && flightLab.progress > .32 && flightLab.noticed > 0")
    page.keyboard.up("q")
    page.wait_for_function("flightLab.sight === 0 && vision.hidden")
    assert page.evaluate("flightLab.surveyed === 0 && flightLab.progress > .32")
    page.keyboard.down("q")
    page.wait_for_function("flightLab.surveyed === 1 && scan.textContent.includes('Обследовано')")
    assert page.evaluate("""() => {
        const unknown = [...document.querySelectorAll('#vision .unfound:not([hidden]) span:not([hidden])')];
        const points = document.querySelectorAll('#vision .service:not([hidden])');
        return points.length > 0 && points.length <= 8 && unknown.length &&
            unknown.every(p=>/^\\d+(,\\d)? к?м$/.test(p.textContent));
    }""")
    page.keyboard.up("q")
    page.keyboard.press("j")
    count = page.evaluate("flightLab.noticed")
    assert count > 40
    page.reload()
    page.wait_for_function("window.flightLab && flightLab.surveyed === 1")
    assert page.evaluate("flightLab.noticed") == count
    page.keyboard.press("j")
    page.click("#districts > summary")
    district = page.locator("#districts details").first
    assert "городской округ Сочи" in district.inner_text()
    district.locator("summary").click()
    district.locator("button").filter(has_text="Красная Поляна").click()
    assert "школа" in page.locator("#siteReport").inner_text()
    page.select_option("#siteStatus", "surveyed")
    assert page.locator("#siteList button").count() == 1
    page.locator("#siteList button").first.click()
    assert page.locator("#siteTitle").inner_text() == "Красная Поляна"
    page.wait_for_function("chart.dataset.loading === 'false'")


def dance(page: Page, base: str):
    start(page, base, "trial=dance&tier=high")
    assert parse_qs(urlparse(page.url).query)["trial"] == ["dance"]
    page.keyboard.press("g")
    assert page.locator("#warp").is_hidden() and page.evaluate("flightLab.pace === 1")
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


def lowpass(page: Page, base: str):
    # A shared free-flight link can start directly inside the terminal's spire.
    # A valid camera picture alone would not prove the bird is above it.
    # Nearby props are budgeted around the camera. The chase camera would
    # be 450 m offshore, outside the detailed residential facade range.
    page.goto(f"{base}?meter=1&hour=13&tier=high&camera=eye&at=39.718525,43.580799&heading=59&agl=.055&scale=1")
    page.wait_for_function("window.flightLab && flightLab.settled && !flightLab.pending && !flightLab.requests")
    assert page.evaluate("""() => {
        const s=flightLab;
        return s.view==='eye' && s.sculptures.includes('terminal') && s.parcels>15000 && s.boats && s.cars &&
            s.balconies && s.bridgeSpans && s.roofMarginM>=13.99 && s.agl>.085 && s.agl<.087;
    }""")
    page.keyboard.press("m")
    assert "86 м над землёй" in page.locator("#range").inner_text()
    page.locator("#close").click()
    for scale in ("1.7", "3", "5"):
        page.locator("#settings").click()
        page.select_option("#scale", scale)
        page.locator("#saveSky").click()
        page.wait_for_function("s=>flightLab.scale===s && flightLab.settled", arg=float(scale))
        assert page.evaluate("flightLab.agl<.087 && flightLab.roofMarginM>=13.99")
    page.keyboard.down("Shift")
    page.keyboard.press("g")
    page.keyboard.press("g")
    page.locator("#play").click()
    try:
        page.wait_for_function("flightLab.pace===32 && flightLab.mode==='flying'")
        result = page.evaluate("""() => new Promise(resolve => {
          let min=Infinity, roof=Infinity, max=0, failed=0;
          function sample() {
            const s=flightLab;
            min=Math.min(min,s.agl);max=Math.max(max,s.ground);failed=Math.max(failed,s.failed);
            if(s.roofMarginM!=null) roof=Math.min(roof,s.roofMarginM);
            if(s.elapsed<65) requestAnimationFrame(sample);
            else resolve({min,roof,max,failed});
          }
          sample();
        })""")
    finally:
        page.keyboard.up("Shift")
    assert result["min"] >= .054999 and result["max"] > .15 and not result["failed"], result
    assert result["roof"] >= 13.99, result
    print("  coastal climb", result, flush=True)


def highrise(page: Page, base: str):
    # Fly at the 96 m apartment block and keep descending. Its top should
    # win over the 55 m free-flight floor before the near facade is crossed.
    page.goto(f"{base}?meter=1&hour=13&tier=high&at=39.7781761,43.5479&heading=0&agl=.055&scale=1")
    page.wait_for_function("window.flightLab && flightLab.settled && !flightLab.pending && !flightLab.requests")
    assert page.evaluate("Math.abs(flightLab.agl-.055)<.0001")
    page.keyboard.down("s")
    try:
        result = page.evaluate("""() => new Promise(resolve=>{
          let samples=0,min=Infinity,peak=0,failed=0;
          play.click();
          function tick() {
            const s=flightLab;
            if(Math.abs(s.lat-43.5503851)<.00015) {
              samples++;peak=Math.max(peak,s.agl);min=Math.min(min,s.roofMarginM??-1);
            }
            failed=Math.max(failed,s.failed);
            if(s.lat<43.551) requestAnimationFrame(tick);
            else resolve({samples,min,peak,failed});
          }
          tick();
        })""")
    finally:
        page.keyboard.up("s")
    assert result["samples"] and result["peak"] >= .112 and result["min"] >= 13.99 and not result["failed"], result
    print("  96 m high-rise", result, flush=True)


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
    # Opening the viewfinder freezes the bird. A failed shot still downloads,
    # but must not award the mission until the station is actually in frame.
    page.locator("#play").click()
    page.wait_for_function("flightLab.mode === 'paused'")
    page.locator("#photo").click()
    page.wait_for_function("photoMode.open && flightLab.photo")
    with page.expect_download():
        page.locator("#photoShutter").click()
    assert "вне кадра" in page.locator("#photoStatus").inner_text()
    page.locator("#photoClose").click()
    page.locator("#play").click()
    page.wait_for_function("flightLab.elapsed > 4.8")
    page.locator("#play").click()
    page.wait_for_function("flightLab.mode === 'paused' && flightLab.settled")
    elapsed = page.evaluate("flightLab.elapsed")
    page.locator("#photo").click()
    page.wait_for_function("photoMode.open && flightLab.photo")
    yaw = page.evaluate("flightLab.photo.yaw")
    page.mouse.move(640, 380)
    page.mouse.down()
    page.mouse.move(990, 380, steps=4)
    page.mouse.up()
    page.wait_for_function("yaw=>Math.abs(flightLab.photo.yaw-yaw)>1", arg=yaw)
    with page.expect_download():
        page.locator("#photoShutter").click()
    assert "вне кадра" in page.locator("#photoStatus").inner_text()
    assert page.evaluate("flightLab.mode") == "paused"
    # Closing the viewfinder restores the original flight lens.
    page.locator("#photoClose").click()
    page.locator("#photo").click()
    with page.expect_download() as shot:
        page.locator("#photoShutter").click()
    assert shot.value.path().read_bytes().startswith(b"\xff\xd8\xff")
    page.locator("#photoClose").click()
    page.wait_for_function("flightLab.mode === 'done'")
    assert page.evaluate("flightLab.elapsed") == elapsed
    assert "3/3" in page.locator("#readout").inner_text()
    page.reload()
    page.wait_for_function("window.flightLab")
    page.keyboard.press("j")
    assert "Утро в порту · 3/3" in page.locator("#log").inner_text()


def send_postcard(page: Page, base: str) -> str:
    """Choose the daily flight on a fixed Sochi morning."""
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
    page.keyboard.press("p")
    with page.expect_download():
        page.locator("#photoShutter").click()
    page.locator("#photoClose").click()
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
    return link


def postcard(friend: Page, base: str):
    # Release the sender's scene before opening the invitation in a clean profile.
    with flight_page(friend.context.browser) as sender:
        link = send_postcard(sender, base)
    friend.goto(link)
    friend.locator("body[data-state=ready] #chapter").filter(has_text="Вызов друга").wait_for()
    assert "Утро в порту" in friend.locator("#mission").inner_text()
    friend.keyboard.press("j")
    assert "Утро в порту · 0/3" in friend.locator("#log").inner_text()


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
    page.wait_for_function("flightLab.regional > 0 && Math.abs(flightLab.lng - 44.65361) < .001 && !flightLab.pending")
    assert page.evaluate("flightLab.mode === 'flying' && flightLab.trip === 'free'")


def navigation(page: Page, base: str):
    """Shift changes airspeed, never distance scaling. A missed gate needs a new approach."""
    start(page, base, "trip=shore&tier=high")
    page.keyboard.down("w")
    page.wait_for_function("!flightLab.auto && flightLab.agl > 1.47")
    page.keyboard.up("w")
    page.keyboard.press("g")
    page.wait_for_function("flightLab.misses > 0")
    assert page.evaluate("flightLab.score === 0 && flightLab.beacons === 0")
    page.keyboard.press("t")
    page.wait_for_function("flightLab.returning")
    page.wait_for_function("flightLab.beacons === 1")
    assert page.evaluate("flightLab.auto && flightLab.score >= 100")
    start(page, base, "at=40.096,43.649&agl=.9&heading=0&tier=high")
    lat, elapsed = page.evaluate("[flightLab.lat,flightLab.elapsed]")
    page.keyboard.down("Shift")
    page.wait_for_function("t=>flightLab.elapsed >= t + 6", arg=elapsed)
    page.keyboard.up("Shift")
    assert page.evaluate("lat=>flightLab.speed>305 && flightLab.pace===1 && (flightLab.lat-lat)*111320 < 1750", arg=lat)
    page.click("#warp")
    page.wait_for_function("flightLab.pace === 8")
    page.keyboard.down("a")
    page.wait_for_function("flightLab.pace === 1 && document.getElementById('warp').getAttribute('aria-pressed') === 'false'")
    page.keyboard.up("a")


def discovery(page: Page, base: str):
    start(page, base, "at=39.718525,43.580799&agl=.6&heading=0&tier=high")
    page.wait_for_function("flightLab.visited > 0 && flightLab.sites > 15000")
    before = page.evaluate("flightLab.area")
    page.keyboard.down("q")
    page.wait_for_function("n=>flightLab.area > n", arg=before)
    page.keyboard.up("q")
    page.keyboard.press("j")
    page.click("#log .directory")
    page.select_option("#siteStatus", "found")
    assert page.locator("#siteList button.seen").count() > 0
    page.fill("#siteQuery", "Морской вокзал")
    assert page.locator("#siteList button.seen").count() == 1
    counts = page.evaluate("[flightLab.visited, flightLab.area]")
    page.reload()
    page.wait_for_function("window.flightLab")
    assert page.evaluate("[flightLab.visited,flightLab.area]") == counts
    page.click("#editor")
    old_link = page.locator("#routeLink").get_attribute("href")
    page.click("#survey")
    for group in ("1", "2", "3"):
        page.select_option("#siteGroup", group)
        assert page.locator("#siteList button").count() > 0
    page.select_option("#siteGroup", "1")
    page.fill("#siteQuery", "Сочи")
    page.keyboard.press("Enter")
    page.wait_for_function("chart.dataset.loading === 'false'")
    assert page.locator("#siteTitle").inner_text() == "Сочи"
    page.click("#survey")
    assert page.locator("#routeLink").get_attribute("href") == old_link
    page.click("#survey")
    page.select_option("#siteGroup", "1")
    page.fill("#siteQuery", "Красная Поляна")
    page.locator("#siteList button").first.click()
    assert page.locator("#siteTitle").inner_text() == "Красная Поляна"
    page.click("#siteRoute")
    assert page.locator("#pinList li").count() == 2 and page.locator("#profile").is_visible()
    page.click("#launch")
    page.wait_for_function("flightLab.trip === 'plan' && flightLab.auto")


def climate(page: Page, base: str):
    start(page, base, "trip=free&cycle=1&weather=auto&tier=high", hour=23)
    page.wait_for_function("flightLab.hour > 23.02")
    page.click("#settings")
    page.wait_for_function("flightLab.mode === 'paused'")
    hour = page.evaluate("flightLab.hour")
    page.select_option("#weather", "rain")
    page.wait_for_function("flightLab.weather.rain > .8")
    assert page.evaluate("flightLab.hour") == hour
    page.locator("#cycle").uncheck()
    page.click("#saveSky")
    page.wait_for_function("flightLab.mode === 'flying'")
    elapsed = page.evaluate("flightLab.elapsed")
    page.wait_for_function("t=>flightLab.elapsed > t + 1", arg=elapsed)
    assert page.evaluate("flightLab.hour") == hour
    page.keyboard.press("]")
    page.wait_for_function("h=>Math.abs(flightLab.hour - (h+.5)%24) < .00001", arg=hour)


def approach(page: Page, base: str):
    """The far ridge used to push the Krasnaya Polyana ring below the screen."""
    start(page, base, "trip=ridge&tier=high")
    page.keyboard.press("g")
    page.keyboard.press("g")
    page.keyboard.down("Shift")
    try:
        page.wait_for_function("""() => {
            const distance = parseFloat(document.getElementById('readout').textContent);
            return flightLab.beacons === 2 && distance < .9 && distance > .25 &&
                document.querySelector('.landmark.target:not([hidden])')?.textContent.includes('Красная Поляна');
        }""", timeout=60000)
        page.wait_for_function("flightLab.beacons === 3")
        # A successful pass must not move the camera a whole turn in the next frame.
        crossed = page.evaluate("flightLab.elapsed")
        page.wait_for_function("t=>flightLab.elapsed >= t + .45", arg=crossed)
        assert page.evaluate("t=>flightLab.elapsed < t + 1.4 && flightLab.pace === 32", arg=crossed)
        page.wait_for_function("flightLab.mode === 'done'", timeout=45000)
    finally:
        page.keyboard.up("Shift")
    assert page.evaluate("flightLab.score === 600 && flightLab.misses === 0")


def crossing(page: Page, base: str):
    """Cross the old map edge and stream the full six-beacon Caucasus flight."""
    start(page, base, "trip=caucasus&tier=high&cycle=1&weather=auto")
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
    page.keyboard.press("g")
    page.keyboard.press("g")
    page.keyboard.down("Shift")
    page.wait_for_function("flightLab.mode === 'done' && flightLab.settled && !flightLab.pending", timeout=210000)
    page.keyboard.up("Shift")
    stats = page.evaluate("window.crossing")
    assert stats["requests"] <= 4 and stats["failed"] == 0
    assert stats["minAgl"] >= .11999 and stats["peak"] > 5
    assert page.evaluate("flightLab.beacons === 6 && flightLab.regional > 0 && Math.abs(flightLab.radius - 396.25) < .2")
    assert page.evaluate("flightLab.score === 900 && flightLab.misses === 0")
    assert page.evaluate("flightLab.weather.cover > .1 && flightLab.hour > 13.6 && flightLab.hour < 15")
    assert page.evaluate("flightLab.elapsed > 1200 && flightLab.area > 2000")
    print(f"  {page.evaluate('flightLab.backend')}, {stats['frames']} frames, peak {stats['peak']:.2f} km")


def quality(page: Page, base: str):
    start(page, base, "at=39.955,43.3945&heading=7&agl=.125&tier=high")
    assert page.evaluate("flightLab.masks > 0 && flightLab.streets > 0 && flightLab.buildings > 1000")
    assert page.evaluate("['sirius','iceberg','shayba'].every(name=>flightLab.sculptures.includes(name))")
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


def avenues(page: Page, base: str):
    # High WebGL shares the district, instance and mask paths with WebGPU,
    # but does not support compute-culling. Check the actual layer switch.
    page.goto(f"{base}?meter=1&hour=13&tier=high&backend=webgl&at=39.97460,43.39308&heading=37&agl=.055&scale=1&camera=eye")
    page.wait_for_function("window.flightLab && flightLab.settled && !flightLab.pending && !flightLab.requests")
    assert page.evaluate("""flightLab.backend==='WebGL 2' && flightLab.streetTrees>500 && flightLab.palms>0 &&
        flightLab.streets>1000 && flightLab.parcels>18000 && flightLab.agl===.055""")
    counts = page.evaluate("[flightLab.palms,flightLab.streetTrees]")
    for enabled in (False, True):
        page.locator("#settings").click()
        page.locator("#trees").set_checked(enabled)
        page.locator("#saveSky").click()
        page.wait_for_function("on=>flightLab.trees===on && flightLab.settled", arg=enabled)
        assert page.evaluate("[flightLab.palms,flightLab.streetTrees]") == (counts if enabled else [0, 0])
    page.keyboard.press("m")
    page.locator("#pinList li button").first.click()
    for _ in range(3):
        page.locator("#zoomIn").click()
    page.wait_for_function("+chart.dataset.local > 0 && chart.dataset.loading === 'false'")
    assert "55 м над землёй" in page.locator("#range").inner_text()


def atlas(page: Page, base: str):
    start(page, base, "trip=shore&tier=high")
    assert page.evaluate("flightLab.quays > 0 && flightLab.masks > 0")
    page.keyboard.press("m")
    page.wait_for_function("flightLab.mode === 'paused'")
    assert page.locator("#profile").is_visible()
    assert "+120 м" in page.locator("#range").inner_text()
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
    page.route("**/survey.bin?*", lambda r: r.fulfill(status=200, content_type="text/html", body="Unavailable"))
    page.route("**/scenery.bin?*", lambda r: r.fulfill(status=200, content_type="text/html", body="Unavailable"))
    try:
        page.goto(f"{base}?meter=1&hour=13&tier=high&at=42.448,43.285&heading=352&agl=.45")
        page.wait_for_function("window.flightLab && flightLab.settled && !flightLab.pending && !flightLab.requests")
        assert page.evaluate("flightLab.failed === 1 && flightLab.photos > 0 && flightLab.ground > 1 && !flightLab.sculptures.length")
        assert any(p.endswith(broken) and n == 2 for p, n in attempts.items())
        assert all(n == 2 for p, n in attempts.items() if "/satellite/" in p)
        page.locator("#play").click()
        page.keyboard.down("q")
        page.wait_for_function("flightLab.sight === 1 && flightLab.sites > 15000 && !flightLab.settlements")
        page.keyboard.up("q")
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

    def tap(selector: str):
        target = page.locator(selector).first
        target.scroll_into_view_if_needed()
        box = target.bounding_box()
        dispatch("touchStart", (box["x"] + box["width"]/2, box["y"] + box["height"]/2))
        dispatch("touchEnd")

    try:
        start(page, base, "trip=ridge&backend=webgl")
        assert page.evaluate("flightLab.tier === 'low' && flightLab.backend === 'WebGL 2'")
        assert page.evaluate("""() => {
            const box=id=>document.getElementById(id).getBoundingClientRect();
            return box('radar').right < innerWidth/2 && box('radar').top < 25 &&
                box('photo').bottom < box('journal').top && box('journal').bottom < box('editor').top &&
                box('figure').bottom < box('sight').top && box('sight').right < box('boost').left &&
                box('play').width >= 44;
        }""")
        sight = page.locator("#sight").bounding_box()
        dispatch("touchStart", (sight["x"] + sight["width"]/2, sight["y"] + sight["height"]/2))
        page.wait_for_function("flightLab.sight === 1 && !vision.hidden")
        dispatch("touchEnd")
        page.wait_for_function("flightLab.sight === 0 && vision.hidden")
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
        tap("#survey")
        page.locator("#directory").wait_for()
        assert page.evaluate("panel.scrollWidth <= panel.clientWidth")
        page.select_option("#siteGroup", "2")
        page.fill("#siteQuery", "Ачишхо")
        tap("#siteList button")
        page.locator("#siteRoute").wait_for()
        tap("#survey")
        page.locator("#draft").wait_for()
        assert page.locator("#pinList li").count() == 5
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
        layout = page.evaluate("""() => {
          const p=panel.getBoundingClientRect(), l=launch.getBoundingClientRect();
          const rail=[railMapLayer,railMapPlay].map(e=>e.getBoundingClientRect());
          return {scroll:panel.scrollTop,panelBottom:p.bottom,launchBottom:l.bottom,
            rail:rail.map(r=>({width:r.width,height:r.height,bottom:r.bottom}))};
        }""")
        assert layout["scroll"] == 0 and layout["launchBottom"] <= layout["panelBottom"] - 4, layout
        assert all(r["width"] >= 44 and r["height"] >= 44
                   and r["bottom"] <= layout["launchBottom"] for r in layout["rail"]), layout
        page.locator("#launch").click()
        page.wait_for_function("flightLab.mode === 'flying' && flightLab.trip === 'plan'")
        assert parse_qs(urlparse(page.url).query)["wp"][0] == "_".join(points)
    finally:
        cdp.send("Emulation.setTouchEmulationEnabled", {"enabled": False})
        cdp.detach()
        page.set_viewport_size({"width": 1280, "height": 760})


def main():
    cases = {case.__name__: case for case in (lowpass, highrise, summit, ledge, sight, dance, dive, low, soar, circuit, photograph, postcard, boundary,
                                             outage, touch, quality, avenues, atlas, journey, navigation, discovery, climate, approach, crossing)}
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("base")
    cli.add_argument("--cases", choices=cases, nargs="+", default=list(cases))
    cli.add_argument("--shots", type=Path)
    args = cli.parse_args()
    if args.shots:
        args.shots.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as pw:
        # Closing a context releases its pages, but Chrome can keep the GPU
        # process and its texture pools alive. Bound that lifetime on small GPUs.
        for i in range(0, len(args.cases), 6):
            with pw.chromium.launch(channel="chrome", headless=True) as browser:
                for name in args.cases[i:i+6]:
                    with flight_page(browser) as page:
                        try:
                            cases[name](page, args.base)
                        finally:
                            if args.shots and not page.is_closed():
                                page.screenshot(path=args.shots / f"{name}.jpg", quality=92)
                    print(f"{name}: ok", flush=True)


if __name__ == "__main__":
    main()
