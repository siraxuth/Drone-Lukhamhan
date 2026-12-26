import { flightWaits } from '@/studio/flight-toolbox';
import type { Node, Parser } from 'web-tree-sitter';
import type { serialization } from 'blockly';

export type State = serialization.blocks.State;
export type Part =
  | { kind: 'token'; text: string }
  | { kind: 'field'; name: string; role: string; initial: string }
  | { kind: 'value' | 'stack'; name: string; original?: string; single?: boolean };
export type Shape = {
  kind: string;
  mode: 'program' | 'statement' | 'value';
  parts: Part[];
  origin?: string;
  leading: string;
  // Preserve the original wait API, whitespace and any final hold when reopening source.
  wait?: { before: string; after: string; optional: boolean; stop: boolean };
};
export type Template = { code: string; value?: boolean };
export const operators: Record<string, string[]> = {
  binary_expression: [
    '+',
    '-',
    '*',
    '/',
    '%',
    '<',
    '<=',
    '>',
    '>=',
    '==',
    '!=',
    '&&',
    '||',
    '&',
    '|',
    '^',
    '<<',
    '>>',
  ],
  assignment_expression: ['=', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '<<=', '>>='],
  unary_expression: ['!', '~', '-', '+'],
  update_expression: ['++', '--'],
  pointer_expression: ['*', '&'],
  type: [
    'int',
    'uint8_t',
    'unsigned long',
    'bool',
    'long',
    'float',
    'double',
    'char',
    'void',
    'uint16_t',
    'uint32_t',
    'size_t',
  ],
  qualifier: ['const', 'constexpr', 'volatile'],
  boolean: ['true', 'false'],
};
const flatten = new Set([
  'init_declarator',
  'pointer_declarator',
  'reference_declarator',
  'array_declarator',
  'function_declarator',
  'parameter_list',
  'parameter_declaration',
  'argument_list',
  'subscript_argument_list',
  'condition_clause',
  'else_clause',
]);
const names = new Set(['identifier', 'field_identifier', 'namespace_identifier', 'type_identifier']);
const declarations = new Set([
  'declaration',
  'parameter_declaration',
  'function_definition',
  'init_declarator',
  'pointer_declarator',
  'array_declarator',
  'function_declarator',
  'reference_declarator',
]);
const bodies = new Set(['compound_statement', 'declaration_list', 'field_declaration_list']);
const controls = new Set([
  'if_statement',
  'while_statement',
  'for_statement',
  'for_range_loop',
  'do_statement',
  'else_clause',
]);
const literalTypes = new Set([
  'number_literal',
  'string_literal',
  'char_literal',
  'raw_string_literal',
  'system_lib_string',
  'comment',
]);

