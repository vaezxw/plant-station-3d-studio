"""Headless Blender 4.5 renderer producing individual 2x2 sheets and compact 6-up family review sheets."""

from __future__ import annotations

import math
import os
from pathlib import Path

import bpy
from mathutils import Vector


STUDIO_ROOT = Path(r"E:\antigravity-projects\个人项目\plant-station-3d-studio")
GLB_DIR = STUDIO_ROOT / "public" / "assets" / "studio"
EXPORT_DIR = STUDIO_ROOT / "blender" / "zenner-gas-meters" / "export"

BATCH_GROUPS = [
    ("preview_batch_base.png", [
        "zenner-base-wide-197.glb",
        "zenner-base-compact-198.glb",
        "zenner-base-temp-199.glb",
        "zenner-base-alu-243.glb",
        "zenner-comm-wide-208.glb",
        "zenner-ultra-comm-380.glb",
    ]),
    ("preview_batch_smart.png", [
        "zenner-nbiot-233.glb",
        "zenner-smart-203.glb",
        "zenner-upgrade-256.glb",
        "zenner-gprs-202.glb",
        "zenner-lora-204.glb",
        "zenner-ic-205.glb",
    ]),
    ("preview_batch_comm_pipes.png", [
        "zenner-comm-iot-206.glb",
        "zenner-pipe-pvc-686.glb",
        "zenner-pipe-pe-685.glb",
        "zenner-pipe-coil-684.glb",
        "zenner-pipe-hd-683.glb",
    ]),
]


