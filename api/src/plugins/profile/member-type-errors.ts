export class InvalidMemberTypeInputError extends Error {
  constructor() {
    super('Member type input is invalid.');
    this.name = 'InvalidMemberTypeInputError';
  }
}

export class MemberTypeForbiddenError extends Error {
  constructor() {
    super('Member type access is not allowed.');
    this.name = 'MemberTypeForbiddenError';
  }
}

export class MemberTypeConflictError extends Error {
  constructor(message = 'Member type conflicts with its current use.') {
    super(message);
    this.name = 'MemberTypeConflictError';
  }
}

export class MemberTypeNotFoundError extends Error {
  constructor() {
    super('Member type was not found.');
    this.name = 'MemberTypeNotFoundError';
  }
}
