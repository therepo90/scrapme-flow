/**
 * Inversify service identifiers of scrapme. Commands are registered by name (CommandRegistry) and resolved by
 * their class (autobind); services by these tokens. Your own services: add your own symbols and bind them in
 * Scrapme.create({ configure }).
 */
export const TYPES = {
  Config: Symbol.for('scrapme.Config'),
  Logger: Symbol.for('scrapme.Logger'),
  Container: Symbol.for('scrapme.Container'),
  CommandRegistry: Symbol.for('scrapme.CommandRegistry'),
  CommandResolver: Symbol.for('scrapme.CommandResolver'),
  CommandExecutor: Symbol.for('scrapme.CommandExecutor'),
  StepInputBuilder: Symbol.for('scrapme.StepInputBuilder'),
  FlowParams: Symbol.for('scrapme.FlowParams'),
  FlowXmlParser: Symbol.for('scrapme.FlowXmlParser'),
  FlowLoader: Symbol.for('scrapme.FlowLoader'),
  FlowRunner: Symbol.for('scrapme.FlowRunner'),
  ErrorReporter: Symbol.for('scrapme.ErrorReporter'),
  FlowRunStore: Symbol.for('scrapme.FlowRunStore'),
  DocumentStore: Symbol.for('scrapme.DocumentStore'),
  CouchConnection: Symbol.for('scrapme.CouchConnection'),
  Mailer: Symbol.for('scrapme.Mailer'),
  ScrapAnythingClient: Symbol.for('scrapme.ScrapAnythingClient'),
} as const;
