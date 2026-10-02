export class MarketplaceClientInputError extends Error {}
export class MarketplaceClientUnavailableError extends Error {}
export class MarketplaceInstallBusyError extends MarketplaceClientUnavailableError {}
export class MarketplaceClientIntegrityError extends Error {}
export class MarketplaceInstallationConflictError extends MarketplaceClientIntegrityError {}
export class MarketplaceInstallationTimeoutError extends MarketplaceClientUnavailableError {
  constructor() { super('Extension installation timed out.'); }
}
export class MarketplaceInstallationUnresponsiveError extends MarketplaceClientUnavailableError {
  constructor() { super('Extension installation requires process replacement.'); }
}
