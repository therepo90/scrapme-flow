import { Container } from 'inversify';
import { ScrapAnythingClient } from 'scrap-anything-client';
import type { ScrapmeConfig } from '../config/config.models.js';
import { CommandExecutor } from '../flow/command-executor.js';
import { CommandResolver } from '../flow/command-resolver.js';
import { FlowParams } from '../flow/flow-params.js';
import { FlowRunner } from '../flow/flow-runner.js';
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
 * Composition root of scrapme's own services (singletons). The container's parent is the app's container (when
 * given): `autobind` resolves any `@injectable()` command class by its class, and its `@inject(...)`s find the
 * app's services through the parent — commands need no bindings. Replace a scrapme service afterwards with
 * `scrapme.container.rebindSync(TYPES.X)` (tests, custom stores, another mailer).
 */
export class ContainerBuilder {
  private static readonly APP = 'scrapme';

  public static build(config: ScrapmeConfig, parent?: Container): Container {
    const c = new Container({ defaultScope: 'Singleton', autobind: true, ...(parent ? { parent } : {}) });

    c.bind<ScrapmeConfig>(TYPES.Config).toConstantValue(config);
    c.bind<Logger>(TYPES.Logger).toConstantValue(new Logger(config.logLevel, { app: ContainerBuilder.APP }));
    c.bind<Container>(TYPES.Container).toConstantValue(c);

    c.bind<CommandResolver>(TYPES.CommandResolver).to(CommandResolver);
    c.bind<CommandExecutor>(TYPES.CommandExecutor).to(CommandExecutor);
    c.bind<StepInputBuilder>(TYPES.StepInputBuilder).to(StepInputBuilder);
    c.bind<FlowParams>(TYPES.FlowParams).to(FlowParams);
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
}