export function blockState(root: Node, source: string, prefix = 'file'): State {
  function make(node: Node, mode: Shape['mode'], leading = ''): State {
    const parts: Part[] = [];
    const origin = prefix + ':' + node.startIndex + ':' + node.endIndex;
    const shape: Shape = { kind: node.type, mode, parts, origin, leading };
    const state: State = { type: 'cpp_' + mode, extraState: shape, inputs: {}, fields: {} };
    let pos = mode === 'program' ? 0 : node.startIndex;
    function token(end: number) {
      if (pos < end) parts.push({ kind: 'token', text: source.slice(pos, end) });
      pos = end;
    }
    function field(child: Node, role: string) {
      token(child.startIndex);
      const name = 'F' + parts.length;
      parts.push({ kind: 'field', name, role, initial: child.text });
      state.fields![name] = child.text;
      pos = child.endIndex;
    }
    function stack(children: Node[], start: number, single = false) {
      token(start);
      const name = 'S' + parts.length;
      parts.push({ kind: 'stack', name, single, original: single ? children[0]?.type : undefined });
      let previous: State | undefined;
      function callOf(statement?: Node) {
        const expr = statement?.type === 'expression_statement' ? statement.firstNamedChild : null;
        return expr?.type === 'call_expression' ? expr : null;
      }
      for (let i = 0; i < children.length; i++) {
        const child = children[i];
        const block = make(child, 'statement', source.slice(pos, child.startIndex));
        pos = child.endIndex;
        const command = callOf(child)
          ?.childForFieldName('function')
          ?.text.replace(/^drone\./, '');
        if (command && (flightWaits.has(command) || command === 'direction')) {
          const next = children[i + 1];
          const wait = callOf(next);
          const args = wait?.childForFieldName('arguments');
          const ms = args?.namedChildCount === 1 ? args.firstNamedChild : null;
          if (
            ms &&
            /^(drone\.wait|delay|drone\.delay)$/.test(wait?.childForFieldName('function')?.text ?? '')
          ) {
            i++;
            const hold = children[i + 1];
            const stop = command === 'direction' && /^drone\.posHold\(\s*2\s*\);$/.test(hold?.text ?? '');
            if (stop) i++;
            pos = children[i].endIndex;
            block.extraState.wait = {
              before: source.slice(child.endIndex, ms.startIndex),
              after: source.slice(ms.endIndex, pos),
              optional: false,
              stop,
            };
            block.inputs!.WAIT = { block: make(ms, 'value') };
          } else if (flightWaits.has(command)) {
            // Never add a delay silently when importing a program without one.
            block.extraState.wait = { before: '\ndrone.wait(', after: ');', optional: true, stop: false };
            block.inputs!.WAIT = {
              block: {
                type: 'cpp_value',
                extraState: {
                  mode: 'value',
                  kind: 'number_literal',
                  leading: '',
                  parts: [{ kind: 'field', role: 'number_literal', name: 'F0', initial: '0' }],
                },
                fields: { F0: '0' },
              },
            };
          }
          if (block.extraState.wait) block.extraState.parts.push({ kind: 'value', name: 'WAIT' });
        }
        if (previous) previous.next = { block };
        else state.inputs![name] = { block };
        previous = block;
      }
    }
    function value(child: Node) {
      token(child.startIndex);
      const name = 'V' + parts.length;
      const block = make(child, 'value');
      if (
        child.type === 'number_literal' &&
        /^[1-7]$/.test(child.text) &&
        child.parent?.type === 'argument_list' &&
        child.parent.firstNamedChild?.id === child.id &&
        child.parent.parent?.childForFieldName('function')?.text === 'drone.direction'
      ) {
        block.extraState.parts[0].role = 'flightDirection';
      }
      parts.push({ kind: 'value', name, original: block.extraState.origin });
      state.inputs![name] = { block };
      pos = child.endIndex;
    }
    function walk(parent: Node) {
      if (names.has(parent.type)) return field(parent, 'reference');
      if (literalTypes.has(parent.type)) return field(parent, parent.type);
      if (parent.type === 'true' || parent.type === 'false') return field(parent, 'boolean');
      if (parent.type === 'primitive_type' || parent.type === 'sized_type_specifier')
        return field(parent, 'type');
      for (const [index, child] of parent.children.entries()) {
        const role = parent.fieldNameForChild(index);
        if (role === 'operator' && operators[parent.type]?.includes(child.text)) {
          field(child, parent.type);
        } else if (!child.isNamed || child.type === 'storage_class_specifier') {
          // Punctuation and keywords stay with the surrounding block.
          continue;
        } else if (bodies.has(child.type)) {
          stack(child.namedChildren, child.startIndex + 1);
        } else if (
          controls.has(parent.type) &&
          (role === 'body' || role === 'consequence' || parent.type === 'else_clause') &&
          child.type !== 'comment'
        ) {
          stack([child], child.startIndex, true);
        } else if (child.type === 'type_qualifier') {
          field(child, 'qualifier');
        } else if (role === 'type' && declarations.has(parent.type)) {
          field(child, 'type');
        } else if (names.has(child.type) && declarations.has(parent.type) && role === 'declarator') {
          field(child, parent.type === 'function_declarator' ? 'function' : 'define');
        } else if (parent.type === 'call_expression' && role === 'function' && child.type === 'identifier') {
          field(child, 'callee');
        } else if (
          parent.type === 'call_expression' &&
          role === 'function' &&
          child.type === 'field_expression' &&
          /^(drone\.|pArduino->)\w+$/.test(child.text)
        ) {
          field(child.childForFieldName('field')!, 'method');
        } else if (
          flatten.has(child.type) ||
          (parent.type === 'expression_statement' &&
            ['call_expression', 'assignment_expression', 'update_expression'].includes(child.type))
        ) {
          walk(child);
        } else if (child.type === 'comment' || parent.type === 'preproc_include') {
          field(child, child.type);
        } else {
          value(child);
        }
      }
    }
    if (mode === 'program') stack(node.namedChildren, 0);
    else walk(node);
    token(mode === 'program' ? source.length : node.endIndex);
    return state;
  }
  return make(root, 'program');
}

