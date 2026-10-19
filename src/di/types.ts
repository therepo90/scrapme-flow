/**
 * Inversify service identifiers of scrapme's own services. Commands are resolved by their class (autobind);
 * your services live in your app's container (passed to Scrapme.create), which is the parent of scrapme's.
 */
export const TYPES = {
  Config: Symbol.for('scrapme.Config'),
  Logger: Symbol.for('scrapme.Logger'),
  Container: Symbol.for('scrapme.Container'),
  CommandResolver: Symbol.for('scrapme.CommandResolver'),
  CommandExecutor: Symbol.for('scrapme.CommandExecutor'),
  StepInputBuilder: Symbol.for('scrapme.StepInputBuilder'),
  FlowParams: Symbol.for('scrapme.FlowParams'),
  FlowRunner: Symbol.for('scrapme.FlowRunner'),
  ErrorReporter: Symbol.for('scrapme.ErrorReporter'),
  FlowRunStore: Symbol.for('scrapme.FlowRunStore'),
  DocumentStore: Symbol.for('scrapme.DocumentStore'),
  CouchConnection: Symbol.for('scrapme.CouchConnection'),
  Mailer: Symbol.for('scrapme.Mailer'),
  ScrapAnythingClient: Symbol.for('scrapme.ScrapAnythingClient'),
} as const;
