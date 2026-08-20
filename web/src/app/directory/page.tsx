'use client';

import { useState } from 'react';
import { ApiError, useUsers } from '@alumnicommons/api-client';
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  RemoteDataContainer,
} from '@alumnicommons/ui';
import { LoginRedirect } from '@/components/LoginRedirect';
import { PublicPageChrome } from '@/components/PublicSiteChrome';

export default function DirectoryPage() {
  const [offset, setOffset] = useState(0);
  const limit = 30;
  const users = useUsers({ limit, offset });

  if (users.error instanceof ApiError && users.error.status === 401) {
    return <LoginRedirect next="/directory" />;
  }

  return (
    <PublicPageChrome activePath="/directory">
    <main className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
      <h1 className="text-3xl font-bold text-slate-950">Users</h1>
      <p className="mt-1 text-sm text-slate-500">Active users in this network.</p>

      <div className="mt-6">
        <RemoteDataContainer
          data={users.data}
          emptyDescription="Users will appear after they join this network."
          emptyTitle="No users"
          error={users.error}
          isEmpty={(page) => page.items.length === 0}
          isLoading={users.isLoading}
          onRetry={() => users.refetch()}
        >
          {(page) => (
            <>
              <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                {page.items.map((user) => (
                  <Card key={user.id} className="border-slate-200">
                    <CardHeader>
                      <CardTitle>{user.display_name}</CardTitle>
                    </CardHeader>
                    <CardContent>
                      <p className="text-sm text-slate-600">{user.role}</p>
                      <p className="mt-2 text-xs text-slate-400">@{user.member_slug}</p>
                    </CardContent>
                  </Card>
                ))}
              </div>
              <nav
                aria-label="User directory pagination"
                className="mt-6 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-4 text-sm text-slate-600"
              >
                <span className="mr-1">
                  {page.page.offset + 1}–
                  {Math.min(page.page.offset + page.page.limit, page.page.total)} of{' '}
                  {page.page.total}
                </span>
                <Button
                  disabled={page.page.offset === 0 || users.isFetching}
                  type="button"
                  variant="outline"
                  onClick={() => setOffset(Math.max(0, offset - limit))}
                >
                  Previous
                </Button>
                <Button
                  disabled={
                    page.page.offset + page.page.limit >= page.page.total || users.isFetching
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
      </div>
    </main>
    </PublicPageChrome>
  );
}
