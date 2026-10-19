/**
 * scrapme — scraping flows of commands, defined in `*.flow.ts` files.
 *
 *   import { Scrapme, Flow, ScrapePageCommand, injectable, inject } from 'scrapme';
 *
 * A flow is a list of steps; each step runs one command (an @injectable class; its dependencies come from your
 * app's container), gets what its `input` builds from everything produced so far and adds its output to it.
 * Every step has a timeout and retries; failures are reported to LightyErrors and stored in CouchDB.
 */
import 'reflect-metadata';

export { Scrapme } from './scrapme.js';
export type { ScrapmeOptions } from './scrapme.models.js';
export { Flow, FunctionCommand } from './flow/flow.js';
export { FlowValidator } from './flow/flow-validator.js';
export { scrapeFlow } from './flows/scrape.flow.js';
export { FlowRunner } from './flow/flow-runner.js';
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
  PermanentError,
  FlowErrors,
} from './flow/flow-errors.js';
export { ATTEMPT_OUTCOME, ERROR_CODE, RUN_STATUS, STEP_STATUS, VALUE_TYPE } from './flow/flow.models.js';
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
  FinalRunStatus,
  FlowDefinition,
  FlowParam,
  FlowRunResult,
  InputField,
  InputSpec,
  RunOptions,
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
export { ConfigLoader, ConfigError } from './config/config-loader.js';
export type { ScrapmeConfig } from './config/config.models.js';
export { Logger } from './logging/logger.js';
export { LINE_LEVEL, LOG_LEVEL } from './logging/logger.models.js';
export type { LineLevel, LogLevel, LogSink } from './logging/logger.models.js';

export type { ErrorReporter, ErrorReportContext } from './reporting/reporting.models.js';
export { LightyErrorReporter } from './reporting/lighty-error-reporter.js';
export { LogErrorReporter } from './reporting/log-error-reporter.js';
export { CREATE_RESULT, DOC_TYPE } from './storage/storage.models.js';
export type { CouchDoc, DocumentStore, FlowErrorDoc, FlowRunDoc, FlowRunStore, SavedDocument } from './storage/storage.models.js';
export { RunDocIds } from './storage/run-doc-ids.js';
export { CouchConnection } from './storage/couch-connection.js';
export { CouchDocumentStore } from './storage/couch-document-store.js';
export { CouchFlowRunStore, NoopFlowRunStore } from './storage/couch-flow-run-store.js';
export type { MailMessage, Mailer, SentMail } from './mail/mail.models.js';
export { SmtpMailer } from './mail/smtp-mailer.js';
export { Preview } from './util/preview.js';
export { Timing } from './util/timing.js';
export { Text } from './util/text.js';
export { Urls } from './util/url.js';

// so users build commands with the same inversify as the container
export { inject, injectable, type Container } from 'inversify';
