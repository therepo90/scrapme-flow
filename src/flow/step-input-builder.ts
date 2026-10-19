import { injectable } from 'inversify';
import { PermanentError } from './flow-errors.js';
import { ERROR_CODE, type InputField, type InputSpec } from './flow.models.js';
import { StatePath } from './state-path.js';
import { Template } from './template.js';

/**
 * Builds a step's input from the state as its `<input>` says:
 *   no <input>                         → the whole state
 *   <input from="report"/>             → state.report
 *   <input> <field name="id" …/> …     → { id: … }        (a copy of `from`'s object first, when given)
 * Fields: from="path" (optional="true" = leave out when missing) · value="literal" (typed) · template="a-{path}".
 * A path the state doesn't have is a PermanentError (MISSING_VALUE): the same state gives the same result.
 */
@injectable()
export class StepInputBuilder {
  public build(spec: InputSpec | undefined, state: Readonly<Record<string, unknown>>, step: string): unknown {
    if (!spec) return state;
    const base = spec.from === undefined ? undefined : this.read(state, spec.from, step);
    if (spec.fields.length === 0) return base;
    if (base !== undefined && (base === null || typeof base !== 'object' || Array.isArray(base))) {
      throw new PermanentError(`step "${step}": <input from="${spec.from}"> is not an object, so fields can't be added to it`, { code: ERROR_CODE.BAD_INPUT });
    }
    let input: Record<string, unknown> = { ...(base as Record<string, unknown> | undefined) };
    for (const field of spec.fields) {
      const value = this.value(field, state, step);
      if (value.present) input = StatePath.set(input, field.name, value.value);
    }
    return input;
  }

  private value(field: InputField, state: Readonly<Record<string, unknown>>, step: string): { present: true; value: unknown } | { present: false } {
    if ('value' in field) return { present: true, value: structuredClone(field.value) };
    if ('template' in field) return { present: true, value: Template.parse(field.template).render((path) => this.read(state, path, step)) };
    const found = StatePath.get(state, field.from);
    if (found.found) return { present: true, value: found.value };
    if (field.optional) return { present: false };
    throw this.missing(field.from, step);
  }

  private read(state: Readonly<Record<string, unknown>>, path: string, step: string): unknown {
    const found = StatePath.get(state, path);
    if (!found.found) throw this.missing(path, step);
    return found.value;
  }

  private missing(path: string, step: string): PermanentError {
    return new PermanentError(`step "${step}": the state has no "${path}"`, { code: ERROR_CODE.MISSING_VALUE });
  }
}
