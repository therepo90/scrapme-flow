import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { FlowDefinitionError } from './flow-errors.ts';
import { FlowValidator } from './flow-validator.ts';
import { FunctionCommand } from './flow.ts';
import { ERROR_CODE, VALUE_TYPE, type Command, type FlowConfig } from './flow.models.ts';

class ScrapeCommand implements Command {
  public async execute(): Promise<unknown> {
    return null;
  }
}
const save = new FunctionCommand('save', () => 'saved');
const id = (s: Readonly<Record<string, { jobId?: string }>>) => 'doc:' + s.page?.jobId;

const VALID: FlowConfig = {
  name: 'example',
  description: 'Scrape and store.',
  tags: { source: 'test' },
  params: { url: { required: true }, retries: { type: VALUE_TYPE.NUMBER, default: 3 } },
  steps: [
    { key: 'page', command: ScrapeCommand, retries: 2, timeoutMs: 5000, input: { url: { from: 'url' }, 'headers.Accept-Language': { value: 'pl-PL' } } },
    { key: 'saved', command: save, retryDelayMs: 10, inputFrom: 'page', input: { id, maybe: { from: 'page.extra', optional: true } } },
    { command: save },
  ],
};

/** Asserts a FlowDefinitionError whose message contains `text`. */
function rejects(config: unknown, text: string): void {
  assert.throws(
    () => new FlowValidator().validate(config as FlowConfig),
    (err: unknown) => {
      assert.ok(err instanceof FlowDefinitionError, String(err));
      assert.equal(err.code, ERROR_CODE.FLOW_DEFINITION);
      assert.ok(err.message.includes(text), `"${err.message}" should contain "${text}"`);
      return true;
    },
  );
}
const flowWith = (steps: unknown[], params: unknown = undefined) => ({ name: 'f', ...(params ? { params } : {}), steps });

describe('FlowValidator', () => {
  const validator = new FlowValidator();

  describe('validate (valid flow)', () => {
    it('keeps name, description, tags and params (defaults kept)', () => {
      const flow = validator.validate(VALID);

      assert.equal(flow.name, 'example');
      assert.equal(flow.description, 'Scrape and store.');
      assert.deepEqual(flow.tags, { source: 'test' });
      assert.deepEqual(flow.params, [
        { name: 'url', required: true, type: VALUE_TYPE.STRING },
        { name: 'retries', required: false, type: VALUE_TYPE.NUMBER, default: 3 },
      ]);
    });

    it('reads steps in order; a step without key is keyed by its command name', () => {
      const flow = validator.validate(VALID);

      assert.deepEqual(
        flow.steps.map((s) => [s.key, s.commandName, s.options]),
        [
          ['page', 'ScrapeCommand', { retries: 2, timeoutMs: 5000 }],
          ['saved', 'save', { retryDelayMs: 10 }],
          ['save', 'save', {}],
        ],
      );
    });

    it('turns input / inputFrom into the input spec; field functions are kept as they are', () => {
      const [page, saved, last] = validator.validate(VALID).steps;

      assert.deepEqual(page?.input, { fields: [{ name: 'url', from: 'url', optional: false }, { name: 'headers.Accept-Language', value: 'pl-PL' }] });
      assert.deepEqual(saved?.input, { from: 'page', fields: [{ name: 'id', compute: id }, { name: 'maybe', from: 'page.extra', optional: true }] });
      assert.equal(last?.input, undefined, 'no input = the whole state');
    });

    it('copies literal values, so later changes to the config do not leak in', () => {
      const params = { p: { default: { a: 1 } } };
      const flow = validator.validate({ name: 'copy', params, steps: [{ command: save }] });

      params.p.default.a = 2;

      assert.deepEqual(flow.params[0]?.default, { a: 1 });
    });
  });

  describe('validate (invalid flow)', () => {
    it('refuses a wrong shape: no name, no steps, unknown properties, a field that is neither from, value nor function', () => {
      rejects({ steps: [{ command: save }] }, 'name');
      rejects({ name: 'f', steps: [] }, 'at least one step');
      rejects(flowWith([{ command: save, waitUntil: 'load' }]), 'waitUntil');
      rejects(flowWith([{ command: save, input: { x: { from: 'y', value: 1 } } }]), 'input');
      rejects(flowWith([{ command: save, input: { x: 'text' } }]), 'input');
    });

    it('refuses something that is not a command', () => {
      rejects(flowWith([{ command: class NotACommand {} }]), 'must be a command');
      rejects(flowWith([{ command: 'ScrapePage' }]), 'must be a command');
    });

    it('refuses keys that are not identifiers, also a command name that cannot be a key', () => {
      rejects(flowWith([{ key: 'my step', command: save }]), 'letters, digits');
      rejects(flowWith([{ command: new FunctionCommand('my command', () => 1) }]), 'give the step a key');
    });

    it('refuses numbers out of range', () => {
      rejects(flowWith([{ command: save, timeoutMs: 0 }]), 'timeoutMs');
      rejects(flowWith([{ command: save, retries: 1.5 }]), 'retries');
    });

    it('refuses a key used twice (also the same command twice without keys) or equal to a param', () => {
      rejects(flowWith([{ key: 'a', command: save }, { key: 'a', command: save }]), 'already used');
      rejects(flowWith([{ command: save }, { command: save }]), 'give the steps their own keys');
      rejects(flowWith([{ key: 'a', command: save }], { a: {} }), 'already used');
    });

    it('refuses references to unknown or later steps', () => {
      rejects(flowWith([{ key: 'a', command: save, inputFrom: 'b' }, { key: 'b', command: save }]), '"b" is neither');
      rejects(flowWith([{ key: 'a', command: save, input: { x: { from: 'nope.y' } } }]), '"nope" is neither');
    });

    it('refuses bad field names and params that are required with a default', () => {
      rejects(flowWith([{ command: save, input: { 'a..b': { value: 1 } } }]), 'dotted path');
      rejects(flowWith([{ command: save }], { p: { required: true, default: 'x' } }), "don't go together");
    });
  });

  describe('isCommand', () => {
    it('accepts classes with execute() and objects with execute()', () => {
      assert.equal(FlowValidator.isCommand(ScrapeCommand), true);
      assert.equal(FlowValidator.isCommand(save), true);
      assert.equal(FlowValidator.isCommand(() => 1), false);
      assert.equal(FlowValidator.isCommand(null), false);
    });
  });
});
