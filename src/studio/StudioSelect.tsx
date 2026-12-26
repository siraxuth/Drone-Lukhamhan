'use client';

import { Children, isValidElement, type ReactNode } from 'react';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

type Option = { value: number | string; children: ReactNode };
export function StudioOption({ value, children }: Option) {
  return <SelectItem value={String(value)}>{children}</SelectItem>;
}

export function StudioSelect({
  children,
  value,
  onChange,
  disabled,
  ...props
}: {
  children: ReactNode;
  value: string | number;
  onChange: (event: { target: { value: string } }) => void;
  disabled?: boolean;
  className?: string;
  id?: string;
  'aria-label'?: string;
}) {
  const items = Children.toArray(children).flatMap((child) =>
    isValidElement<Option>(child) ? [{ value: String(child.props.value), label: child.props.children }] : [],
  );
  return (
    <Select
      items={items}
      value={String(value)}
      disabled={disabled || !items.length}
      onValueChange={(next) => {
        if (next !== null) onChange({ target: { value: next } });
      }}
    >
      <SelectTrigger {...props}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent alignItemWithTrigger={false}>
        <SelectGroup>{children}</SelectGroup>
      </SelectContent>
    </Select>
  );
}
