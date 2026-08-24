export class InvalidMembershipInputError extends Error {
  constructor() {
    super('Membership input is invalid.');
    this.name = 'InvalidMembershipInputError';
  }
}

export class MembershipForbiddenError extends Error {
  constructor() {
    super('Membership access is not allowed.');
    this.name = 'MembershipForbiddenError';
  }
}

export class MembershipNotFoundError extends Error {
  constructor(message = 'Membership was not found.') {
    super(message);
    this.name = 'MembershipNotFoundError';
  }
}

export class MembershipConflictError extends Error {
  constructor(message = 'Membership conflicts with its current state.') {
    super(message);
    this.name = 'MembershipConflictError';
  }
}

export class MembershipIneligibleError extends Error {
  constructor() {
    super('The user is not eligible for this membership plan.');
    this.name = 'MembershipIneligibleError';
  }
}

export class MembershipsInactiveError extends Error {
  constructor() {
    super('User Membership is not active for this Network.');
    this.name = 'MembershipsInactiveError';
  }
}
