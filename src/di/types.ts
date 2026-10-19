/**
 * Inversify service identifiers of scrapme's own services. Commands are resolved by their class (autobind);
 * your services live in your app's container (passed to Scrapme.create), which is the parent of scrapme's.
 */
export const TYPES = {
  Config: Symbol.for('scrapme.Config'),
  PostgresConfig: Symbol.for('scrapme.PostgresConfig'),
  QueueConfig: Symbol.for('scrapme.QueueConfig'),
  CouchConfig: Symbol.for('scrapme.CouchConfig'),
  MailConfig: Symbol.for('scrapme.MailConfig'),
  LightyConfig: Symbol.for('scrapme.LightyConfig'),
  MonitorConfig: Symbol.for('scrapme.MonitorConfig'),
  Logger: Symbol.for('scrapme.Logger'),
  Container: Symbol.for('scrapme.Container'),
  FlowScheduler: Symbol.for('scrapme.FlowScheduler'),
  FlowJobProcessor: Symbol.for('scrapme.FlowJobProcessor'),
  FlowQueue: Symbol.for('scrapme.FlowQueue'),
  RunStore: Symbol.for('scrapme.RunStore'),
  CommandResolver: Symbol.for('scrapme.CommandResolver'),
  CommandExecutor: Symbol.for('scrapme.CommandExecutor'),
  StepInputBuilder: Symbol.for('scrapme.StepInputBuilder'),
  FlowParams: Symbol.for('scrapme.FlowParams'),
  ErrorReporter: Symbol.for('scrapme.ErrorReporter'),
  DocumentStore: Symbol.for('scrapme.DocumentStore'),
  CouchConnection: Symbol.for('scrapme.CouchConnection'),
  Mailer: Symbol.for('scrapme.Mailer'),
  ScrapAnythingClient: Symbol.for('scrapme.ScrapAnythingClient'),
  MonitorApi: Symbol.for('scrapme.MonitorApi'),
  MonitorServer: Symbol.for('scrapme.MonitorServer'),
} as const;
