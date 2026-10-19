import type { Container } from 'inversify';
import { TYPES } from '../di/types.js';
import type { Flow } from '../flow/flow.js';
import type { FlowConfig } from '../flow/flow.models.js';
import { Scrapme } from '../scrapme.js';
import { FakeMailer, InMemoryDocumentStore, InMemoryFlowRunStore, RecordingErrorReporter } from './fakes.js';
import { TestConfig } from './test-config.js';

export interface TestScrapmeOptions {
  /** Env-style config overrides (TestConfig). */
  env?: Record<string, string>;
  /** The "app's" container (its services are what commands inject). */
  container?: Container;
}

/**
 * A real Scrapme for one flow (real container, runner, executor, commands) with every external service replaced
 * by a fake. The scrap-anything client stays real — point SCRAP_ANYTHING_URL at a FakeScrapAnything.
 */
export class TestScrapme {
  public readonly reporter = new RecordingErrorReporter();
  public readonly runs = new InMemoryFlowRunStore();
  public readonly documents = new InMemoryDocumentStore();
  public readonly mailer = new FakeMailer();
  public readonly scrapme: Scrapme;

  private constructor(flow: Flow | FlowConfig, options: TestScrapmeOptions) {
    this.scrapme = Scrapme.create({ flow, config: TestConfig.create(options.env), ...(options.container ? { container: options.container } : {}) });
    const c = this.scrapme.container;
    c.rebindSync(TYPES.ErrorReporter).toConstantValue(this.reporter);
    c.rebindSync(TYPES.FlowRunStore).toConstantValue(this.runs);
    c.rebindSync(TYPES.DocumentStore).toConstantValue(this.documents);
    c.rebindSync(TYPES.Mailer).toConstantValue(this.mailer);
  }

  public static create(flow: Flow | FlowConfig, options: TestScrapmeOptions = {}): TestScrapme {
    return new TestScrapme(flow, options);
  }
}
