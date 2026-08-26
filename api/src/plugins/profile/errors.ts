export class ProfileInactiveError extends Error {
  constructor() {
    super('Profile is not active for this Site.');
    this.name = 'ProfileInactiveError';
  }
}
