'use client';

import {
  useAuthSession,
  usePostComments,
  useSubmitPostComment,
  type Comment,
} from '@platform/api-client';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  ErrorState,
  LoadingState,
} from '@platform/ui';
import { SiteLink } from '@/components/SitePathProvider';
import { usePublicLocalization } from '@/components/PublicLocalization';
import { useState } from 'react';

type PublicPost = {
  id: string;
  title: string;
};

export function PublicPostDiscussion({ post, postsPath }: { post: PublicPost; postsPath: string }) {
  const { translate: __ } = usePublicLocalization();
  const session = useAuthSession();
  const comments = usePostComments(post.id, { limit: 50 });
  const submit = useSubmitPostComment();
  const [body, setBody] = useState('');
  const [error, setError] = useState<string | undefined>();

  const submitComment = () => {
    const value = body.trim();
    if (!value || submit.isPending) return;
    setError(undefined);
    submit.mutate(
      {
        postId: post.id,
        input: {
          parent_comment_id: null,
          attachment_asset_id: null,
          body_markdown: value,
          idempotency_key: globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`,
        },
      },
      {
        onSuccess: () => setBody(''),
        onError: (cause) => setError(cause.message),
      },
    );
  };

  return (
    <div className="mt-10 space-y-6" aria-labelledby="discussion-heading">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 id="discussion-heading" className="text-xl font-semibold text-[var(--text-primary,#1d2327)]">
          {__('Discussion')}
        </h2>
        <SiteLink href={postsPath} className="text-sm text-[var(--accent,#2271b1)] underline-offset-4 hover:underline">
          {__('Back to posts')}
        </SiteLink>
      </div>

      {comments.isLoading && <LoadingState message={__('Loading discussion…')} />}
      {comments.error && <ErrorState title={__('Discussion unavailable')} onRetry={() => comments.refetch()} />}
      {comments.data && comments.data.items.length === 0 && (
        <p className="rounded-lg border border-dashed border-[var(--border,#dcdcde)] p-5 text-sm text-[var(--text-secondary,#646970)]">
          {__('No comments yet. Start the conversation.')}
        </p>
      )}
      {comments.data && comments.data.items.length > 0 && (
        <div className="space-y-4">
          {comments.data.items.map((comment) => <CommentCard key={comment.id} comment={comment} />)}
        </div>
      )}

      {session.data?.authenticated ? (
        <Card>
          <CardHeader>
            <CardTitle>{__('Join the conversation')}</CardTitle>
            <CardDescription>{__('Your comment will be reviewed before it appears publicly.')}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <label className="sr-only" htmlFor={`comment-${post.id}`}>{__('Comment')}</label>
            <textarea
              id={`comment-${post.id}`}
              className="min-h-28 w-full rounded-md border border-[var(--border-strong,#c3c4c7)] bg-[var(--surface,#fff)] px-3 py-2 text-sm text-[var(--text-primary,#1d2327)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus,#2271b1)]"
              value={body}
              onChange={(event) => setBody(event.target.value)}
              placeholder={__('Write a thoughtful comment…')}
              maxLength={10_000}
              disabled={submit.isPending}
            />
            {error && <p className="text-sm text-[var(--danger,#b32d2e)]" role="alert">{error}</p>}
            <Button type="button" size="sm" onClick={submitComment} disabled={!body.trim() || submit.isPending}>
              {submit.isPending ? __('Posting…') : __('Post comment')}
            </Button>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="flex flex-wrap items-center justify-between gap-3 p-5">
            <p className="text-sm text-[var(--text-secondary,#646970)]">{__('Sign in to join the discussion.')}</p>
            <SiteLink href="/login" className="text-sm font-medium text-[var(--accent,#2271b1)] underline-offset-4 hover:underline">{__('Sign in')}</SiteLink>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function CommentCard({ comment }: { comment: Comment }) {
  const { translate: __ } = usePublicLocalization();
  return (
    <Card>
      <CardContent className="space-y-2 p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="font-medium text-[var(--text-primary,#1d2327)]">{comment.author_display_name}</p>
          <time className="text-xs text-[var(--text-secondary,#646970)]" dateTime={comment.created_at}>
            {new Date(comment.created_at).toLocaleDateString()}
          </time>
        </div>
        <p className="whitespace-pre-wrap text-sm leading-6 text-[var(--text-primary,#1d2327)]">{comment.body_markdown}</p>
        {comment.reply_count > 0 && <p className="text-xs text-[var(--text-secondary,#646970)]">{__('One reply', undefined, { count: comment.reply_count, plural: '{count} replies' })}</p>}
      </CardContent>
    </Card>
  );
}
