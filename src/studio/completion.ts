import type { Cmd } from '@/flight/commands';
import type { CodeSymbol, SymbolIndex } from './symbols';

type Receiver = 'drone' | 'pArduino';
const prefixes: Record<Receiver, string> = { drone: 'drone.', pArduino: 'pArduino->' };
const classes: Record<Receiver, string> = { drone: 'DroneEasy', pArduino: 'Arduino' };

// Complete comments and strings are skipped; an open one captures the caret.
const nonCode = /\/\*[\s\S]*?\*\/|\/\/[^\n]*\n|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|(\/\*[\s\S]*|\/\/[^\n]*|"(?:\\.|[^"\\\n])*|'(?:\\.|[^'\\\n])*)$/g;

export function studioCompletionContext(before: string, after: string) {
  const line = before.slice(before.lastIndexOf('\n') + 1);
  const word = /(?<!\w)[A-Za-z_]\w*$/.exec(line)?.[0] ?? '';
  const head = line.slice(0, line.length - word.length).trimEnd();
  const member = /(?:\.|->|::)$/.test(head);
  const receiverMatch = /\b([A-Za-z_]\w*)[ \t]*(\.|->)$/.exec(head);
  const chained = receiverMatch && /(?:\.|->|::)$/.test(head.slice(0, receiverMatch.index).trimEnd());
  const receiver: Receiver | undefined = !chained && receiverMatch?.[1] === 'drone' && receiverMatch[2] === '.' ? 'drone'
    : !chained && receiverMatch?.[1] === 'pArduino' && receiverMatch[2] === '->' ? 'pArduino' : undefined;
  if ((member && !receiver) || (!receiver && !word)) return null;
  for (const match of before.matchAll(nonCode)) if (match[1] !== undefined) return null;

  const remainder = /^\w*/.exec(after)![0];
  return {
    receiver,
    word,
    start: before.length - word.length,
    end: before.length + remainder.length,
    suffix: after.slice(remainder.length).replace(/^(?:\s+|\/\*[\s\S]*?\*\/|\/\/[^\n]*\n)+/, ''),
  };
}

function functionCommand(symbol: CodeSymbol, receiver?: Receiver): Cmd {
  const args = symbol.params && symbol.params !== 'void' ? '[[arguments]]' : '';
  return {
    name: symbol.name,
    owner: receiver,
    insert: (receiver ? prefixes[receiver] : '') + symbol.name + '(' + args + ')',
    sig: symbol.decl,
    desc: symbol.doc || symbol.file,
    group: 'ภารกิจ',
  };
}

export function studioMemberCommands(catalog: readonly Cmd[], symbols: SymbolIndex) {
  const methods: Record<Receiver, Map<string, CodeSymbol>> = { drone: new Map(), pArduino: new Map() };
  for (const entries of symbols.values()) {
    for (const symbol of entries) {
      if (symbol.kind !== 'function' || symbol.access !== 'public') continue;
      const receiver = symbol.owner === classes.drone ? 'drone' : symbol.owner === classes.pArduino ? 'pArduino' : undefined;
      if (receiver && !methods[receiver].has(symbol.name)) methods[receiver].set(symbol.name, symbol);
    }
  }
  return (['drone', 'pArduino'] as const).flatMap(receiver => {
    const catalogMembers = catalog.filter(command => command.owner === receiver);
    const hasClass = symbols.get(classes[receiver])?.some(symbol => symbol.kind === 'type');
    if (!hasClass) return catalogMembers;
    const byName = new Map(catalogMembers.map(command => [command.name, command]));
    return [...methods[receiver].values()].map(symbol => byName.get(symbol.name) ?? functionCommand(symbol, receiver));
  });
}

export function studioCompletionChoices(
  context: NonNullable<ReturnType<typeof studioCompletionContext>>,
  commands: readonly Cmd[],
  builtins: readonly Cmd[],
  symbols: SymbolIndex | undefined,
  filename: string,
) {
  const { receiver, word, start, suffix } = context;
  const prefix = word.toLowerCase();
  const choices = new Map<string, Cmd>();
  const add = (command: Cmd) => {
    if (command.name.toLowerCase().startsWith(prefix)) choices.set(command.name, command);
  };
  if (receiver) {
    for (const command of commands) {
      if (command.owner === receiver) add({ ...command, insert: command.insert.slice(prefixes[receiver].length) });
    }
  } else {
    for (const command of builtins) add(command);
    for (const name of ['drone', 'pArduino'] as const) {
      if (commands.some(command => command.owner === name)) {
        add({ name, insert: prefixes[name], sig: prefixes[name], desc: 'เรียกเมธอดผ่านตัวควบคุมโดรน', group: 'ภารกิจ' });
      }
    }
    for (const [name, declarations] of symbols ?? []) {
      if (!name.toLowerCase().startsWith(prefix) || name === 'setup' || name === 'loop') continue;
      if ((name === 'drone' || name === 'pArduino') && choices.has(name)) continue;
      const matching = declarations.filter(symbol => !symbol.owner && (
        symbol.file === filename
          ? !symbol.from || (symbol.from <= start && start <= symbol.to && symbol.at <= start)
          : !symbol.from && !symbol.internal
      ));
      const symbol = matching.findLast(entry => entry.file === filename && !!entry.from)
        ?? matching.find(entry => entry.file === filename && !!entry.doc) ?? matching.find(entry => !!entry.doc) ?? matching[0];
      if (!symbol) continue;
      add(symbol.kind === 'function' ? functionCommand(symbol) : {
        name, insert: name, sig: symbol.decl, desc: symbol.doc || symbol.file, group: 'ภารกิจ',
      });
    }
  }
  return [...choices.values()].map(command => {
    const existingCall = suffix.startsWith('(') && command.insert.includes('(');
    const existingReceiver = (command.insert === prefixes.drone && suffix.startsWith('.'))
      || (command.insert === prefixes.pArduino && suffix.startsWith('->'));
    const insert = existingCall || existingReceiver ? command.name
      : suffix.startsWith(';') ? command.insert.replace(/;$/, '') : command.insert;
    return { ...command, insert };
  });
}
