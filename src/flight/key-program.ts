import { DEFAULT_CHALLENGE_STARTER, missionSketch } from '../lib/challenge-starter';

/** Bring older challenge templates into the simulator's KEY 1 / KEY 2 format. */
export function bindStarterToKey(code: string) {
  if (!code.trim()) return DEFAULT_CHALLENGE_STARTER;

  const setupSketch = /^(?<header>\s*(?:\/\/[^\n]*\n\s*)*)void\s+setup\s*\(\s*(?:void)?\s*\)\s*\{(?<body>[\s\S]*?)\}\s*(?:void\s+loop\s*\(\s*(?:void)?\s*\)\s*\{\s*\})?\s*$/;
  const keyedSketch = /^(?<header>\s*(?:\/\/[^\n]*\n\s*)*)void\s+setup\s*\(\s*\)\s*\{\s*(?:\}\s*void\s+loop\s*\(\s*\)\s*\{\s*)?(?:drone\s*\.\s*)?onKey1\s*\(\s*(?<handler>[A-Za-z_]\w*)\s*\)\s*;\s*\}\s*(?:void\s+loop\s*\(\s*\)\s*\{\s*\}\s*)?void\s+\k<handler>\s*\(\s*\)\s*\{(?<body>[\s\S]*)\}\s*$/;
  const parts = (keyedSketch.exec(code) ?? setupSketch.exec(code))?.groups;
  if (parts && !/\bvoid\s+\w+\s*\([^)]*\)\s*\{/.test(parts.body)) {
    const body = parts.body.replace(/^(?: {1,2}|\t)/gm, '').trim();
    const instructions = parts.header.trim();
    return body ? missionSketch(body, instructions) : DEFAULT_CHALLENGE_STARTER;
  }

  // Keep custom handlers and comments in old templates with multiple bindings.
  return code.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\bdrone\s*\.\s*(?=onKey\d+\s*\()/g,
    match => match.startsWith('drone') ? '' : match);
}

export const SIMPLE_FLIGHT_EXAMPLE = missionSketch(`calibration();
delay(3000);
take_off();
delay(3000);
set_height(100);
move_forward(200);
poshold();
delay(250);
move_backward(200);
auto_land();`);
