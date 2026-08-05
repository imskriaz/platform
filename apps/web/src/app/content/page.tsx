'use client';

import * as React from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { FileText, Send, CheckCircle2, Plus, AlertCircle } from 'lucide-react';
import {
  Button,
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  CardFooter,
  Input,
  Badge,
  RemoteDataContainer,
} from '@alumnicommons/ui';
import {
  usePosts,
  useCreatePost,
  useSubmitForm,
  CreatePostSchema,
  CreatePostFormValues,
  Post,
} from '@alumnicommons/api-client';

export default function ContentPage() {
  const [showPostModal, setShowPostModal] = React.useState(false);
  const [selectedFormId, setSelectedFormId] = React.useState<string | null>(null);
  const [submissionSuccess, setSubmissionSuccess] = React.useState<string | null>(null);

  // Queries & Mutations
  const { data: posts, isLoading: postsLoading, error: postsError, refetch: refetchPosts } = usePosts();
  const createPostMutation = useCreatePost({
    onSuccess: () => {
      setShowPostModal(false);
      postForm.reset();
    },
  });

  const submitFormMutation = useSubmitForm({
    onSuccess: (data) => {
      setSubmissionSuccess(`Form successfully executed in state machine! Submission ID: ${data.id}`);
      setSelectedFormId(null);
    },
  });

  const postForm = useForm<CreatePostFormValues>({
    resolver: zodResolver(CreatePostSchema),
    defaultValues: {
      type_def_id: 'a0000000-0000-0000-0000-000000000001', // Default Seeded Article Type UUID
      title: '',
      slug: '',
      body_markdown: '',
    },
  });

  const onPostSubmit = (values: CreatePostFormValues) => {
    createPostMutation.mutate(values);
  };

  const handleTestSubmission = (postId: string) => {
    setSubmissionSuccess(null);
    setSelectedFormId(postId);
    submitFormMutation.mutate({ form_post_id: postId });
  };

  return (
    <div className="space-y-8">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
            Dynamic Content & Workflow Engine
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Manage tenant-defined posts, evaluate markdown documents, and test transactional form workflow state submissions.
          </p>
        </div>
        <Button
          onClick={() => {
            postForm.reset();
            createPostMutation.reset();
            setShowPostModal(true);
          }}
          className="bg-amber-600 hover:bg-amber-700 text-white font-medium shadow-sm"
        >
          <Plus className="h-4 w-4 mr-1.5" /> Publish Content
        </Button>
      </div>

      {/* Submission Feedback Banner */}
      {submissionSuccess && (
        <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 flex items-center justify-between shadow-xs">
          <div className="flex items-center space-x-3">
            <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
            <span className="text-sm font-medium">{submissionSuccess}</span>
          </div>
          <button
            onClick={() => setSubmissionSuccess(null)}
            className="text-xs text-emerald-700 hover:underline font-semibold"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Post Cards Grid */}
      <RemoteDataContainer
        isLoading={postsLoading}
        error={postsError}
        data={posts}
        isEmpty={(data) => data.length === 0}
        emptyTitle="No content posts found"
        emptyDescription="There are no dynamic content items or workflow forms published in this workspace yet."
        onRetry={refetchPosts}
      >
        {(data) => (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {data.map((post: Post) => (
              <Card key={post.id} className="flex flex-col justify-between h-full border-slate-200 shadow-xs hover:shadow-md transition-all">
                <div>
                  <CardHeader className="pb-3 border-b border-slate-100 bg-slate-50/50 rounded-t-xl">
                    <div className="flex items-center justify-between">
                      <Badge variant="outline" className="text-xs font-mono bg-white border-slate-300">
                        Type: {post.type_def_id ? post.type_def_id.substring(0, 8) : 'custom'}
                      </Badge>
                      <span className="text-xs text-slate-400 font-mono">ID: {post.id ? post.id.substring(0, 6) : '---'}</span>
                    </div>
                    <CardTitle className="text-lg font-bold text-slate-900 mt-2">{post.title}</CardTitle>
                    <CardDescription className="font-mono text-xs text-amber-700">/{post.slug}</CardDescription>
                  </CardHeader>
                  <CardContent className="py-4">
                    <div className="text-sm text-slate-600 font-sans prose max-h-40 overflow-y-auto pr-1">
                      <p className="whitespace-pre-wrap">{post.body_markdown}</p>
                    </div>
                  </CardContent>
                </div>
                <CardFooter className="pt-4 border-t border-slate-100 flex items-center justify-between bg-slate-50/30 rounded-b-xl">
                  <span className="text-xs text-slate-500 font-medium">State: Published</span>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={submitFormMutation.isPending && selectedFormId === post.id}
                    onClick={() => handleTestSubmission(post.id)}
                    className="border-slate-300 text-slate-700 hover:bg-slate-100 text-xs h-8"
                  >
                    <Send className="h-3 w-3 mr-1 text-teal-600" />
                    {submitFormMutation.isPending && selectedFormId === post.id ? 'Submitting...' : 'Test Submission'}
                  </Button>
                </CardFooter>
              </Card>
            ))}
          </div>
        )}
      </RemoteDataContainer>

      {/* Modal: Publish Content Post */}
      {showPostModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
          <Card className="w-full max-w-lg shadow-2xl animate-in fade-in zoom-in-95 duration-200">
            <CardHeader className="border-b border-slate-100">
              <CardTitle>Publish Dynamic Content</CardTitle>
              <CardDescription>Create a typed post entity with markdown content in PostgreSQL.</CardDescription>
            </CardHeader>
            <form onSubmit={postForm.handleSubmit(onPostSubmit)}>
              <CardContent className="space-y-4 py-5">
                {createPostMutation.isError && (
                  <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs flex items-center space-x-2">
                    <AlertCircle className="h-4 w-4 shrink-0" />
                    <span>{createPostMutation.error.message}</span>
                  </div>
                )}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Content Title</label>
                  <Input
                    {...postForm.register('title')}
                    placeholder="Q1 Enterprise Platform Roadmap"
                    disabled={createPostMutation.isPending}
                  />
                  {postForm.formState.errors.title && (
                    <p className="text-red-600 text-xs mt-1">{postForm.formState.errors.title.message}</p>
                  )}
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">URL Slug</label>
                  <Input
                    {...postForm.register('slug')}
                    placeholder="q1-enterprise-roadmap-2026"
                    disabled={createPostMutation.isPending}
                  />
                  {postForm.formState.errors.slug && (
                    <p className="text-red-600 text-xs mt-1">{postForm.formState.errors.slug.message}</p>
                  )}
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Type Definition ID (UUID)</label>
                  <Input
                    {...postForm.register('type_def_id')}
                    placeholder="a0000000-0000-0000-0000-000000000001"
                    disabled={createPostMutation.isPending}
                  />
                  {postForm.formState.errors.type_def_id && (
                    <p className="text-red-600 text-xs mt-1">{postForm.formState.errors.type_def_id.message}</p>
                  )}
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Body Content (Markdown Supported)</label>
                  <textarea
                    {...postForm.register('body_markdown')}
                    rows={4}
                    disabled={createPostMutation.isPending}
                    placeholder="### Executive Summary&#10;Our modular monolith strategy simplifies deployments while ensuring strict multi-tenant isolation via RLS..."
                    className="flex w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
                  />
                  {postForm.formState.errors.body_markdown && (
                    <p className="text-red-600 text-xs mt-1">{postForm.formState.errors.body_markdown.message}</p>
                  )}
                </div>
              </CardContent>
              <div className="flex justify-end space-x-3 p-6 pt-0">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setShowPostModal(false)}
                  disabled={createPostMutation.isPending}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={createPostMutation.isPending} className="bg-amber-600 hover:bg-amber-700 text-white">
                  {createPostMutation.isPending ? 'Publishing...' : 'Publish Post'}
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}
    </div>
  );
}
