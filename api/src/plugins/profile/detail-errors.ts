export class MemberProfileNotFoundError extends Error {
  constructor() {
    super('Member profile was not found.');
    this.name = 'MemberProfileNotFoundError';
  }
}

export class MemberProfileProjectionError extends Error {
  constructor(message = 'Member profile contains an unsupported value.') {
    super(message);
    this.name = 'MemberProfileProjectionError';
  }
}
