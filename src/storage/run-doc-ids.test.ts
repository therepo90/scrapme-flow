import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { RunDocIds } from './run-doc-ids.ts';

describe('RunDocIds', () => {
  it('names a run document run:<runId>', () => {
    assert.equal(RunDocIds.run('r1'), 'run:r1');
  });

  it('names an error document error:<runId>:<step>:<attempt>', () => {
    assert.equal(RunDocIds.error('r1', 'page', 2), 'error:r1:page:2');
  });
});
