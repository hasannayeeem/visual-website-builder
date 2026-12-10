'use client';

import { ColorPicker, Form, Input, InputNumber, Select, Space, Switch } from 'antd';
import { memo } from 'react';
import type { PropertyField } from '@/core/components/types';
import { safeUrl } from '@/core/export/url';
import type { Length } from '@/core/model/primitives';
import {
  LENGTH_SPECS,
  lengthRange,
  type LengthSpecName,
  type LengthUnit,
} from '@/core/style/cssValues';
import { useFieldEditor, type FieldTarget } from './useFieldEditor';

const fieldId = (target: FieldTarget, key: string) =>
  `field-${target.kind === 'page' ? 'page' : target.nodeId}-${key.replace(/\./g, '-')}`;

const isLength = (value: unknown): value is Length =>
  typeof value === 'object' && value !== null && 'value' in value && 'unit' in value;

/**
 * Number + unit editor for one Length; units and ranges come from LENGTH_SPECS.
 * Memoised (P10, NFR-1): its props are stable, so editing one side of a spacing field
 * re-renders only that side's input, not all four.
 */
const LengthInput = memo(function LengthInput({
  target,
  path,
  spec,
  label,
  optional,
  id,
}: {
  target: FieldTarget;
  path: string;
  spec: LengthSpecName;
  label: string;
  optional: boolean;
  id?: string;
}) {
  const { value, error, commit, endBurst } = useFieldEditor(target, path);
  const units = Object.keys(LENGTH_SPECS[spec]) as LengthUnit[];
  const length = isLength(value) ? value : undefined;
  const unit = length?.unit ?? units[0] ?? 'px';
  return (
    <Space.Compact>
      <InputNumber
        id={id}
        aria-label={label}
        value={length?.value ?? null}
        status={error ? 'error' : undefined}
        onChange={(next) => {
          if (next === null) {
            if (optional) commit(undefined);
            return;
          }
          commit({ value: next, unit });
        }}
        onBlur={endBurst}
        style={{ width: 96 }}
      />
      <Select
        aria-label={`${label} unit`}
        value={unit}
        options={units.map((u) => ({ value: u, label: u }))}
        onChange={(nextUnit: LengthUnit) =>
          commit({ value: length?.value ?? lengthRange(spec, nextUnit)?.[0] ?? 0, unit: nextUnit })
        }
        style={{ width: 72 }}
      />
      {error && <span className="ant-form-item-explain-error">{error}</span>}
    </Space.Compact>
  );
});

const SIDES = ['top', 'right', 'bottom', 'left'] as const;

/** One property field, generated from `PropertyField` metadata (SPEC §4.1–§4.2). */
export function FieldControl({ target, field }: { target: FieldTarget; field: PropertyField }) {
  const id = fieldId(target, field.key);
  const editor = useFieldEditor(target, field.key);
  const { value, error, commit, endBurst } = editor;
  const optional = field.optional === true;

  let control: React.ReactNode;
  let warning: string | undefined;
  switch (field.kind) {
    case 'text':
    case 'url':
      control = (
        <Input
          id={id}
          value={typeof value === 'string' ? value : ''}
          onChange={(event) => commit(event.target.value)}
          onBlur={endBurst}
          status={error ? 'error' : undefined}
        />
      );
      if (field.kind === 'url' && typeof value === 'string' && value.trim() !== '') {
        const kind = field.key === 'src' ? 'image' : 'link';
        if (safeUrl(value, kind) === null) {
          warning =
            kind === 'image'
              ? "This image URL won't be shown or exported. Use an http(s) or relative URL."
              : "This link won't be shown or exported. Use http(s), mailto:, tel: or a relative URL.";
        }
      }
      break;
    case 'textarea':
      control = (
        <Input.TextArea
          id={id}
          autoSize={{ minRows: 2, maxRows: 8 }}
          value={typeof value === 'string' ? value : ''}
          onChange={(event) => commit(event.target.value)}
          onBlur={endBurst}
          status={error ? 'error' : undefined}
        />
      );
      break;
    case 'select':
      control = (
        <Select
          id={id}
          value={value as string | number | undefined}
          allowClear={optional}
          placeholder="Default"
          options={field.options.map((o) => ({ value: o.value, label: o.label }))}
          onChange={(next) => commit(next)}
          onBlur={endBurst}
          status={error ? 'error' : undefined}
        />
      );
      break;
    case 'number':
      control = (
        <InputNumber
          id={id}
          aria-label={field.label}
          value={typeof value === 'number' ? value : null}
          step={field.step}
          placeholder="Default"
          onChange={(next) => {
            if (next === null) {
              if (optional) commit(undefined);
              return;
            }
            commit(next);
          }}
          onBlur={endBurst}
          status={error ? 'error' : undefined}
        />
      );
      break;
    case 'length':
      return (
        <Form.Item label={field.label} htmlFor={id}>
          <LengthInput
            target={target}
            path={field.key}
            spec={field.spec}
            label={field.label}
            optional={optional}
            id={id}
          />
        </Form.Item>
      );
    case 'spacing':
      return (
        <Form.Item label={field.label}>
          <Space orientation="vertical" size={4}>
            {SIDES.map((side) => (
              <LengthInput
                key={side}
                target={target}
                path={`${field.key}.${side}`}
                spec={field.spec}
                label={`${field.label} ${side}`}
                optional={false}
              />
            ))}
          </Space>
        </Form.Item>
      );
    case 'color':
      control = (
        <ColorPicker
          value={typeof value === 'string' ? value : undefined}
          allowClear={optional}
          format="hex"
          showText
          onChange={(color) => commit(color.toHexString())}
          onClear={() => commit(undefined)}
          onOpenChange={(open) => {
            if (!open) endBurst();
          }}
        />
      );
      break;
    case 'boolean':
      control = (
        <Switch
          id={id}
          aria-label={field.label}
          checked={value === true}
          onChange={(checked) => commit(checked)}
        />
      );
      break;
  }

  return (
    <Form.Item
      label={field.label}
      htmlFor={id}
      validateStatus={error ? 'error' : warning ? 'warning' : undefined}
      help={error ?? warning}
    >
      {control}
    </Form.Item>
  );
}
