#!/usr/bin/env python3
"""Fetch the pinned offline inputs for americas.py, outside the application checkout."""

import argparse
import hashlib
import io
import json
import os
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.request import Request, urlopen
from zipfile import ZipFile

HERE = Path(__file__).resolve().parent
LIMIT = 150_000_000


def read_url(url):
    request = Request(url, headers={"User-Agent": "Mundus-data/1.0"})
    with urlopen(request, timeout=120) as r:
        blob = r.read(LIMIT + 1)
        if len(blob) > LIMIT:
            raise ValueError("Source exceeds the part size limit")
        return blob


def download_source(item):
    url = item["url"]
    if "{state}" in url:

        def one(state):
            return json.loads(read_url(url.format(state=state)))

        states = [str(n).zfill(2) for n in range(1, 33)]
        with ThreadPoolExecutor(max_workers=3) as pool:
            states_and_shapes = dict(zip(states, pool.map(one, states)))
        return (
            json.dumps(
                states_and_shapes,
                sort_keys=True,
                ensure_ascii=False,
                separators=(",", ":"),
            )
            + "\n"
        ).encode()
    if "zipMember" in item:
        signed = json.loads(read_url(url))
        if len(signed) != 1:
            raise ValueError("Unexpected FBI Crime Data Explorer response")
        with ZipFile(io.BytesIO(read_url(next(iter(signed.values()))))) as z:
            return z.read(item["zipMember"])
    return read_url(url)


def sha(blob):
    return hashlib.sha256(blob).hexdigest()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", type=Path, required=True)
    parser.add_argument(
        "countries", nargs="+", choices=["USA", "COL", "MEX", "ARG", "PER"]
    )
    args = parser.parse_args()
    args.cache.mkdir(parents=True, exist_ok=True)
    if args.cache.resolve().is_relative_to(HERE.parents[1]):
        parser.error("Keep original source archives outside the checkout")
    sources = json.loads((HERE / "americas-sources.json").read_text())
    prefixes = {"USA": "us", "COL": "col", "MEX": "mx", "ARG": "ar", "PER": "pe"}
    for key, item in sources.items():
        if not any(key.startswith(prefixes[country]) for country in args.countries):
            continue
        dst = args.cache / item["file"]
        if dst.exists() and sha(dst.read_bytes()) == item["sha256"]:
            continue
        blob = download_source(item)
        if sha(blob) != item["sha256"]:
            raise ValueError(f"{key}: upstream differs from the pinned data release")
        tmp = dst.with_name(f"{dst.name}.{os.getpid()}.tmp")
        tmp.write_bytes(blob)
        tmp.replace(dst)
        print(dst.name)


if __name__ == "__main__":
    main()
