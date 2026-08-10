'use client';

import { ApiError, useUsers } from '@alumnicommons/api-client';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  RemoteDataContainer,
} from '@alumnicommons/ui';
import { LoginRedirect } from '@/components/LoginRedirect';

export default function DirectoryPage() {
  const users = useUsers();

  if (users.error instanceof ApiError && users.error.status === 401) {
    return <LoginRedirect next="/directory" />;
  }

  return (
    <main className="mx-auto max-w-6xl p-4 sm:p-8">
      <h1 className="text-3xl font-bold text-slate-950">Users</h1>
      <p className="mt-1 text-sm text-slate-500">Active users in this network.</p>

      <div className="mt-6">
        <RemoteDataContainer
          data={users.data}
          emptyDescription="Users will appear after they join this network."
          emptyTitle="No users"
          error={users.error}
          isEmpty={(items) => items.length === 0}
          isLoading={users.isLoading}
          onRetry={() => users.refetch()}
        >
          {(items) => (
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {items.map((user) => (
                <Card key={user.id} className="border-slate-200">
                  <CardHeader>
                    <CardTitle>{user.display_name}</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <p className="text-sm text-slate-600">{user.headline || user.role}</p>
                    <p className="mt-2 text-xs text-slate-400">@{user.member_slug}</p>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </RemoteDataContainer>
      </div>
    </main>
  );
}
