import 'reflect-metadata';
import type { Container } from 'inversify';
import { ConfigLoader } from './config/config-loader.js';
import type { ScrapmeConfig } from './config/config.models.js';
import { ContainerBuilder } from './di/container.js';
import { TYPES } from './di/types.js';
import type { FlowRunner } from './flow/flow-runner.js';
import { Flow } from './flow/flow.js';
import type { FlowRunResult, RunOptions } from './flow/flow.models.js';
import type { ScrapmeOptions } from './scrapme.models.js';

/**
 * Runs one flow inside your app.
 *
 *   const scrapme = Scrapme.create({ container: appContainer, flow: helloFlow }); // config from env
 *   const result = await scrapme.run({ name: 'Ada' });                           // result.status, .state, .steps
 *
 * Nothing to close: error reports are flushed after a failed run, connections are opened per use.
 */
export class Scrapme {
  private constructor(
    /** scrapme's own container (child of your app's container). */
    public readonly container: Container,
    public readonly config: ScrapmeConfig,
    public readonly flow: Flow,
  ) {}

  public static create(options: ScrapmeOptions): Scrapme {
    const flow = options.flow instanceof Flow ? options.flow : new Flow(options.flow);
    const config = options.config ?? ConfigLoader.load(options.env ?? process.env);
    return new Scrapme(ContainerBuilder.build(config, options.container), config, flow);
  }

  /**
   * Run the flow with this input. Never throws for a failing step — check `status`; throws FlowInputError
   * before starting when the input doesn't fit the flow's params. See runOrThrow.
   */
  public async run<S extends object = Record<string, unknown>>(input: Readonly<Record<string, unknown>> = {}, options?: RunOptions): Promise<FlowRunResult<S>> {
    return this.runner().run<S>(this.flow, input, options);
  }

  /** Like run(), but returns the final state and throws FlowFailedError when a step failed. */
  public async runOrThrow<S extends object = Record<string, unknown>>(input: Readonly<Record<string, unknown>> = {}, options?: RunOptions): Promise<S> {
    return this.runner().runOrThrow<S>(this.flow, input, options);
  }

  private runner(): FlowRunner {
    return this.container.get<FlowRunner>(TYPES.FlowRunner);
  }
}
