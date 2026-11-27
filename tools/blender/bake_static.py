"""Bake occlusion and diffuse light for a Rescue landmark's secondary UV atlas."""
from math import ceil, sqrt
from pathlib import Path

import bpy


def meshes(root):
    return [obj for obj in bpy.context.scene.objects if obj.parent == root and obj.type == "MESH"]


def bake_landmark(roots, output):
    lod0 = meshes(roots[0])
    tiles = ceil(sqrt(len(lod0)))
    for root in roots:
        for index, obj in enumerate(meshes(root)):
            layers = obj.data.uv_layers
            source = layers.active
            layer = layers.new(name="RescueBake", do_init=False)
            uvs = [tuple(uv.uv) for uv in source.data]
            low_u = min(uv[0] for uv in uvs)
            low_v = min(uv[1] for uv in uvs)
            span_u = max(max(uv[0] for uv in uvs) - low_u, .01)
            span_v = max(max(uv[1] for uv in uvs) - low_v, .01)
            for item, (u, v) in zip(layer.data, uvs):
                item.uv = ((index % tiles + .07 + .86*(u-low_u)/span_u)/tiles,
                           (index // tiles + .07 + .86*(v-low_v)/span_v)/tiles)
            layers.active = layer

    scene = bpy.context.scene
    prior = scene.render.engine
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 8
    scene.cycles.bake_type = "AO"
    scene.render.bake.margin = 2
    scene.world = bpy.data.worlds.new("Baked sky")
    scene.world.use_nodes = True
    background = next(node for node in scene.world.node_tree.nodes if node.type == "BACKGROUND")
    background.inputs["Color"].default_value = (.61,.68,.78,1)
    background.inputs["Strength"].default_value = .5
    sun_data = bpy.data.lights.new("Bake sun", "SUN")
    sun_data.energy = 1.4
    sun = bpy.data.objects.new("Bake sun", sun_data)
    scene.collection.objects.link(sun)
    sun.rotation_euler = (.55,-.37,.3)
    bpy.ops.object.select_all(action="DESELECT")
    others = [obj for root in roots[1:] for obj in meshes(root)]
    for obj in others:
        obj.hide_render = True
    for obj in lod0:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = lod0[0]
    materials = set(obj.data.materials[0] for obj in lod0)
    for kind, suffix in [("AO", "ao"), ("DIFFUSE", "light")]:
        image = bpy.data.images.new("Rescue_" + suffix, width=256, height=256, alpha=False)
        image.colorspace_settings.name = "Non-Color"
        bake_nodes = []
        for material in materials:
            node = material.node_tree.nodes.new("ShaderNodeTexImage")
            node.image = image
            material.node_tree.nodes.active = node
            bake_nodes.append((material, node))
        if kind == "DIFFUSE":
            bpy.ops.object.bake(type=kind, pass_filter={"DIRECT", "INDIRECT"}, uv_layer="RescueBake")
        else:
            bpy.ops.object.bake(type=kind, uv_layer="RescueBake")
        image.filepath_raw = str(Path(str(output) + "-" + suffix + ".png"))
        image.file_format = "PNG"
        image.save()
        for material, node in bake_nodes:
            material.node_tree.nodes.remove(node)
        bpy.data.images.remove(image)
    for obj in others:
        obj.hide_render = False
    for root in roots:
        for obj in meshes(root):
            obj.data.uv_layers.active_index = 0
    bpy.data.objects.remove(sun, do_unlink=True)
    scene.render.engine = prior
