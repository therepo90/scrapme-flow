import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { RunDocIds } from './run-doc-ids.ts';

describe('RunDocIds', () => {
  it('names a run document run:<runId>', () => {
    assert.equal(RunDocIds.run('r1'), 'run:r1');
    assert.ok(RunDocIds.run('x').startsWith(RunDocIds.RUN_PREFIX));
  });
});
