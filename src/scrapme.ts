import 'reflect-metadata';
import type { Container } from 'inversify';
import type { ScrapAnythingClient } from 'scrap-anything-client';
import type { ScrapedPage, ScrapePageInput } from './commands/commands.models.js';
import { ConfigLoader } from './config/config-loader.js';
import type { ScrapmeConfig } from './config/config.models.js';
import { ContainerBuilder } from './di/container.js';
import { TYPES } from './di/types.js';
import type { CommandRegistry } from './flow/command-registry.js';
import type { FlowLoader } from './flow/flow-loader.js';
import type { FlowRunner } from './flow/flow-runner.js';
import type { FlowXmlParser } from './flow/flow-xml-parser.js';
import type { Flow } from './flow/flow.js';
import type { FlowRunResult, RunOptions } from './flow/flow.models.js';
import type { Logger } from './logging/logger.js';
import type { Mailer } from './mail/mail.models.js';
import type { ErrorReporter } from './reporting/reporting.models.js';
import type { ScrapmeOptions } from './scrapme.models.js';

/**
 * Entry point of the library.
 *
 *   const scrapme = Scrapme.create({ commands: { ParseThing: ParseThingCommand } }); // config from env, DI ready
 *   const flow = await scrapme.flow(new URL('./thing.flow.xml', import.meta.url));   // steps are defined in XML
 *   const result = await scrapme.run(flow, { url: 'https://example.com' });
 *   const page = await scrapme.scrape('https://example.com');                        // or just one page
 *   await scrapme.close();
 */
export class Scrapme {
  /** The built-in flow behind scrape(); shipped next to this file (the build copies *.flow.xml into dist/). */
  public static readonly SCRAPE_FLOW_FILE = new URL('./flows/scrape.flow.xml', import.meta.url);
  /** Key of the step of the scrape flow whose output scrape() returns. */
  private static readonly SCRAPE_STEP = 'page';

  private scrapeFlow: Promise<Flow> | null = null;

  private constructor(
    public readonly container: Container,
    public readonly config: ScrapmeConfig,
  ) {}

  public static create(options: ScrapmeOptions = {}): Scrapme {
    const config = options.config ?? ConfigLoader.load(options.env ?? process.env);
    const container = ContainerBuilder.build(config);
    if (options.commands) container.get<CommandRegistry>(TYPES.CommandRegistry).registerAll(options.commands);
    options.configure?.(container);
    return new Scrapme(container, config);
  }

  public get logger(): Logger {
    return this.container.get<Logger>(TYPES.Logger);
  }

  public get client(): ScrapAnythingClient {
    return this.container.get<ScrapAnythingClient>(TYPES.ScrapAnythingClient);
  }

  /** Names the flow XML can use in `<step command="…">`. Register more with `.register(name, Class)`. */
  public get commands(): CommandRegistry {
    return this.container.get<CommandRegistry>(TYPES.CommandRegistry);
  }

  /**
   * Load a `*.flow.xml` file and check that its commands are registered. Throws FlowDefinitionError.
   * Locate it next to your code: `new URL('./my.flow.xml', import.meta.url)`.
   */
  public async flow(file: URL | string): Promise<Flow> {
    const flow = await this.container.get<FlowLoader>(TYPES.FlowLoader).load(file);
    this.commands.check(flow);
    return flow;
  }

  /** Like flow(), from an XML string (tests, generated flows). */
  public flowFromXml(xml: string, source?: string): Flow {
    const flow = this.container.get<FlowXmlParser>(TYPES.FlowXmlParser).parse(xml, source);
    this.commands.check(flow);
    return flow;
  }

  /** Run a flow; never throws for a failing step — check `status` (or use runOrThrow). */
  public run<S extends object = Record<string, unknown>>(flow: Flow, input: Readonly<Record<string, unknown>>, options?: RunOptions): Promise<FlowRunResult<S>> {
    return this.runner().run<S>(flow, input, options);
  }

  /** Run a flow and return its final state; throws FlowFailedError. */
  public runOrThrow<S extends object = Record<string, unknown>>(flow: Flow, input: Readonly<Record<string, unknown>>, options?: RunOptions): Promise<S> {
    return this.runner().runOrThrow<S>(flow, input, options);
  }

  /**
   * The quickest way to scrape something: the built-in one-step flow (src/flows/scrape.flow.xml) around
   * ScrapePageCommand, so it gets the same retries, timeouts, error reports and stored run as any flow.
   * Throws FlowFailedError.
   */
  public async scrape(target: string | ScrapePageInput, options?: RunOptions): Promise<ScrapedPage> {
    const input: ScrapePageInput = typeof target === 'string' ? { url: target } : target;
    this.scrapeFlow ??= this.flow(Scrapme.SCRAPE_FLOW_FILE).catch((err: unknown) => {
      this.scrapeFlow = null;
      throw err;
    });
    const state = await this.runOrThrow<Record<string, ScrapedPage>>(await this.scrapeFlow, { ...input }, options);
    return state[Scrapme.SCRAPE_STEP]!;
  }

  /** Flush error reports and close connections (call at the end of a script). */
  public async close(): Promise<void> {
    await this.container.get<ErrorReporter>(TYPES.ErrorReporter).close();
    this.container.get<Mailer>(TYPES.Mailer).close();
  }

  private runner(): FlowRunner {
    return this.container.get<FlowRunner>(TYPES.FlowRunner);
  }
}
