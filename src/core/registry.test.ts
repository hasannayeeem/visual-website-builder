import { describe, expect, it } from 'vitest';
import { COMPONENT_TYPES, type ComponentType, type PropertyField } from './components/types';
import { spacingPx } from './model/primitives';
import { registry } from './registry';
import { LENGTH_SPECS } from './style/cssValues';

type AnyProps = Record<string, unknown>;

const getPath = (obj: AnyProps, path: string): unknown =>
  path.split('.').reduce<unknown>((acc, key) => (acc as AnyProps | undefined)?.[key], obj);

/** Immutable set-at-path used to probe the schema through field metadata. */
const setPath = (obj: AnyProps, path: string, value: unknown): AnyProps => {
  const [head, ...rest] = path.split('.') as [string, ...string[]];
  return {
    ...obj,
    [head]:
      rest.length === 0 ? value : setPath((obj[head] ?? {}) as AnyProps, rest.join('.'), value),
  };
};

const defaultsOf = (type: ComponentType): AnyProps =>
  registry[type].createDefaultProps() as unknown as AnyProps;

const accepts = (type: ComponentType, field: PropertyField, value: unknown): boolean =>
  registry[type].propsSchema.safeParse(setPath(defaultsOf(type), field.key, value)).success;

/** Valid and invalid sample values for each field, derived only from its metadata. */
function samples(field: PropertyField): { valid: unknown[]; invalid: unknown[] } {
  switch (field.kind) {
    case 'text':
    case 'textarea':
    case 'url':
      return {
        valid: ['', 'x'.repeat(field.maxLength)],
        invalid: ['x'.repeat(field.maxLength + 1), 1],
      };
    case 'select':
      return { valid: field.options.map((o) => o.value), invalid: ['__not_an_option__'] };
    case 'number':
      return {
        valid: [field.min, field.max],
        invalid: [field.min - field.step, field.max + field.step, NaN],
      };
    case 'length': {
      const spec = LENGTH_SPECS[field.spec];
      return {
        valid: Object.entries(spec).flatMap(([unit, [min, max]]) => [
          { value: min, unit },
          { value: max, unit },
        ]),
        invalid: Object.entries(spec).map(([unit, [, max]]) => ({ value: max + 1, unit })),
      };
    }
    case 'spacing':
      return { valid: [spacingPx(0, 400, 0, 0)], invalid: [spacingPx(0, 401, 0, 0)] };
    case 'color':
      return { valid: ['#123456', '#abc'], invalid: ['red', '#12345'] };
    case 'boolean':
      return { valid: [true, false], invalid: ['true'] };
  }
}

describe('registry', () => {
  it('has exactly one definition per component type, keyed by its own type', () => {
    expect(Object.keys(registry).sort()).toEqual([...COMPONENT_TYPES].sort());
    for (const type of COMPONENT_TYPES) {
      expect(registry[type].type).toBe(type);
      expect(registry[type].label.trim()).not.toBe('');
    }
  });

  it('marks only the section as a container', () => {
    for (const type of COMPONENT_TYPES) {
      expect(registry[type].isContainer).toBe(type === 'section');
    }
  });

  describe.each(COMPONENT_TYPES)('%s definition', (type) => {
    const definition = registry[type];

    it('creates default props that satisfy its own schema', () => {
      expect(definition.propsSchema.safeParse(definition.createDefaultProps()).success).toBe(true);
    });

    it('creates fresh default objects on every call', () => {
      const a = definition.createDefaultProps() as unknown as AnyProps;
      const b = definition.createDefaultProps() as unknown as AnyProps;
      expect(a).toEqual(b);
      expect(a).not.toBe(b);
      expect(a.style).not.toBe(b.style);
    });

    it('has unique field keys', () => {
      const keys = definition.fields.map((f) => f.key);
      expect(new Set(keys).size).toBe(keys.length);
    });

    it('every field key resolves in the defaults unless the field is optional', () => {
      const defaults = defaultsOf(type);
      for (const field of definition.fields) {
        if (!field.optional) expect(getPath(defaults, field.key), field.key).not.toBeUndefined();
      }
    });

    it('field metadata agrees with the schema (valid samples pass, invalid fail)', () => {
      for (const field of definition.fields) {
        const { valid, invalid } = samples(field);
        for (const value of valid)
          expect(accepts(type, field, value), `${field.key}=${JSON.stringify(value)}`).toBe(true);
        for (const value of invalid)
          expect(accepts(type, field, value), `${field.key}=${JSON.stringify(value)}`).toBe(false);
      }
    });

    it('optional fields can be cleared', () => {
      for (const field of definition.fields.filter((f) => f.optional)) {
        expect(accepts(type, field, undefined), field.key).toBe(true);
      }
    });

    it('produces CSS declarations with safe property names and values for its defaults', () => {
      const declarations = definition.toStyle(definition.createDefaultProps() as never);
      expect(declarations.length).toBeGreaterThan(0);
      for (const [property, value] of declarations) {
        expect(property).toMatch(/^[a-z-]+$/);
        expect(value).not.toMatch(/[;{}<>\\]/);
      }
    });
  });

  it('follows the SPEC §4.3 property applicability table', () => {
    const groups = (type: ComponentType) =>
      [...new Set(registry[type].fields.map((f) => f.group))].sort();
    expect(groups('heading')).toEqual(['alignment', 'color', 'content', 'spacing', 'typography']);
    expect(groups('text')).toEqual(['alignment', 'color', 'content', 'spacing', 'typography']);
    expect(groups('button')).toEqual(['alignment', 'color', 'content', 'spacing', 'typography']);
    expect(groups('image')).toEqual(['color', 'content', 'spacing']);
    expect(groups('section')).toEqual(['alignment', 'color', 'content', 'spacing']);
  });
});
