import { Container } from 'inversify';
import { ScrapAnythingClient } from 'scrap-anything-client';
import type { ScrapmeConfig } from '../config/config.models.js';
import { CommandExecutor } from '../flow/command-executor.js';
import { CommandResolver } from '../flow/command-resolver.js';
import { FlowJobProcessor } from '../flow/flow-job-processor.js';
import { FlowParams } from '../flow/flow-params.js';
import { FlowScheduler } from '../flow/flow-scheduler.js';
import { StepInputBuilder } from '../flow/step-input-builder.js';
import { Logger } from '../logging/logger.js';
import type { Mailer } from '../mail/mail.models.js';
import { SmtpMailer } from '../mail/smtp-mailer.js';
import { UnconfiguredMailer } from '../mail/unconfigured-mailer.js';
import { MonitorApi } from '../monitor/monitor-api.js';
import { MonitorServer } from '../monitor/monitor-server.js';
import { PgBossFlowQueue } from '../queue/pg-boss-flow-queue.js';
import type { FlowQueue } from '../queue/queue.models.js';
import { LightyErrorReporter } from '../reporting/lighty-error-reporter.js';
import { LogErrorReporter } from '../reporting/log-error-reporter.js';
import type { ErrorReporter } from '../reporting/reporting.models.js';
import { CouchConnection } from '../storage/couch-connection.js';
import { CouchDocumentStore } from '../storage/couch-document-store.js';
import { CouchRunStore } from '../storage/couch-run-store.js';
import type { CouchDatabases, DocumentStore, RunStore } from '../storage/storage.models.js';
import { TYPES } from './types.js';

/**
 * Composition root of scrapme's own services (singletons). The container's parent is the app's container (when
 * given): `autobind` resolves any `@injectable()` command class by its class, and its `@inject(...)`s find the
 * app's services through the parent — commands need no bindings. A missing optional service (mail, scrapAnything)
 * gets an "unconfigured" stand-in, so only the command that needs it fails (NOT_CONFIGURED). Replace a scrapme
 * service with `scrapme.container.rebindSync(TYPES.X)` before start() (tests use this for the queue and stores).
 */
export class ContainerBuilder {
  private static readonly APP = 'scrapme';

  public static build(config: ScrapmeConfig, parent?: Container): Container {
    const c = new Container({ defaultScope: 'Singleton', autobind: true, ...(parent ? { parent } : {}) });

    c.bind<ScrapmeConfig>(TYPES.Config).toConstantValue(config);
    c.bind(TYPES.PostgresConfig).toConstantValue(config.postgres);
    c.bind(TYPES.QueueConfig).toConstantValue(config.queue);
    c.bind(TYPES.CouchConfig).toConstantValue(config.couch);
    c.bind<Logger>(TYPES.Logger).toConstantValue(new Logger(config.logLevel, { app: ContainerBuilder.APP }));
    c.bind<Container>(TYPES.Container).toConstantValue(c);

    c.bind<FlowQueue>(TYPES.FlowQueue).to(PgBossFlowQueue);
    c.bind<FlowScheduler>(TYPES.FlowScheduler).to(FlowScheduler);
    c.bind<FlowJobProcessor>(TYPES.FlowJobProcessor).to(FlowJobProcessor);
    c.bind<CommandResolver>(TYPES.CommandResolver).to(CommandResolver);
    c.bind<CommandExecutor>(TYPES.CommandExecutor).to(CommandExecutor);
    c.bind<StepInputBuilder>(TYPES.StepInputBuilder).to(StepInputBuilder);
    c.bind<FlowParams>(TYPES.FlowParams).to(FlowParams);

    c.bind<CouchDatabases>(TYPES.CouchConnection).to(CouchConnection);
    c.bind<RunStore>(TYPES.RunStore).to(CouchRunStore);
    c.bind<DocumentStore>(TYPES.DocumentStore).to(CouchDocumentStore);

    if (config.lighty) {
      c.bind(TYPES.LightyConfig).toConstantValue(config.lighty);
      c.bind<ErrorReporter>(TYPES.ErrorReporter).to(LightyErrorReporter);
    } else {
      c.bind<ErrorReporter>(TYPES.ErrorReporter).to(LogErrorReporter);
    }

    if (config.mail) {
      c.bind(TYPES.MailConfig).toConstantValue(config.mail);
      c.bind<Mailer>(TYPES.Mailer).to(SmtpMailer);
    } else {
      c.bind<Mailer>(TYPES.Mailer).to(UnconfiguredMailer);
    }

    const sa = config.scrapAnything;
    if (sa) {
      c.bind<ScrapAnythingClient>(TYPES.ScrapAnythingClient).toConstantValue(
        new ScrapAnythingClient({ baseUrl: sa.url, apiSecret: sa.apiSecret, requestTimeoutMs: sa.requestTimeoutMs, pollIntervalMs: sa.pollIntervalMs, waitTimeoutMs: sa.waitTimeoutMs }),
      );
    }

    c.bind<MonitorApi>(TYPES.MonitorApi).to(MonitorApi);
    if (config.monitor) {
      c.bind(TYPES.MonitorConfig).toConstantValue(config.monitor);
      c.bind<MonitorServer>(TYPES.MonitorServer).to(MonitorServer);
    }
    return c;
  }
}
