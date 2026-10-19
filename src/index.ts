/**
 * scrapme — build scraping flows from commands; the flows themselves are XML files.
 *
 *   import { Scrapme, ScrapePageCommand, injectable, inject, TYPES } from 'scrapme';
 *
 * A flow is a list of steps; each step runs one command (an @injectable class with its dependencies injected,
 * registered under a name), gets what its `<input>` builds from everything produced so far and adds its output
 * to it. Every step has a timeout and retries; failures are reported to LightyErrors and stored in CouchDB.
 */
import 'reflect-metadata';

export { Scrapme } from './scrapme.js';
export type { ScrapmeOptions } from './scrapme.models.js';
export { Flow, FunctionCommand, Commands } from './flow/flow.js';
export { FlowRunner } from './flow/flow-runner.js';
export { FlowLoader } from './flow/flow-loader.js';
export { FlowXmlParser } from './flow/flow-xml-parser.js';
export { FlowParams } from './flow/flow-params.js';
export { StepInputBuilder } from './flow/step-input-builder.js';
export { StatePath } from './flow/state-path.js';
export { Template } from './flow/template.js';
export { CommandExecutor } from './flow/command-executor.js';
export { CommandRegistry } from './flow/command-registry.js';
export { CommandResolver } from './flow/command-resolver.js';
export { RetryPolicy } from './flow/retry-policy.js';
export {
  CommandTimeoutError,
  FlowCancelledError,
  FlowDefinitionError,
  FlowFailedError,
  FlowInputError,
  PermanentError,
  isRetryable,
  serializeError,
} from './flow/flow-errors.js';
export { ATTEMPT_OUTCOME, ERROR_CODE, RUN_STATUS, STEP_STATUS, VALUE_TYPE } from './flow/flow.models.js';
export type {
  AttemptOutcome,
  AttemptReport,
  Command,
  CommandClass,
  CommandContext,
  CommandMap,
  CommandOptions,
  CommandRef,
  ErrorCode,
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
export { FLOW_ELEMENT, FLOW_FILE_SUFFIX } from './flow/flow-xml.models.js';

export { ScrapePageCommand } from './commands/scrape-page.command.js';
export { SaveDocumentCommand } from './commands/save-document.command.js';
export { SendMailCommand } from './commands/send-mail.command.js';
export { BUILTIN_COMMAND } from './commands/commands.models.js';
export type { BuiltinCommand, SaveDocumentInput, ScrapedPage, ScrapePageInput, SendMailInput } from './commands/commands.models.js';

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
export { preview } from './util/preview.js';
export { sleep } from './util/abort.js';
export { normalizeSpace } from './util/text.js';

// so users build commands with the same inversify as the container
export { inject, injectable, type Container } from 'inversify';
