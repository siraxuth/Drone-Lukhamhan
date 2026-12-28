import { validProjectFilename, validateProjectFiles } from '@/language/files';

const reserved = ['Main.ino', 'Studio.ino', 'StudioSketchDefaults.cpp', 'StudioAutoDeclarations.hpp'];

export function orderedFiles(files: Record<string, string>, order: unknown) {
  const remaining = new Set(['Main.ino', ...Object.keys(files)]);
  const result: string[] = [];
  if (Array.isArray(order)) {
    for (const name of order) if (typeof name === 'string' && remaining.delete(name)) result.push(name);
  }
  return [...result, ...remaining];
}

export function moveFile(order: string[], from: string, target: string, after: boolean) {
  if (from === target || !order.includes(from) || !order.includes(target)) return order;
  const next = order.filter(name => name !== from);
  next.splice(next.indexOf(target) + Number(after), 0, from);
  return next;
}

export function resolveCodeName(value: string, files: string[], previous?: string) {
  const input = value.trim();
  const ext = previous?.slice(previous.lastIndexOf('.')) ?? '.ino';
  const name = input.includes('.') ? input : input + ext;
  if (!/^[A-Za-z_][\w-]{0,55}\.(ino|cpp|hpp|h)$/.test(name) ||
      /^(con|prn|aux|nul|com[1-9]|lpt[1-9])\./i.test(name) || !validProjectFilename(name)) return null;
  return [...reserved, ...files.filter(file => file !== previous)]
    .some(file => file.toLowerCase() === name.toLowerCase()) ? null : name;
}

export function fileSuggestions(value: string, files: string[], previous?: string) {
  const [stem, suffix] = value.trim().split('.');
  const choices: string[] = [];
  if (!stem) {
    for (const file of files) {
      if (file.endsWith('.cpp')) choices.push(file.slice(0, -4) + '.hpp');
      else if (/\.h(pp)?$/.test(file)) choices.push(file.replace(/\.h(pp)?$/, '.cpp'));
    }
    choices.push('Mission.ino', 'ServoControl.ino', 'Sensors.hpp', 'Sensors.cpp');
  } else {
    const extensions = [...new Set([previous?.split('.').pop() ?? 'ino', 'ino', 'cpp', 'hpp', 'h'])];
    for (const ext of extensions) {
      if (suffix && !ext.startsWith(suffix)) continue;
      let candidate = stem + '.' + ext;
      for (let n = 2; n <= files.length + 2 && !resolveCodeName(candidate, files, previous); n++)
        candidate = stem + n + '.' + ext;
      choices.push(candidate);
    }
  }
  return [...new Set(choices)].filter(name => name !== previous && resolveCodeName(name, files, previous)).slice(0, 4);
}

// Skip comments and literals. Only rewrite an exact local include operand.
const includes = /\/\*[\s\S]*?\*\/|\/\/[^\n]*|R"([^()\s]{0,16})\([\s\S]*?\)\1"|"[^"\\\n]*(?:\\.[^"\\\n]*)*"|^[\t ]*#[\t ]*include[\t ]*(?:"([^"\r\n]+)"|<([^>\r\n]+)>)/gm;

export function renameCodeFile(files: Record<string, string>, previous: string, name: string) {
  if (!Object.hasOwn(files, previous) || reserved.includes(previous) ||
      resolveCodeName(name, Object.keys(files), previous) !== name) throw Error('Invalid file name');
  const next = Object.fromEntries(Object.entries(files).map(([file, content]) => [
    file === previous ? name : file,
    content.replace(includes, (line, _delimiter, quoted, angled) => {
      const path = quoted ?? angled;
      return path === previous || path === './' + previous ? line.replace(previous, name) : line;
    }),
  ]));
  validateProjectFiles(next);
  return next;
}

export function headerSuggestions(before: string, after: string, files: string[], current: string) {
  const match = before.match(/^\s*#\s*include\s*(["<])([\w./-]*)$/);
  if (!match) return null;
  const close = match[1] === '"' ? '"' : '>';
  const tail = after.match(/^[\w./-]*/)?.[0] ?? '';
  return {
    prefix: match[2], tail,
    closing: after[tail.length] === close ? '' : close,
    names: files.filter(file => file !== current && /\.h(pp)?$/.test(file) &&
      file.toLowerCase().startsWith(match[2].toLowerCase())),
  };
}
