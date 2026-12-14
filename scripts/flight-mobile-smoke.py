"""Exercise mobile controls and the viewfinder against a standalone flight.

Chrome emulates touch and phone viewports; this does not emulate Telegram's
native sheet or replace testing in iOS/Android messenger WebViews.
"""
import argparse
from pathlib import Path

from playwright.sync_api import sync_playwright


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("base")
    cli.add_argument("--shots", type=Path, default=Path("out/checks/mobile"))
    args = cli.parse_args()
    args.shots.mkdir(parents=True, exist_ok=True)

    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome", headless=True)
        context = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=3,
                                      is_mobile=True, has_touch=True, accept_downloads=True)
        page = context.new_page()
        page.set_default_timeout(30000)
        errors = []
        page.on("pageerror", lambda exc: errors.append(str(exc)))
        page.on("console", lambda msg: errors.append(msg.text) if msg.type in ("error", "warning") else None)
        cdp = context.new_cdp_session(page)

        def touch(kind, *points):
            cdp.send("Input.dispatchTouchEvent", {"type": kind, "touchPoints": [
                {"id": ident, "x": x, "y": y} for ident, x, y in points
            ]})

        def centre(selector):
            box = page.locator(selector).bounding_box()
            assert box, selector
            return (box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)

        page.goto(args.base.rstrip("/") + "/?meter=1&weather=clear&hour=13&tier=low&backend=webgl"
                  "&at=39.7144,43.5793&heading=61&agl=.25&scale=1")
        page.wait_for_function("window.flightLab && flightLab.settled && !flightLab.requests && !flightLab.pending")
        page.locator("#play").click()
        page.wait_for_function("flightLab.mode === 'flying'")
        assert page.locator("#flightStick").is_visible()

        for width, height in ((390, 844), (350, 690), (320, 568), (844, 390), (568, 320)):
            page.set_viewport_size({"width": width, "height": height})
            page.wait_for_function("""() => {
                const r=flightStick.getBoundingClientRect();
                return r.width >= 88 && r.left >= 0 && r.right <= innerWidth &&
                  r.top >= 0 && r.bottom <= innerHeight;
            }""")
            collisions = page.evaluate("""() => {
              const a=flightStick.getBoundingClientRect();
              const ids=['help','changeView','aim','land','photo','journal','editor','figure','sight','boost'];
              return ids.filter(id=>{
                const el=document.getElementById(id),b=el.getBoundingClientRect();
                return getComputedStyle(el).display!=='none' && b.width && b.height &&
                  a.left<b.right && a.right>b.left && a.top<b.bottom && a.bottom>b.top;
              });
            }""")
            assert not collisions, (width, height, collisions)
            assert page.evaluate("""() => {
              const eye=changeView.getBoundingClientRect(),stick=flightStick.getBoundingClientRect();
              return eye.bottom < stick.top && getComputedStyle(aim).display === 'none';
            }"""), (width, height, "joystick/eye placement or free-flight button")
            page.screenshot(path=args.shots / f"flight-{width}x{height}.jpg", quality=88, scale="css")
        page.set_viewport_size({"width": 390, "height": 844})

        # Analogue control remains captured outside the circle, and a second
        # finger can hold acceleration without terminating the first gesture.
        x, y = centre("#flightStick")
        bx, by = centre("#boost")
        touch("touchStart", (0, x, y))
        touch("touchMove", (0, x + 38, y - 38))
        page.wait_for_function("flightLab.control.turn > .7 && flightLab.control.climb > .7 && flightLab.bank > .3")
        touch("touchStart", (0, x + 38, y - 38), (1, bx, by))
        page.wait_for_function("flightLab.control.boost && flightLab.control.turn > .7")
        # CDP's touchEnd list specifies the contact being lifted.
        touch("touchEnd", (0, x + 38, y - 38))
        page.wait_for_function("flightLab.control.turn === 0 && flightLab.control.climb === 0 && flightLab.control.boost")
        touch("touchEnd")
        page.wait_for_function("!flightLab.control.boost")
        touch("touchStart", (0, x, y))
        touch("touchMove", (0, x - 40, y + 40))
        page.wait_for_function("flightLab.control.turn < -.7 && flightLab.control.climb < -.7")
        touch("touchCancel")
        page.wait_for_function("flightLab.control.turn === 0 && flightLab.control.climb === 0")

        # Keyboard/switch users can hold a real, named directional button.
        page.locator("[data-steer=right]").focus()
        page.keyboard.down("Enter")
        page.wait_for_function("flightLab.control.turn > .9")
        page.keyboard.up("Enter")
        page.wait_for_function("flightLab.control.turn === 0")
        touch("touchStart", (0, 170, 300))
        touch("touchMove", (0, 170, 510))
        touch("touchEnd")
        assert page.evaluate("window.scrollY === 0 && document.scrollingElement.scrollTop === 0")

        # A modal's own long text can still scroll, unlike the game surface.
        page.locator("#help").click()
        page.wait_for_function("panel.open")
        box = page.locator("#panel").bounding_box()
        sx, sy = box["x"] + box["width"] * .5, box["y"] + box["height"] * .75
        touch("touchStart", (0, sx, sy))
        touch("touchMove", (0, sx, sy - 180))
        touch("touchEnd")
        page.wait_for_function("panel.scrollTop > 0")
        page.locator("#close").click()
        page.wait_for_function("flightLab.mode === 'flying'")

        # Viewfinder freezes simulation, supports drag/pinch, actual JPEG,
        # and restores the original mode when it is dismissed.
        page.locator("#photo").click()
        page.wait_for_function("photoMode.open && flightLab.mode === 'paused' && flightLab.photo")
        elapsed = page.evaluate("flightLab.elapsed")
        before = page.evaluate("flightLab.photo")
        touch("touchStart", (0, 180, 400))
        touch("touchMove", (0, 230, 430))
        touch("touchEnd")
        page.wait_for_function("y=>Math.abs(flightLab.photo.yaw-y)>.1", arg=before["yaw"])
        touch("touchStart", (0, 145, 410), (1, 225, 410))
        touch("touchMove", (0, 115, 410), (1, 255, 410))
        touch("touchEnd")
        page.wait_for_function("flightLab.photo.zoom > 1.3")
        page.locator("#photoBird").click()
        page.wait_for_function("flightLab.photo.bird === false")
        assert page.evaluate("flightLab.elapsed") == elapsed
        page.screenshot(path=args.shots / "viewfinder.jpg", quality=90, scale="css")
        with page.expect_download() as downloaded:
            page.locator("#photoShutter").click()
        image = downloaded.value.path().read_bytes()
        assert image.startswith(b"\xff\xd8\xff") and image.endswith(b"\xff\xd9") and len(image) > 10000
        assert page.locator("#photoSave").is_visible()
        page.set_viewport_size({"width": 568, "height": 320})
        page.wait_for_function("""() => {
          const a=photoShutter.getBoundingClientRect(),b=photoOut.getBoundingClientRect();
          return a.width>=44 && a.height>=44 && a.right<=innerWidth && a.bottom<=innerHeight &&
            b.right<a.left && b.bottom<=innerHeight;
        }""")
        overlaps = page.evaluate("""() => {
          const ids=['photoOut','photoIn','photoBird','photoSave','photoShutter','photoShare'];
          const active=ids.map(id=>document.getElementById(id))
            .filter(e=>!e.hidden && getComputedStyle(e).display!=='none');
          return active.flatMap((a,i)=>active.slice(i+1).filter(b=>{
            const x=a.getBoundingClientRect(),y=b.getBoundingClientRect();
            return x.left<y.right && x.right>y.left && x.top<y.bottom && x.bottom>y.top;
          }).map(b=>[a.id,b.id]));
        }""")
        assert not overlaps, overlaps
        page.screenshot(path=args.shots / "viewfinder-landscape.jpg", quality=90, scale="css")
        page.set_viewport_size({"width": 390, "height": 844})
        page.locator("#photoClose").click()
        page.wait_for_function("flightLab.mode === 'flying' && !flightLab.photo")
        page.locator("#play").click()
        page.wait_for_function("flightLab.mode === 'paused'")
        page.locator("#photo").click()
        page.locator("#photoClose").click()
        assert page.evaluate("document.body.dataset.state") == "paused"
        assert not errors, errors[:5]
        print("Mobile flight: five viewports, analogue/multitouch, cancellation, keyboard and scroll: ok", flush=True)
        print("Photo: pause/resume, drag, pinch, eagle toggle and JPEG download: ok", len(image), "bytes", flush=True)
        context.close()
        browser.close()


if __name__ == "__main__":
    main()
