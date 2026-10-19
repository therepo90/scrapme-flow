import type { Container } from 'inversify';
import { TYPES } from '../di/types.js';
import type { CommandMap } from '../flow/flow.models.js';
import { Scrapme } from '../scrapme.js';
import { FakeMailer, InMemoryDocumentStore, InMemoryFlowRunStore, RecordingErrorReporter } from './fakes.js';
import { testConfig } from './test-config.js';

export interface TestScrapme {
  scrapme: Scrapme;
  reporter: RecordingErrorReporter;
  runs: InMemoryFlowRunStore;
  documents: InMemoryDocumentStore;
  mailer: FakeMailer;
}

export interface TestScrapmeOptions {
  /** Env-style config overrides (testConfig). */
  env?: Record<string, string>;
  commands?: CommandMap;
  configure?: (c: Container) => void;
}

/**
 * A real Scrapme (real container, runner, executor, commands) with every external service replaced by a fake.
 * The scrap-anything client stays real — point SCRAP_ANYTHING_URL at a FakeScrapAnything when a test scrapes.
 */
export function createTestScrapme(options: TestScrapmeOptions = {}): TestScrapme {
  const fakes = {
    reporter: new RecordingErrorReporter(),
    runs: new InMemoryFlowRunStore(),
    documents: new InMemoryDocumentStore(),
    mailer: new FakeMailer(),
  };
  const scrapme = Scrapme.create({
    config: testConfig(options.env),
    ...(options.commands ? { commands: options.commands } : {}),
    configure: (c) => {
      c.rebindSync(TYPES.ErrorReporter).toConstantValue(fakes.reporter);
      c.rebindSync(TYPES.FlowRunStore).toConstantValue(fakes.runs);
      c.rebindSync(TYPES.DocumentStore).toConstantValue(fakes.documents);
      c.rebindSync(TYPES.Mailer).toConstantValue(fakes.mailer);
      options.configure?.(c);
    },
  });
  return { scrapme, ...fakes };
}

/** A minimal flow XML: `<flow name><param…/><step key command/>…</flow>` from short specs. */
export function flowXml(name: string, steps: readonly string[], params: readonly string[] = []): string {
  return `<flow name="${name}">${params.join('')}${steps.join('')}</flow>`;
}
