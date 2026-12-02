"""Parametric Blender 4.5 builder for all 21 Zenner gas meter & piping catalog GLBs."""

from __future__ import annotations

import math
import os
from pathlib import Path

import bmesh
import bpy
from mathutils import Matrix, Vector


STUDIO_ROOT = Path(r"E:\antigravity-projects\个人项目\plant-station-3d-studio")
TEX_DIR = STUDIO_ROOT / "blender" / "zenner-gas-meters" / "textures"
EXPORT_DIR = STUDIO_ROOT / "blender" / "zenner-gas-meters" / "export"
OUT_GLB_DIR = STUDIO_ROOT / "public" / "assets" / "studio"


def clear_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_collection(name: str) -> bpy.types.Collection:
    col = bpy.data.collections.new(name)
    bpy.context.scene.collection.children.link(col)
    return col


def link_obj(obj: bpy.types.Object, col: bpy.types.Collection) -> bpy.types.Object:
    for c in list(obj.users_collection):
        c.objects.unlink(obj)
    col.objects.link(obj)
    return obj


def srgb_to_linear(hex_str: str) -> tuple[float, float, float, float]:
    h = hex_str.lstrip("#")
    r, g, b = (int(h[i : i + 2], 16) / 255.0 for i in (0, 2, 4))

    def conv(c: float) -> float:
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4

    return (conv(r), conv(g), conv(b), 1.0)


def make_pbr_material(
    name: str,
    hex_color: str,
    metallic: float = 0.0,
    roughness: float = 0.4,
    specular: float = 0.45,
) -> bpy.types.Material:
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    mat.use_backface_culling = False
    nodes = mat.node_tree.nodes
    links = mat.node_tree.links
    nodes.clear()
    out = nodes.new("ShaderNodeOutputMaterial")
    bsdf = nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Base Color"].default_value = srgb_to_linear(hex_color)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = specular
    links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def make_glass_material(name: str = "mat:zennerGlass") -> bpy.types.Material:
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    mat.use_backface_culling = False
    if hasattr(mat, "surface_render_method"):
        mat.surface_render_method = "BLENDED"
    nodes = mat.node_tree.nodes
    links = mat.node_tree.links
    nodes.clear()
    out = nodes.new("ShaderNodeOutputMaterial")
    bsdf = nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Base Color"].default_value = (0.95, 0.98, 1.0, 1.0)
    bsdf.inputs["Metallic"].default_value = 0.0
    bsdf.inputs["Roughness"].default_value = 0.03
    bsdf.inputs["IOR"].default_value = 1.49
    bsdf.inputs["Alpha"].default_value = 0.06
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.60
    links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def make_textured_material(
    name: str,
    image_filename: str,
    roughness: float = 0.42,
    specular: float = 0.16,
    extension: str = "EXTEND",
) -> bpy.types.Material:
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    img_path = TEX_DIR / image_filename
    if not img_path.exists():
        raise FileNotFoundError(f"Missing texture image: {img_path}")
    img = bpy.data.images.load(str(img_path), check_existing=True)
    img.colorspace_settings.name = "sRGB"
    img.pack()

    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    mat.use_backface_culling = False
    nodes = mat.node_tree.nodes
    links = mat.node_tree.links
    nodes.clear()

    out = nodes.new("ShaderNodeOutputMaterial")
    bsdf = nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Metallic"].default_value = 0.0
    bsdf.inputs["Roughness"].default_value = roughness
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = specular

    tex = nodes.new("ShaderNodeTexImage")
    tex.image = img
    tex.extension = extension

    links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def get_materials() -> dict[str, bpy.types.Material]:
    mats: dict[str, bpy.types.Material] = {
        "blue": make_pbr_material("mat:industrialBlue", "#3472C4", metallic=0.16, roughness=0.35, specular=0.52),
        "stainless": make_pbr_material("mat:stainless", "#C8D0D8", metallic=0.88, roughness=0.25, specular=0.65),
        "brass": make_pbr_material("mat:brass", "#C9A14A", metallic=0.86, roughness=0.28, specular=0.60),
        "castAl": make_pbr_material("mat:castAluminum", "#9DA5AE", metallic=0.72, roughness=0.36, specular=0.48),
        "beige": make_pbr_material("mat:zennerBeige", "#D6D3C6", metallic=0.0, roughness=0.45, specular=0.25),
        "greyWhite": make_pbr_material("mat:zennerGreyWhite", "#E6E6E0", metallic=0.0, roughness=0.42, specular=0.25),
        "white": make_pbr_material("mat:zennerAbsWhite", "#EAEEF3", metallic=0.0, roughness=0.38, specular=0.30),
        "ventGrey": make_pbr_material("mat:zennerVentGrey", "#CBD2DC", metallic=0.0, roughness=0.55, specular=0.20),
        "capBlue": make_pbr_material("mat:zennerCapBlue", "#0D55D6", metallic=0.04, roughness=0.32, specular=0.45),
        "shellBlueFront": make_pbr_material("mat:zennerPanelBlue", "#3066B6", metallic=0.04, roughness=0.38, specular=0.35),
        "yellow": make_pbr_material("mat:zennerYellow", "#F8CA15", metallic=0.0, roughness=0.36, specular=0.38),
        "orange": make_pbr_material("mat:zennerOrange", "#F59E0B", metallic=0.0, roughness=0.38, specular=0.35),
        "red": make_pbr_material("mat:zennerAccentRed", "#C81E1E", metallic=0.02, roughness=0.34, specular=0.45),
        "green": make_pbr_material("mat:zennerAccentGreen", "#15803D", metallic=0.02, roughness=0.36, specular=0.45),
        "purple": make_pbr_material("mat:zennerAccentPurple", "#6D28D9", metallic=0.02, roughness=0.36, specular=0.45),
        "teal": make_pbr_material("mat:zennerAccentTeal", "#0F9F80", metallic=0.04, roughness=0.35, specular=0.42),
        "dark": make_pbr_material("mat:zennerDarkRubber", "#1B2026", metallic=0.05, roughness=0.60, specular=0.20),
        "cable": make_pbr_material("mat:zennerCableWhite", "#E4E7EC", metallic=0.0, roughness=0.38, specular=0.32),
        "glass": make_glass_material("mat:zennerGlass"),
    }
    tex_specs = [
        ("tex_378_counter", "mat:zennerTex378Counter", "tex_378_counter.png", 0.32, "EXTEND"),
        ("tex_378_ctrl", "mat:zennerTex378Ctrl", "tex_378_ctrl_front.png", 0.42, "EXTEND"),
        ("tex_379_front", "mat:zennerTex379Front", "tex_379_front.png", 0.38, "EXTEND"),
        ("tex_207_counter", "mat:zennerTex207Counter", "tex_207_meter_counter.png", 0.32, "EXTEND"),
        ("tex_207_ctrl", "mat:zennerTex207ValveCtrl", "tex_207_valve_ctrl.png", 0.40, "EXTEND"),
        ("tex_610_front", "mat:zennerTex610Front", "tex_610_front.png", 0.42, "EXTEND"),
        ("tex_197_counter", "mat:zennerTex197Counter", "tex_197_counter.png", 0.32, "EXTEND"),
        ("tex_198_counter", "mat:zennerTex198Counter", "tex_198_counter.png", 0.32, "EXTEND"),
        ("tex_199_counter", "mat:zennerTex199Counter", "tex_199_counter.png", 0.32, "EXTEND"),
        ("tex_243_counter", "mat:zennerTex243Counter", "tex_243_counter.png", 0.32, "EXTEND"),
        ("tex_256_counter", "mat:zennerTex256Counter", "tex_256_counter.png", 0.32, "EXTEND"),
        ("tex_208_counter", "mat:zennerTex208Counter", "tex_208_counter.png", 0.32, "EXTEND"),
        ("tex_233_front", "mat:zennerTex233Front", "tex_233_front.png", 0.40, "EXTEND"),
        ("tex_203_front", "mat:zennerTex203Front", "tex_203_front.png", 0.40, "EXTEND"),
        ("tex_202_front", "mat:zennerTex202Front", "tex_202_front.png", 0.40, "EXTEND"),
        ("tex_204_front", "mat:zennerTex204Front", "tex_204_front.png", 0.40, "EXTEND"),
        ("tex_205_front", "mat:zennerTex205Front", "tex_205_front.png", 0.40, "EXTEND"),
        ("tex_206_front", "mat:zennerTex206Front", "tex_206_front.png", 0.40, "EXTEND"),
        ("tex_256_module", "mat:zennerTex256Module", "tex_256_module.png", 0.36, "EXTEND"),
        ("tex_380_front", "mat:zennerTex380Front", "tex_380_front.png", 0.38, "EXTEND"),
        ("tex_686_pipe", "mat:zennerTex686Pipe", "tex_686_pipe_text.png", 0.38, "REPEAT"),
    ]
    for key, mat_name, fname, rough, ext in tex_specs:
        mats[key] = make_textured_material(mat_name, fname, roughness=rough, extension=ext)
    return mats


