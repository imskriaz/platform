export class AdminPolicyError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = new.target.name;
    this.code = code;
  }
}

export class AdminPolicyInputError extends AdminPolicyError { constructor(message = 'The administration input is invalid.') { super('invalid_request', message); } }
export class AdminPolicyForbiddenError extends AdminPolicyError { constructor() { super('capability_required', 'You do not have permission to manage this area.'); } }
export class AdminPolicyNotFoundError extends AdminPolicyError { constructor(message = 'The requested item was not found.') { super('not_found', message); } }
export class AdminPolicyConflictError extends AdminPolicyError { constructor(message = 'The item changed. Refresh and try again.') { super('revision_conflict', message); } }
export class AdminPolicyDependencyError extends AdminPolicyError { constructor(message = 'This item cannot be changed while it is in use.') { super('dependency_conflict', message); } }
export class AdminPolicyUnavailableError extends AdminPolicyError { constructor(message = 'The administration service is temporarily unavailable.') { super('admin_unavailable', message); } }
