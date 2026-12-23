"""Bake progressively loaded spherical vector meshes from the published atlas observations."""

import gzip
import json
import struct
from pathlib import Path

import numpy as np
import shapely
from shapely.geometry import Polygon, box

TILE = 30
COUNT = 72


def parts(g):
    if g.geom_type == "Polygon" and g.area > 0:
        yield g
    elif hasattr(g, "geoms"):
        for p in g.geoms:
            yield from parts(p)


def read_rows(out, description):
    pack = json.loads((out / description["file"]).read_text())
    geometries = {}
    seen = {}
    for name in sorted((pack.get("tiles") or {}).values()):
        tile = json.loads((out / name).read_text())
        if pack.get("tileGeometry") == "polygon-parts":
            # Rebuild the complete county for the globe, once per distinct island.
            for identifier, polygons in tile.items():
                known = seen.setdefault(identifier, set())
                for rings in polygons:
                    key = json.dumps(rings, separators=(",", ":"))
                    if key not in known:
                        geometries.setdefault(identifier, []).append(rings)
                        known.add(key)
        else:
            geometries.update(tile)
    return [(r, r.get("polygons", geometries.get(r["id"]))) for r in pack["rows"]]


def readings(row, thresholds):
    def code(r):
        return 1 if r is None else 2 + sum(r >= threshold for threshold in thresholds)

    return (code(row.get("rate")), code(row.get("baseline", row).get("rate")))


def layer_inputs(out, world):
    # Imports are local so build.py can invoke this as its final compilation stage.
    from build import country_shapes

    regions = []
    national_faces = []
    islands = {}
    for island in world["islands"]:
        islands.setdefault(island["country"], []).extend(
            Polygon(p[0], p[1:]) for p in island["polygons"]
        )
    spans = world["disputed"]
    cells = []
    for y, edges in spans["spans"].items():
        north = spans["north"] - int(y) * spans["step"]
        for west, east in zip(edges[::2], edges[1::2]):
            cells.append(
                box(
                    -180 + west * spans["step"],
                    north - spans["step"],
                    -180 + east * spans["step"],
                    north,
                )
            )
    dispute = shapely.union_all(cells)
    for country_id, geo in country_shapes():
        country = world["countries"].get(country_id)
        if not country:
            continue
        if country_id in islands:
            geo = shapely.union_all([geo, *islands[country_id]])
        shapely.prepare(geo)
        homicide = country.get("homicide")
        national = (
            (1, 1) if homicide else readings(country, world["scales"]["homicide"])
        )
        # A feature with an unavailable local rate stays white over the national reference.
        national_faces.extend((p, (*national, 1, 1)) for p in parts(geo))
        local_faces = []
        domestic = {}
        if country.get("us-violent"):
            domestic_pack = json.loads((out / country["us-violent"]["file"]).read_text())
            domestic = {
                r["id"]: readings(r, world["scales"]["us-violent"])
                for r in domestic_pack["rows"]
            }
        for row, rings in read_rows(out, homicide) if homicide else []:
            cols = (
                *readings(row, world["scales"]["homicide"]),
                *domestic.get(row["id"], (1, 1)),
            )
            for polygon in rings:
                g = Polygon(polygon[0], polygon[1:])
                if not g.is_valid:
                    g = shapely.make_valid(g)
                if not geo.covers(g):
                    g = geo.intersection(g)
                local_faces.extend((p, cols) for p in parts(g))
        regions.extend(coverage_levels(local_faces, 1))
        if geo.intersects(dispute):
            regions.extend(
                (p, p, (8, 8, 8, 8), 2) for p in parts(geo.intersection(dispute))
            )
    return coverage_levels(national_faces, 0) + regions


def coverage_levels(faces, layer):
    if not faces:
        return []
    geoms, colors = zip(*faces)
    # The source packs simplify each reporting polygon to 0.006 degrees. Restore
    # coincident shared edges before generalising them, or the white underlayer
    # appears as spurious holes between two areas that both have observations.
    polygons = shapely.coverage_clean(geoms, gap_width=0.012 if layer == 1 else 0)
    coarse = shapely.coverage_simplify(polygons, 0.16)
    fine = shapely.coverage_simplify(polygons, 0.018)
    return list(zip(coarse, fine, colors, [layer] * len(colors)))