# ==============================================================================
# Core Geometry Primitives
# ==============================================================================


def finish_mesh(bm: bmesh.types.BMesh, name: str, mat: bpy.types.Material, col: bpy.types.Collection, smooth: bool = True) -> bpy.types.Object:
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    if smooth and len(mesh.polygons) > 0:
        mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))
    mesh.materials.append(mat)
    obj = bpy.data.objects.new(name, mesh)
    return link_obj(obj, col)


def make_rounded_box(
    name: str,
    width: float,
    depth: float,
    height: float,
    bevel_offset: float,
    segments: int,
    center: tuple[float, float, float],
    mat: bpy.types.Material,
    col: bpy.types.Collection,
    flatten_back: bool = False,
) -> bpy.types.Object:
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co.x *= width
        v.co.y *= depth
        v.co.z *= height
    if bevel_offset > 0.0:
        bmesh.ops.bevel(
            bm, geom=list(bm.edges), offset=bevel_offset, segments=segments,
            profile=0.5, affect="EDGES", clamp_overlap=True,
        )
    if flatten_back:
        back_y = depth * 0.5
        for v in bm.verts:
            if v.co.y > back_y - bevel_offset * 0.65:
                v.co.y = back_y
    bmesh.ops.translate(bm, verts=bm.verts, vec=Vector(center))
    return finish_mesh(bm, name, mat, col, smooth=True)


def make_rounded_profile_prism(
    name: str,
    width: float,
    height: float,
    thickness: float,
    corner_r: float,
    corner_segs: int,
    bevel_depth: float,
    center: tuple[float, float, float],
    mat: bpy.types.Material,
    col: bpy.types.Collection,
) -> bpy.types.Object:
    hw, hh = width * 0.5, height * 0.5
    r = min(corner_r, hw * 0.92, hh * 0.92)
    pts_2d: list[tuple[float, float]] = []
    corners = [
        (hw - r, hh - r, 0.0, math.pi * 0.5),
        (-hw + r, hh - r, math.pi * 0.5, math.pi),
        (-hw + r, -hh + r, math.pi, math.pi * 1.5),
        (hw - r, -hh + r, math.pi * 1.5, math.pi * 2.0),
    ]
    for ccx, ccz, a0, a1 in corners:
        for i in range(corner_segs + 1):
            ang = a0 + (a1 - a0) * (i / corner_segs)
            pts_2d.append((ccx + r * math.cos(ang), ccz + r * math.sin(ang)))

    bm = bmesh.new()
    verts_front = [bm.verts.new((px, -thickness * 0.5, pz)) for px, pz in pts_2d]
    verts_back = [bm.verts.new((px, thickness * 0.5, pz)) for px, pz in pts_2d]
    bm.faces.new(list(reversed(verts_front)))
    bm.faces.new(verts_back)
    n = len(pts_2d)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new([verts_front[i], verts_front[j], verts_back[j], verts_back[i]])

    if bevel_depth > 0.0:
        rim_edges = [e for e in bm.edges if all(abs(abs(v.co.y) - thickness * 0.5) < 1e-5 for v in e.verts)]
        if rim_edges:
            bmesh.ops.bevel(bm, geom=rim_edges, offset=bevel_depth, segments=3, profile=0.5, affect="EDGES", clamp_overlap=True)

    bmesh.ops.translate(bm, verts=bm.verts, vec=Vector(center))
    return finish_mesh(bm, name, mat, col, smooth=True)


def make_front_textured_panel(
    name: str,
    width: float,
    height: float,
    corner_r: float,
    x_center: float,
    y_front: float,
    z_center: float,
    mat: bpy.types.Material,
    col: bpy.types.Collection,
    corner_segs: int = 8,
    thickness: float = 0.014,
) -> bpy.types.Object:
    hw, hh = width * 0.5, height * 0.5
    r = min(corner_r, hw * 0.9, hh * 0.9)
    pts_2d: list[tuple[float, float]] = []
    if r > 1e-4:
        corners = [
            (hw - r, hh - r, 0.0, math.pi * 0.5),
            (-hw + r, hh - r, math.pi * 0.5, math.pi),
            (-hw + r, -hh + r, math.pi, math.pi * 1.5),
            (hw - r, -hh + r, math.pi * 1.5, math.pi * 2.0),
        ]
        for ccx, ccz, a0, a1 in corners:
            for i in range(corner_segs + 1):
                ang = a0 + (a1 - a0) * (i / corner_segs)
                pts_2d.append((ccx + r * math.cos(ang), ccz + r * math.sin(ang)))
    else:
        pts_2d = [(hw, hh), (-hw, hh), (-hw, -hh), (hw, -hh)]

    bm = bmesh.new()
    verts_front = [bm.verts.new((x_center + px, y_front, z_center + pz)) for px, pz in pts_2d]
    verts_back = [bm.verts.new((x_center + px, y_front + thickness, z_center + pz)) for px, pz in pts_2d]
    bm.faces.new(list(reversed(verts_front)))
    bm.faces.new(verts_back)
    n = len(pts_2d)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new([verts_front[i], verts_front[j], verts_back[j], verts_back[i]])

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    uv_layer = bm.loops.layers.uv.new("UVMap")
    x0, z0 = x_center - hw, z_center - hh
    for f in bm.faces:
        for loop in f.loops:
            co = loop.vert.co
            u = min(1.0, max(0.0, (co.x - x0) / width))
            v = min(1.0, max(0.0, (co.z - z0) / height))
            loop[uv_layer].uv = (u, v)

    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    mesh.polygons.foreach_set("use_smooth", [False] * len(mesh.polygons))
    mesh.materials.append(mat)
    obj = bpy.data.objects.new(name, mesh)
    obj["zennerPrintedPanel"] = 1
    return link_obj(obj, col)


def make_cylinder(
    name: str,
    radius: float,
    height: float,
    segments: int,
    center: tuple[float, float, float],
    mat: bpy.types.Material,
    col: bpy.types.Collection,
    axis: str = "Z",
    bevel_caps: float = 0.0,
) -> bpy.types.Object:
    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm, cap_ends=True, cap_tris=False, segments=segments,
        radius1=radius, radius2=radius, depth=height,
    )
    if bevel_caps > 0.0:
        cap_edges = [e for e in bm.edges if abs(e.verts[0].co.z - e.verts[1].co.z) < 1e-5]
        if cap_edges:
            bmesh.ops.bevel(bm, geom=cap_edges, offset=bevel_caps, segments=2, affect="EDGES", clamp_overlap=True)
    if axis == "X":
        bmesh.ops.rotate(bm, verts=bm.verts, matrix=Matrix.Rotation(math.pi * 0.5, 3, "Y"))
    elif axis == "Y":
        bmesh.ops.rotate(bm, verts=bm.verts, matrix=Matrix.Rotation(math.pi * 0.5, 3, "X"))
    bmesh.ops.translate(bm, verts=bm.verts, vec=Vector(center))
    return finish_mesh(bm, name, mat, col, smooth=(segments >= 12))


