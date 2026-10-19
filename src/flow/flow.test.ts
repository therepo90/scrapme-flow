import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { Commands, Flow } from './flow.ts';

describe('Flow', () => {
  const definition = {
    name: 'f',
    source: 'f.flow.xml',
    tags: { a: 'b' },
    params: [],
    steps: [
      { key: 'a', command: 'One', options: {} },
      { key: 'b', command: 'Two', options: {} },
      { key: 'c', command: 'One', options: {} },
    ],
  };

  it('is immutable', () => {
    const flow = new Flow(definition);

    assert.ok(Object.isFrozen(flow.steps));
    assert.ok(Object.isFrozen(flow.tags));
  });

  it('lists the commands it uses once each', () => {
    assert.deepEqual(new Flow(definition).commands, ['One', 'Two']);
  });

  it('describes its steps', () => {
    assert.equal(new Flow(definition).describe(), 'a (One) → b (Two) → c (One)');
  });
});

describe('Commands.from', () => {
  it('turns a function into a command with options', async () => {
    const command = Commands.from('double', (n: number) => n * 2, { retries: 1 });

    assert.equal(await command.execute(21, undefined as never), 42);
    assert.deepEqual(command.options, { retries: 1 });
  });
});