def grid_geometries(features, general):
    tiles = [[] for _ in range(COUNT)]
    for broad, detailed, classes, layer in features:
        p = broad if general else detailed
        if not p.is_valid:
            p = shapely.buffer(shapely.make_valid(p), 0)
        p = shapely.set_precision(p, 1e-6)
        if p.is_empty:
            continue
        w, s, e, n = p.bounds
        for y in range(
            max(0, int((s + 90) // TILE)), min(5, int((n + 90) // TILE)) + 1
        ):
            for x in range(
                max(0, int((w + 180) // TILE)), min(11, int((e + 180) // TILE)) + 1
            ):
                tiles[y * 12 + x].append((p, classes, layer))
    return tiles


def mesh_tile(tile, features, general):
    west, south = (tile % 12) * TILE - 180, (tile // 12) * TILE - 90
    cell_step = 5 if general else 3
    triangles = []
    borders = []
    local_borders = []
    colors = []
    landbox = box(west, south, west + TILE, south + TILE)
    for poly, classes, layer in sorted(features, key=lambda f: f[2]):
        if not poly.intersects(landbox):
            continue
        if not landbox.covers(poly):
            clipped = poly.intersection(landbox)
        else:
            clipped = poly
        if clipped.geom_type == "GeometryCollection":
            clipped = shapely.union_all(list(parts(clipped)))
        if clipped.is_empty or clipped.area <= 0:
            continue
        # Splitting faces along a geodetic grid keeps large triangles on the spherical surface.
        w, s, e, n = clipped.bounds
        for yy in range(
            max(0, int((s - south) // cell_step)),
            min(TILE // cell_step - 1, int((n - south) // cell_step)) + 1,
        ):
            for xx in range(
                max(0, int((w - west) // cell_step)),
                min(TILE // cell_step - 1, int((e - west) // cell_step)) + 1,
            ):
                l, b = west + xx * cell_step, south + yy * cell_step
                piece = (
                    clipped
                    if w >= l and s >= b and e <= l + cell_step and n <= b + cell_step
                    else shapely.intersection(
                        clipped, box(l, b, l + cell_step, b + cell_step), grid_size=1e-6
                    )
                )
                for p in parts(piece):
                    if p.area < 1e-10:
                        continue
                    try:
                        shaped = shapely.constrained_delaunay_triangles(p)
                    except shapely.errors.GEOSException:
                        # Clipping can put a hole within floating-point epsilon of the shell.
                        clean = shapely.buffer(shapely.make_valid(p), 0)
                        try:
                            shaped = shapely.constrained_delaunay_triangles(clean)
                        except shapely.errors.GEOSException:
                            # Partition by unconstrained triangles, then clip every face to the true shell.
                            clipped_faces = []
                            for tri in shapely.get_parts(
                                shapely.delaunay_triangles(clean)
                            ):
                                for piece in parts(clean.intersection(tri)):
                                    clipped_faces.extend(
                                        shapely.get_parts(
                                            shapely.constrained_delaunay_triangles(
                                                piece
                                            )
                                        )
                                    )
                            shaped = shapely.geometry.GeometryCollection(clipped_faces)
                    coords = shapely.get_coordinates(shaped)
                    if len(coords) == 0:
                        continue
                    tri = coords.reshape(-1, 4, 2)[:, :3, :]
                    triangles.append(tri.reshape(-1, 2))
                    colors.append(
                        np.full(
                            len(tri) * 3,
                            sum(v << (4 * i) for i, v in enumerate(classes))
                            | (8 if layer == 1 else 0),
                            dtype=np.uint16,
                        )
                    )
        if layer == 0 or (not general and layer == 1):
            boundary = poly.boundary.intersection(landbox)
            for line in shapely.get_parts(boundary):
                if line.geom_type not in ("LineString", "LinearRing"):
                    continue
                xy = shapely.get_coordinates(shapely.segmentize(line, 1))
                if len(xy) > 1:
                    (borders if layer == 0 else local_borders).append(
                        np.stack([xy[:-1], xy[1:]], axis=1).reshape(-1, 2)
                    )
    if not triangles:
        return b""
    # Columns compress more effectively separately. Faces share vertices with equal geodetic position and palette.
    all_xy = np.concatenate(triangles + borders + local_borders)
    q = (
        np.rint((all_xy - [west, south]) * (65535 / TILE))
        .clip(0, 65535)
        .astype(np.uint64)
    )
    c = np.concatenate(colors)
    faces_len = len(c)
    border_len = sum(map(len, borders))
    local_len = sum(map(len, local_borders))
    tags = np.zeros(len(q), dtype=np.uint64)
    tags[: len(c)] = c
    keys = q[:, 0] | (q[:, 1] << 16) | (tags << 32)
    unique, indices = np.unique(keys, return_inverse=True)
    size = len(unique)
    index_type = "<u2" if size <= 65536 else "<u4"
    # Neighbours in the triangle stream usually belong to the same reporting area.
    # Reorder by first use, then store byte planes of modular deltas for gzip.
    _, first = np.unique(indices, return_index=True)
    order = np.argsort(first)
    unique = unique[order]
    remap = np.empty(size, dtype=index_type)
    remap[order] = np.arange(size)
    indices = remap[indices]

    def encode(values):
        deltas = np.diff(values, prepend=np.zeros(1, dtype=values.dtype))
        return deltas.view("B").reshape(-1, values.itemsize).T.tobytes()

    columns = [((unique >> shift) & 65535).astype("<u2") for shift in (0, 16, 32)]
    return struct.pack("<4I", size, faces_len, border_len, local_len) + b"".join(
        encode(col) for col in [*columns, indices]
    )


def build_surface(out):
    """Run after world.json and every metric pack have been written; emits flat surface*.bin assets."""
    out = Path(out)
    world = json.loads((out / "world.json").read_text())
    features = layer_inputs(out, world)
    for general in (True, False):
        tiles = grid_geometries(features, general)
        coarse = []
        for key, items in enumerate(tiles):
            mesh = mesh_tile(key, items, general)
            if general:
                coarse.append(mesh)
            elif mesh:
                (out / f"surface-{key}.bin").write_bytes(
                    gzip.compress(mesh, compresslevel=6, mtime=0)
                )
            else:
                (out / f"surface-{key}.bin").unlink(missing_ok=True)
        if general:
            data = struct.pack("<72I", *(len(m) for m in coarse)) + b"".join(coarse)
            (out / "surface.bin").write_bytes(
                gzip.compress(data, compresslevel=6, mtime=0)
            )


if __name__ == "__main__":
    import sys

    build_surface(
        Path(sys.argv[1])
        if len(sys.argv) > 1
        else Path(__file__).resolve().parents[2] / "public/data/crime"
    )
