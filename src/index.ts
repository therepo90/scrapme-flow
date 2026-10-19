/**
 * scrapme — reliable scraping flows of commands, defined in `*.flow.ts` files and run on a pg-boss queue.
 *
 *   import { Scrapme, Flow, ScrapePageCommand, injectable, inject } from 'scrapme-flow';
 *
 * A flow is a list of steps; each step runs one command (an @injectable class; its dependencies come from your
 * app's container). scrapme.flow(flow, input) queues a run; a worker runs it, every command with its own retries
 * and timeout. A failed run is run again by pg-boss; final failures go to LightyErrors. Progress is kept in CouchDB
 * and shown by the monitor.
 */
import 'reflect-metadata';

export { Scrapme, RunWaitTimeoutError } from './scrapme.js';
export type { ScrapmeOptions, StartOptions } from './scrapme.models.js';
export { Flow, FunctionCommand } from './flow/flow.js';
export { FlowValidator } from './flow/flow-validator.js';
export { FlowScheduler } from './flow/flow-scheduler.js';
export { FlowJobProcessor } from './flow/flow-job-processor.js';
export { FlowParams } from './flow/flow-params.js';
export { StepInputBuilder } from './flow/step-input-builder.js';
export { StatePath } from './flow/state-path.js';
export { CommandExecutor } from './flow/command-executor.js';
export { CommandResolver } from './flow/command-resolver.js';
export { RetryPolicy } from './flow/retry-policy.js';
export {
  CommandTimeoutError,
  FlowCancelledError,
  FlowDefinitionError,
  FlowFailedError,
  FlowInputError,
  NotConfiguredError,
  PermanentError,
  FlowErrors,
} from './flow/flow-errors.js';
export { ATTEMPT_OUTCOME, ERROR_CODE, FINAL_RUN_STATUSES, RUN_STATUS, STEP_STATUS, VALUE_TYPE } from './flow/flow.models.js';
export type {
  AttemptOutcome,
  AttemptReport,
  Command,
  CommandClass,
  CommandContext,
  CommandOptions,
  CommandRef,
  ErrorCode,
  FieldConfig,
  FlowConfig,
  FlowState,
  ParamConfig,
  StepConfig,
  FlowAttemptReport,
  FlowQueueOptions,
  FlowDefinition,
  FlowParam,
  InputField,
  InputSpec,
  ScheduleOptions,
  WaitOptions,
  RunStatus,
  SerializedError,
  StepDefinition,
  StepReport,
  StepStatus,
  ValueType,
} from './flow/flow.models.js';

export { ScrapePageCommand } from './commands/scrape-page.command.js';
export { SaveDocumentCommand } from './commands/save-document.command.js';
export { SendMailCommand } from './commands/send-mail.command.js';
export type { SaveDocumentInput, ScrapedPage, ScrapePageInput, SendMailInput } from './commands/commands.models.js';

export { ContainerBuilder } from './di/container.js';
export { TYPES } from './di/types.js';
export { ConfigBuilder, ConfigError } from './config/config-builder.js';
export type {
  CouchOptions,
  LightyOptions,
  MailOptions,
  MonitorOptions,
  PostgresOptions,
  QueueOptions,
  ScrapAnythingOptions,
  ScrapmeConfig,
  ServiceOptions,
  StepDefaults,
} from './config/config.models.js';
export { PgBossFlowQueue } from './queue/pg-boss-flow-queue.js';
export type { FlowJob, FlowJobData, FlowJobOptions, FlowQueue } from './queue/queue.models.js';
export { MonitorApi } from './monitor/monitor-api.js';
export { MonitorServer } from './monitor/monitor-server.js';
export type { Overview, RunSummary } from './monitor/monitor.models.js';
export { Logger } from './logging/logger.js';
export { LINE_LEVEL, LOG_LEVEL } from './logging/logger.models.js';
export type { LineLevel, LogLevel, LogSink } from './logging/logger.models.js';

export type { ErrorReporter, ErrorReportContext } from './reporting/reporting.models.js';
export { LightyErrorReporter } from './reporting/lighty-error-reporter.js';
export { LogErrorReporter } from './reporting/log-error-reporter.js';
export { CREATE_RESULT, DOC_TYPE } from './storage/storage.models.js';
export type { CouchDoc, DocumentStore, FlowRunDoc, RunStore, SavedDocument } from './storage/storage.models.js';
export { RunDocIds } from './storage/run-doc-ids.js';
export { CouchConnection } from './storage/couch-connection.js';
export { CouchDocumentStore } from './storage/couch-document-store.js';
export { CouchRunStore } from './storage/couch-run-store.js';
export { UnconfiguredDocumentStore } from './storage/unconfigured-document-store.js';
export type { MailMessage, Mailer, SentMail } from './mail/mail.models.js';
export { SmtpMailer } from './mail/smtp-mailer.js';
export { UnconfiguredMailer } from './mail/unconfigured-mailer.js';
export { Preview } from './util/preview.js';
export { Timing } from './util/timing.js';
export { Text } from './util/text.js';
export { Urls } from './util/url.js';

// so users build commands with the same inversify as the container
export { inject, injectable, type Container } from 'inversify';
