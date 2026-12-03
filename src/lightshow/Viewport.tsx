'use client';

import { useTheme } from 'next-themes';
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { Edges, Line, OrbitControls, TransformControls } from '@react-three/drei';
import { AdditiveBlending, BufferGeometry, Color, DataTexture, DoubleSide, DynamicDrawUsage, Float32BufferAttribute, Group, LinearFilter, Matrix4, MOUSE, NormalBlending, OrthographicCamera, PerspectiveCamera, Plane, Raycaster, Spherical, SRGBColorSpace, TextureLoader, TOUCH, Vector2, Vector3, type GridHelper, type PointsMaterial, type Texture } from 'three';
import { Component, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import { ViewAxes, worldDirections, type AxisProjection } from './ViewAxes';
import { control } from './Timeline';
import { safetyMarks, type safetyAtFrame } from './safety-visuals';
import { axisIndices, droneRadius, evaluate, flightVolume, gridAxisForView, gridSnapStep, heart, isInsideReference, ledOff, positionOnWorkPlane, referenceHalfSize, referencePosition, referenceViews, sampleColor, viewGridAxes, type ShowProject, type Vec, type WorldAxis } from './project';

export type CameraPractice = 'introOrbit' | 'orbitSide' | 'orbitUp' | 'panCamera' | 'zoomCamera';
export type CameraFeedback = 'pan' | 'zoomIn' | 'zoomOut' | 'side' | 'up' | 'down' | 'raiseLimit';
export type ProjectionMode = 'perspective' | 'orthographic';
export type ViewportStatus = 'loading' | 'ready' | 'unavailable';
export type CameraFit = 'scene' | 'bounds' | 'selected' | 'reference';
export type CameraPose = { position: Vec; target: Vec; zoom: number; extent: number; projection?: ProjectionMode };
export type CameraNudge = { mode: 'rotate' | 'pan'; x: number; y: number } | { mode: 'zoom'; direction: -1 | 1 };
export type CameraNavigation = {
  startDrag: () => void;
  drag: (x: number, y: number) => void;
  endDrag: () => void;
  nudge: (action: CameraNudge) => void;
  projectAs: (projection: ProjectionMode) => CameraPose | undefined;
};

export type View = 'perspective' | 'front' | 'side' | 'top' | 'back' | 'left' | 'bottom';
export type Tool = 'select' | 'translate' | 'rotate' | 'scale';
export type TransformPreview = { matrix: Matrix4; mode: Exclude<Tool, 'select'> };
export type Axis = WorldAxis;
export type PointerPosition = { x: number; y: number };
export type PointerMovement = (from: PointerPosition, to: PointerPosition, pivot: Vec, axis: Axis | null, gridAxis: Axis) => Vec;

const gridRotations: Record<Axis, Vec> = { x: [0, 0, Math.PI / 2], y: [0, 0, 0], z: [Math.PI / 2, 0, 0] };
const placementRotations: Record<Axis, Vec> = { x: [Math.PI / 2, Math.PI / 2, 0], y: [Math.PI / 2, 0, 0], z: [0, 0, 0] };

const views: Record<View, [number, number, number]> = {
  perspective: [13, -22, 13], front: [0, -32, 0], side: [32, 0, 0], top: [0, -.001, 32],
  back: [0, 32, 0], left: [-32, 0, 0], bottom: [0, -.001, -32],
};
const fieldOfView = 45;

function makeBloomTexture() {
  const size = 32;
  const pixels = new Uint8Array(size * size * 4).fill(255);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const radius = Math.hypot(2 * (x + .5) / size - 1, 2 * (y + .5) / size - 1);
      pixels[(y * size + x) * 4 + 3] = Math.round(255 * Math.max(0, 1 - radius * radius) ** 2);
    }
  }
  const texture = new DataTexture(pixels, size, size);
  texture.minFilter = texture.magFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

