"""Check local train rendering and a missing optional railway data file."""
import argparse
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import sync_playwright


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("base")
    cli.add_argument("--shots", type=Path, default=Path("out/checks/railway"))
    cli.add_argument("--backend", choices=("webgl", "webgpu"), default="webgl")
    args = cli.parse_args()
    args.shots.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as pw:
        for missing in (False, True):
            # A fresh Chrome process releases the previous scene's GPU
            # resources instead of retaining multiple 3D contexts on Windows.
            browser = pw.chromium.launch(channel="chrome", headless=True)
            context = browser.new_context(viewport={"width": 960, "height": 640})
            page = context.new_page()
            page.set_default_timeout(90000)
            errors = []
            page.on("pageerror", lambda exc: errors.append(str(exc)))
            page.on("console", lambda msg: errors.append(msg.text) if msg.type == "error" else None)
            if missing:
                page.route("**/railways.json*", lambda route: route.fulfill(status=200, body="{}",
                                                                            content_type="application/json"))
            page.goto(args.base.rstrip("/") + f"/?meter=1&weather=clear&hour=13&tier=low&backend={args.backend}"
                      "&camera=eye&at=39.7280116,43.5917093&heading=59&agl=.1&scale=1",
                      wait_until="domcontentloaded")
            page.wait_for_function("window.flightLab && flightLab.settled && !flightLab.requests && !flightLab.pending")
            stats = page.evaluate("({backend:flightLab.backend,tracks:flightLab.tracks,trains:flightLab.trains,"
                                  "stopped:flightLab.stationaryTrains,failed:flightLab.failed})")
            assert not errors and not stats["failed"], (stats, errors)
            if missing:
                assert stats["tracks"] == stats["trains"] == 0, stats
                page.locator("#editor").click()
                page.wait_for_function("panel.open && !atlas.hidden")
                assert page.locator("#railMapLayer").is_disabled()
                assert page.locator("#railMapPlay").is_disabled()
                assert "недоступен" in page.locator("#railMapHint").inner_text()
                assert not errors, errors
            else:
                expected = "WebGL 2" if args.backend == "webgl" else "WebGPU"
                assert stats["backend"] == expected and stats["tracks"] > 100 and stats["trains"] > 0, stats
                assert stats["stopped"] > 0, stats
                page.screenshot(path=args.shots / "sochi-station.jpg", quality=88, scale="css")
                page.locator("#settings").click()
                assert page.locator("#railClock").inner_text() == "13:00"
                page.locator("#hour").fill("15")
                assert page.locator("#railClock").inner_text() == "15:00"
                page.locator("#roads").uncheck()
                page.wait_for_function("flightLab.tracks > 100 && flightLab.trains > 0")
                page.locator("#roads").check()
                page.locator("#railways").uncheck()
                page.wait_for_function("flightLab.tracks === 0 && flightLab.trains === 0")
                hidden=parse_qs(urlsplit(page.url).query).get("hide",[""])[0].split(",")
                assert "railways" in hidden and "roads" not in hidden,hidden
                page.locator("#railways").check()
                page.wait_for_function("flightLab.tracks > 100")
                page.locator("#saveSky").click()
                page.locator("#editor").click()
                page.wait_for_function("panel.open && !atlas.hidden && railMapLayer.getAttribute('aria-pressed')==='true'")
                stamp=page.locator("#railMapClock").inner_text()
                elapsed=page.evaluate("flightLab.elapsed")
                page.wait_for_function("+chart.dataset.railTrains>0")
                before=page.evaluate("chart.toDataURL()")
                page.wait_for_function("""old=>{
                  const secs=s=>s.split(':').reduce((n,v)=>n*60+Number(v),0);
                  return (secs(railMapClock.textContent)-secs(old)+86400)%86400>=30;
                }""",arg=stamp,timeout=15000)
                assert page.evaluate("flightLab.elapsed") == elapsed, "map preview must not advance flight"
                assert page.evaluate("chart.toDataURL()") != before, "train markers should move on the map"
                page.screenshot(path=args.shots / "railway-map.jpg",quality=88,scale="css")
                page.locator("#railMapPlay").click()
                stamp=page.locator("#railMapClock").inner_text()
                still=page.evaluate("""before=>new Promise(resolve=>{
                  let start;
                  function sample(now) {
                    start??=now;
                    if(now-start>=400) resolve(railMapClock.textContent===before);
                    else requestAnimationFrame(sample);
                  }
                  requestAnimationFrame(sample);
                })""",stamp)
                assert still, "map preview clock must pause"
                page.locator("#railMapLayer").click()
                assert page.locator("#railways").is_checked() is False
                assert page.locator("#railMapLayer").get_attribute("aria-pressed") == "false"
                assert page.locator("#chart").get_attribute("data-rail-trains") == "0"
                page.locator("#railMapLayer").click()
                assert page.locator("#railways").is_checked()
                page.locator("#close").click()
                page.locator("#editor").click()
                assert page.locator("#railMapClock").inner_text() == "15:00:00", \
                    "reopening the map must start at the flight clock"
                page.locator("#railMapLayer").click()
                page.locator("#close").click()
                page.reload(wait_until="domcontentloaded")
                page.wait_for_function("window.flightLab && flightLab.settled && !flightLab.requests && !flightLab.pending")
                assert page.evaluate("flightLab.tracks === 0 && flightLab.trains === 0")
                page.locator("#settings").click()
                assert not page.locator("#railways").is_checked()
                assert page.locator("#roads").is_checked()
                assert not errors, errors
            print("missing" if missing else "loaded", stats, flush=True)
            context.close()
            browser.close()


if __name__ == "__main__":
    main()