def make_hollow_pipe_ring(
    name: str,
    outer_r: float,
    inner_r: float,
    length: float,
    segments: int,
    center: tuple[float, float, float],
    mat: bpy.types.Material,
    col: bpy.types.Collection,
    axis: str = "X",
) -> bpy.types.Object:
    bm = bmesh.new()
    hl = length * 0.5
    o0, i0, o1, i1 = [], [], [], []
    for k in range(segments):
        ang = (2.0 * math.pi * k) / segments
        ca, sa = math.cos(ang), math.sin(ang)
        o0.append(bm.verts.new((outer_r * ca, outer_r * sa, -hl)))
        i0.append(bm.verts.new((inner_r * ca, inner_r * sa, -hl)))
        o1.append(bm.verts.new((outer_r * ca, outer_r * sa, hl)))
        i1.append(bm.verts.new((inner_r * ca, inner_r * sa, hl)))
    for k in range(segments):
        n = (k + 1) % segments
        bm.faces.new([o0[k], o0[n], o1[n], o1[k]])
        bm.faces.new([i1[k], i1[n], i0[n], i0[k]])
        bm.faces.new([o1[k], o1[n], i1[n], i1[k]])
        bm.faces.new([i0[k], i0[n], o0[n], o0[k]])
    if axis == "X":
        bmesh.ops.rotate(bm, verts=bm.verts, matrix=Matrix.Rotation(math.pi * 0.5, 3, "Y"))
    elif axis == "Y":
        bmesh.ops.rotate(bm, verts=bm.verts, matrix=Matrix.Rotation(math.pi * 0.5, 3, "X"))
    bmesh.ops.translate(bm, verts=bm.verts, vec=Vector(center))
    return finish_mesh(bm, name, mat, col, smooth=True)


def make_ribbed_cap(
    name: str,
    radius: float,
    height: float,
    center: tuple[float, float, float],
    mat: bpy.types.Material,
    col: bpy.types.Collection,
    ribs: int = 18,
) -> bpy.types.Object:
    bm = bmesh.new()
    seg_total = ribs * 2
    ring_b, ring_t = [], []
    hz = height * 0.5
    for i in range(seg_total):
        ang = (2.0 * math.pi * i) / seg_total
        r_curr = radius if i % 2 == 0 else radius * 0.92
        ring_b.append(bm.verts.new((r_curr * math.cos(ang), r_curr * math.sin(ang), -hz)))
        ring_t.append(bm.verts.new((r_curr * math.cos(ang), r_curr * math.sin(ang), hz)))
    bm.faces.new(list(reversed(ring_b)))
    bm.faces.new(ring_t)
    for i in range(seg_total):
        j = (i + 1) % seg_total
        bm.faces.new([ring_b[i], ring_b[j], ring_t[j], ring_t[i]])
    bmesh.ops.bevel(
        bm,
        geom=[e for e in bm.edges if abs(e.verts[0].co.z - e.verts[1].co.z) < 1e-4],
        offset=radius * 0.08, segments=2, affect="EDGES", clamp_overlap=True,
    )
    bmesh.ops.translate(bm, verts=bm.verts, vec=Vector(center))
    return finish_mesh(bm, name, mat, col, smooth=True)


def make_gas_nozzle_assembly(
    prefix: str,
    x: float,
    y: float,
    z_base: float,
    z_top: float,
    radius: float,
    mats: dict[str, bpy.types.Material],
    col: bpy.types.Collection,
    cap_mat_key: str = "capBlue",
    neck_mat_key: str = "brass",
    with_cap: bool = True,
) -> None:
    total_h = z_top - z_base
    flange_h = total_h * 0.24
    hex_h = total_h * 0.24
    neck_h = total_h * (0.26 if with_cap else 0.52)
    cap_h = total_h * 0.44

    make_cylinder(f"{prefix}_flange", radius * 1.12, flange_h, 24, (x, y, z_base + flange_h * 0.5), mats["stainless"], col, bevel_caps=radius * 0.05)
    make_cylinder(f"{prefix}_hex", radius * 1.15, hex_h, 6, (x, y, z_base + flange_h * 0.7 + hex_h * 0.5), mats[neck_mat_key], col, bevel_caps=radius * 0.05)
    make_cylinder(f"{prefix}_neck", radius * 0.88, neck_h, 24, (x, y, z_base + flange_h + neck_h * 0.5), mats[neck_mat_key], col)
    if with_cap:
        make_ribbed_cap(f"{prefix}_cap", radius * 1.02, cap_h, (x, y, z_top - cap_h * 0.5), mats[cap_mat_key], col)


def add_port(
    name: str,
    blender_pos: tuple[float, float, float],
    gltf_normal: tuple[float, float, float],
    col: bpy.types.Collection,
) -> bpy.types.Object:
    empty = bpy.data.objects.new(name, None)
    empty.empty_display_type = "ARROWS"
    empty.empty_display_size = 0.05
    empty.location = Vector(blender_pos)
    empty["portId"] = name[5:] if name.startswith("Port_") else name
    empty["normal"] = [float(gltf_normal[0]), float(gltf_normal[1]), float(gltf_normal[2])]
    return link_obj(empty, col)


def export_collection_glb(col: bpy.types.Collection, glb_filename: str) -> Path:
    bpy.ops.object.select_all(action="DESELECT")
    for obj in col.objects:
        obj.select_set(True)
    out_path = OUT_GLB_DIR / glb_filename
    os.makedirs(out_path.parent, exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=str(out_path),
        export_format="GLB",
        use_selection=True,
        export_apply=True,
        export_extras=True,
        export_yup=True,
        export_cameras=False,
        export_lights=False,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
    )
    print(f"EXPORTED GLB: {out_path} ({out_path.stat().st_size} bytes)")
    return out_path


# ==============================================================================
# Prototype Families + All 21 Models
# ==============================================================================


def build_zenner_378(mats: dict[str, bpy.types.Material]) -> bpy.types.Collection:
    col = make_collection("ZENNER_SMART_378")
    make_rounded_box("378_tank_lower", 0.482, 0.308, 0.254, 0.055, 5, (0.0, 0.018, 0.127), mats["blue"], col)
    make_rounded_box("378_tank_upper", 0.482, 0.308, 0.242, 0.052, 5, (0.0, 0.018, 0.371), mats["blue"], col)
    make_rounded_box("378_waist_flange", 0.5125, 0.336, 0.018, 0.006, 3, (0.0, 0.018, 0.254), mats["stainless"], col)
    make_gas_nozzle_assembly("378_port_L", -0.1625, 0.015, 0.488, 0.565, 0.044, mats, col)
    make_gas_nozzle_assembly("378_port_R", +0.1625, 0.015, 0.488, 0.565, 0.044, mats, col)

    make_rounded_box("378_counter_shell", 0.312, 0.102, 0.178, 0.022, 4, (0.0, -0.158, 0.382), mats["beige"], col)
    for ex in (-0.118, 0.118):
        make_cylinder(f"378_ear_{ex}", 0.024, 0.042, 16, (ex, -0.168, 0.456), mats["beige"], col, axis="Y", bevel_caps=0.006)
    make_rounded_box("378_counter_bezel", 0.258, 0.016, 0.122, 0.005, 2, (0.0, -0.201, 0.380), mats["dark"], col)
    make_front_textured_panel("378_counter_label", 0.244, 0.106, 0.008, 0.0, -0.214, 0.380, mats["tex_378_counter"], col)
    make_rounded_profile_prism("378_counter_glass", 0.264, 0.128, 0.005, 0.016, 4, 0.002, (0.0, -0.220, 0.380), mats["glass"], col)

    make_rounded_box("378_ctrl_upper_half", 0.326, 0.108, 0.130, 0.024, 4, (0.0, -0.174, 0.232), mats["beige"], col)
    make_rounded_box("378_ctrl_lower_flap", 0.322, 0.102, 0.136, 0.024, 4, (0.0, -0.174, 0.118), mats["beige"], col)
    make_front_textured_panel("378_ctrl_faceplate", 0.292, 0.240, 0.016, 0.0, -0.230, 0.174, mats["tex_378_ctrl"], col)
    make_rounded_box("378_red_button", 0.028, 0.009, 0.019, 0.004, 2, (0.058, -0.234, 0.186), mats["red"], col)
    for tx in (-0.118, 0.118):
        make_cylinder(f"378_tamper_{tx}", 0.008, 0.007, 16, (tx, -0.233, 0.275), mats["red"], col, axis="Y", bevel_caps=0.002)
    for hx in (-0.088, 0.088):
        make_rounded_box(f"378_hinge_{hx}", 0.024, 0.020, 0.016, 0.004, 2, (hx, -0.188, 0.044), mats["beige"], col)

    add_port("Port_in", (-0.1625, 0.015, 0.565), (0.0, 1.0, 0.0), col)
    add_port("Port_out", (+0.1625, 0.015, 0.565), (0.0, 1.0, 0.0), col)
    return col


