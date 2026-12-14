"""Compare mobile flight builds with the same Chrome emulation and camera.

Run one browser benchmark at a time. This measures the host GPU and CPU with
mobile input/viewport emulation; it is not an iPhone hardware benchmark.
"""
import argparse
import json
import time
from pathlib import Path
from urllib.parse import urlparse

from playwright.sync_api import sync_playwright


SCENES = {
    "centre": "at=39.7185,43.5781&heading=12&agl=.145",
    "avenue": "at=39.97460,43.39308&heading=37&agl=.055&scale=1",
    "forest": "at=40.096,43.655&heading=24&agl=.145&scale=1",
    "regional": "at=42.448,43.285&heading=352&agl=.45&scale=1",
}


def cpu_summary(profile):
    nodes = {node["id"]: node for node in profile["nodes"]}
    totals = {}
    for node_id, duration in zip(profile.get("samples", []), profile.get("timeDeltas", [])):
        call = nodes[node_id]["callFrame"]
        filename = urlparse(call["url"]).path.rsplit("/", 1)[-1]
        if not filename or filename == "(program)":
            continue
        key = f"{filename}:{call['lineNumber'] + 1}:{call['functionName'] or '(anonymous)'}"
        totals[key] = totals.get(key, 0) + duration
    return [{"function": key, "ms": round(value / 1000, 1)}
            for key, value in sorted(totals.items(), key=lambda item: -item[1])[:30]]


def measure(page, seconds):
    page.locator("#play").click()
    return page.evaluate("""seconds => new Promise(resolve => {
      let start, previous, count=0, intervals=[], ratios=[], failures=0;
      function frame(now) {
        start ??= now;
        if(previous && now-start>=3000) intervals.push(now-previous);
        previous=now;
        failures=Math.max(failures,flightLab.failed);
        if(ratios.at(-1)?.[1]!==flightLab.ratio)
          ratios.push([Math.round(now-start),flightLab.ratio]);
        if(now-start>=seconds*1000) {
          intervals.sort((a,b)=>a-b);
          const sum=intervals.reduce((a,b)=>a+b,0);
          resolve({fps:+(1000*intervals.length/sum).toFixed(2),
            p95:+intervals[Math.floor(intervals.length*.95)].toFixed(2),
            samples:intervals.length,ratios,failures,end:flightLab,
            heap:performance.memory?.usedJSHeapSize??null});
        } else requestAnimationFrame(frame);
      }
      requestAnimationFrame(frame);
    })""", seconds)


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("base", help="Standalone game origin")
    cli.add_argument("output", type=Path, help="Dedicated results directory")
    cli.add_argument("--scenes", choices=SCENES, nargs="+", default=list(SCENES))
    cli.add_argument("--seconds", type=int, default=9)
    args = cli.parse_args()
    assert args.seconds >= 5
    args.output.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as pw:
        for scene in args.scenes:
            with pw.chromium.launch(channel="chrome", headless=True) as browser:
                context = browser.new_context(viewport={"width": 390, "height": 720},
                                              device_scale_factor=3, is_mobile=True, has_touch=True)
                page = context.new_page()
                errors = []
                page.on("pageerror", lambda exc: errors.append(str(exc)))
                page.on("console", lambda msg: errors.append(msg.text) if msg.type in ("error", "warning") else None)
                page.set_default_timeout(90000)
                url = args.base.rstrip("/") + "/?meter=1&weather=clear&hour=13&tier=low&backend=webgl&camera=bird&" + SCENES[scene]
                start = time.monotonic()
                page.goto(url)
                page.wait_for_function("window.flightLab && flightLab.settled && !flightLab.requests && !flightLab.pending")
                ready = round(time.monotonic() - start, 2)
                initial = page.evaluate("""({stats:flightLab,version:document.querySelector('link[href*="flight.css"]').href})""")
                assert initial["stats"]["tier"] == "low" and initial["stats"]["backend"] == "WebGL 2"
                cdp = context.new_cdp_session(page)
                cdp.send("Profiler.enable")
                cdp.send("Profiler.setSamplingInterval", {"interval": 1000})
                cdp.send("Profiler.start")
                motion = measure(page, args.seconds)
                profile = cdp.send("Profiler.stop")["profile"]
                cdp.detach()
                page.screenshot(path=args.output / f"{scene}.jpg", quality=92, scale="css")
                result = {"scene": scene, "url": url, "ready": ready, "browser": browser.version,
                          "viewport": [390, 720], "deviceScaleFactor": 3, "initial": initial,
                          "motion": motion, "cpu": cpu_summary(profile), "errors": errors}
                (args.output / f"{scene}.json").write_text(json.dumps(result, indent=2, ensure_ascii=False), encoding="utf-8")
                print(scene, "ready", ready, "FPS", motion["fps"], "p95", motion["p95"],
                      "objects", motion["end"]["buildings"], "cpu", result["cpu"][:4],
                      "errors", errors[:2], flush=True)
                assert not errors and not motion["failures"]
                context.close()


if __name__ == "__main__":
    main()
