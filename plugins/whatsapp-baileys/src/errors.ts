export class WhatsAppBaileysError extends Error {}

export class InvalidWhatsAppPairingRequestError extends WhatsAppBaileysError {}
export class WhatsAppBaileysCapabilityRequiredError extends WhatsAppBaileysError {}
export class WhatsAppBaileysRevisionConflictError extends WhatsAppBaileysError {}
export class WhatsAppBaileysPairingConflictError extends WhatsAppBaileysError {}
export class WhatsAppBaileysPairingRateLimitedError extends WhatsAppBaileysError {}
export class WhatsAppBaileysUnavailableError extends WhatsAppBaileysError {}
export class WhatsAppBaileysStateUnavailableError extends WhatsAppBaileysError {}
export class WhatsAppBaileysUnlinkedError extends WhatsAppBaileysError {}