def build_zenner_379(mats: dict[str, bpy.types.Material]) -> bpy.types.Collection:
    col = make_collection("ZENNER_ULTRASONIC_379")
    x_left_port, x_right_port, y_port = -0.178, +0.147, 0.052
    make_rounded_box("379_back_blue_shell", 0.492, 0.112, 0.264, 0.042, 4, (0.0, 0.070, 0.132), mats["blue"], col, flatten_back=True)
    make_rounded_box("379_mid_seam", 0.498, 0.012, 0.248, 0.036, 4, (0.0, 0.018, 0.133), mats["stainless"], col)
    make_rounded_box("379_front_white_shell", 0.5075, 0.146, 0.254, 0.044, 5, (0.0, -0.051, 0.133), mats["white"], col)
    make_gas_nozzle_assembly("379_port_L", x_left_port, y_port, 0.260, 0.330, 0.042, mats, col)
    make_gas_nozzle_assembly("379_port_R", x_right_port, y_port, 0.260, 0.330, 0.042, mats, col)
    make_front_textured_panel("379_front_faceplate", 0.460, 0.216, 0.024, 0.0, -0.126, 0.133, mats["tex_379_front"], col)
    for gz in (0.168, 0.133, 0.098):
        make_rounded_box(f"379_grip_rib_{gz}", 0.118, 0.006, 0.006, 0.002, 2, (0.166, -0.125, gz), mats["white"], col)
    make_cylinder("379_red_button", 0.011, 0.007, 18, (-0.0355, -0.128, 0.119), mats["red"], col, axis="Y", bevel_caps=0.002)
    add_port("Port_in", (x_left_port, y_port, 0.330), (0.0, 1.0, 0.0), col)
    add_port("Port_out", (x_right_port, y_port, 0.330), (0.0, 1.0, 0.0), col)
    return col


def build_zenner_207(mats: dict[str, bpy.types.Material]) -> bpy.types.Collection:
    col = make_collection("ZENNER_COMM_VALVE_207")
    make_rounded_box("207_tank_lower", 0.608, 0.360, 0.288, 0.068, 5, (0.0, 0.030, 0.144), mats["blue"], col)
    make_rounded_box("207_tank_upper", 0.608, 0.360, 0.275, 0.065, 5, (0.0, 0.030, 0.4185), mats["blue"], col)
    make_rounded_box("207_waist_flange", 0.658, 0.398, 0.022, 0.007, 3, (0.0, 0.030, 0.288), mats["stainless"], col)

    make_rounded_box("207_counter_box", 0.352, 0.088, 0.188, 0.024, 4, (0.0, -0.172, 0.415), mats["blue"], col)
    for sx in (-0.192, 0.192):
        make_cylinder(f"207_ear_lug_{sx}", 0.032, 0.048, 16, (sx, -0.168, 0.415), mats["blue"], col, axis="Y", bevel_caps=0.006)
        make_cylinder(f"207_ear_screw_{sx}", 0.013, 0.056, 12, (sx, -0.172, 0.415), mats["stainless"], col, axis="Y")
    make_front_textured_panel("207_counter_label", 0.232, 0.158, 0.012, 0.0, -0.218, 0.415, mats["tex_207_counter"], col)
    make_rounded_profile_prism("207_counter_glass", 0.244, 0.168, 0.006, 0.016, 4, 0.002, (0.0, -0.223, 0.415), mats["glass"], col)

    x_left, x_right = -0.225, +0.225
    make_gas_nozzle_assembly("207_port_R", x_right, 0.030, 0.554, 0.656, 0.058, mats, col)

    make_cylinder("207_left_base_collar", 0.068, 0.032, 24, (x_left, 0.030, 0.570), mats["stainless"], col, bevel_caps=0.005)
    make_cylinder("207_left_hex_union", 0.078, 0.056, 6, (x_left, 0.030, 0.614), mats["brass"], col, bevel_caps=0.006)
    make_cylinder("207_left_valve_neck", 0.054, 0.048, 24, (x_left, 0.030, 0.662), mats["castAl"], col)
    make_rounded_box("207_valve_block", 0.188, 0.172, 0.128, 0.012, 3, (x_left, 0.030, 0.744), mats["castAl"], col)
    make_hollow_pipe_ring("207_side_inlet_ring", 0.056, 0.042, 0.074, 24, (x_left - 0.106, 0.030, 0.744), mats["stainless"], col, axis="X")
    make_cylinder("207_side_inlet_bore", 0.041, 0.030, 24, (x_left - 0.088, 0.030, 0.744), mats["dark"], col, axis="X")
    make_cylinder("207_valve_front_boss", 0.042, 0.022, 24, (x_left, -0.058, 0.744), mats["castAl"], col, axis="Y", bevel_caps=0.004)

    make_rounded_box("207_upper_actuator_box", 0.194, 0.168, 0.220, 0.014, 3, (x_left, 0.042, 0.918), mats["castAl"], col)
    make_rounded_box("207_ic_ctrl_blue_top", 0.180, 0.072, 0.166, 0.016, 4, (x_left, -0.068, 0.940), mats["blue"], col)
    make_rounded_box("207_ic_ctrl_beige_flap", 0.182, 0.076, 0.120, 0.016, 4, (x_left, -0.072, 0.822), mats["beige"], col)
    make_front_textured_panel("207_ic_ctrl_face", 0.166, 0.244, 0.012, x_left, -0.110, 0.892, mats["tex_207_ctrl"], col)
    make_cylinder("207_ic_ctrl_btn", 0.0085, 0.007, 16, (x_left + 0.054, -0.112, 0.896), mats["red"], col, axis="Y", bevel_caps=0.002)

    curve_data = bpy.data.curves.new("207_cable_curve", type="CURVE")
    curve_data.dimensions = "3D"
    curve_data.bevel_depth = 0.0062
    curve_data.bevel_resolution = 4
    curve_data.resolution_u = 18
    spline = curve_data.splines.new("BEZIER")
    pts = [
        (0.115, -0.184, 0.324),
        (0.178, -0.218, 0.295),
        (0.248, -0.148, 0.405),
        (0.052, -0.072, 0.675),
        (-0.042, -0.068, 0.875),
        (-0.134, -0.068, 0.938),
    ]
    spline.bezier_points.add(len(pts) - 1)
    for i, pt in enumerate(pts):
        bp = spline.bezier_points[i]
        bp.co = Vector(pt)
        bp.handle_left_type = "AUTO"
        bp.handle_right_type = "AUTO"
    cable_obj = bpy.data.objects.new("207_pulse_cable", curve_data)
    link_obj(cable_obj, col)
    bpy.context.view_layer.objects.active = cable_obj
    cable_obj.select_set(True)
    bpy.ops.object.convert(target="MESH")
    cable_obj.data.materials.append(mats["cable"])
    cable_obj.data.polygons.foreach_set("use_smooth", [True] * len(cable_obj.data.polygons))
    make_cylinder("207_cable_gland", 0.013, 0.020, 16, (0.115, -0.184, 0.328), mats["dark"], col)

    add_port("Port_in", (x_left - 0.143, 0.030, 0.744), (-1.0, 0.0, 0.0), col)
    add_port("Port_out", (x_right, 0.030, 0.656), (0.0, 1.0, 0.0), col)
    return col


