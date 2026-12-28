import { blueprintSchema, rcsaBlueprint, type DroneBlueprint } from '@/drone/blueprint';
import { packWorkspace, unpackWorkspace, downloadArchive } from '@/drone/archive';
import { orderedFiles } from './code-files';
import { validProjectFilename, validateProjectFiles } from '@/language/files';
import { commands, defaultConfig, setupDefaults, type ModelConfig, type StudioConfig } from './catalog';
import { defaultServoTuneSettings, readServoTuneSettings, type ServoTuneSettings } from './servo-settings';
import { maxSourceLength, readConfig, type Mission, type Step } from './program';

export { studioProjectExtension, studioProjectMime, studioProjectExtensions } from './project-format';
export const studioProjectFormat = 'lukhamhan-drone-studio-project';
export const studioProjectVersion = 2;
const maxProjectBytes = 6_000_000;


export type StudioProject = {
  format: typeof studioProjectFormat;
  version: typeof studioProjectVersion;
  name: string;
  savedAt: string;
  workspace: {
    blueprint?: DroneBlueprint;
    source: string;
    blockDraft: Mission[];
    config: StudioConfig;
    model: ModelConfig;
    servoTune: ServoTuneSettings;
    mode: 'blocks' | 'cpp' | 'servo';
    firmwareSource: Record<string, string>;
    fileOrder?: string[];
  };
};

type ProjectInput = Omit<StudioProject, 'format' | 'version' | 'savedAt'>;

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function validSteps(value: unknown, depth = 0): value is Step[] {
  if (!Array.isArray(value) || value.length > 500 || depth > 12) return false;
  return value.every(step => {
    if (!record(step)) return false;
    if (typeof step.name === 'string' && commands.has(step.name) && Array.isArray(step.args)) {
      return step.args.length <= 16 && step.args.every(arg => typeof arg === 'number' && Number.isFinite(arg));
    }
    if (step.kind === 'call') return typeof step.name === 'string' && /^[A-Za-z_]\w{0,59}$/.test(step.name);
    if (step.kind === 'repeat') return Number.isInteger(step.count) && Number(step.count) >= 1 && Number(step.count) <= 100 && validSteps(step.steps, depth + 1);
    if (step.kind === 'if') return step.sensor === 'heightCm'
      && ['>', '>=', '<', '<=', '==', '!='].includes(String(step.operator))
      && typeof step.value === 'number' && Number.isFinite(step.value)
      && validSteps(step.then, depth + 1) && validSteps(step.otherwise, depth + 1);
    return false;
  });
}

function validMissions(value: unknown): value is Mission[] {
  if (!Array.isArray(value) || value.length > 24) return false;
  return value.every(item => {
    if (!record(item) || !Number.isInteger(item.key) || Number(item.key) < 1 || Number(item.key) > 12
      || typeof item.doubleTap !== 'boolean' || !validSteps(item.steps)) return false;
    if (item.name !== undefined && (typeof item.name !== 'string' || item.name.length > 60)) return false;
    if (item.setupSteps !== undefined && !validSteps(item.setupSteps)) return false;
    if (item.setupOnly !== undefined && typeof item.setupOnly !== 'boolean') return false;
    if (item.functions !== undefined && (!Array.isArray(item.functions) || item.functions.length > 64
      || !item.functions.every(fn => record(fn) && typeof fn.name === 'string' && /^[A-Za-z_]\w{0,59}$/.test(fn.name) && validSteps(fn.steps)))) return false;
    return true;
  });
}

function validModel(value: unknown): ModelConfig {
  if (!record(value)) throw new Error('ไฟล์โปรเจกต์ไม่มีค่าโมเดลจำลอง');
  const model = { ...setupDefaults };
  for (const key of Object.keys(setupDefaults) as (keyof ModelConfig)[]) {
    const candidate = value[key];
    if (candidate !== undefined) {
      if (typeof candidate !== 'number' || !Number.isFinite(candidate) || candidate <= 0 || candidate > 2500) {
        throw new Error(`ค่าโมเดล ${key} ไม่อยู่ในช่วงที่รองรับ`);
      }
      model[key] = candidate;
    }
  }
  return model;
}

