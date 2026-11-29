#!/usr/bin/env python3
"""Remove only old, unreferenced ad images; never modify edition manifests."""
import argparse
import json
import re
import subprocess
import time
from pathlib import Path

IMAGE = re.compile(r"anuncios/[A-Za-z0-9._-]+\.(?:webp|png|jpe?g)", re.I)
MANIFESTS = ("anuncios.json", "borrador.json")
GRACE = 7 * 86400

def git(*args):
    return subprocess.check_output(["git", *args], text=True).strip()

def references(value):
    if isinstance(value, dict):
        for k, v in value.items():
            yield from references(k)
            yield from references(v)
    elif isinstance(value, list):
        for v in value:
            yield from references(v)
    elif isinstance(value, str):
        yield from (m.group() for m in IMAGE.finditer(value))

def plan(manifests, tracked, timestamps, now):
    protected = set()
    for m in manifests:
        if not isinstance(m, dict) or not isinstance(m.get("_pages"), int) or not isinstance(m.get("_layouts"), dict):
            raise ValueError("Invalid edition manifest; no deletion")
        protected.update(references(m))
    if not protected.issubset(tracked):
        raise ValueError("Referenced image missing; no deletion")
    return sorted(p for p in tracked - protected if IMAGE.fullmatch(p)
                  and timestamps.get(p, now) <= now - GRACE)

def self_test():
    def m(**kw):
        return {"_pages": 1, "_layouts": {}, **kw}
    a, b, c, d = ["anuncios/" + s + ".webp" for s in "abcd"]
    now = 1000000
    tracked = {a,b,c,d,"index.html","anuncios/README.md"}
    dates = {p:0 for p in tracked}
    dates[d] = now
    assert plan([m(**{"1":{"image":a}}),m(_cover={"image":b})],tracked,dates,now) == [c]
    assert plan([m(),m()],tracked,{},now) == []
    for bad in ({}, [], m(**{"1":{"image":"anuncios/missing.webp"}})):
        try:
            plan([m(),bad],tracked,dates,now)
        except ValueError:
            continue
        raise AssertionError("Unsafe manifest accepted")
    print("Safety tests passed")

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--apply", action="store_true")
    parser.add_argument("--self-test", action="store_true")
    args = parser.parse_args()
    if args.self_test:
        self_test()
        return
    if git("status","--porcelain"):
        raise RuntimeError("Dirty checkout; no deletion")
    head = git("rev-parse","HEAD")
    manifests = [json.loads(Path(p).read_text(encoding="utf-8")) for p in MANIFESTS]
    tracked = set(git("ls-files","--","anuncios/").splitlines())
    tracked = {p for p in tracked if IMAGE.fullmatch(p)}
    now = time.time()
    protected = set().union(*(set(references(m)) for m in manifests))
    dates = {}
    for p in sorted(tracked - protected):
        last = git("log","-1","--format=%ct","--",p)
        if last:
            dates[p] = int(last)
    candidates = plan(manifests,tracked,dates,now)
    print(f"Protected: {len(protected)}; candidates: {len(candidates)}; bytes: {sum(Path(p).stat().st_size for p in candidates)}")
    for p in candidates:
        print(p)
    if not args.apply or not candidates:
        return
    if git("ls-remote","origin","refs/heads/main").split()[0] != head:
        raise RuntimeError("Main changed; no deletion")
    subprocess.run(["git","rm","--",*candidates],check=True)

if __name__ == "__main__":
    main()