def build_zenner_610(mats: dict[str, bpy.types.Material]) -> bpy.types.Collection:
    col = make_collection("ZENNER_DETECTOR_610")
    make_rounded_profile_prism(
        "610_back_body", width=0.208, height=0.208, thickness=0.038,
        corner_r=0.048, corner_segs=12, bevel_depth=0.008,
        center=(0.0, 0.021, 0.1075), mat=mats["white"], col=col,
    )
    for side_x in (-0.1045, +0.1045):
        for lz in (0.072, 0.090, 0.108, 0.126, 0.144):
            make_rounded_box(f"610_vent_{side_x}_{lz}", 0.004, 0.024, 0.006, 0.001, 1, (side_x, 0.010, lz), mats["ventGrey"], col)
    make_rounded_profile_prism(
        "610_front_upper_white", width=0.215, height=0.215, thickness=0.040,
        corner_r=0.048, corner_segs=12, bevel_depth=0.011,
        center=(0.0, -0.018, 0.1075), mat=mats["white"], col=col,
    )
    make_rounded_profile_prism(
        "610_front_lower_blue", width=0.2152, height=0.105, thickness=0.036,
        corner_r=0.048, corner_segs=12, bevel_depth=0.010,
        center=(0.0, -0.017, 0.0525), mat=mats["capBlue"], col=col,
    )
    make_front_textured_panel(
        "610_front_face", width=0.204, height=0.204, corner_r=0.046,
        x_center=0.0, y_front=-0.039, z_center=0.1075,
        mat=mats["tex_610_front"], col=col, corner_segs=12, thickness=0.012,
    )
    add_port("Port_in", (-0.1075, 0.0, 0.1075), (-1.0, 0.0, 0.0), col)
    add_port("Port_out", (+0.1075, 0.0, 0.1075), (+1.0, 0.0, 0.0), col)
    return col


# ------------------------------------------------------------------------------
# Family A: Base Mechanical Diaphragm Meters (#197, #198, #199, #243, #208)
# ------------------------------------------------------------------------------


def build_base_meter_variant(
    col_name: str,
    prefix: str,
    width: float,
    total_h: float,
    body_depth: float,
    port_span: float,
    tex_key: str,
    mats: dict[str, bpy.types.Material],
    is_aluminum: bool = False,
    counter_offset_x: float = 0.0,
    counter_scale: float = 1.0,
    nozzle_r: float = 0.044,
    neck_mat: str = "brass",
    with_cap: bool = True,
) -> bpy.types.Collection:
    """Parametric builder for stamped-steel and die-cast aluminum base gas meters."""
    col = make_collection(col_name)
    tank_top = total_h - (0.095 if total_h > 0.60 else 0.076)
    y_body = 0.018 if body_depth < 0.36 else 0.030
    half_h = tank_top * 0.5

    if is_aluminum:
        # Die-cast aluminum casing with twin top shoulder bosses & serrated blue split flange
        narrow_w = width * 0.87
        make_rounded_box(f"{prefix}_alu_lower", narrow_w, body_depth, half_h, 0.056, 5, (0.0, y_body, half_h * 0.5), mats["blue"], col)
        make_rounded_box(f"{prefix}_alu_upper", width * 0.94, body_depth, half_h, 0.050, 5, (0.0, y_body, half_h * 1.5), mats["blue"], col)
        for sx in (-port_span * 0.5, port_span * 0.5):
            make_cylinder(f"{prefix}_shoulder_{sx}", 0.062, tank_top * 0.34, 24, (sx, y_body, tank_top - tank_top * 0.17), mats["blue"], col, bevel_caps=0.010)
        make_rounded_box(f"{prefix}_alu_flange", width, body_depth + 0.026, 0.022, 0.006, 3, (0.0, y_body, half_h), mats["blue"], col)
        for lx in (-0.15, -0.05, 0.05, 0.15):
            make_cylinder(f"{prefix}_lug_f_{lx}", 0.013, 0.032, 8, (lx, y_body - body_depth * 0.5 - 0.008, half_h), mats["blue"], col)
            make_cylinder(f"{prefix}_lug_b_{lx}", 0.013, 0.032, 8, (lx, y_body + body_depth * 0.5 + 0.008, half_h), mats["blue"], col)
    else:
        tank_w = width - 0.032
        make_rounded_box(f"{prefix}_tank_lower", tank_w, body_depth, half_h + 0.004, min(0.068, tank_w * 0.14), 5, (0.0, y_body, half_h * 0.5), mats["blue"], col)
        make_rounded_box(f"{prefix}_tank_upper", tank_w, body_depth, half_h, min(0.065, tank_w * 0.13), 5, (0.0, y_body, half_h * 1.5), mats["blue"], col)
        make_rounded_box(f"{prefix}_waist_flange", width, body_depth + 0.034, 0.020, 0.006, 3, (0.0, y_body, half_h), mats["stainless"], col)

    # Top nozzles
    px = port_span * 0.5
    make_gas_nozzle_assembly(f"{prefix}_port_L", -px, y_body, tank_top - 0.006, total_h, nozzle_r, mats, col, neck_mat_key=neck_mat, with_cap=with_cap)
    make_gas_nozzle_assembly(f"{prefix}_port_R", +px, y_body, tank_top - 0.006, total_h, nozzle_r, mats, col, neck_mat_key=neck_mat, with_cap=with_cap)

    # Front projecting clear PC counter box + 4 signature red tamper seal caps
    cw = 0.285 * counter_scale
    ch = 0.148 * counter_scale
    cd = 0.088 * counter_scale
    cz = tank_top * 0.735
    cy_box = y_body - body_depth * 0.5 - cd * 0.36
    y_front = cy_box - cd * 0.5

    make_rounded_box(f"{prefix}_counter_shell", cw, cd, ch, 0.018 * counter_scale, 4, (counter_offset_x, cy_box, cz), mats["white"], col)
    make_rounded_box(f"{prefix}_counter_bezel", cw * 0.90, 0.014, ch * 0.84, 0.006, 2, (counter_offset_x, y_front + 0.006, cz), mats["dark"], col)
    make_front_textured_panel(
        f"{prefix}_counter_label", cw * 0.88, ch * 0.80, 0.010,
        counter_offset_x, y_front - 0.002, cz, mats[tex_key], col, thickness=0.014,
    )
    make_rounded_profile_prism(
        f"{prefix}_counter_glass", cw * 0.95, ch * 0.90, 0.006, 0.016, 4, 0.002,
        (counter_offset_x, y_front - 0.008, cz), mats["glass"], col,
    )
    # 4 corner red seal caps shifted outward to bezel corners so ZENNER text is never clipped
    for rx in (-cw * 0.442, cw * 0.442):
        for rz in (-ch * 0.405, ch * 0.405):
            make_cylinder(
                f"{prefix}_seal_{rx:.3f}_{rz:.3f}",
                0.011 * counter_scale, 0.012, 16,
                (counter_offset_x + rx, y_front - 0.006, cz + rz), mats["red"], col, axis="Y", bevel_caps=0.003,
            )

    add_port("Port_in", (-px, y_body, total_h), (0.0, 1.0, 0.0), col)
    add_port("Port_out", (+px, y_body, total_h), (0.0, 1.0, 0.0), col)
    return col


# ------------------------------------------------------------------------------
# Family B: Front-Mounted Smart Control Meters (#233, #203, #202, #204, #205, #206)
# ------------------------------------------------------------------------------


