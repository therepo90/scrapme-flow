import type { Container } from 'inversify';
import { TYPES } from '../di/types.js';
import type { Flow } from '../flow/flow.js';
import { Scrapme } from '../scrapme.js';
import { CouchRunStore } from '../storage/couch-run-store.js';
import { FakeMailer, InMemoryCouch, InMemoryDocumentStore, RecordingErrorReporter } from './fakes.js';
import { InMemoryFlowQueue } from './in-memory-flow-queue.js';
import { TestConfig, type TestServiceOverrides } from './test-config.js';

export interface TestScrapmeOptions {
  /** Service overrides, merged into TestConfig.services(). */
  services?: TestServiceOverrides;
  /** The "app's" container (its services are what commands inject). */
  container?: Container;
  /** Optional services to leave out (to test NOT_CONFIGURED). */
  without?: readonly OptionalService[];
  /** start({ worker }) — default true. */
  worker?: boolean;
}

/** Services Scrapme.create can do without. */
export const OPTIONAL_SERVICE = { SCRAP_ANYTHING: 'scrapAnything', MAIL: 'mail' } as const;
export type OptionalService = (typeof OPTIONAL_SERVICE)[keyof typeof OPTIONAL_SERVICE];

/**
 * A real Scrapme (real container, scheduler, job processor, CouchRunStore, commands) with pg-boss, CouchDB, SMTP and
 * LightyErrors replaced by fakes. `await t.run(flow, input)` schedules, drains the fake queue (with retries) and
 * returns the run document.
 */
export class TestScrapme {
  public readonly reporter = new RecordingErrorReporter();
  public readonly couch = new InMemoryCouch();
  public readonly queue = new InMemoryFlowQueue();
  public readonly documents = new InMemoryDocumentStore();
  public readonly mailer = new FakeMailer();
  public readonly scrapme: Scrapme;

  private constructor(options: TestScrapmeOptions) {
    const services = TestConfig.services(options.services);
    for (const name of options.without ?? []) delete services[name];
    this.scrapme = Scrapme.create({ ...services, ...(options.container ? { container: options.container } : {}) });
    const c = this.scrapme.container;
    c.rebindSync(TYPES.ErrorReporter).toConstantValue(this.reporter);
    c.rebindSync(TYPES.CouchConnection).toConstantValue(this.couch);
    c.rebindSync(TYPES.RunStore).to(CouchRunStore);
    c.rebindSync(TYPES.FlowQueue).toConstantValue(this.queue);
    c.rebindSync(TYPES.DocumentStore).toConstantValue(this.documents);
    c.rebindSync(TYPES.Mailer).toConstantValue(this.mailer);
  }

  /** Started (a flow's worker is registered on the fake queue when it is first scheduled). */
  public static async create(options: TestScrapmeOptions = {}): Promise<TestScrapme> {
    const t = new TestScrapme(options);
    await t.scrapme.start({ worker: options.worker ?? true });
    return t;
  }

  /** Schedule, run to the end (pg-boss-like retries on the fake queue), return the run document. */
  public async run(flow: Flow, input: Readonly<Record<string, unknown>> = {}) {
    const runId = await this.scrapme.flow(flow, input);
    await this.queue.drain();
    return (await this.scrapme.getRun(runId))!;
  }

  /** The runs database of the fake CouchDB. */
  public get runsDb() {
    return this.couch.database(this.scrapme.config.couch.runsDb);
  }
}
