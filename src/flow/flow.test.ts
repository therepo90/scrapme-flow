import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { FlowDefinitionError } from './flow-errors.ts';
import { Flow, FunctionCommand } from './flow.ts';

describe('Flow', () => {
  const one = new FunctionCommand('one', () => 1);
  const two = new FunctionCommand('two', () => 2);

  it('checks its config when it is created', () => {
    assert.throws(() => new Flow({ name: 'bad', steps: [] }), FlowDefinitionError);
  });

  it('is immutable', () => {
    const flow = new Flow({ name: 'f', tags: { a: 'b' }, steps: [{ command: one }] });

    assert.ok(Object.isFrozen(flow.steps));
    assert.ok(Object.isFrozen(flow.tags));
  });

  it('describes its steps', () => {
    assert.equal(new Flow({ name: 'f', steps: [{ key: 'a', command: one }, { command: two }] }).describe(), 'a (one) → two (two)');
  });
});

describe('FunctionCommand', () => {
  it('turns a function into a command with options', async () => {
    const command = new FunctionCommand('double', (n: number) => n * 2, { retries: 1 });

    assert.equal(await command.execute(21, undefined as never), 42);
    assert.deepEqual(command.options, { retries: 1 });
  });
});
