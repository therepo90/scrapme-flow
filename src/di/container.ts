import { Container } from 'inversify';
import { ScrapAnythingClient } from 'scrap-anything-client';
import { BUILTIN_COMMAND } from '../commands/commands.models.js';
import { SaveDocumentCommand } from '../commands/save-document.command.js';
import { ScrapePageCommand } from '../commands/scrape-page.command.js';
import { SendMailCommand } from '../commands/send-mail.command.js';
import type { ScrapmeConfig } from '../config/config.models.js';
import { CommandExecutor } from '../flow/command-executor.js';
import { CommandRegistry } from '../flow/command-registry.js';
import { CommandResolver } from '../flow/command-resolver.js';
import { FlowLoader } from '../flow/flow-loader.js';
import { FlowParams } from '../flow/flow-params.js';
import { FlowRunner } from '../flow/flow-runner.js';
import { FlowXmlParser } from '../flow/flow-xml-parser.js';
import { StepInputBuilder } from '../flow/step-input-builder.js';
import { Logger } from '../logging/logger.js';
import type { Mailer } from '../mail/mail.models.js';
import { SmtpMailer } from '../mail/smtp-mailer.js';
import { LightyErrorReporter } from '../reporting/lighty-error-reporter.js';
import { LogErrorReporter } from '../reporting/log-error-reporter.js';
import type { ErrorReporter } from '../reporting/reporting.models.js';
import { CouchConnection } from '../storage/couch-connection.js';
import { CouchDocumentStore } from '../storage/couch-document-store.js';
import { CouchFlowRunStore, NoopFlowRunStore } from '../storage/couch-flow-run-store.js';
import type { CouchDatabases, DocumentStore, FlowRunStore } from '../storage/storage.models.js';
import { TYPES } from './types.js';

/**
 * Composition root. Services are singletons; `autobind` lets every `@injectable()` command class be resolved by
 * its class without a binding. The built-in commands are registered by name in the CommandRegistry. Replace
 * anything afterwards with `container.rebindSync(TYPES.X)` (tests, custom stores, another mailer).
 */
export class ContainerBuilder {
  private static readonly APP = 'scrapme';

  public static build(config: ScrapmeConfig): Container {
    const c = new Container({ defaultScope: 'Singleton', autobind: true });

    c.bind<ScrapmeConfig>(TYPES.Config).toConstantValue(config);
    c.bind<Logger>(TYPES.Logger).toConstantValue(new Logger(config.logLevel, { app: ContainerBuilder.APP }));
    c.bind<Container>(TYPES.Container).toConstantValue(c);

    c.bind<CommandRegistry>(TYPES.CommandRegistry).toConstantValue(ContainerBuilder.builtinCommands());
    c.bind<CommandResolver>(TYPES.CommandResolver).to(CommandResolver);
    c.bind<CommandExecutor>(TYPES.CommandExecutor).to(CommandExecutor);
    c.bind<StepInputBuilder>(TYPES.StepInputBuilder).to(StepInputBuilder);
    c.bind<FlowParams>(TYPES.FlowParams).to(FlowParams);
    c.bind<FlowXmlParser>(TYPES.FlowXmlParser).to(FlowXmlParser);
    c.bind<FlowLoader>(TYPES.FlowLoader).to(FlowLoader);
    c.bind<FlowRunner>(TYPES.FlowRunner).to(FlowRunner);

    c.bind<ErrorReporter>(TYPES.ErrorReporter).to(config.lighty.dsn ? LightyErrorReporter : LogErrorReporter);
    c.bind<CouchDatabases>(TYPES.CouchConnection).to(CouchConnection);
    c.bind<FlowRunStore>(TYPES.FlowRunStore).to(config.flow.saveRuns ? CouchFlowRunStore : NoopFlowRunStore);
    c.bind<DocumentStore>(TYPES.DocumentStore).to(CouchDocumentStore);
    c.bind<Mailer>(TYPES.Mailer).to(SmtpMailer);

    c.bind<ScrapAnythingClient>(TYPES.ScrapAnythingClient).toDynamicValue(
      () =>
        new ScrapAnythingClient({
          baseUrl: config.scrapAnything.url,
          apiSecret: config.scrapAnything.secret,
          requestTimeoutMs: config.scrapAnything.requestTimeoutMs,
          pollIntervalMs: config.scrapAnything.pollIntervalMs,
          waitTimeoutMs: config.scrapAnything.waitTimeoutMs,
        }),
    );
    return c;
  }

  private static builtinCommands(): CommandRegistry {
    return new CommandRegistry()
      .register(BUILTIN_COMMAND.SCRAPE_PAGE, ScrapePageCommand)
      .register(BUILTIN_COMMAND.SAVE_DOCUMENT, SaveDocumentCommand)
      .register(BUILTIN_COMMAND.SEND_MAIL, SendMailCommand);
  }
}