def setup_studio_lights_and_world(res_x: int = 560, res_y: int = 560) -> None:
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE_NEXT"
    scene.render.resolution_x = res_x
    scene.render.resolution_y = res_y
    scene.render.image_settings.file_format = "PNG"
    scene.view_settings.view_transform = "Standard"
    scene.view_settings.exposure = -0.35

    world = bpy.data.worlds.new("StudioWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = (0.94, 0.955, 0.975, 1.0)
        bg.inputs[1].default_value = 0.72

    def add_area(name: str, loc: tuple[float, float, float], rot_deg: tuple[float, float, float], energy: float, size: float) -> None:
        ld = bpy.data.lights.new(name, type="AREA")
        ld.energy = energy
        ld.size = size
        lo = bpy.data.objects.new(name, ld)
        bpy.context.scene.collection.objects.link(lo)
        lo.location = loc
        lo.rotation_euler = tuple(math.radians(a) for a in rot_deg)

    add_area("KeyLight", (1.8, -2.5, 1.8), (58, 0, 34), 85.0, 2.4)
    add_area("FillLight", (-1.9, -1.8, 1.0), (70, 0, -48), 55.0, 2.6)
    add_area("RimLight", (0.2, 2.2, 1.7), (115, 0, 180), 65.0, 2.2)


def compute_scene_bounds() -> tuple[Vector, Vector]:
    mins = Vector((1e9, 1e9, 1e9))
    maxs = Vector((-1e9, -1e9, -1e9))
    for obj in bpy.context.scene.objects:
        if obj.type != "MESH":
            continue
        for corner in obj.bound_box:
            wc = obj.matrix_world @ Vector(corner)
            mins.x = min(mins.x, wc.x)
            mins.y = min(mins.y, wc.y)
            mins.z = min(mins.z, wc.z)
            maxs.x = max(maxs.x, wc.x)
            maxs.y = max(maxs.y, wc.y)
            maxs.z = max(maxs.z, wc.z)
    return mins, maxs


def point_camera_at(cam: bpy.types.Object, eye: Vector, target: Vector, lens: float = 55.0) -> None:
    cam.data.lens = lens
    cam.location = eye
    direction = (target - eye).normalized()
    cam.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()


def render_pair_tile(glb_name: str, out_pair_path: Path) -> None:
    """Render side-by-side Front + 3/4 Iso pair (1120x560) for rapid high-clarity audit."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    glb_path = GLB_DIR / glb_name
    bpy.ops.import_scene.gltf(filepath=str(glb_path))
    setup_studio_lights_and_world(560, 560)

    mins, maxs = compute_scene_bounds()
    center = (mins + maxs) * 0.5
    radius = max((maxs - mins).length * 0.5, 0.16)

    cam_data = bpy.data.cameras.new("PreviewCam")
    cam = bpy.data.objects.new("PreviewCam", cam_data)
    bpy.context.scene.collection.objects.link(cam)
    bpy.context.scene.camera = cam

    dist = radius * 2.85
    is_flat_pipe = (maxs.z - mins.z) < 0.25 and ((maxs.y - mins.y) > 0.35 or (maxs.x - mins.x) > 0.65)
    if is_flat_pipe:
        dist = radius * 3.15
        views = [
            ("v0", Vector((center.x, center.y - dist * 0.68, center.z + dist * 0.90)), 44.0),
            ("v1", Vector((center.x + dist * 0.68, center.y - dist * 0.72, center.z + dist * 0.68)), 42.0),
        ]
    else:
        views = [
            ("v0", Vector((center.x, center.y - dist * 1.15, center.z + dist * 0.08)), 68.0),
            ("v1", Vector((center.x + dist * 0.70, center.y - dist * 0.85, center.z + dist * 0.36)), 55.0),
        ]

    tmps: list[Path] = []
    for tag, eye, lens in views:
        point_camera_at(cam, eye, center, lens)
        tmp = EXPORT_DIR / f"_tmp_{tag}_{glb_name}.png"
        bpy.context.scene.render.filepath = str(tmp)
        bpy.ops.render.render(write_still=True)
        tmps.append(tmp)

    tile_w, tile_h = 560, 560
    pair = bpy.data.images.new(out_pair_path.name, width=tile_w * 2, height=tile_h, alpha=False)
    buf = [0.0] * (tile_w * 2 * tile_h * 4)
    for col_i, tmp in enumerate(tmps):
        im = bpy.data.images.load(str(tmp))
        px = list(im.pixels)
        for row in range(tile_h):
            s0 = row * tile_w * 4
            d0 = (row * (tile_w * 2) + col_i * tile_w) * 4
            buf[d0 : d0 + tile_w * 4] = px[s0 : s0 + tile_w * 4]
        bpy.data.images.remove(im)
        tmp.unlink(missing_ok=True)
    pair.pixels.foreach_set(buf)
    pair.filepath_raw = str(out_pair_path)
    pair.file_format = "PNG"
    pair.save()
    bpy.data.images.remove(pair)


def assemble_batch_sheet(sheet_name: str, pair_paths: list[tuple[str, Path]]) -> None:
    """Stack rendered pairs into a crisp multi-row review PNG via Blender buffer."""
    pw, ph = 1120, 560
    cols = 2
    rows = (len(pair_paths) + 1) // 2
    W, H = cols * pw, rows * ph
    sheet = bpy.data.images.new(sheet_name, width=W, height=H, alpha=False)
    buf = [0.94] * (W * H * 4)
    for idx, (label, pp) in enumerate(pair_paths):
        r, c = divmod(idx, cols)
        # Blender origin bottom-left
        ox = c * pw
        oy = (rows - 1 - r) * ph
        im = bpy.data.images.load(str(pp))
        px = list(im.pixels)
        for row in range(ph):
            s0 = row * pw * 4
            d0 = ((oy + row) * W + ox) * 4
            buf[d0 : d0 + pw * 4] = px[s0 : s0 + pw * 4]
        bpy.data.images.remove(im)
        pp.unlink(missing_ok=True)
    sheet.pixels.foreach_set(buf)
    out = EXPORT_DIR / sheet_name
    sheet.filepath_raw = str(out)
    sheet.file_format = "PNG"
    sheet.save()
    bpy.data.images.remove(sheet)
    print(f"RENDERED BATCH SHEET: {out}")


def main() -> None:
    os.makedirs(EXPORT_DIR, exist_ok=True)
    for sheet_name, glbs in BATCH_GROUPS:
        pairs: list[tuple[str, Path]] = []
        for g in glbs:
            pp = EXPORT_DIR / f"_tmp_pair_{g}.png"
            render_pair_tile(g, pp)
            pairs.append((g, pp))
        assemble_batch_sheet(sheet_name, pairs)


if __name__ == "__main__":
    main()
