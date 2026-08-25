"use client";

import { useState } from "react";
import { ApiError, useUsers } from "@alumnicommons/api-client";
import { Button, RemoteDataContainer } from "@alumnicommons/ui";
import { LoginRedirect } from "@/components/LoginRedirect";
import { SitePageChrome } from "@/components/SiteChrome";
import { useSiteTheme } from "@/themes/useSiteTheme";

export default function DirectoryPage() {
  const [offset, setOffset] = useState(0);
  const limit = 30;
  const users = useUsers({ limit, offset });
  const theme = useSiteTheme();

  if (users.error instanceof ApiError && users.error.status === 401) {
    return <LoginRedirect next="/directory" />;
  }

  return (
    <SitePageChrome activePath="/directory">
      <theme.Page title="Users" description="Active users in this Network.">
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
              <theme.Collection>
                {page.items.map((user) => (
                  <theme.Card
                    key={user.id}
                    title={user.display_name}
                    description={user.role}
                    metadata={`@${user.member_slug}`}
                  />
                ))}
              </theme.Collection>
              <theme.Pagination
                label={`${page.page.offset + 1}–${Math.min(page.page.offset + page.page.limit, page.page.total)} of ${page.page.total}`}
                previous={
                  <Button
                    disabled={page.page.offset === 0 || users.isFetching}
                    type="button"
                    variant="outline"
                    onClick={() => setOffset(Math.max(0, offset - limit))}
                  >
                    Previous
                  </Button>
                }
                next={
                  <Button
                    disabled={
                      page.page.offset + page.page.limit >= page.page.total ||
                      users.isFetching
                    }
                    type="button"
                    variant="outline"
                    onClick={() => setOffset(offset + limit)}
                  >
                    Next
                  </Button>
                }
              />
            </>
          )}
        </RemoteDataContainer>
      </theme.Page>
    </SitePageChrome>
  );
}
