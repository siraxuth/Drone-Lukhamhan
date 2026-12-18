import { inspectProgram, keyName, type Mission } from './program';

// Only lower bounded millis() schedules. Never run editor text as JavaScript.
function timedBody(body: string, palettes: Map<string, string[]>) {
  const deadline = body.match(/if\s*\(\s*\w+\s*>=\s*(\d+)\s*\)\s*return\s*;/);
  const tick = Number(body.match(/drone\.wait\(\s*(\d+)\s*\)/)?.[1]);
  const end = Number(deadline?.[1]);
  if (!tick || !end || end > 150000 || !/while\s*\(true\)/.test(body)) return;
  const events: { at: number; command: string }[] = [];
  for (const [, timer, block] of body.matchAll(/if\s*\(\s*\w+\s*>=\s*(\w+)\s*\)\s*\{([^{}]*)\}/g)) {
    const interval = Number(block.match(/\+=\s*(\d+)\s*;/)?.[1]);
    const start = Number(body.match(new RegExp('\\b'+timer+'\\s*=\\s*(\\d+)\\s*;'))?.[1]);
    if (!block.includes(timer) || !interval || interval < tick || !Number.isFinite(start)) return;
    const led = block.match(/ledColor\(\s*(\d+)\s*,/);
    const palette = palettes.get(block.match(/=\s*(\w+)\s*\[/)?.[1] ?? '');
    const servo = block.match(/studioSetServoTune\(\s*(\d+)\s*,\s*(\w+)\s*\?\s*(\d+)\s*:\s*(\d+)\s*\)/);
    if (led && (!block.includes('%') || !/\+\s*1\s*\)/.test(block))) return;
    if (servo && !new RegExp('\\b'+servo[2]+'\\s*=\\s*!\\s*'+servo[2]+'\\s*;').test(block)) return;
    const first = servo && body.match(new RegExp('\\b'+servo[2]+'\\s*=\\s*(true|false)'))?.[1];
    for (let n = 0; ; n++) {
      const at = Math.ceil((start + n * interval) / tick) * tick;
      if (at >= end) break;
      if (events.length >= 110) return;
      if (led && palette?.length) events.push({ at, command: `drone.ledColor(${led[1]},${palette[n % palette.length]});` });
      else if (servo && first) events.push({ at, command: `drone.servoRelease(${servo[1]},${servo[(first === 'true') === (n % 2 === 0) ? 3 : 4]});` });
      else return;
    }
  }
  if (!events.length) return;
  let cursor = 0;
  const lines: string[] = [];
  for (const { at, command } of [...events.sort((a,b) => a.at-b.at), { at:end, command:'' }]) {
    if (at > cursor) lines.push(`drone.wait(${at-cursor});`);
    lines.push(command);
    cursor = at;
  }
  return lines.join('\n');
}

export function previewProgram(source: string): Mission[] {
  if (source.length > 100000) return [];
  const timed = new Set<string>();
  const constants = new Map<string,string>();
  const palettes = new Map<string,string[]>();
  let code = source.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g,' ')
    .replace(/extern\s+bool\s+studioSetServoTune\([^;]*\);/g,'')
    .replace(/\b(\d+)[uU][lL]?\b/g,'$1')
    .replace(/constexpr\s+(?:uint8_t|int|unsigned long)\s+(\w+)\s*=\s*(?:PORT)?(\d+)\s*;/g, (_, name, value) => {
      constants.set(name,value);
      return '';
    })
    .replace(/const\s+uint8_t\s+(\w+)\[\]\[3\]\s*=\s*\{([^;]+)\};/g, (_, name, rows: string) => {
      palettes.set(name, Array.from(rows.matchAll(/\{\s*(\d+\s*,\s*\d+\s*,\s*\d+)\s*\}/g), m => m[1]));
      return '';
    })
    .replace(/constexpr\s+uint8_t\s+\w+\s*=\s*sizeof\([^;]+;/g,'')
    .replace(/\b\w+\b/g, word => constants.get(word) ?? word);
  // Extract function bodies by brace depth so nested ifs stay inside their handler.
  for (const match of [...code.matchAll(/void\s+\w+\s*\(\s*\)\s*\{/g)].reverse()) {
    const start = match.index + match[0].length;
    let depth = 1, i = start;
    while (depth && i < code.length) {
      if (code[i] === '{') depth++;
      if (code[i] === '}') depth--;
      i++;
    }
    const body = code.slice(start,i-1);
    if (!body.includes('millis()')) continue;
    if (depth) return [];
    const allowedCalls = new Set(['while', 'if', 'millis', 'poll', 'cancelled', 'ledColor', 'studioSetServoTune', 'wait']);
    for (const [, name] of body.matchAll(/\b(\w+)\s*\(/g)) {
      if (!allowedCalls.has(name)) return [];
    }
    const replacement = timedBody(body,palettes);
    if (!replacement) return [];
    timed.add(match[0].split(/\s+/)[1].split('(')[0]);
    code = code.slice(0,start) + replacement + code.slice(i-1);
  }
  const parsed = inspectProgram(code);
  if (!parsed.ok) return [];
  return parsed.missions.map(mission => {
    if (!timed.has(mission.name ?? keyName(mission))) return mission;
    const restore = mission.setupSteps?.filter(step =>
      'args' in step && ['ledColor', 'ledClear', 'servoRelease', 'servoReleaseDual'].includes(step.name)
    ) ?? [];
    return { ...mission, steps: [...mission.steps, ...restore] };
  });
}