export function createStudioProject(input: ProjectInput): StudioProject {
  if (input.workspace.source.length > maxSourceLength) throw new Error('โค้ดภารกิจยาวเกินกำหนด');
  if (!validMissions(input.workspace.blockDraft)) throw new Error('บล็อกในโปรเจกต์มีข้อมูลไม่ถูกต้อง');
  validateProjectFiles(input.workspace.firmwareSource);
  let sourceBytes = 0;
  for (const [name, content] of Object.entries(input.workspace.firmwareSource)) {
    if (!validProjectFilename(name) || typeof content !== 'string' || content.length > 1_000_000) throw new Error(`ไฟล์ซอร์ส ${name} ไม่รองรับ`);
    sourceBytes += content.length;
  }
  if (sourceBytes > 5_000_000) throw new Error('ซอร์ส C++ รวมเกิน 5 MB');
  const project: StudioProject = {
    format: studioProjectFormat,
    version: studioProjectVersion,
    name: input.name.trim().slice(0, 80) || 'Drone Studio Project',
    savedAt: new Date().toISOString(),
    workspace: {
      blueprint: blueprintSchema.parse(input.workspace.blueprint??rcsaBlueprint()),
      source: input.workspace.source.slice(0, maxSourceLength),
      blockDraft: input.workspace.blockDraft,
      config: readConfig(input.workspace.config),
      model: validModel(input.workspace.model),
      servoTune: readServoTuneSettings(input.workspace.servoTune),
      mode: input.workspace.mode,
      firmwareSource: input.workspace.firmwareSource,
      fileOrder: orderedFiles(input.workspace.firmwareSource, input.workspace.fileOrder),
    },
  };
  const serialized = JSON.stringify(project, null, 2);
  if (new TextEncoder().encode(serialized).byteLength > maxProjectBytes) throw new Error('โปรเจกต์ใหญ่เกิน 6 MB');
  return project;
}

export function parseStudioProject(text: string): StudioProject {
  if (new TextEncoder().encode(text).byteLength > maxProjectBytes) throw new Error('ไฟล์ใหญ่เกิน 6 MB');
  let value: unknown;
  try { value = JSON.parse(text); } catch { throw new Error('ไฟล์นี้ไม่ใช่ JSON โปรเจกต์ Drone Studio'); }
  if (!record(value) || value.format !== studioProjectFormat) throw new Error('ไม่รู้จักรูปแบบไฟล์นี้ · เลือกไฟล์ .drnx หรือ .droneproj ของ Drone Studio');
  if (value.version !== 1 && value.version !== studioProjectVersion) throw new Error(`โปรเจกต์ schema ${String(value.version)} ไม่รองรับ · เวอร์ชันนี้รองรับ ${studioProjectVersion}`);
  if (!record(value.workspace)) throw new Error('ไฟล์โปรเจกต์ไม่มีข้อมูล workspace');
  const workspace = value.workspace;
  if (typeof workspace.source !== 'string' || workspace.source.length > maxSourceLength) throw new Error('โค้ดภารกิจยาวเกินกำหนดหรืออ่านไม่ได้');
  if (!validMissions(workspace.blockDraft)) throw new Error('ข้อมูลบล็อกในโปรเจกต์ไม่ถูกต้อง');
  if (!record(workspace.firmwareSource)) throw new Error('ไฟล์โปรเจกต์ไม่มีซอร์ส C++');
  const firmwareSource: Record<string, string> = {};
  let sourceBytes = 0;
  for (const [name, content] of Object.entries(workspace.firmwareSource)) {
    if (!validProjectFilename(name) || typeof content !== 'string' || content.length > 1_000_000) throw new Error(`ไฟล์ซอร์ส ${name} ไม่รองรับ`);
    sourceBytes += content.length;
    firmwareSource[name] = content;
  }
  if (sourceBytes > 5_000_000) throw new Error('ซอร์ส C++ รวมเกิน 5 MB');
  validateProjectFiles(firmwareSource);
  if (!['blocks', 'cpp', 'servo'].includes(String(workspace.mode))) throw new Error('โหมดแก้ไขในโปรเจกต์ไม่ถูกต้อง');
  if (typeof value.name !== 'string' || value.name.length > 80) throw new Error('ชื่อโปรเจกต์ไม่ถูกต้อง');
  return createStudioProject({
    name: value.name,
    workspace: {
      blueprint:blueprintSchema.parse(workspace.blueprint??rcsaBlueprint()),
      source: workspace.source,
      blockDraft: workspace.blockDraft,
      config: readConfig(record(workspace.config) ? workspace.config : defaultConfig),
      model: validModel(workspace.model),
      servoTune: readServoTuneSettings(workspace.servoTune ?? defaultServoTuneSettings),
      mode: workspace.mode as StudioProject['workspace']['mode'],
      firmwareSource,
      fileOrder: orderedFiles(firmwareSource, workspace.fileOrder),
    },
  });
}

export async function encodeStudioProject(project:StudioProject){return packWorkspace(project.workspace.blueprint??rcsaBlueprint(),project);}
export async function decodeStudioProject(bytes:Uint8Array){const archive=await unpackWorkspace(bytes);return {blueprint:archive.blueprint,project:archive.studio?parseStudioProject(JSON.stringify(archive.studio)):null};}
export async function downloadStudioProject(project:StudioProject){downloadArchive(project.name,await encodeStudioProject(project));}