def build_smart_integrated_variant(
    col_name: str,
    prefix: str,
    width: float,
    total_h: float,
    body_depth: float,
    port_span: float,
    tex_key: str,
    mats: dict[str, bpy.types.Material],
    upper_shell_mat: str,
    lower_flap_mat: str,
    button_mat: str,
    panel_w: float = 0.306,
    panel_h: float = 0.388,
    panel_cz: float = 0.245,
    nozzle_r: float = 0.044,
    neck_mat: str = "brass",
    with_cap: bool = True,
    ic_card_slot: bool = False,
) -> bpy.types.Collection:
    """Parametric builder for integrated front-shield residential & commercial IoT meters."""
    col = make_collection(col_name)
    tank_top = total_h - (0.095 if total_h > 0.54 else 0.074)
    y_body = 0.015 if body_depth < 0.35 else 0.030
    half_h = tank_top * 0.5
    tank_w = width - 0.030

    make_rounded_box(f"{prefix}_tank_lower", tank_w, body_depth, half_h + 0.004, min(0.065, tank_w * 0.13), 5, (0.0, y_body, half_h * 0.5), mats["blue"], col)
    make_rounded_box(f"{prefix}_tank_upper", tank_w, body_depth, half_h, min(0.062, tank_w * 0.13), 5, (0.0, y_body, half_h * 1.5), mats["blue"], col)
    make_rounded_box(f"{prefix}_waist_flange", width, body_depth + 0.032, 0.020, 0.006, 3, (0.0, y_body, half_h), mats["stainless"], col)

    px = port_span * 0.5
    make_gas_nozzle_assembly(f"{prefix}_port_L", -px, y_body, tank_top - 0.006, total_h, nozzle_r, mats, col, neck_mat_key=neck_mat, with_cap=with_cap)
    make_gas_nozzle_assembly(f"{prefix}_port_R", +px, y_body, tank_top - 0.006, total_h, nozzle_r, mats, col, neck_mat_key=neck_mat, with_cap=with_cap)

    # Front integrated control housing: upper module shell (64%) + lower battery/card flap (36%)
    shell_d = 0.104
    cy_shell = y_body - body_depth * 0.5 - shell_d * 0.36
    y_front = cy_shell - shell_d * 0.5

    upper_h = panel_h * 0.65
    lower_h = panel_h * 0.37
    z_bot = panel_cz - panel_h * 0.5
    make_rounded_box(f"{prefix}_ctrl_upper", panel_w, shell_d, upper_h, 0.024, 4, (0.0, cy_shell, z_bot + panel_h - upper_h * 0.5), mats[upper_shell_mat], col)
    make_rounded_box(f"{prefix}_ctrl_lower", panel_w - 0.004, shell_d + 0.004, lower_h, 0.022, 4, (0.0, cy_shell - 0.002, z_bot + lower_h * 0.5), mats[lower_flap_mat], col)

    # Front high-res textured graphic face seamlessly flush against housing front
    face_w = panel_w * 0.91
    face_h = panel_h * 0.94
    make_front_textured_panel(f"{prefix}_ctrl_face", face_w, face_h, 0.018, 0.0, y_front - 0.004, panel_cz, mats[tex_key], col, thickness=0.014)

    # Matching 3D tactile circular button aligned strictly to texture recess (u=0.833, v_top~0.47 -> z = panel_cz + face_h*(0.5 - 0.468))
    btn_x = face_w * (1280.0 / 1536.0 - 0.5)
    btn_z = panel_cz + face_h * (0.5 - 960.0 / 2048.0)
    make_cylinder(f"{prefix}_btn", 0.014, 0.009, 20, (btn_x, y_front - 0.007, btn_z), mats[button_mat], col, axis="Y", bevel_caps=0.002)

    # Bottom dual hinges
    for hx in (-0.088, 0.088):
        make_rounded_box(f"{prefix}_hinge_{hx}", 0.024, 0.022, 0.016, 0.004, 2, (hx, cy_shell - 0.014, z_bot + 0.004), mats[lower_flap_mat], col)

    # Subtle IC card slot bezel detail if CPU-card model
    if ic_card_slot:
        slot_z = panel_cz + face_h * (0.5 - (0.64 * 2048.0 + 93.0) / 2048.0)
        make_rounded_box(f"{prefix}_ic_slot_lip", face_w * 0.50, 0.008, 0.008, 0.002, 2, (0.0, y_front - 0.005, slot_z), mats["dark"], col)

    add_port("Port_in", (-px, y_body, total_h), (0.0, 1.0, 0.0), col)
    add_port("Port_out", (+px, y_body, total_h), (0.0, 1.0, 0.0), col)
    return col


# ------------------------------------------------------------------------------
# Bespoke Specials: #256 Upgrade Add-on & #380 Commercial Ultrasonic
# ------------------------------------------------------------------------------


def build_zenner_256(mats: dict[str, bpy.types.Material]) -> bpy.types.Collection:
    """#256 Modular Base-Upgrade Meter: base meter + lower-right add-on NB-IoT box w/ antenna."""
    col = build_base_meter_variant(
        "ZENNER_SMART_UPGRADE_256", "256",
        width=0.5125, total_h=0.565, body_depth=0.312, port_span=0.325,
        tex_key="tex_256_counter", mats=mats, is_aluminum=False,
        counter_offset_x=0.0, counter_scale=1.02,
    )
    # Remove default col objects' suffix issue? Already clean! Add side-bottom external NB-IoT module
    box_x, box_y, box_z = 0.068, -0.172, 0.186
    make_rounded_box("256_iot_box", 0.228, 0.072, 0.136, 0.014, 3, (box_x, box_y, box_z), mats["shellBlueFront"], col)
    make_front_textured_panel("256_iot_face", 0.212, 0.122, 0.010, box_x, box_y - 0.037, box_z, mats["tex_256_module"], col, thickness=0.014)
    # Red wake dot on module face upper-right
    make_cylinder("256_iot_btn", 0.009, 0.008, 16, (box_x + 0.074, box_y - 0.039, box_z + 0.041), mats["red"], col, axis="Y", bevel_caps=0.002)
    # Signature vertical antenna mast rising from right edge of add-on box
    make_cylinder("256_antenna_base", 0.016, 0.036, 16, (box_x + 0.095, box_y + 0.002, box_z + 0.078), mats["shellBlueFront"], col, bevel_caps=0.004)
    make_cylinder("256_antenna_rod", 0.011, 0.095, 16, (box_x + 0.095, box_y + 0.002, box_z + 0.138), mats["shellBlueFront"], col, bevel_caps=0.005)
    return col


def build_zenner_380(mats: dict[str, bpy.types.Material]) -> bpy.types.Collection:
    """#380 Commercial Ultrasonic Gas Meter: wide racetrack battery cover + brass pressure tap."""
    col = make_collection("ZENNER_ULTRA_COMM_380")
    width, total_h, body_depth = 0.495, 0.369, 0.195
    tank_top = 0.285
    y_body = 0.024

    make_rounded_box("380_tank_blue", width - 0.022, body_depth, tank_top, 0.048, 5, (0.0, y_body, tank_top * 0.5), mats["blue"], col)
    make_rounded_box("380_mid_seam", width, body_depth + 0.016, 0.014, 0.005, 3, (0.0, y_body, tank_top * 0.48), mats["stainless"], col)

    # Wide racetrack commercial electronic control module mounted forward
    make_rounded_profile_prism("380_front_housing", 0.456, 0.244, 0.090, 0.048, 10, 0.016, (0.0, -0.088, 0.146), mats["white"], col)
    make_front_textured_panel("380_front_face", 0.422, 0.224, 0.040, 0.0, -0.134, 0.146, mats["tex_380_front"], col, corner_segs=10, thickness=0.014)

    # 4 corner teal tamper screw caps on right-hand blue battery bay door
    for bx in (0.125, 0.188):
        for bz in (0.068, 0.224):
            make_cylinder(f"380_bat_cap_{bx}_{bz}", 0.0085, 0.007, 14, (bx, -0.135, bz), mats["teal"], col, axis="Y", bevel_caps=0.002)

    # Large commercial DN50 brass threaded nozzles with translucent frost covers + right brass pressure tap
    px = 0.165
    make_gas_nozzle_assembly("380_port_L", -px, y_body, tank_top - 0.006, total_h, 0.056, mats, col, cap_mat_key="white", neck_mat_key="brass")
    make_gas_nozzle_assembly("380_port_R", +px, y_body, tank_top - 0.006, total_h, 0.056, mats, col, cap_mat_key="white", neck_mat_key="brass")
    # Brass pressure test port protruding from right port collar (+X)
    make_cylinder("380_press_tap_stem", 0.011, 0.036, 14, (px + 0.060, y_body, 0.308), mats["brass"], col, axis="X")
    make_cylinder("380_press_tap_hex", 0.015, 0.018, 6, (px + 0.076, y_body, 0.308), mats["brass"], col, axis="X", bevel_caps=0.002)

    add_port("Port_in", (-px, y_body, total_h), (0.0, 1.0, 0.0), col)
    add_port("Port_out", (+px, y_body, total_h), (0.0, 1.0, 0.0), col)
    return col


# ------------------------------------------------------------------------------
# Family D: Corrugated Stainless Steel Gas Pipes (#686, #685, #684, #683)
# ------------------------------------------------------------------------------


