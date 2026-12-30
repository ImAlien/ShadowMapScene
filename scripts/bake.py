"""Bake local ambient visibility and sky visibility for a static Y-up mesh in metres.

Install with python -m pip install numpy embreex==4.4.0.post1
Input is little-endian: uint32 N,T, float32 positions[N,3], float32 normals[N,3],
uint32 triangles[T,3]. Output is interleaved RG8[N,2] in original vertex order.
"""

import argparse
from pathlib import Path
from time import perf_counter

import numpy as np
from embreex.mesh_construction import TriangleMesh
from embreex.rtcore_scene import EmbreeScene


def load(path):
    with path.open("rb") as f:
        n, t = map(int, np.fromfile(f, "<u4", 2))
        if not n or not t or path.stat().st_size != 8 + 24 * n + 12 * t:
            raise ValueError("Invalid geometry buffer length")
        p, normals = np.fromfile(f, "<f4", n * 6).reshape(2, n, 3)
        faces = np.fromfile(f, "<u4", t * 3).reshape(t, 3)
    if faces.max() >= n or not np.isfinite(p).all() or not np.isfinite(normals).all():
        raise ValueError("Invalid vertex or triangle data")

    # Weld UV seams and non-indexed corners, retaining separate normals at creases.
    length = np.linalg.norm(normals, axis=1)
    normals[length < 1e-6] = (0, 1, 0)
    normals /= np.linalg.norm(normals, axis=1)[:, None]
    keys = np.rint(np.hstack((p, normals)) * 1e5).astype(np.int32)
    _, first, order = np.unique(keys, axis=0, return_index=True, return_inverse=True)
    order = order.reshape(-1).astype(np.int32)
    return p[first], normals[first], order[faces], order


def neighborhood(p, normals, faces):
    # A tiny inward shift at the boundary of each surface resolves rays starting
    # exactly on the neighbouring plane, e.g. a tread against the next riser.
    a = faces.ravel()
    b = faces[:, [1, 2, 0]].ravel()
    edge = p[b] - p[a]
    shift = np.zeros_like(p)
    np.add.at(shift, a, edge)
    np.subtract.at(shift, b, edge)
    shift -= normals * (shift * normals).sum(1, keepdims=True)
    shift *= 0.0006 / np.maximum(np.linalg.norm(shift, axis=1, keepdims=True), 0.01)
    origins = p + 0.0008 * normals + shift

    # Only smooth across short edges between nearly parallel surfaces.
    keep = (np.sum(edge * edge, axis=1) < 0.12**2) & (
        np.sum(normals[a] * normals[b], axis=1) > 0.96
    )
    return origins, a[keep], b[keep]


def trace(scene, origins, normals, samples):
    # A cosine-weighted Fibonacci spiral with a reproducible independent rotation
    # per vertex. The cosine factor is already included in the sampling density.
    i = np.arange(samples)
    r2 = (i + 0.5) / samples
    phi = i * (np.pi * (3 - np.sqrt(5)))
    spiral = np.column_stack((
        np.sqrt(r2) * np.cos(phi), np.sqrt(r2) * np.sin(phi), np.sqrt(1 - r2)
    )).astype(np.float32)
    rng = np.random.default_rng(43)
    result = np.empty((len(origins), 2), np.float32)
    step = max(1, 524288 // samples)
    for start in range(0, len(origins), step):
        batch = slice(start, start + step)
        n = normals[batch]
        axis = np.eye(3, dtype=np.float32)[np.argmin(np.abs(n), axis=1)]
        tangent = np.cross(axis, n)
        tangent /= np.linalg.norm(tangent, axis=1, keepdims=True)
        angle = rng.uniform(0, 2 * np.pi, (len(n), 1)).astype(np.float32)
        tangent = tangent * np.cos(angle) + np.cross(n, tangent) * np.sin(angle)
        rays = spiral @ np.stack((tangent, np.cross(n, tangent), n), axis=1)
        points = np.repeat(origins[batch], samples, axis=0)
        distance = scene.run(points, rays.reshape(-1, 3), query="DISTANCE")
        distance = distance.reshape(-1, samples)

        # Smooth falloff to zero occlusion at one metre.
        d2 = np.minimum(distance, 1) ** 2
        result[batch, 0] = 1 - np.mean((1 - d2) ** 2 / (1 + 6 * d2), axis=1)
        # The analytic sky fraction for an unobstructed normal is (1 + Ny)/2.
        # Estimate only the transmission of this fraction to avoid horizon noise.
        sky = rays[:, :, 1] > 0
        visible = np.sum(sky & (distance > 1e10), axis=1)
        result[batch, 1] = 0.5 * (1 + n[:, 1]) * visible / np.maximum(sky.sum(1), 1)
    return result


def denoise(values, a, b):
    # Reduce sampling noise without smearing contact edges or thin silhouettes.
    change = values[b] - values[a]
    weight = np.exp(-np.sum(change**2, axis=1) / 0.09**2)
    delta = np.zeros_like(values)
    np.add.at(delta, a, change * weight[:, None])
    np.subtract.at(delta, b, change * weight[:, None])
    degree = np.bincount(a, minlength=len(values)) + np.bincount(b, minlength=len(values))
    return values + 0.6 * delta / np.maximum(degree[:, None], 1)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--samples", type=int, default=128)
    args = parser.parse_args()
    if args.samples < 1 or args.input.resolve() == args.output.resolve():
        parser.error("Specify positive samples and a distinct output file")

    start = perf_counter()
    p, normals, faces, order = load(args.input)
    print(f"{len(p):,} vertices, {len(faces):,} triangles, {len(p)*args.samples:,} rays", flush=True)
    scene = EmbreeScene()
    mesh = TriangleMesh(scene, p, faces)
    origins, a, b = neighborhood(p, normals, faces)
    values = trace(scene, origins, normals, args.samples)
    colors = np.rint(denoise(values, a, b).clip(0, 1) * 255).astype(np.uint8)
    colors[order].tofile(args.output)
    print(f"Wrote {len(order)*2:,} bytes to {args.output} in {perf_counter()-start:.1f}s")


if __name__ == "__main__":
    main()
