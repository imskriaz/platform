import type { AdminRequestContext } from '../admin-control/types.ts';
import { authorizedBlockAuthoring, pageBounds, type BlockAuthoringDependencies } from './patterns-service.ts';
import { blockNoteClientId, blockNoteId, blockNoteRevision, validateBlockNoteInput } from './notes-validation.ts';
import { BlockNoteNotFoundError, type BlockNoteRepository, type CreateBlockNoteInput, type UpdateBlockNoteInput } from './notes-types.ts';

export class DefaultBlockNoteService {
  private readonly dependencies: BlockAuthoringDependencies & { repository: BlockNoteRepository };
  constructor(dependencies: BlockAuthoringDependencies & { repository: BlockNoteRepository }) { this.dependencies = dependencies; }
  list(context: AdminRequestContext, postId: string, clientId?: string, limit = 50, offset = 0) {
    if (clientId !== undefined) blockNoteClientId(clientId); pageBounds(limit, offset);
    return authorizedBlockAuthoring(this.dependencies, context, postId, 'read', client => this.dependencies.repository.list(client, context.tenant, postId, clientId, limit, offset));
  }
  create(context: AdminRequestContext, postId: string, raw: CreateBlockNoteInput) {
    const input = validateBlockNoteInput(raw, true);
    return authorizedBlockAuthoring(this.dependencies, context, postId, 'edit', async client => {
      return this.dependencies.repository.create(client, context.tenant, postId, context.actor.userId, input, async () => {
        if (!(await client.query('SELECT 1 FROM post WHERE id=$1::BIGINT AND network_id=$2::BIGINT AND site_id=$3::BIGINT', [postId, context.tenant.network_id, context.tenant.site_id])).rowCount) throw new BlockNoteNotFoundError('Save a local Page override before adding notes.');
        if (input.reply_to === null) {
          const tree = await this.dependencies.blocks.get(context.tenant, postId, client);
          if (!tree.blocks.some(block => block.client_id === input.client_id)) throw new BlockNoteNotFoundError('Save this block before adding authoring notes.');
        }
      });
    });
  }
  update(context: AdminRequestContext, postId: string, id: string, raw: UpdateBlockNoteInput) {
    blockNoteId(id); const input = validateBlockNoteInput(raw, false);
    return authorizedBlockAuthoring(this.dependencies, context, postId, 'edit', client => this.dependencies.repository.update(client, context.tenant, postId, id, input));
  }
  remove(context: AdminRequestContext, postId: string, id: string, revision: string) {
    blockNoteId(id); blockNoteRevision(revision);
    return authorizedBlockAuthoring(this.dependencies, context, postId, 'edit', client => this.dependencies.repository.remove(client, context.tenant, postId, id, revision));
  }
}