def make_swept_corrugated_tube(
    name: str,
    centerline: list[Vector],
    base_r: float,
    rib_amp: float,
    rib_cycles: float,
    radial_segs: int,
    mat: bpy.types.Material,
    col: bpy.types.Collection,
    uv_repeat_u: float = 0.0,
) -> bpy.types.Object:
    """Sweep a corrugated/smooth circular cross-section along an arbitrary 3D polyline."""
    bm = bmesh.new()
    n_pts = len(centerline)
    uv_layer = bm.loops.layers.uv.new("UVMap") if uv_repeat_u > 0.0 else None

    rings: list[list[bmesh.types.BMVert]] = []
    up_ref = Vector((0.0, 0.0, 1.0))

    for i, pt in enumerate(centerline):
        if i == 0:
            tangent = (centerline[1] - centerline[0]).normalized()
        elif i == n_pts - 1:
            tangent = (centerline[-1] - centerline[-2]).normalized()
        else:
            tangent = (centerline[i + 1] - centerline[i - 1]).normalized()

        if abs(tangent.dot(up_ref)) > 0.94:
            side = tangent.cross(Vector((0.0, 1.0, 0.0))).normalized()
        else:
            side = tangent.cross(up_ref).normalized()
        binorm = side.cross(tangent).normalized()

        t_frac = i / max(1, n_pts - 1)
        r_curr = base_r + (rib_amp * math.sin(t_frac * rib_cycles * 2.0 * math.pi) if rib_amp > 0.0 else 0.0)
        ring = []
        for k in range(radial_segs):
            ang = (2.0 * math.pi * k) / radial_segs
            pos = pt + (side * math.cos(ang) + binorm * math.sin(ang)) * r_curr
            ring.append(bm.verts.new(pos))
        rings.append(ring)

    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    for i in range(n_pts - 1):
        u0 = (i / max(1, n_pts - 1)) * uv_repeat_u
        u1 = ((i + 1) / max(1, n_pts - 1)) * uv_repeat_u
        for k in range(radial_segs):
            kn = (k + 1) % radial_segs
            f = bm.faces.new([rings[i][k], rings[i][kn], rings[i + 1][kn], rings[i + 1][k]])
            if uv_layer is not None:
                v0 = k / radial_segs
                v1 = (k + 1) / radial_segs
                uvs = [(u0, v0), (u0, v1), (u1, v1), (u1, v0)]
                for loop, uv_val in zip(f.loops, uvs):
                    loop[uv_layer].uv = uv_val

    return finish_mesh(bm, name, mat, col, smooth=True)


def make_hose_hex_connector(
    prefix: str,
    x_pos: float,
    y_pos: float,
    z_pos: float,
    direction_sign: float,
    mats: dict[str, bpy.types.Material],
    col: bpy.types.Collection,
    double_hex: bool = False,
) -> None:
    """Build polished stainless crimp sleeve + single/double hex union nut with internal thread bore."""
    # Crimp sleeve toward inner pipe
    make_cylinder(f"{prefix}_sleeve", 0.032, 0.038, 24, (x_pos - direction_sign * 0.044, y_pos, z_pos), mats["stainless"], col, axis="X", bevel_caps=0.003)
    if double_hex:
        make_cylinder(f"{prefix}_inner_hex", 0.040, 0.022, 6, (x_pos - direction_sign * 0.024, y_pos, z_pos), mats["stainless"], col, axis="X", bevel_caps=0.004)
    # Outer open hex swivel nut at port tip
    nut_x = x_pos - direction_sign * 0.015
    make_cylinder(f"{prefix}_hex_nut", 0.048, 0.030, 6, (nut_x, y_pos, z_pos), mats["stainless"], col, axis="X", bevel_caps=0.004)
    make_cylinder(f"{prefix}_bore", 0.028, 0.012, 20, (x_pos - direction_sign * 0.004, y_pos, z_pos), mats["dark"], col, axis="X")


def build_hose_variant(
    col_name: str,
    prefix: str,
    mode: str,
    mats: dict[str, bpy.types.Material],
) -> bpy.types.Collection:
    """Build Zenner corrugated pipe assets: pvc (smooth printed), pe (stripped metal), hd (dense + gasket)."""
    col = make_collection(col_name)
    z_axis = 0.044  # Bottom of outer R=0.044 hex nut rests flush at Z = 0.000!
    span_half = 0.360

    n_steps = 120
    pts_full: list[Vector] = []
    for i in range(n_steps + 1):
        t = i / n_steps
        x = -0.310 + 0.620 * t
        # Gentle sinusoidal bridge curve resting comfortably near Z=0.044..0.115
        y = 0.045 * math.sin(t * math.pi)
        z = z_axis + 0.042 * math.sin(t * math.pi)
        pts_full.append(Vector((x, y, z)))

    if mode == "pvc":
        # #686 Smooth PVC sleeve with crystal-clear repeating black spec printing facing viewer
        obj = make_swept_corrugated_tube(
            f"{prefix}_pvc_body", pts_full, base_r=0.028, rib_amp=0.0010, rib_cycles=26.0,
            radial_segs=28, mat=mats["tex_686_pipe"], col=col, uv_repeat_u=2.0,
        )
        obj["zennerPrintedPanel"] = 1
        make_hose_hex_connector(f"{prefix}_conn_L", -span_half, 0.0, z_axis, -1.0, mats, col, double_hex=False)
        make_hose_hex_connector(f"{prefix}_conn_R", +span_half, 0.0, z_axis, +1.0, mats, col, double_hex=False)

    elif mode == "pe":
        # #685 68% yellow corrugated PE sheath + 32% exposed gleaming stainless bellows on right
        split_idx = int(len(pts_full) * 0.68)
        make_swept_corrugated_tube(
            f"{prefix}_pe_jacket", pts_full[: split_idx + 1], base_r=0.027, rib_amp=0.0038, rib_cycles=22.0,
            radial_segs=24, mat=mats["yellow"], col=col,
        )
        make_swept_corrugated_tube(
            f"{prefix}_ss_bellows", pts_full[split_idx:], base_r=0.024, rib_amp=0.0040, rib_cycles=14.0,
            radial_segs=24, mat=mats["stainless"], col=col,
        )
        make_hose_hex_connector(f"{prefix}_conn_L", -span_half, 0.0, z_axis, -1.0, mats, col, double_hex=False)
        make_hose_hex_connector(f"{prefix}_conn_R", +span_half, 0.0, z_axis, +1.0, mats, col, double_hex=False)

    elif mode == "hd":
        # #683 High-density dense corrugation + double hex union nuts + detached black NBR gasket beside it
        make_swept_corrugated_tube(
            f"{prefix}_hd_body", pts_full, base_r=0.027, rib_amp=0.0036, rib_cycles=44.0,
            radial_segs=24, mat=mats["yellow"], col=col,
        )
        make_hose_hex_connector(f"{prefix}_conn_L", -span_half, 0.0, z_axis, -1.0, mats, col, double_hex=True)
        make_hose_hex_connector(f"{prefix}_conn_R", +span_half, 0.0, z_axis, +1.0, mats, col, double_hex=True)
        # Signature NBR rubber seal washer lying cleanly in front (Z=0.000..0.010)
        make_hollow_pipe_ring(f"{prefix}_rubber_gasket", 0.036, 0.020, 0.010, 28, (0.0, -0.075, 0.005), mats["dark"], col, axis="Z")

    add_port("Port_in", (-span_half, 0.0, z_axis), (-1.0, 0.0, 0.0), col)
    add_port("Port_out", (+span_half, 0.0, z_axis), (+1.0, 0.0, 0.0), col)
    return col