export function templateState(parser: Parser, template: Template): State {
  const source = template.value ? 'void f(){ return ' + template.code + '; }' : template.code;
  const tree = parser.parse(source)!;
  try {
    if (tree.rootNode.hasError) throw new Error('Invalid block template ' + template.code);
    let block = blockState(tree.rootNode, source, 'template:' + template.code).inputs!.S0.block!;
    if (template.value) {
      const statement = Object.values(block.inputs!).find(
        (input) => input.block?.type === 'cpp_statement',
      )!.block!;
      block = Object.values(statement.inputs!)[0].block!;
    }
    return block;
  } finally {
    tree.delete();
  }
}

export function variableState(name: string): State {
  return {
    type: 'cpp_value',
    extraState: {
      mode: 'value',
      kind: 'identifier',
      leading: '',
      parts: [{ kind: 'field', role: 'reference', name: 'F0', initial: name }],
    },
    fields: { F0: name },
  };
}

export function generate(state: State): string {
  const emittedWaits = new WeakSet<State>();
  function emit(block: State, depth: number): string {
    const shape: Shape = block.extraState;
    const changedOperator = shape.parts.some(
      (p) => p.kind === 'field' && operators[p.role] && block.fields?.[p.name] !== p.initial,
    );
    return shape.parts
      .map((part, index) => {
        if (part.kind === 'token') return part.text;
        if (part.kind === 'field') return String(block.fields?.[part.name] ?? part.initial);
        const input = block.inputs?.[part.name];
        const child = input?.block ?? input?.shadow;
        if (part.kind === 'value') {
          if (!child) throw new Error('เติมช่องว่างในบล็อกให้ครบก่อน');
          const text = emit(child, depth);
          const nested: Shape = child.extraState;
          if (part.name === 'WAIT' && shape.wait) {
            const { before, after, optional } = shape.wait;
            if (optional && text === '0') return '';
            emittedWaits.add(block);
            const gap = shape.origin?.startsWith('template:') || optional ? '\n' + '  '.repeat(depth) : null;
            const format = (str: string) => (gap === null ? str : str.replace(/\n/g, gap));
            return format(before) + text + format(after);
          }
          if (
            shape.kind === 'sizeof_expression' &&
            nested.origin !== part.original &&
            nested.kind !== 'parenthesized_expression'
          )
            return '(' + text + ')';
          if (shape.kind === 'unary_expression' && nested.origin !== part.original && /^[+-]/.test(text))
            return '(' + text + ')';
          const grouping = [
            'binary_expression',
            'conditional_expression',
            'assignment_expression',
            'comma_expression',
          ].includes(nested.kind);
          const changedChild = nested.parts.some(
            (p) => p.kind === 'field' && operators[p.role] && child.fields?.[p.name] !== p.initial,
          );
          return grouping &&
            (changedOperator || changedChild || nested.origin !== part.original) &&
            [
              'binary_expression',
              'unary_expression',
              'conditional_expression',
              'pointer_expression',
              'subscript_expression',
              'assignment_expression',
            ].includes(shape.kind)
            ? '(' + text + ')'
            : text;
        }
        const level = shape.mode === 'program' ? depth : depth + 1;
        const indent = '\n' + '  '.repeat(level);
        let result = '';
        let afterComment = false;
        let multiple = false;
        for (let item = child; item; item = item.next?.block) {
          const leading = item.extraState.leading as string;
          const gap = leading || (item.extraState.origin?.startsWith('template:') ? indent : '');
          const text = emit(item, level);
          if (emittedWaits.has(item)) multiple = true;
          result += (afterComment && !gap.includes('\n') ? indent : gap) + text;
          afterComment = text.trimStart().startsWith('//') && !text.endsWith('\n');
        }
        const following = shape.parts[index + 1];
        if (
          afterComment &&
          following?.kind === 'token' &&
          !/^\s*\n/.test(following.text) &&
          following.text.trim()
        )
          result += '\n';
        if (
          part.single &&
          (!child ||
            multiple ||
            child.next?.block ||
            (child.extraState.kind === 'if_statement' && part.original !== 'if_statement'))
        )
          return '{' + result + '\n' + '  '.repeat(depth) + '}';
        return result;
      })
      .join('');
  }
  return emit(state, 0);
}
