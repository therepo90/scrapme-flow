import { injectable } from 'inversify';
import { FlowInputError } from './flow-errors.js';
import { VALUE_TYPE, type FlowDefinition, type FlowParam } from './flow.models.js';

/**
 * Checks a run input against the flow's `<param>`s and fills in defaults: required params must be there,
 * typed params must have that JS type (json = anything). Extra keys are kept (the state is the input).
 */
@injectable()
export class FlowParams {
  public apply(flow: FlowDefinition, input: Readonly<Record<string, unknown>>): Record<string, unknown> {
    const state: Record<string, unknown> = { ...input };
    const problems: string[] = [];
    for (const param of flow.params) {
      const given = state[param.name];
      if (given === undefined) {
        if (param.required) problems.push(`missing required param "${param.name}"`);
        else if (param.default !== undefined) state[param.name] = structuredClone(param.default);
        continue;
      }
      if (!FlowParams.fits(param, given)) problems.push(`param "${param.name}" must be a ${param.type}, got ${given === null ? 'null' : typeof given}`);
    }
    if (problems.length > 0) throw new FlowInputError(flow.name, problems);
    return state;
  }

  private static fits(param: FlowParam, value: unknown): boolean {
    switch (param.type) {
      case VALUE_TYPE.STRING:
        return typeof value === 'string';
      case VALUE_TYPE.NUMBER:
        return typeof value === 'number' && Number.isFinite(value);
      case VALUE_TYPE.BOOLEAN:
        return typeof value === 'boolean';
      case VALUE_TYPE.JSON:
        return true;
    }
  }
}
