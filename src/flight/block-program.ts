import type { BlockCommand, BlockProgram, BlockStatement } from './parser';

const COMMAND_TEXT: Record<BlockCommand, { name: string; args: number }> = {
  calibration: { name: 'calibration', args: 0 }, delay: { name: 'delay', args: 1 },
  take_off: { name: 'take_off', args: 0 }, auto_land: { name: 'auto_land', args: 0 }, stop_motor: { name: 'stop_motor', args: 0 },
  set_height: { name: 'set_height', args: 1 }, move_forward: { name: 'move_forward', args: 1 },
  move_backward: { name: 'move_backward', args: 1 }, move_left: { name: 'move_left', args: 1 }, move_right: { name: 'move_right', args: 1 },
  move_forward_time: { name: 'move_forward_time', args: 1 }, move_backward_time: { name: 'move_backward_time', args: 1 },
  move_left_time: { name: 'move_left_time', args: 1 }, move_right_time: { name: 'move_right_time', args: 1 },
  set_yaw: { name: 'set_yaw', args: 2 }, poshold: { name: 'poshold', args: 0 }, turnByHand: { name: 'turnByHand', args: 1 },
  drop: { name: 'drop', args: 0 }, drop_l: { name: 'drop_l', args: 0 }, drop_r: { name: 'drop_r', args: 0 },
  drop_pair: { name: 'drop_pair', args: 1 }, pop: { name: 'pop', args: 0 }, shoot: { name: 'shoot', args: 0 }, shot_b: { name: 'shoot_b', args: 0 },
};

export const BLOCK_COMMANDS = COMMAND_TEXT;

export const BLOCK_KEYS = Array.from({ length: 12 }, (_, index) => index + 1);

export function blockProgramKeys(program: BlockProgram): number[] {
  return BLOCK_KEYS.filter((key) => key === program.selectedKey || Object.hasOwn(program.scripts, key));
}

export function generateBlockProgram(program: BlockProgram): string {
  const keys = blockProgramKeys(program);
  const handlers = keys.map((key) => `  drone.onKey${key}(runKey${key});`).join('\n');
  const functions = keys.map((key) => {
    const body = (program.scripts[key] ?? []).map((statement) => `  ${generateStatement(statement)}`).join('\n');
    return `void runKey${key}() {${body ? `\n${body}\n` : '\n'}}`;
  }).join('\n\n');
  return `void setup() {\n${handlers}\n}\n\nvoid loop() {\n}\n\n${functions}\n`;
}

/** 1-based generated C++ line for every command in the selected KEY stack. */
export function blockCommandLineMap(program: BlockProgram, key: number): number[] {
  const lines = generateBlockProgram(program).split('\n');
  const functionLine = lines.findIndex((line) => line.trim() === `void runKey${key}() {`);
  if (functionLine < 0) return [];
  return (program.scripts[key] ?? []).map((_, index) => functionLine + index + 2);
}

function generateStatement(statement: BlockStatement): string {
  const { name, args } = COMMAND_TEXT[statement.command];
  return `${name}(${statement.args.slice(0, args).join(', ')});`;
}
