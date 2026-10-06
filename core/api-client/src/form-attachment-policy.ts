import { formDraftPolicy } from './form-draft-policy.ts';
import { formCreationCommandPolicy } from './form-creation-command.ts';

/** Private Forms host admission; Core public asset limits remain independent. */
export const formAttachmentPolicy = Object.freeze({
  maximumFileBytes: 10 * 1024 * 1024,
  maximumFilesPerMemberSite: 100,
  maximumCommandsPerMemberSite: 256,
  maximumBytesPerMemberSite: 100 * 1024 * 1024,
  lifetimeMs: formDraftPolicy.lifetimeMs,
  requestTimeoutMs: formCreationCommandPolicy.requestTimeoutMs,
});
