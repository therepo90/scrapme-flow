import type { CommandContext } from '../flow/flow.models.js';
import { Logger } from '../logging/logger.js';
import { LOG_LEVEL } from '../logging/logger.models.js';

/** A CommandContext for calling a command directly in a unit test. */
export class TestContext {
  public static create(overrides: Partial<CommandContext> = {}): CommandContext {
    return {
      runId: 'run-test',
      flow: 'test-flow',
      step: 'test-step',
      attempt: 1,
      maxAttempts: 1,
      flowAttempt: 1,
      signal: new AbortController().signal,
      logger: new Logger(LOG_LEVEL.SILENT),
      state: {},
      ...overrides,
    };
  }
}
