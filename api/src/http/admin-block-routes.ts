import type { BlockAuthoringNotePage, BlockPattern, BlockPatternPage, BlockPreview, CreateBlockNoteInput, CreateBlockPatternInput, BlockAuthoringRevisionInput, ReplaceBlocks, UpdateBlockNoteInput, UpdateBlockPatternInput } from '@platform/api-client';
import { isContractOperation, readOperationQuery, validateOperationRequest, validateOperationResponse } from '@platform/api-client/validation';
import type { AdminRequestContext } from '../core/admin-control/types.ts';
import { readJSONObject } from './input.ts';
import { jsonResponse } from './response.ts';

type Services = {
  blocks: { preview(tenant: AdminRequestContext['tenant'], actor: AdminRequestContext['actor'], postId: string, input: ReplaceBlocks, signal?: AbortSignal): Promise<BlockPreview> };
  blockPatterns: { list(context: AdminRequestContext, postId: string, locale: string, limit: number, offset: number): Promise<BlockPatternPage>; get(context: AdminRequestContext, postId: string, id: string): Promise<BlockPattern>; create(context: AdminRequestContext, postId: string, input: CreateBlockPatternInput): Promise<BlockPattern>; update(context: AdminRequestContext, postId: string, id: string, input: UpdateBlockPatternInput): Promise<BlockPattern>; publish(context: AdminRequestContext, postId: string, id: string, revision: string): Promise<BlockPattern>; remove(context: AdminRequestContext, postId: string, id: string, revision: string): Promise<boolean> };
  blockNotes: { list(context: AdminRequestContext, postId: string, clientId?: string, limit?: number, offset?: number): Promise<BlockAuthoringNotePage>; create(context: AdminRequestContext, postId: string, input: CreateBlockNoteInput): Promise<unknown>; update(context: AdminRequestContext, postId: string, id: string, input: UpdateBlockNoteInput): Promise<unknown>; remove(context: AdminRequestContext, postId: string, id: string, revision: string): Promise<boolean> };
};
const operations = new Set(['previewAdminPostBlocks','listAdminBlockPatterns','getAdminBlockPattern','createAdminBlockPattern','updateAdminBlockPattern','publishAdminBlockPattern','deleteAdminBlockPattern','listAdminBlockNotes','createAdminBlockNote','updateAdminBlockNote','deleteAdminBlockNote']);
export function isAdminBlockAuthoringOperation(operationId: string): boolean { return operations.has(operationId) && isContractOperation(operationId); }

export async function routeAdminBlockAuthoringOperation(operationId: string, request: Request, context: AdminRequestContext, postId: string, patternId: string | undefined, noteId: string | undefined, services: Services): Promise<Response> {
  const path = { postId, ...(patternId ? { patternId } : {}), ...(noteId ? { noteId } : {}) };
  const query = readOperationQuery(operationId as never, new URL(request.url).searchParams);
  const accepts = ['previewAdminPostBlocks','createAdminBlockPattern','updateAdminBlockPattern','publishAdminBlockPattern','createAdminBlockNote','updateAdminBlockNote'].includes(operationId);
  const body = accepts ? await readJSONObject(request, 1_200_000) : undefined;
  validateOperationRequest(operationId as never, { path, query, ...(body === undefined ? {} : { body }) }, request.signal);
  const common = { ...context, signal: context.signal ?? request.signal };
  let value: unknown; let status = 200;
  switch (operationId) {
    case 'previewAdminPostBlocks': value = await services.blocks.preview(context.tenant, context.actor, postId, body as ReplaceBlocks, common.signal); break;
    case 'listAdminBlockPatterns': value = await services.blockPatterns.list(common, postId, String(query.locale), Number(query.limit), Number(query.offset)); break;
    case 'getAdminBlockPattern': value = await services.blockPatterns.get(common, postId, patternId!); break;
    case 'createAdminBlockPattern': value = await services.blockPatterns.create(common, postId, body as CreateBlockPatternInput); status = 201; break;
    case 'updateAdminBlockPattern': value = await services.blockPatterns.update(common, postId, patternId!, body as UpdateBlockPatternInput); break;
    case 'publishAdminBlockPattern': value = await services.blockPatterns.publish(common, postId, patternId!, (body as BlockAuthoringRevisionInput).revision); break;
    case 'deleteAdminBlockPattern': await services.blockPatterns.remove(common, postId, patternId!, String(query.revision)); status = 204; break;
    case 'listAdminBlockNotes': value = await services.blockNotes.list(common, postId, query.client_id ? String(query.client_id) : undefined, Number(query.limit), Number(query.offset)); break;
    case 'createAdminBlockNote': value = await services.blockNotes.create(common, postId, body as CreateBlockNoteInput); status = 201; break;
    case 'updateAdminBlockNote': value = await services.blockNotes.update(common, postId, noteId!, body as UpdateBlockNoteInput); break;
    case 'deleteAdminBlockNote': await services.blockNotes.remove(common, postId, noteId!, String(query.revision)); status = 204; break;
    default: throw new Error('Unsupported block authoring operation.');
  }
  validateOperationResponse(operationId as never, status, value, request.signal);
  return status === 204 ? new Response(null, { status }) : jsonResponse(value, status);
}
