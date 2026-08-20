export class RoleAuthorizationError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = new.target.name;
    this.code = code;
  }
}

export class InvalidRoleAuthorizationInputError extends RoleAuthorizationError {
  constructor(message = 'The role authorization input is invalid.') {
    super('invalid_role_authorization_input', message);
  }
}

export class InvalidRoleScopeError extends RoleAuthorizationError {
  constructor(message = 'The role scope is invalid.') {
    super('invalid_role_scope', message);
  }
}

export class ForbiddenRoleScopeError extends RoleAuthorizationError {
  constructor() {
    super('forbidden_role_scope', 'The actor cannot use this role scope.');
  }
}

export class RolePolicyLimitError extends RoleAuthorizationError {
  constructor(message: string) {
    super('role_policy_limit_exceeded', message);
  }
}

export class RolePolicyInvariantError extends RoleAuthorizationError {
  constructor(message: string) {
    super('invalid_role_policy', message);
  }
}
