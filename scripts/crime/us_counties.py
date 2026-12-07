"""Match local observations to an exact Census county or county-equivalent FIPS."""

import json


def county_layer(directory, metric, baseline_year, dc_observations, state_sources):
    geography = json.loads((directory / "counties.geojson").read_text())
    info = geography["sourceInfo"]
    info["boundaryUrl"] = info["url"]
    # Within a year, retain an observed county-wide death rate ahead of a
    # police series based on reporting-agency population. State county returns
    # take priority. The latest eligible year is selected later in build.py.
    files = (
        ["homicide-health.json", "homicide-ucr.json", "state-homicide.json"]
        if metric == "homicide"
        else ["crime.json", "state-violent.json"]
    )
    units = {f["properties"]["id"]: f["properties"] for f in geography["features"]}
    records = {fips: {} for fips in units}
    sources = {}
    for filename in files:
        pack = json.loads((directory / filename).read_text())
        for key, source in pack["sources"].items():
            if key in sources:
                raise ValueError(f"Conflicting U.S. county source {key}")
            if filename == "homicide-health.json":
                label = (
                    ("CDC 县级模型估计 · 按受害者居住地", "CDC model estimate · county of residence")
                    if key.endswith("-modeled")
                    else ("CDC 死亡登记 · 按受害者居住地", "CDC death registrations · county of residence")
                )
            elif filename.startswith("state-"):
                label = ("州司法部门统计 · 县级汇总", "State justice statistics · county aggregate")
            else:
                label = ("FBI 全年上报机构 · 按辖区人口", "FBI full-year returns · population served")
            sources[key] = {"shortZh": label[0], "shortEn": label[1], **source}
        for fips, candidates in pack["rows"].items():
            if fips not in units:
                continue
            seen = set()
            for observation in candidates:
                year = observation["year"]
                if year in seen or observation["source"] not in pack["sources"]:
                    raise ValueError(f"Invalid county observation in {filename}: {fips}, {year}")
                seen.add(year)
                if observation["rate"] is None:
                    continue
                if filename == "homicide-ucr.json" and (
                    records[fips].get(year, {}).get("source") == "cdc-mortality-counties"
                ):
                    continue
                records[fips][year] = observation
    # District and county-equivalent 11001 have exactly the same boundary.
    sources.update(state_sources)
    for observation in dc_observations:
        source_id = observation["source"]
        key = source_id + "-dc"
        sources[key] = {
            **state_sources[source_id],
            "shortZh": "FBI 全特区估计 · 特区与县级辖区同界",
            "shortEn": "FBI district estimate · coterminous county equivalent",
        }
        records["11001"][observation["year"]] = {
            field: observation[field] for field in ("year", "rate", "victims", "cases", "population")
            if field in observation
        } | {"source": key}
    for fips, props in units.items():
        props.update(records[fips].get(baseline_year, {"rate": None}))
    return geography, {
        "rows": {fips: list(years.values()) for fips, years in records.items()},
        "sources": sources,
    }
