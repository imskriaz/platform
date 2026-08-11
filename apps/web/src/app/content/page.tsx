'use client';

import { useState } from 'react';
import { useAuthSession, useCreatePost, usePosts } from '@alumnicommons/api-client';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Input,
  RemoteDataContainer,
} from '@alumnicommons/ui';

const initialPost = {
  post_type: 'article',
  title: '',
  slug: '',
  body_markdown: '',
};

export default function ContentPage() {
  const [offset, setOffset] = useState(0);
  const limit = 30;
  const posts = usePosts({ limit, offset });
  const session = useAuthSession();
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [postInput, setPostInput] = useState(initialPost);
  const createPost = useCreatePost({
    onSuccess: () => {
      setIsCreateOpen(false);
      setPostInput(initialPost);
      setOffset(0);
    },
  });

  const canCreatePost =
    session.data?.user?.platform_admin === true ||
    session.data?.user?.network_role === 'administrator';

  function closeCreateForm() {
    setIsCreateOpen(false);
    createPost.reset();
  }

  return (
    <main className="mx-auto max-w-6xl p-4 sm:p-8">
      <header className="mb-6 flex items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-slate-950">Posts</h1>
          <p className="mt-1 text-sm text-slate-500">Content published for this site.</p>
        </div>
        {canCreatePost && (
          <Button onClick={() => setIsCreateOpen(true)}>New post</Button>
        )}
      </header>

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
                Post type
                <Input
                  disabled={createPost.isPending}
                  maxLength={60}
                  required
                  value={postInput.post_type}
                  onChange={(event) =>
                    setPostInput((current) => ({
                      ...current,
                      post_type: event.target.value,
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
            <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
              {page.items.map((post) => (
                <Card key={post.id} className="border-slate-200">
                  <CardHeader>
                    <div className="flex justify-between gap-2">
                      <Badge variant="outline">{post.post_type}</Badge>
                      <Badge variant="secondary">{post.status}</Badge>
                    </div>
                    <CardTitle className="pt-3">{post.title}</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <p className="line-clamp-5 whitespace-pre-wrap text-sm text-slate-600">
                      {post.body_markdown}
                    </p>
                  </CardContent>
                </Card>
              ))}
            </div>
            <nav
              aria-label="Post pagination"
              className="mt-6 flex flex-wrap items-center justify-end gap-2 text-sm text-slate-600"
            >
              <span className="mr-1 w-full text-right sm:w-auto">
                {page.page.offset + 1}–
                {Math.min(page.page.offset + page.page.limit, page.page.total)} of{' '}
                {page.page.total}
              </span>
              <Button
                disabled={page.page.offset === 0 || posts.isFetching}
                type="button"
                variant="outline"
                onClick={() => setOffset(Math.max(0, offset - limit))}
              >
                Previous
              </Button>
              <Button
                disabled={
                  page.page.offset + page.page.limit >= page.page.total || posts.isFetching
                }
                type="button"
                variant="outline"
                onClick={() => setOffset(offset + limit)}
              >
                Next
              </Button>
            </nav>
          </>
        )}
      </RemoteDataContainer>
    </main>
  );
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}
