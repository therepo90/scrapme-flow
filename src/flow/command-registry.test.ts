import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { CommandRegistry } from './command-registry.ts';
import { FlowDefinitionError } from './flow-errors.ts';
import { Commands } from './flow.ts';
import { ERROR_CODE, type FlowDefinition } from './flow.models.ts';

const one = Commands.from('one', () => 1);
const flow = (...commands: string[]): FlowDefinition => ({
  name: 'f',
  source: 'f.flow.xml',
  tags: {},
  params: [],
  steps: commands.map((command, i) => ({ key: `s${i}`, command, options: {} })),
});

describe('CommandRegistry', () => {
  describe('register', () => {
    it('makes a command available by name', () => {
      const registry = new CommandRegistry().register('One', one);

      assert.equal(registry.get('One'), one);
      assert.deepEqual(registry.names(), ['One']);
    });

    it('refuses a name that is taken, replace() swaps it', () => {
      const registry = new CommandRegistry().register('One', one);
      const other = Commands.from('other', () => 2);

      assert.throws(() => registry.register('One', other), /already registered/);
      registry.replace('One', other);
      assert.equal(registry.get('One'), other);
    });

    it('registers a whole map', () => {
      const registry = new CommandRegistry().registerAll({ A: one, B: one });

      assert.deepEqual(registry.names(), ['A', 'B']);
    });
  });

  describe('get', () => {
    it('throws UNKNOWN_COMMAND for an unknown name', () => {
      assert.throws(
        () => new CommandRegistry().get('Nope'),
        (err: unknown) => err instanceof FlowDefinitionError && err.code === ERROR_CODE.UNKNOWN_COMMAND,
      );
    });
  });

  describe('check', () => {
    it('passes when every command of the flow is registered', () => {
      new CommandRegistry().register('One', one).check(flow('One', 'One'));
    });

    it('names every unknown command at once', () => {
      const registry = new CommandRegistry().register('One', one);

      assert.throws(
        () => registry.check(flow('One', 'Parse', 'Mail', 'Parse')),
        (err: unknown) => err instanceof FlowDefinitionError && err.message.includes('"Parse", "Mail"') && err.source === 'f.flow.xml',
      );
    });
  });
});