class ViewportBoundary extends Component<{ children: ReactNode; fallback: ReactNode; onFailure: () => void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { this.props.onFailure(); }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

function FirstViewportFrame({ onReady }: { onReady: () => void }) {
  const requested = useRef<number | null>(null);
  useFrame(({ size }) => {
    if (requested.current === null && size.width > 0 && size.height > 0) {
      // R3F's frame callback runs before draw. Reveal the canvas on the next browser frame.
      requested.current = requestAnimationFrame(onReady);
    }
  });
  useEffect(() => () => {
    if (requested.current !== null) cancelAnimationFrame(requested.current);
    requested.current = null;
  }, []);
  return null;
}

function useReferenceImage(url?: string) {
  const [image, setImage] = useState<{ url: string; texture: Texture; aspect: number } | null>(null);
  useEffect(() => {
    if (!url) return;
    let current = true;
    const texture = new TextureLoader().load(url, loaded => {
      const source = loaded.image as HTMLImageElement;
      if (current && source.naturalWidth && source.naturalHeight) {
        setImage({ url, texture: loaded, aspect: source.naturalWidth / source.naturalHeight });
      }
    });
    texture.colorSpace = SRGBColorSpace;
    return () => { current = false; texture.dispose(); };
  }, [url]);
  return image?.url === url ? image : null;
}

function Reference({ reference, texture, aspect }: { reference: NonNullable<ShowProject['reference']>; texture: Texture; aspect: number }) {
  const axis = reference.axis ?? 'y';
  const position = referencePosition(reference);
  // Keep the photo just behind the grid and the points traced on it.
  position[axisIndices[axis]] += axis === 'y' ? .05 : -.05;
  return (
    <mesh position={position} rotation={placementRotations[axis]} raycast={() => null}>
      <planeGeometry args={[reference.size, reference.size / aspect]} />
      <meshBasicMaterial map={texture} transparent opacity={reference.opacity} depthWrite={false} side={DoubleSide} />
    </mesh>
  );
}

function FlightFrame({ volume, dark }: { volume: ReturnType<typeof flightVolume>; dark: boolean }) {
  const { min, max, size } = volume;
  const pillars = useMemo(() => new BufferGeometry().setAttribute('position', new Float32BufferAttribute([
    min[0], min[1], min[2], min[0], min[1], max[2],
    min[0], max[1], min[2], min[0], max[1], max[2],
    max[0], min[1], min[2], max[0], min[1], max[2],
    max[0], max[1], min[2], max[0], max[1], max[2],
  ], 3)), [min, max]);
  useEffect(() => () => pillars.dispose(), [pillars]);
  return <>
    <lineSegments geometry={pillars} raycast={() => null}>
      <lineBasicMaterial color={dark ? '#489ac8' : '#398bb8'} />
    </lineSegments>
    {[min[2], max[2]].map((z, i) => (
      <mesh key={i} position={[0, 0, z]} raycast={() => null}>
        <planeGeometry args={[size[0], size[1]]} />
        <meshBasicMaterial color={dark ? '#398bc5' : '#56a3d1'} transparent opacity={i === 0 ? .075 : .02} side={DoubleSide} depthWrite={false} />
        <Edges color={dark ? '#74ceff' : '#246d9c'} />
      </mesh>
    ))}
  </>;
}

type Props = {
  project: ShowProject;
  frame: number;
  selection: Set<string>;
  view: View;
  projectionMode: ProjectionMode;
  fit: number;
  fitTarget: CameraFit;
  restoredCamera?: CameraPose;
  onCameraPose: (pose: CameraPose) => void;
  cameraNavigation: RefObject<CameraNavigation | null>;
  tool: Tool;
  touchSelect: boolean;
  axis: Axis | null;
  grid: boolean;
  gridAxis: Axis;
  gridOffset: number;
  pointsInView: RefObject<(() => { id: string; x: number; y: number }[]) | null>;
  pointerMovement: RefObject<PointerMovement | null>;
  onPlace?: (position: Vec | null) => void;
  tracePlacement: boolean;
  snap: boolean;
  modal: boolean;
  readOnly: boolean;
  colorMode: boolean;
  bloom: boolean;
  showPlayback: boolean;
  warningPoints: Vec[];
  safety: ReturnType<typeof safetyAtFrame>;
  evaluatedWorlds?: ReturnType<typeof evaluate> | null;
  cameraSample: boolean;
  onSelect: (id: string, additive: boolean) => void;
  onClear: () => void;
  onView: (view: View) => void;
  onOpenCoordinates: () => void;
  cameraPractice?: CameraPractice;
  onCameraPractice: (action: CameraPractice, progress: number, feedback: CameraFeedback | null, committed: boolean) => void;
  onOrbit: (oblique: boolean, rotated: boolean, gridAxis: Axis) => void;
  onTransform: (matrix: Matrix4, mode: Exclude<Tool, 'select'>) => void;
  onTransformPreview: (preview: TransformPreview | null) => void;
};

function Scene(props: Props & {
  onProjection: (projection: AxisProjection[]) => void;
}) {
  const { project, frame, selection, view, projectionMode, fit, fitTarget, restoredCamera, onCameraPose, tool, axis, grid, snap, modal, colorMode, bloom, showPlayback, onProjection, onOrbit, cameraPractice, onCameraPractice, cameraNavigation, onTransformPreview } = props;
  const { size, set, get, gl } = useThree();
  const { resolvedTheme } = useTheme();
  const dark = showPlayback || resolvedTheme === 'dark';
  const reference = useRef(project.reference);
  reference.current = project.reference;
  const perspective = useMemo(() => new PerspectiveCamera(fieldOfView, 1, .1, 1800), []);
  const orthographic = useMemo(() => new OrthographicCamera(-10, 10, 10, -10, .1, 1800), []);
  const camera = projectionMode === 'perspective' ? perspective : orthographic;
  const controls = useRef<React.ComponentRef<typeof OrbitControls>>(null);
  const minorGrid = useRef<GridHelper>(null);
  const transformControls = useRef<React.ComponentRef<typeof TransformControls>>(null);
  const appliedCamera = useRef<CameraPose | undefined>(undefined);
  const objects = project.objects;
  const drones = useMemo(() => objects.filter(o => o.kind === 'drone'), [objects]);
  const bloomTexture = useMemo(makeBloomTexture, []);
  const bloomMaterial = useRef<PointsMaterial>(null);
  const halo = useMemo(() => {
    const geometry = new BufferGeometry();
    const position = new Float32BufferAttribute(new Float32Array(drones.length * 3), 3).setUsage(DynamicDrawUsage);
    const color = new Float32BufferAttribute(new Float32Array(drones.length * 3), 3).setUsage(DynamicDrawUsage);
    geometry.setAttribute('position', position);
    geometry.setAttribute('color', color);
    geometry.setDrawRange(0, 0);
    return { geometry, position, color };
  }, [drones.length]);
  useEffect(() => () => bloomTexture.dispose(), [bloomTexture]);
  useEffect(() => () => halo.geometry.dispose(), [halo]);
  useFrame(() => {
    if (bloomMaterial.current && camera instanceof OrthographicCamera) {
      bloomMaterial.current.size = Math.min(110, 1.5 * size.height * camera.zoom / (camera.top - camera.bottom));
    }
    if (minorGrid.current && controls.current) {
      const visibleHeight = camera instanceof OrthographicCamera
        ? (camera.top - camera.bottom) / camera.zoom
        : 2 * camera.position.distanceTo(controls.current.target) * Math.tan(camera.getEffectiveFOV() * Math.PI / 360);
      const gap = gridSnapStep * size.height / visibleHeight;
      minorGrid.current.visible = gap > 3;
      minorGrid.current.material.opacity = Math.min(.33, Math.max(0, (gap - 3) * .1));
    }
  });
  const others = useMemo(() => objects.filter(o => o.kind !== 'drone'), [objects]);
  const worlds = useMemo(() => props.evaluatedWorlds ?? evaluate(objects, frame), [props.evaluatedWorlds, objects, frame]);
  const collisionLines = useMemo(() => props.safety.pairs.flatMap(pair => pair.map(id => {
    const { elements } = worlds.get(id)!;
    return [elements[12], elements[13], elements[14]] as Vec;
  })), [props.safety.pairs, worlds]);
  const closeColor = dark ? '#ff5868' : '#c91832';
  const volume = useMemo(() => flightVolume(project.safety), [project.safety]);
  const gridNormal = axisIndices[props.gridAxis];
  const gridRadius = Math.ceil(volume.max.reduce((radius, max, index) => (
    index === gridNormal ? radius : Math.max(radius, max, -volume.min[index])
  ), 60) / 2) * 2;
  const gridSize = gridRadius * 2;
  const currentVolume = useRef(volume);
  currentVolume.current = volume;
  const gridPosition: Vec = [0, 0, 0];
  gridPosition[gridNormal] = props.gridOffset;
  const { onPlace, tracePlacement } = props;
  const referenceImage = useReferenceImage(project.reference?.url);
  const decodedAspect = useRef<number | undefined>(undefined);
  decodedAspect.current = referenceImage?.aspect;
  const placementSize = tracePlacement ? Math.max(600, gridSize) : gridSize;
  const placementMarker = useRef<Group>(null);
  const validMarker = useRef<Group>(null);
  const invalidMarker = useRef<Group>(null);
  const placementRotation = placementRotations[props.gridAxis];
  function resolvePlacement(hit: Vector3) {
    const point = positionOnWorkPlane(hit.toArray(), props.gridAxis, props.gridOffset, snap);
    const allowed = tracePlacement
      ? Boolean(project.reference && referenceImage && isInsideReference(project.reference, referenceImage.aspect, hit.toArray()) &&
        isInsideReference(project.reference, referenceImage.aspect, point))
      : point.every((coordinate, index) => coordinate >= volume.min[index] && coordinate <= volume.max[index]);
    return { point, allowed };
  }

  function hidePlacementMarker() {
    if (placementMarker.current) placementMarker.current.visible = false;
  }
  const direction = useRef(new Vector3(...views[view]).normalize());
  const currentWorlds = useRef(worlds);
  currentWorlds.current = worlds;
  const currentSelection = useRef(selection);
  currentSelection.current = selection;
  const warningPoints = useRef(props.warningPoints);
  warningPoints.current = props.warningPoints;
  const { gridAxis, gridOffset } = props;
  const samplePoints = useMemo(() => props.cameraSample
    ? heart.map(([x, , z]): Vec => {
      if (gridAxis === 'x') return [gridOffset, x, z];
      if (gridAxis === 'y') return [x, gridOffset, z];
      return [x, z - 6, gridOffset];
    }) : [], [props.cameraSample, gridAxis, gridOffset]);
  const cameraSample = useRef(samplePoints);
  cameraSample.current = samplePoints;
  useLayoutEffect(() => {
    props.pointsInView.current = () => {
      camera.updateMatrixWorld();
      const bounds = gl.domElement.getBoundingClientRect();
      const result = [];
      for (const [id, matrix] of currentWorlds.current) {
        const point = new Vector3().setFromMatrixPosition(matrix).project(camera);
        if (point.z >= -1 && point.z <= 1) result.push({ id, x: (1 + point.x) * bounds.width / 2, y: (1 - point.y) * bounds.height / 2 });
      }
      return result;
    };
    return () => { props.pointsInView.current = null; };
  }, [camera, gl, props.pointsInView]);

  const points = useRef<import('three').InstancedMesh>(null);
  const selected = useRef<import('three').InstancedMesh>(null);
  const gizmo = useMemo(() => new Group(), []);
  const mainId = [...selection].at(-1);
  const active = mainId ? objects.find(o => o.id === mainId) : undefined;
  const canTransform = Boolean(active && tool !== 'select' && !showPlayback && !modal && !props.readOnly && !onPlace && !(tool === 'scale' && active.kind === 'bone'));
  const [dragging, setDragging] = useState(false);
  const origin = useRef<Matrix4 | null>(null);

  useEffect(() => {
    if (canTransform) return;
    origin.current = null;
    setDragging(false);
    onTransformPreview(null);
  }, [canTransform, onTransformPreview]);

  const cameraSnapshot = useCallback((target: Vector3) => {
    const position = camera.position.clone().sub(target);
    return {
      azimuth: Math.atan2(position.x, -position.y),
      elevation: Math.atan2(position.z, Math.hypot(position.x, position.y)),
      distance: position.length(),
      zoom: camera.zoom,
      target: target.clone(),
    };
  }, [camera]);
  const gestureStart = useRef<ReturnType<typeof cameraSnapshot> | null>(null);
  const practiced = useRef(0);
  useLayoutEffect(() => {
    gestureStart.current = null;
    practiced.current = 0;
    if (cameraPractice) onCameraPractice(cameraPractice, 0, null, false);
  }, [cameraPractice, onCameraPractice]);

  const startCameraDrag = useCallback(() => {
    gestureStart.current = cameraPractice && controls.current ? cameraSnapshot(controls.current.target) : null;
  }, [cameraPractice, cameraSnapshot]);
  const measureGesture = useCallback((start: ReturnType<typeof cameraSnapshot> | null, commit = false) => {
    const orbit = controls.current;
    if (!orbit || !start || !cameraPractice) return;
    const now = cameraSnapshot(orbit.target);
    const angle = now.azimuth - start.azimuth;
    const alignment = Math.sin(start.elevation) * Math.sin(now.elevation) +
      Math.cos(start.elevation) * Math.cos(now.elevation) * Math.cos(angle);
    const side = Math.abs(Math.atan2(Math.sin(angle), Math.cos(angle))) / (Math.PI / 12);
    const rise = (now.elevation - start.elevation) / (Math.PI / 18);
    const pan = now.target.distanceTo(start.target) / .25;
    const zoom = (camera instanceof OrthographicCamera ? now.zoom / start.zoom - 1 : 1 - now.distance / start.distance) / .04;
    const ratios = {
      introOrbit: Math.acos(Math.max(-1, Math.min(1, alignment))) / (Math.PI / 15),
      orbitSide: side,
      orbitUp: rise,
      panCamera: pan,
      zoomCamera: zoom,
    };
    const ratio = ratios[cameraPractice];
    const movements: [number, CameraFeedback, CameraPractice | null][] = [
      [pan, 'pan', 'panCamera'],
      [Math.abs(zoom), zoom > 0 ? 'zoomIn' : 'zoomOut', zoom > 0 ? 'zoomCamera' : null],
      [Math.abs(rise), rise > 0 ? 'up' : 'down', rise > 0 ? 'orbitUp' : null],
      [side, 'side', 'orbitSide'],
    ];
    const [magnitude, movement, expected] = movements.reduce((strongest, item) => item[0] > strongest[0] ? item : strongest);
    const matches = cameraPractice === expected ||
      (cameraPractice === 'introOrbit' && (movement === 'up' || movement === 'down' || movement === 'side'));
    const correcting = !matches && magnitude >= Math.max(.4, ratio * 1.35);
    let feedback: CameraFeedback | null = correcting ? movement : null;
    const total = Math.min(1, practiced.current + (correcting ? 0 : Math.max(0, ratio)));
    if (cameraPractice === 'orbitUp' && total < 1 && now.elevation >= Math.PI / 2 - .01) feedback = 'raiseLimit';
    if (commit) practiced.current = total;
    onCameraPractice(cameraPractice, Math.floor(total * 100 + 1e-8), feedback, commit);
  }, [camera, cameraPractice, cameraSnapshot, onCameraPractice]);
  const endCameraDrag = useCallback(() => {
    measureGesture(gestureStart.current, true);
    gestureStart.current = null;
  }, [measureGesture]);

  const syncOrientation = useCallback(() => {
    if (!controls.current) return;
    const offset = camera.position.clone().sub(controls.current.target).normalize();
    const rotated = offset.dot(direction.current) < .9999;
    const moved = view === 'perspective' || rotated;
    onOrbit(moved, rotated, gridAxisForView(offset.toArray(), viewGridAxes[view]));
    const inverse = camera.quaternion.clone().invert();
    onProjection(worldDirections.map(axis => {
      const projected = new Vector3(...axis).applyQuaternion(inverse);
      return { x: projected.x, y: projected.y, depth: projected.z };
    }));
  }, [camera, view, onProjection, onOrbit]);

  const readCameraPose = useCallback((): CameraPose | undefined => {
    if (!controls.current) return;
    return {
      position: camera.position.toArray(), target: controls.current.target.toArray(),
      zoom: camera.zoom, extent: Number(camera.userData.extent ?? 16), projection: projectionMode,
    };
  }, [camera, projectionMode]);

  const saveCameraPose = useCallback(() => {
    const pose = readCameraPose();
    if (pose) onCameraPose(pose);
  }, [readCameraPose, onCameraPose]);

  const projectAs = useCallback((next: ProjectionMode): CameraPose | undefined => {
    const pose = readCameraPose();
    if (!pose || !controls.current || modal || dragging) return;
    // Match the visible height through the orbit target in both projections.
    const distance = camera.position.distanceTo(controls.current.target);
    const perspectiveHeight = 2 * distance * Math.tan(fieldOfView * Math.PI / 360);
    const aspect = Math.max(.01, size.width / Math.max(1, size.height));
    const orthographicHeight = pose.extent * Math.max(1, 1 / aspect);
    const visibleHeight = (projectionMode === 'perspective' ? perspectiveHeight : orthographicHeight) / pose.zoom;
    return {
      ...pose, projection: next,
      zoom: (next === 'perspective' ? perspectiveHeight : orthographicHeight) / visibleHeight,
    };
  }, [camera, dragging, modal, projectionMode, readCameraPose, size.width, size.height]);

  const rotate = useCallback((x: number, y: number) => {
    const orbit = controls.current;
    if (!orbit || modal || dragging || (!x && !y)) return;
    const offset = camera.position.clone().sub(orbit.target);
    const spherical = new Spherical().setFromVector3(new Vector3(offset.x, offset.z, -offset.y));
    spherical.theta -= x * .012;
    spherical.phi = Math.min(Math.PI - .00001, Math.max(.00001, spherical.phi - y * .012));
    offset.setFromSpherical(spherical);
    camera.position.set(offset.x, -offset.z, offset.y).add(orbit.target);
    orbit.update();
    syncOrientation();
    saveCameraPose();
  }, [camera, dragging, modal, syncOrientation, saveCameraPose]);

  const nudge = useCallback((action: CameraNudge) => {
    const orbit = controls.current;
    if (!orbit || modal || dragging) return;
    const start = cameraSnapshot(orbit.target);
    if (action.mode === 'rotate') {
      const step = Math.PI / 12 / .012;
      rotate(action.x * step, action.y * step);
    } else {
      if (action.mode === 'pan') {
        const offset = new Vector3(action.x, action.y, 0).applyQuaternion(camera.quaternion)
          .multiplyScalar(Math.max(.4, start.distance * .04));
        camera.position.add(offset);
        orbit.target.add(offset);
      } else if (action.mode === 'zoom') {
        const factor = action.direction === 1 ? .9 : 1 / .9;
        if (camera instanceof OrthographicCamera) {
          camera.zoom = Math.min(40, Math.max(.05, camera.zoom / factor));
          camera.updateProjectionMatrix();
        } else {
          const offset = camera.position.clone().sub(orbit.target);
          offset.setLength(Math.min(1200, Math.max(.5, start.distance * factor)));
          camera.position.copy(orbit.target).add(offset);
        }
      }
      orbit.update();
      syncOrientation();
      saveCameraPose();
    }
    measureGesture(start, true);
  }, [camera, cameraSnapshot, dragging, measureGesture, modal, rotate, syncOrientation, saveCameraPose]);

  useLayoutEffect(() => {
    const ray = new Raycaster(), screen = new Vector2(), plane = new Plane();
    const axisDirection = { x: new Vector3(1, 0, 0), y: new Vector3(0, 1, 0), z: new Vector3(0, 0, 1) };
    const before = new Vector3(), after = new Vector3();
    const mapping: PointerMovement = (from, to, pivot, axis, gridAxis) => {
      const bounds = gl.domElement.getBoundingClientRect();
      if (!bounds.width || !bounds.height) return [0, 0, 0];
      camera.updateMatrixWorld();
      const facing = camera.getWorldDirection(new Vector3());
      const constrained = axis ? axisDirection[axis] : null;
      const gridNormal = axisDirection[gridAxis];
      const normal = constrained ? facing.clone().projectOnPlane(constrained) :
        Math.abs(facing.dot(gridNormal)) > .08 ? gridNormal : facing;
      if (normal.lengthSq() < .0001) return [0, 0, 0];
      const origin = new Vector3(...pivot);
      function hit(point: PointerPosition, result: Vector3) {
        screen.set(2 * (point.x - bounds.left) / bounds.width - 1, 1 - 2 * (point.y - bounds.top) / bounds.height);
        ray.setFromCamera(screen, camera);
        return ray.ray.intersectPlane(plane, result);
      }
      plane.setFromNormalAndCoplanarPoint(normal.clone().normalize(), origin);
      if (!hit(from, before) || !hit(to, after) || before.distanceToSquared(after) > 2500) {
        if (constrained) return [0, 0, 0];
        plane.setFromNormalAndCoplanarPoint(facing, origin);
        if (!hit(from, before) || !hit(to, after)) return [0, 0, 0];
      }
      const delta = after.sub(before);
      if (constrained) delta.projectOnVector(constrained);
      else delta[gridAxis] = 0;
      return delta.toArray();
    };
    props.pointerMovement.current = mapping;
    return () => { if (props.pointerMovement.current === mapping) props.pointerMovement.current = null; };
  }, [camera, gl, props.pointerMovement]);

  useLayoutEffect(() => {
    cameraNavigation.current = { startDrag: startCameraDrag, drag: rotate, endDrag: endCameraDrag, nudge, projectAs };
    return () => { cameraNavigation.current = null; };
  }, [cameraNavigation, endCameraDrag, nudge, projectAs, rotate, startCameraDrag]);

  useLayoutEffect(() => {
    const canvas = gl.domElement;
    let restore: (() => void) | undefined;
    let timer = 0;
    function useLeftButton(event: PointerEvent) {
      window.clearTimeout(timer);
      restore?.();
      restore = undefined;
      const orbit = controls.current;
      if (!orbit?.enabled || event.button !== 0 || !event.altKey || event.pointerType === 'touch' || event.ctrlKey || event.metaKey) return;
      const leftAction = orbit.mouseButtons.LEFT;
      const transform = transformControls.current;
      orbit.mouseButtons.LEFT = MOUSE.ROTATE;
      transform?.detach();
      // OrbitControls chooses rotate or Shift-pan on pointerdown and keeps that action until release.
      restore = () => {
        orbit.mouseButtons.LEFT = leftAction;
        if (transform && transformControls.current === transform) transform.attach(gizmo);
      };
      timer = window.setTimeout(() => { restore?.(); restore = undefined; }, 0);
    }
    canvas.addEventListener('pointerdown', useLeftButton, true);
    return () => {
      window.clearTimeout(timer);
      restore?.();
      canvas.removeEventListener('pointerdown', useLeftButton, true);
    };
  }, [gizmo, gl]);

  useEffect(() => {
    const canvas = gl.domElement;
    const scroll = (event: WheelEvent) => {
      // A touchpad sends a horizontal wheel delta for a two-finger sideways swipe.
      if (modal || dragging || event.ctrlKey || Math.abs(event.deltaX) <= Math.abs(event.deltaY)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      const scale = event.deltaMode === 1 ? 14 : 1;
      const orbit = controls.current;
      const start = orbit && cameraPractice ? cameraSnapshot(orbit.target) : null;
      rotate(Math.max(-45, Math.min(45, event.deltaX * scale)), 0);
      measureGesture(start, true);
    };
    canvas.addEventListener('wheel', scroll, { capture: true, passive: false });
    return () => canvas.removeEventListener('wheel', scroll, true);
  }, [gl, rotate, modal, dragging, cameraPractice, cameraSnapshot, measureGesture]);

  useLayoutEffect(() => {
    const previous = get().camera;
    set({ camera });
    return () => { set({ camera: previous }); };
  }, [camera, get, set]);
  useLayoutEffect(() => {
    const pose = restoredCamera !== appliedCamera.current ? restoredCamera : undefined;
    appliedCamera.current = restoredCamera;
    const target = new Vector3(0, 0, 5);
    let extent = 16;
    const picture = reference.current;
    const imageAxis = picture?.axis ?? 'y';
    const seePicture = picture?.visible && view === referenceViews[imageAxis];
    const pictureOnly = seePicture && fitTarget === 'reference';
    const fitSelected = fitTarget === 'selected';
    const locations = fit && !pictureOnly ? Array.from(currentWorlds.current)
      .filter(([id]) => !fitSelected || !currentSelection.current.size || currentSelection.current.has(id))
      .map(([, matrix]) => new Vector3().setFromMatrixPosition(matrix)) : [];
    if (fitSelected) locations.push(...warningPoints.current.map(position => new Vector3(...position)));
    const includeBounds = fitTarget === 'bounds' && !cameraSample.current.length;
    if (!pictureOnly) locations.push(...cameraSample.current.map(position => new Vector3(...position)));
    if (includeBounds) {
      const { min, max } = currentVolume.current;
      locations.push(new Vector3(...min), new Vector3(...max));
    }
    if (!fitSelected && fit && seePicture && picture) {
      const center = new Vector3(...referencePosition(picture));
      const half = new Vector3(...referenceHalfSize(picture, decodedAspect.current));
      locations.push(center.clone().sub(half), center.add(half));
    }
    if (locations.length) {
      const min = locations.reduce((a, p) => a.min(p), locations[0].clone());
      const max = locations.reduce((a, p) => a.max(p), locations[0].clone());
      target.copy(min).add(max).multiplyScalar(.5);
      const span = max.clone().sub(min);
      extent = Math.max(8, pictureOnly ? Math.max(span.x, span.y, span.z) * 1.2 : span.length() * (includeBounds ? 1.06 : 1.5));
    }
    gestureStart.current = null;
    camera.up.set(0, 0, 1);
    direction.current.set(...views[view]).normalize();
    camera.position.copy(target).addScaledVector(direction.current, pictureOnly ? Math.min(1200, extent * 1.55) : extent * 1.55);
    if (pose) {
      target.fromArray(pose.target);
      camera.position.fromArray(pose.position);
    }
    camera.lookAt(target);
    camera.userData.extent = pose?.extent ?? extent;
    camera.zoom = pose?.zoom ?? 1;
    controls.current?.target.copy(target);
    controls.current?.update();
    camera.updateProjectionMatrix();
    syncOrientation();
    saveCameraPose();
  }, [view, camera, fit, fitTarget, restoredCamera, syncOrientation, saveCameraPose]);
  useLayoutEffect(() => {
    const ratio = Math.max(.01, size.width / Math.max(1, size.height));
    if (camera instanceof PerspectiveCamera) camera.aspect = ratio;
    else {
      const radius = Number(camera.userData.extent ?? 16) / 2;
      camera.top = radius * Math.max(1, 1 / ratio);
      camera.bottom = -camera.top;
      camera.right = camera.top * ratio;
      camera.left = -camera.right;
    }
    camera.updateProjectionMatrix();
  }, [camera, size, fit, fitTarget, view, restoredCamera]);

  useLayoutEffect(() => {
    if (!points.current || !selected.current) return;
    let count = 0;
    let lit = 0;
    const matrix = new Matrix4();
    const paint = new Color();
    const unlit = new Matrix4().makeScale(0, 0, 0);
    drones.forEach((object, index) => {
      const world = worlds.get(object.id)!;
      const flags = props.safety.marks.get(object.id) ?? 0;
      const warningColor = flags & safetyMarks.close ? closeColor
        : flags & safetyMarks.fast ? (dark ? '#ffde52' : '#d39b00')
        : flags & safetyMarks.boundary ? (dark ? '#c4a5ff' : '#7545b9') : undefined;
      const color = warningColor ?? (colorMode ? sampleColor(object, frame, project.start) : dark ? '#84a9be' : '#37617b');
      points.current!.setMatrixAt(index, showPlayback && color === ledOff ? unlit : world);
      points.current!.setColorAt(index, paint.set(color));
      if (bloom && colorMode && color !== ledOff) {
        const { elements } = world;
        halo.position.setXYZ(lit, elements[12], elements[13], elements[14]);
        halo.color.setXYZ(lit++, paint.r, paint.g, paint.b);
      }
      if (!showPlayback && selection.has(object.id)) {
        selected.current!.setMatrixAt(count, matrix.copy(world).multiply(new Matrix4().makeScale(1.55, 1.55, 1.55)));
        selected.current!.setColorAt(count++, paint.set(warningColor ?? (color === ledOff ? (dark ? '#526373' : '#66737f') : (dark ? '#aff2ff' : '#164b86'))));
      }
    });
    selected.current.count = count;
    points.current.instanceMatrix.needsUpdate = true;
    selected.current.instanceMatrix.needsUpdate = true;
    if (selected.current.instanceColor) selected.current.instanceColor.needsUpdate = true;
    if (points.current.instanceColor) points.current.instanceColor.needsUpdate = true;
    points.current.computeBoundingSphere();
    if (bloom && colorMode) {
      halo.geometry.setDrawRange(0, lit);
      halo.position.needsUpdate = true;
      halo.color.needsUpdate = true;
    }
  }, [drones, worlds, frame, selection, colorMode, dark, project.start, bloom, halo, showPlayback, props.safety.marks, closeColor]);

  useLayoutEffect(() => {
    if (!active || dragging) return;
    gizmo.position.setFromMatrixPosition(worlds.get(active.id)!);
    gizmo.rotation.set(0, 0, 0);
    gizmo.scale.set(1, 1, 1);
    gizmo.updateMatrix();
  }, [active, worlds, dragging, canTransform, gizmo]);

  const pick = (event: ThreeEvent<MouseEvent>, id?: string) => {
    if (!id || event.altKey || event.delta > 5 || dragging || modal || props.readOnly || showPlayback || onPlace) return;
    event.stopPropagation();
    props.onSelect(id, event.shiftKey || event.ctrlKey || event.metaKey);
  };

  return (
    <>
      <OrbitControls key={view} ref={controls} makeDefault camera={camera} domElement={gl.domElement} enabled={!dragging && !modal} enableDamping={false}
        mouseButtons={{ LEFT: tool === 'select' || showPlayback ? undefined : MOUSE.PAN, MIDDLE: MOUSE.ROTATE, RIGHT: MOUSE.PAN }}
        touches={{ ONE: props.touchSelect ? undefined : TOUCH.PAN, TWO: TOUCH.DOLLY_ROTATE }}
        onStart={() => {
          hidePlacementMarker();
          startCameraDrag();
        }}
        onChange={() => { hidePlacementMarker(); syncOrientation(); measureGesture(gestureStart.current); }}
        onEnd={() => { endCameraDrag(); saveCameraPose(); }} />
      {grid && !showPlayback && (
        <gridHelper args={[gridSize, gridSize / 2, dark ? '#6b8199' : '#8c9eb2', dark ? '#46576c' : '#d2dce7']}
          rotation={gridRotations[props.gridAxis]} position={gridPosition}
        />
      )}
      {grid && snap && !showPlayback && (
        <gridHelper ref={minorGrid} args={[gridSize, gridSize / gridSnapStep, dark ? '#6b8199' : '#8c9eb2', dark ? '#6b8199' : '#8c9eb2']}
          rotation={gridRotations[props.gridAxis]} position={gridPosition} visible={false} material-transparent material-depthWrite={false} />
      )}
      {!showPlayback && <><axesHelper args={[2]} /><FlightFrame volume={volume} dark={dark} /></>}
      {!showPlayback && samplePoints.map((position, index) => <mesh key={index} position={position} raycast={() => null}>
        <icosahedronGeometry args={[droneRadius * 1.35, 1]} />
        <meshBasicMaterial wireframe color={dark ? '#ff94c0' : '#a43873'} />
      </mesh>)}
      {collisionLines.length > 0 && <Line segments points={collisionLines} color={closeColor}
        depthTest={false} lineWidth={2.5} renderOrder={4} raycast={() => null} />}
      {!showPlayback && project.reference?.visible && referenceImage &&
        <Reference reference={project.reference} texture={referenceImage.texture} aspect={referenceImage.aspect} />}
      {onPlace && !modal && <group key={view + ':' + projectionMode + ':' + fit + ':' + props.gridAxis + ':' + props.gridOffset + ':' + snap + ':' + tracePlacement}>
        <mesh position={gridPosition} rotation={placementRotation}
          onPointerMove={event => {
            if (event.altKey || event.buttons || event.pointerType === 'touch') {
              hidePlacementMarker();
              return;
            }
            const marker = placementMarker.current;
            if (!marker || !validMarker.current || !invalidMarker.current) return;
            const { point, allowed } = resolvePlacement(event.point);
            marker.position.fromArray(point);
            validMarker.current.visible = allowed;
            invalidMarker.current.visible = !allowed;
            marker.visible = true;
          }}
          onPointerOut={hidePlacementMarker}
          onClick={event => {
            if (event.altKey || event.delta > 5 || event.button !== 0) return;
            event.stopPropagation();
            const { point, allowed } = resolvePlacement(event.point);
            onPlace(allowed ? point : null);
          }}>
          <planeGeometry args={[placementSize, placementSize]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} side={DoubleSide} />
        </mesh>
        <group ref={placementMarker} rotation={placementRotation} visible={false}>
          <group ref={validMarker}>
            <mesh renderOrder={6}>
              <ringGeometry args={[droneRadius * 1.5, droneRadius * 1.85, 32]} />
              <meshBasicMaterial color={dark ? '#7dd3fc' : '#0369a1'} depthTest={false} depthWrite={false} side={DoubleSide} />
            </mesh>
            <mesh renderOrder={6}>
              <sphereGeometry args={[droneRadius * .65, 12, 8]} />
              <meshBasicMaterial color={dark ? '#7dd3fc' : '#0369a1'} depthTest={false} depthWrite={false} />
            </mesh>
          </group>
          <group ref={invalidMarker}>
            <Line points={[[-.3, -.3, 0], [.3, .3, 0]]} color={dark ? '#ffc078' : '#b45309'} lineWidth={2} depthTest={false} raycast={() => null} />
            <Line points={[[-.3, .3, 0], [.3, -.3, 0]]} color={dark ? '#ffc078' : '#b45309'} lineWidth={2} depthTest={false} raycast={() => null} />
          </group>
        </group>
      </group>}
      <instancedMesh ref={points} key={drones.length} args={[undefined, undefined, drones.length]} frustumCulled={false}
        onClick={event => pick(event, event.instanceId === undefined ? undefined : drones[event.instanceId]?.id)}>
        <icosahedronGeometry args={[droneRadius, 2]} /><meshBasicMaterial />
      </instancedMesh>
      <instancedMesh ref={selected} key={'selected-' + drones.length} args={[undefined, undefined, drones.length]} frustumCulled={false} raycast={() => null}>
        <icosahedronGeometry args={[droneRadius, 1]} /><meshBasicMaterial wireframe />
      </instancedMesh>
      {bloom && colorMode && <points geometry={halo.geometry} frustumCulled={false} raycast={() => null}>
        <pointsMaterial key={projectionMode} ref={bloomMaterial} map={bloomTexture} vertexColors size={3.6}
          transparent depthWrite={false} toneMapped={false}
          opacity={dark ? .66 : .42} blending={dark ? AdditiveBlending : NormalBlending} />
      </points>}
      {!showPlayback && others.map(object => (
        <group key={object.id} matrix={worlds.get(object.id)} matrixAutoUpdate={false}>
          {object.emptyDisplay === 'cube' && <mesh raycast={() => null}>
            <boxGeometry args={[object.length * 2, object.length * 2, object.length * 2]} />
            <meshBasicMaterial transparent opacity={0} depthWrite={false} />
            <Edges lineWidth={selection.has(object.id) ? 2.5 : 1.5} depthTest={false} renderOrder={3} color={selection.has(object.id) ? (dark ? '#ffd475' : '#a35110') : (dark ? '#82cdd3' : '#386b73')} />
          </mesh>}
          {object.kind === 'bone' ? (
            <mesh position={[0, object.length / 2, 0]} onClick={event => pick(event, object.id)}>
              <cylinderGeometry args={[.06, .16, object.length, 5]} />
              <meshBasicMaterial color={selection.has(object.id) ? '#f6d477' : '#b693ff'} depthTest={false} />
            </mesh>
          ) : <mesh onClick={event => pick(event, object.id)}>
            <octahedronGeometry args={[object.emptyDisplay === 'cube' ? .43 : .43 * object.length / 2]} />
            <meshBasicMaterial wireframe color={selection.has(object.id) ? '#f6d477' : '#8ef8da'} />
          </mesh>}
        </group>
      ))}
      <primitive object={gizmo} />
      {canTransform && tool !== 'select' && <TransformControls ref={transformControls}
        object={gizmo} domElement={gl.domElement} camera={camera} mode={tool} size={.8}
        showX={!axis || axis === 'x'} showY={!axis || axis === 'y'} showZ={!axis || axis === 'z'}
        translationSnap={snap ? gridSnapStep : null} rotationSnap={snap ? Math.PI / 12 : null} scaleSnap={snap ? .1 : null}
        onMouseDown={() => {
          gizmo.updateMatrix();
          origin.current = gizmo.matrix.clone().invert();
          setDragging(true);
        }}
        onObjectChange={() => {
          if (!origin.current) return;
          gizmo.updateMatrix();
          onTransformPreview({ matrix: gizmo.matrix.clone().multiply(origin.current), mode: tool });
        }}
        onMouseUp={() => {
          const initial = origin.current;
          if (initial) {
            gizmo.updateMatrix();
            props.onTransform(gizmo.matrix.clone().multiply(initial), tool);
          }
          origin.current = null;
          onTransformPreview(null);
          setDragging(false);
        }} />}
    </>
  );
}

export function Viewport({ onStatusChange, ...props }: Props & { onStatusChange: (status: ViewportStatus) => void }) {
  const [projection, setProjection] = useState<AxisProjection[] | null>(null);
  const [retry, setRetry] = useState(0);
  const fallback = <div className="grid size-full place-content-center gap-3 px-4 text-center">
    <div role="status">
      <p className="text-sm font-bold">เปิดฉาก 3 มิติไม่ได้</p>
      <p className="mt-1 text-xs leading-5 text-muted-foreground">ยังแก้พิกัด ปักคีย์ และบันทึกไฟล์ได้</p>
    </div>
    <div className="flex flex-wrap justify-center gap-1.5">
      <button type="button" className={control} onClick={props.onOpenCoordinates}>เปิดแผงพิกัด</button>
      <button type="button" className={control} onClick={() => {
        setProjection(null);
        onStatusChange('loading');
        setRetry(number => number + 1);
      }}>ลองเปิดฉากใหม่</button>
    </div>
  </div>;
  return (
    <ViewportBoundary key={retry} fallback={fallback} onFailure={() => onStatusChange('unavailable')}>
      <Canvas
        camera={{ position: [13, -22, 13], up: [0, 0, 1] }}
        dpr={[1, 1.6]}
        gl={{ antialias: true, alpha: true }}
        fallback={fallback}
        onPointerMissed={event => { if (event.button === 0 && !event.altKey && !props.showPlayback && !props.modal && !props.readOnly && !props.onPlace) props.onClear(); }}
      >
        <Scene {...props} onProjection={setProjection} />
        <FirstViewportFrame onReady={() => onStatusChange('ready')} />
      </Canvas>
      {projection && !props.showPlayback && <ViewAxes projection={projection} onView={props.onView}
        onDragStart={() => props.cameraNavigation.current?.startDrag()}
        onRotate={(x, y) => props.cameraNavigation.current?.drag(x, y)}
        onDragEnd={() => props.cameraNavigation.current?.endDrag()}
        onNudge={action => props.cameraNavigation.current?.nudge(action)} />}
    </ViewportBoundary>
  );
}