def build_zenner_coil_684(mats: dict[str, bpy.types.Material]) -> bpy.types.Collection:
    """#684 Orange-yellow engineering corrugated delivery pipe coil w/ white strapping bands."""
    col = make_collection("ZENNER_PIPE_COIL_684")
    tube_r = 0.026
    z_base = tube_r + 0.003  # Flush at Z=0

    # 3 stacked helical turns forming neat 3D industrial delivery coil
    pts: list[Vector] = []
    n_pts = 240
    turns = 3.0
    for i in range(n_pts + 1):
        t = i / n_pts
        ang = t * turns * 2.0 * math.pi
        layer = t * 2.5
        r_coil = 0.255 + 0.035 * math.sin(t * math.pi * 3.0)
        z = z_base + layer * (tube_r * 2.05)
        pts.append(Vector((r_coil * math.cos(ang), r_coil * math.sin(ang), z)))

    make_swept_corrugated_tube(
        "684_orange_coil", pts, base_r=tube_r, rib_amp=0.0022, rib_cycles=85.0,
        radial_segs=20, mat=mats["orange"], col=col,
    )

    # 4 slim hollow polymeric strapping band loops bundled neatly around coil cross-sections
    for k in range(4):
        ang = k * math.pi * 0.5 + math.pi * 0.25
        bx = 0.262 * math.cos(ang)
        by = 0.262 * math.sin(ang)
        strap = make_hollow_pipe_ring(
            f"684_strap_{k}", outer_r=0.094, inner_r=0.084, length=0.018, segments=28,
            center=(0.0, 0.0, 0.0), mat=mats["white"], col=col, axis="X",
        )
        strap.rotation_euler = (0.0, 0.0, ang + math.pi * 0.5)
        strap.location = (bx, by, 0.095)

    # Side inlet & outlet end stubs with black dust caps for tidy piping connection
    for tag, px, py, pz, sgn in [
        ("in", -0.340, -0.040, 0.145, -1.0),
        ("out", +0.340, +0.040, 0.145, +1.0),
    ]:
        make_cylinder(f"684_stub_{tag}", 0.026, 0.110, 20, (px - sgn * 0.045, py, pz), mats["orange"], col, axis="X")
        make_cylinder(f"684_cap_{tag}", 0.030, 0.022, 20, (px - sgn * 0.011, py, pz), mats["dark"], col, axis="X", bevel_caps=0.003)

    add_port("Port_in", (-0.340, -0.040, 0.145), (-1.0, 0.0, 0.0), col)
    add_port("Port_out", (+0.340, +0.040, 0.145), (+1.0, 0.0, 0.0), col)
    return col


# ==============================================================================
# Catalog Registry Table Driving All 21 Exports Cleanly
# ==============================================================================


def build_all_21_catalog() -> list[tuple[str, callable]]:
    return [
        # Existing 4 prototypes
        ("zenner-smart-378.glb", lambda m: build_zenner_378(m)),
        ("zenner-ultrasonic-379.glb", lambda m: build_zenner_379(m)),
        ("zenner-comm-valve-207.glb", lambda m: build_zenner_207(m)),
        ("zenner-detector-610.glb", lambda m: build_zenner_610(m)),
        # Base meters (4)
        ("zenner-base-wide-197.glb", lambda m: build_base_meter_variant(
            "ZENNER_BASE_WIDE_197", "197", width=0.5125, total_h=0.570, body_depth=0.308,
            port_span=0.325, tex_key="tex_197_counter", mats=m, is_aluminum=False,
        )),
        ("zenner-base-compact-198.glb", lambda m: build_base_meter_variant(
            "ZENNER_BASE_COMPACT_198", "198", width=0.5125, total_h=0.4875, body_depth=0.302,
            port_span=0.325, tex_key="tex_198_counter", mats=m, is_aluminum=False,
        )),
        ("zenner-base-temp-199.glb", lambda m: build_base_meter_variant(
            "ZENNER_BASE_TEMP_199", "199", width=0.5125, total_h=0.596, body_depth=0.312,
            port_span=0.325, tex_key="tex_199_counter", mats=m, is_aluminum=False, counter_scale=0.92,
        )),
        ("zenner-base-alu-243.glb", lambda m: build_base_meter_variant(
            "ZENNER_BASE_ALU_243", "243", width=0.4325, total_h=0.4888, body_depth=0.302,
            port_span=0.325, tex_key="tex_243_counter", mats=m, is_aluminum=True, counter_scale=0.95,
        )),
        # Residential smart meters (6)
        ("zenner-nbiot-233.glb", lambda m: build_smart_integrated_variant(
            "ZENNER_SMART_NBIOT_233", "233", width=0.5125, total_h=0.565, body_depth=0.308,
            port_span=0.325, tex_key="tex_233_front", mats=m,
            upper_shell_mat="greyWhite", lower_flap_mat="beige", button_mat="purple",
        )),
        ("zenner-smart-203.glb", lambda m: build_smart_integrated_variant(
            "ZENNER_SMART_IGSM_203", "203", width=0.510, total_h=0.4875, body_depth=0.302,
            port_span=0.325, tex_key="tex_203_front", mats=m,
            upper_shell_mat="shellBlueFront", lower_flap_mat="beige", button_mat="red",
            panel_w=0.296, panel_h=0.348, panel_cz=0.215,
        )),
        ("zenner-upgrade-256.glb", lambda m: build_zenner_256(m)),
        ("zenner-gprs-202.glb", lambda m: build_smart_integrated_variant(
            "ZENNER_SMART_GPRS_202", "202", width=0.5125, total_h=0.565, body_depth=0.308,
            port_span=0.325, tex_key="tex_202_front", mats=m,
            upper_shell_mat="shellBlueFront", lower_flap_mat="beige", button_mat="green",
        )),
        ("zenner-lora-204.glb", lambda m: build_smart_integrated_variant(
            "ZENNER_SMART_LORA_204", "204", width=0.5125, total_h=0.565, body_depth=0.308,
            port_span=0.325, tex_key="tex_204_front", mats=m,
            upper_shell_mat="shellBlueFront", lower_flap_mat="yellow", button_mat="red",
        )),
        ("zenner-ic-205.glb", lambda m: build_smart_integrated_variant(
            "ZENNER_SMART_IC_205", "205", width=0.5125, total_h=0.565, body_depth=0.308,
            port_span=0.325, tex_key="tex_205_front", mats=m,
            upper_shell_mat="shellBlueFront", lower_flap_mat="beige", button_mat="red",
            ic_card_slot=True,
        )),
        # Commercial ultrasonic & diaphragm meters (3)
        ("zenner-ultra-comm-380.glb", lambda m: build_zenner_380(m)),
        ("zenner-comm-iot-206.glb", lambda m: build_smart_integrated_variant(
            "ZENNER_COMM_IOT_206", "206", width=0.593, total_h=0.564, body_depth=0.308,
            port_span=0.420, tex_key="tex_206_front", mats=m,
            upper_shell_mat="shellBlueFront", lower_flap_mat="beige", button_mat="red",
            panel_w=0.280, panel_h=0.352, panel_cz=0.258, nozzle_r=0.056, neck_mat="stainless", with_cap=False,
        )),
        ("zenner-comm-wide-208.glb", lambda m: build_base_meter_variant(
            "ZENNER_COMM_WIDE_208", "208", width=0.711, total_h=0.6555, body_depth=0.365,
            port_span=0.502, tex_key="tex_208_counter", mats=m, is_aluminum=False,
            counter_offset_x=0.115, counter_scale=0.90, nozzle_r=0.062, neck_mat="stainless", with_cap=False,
        )),
        # Corrugated gas pipes (4)
        ("zenner-pipe-pvc-686.glb", lambda m: build_hose_variant("ZENNER_PIPE_PVC_686", "686", "pvc", m)),
        ("zenner-pipe-pe-685.glb", lambda m: build_hose_variant("ZENNER_PIPE_PE_685", "685", "pe", m)),
        ("zenner-pipe-coil-684.glb", lambda m: build_zenner_coil_684(m)),
        ("zenner-pipe-hd-683.glb", lambda m: build_hose_variant("ZENNER_PIPE_HD_683", "683", "hd", m)),
    ]


def main() -> None:
    os.makedirs(EXPORT_DIR, exist_ok=True)
    catalog = build_all_21_catalog()

    for glb_name, builder in catalog:
        clear_scene()
        mats = get_materials()
        col = builder(mats)
        export_collection_glb(col, glb_name)

    # Assemble a tidy 4-column grid showroom .blend containing all 21 models
    clear_scene()
    mats = get_materials()
    for idx, (_, builder) in enumerate(catalog):
        col = builder(mats)
        row, col_i = divmod(idx, 6)
        for obj in col.objects:
            obj.location.x += col_i * 0.85
            obj.location.y -= row * 0.85
    blend_path = EXPORT_DIR / "zenner-all-21.blend"
    bpy.ops.wm.save_as_mainfile(filepath=str(blend_path))
    print(f"SAVED FULL SHOWROOM BLEND: {blend_path} ({len(catalog)} models)")


if __name__ == "__main__":
    main()
