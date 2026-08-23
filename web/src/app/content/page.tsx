'use client';

import { useEffect, useState } from 'react';
import { type CreatePostInput, useAdminPostEditorOptions, useApiInfo, useAuthSession, useCreatePost, usePosts } from '@alumnicommons/api-client';
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Input,
  RemoteDataContainer,
  do_shortcode,
} from '@alumnicommons/ui';
import { PublicPageChrome } from '@/components/PublicSiteChrome';
import { useSiteTheme } from '@/themes/useSiteTheme';
import { siteExtensionRegistry } from '@/extensions/registry';

const initialPost: CreatePostInput = {
  post_type: 'post',
  locale: '',
  translation_post_id: null,
  visibility: 'public',
  title: '',
  slug: '',
  body_markdown: '',
  category_term_ids: [],
  tag_term_ids: [],
  distribution_site_ids: [],
};

export default function ContentPage() {
  const [offset, setOffset] = useState(0);
  const limit = 30;
  const posts = usePosts({ limit, offset });
  const info = useApiInfo();
  const session = useAuthSession();
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const canCreatePost =
    session.data?.user?.platform_admin === true ||
    session.data?.user?.network_role === 'administrator';
  const editorOptions = useAdminPostEditorOptions(
    { post_type: 'post', limit: 20 },
    { enabled: Boolean(canCreatePost && isCreateOpen) },
  );
  const [postInput, setPostInput] = useState(initialPost);
  const createPost = useCreatePost({
    onSuccess: () => {
      setIsCreateOpen(false);
      setPostInput(initialPost);
      setOffset(0);
    },
  });
  const theme = useSiteTheme();

  useEffect(() => {
    if (!postInput.locale && editorOptions.data?.primary_locale) {
      setPostInput((current) => ({ ...current, locale: editorOptions.data!.primary_locale }));
    }
  }, [editorOptions.data, postInput.locale]);

  function closeCreateForm() {
    setIsCreateOpen(false);
    createPost.reset();
  }

  return (
    <PublicPageChrome activePath="/content">
    <theme.Page
      title="Posts"
      description="Content published for this Site."
      action={canCreatePost ? <Button onClick={() => setIsCreateOpen(true)}>New post</Button> : undefined}
    >

      {isCreateOpen && (
        <Card className="mb-6 border-slate-200">
          <CardHeader>
            <CardTitle>Create post</CardTitle>
          </CardHeader>
          <CardContent>
            <form
              className="grid gap-4"
              onSubmit={(event) => {
                event.preventDefault();
                createPost.mutate(postInput);
              }}
            >
              <label className="grid gap-1.5 text-sm font-semibold text-slate-700">
                Title
                <Input
                  disabled={createPost.isPending}
                  maxLength={300}
                  required
                  value={postInput.title}
                  onChange={(event) =>
                    setPostInput((current) => ({
                      ...current,
                      title: event.target.value,
                      slug: current.slug || slugify(event.target.value),
                    }))
                  }
                />
              </label>
              <label className="grid gap-1.5 text-sm font-semibold text-slate-700">
                Slug
                <Input
                  disabled={createPost.isPending}
                  maxLength={180}
                  pattern="[a-z0-9]+(?:-[a-z0-9]+)*"
                  required
                  value={postInput.slug}
                  onChange={(event) =>
                    setPostInput((current) => ({
                      ...current,
                      slug: event.target.value.toLowerCase(),
                    }))
                  }
                />
              </label>
              <label className="grid gap-1.5 text-sm font-semibold text-slate-700">
                Content
                <textarea
                  className="min-h-32 rounded-md border border-slate-300 bg-white p-3 text-sm outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-100"
                  disabled={createPost.isPending}
                  maxLength={32_768}
                  required
                  value={postInput.body_markdown}
                  onChange={(event) =>
                    setPostInput((current) => ({
                      ...current,
                      body_markdown: event.target.value,
                    }))
                  }
                />
              </label>
              {createPost.error && (
                <p className="text-sm text-red-700" role="alert">
                  We could not publish this post. Check the details and try again.
                </p>
              )}
              <div className="flex gap-2">
                <Button disabled={createPost.isPending} type="submit">
                  {createPost.isPending ? 'Saving…' : 'Save draft'}
                </Button>
                <Button
                  disabled={createPost.isPending}
                  type="button"
                  variant="outline"
                  onClick={closeCreateForm}
                >
                  Cancel
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      <RemoteDataContainer
        data={posts.data}
        emptyDescription="Published posts will appear here."
        emptyTitle="No posts"
        error={posts.error}
        isEmpty={(page) => page.items.length === 0}
        isLoading={posts.isLoading}
        onRetry={() => posts.refetch()}
      >
        {(page) => (
          <>
            <theme.Collection>
              {page.items.map((post) => (
                <theme.Card
                  key={post.id}
                  eyebrow={`${post.post_type} · ${post.status}`}
                  title={post.title}
                  description={(
                    <p className="whitespace-pre-wrap">
                      {do_shortcode(post.body_markdown, siteExtensionRegistry, {
                        path: '/content',
                        site: {
                          networkName: info.data?.network_name ?? '',
                          siteName: info.data?.site_name ?? '',
                          surface: info.data?.surface ?? 'website',
                        },
                        surface: 'public',
                      })}
                    </p>
                  )}
                />
              ))}
            </theme.Collection>
            <theme.Pagination
              label={`${page.page.offset + 1}–${Math.min(page.page.offset + page.page.limit, page.page.total)} of ${page.page.total}`}
              previous={<Button
                disabled={page.page.offset === 0 || posts.isFetching}
                type="button"
                variant="outline"
                onClick={() => setOffset(Math.max(0, offset - limit))}
              >
                Previous
              </Button>}
              next={<Button
                disabled={
                  page.page.offset + page.page.limit >= page.page.total || posts.isFetching
                }
                type="button"
                variant="outline"
                onClick={() => setOffset(offset + limit)}
              >
                Next
              </Button>}
            />
          </>
        )}
      </RemoteDataContainer>
    </theme.Page>
    </PublicPageChrome>
  );
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}
