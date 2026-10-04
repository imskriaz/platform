/** Runs a best-effort hook after the durable mutation has committed. */
export async function runPostCommitAction(operation: () => Promise<unknown> | undefined): Promise<void> {
  try {
    await operation();
  } catch {
    // Keep diagnostics bounded and free of payloads, tenant data, and secrets.
    console.error('Post-commit hook failed after durable mutation.');
  }
}
