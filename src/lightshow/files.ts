import { droneRadius, evaluate, flightVolume, sampleColor, sampleTransform, transformHoldJumps, type ShowProject, type Vec } from './project';
import { Vector3 } from 'three';
import type { LessonAction, LessonId } from './lessons';
import type { Axis, CameraPose, View } from './Viewport';
import type { WorkspaceTools } from './workspace-tools';

const storageKey = 'drone-light-show';
export type Workspace = {
  frame: number; view: View; selection: string[]; camera?: CameraPose;
  grid?: { plane: Axis | 'auto'; visible: boolean; snap: boolean };
  tools?: WorkspaceTools;
};
export type LessonProgress = { lesson: LessonId; step: number; actions?: LessonAction[]; skipped?: number[]; passed?: number[]; reviewing?: boolean; reviewReturn?: number; paused?: Workspace };
export type StudioDraft = Workspace & {
  project: ShowProject; progress: LessonProgress | null; scriptDraft?: string;
};
export type LessonDrafts = Partial<Record<LessonId, StudioDraft>>;
export type SavedShow = {
  project: ShowProject; progress: LessonProgress | null; completed?: LessonId[];
  workDraft?: StudioDraft | null; practiceDraft?: StudioDraft | null;
  lessonDrafts?: LessonDrafts;
  recentLesson?: LessonId | null;
  workspace?: Workspace;
  scriptDraft?: string;
};
export type SaveSlot = 'current' | 'recovery';

function openStorage(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(storageKey, 1);
    request.onupgradeneeded = () => request.result.createObjectStore('projects');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function readShow(slot: SaveSlot = 'current'): Promise<SavedShow | undefined> {
  const db = await openStorage();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('projects');
      const store = tx.objectStore('projects');
      const scene = store.get(slot);
      const draft = store.get(slot + ':script');
      const workspace = store.get(slot + ':lesson-workspace');
      tx.oncomplete = () => {
        const saved = scene.result;
        if (!saved || typeof saved !== 'object') { resolve(saved); return; }
        resolve({
          ...saved,
          ...(typeof draft.result === 'string' && draft.result.length <= 32000 ? { scriptDraft: draft.result } : {}),
          workspace: workspace.result ?? saved.lessonWorkspace,
        });
      };
      tx.onabort = () => reject(tx.error);
      tx.onerror = () => reject(tx.error);
    });
  } finally { db.close(); }
}

async function updateShowStorage(write: (store: IDBObjectStore) => void) {
  const db = await openStorage();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('projects', 'readwrite');
      write(tx.objectStore('projects'));
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
      tx.onerror = () => reject(tx.error);
    });
  } finally { db.close(); }
}

function storeScriptDraft(store: IDBObjectStore, slot: SaveSlot, draft: string | undefined) {
  const key = slot + ':script';
  if (draft === undefined) store.delete(key);
  else store.put(draft, key);
}

export function writeShow({ scriptDraft, workspace, ...show }: SavedShow, slot: SaveSlot, writer: string) {
  return updateShowStorage(store => {
    store.put(show, slot);
    store.put(writer, slot + ':writer');
    storeScriptDraft(store, slot, scriptDraft);
    if (workspace) store.put(workspace, slot + ':lesson-workspace');
    else store.delete(slot + ':lesson-workspace');
  });
}

export function writeWorkspace(workspace: Workspace, slot: SaveSlot, writer: string) {
  return updateShowStorage(store => {
    const owner = store.get(slot + ':writer');
    owner.onsuccess = () => {
      if (owner.result === writer) store.put(workspace, slot + ':lesson-workspace');
      else store.transaction.abort();
    };
  });
}

export function writeScriptDraft(draft: string | undefined, slot: SaveSlot, writer: string) {
  return updateShowStorage(store => {
    const owner = store.get(slot + ':writer');
    owner.onsuccess = () => {
      if (owner.result === writer) storeScriptDraft(store, slot, draft);
      else store.transaction.abort();
    };
  });
}

