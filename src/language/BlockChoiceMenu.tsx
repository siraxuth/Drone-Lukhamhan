'use client';

import { useEffect, useState, type RefObject } from 'react';
import type * as B from 'blockly';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger } from '@/components/ui/select';

type Choice = { field: B.FieldDropdown; rect: DOMRect; options: [string, string][] };

// Resolve fields just before a gesture. This also covers blocks created by JSON,
// undo, paste and drag without changing Blockly's global registry.
export function BlockChoiceMenu({
  host,
  workspace,
}: {
  host: RefObject<HTMLDivElement | null>;
  workspace: RefObject<B.WorkspaceSvg | null>;
}) {
  const [choice, setChoice] = useState<Choice>();
  useEffect(() => {
    const root = host.current;
    if (!root) return;
    const bind = (event: Event) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      const node = target.closest('.blocklyDropdownField');
      const id = node?.closest('[data-id]')?.getAttribute('data-id');
      if (!node || !id) return;
      const block = workspace.current?.getBlockById(id);
      if (!block) return;
      for (const input of block.inputList)
        for (const field of input.fieldRow) {
          if (field.getSvgRoot() !== node || !('getOptions' in field)) continue;
          const dropdown = field as B.FieldDropdown;
          dropdown.showEditor = () => {
            const options: [string, string][] = dropdown.getOptions(false).flatMap((option) => {
              if (!Array.isArray(option)) return [];
              const [label, value] = option;
              return [[typeof label === 'string' ? label : value, value] as [string, string]];
            });
            setChoice({ field: dropdown, rect: node.getBoundingClientRect(), options });
          };
        }
    };
    root.addEventListener('pointerdown', bind, true);
    root.addEventListener('keydown', bind, true);
    root.addEventListener('focusin', bind, true);
    return () => {
      root.removeEventListener('pointerdown', bind, true);
      root.removeEventListener('keydown', bind, true);
      root.removeEventListener('focusin', bind, true);
    };
  }, [host, workspace]);
  if (!choice) return null;
  return (
    <Select
      open
      value={choice.field.getValue()}
      onOpenChange={(open) => {
        if (!open) setChoice(undefined);
      }}
      onValueChange={(value) => {
        if (value !== null && choice.field.getSourceBlock()?.workspace === workspace.current)
          choice.field.setValue(value);
        setChoice(undefined);
      }}
    >
      <SelectTrigger
        aria-label="เลือกค่า"
        className="pointer-events-none fixed opacity-0"
        style={{
          left: choice.rect.x,
          top: choice.rect.y,
          width: choice.rect.width,
          height: choice.rect.height,
        }}
      />
      <SelectContent alignItemWithTrigger={false}>
        <SelectGroup>
          {choice.options.map(([label, value]) => (
            <SelectItem key={value} value={value}>
              {label}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  );
}
