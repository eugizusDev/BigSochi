"""Verify live Agentic/SEO/GEO/AEO surfaces and submit URLs via IndexNow.

IndexNow simultaneously notifies:
  - Yandex & Yandex Neuro (`https://yandex.com/indexnow`)
  - Bing, ChatGPT Search (`OAI-SearchBot`), Copilot & DuckDuckGo (`https://api.indexnow.org/indexnow`)

Usage:
  python scripts/ping-indexnow.py --verify
  python scripts/ping-indexnow.py --verify --submit
"""

from __future__ import annotations

import argparse
import json
import sys
import urllib.error
import urllib.parse
import urllib.request
from xml.etree import ElementTree

SITE_ORIGIN = "https://sochi.domavoice.ru"
INDEXNOW_KEY = "7b4e9c2a1d8f4063a5c1e9d2b704f836"
INDEXNOW_ENDPOINTS = (
    "https://yandex.com/indexnow",
    "https://api.indexnow.org/indexnow",
)


def http_get(url: str, headers: dict[str, str] | None = None) -> tuple[int, dict[str, str], str]:
    req = urllib.request.Request(
        url,
        headers={"User-Agent": "BigSochiReleaseVerifier/1.0", **(headers or {})},
    )
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            body = resp.read().decode("utf-8", "replace")
            hdrs = {k.lower(): v for k, v in resp.headers.items()}
            return resp.status, hdrs, body
    except urllib.error.HTTPError as err:
        hdrs = {k.lower(): v for k, v in err.headers.items()}
        return err.code, hdrs, ""


def verify_origin(origin: str) -> list[str]:
    base = origin.rstrip("/")
    checks: list[tuple[str, dict[str, str], str]] = [
        (f"{base}/", {"Accept": "text/html"}, "text/html"),
        (f"{base}/", {"Accept": "text/markdown"}, "text/markdown"),
        (f"{base}/index.md", {}, "text/markdown"),
        (f"{base}/routes.md", {}, "text/markdown"),
        (f"{base}/developments.md", {}, "text/markdown"),
        (f"{base}/features.md", {}, "text/markdown"),
        (f"{base}/llms.txt", {}, "text/plain"),
        (f"{base}/.well-known/llms.txt", {}, "text/plain"),
        (f"{base}/llms-full.txt", {}, "text/plain"),
        (f"{base}/feed.xml", {}, "xml"),
        (f"{base}/feed.json", {}, "json"),
        (f"{base}/robots.txt", {}, "text/plain"),
        (f"{base}/sitemap.xml", {}, "xml"),
        (f"{base}/{INDEXNOW_KEY}.txt", {}, "text/plain"),
    ]
    failures: list[str] = []
    for url, hdrs, expected_ct in checks:
        status, resp_hdrs, body = http_get(url, hdrs)
        ct = resp_hdrs.get("content-type", "")
        ok = status == 200 and expected_ct in ct.lower() and len(body.strip()) > 0
        if url.endswith(f"{INDEXNOW_KEY}.txt") and body.strip() != INDEXNOW_KEY:
            ok = False
        label = f"{url} (Accept={hdrs.get('Accept', '*')})"
        print(f"[{'OK' if ok else 'FAIL'}] {status} {label} -> Content-Type: {ct} ({len(body)} chars)")
        if not ok:
            failures.append(label)
    return failures


def load_sitemap_urls(origin: str) -> list[str]:
    status, _, xml_text = http_get(f"{origin.rstrip('/')}/sitemap.xml")
    if status != 200:
        raise RuntimeError(f"Failed to fetch sitemap.xml (HTTP {status})")
    root = ElementTree.fromstring(xml_text)
    return [el.text.strip() for el in root.findall(".//{*}loc") if el.text]


def submit_indexnow(origin: str, urls: list[str]) -> None:
    parsed = urllib.parse.urlsplit(origin)
    host = parsed.hostname
    if not host:
        raise ValueError(f"Invalid origin: {origin}")

    key_url = f"{origin.rstrip('/')}/{INDEXNOW_KEY}.txt"
    status, _, key_body = http_get(key_url)
    if status != 200 or key_body.strip() != INDEXNOW_KEY:
        raise RuntimeError(
            f"IndexNow key file {key_url} is not live yet (HTTP {status}). "
            "Upload the release archive first, then re-run with --submit."
        )

    payload = json.dumps(
        {
            "host": host,
            "key": INDEXNOW_KEY,
            "keyLocation": key_url,
            "urlList": urls,
        }
    ).encode("utf-8")

    for endpoint in INDEXNOW_ENDPOINTS:
        req = urllib.request.Request(
            endpoint,
            data=payload,
            method="POST",
            headers={
                "Content-Type": "application/json; charset=utf-8",
                "User-Agent": "BigSochiIndexNow/1.0",
            },
        )
        try:
            with urllib.request.urlopen(req, timeout=20) as resp:
                print(f"[IndexNow OK] {endpoint} -> HTTP {resp.status} ({len(urls)} URLs submitted)")
        except urllib.error.HTTPError as err:
            detail = err.read().decode("utf-8", "replace")[:200]
            print(f"[IndexNow ERR] {endpoint} -> HTTP {err.code}: {detail}")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--origin", default=SITE_ORIGIN, help="Target origin to verify/submit")
    parser.add_argument("--verify", action="store_true", help="Verify all machine & SEO endpoints")
    parser.add_argument("--submit", action="store_true", help="Submit sitemap URLs to Yandex & Bing/ChatGPT IndexNow")
    args = parser.parse_args()

    if not args.verify and not args.submit:
        args.verify = True

    if args.verify:
        failures = verify_origin(args.origin)
        if failures:
            print(f"\nVerification found {len(failures)} missing/pending endpoint(s).")
            if not args.submit:
                return 1

    if args.submit:
        urls = load_sitemap_urls(args.origin)
        submit_indexnow(args.origin, urls)

    return 0


if __name__ == "__main__":
    sys.exit(main())
