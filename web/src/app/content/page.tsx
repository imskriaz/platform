"use client";

import { useState } from "react";
import { useApiInfo, usePosts } from "@alumnicommons/api-client";
import { Button, RemoteDataContainer, do_shortcode } from "@alumnicommons/ui";
import { SitePageChrome } from "@/components/SiteChrome";
import { useSiteTheme } from "@/themes/useSiteTheme";
import { siteExtensionRegistry } from "@/extensions/registry";

export default function ContentPage() {
  const [offset, setOffset] = useState(0);
  const limit = 30;
  const posts = usePosts({ limit, offset });
  const info = useApiInfo();
  const theme = useSiteTheme();

  return (
    <SitePageChrome activePath="/content">
      <theme.Page title="Posts" description="Content published for this Site.">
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
                    description={
                      <p className="whitespace-pre-wrap">
                        {do_shortcode(
                          post.body_markdown,
                          siteExtensionRegistry,
                          {
                            path: "/content",
                            site: {
                              networkName: info.data?.network_name ?? "",
                              siteName: info.data?.site_name ?? "",
                            },
                            surface: "public",
                          },
                        )}
                      </p>
                    }
                  />
                ))}
              </theme.Collection>
              <theme.Pagination
                label={`${page.page.offset + 1}–${Math.min(page.page.offset + page.page.limit, page.page.total)} of ${page.page.total}`}
                previous={
                  <Button
                    disabled={page.page.offset === 0 || posts.isFetching}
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
                      posts.isFetching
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