export function download(name: string, body: string, type = 'text/plain') {
  const url = URL.createObjectURL(new Blob([body], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportBlender(project: ShowProject) {
  // The payload is data only. User names and other values never become Python source.
  const steps = Object.fromEntries(project.objects.map(object => {
    const hasTransform = object.keys.position.length || object.keys.rotation.length || object.keys.scale.length;
    const hasColor = object.kind === 'drone' && object.keys.color.length;
    const frames = hasTransform || hasColor
      ? Array.from({ length: project.end - project.start + 1 }, (_, i) => project.start + i)
      : [project.start];
    return [object.id, frames.map(frame => ({
      frame, ...(hasTransform || frame === project.start ? sampleTransform(object, frame) : {}),
      ...(object.kind === 'drone' && (hasColor || frame === project.start) ? { color: sampleColor(object, frame, project.start) } : {}),
    }))];
  }));
  const rest = evaluate(project.objects, project.start);
  const objects = project.objects.map(({ id, name, kind, parent, length, emptyDisplay }) => ({
    id, name, kind, parent, length, emptyDisplay,
    ...(kind === 'bone' ? { head: new Vector3().setFromMatrixPosition(rest.get(id)!).toArray() as Vec } : {}),
  }));
  const holds = Object.fromEntries(project.objects.flatMap(object => {
    const jumps = transformHoldJumps(object).filter(({ frame }) => frame > project.start && frame <= project.end);
    return jumps.length ? [[object.id, jumps]] : [];
  }));
  const { size, center } = flightVolume(project.safety);
  const data = { flightArea: { size, center }, title: project.title, fps: project.fps, start: project.start, end: project.end, objects, steps, holds };
  const bytes = new TextEncoder().encode(JSON.stringify(data));
  let binary = '';
  for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));

  return `# Drone Light Show · Lukhamhan
# Blender 4.5 LTS: Text Editor > Open > Run Script. Save the result as a .blend file.
# Adds a collection to the current scene and displays LED colors in Solid view.
import base64
import json
import bpy
from mathutils import Euler, Matrix, Vector

data = json.loads(base64.b64decode("${btoa(binary)}"))
scene = bpy.context.scene
scene.render.fps = data["fps"]
scene.render.fps_base = 1
scene.frame_start = data["start"]
scene.frame_end = data["end"]

if bpy.context.object and bpy.context.object.mode != "OBJECT":
    bpy.ops.object.mode_set(mode="OBJECT")
root = bpy.data.collections.new(data["title"] + " · Light Show")
scene.collection.children.link(root)
drones = bpy.data.collections.new("Drones")
root.children.link(drones)
flight_area = bpy.data.objects.new("Flight Area", None)
root.objects.link(flight_area)
flight_area.empty_display_type = "CUBE"
flight_area.location = data["flightArea"]["center"]
flight_area.scale = [value / 2 for value in data["flightArea"]["size"]]
objects = {}
bones = {}
materials = {}
rows = data["objects"]
by_id = {row["id"]: row for row in rows}
bone_rows = [row for row in rows if row["kind"] == "bone"]

if bone_rows:
    arm_data = bpy.data.armatures.new("Show rig")
    arm = bpy.data.objects.new("Show rig", arm_data)
    root.objects.link(arm)
    bpy.context.view_layer.objects.active = arm
    arm.select_set(True)
    arm.show_in_front = True
    bpy.ops.object.mode_set(mode="EDIT")
    edit = {}
    for row in bone_rows:
        bone = arm_data.edit_bones.new(row["name"])
        bone.head = Vector(row["head"])
        bone.tail = bone.head + Vector((0, row["length"], 0))
        edit[row["id"]] = bone
    for row in bone_rows:
        if row["parent"]:
            edit[row["id"]].parent = edit[row["parent"]]
    names = {key: bone.name for key, bone in edit.items()}
    bpy.ops.object.mode_set(mode="OBJECT")
    bones = {key: arm.pose.bones[name] for key, name in names.items()}

for row in rows:
    if row["kind"] == "bone":
        continue
    if row["kind"] == "empty":
        obj = bpy.data.objects.new(row["name"], None)
        obj.empty_display_type = "CUBE" if row.get("emptyDisplay") == "cube" else "PLAIN_AXES"
        obj.empty_display_size = row["length"] if row.get("emptyDisplay") == "cube" else row["length"] / 2
        root.objects.link(obj)
    else:
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=${droneRadius})
        obj = bpy.context.object
        obj.name = row["name"]
        for collection in list(obj.users_collection):
            collection.objects.unlink(obj)
        drones.objects.link(obj)
        material = bpy.data.materials.new(row["name"] + " LED")
        material.use_nodes = True
        tree = material.node_tree
        tree.nodes.clear()
        emitter = tree.nodes.new("ShaderNodeEmission")
        emitter.inputs["Strength"].default_value = 2
        output = tree.nodes.new("ShaderNodeOutputMaterial")
        tree.links.new(emitter.outputs[0], output.inputs["Surface"])
        obj.data.materials.append(material)
        materials[row["id"]] = emitter.inputs["Color"]
    objects[row["id"]] = obj

def linear_rgb(hex_color):
    def linear(v):
        return v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4
    return tuple(linear(int(hex_color[i:i+2], 16) / 255) for i in (1, 3, 5)) + (1,)

for row in rows:
    key = row["id"]
    parent = row["parent"]
    if key in bones:
        obj = bones[key]
        rest = obj.bone.matrix_local
        if parent:
            rest = bones[parent].bone.matrix_local.inverted() @ rest
        compensation = rest.inverted()
    else:
        obj = objects[key]
        compensation = Matrix.Identity(4)
        if parent in bones:
            obj.parent = arm
            obj.parent_type = "BONE"
            obj.parent_bone = bones[parent].name
            obj.matrix_parent_inverse = Matrix.Translation((0, -by_id[parent]["length"], 0))
        elif parent:
            obj.parent = objects[parent]
    obj.rotation_mode = "QUATERNION"
    previous_rotation = None
    entries = data["steps"][key]
    for index, entry in enumerate(entries):
        frame = entry["frame"]
        if "position" in entry:
            matrix = Matrix.LocRotScale(Vector(entry["position"]), Euler(entry["rotation"], "XYZ").to_quaternion(), Vector(entry["scale"]))
            location, rotation, scale = (compensation @ matrix).decompose()
            if previous_rotation:
                rotation.make_compatible(previous_rotation)
            previous_rotation = rotation.copy()
            obj.location, obj.rotation_quaternion, obj.scale = location, rotation, scale
            if len(entries) > 1:
                for channel in ("location", "rotation_quaternion", "scale"):
                    obj.keyframe_insert(data_path=channel, frame=frame)
        if "color" in entry:
            hex_color = entry["color"]
            rgba = linear_rgb(hex_color)
            socket = materials[key]
            socket.default_value = rgba
            obj.color = rgba
            if len(entries) > 1:
                socket.keyframe_insert(data_path="default_value", frame=frame)
                # Solid view only needs the two ends of each run of identical colors.
                if (index == 0 or index == len(entries) - 1
                        or entries[index - 1].get("color") != hex_color
                        or entries[index + 1].get("color") != hex_color):
                    obj.keyframe_insert(data_path="color", frame=frame)

for block in [*objects.values(), *(socket.id_data for socket in materials.values()), *([arm] if bone_rows else [])]:
    animation = block.animation_data
    if animation and animation.action:
        for layer in animation.action.layers:
            for strip in layer.strips:
                bag = strip.channelbag(animation.action_slot)
                if bag:
                    for curve in bag.fcurves:
                        for point in curve.keyframe_points:
                            point.interpolation = "LINEAR"

channel_paths = {"position": "location", "rotation": "rotation_quaternion", "scale": "scale"}
for key, jumps in data["holds"].items():
    obj = bones[key] if key in bones else objects[key]
    animation = obj.id_data.animation_data
    frames_by_path = {}
    for jump in jumps:
        path = obj.path_from_id(channel_paths[jump["channel"]])
        frames_by_path.setdefault(path, set()).add(jump["frame"] - 1)
    for layer in animation.action.layers:
        for strip in layer.strips:
            bag = strip.channelbag(animation.action_slot)
            if bag:
                for curve in bag.fcurves:
                    frames = frames_by_path.get(curve.data_path)
                    if frames:
                        for point in curve.keyframe_points:
                            if point.co.x in frames:
                                point.interpolation = "CONSTANT"

scene.frame_set(data["start"])
for screen in bpy.data.screens:
    for area in screen.areas:
        for space in area.spaces:
            if space.type == "VIEW_3D":
                space.shading.color_type = "OBJECT"
print("Light Show imported:", data["title"])
`;
}
