'use client';

import { useAdminTranslations } from './adminLocalization';
import { Flex, Heading } from '@radix-ui/themes';

export function AdminPageHeader({
  title,
  action,
}: {
  title: string;
  action?: React.ReactNode;
}) {
  const __ = useAdminTranslations();
  return (
    <header className="mb-2">
      <Flex align="center" wrap="wrap" gap="2" className="min-w-0">
          <Heading as="h1" size="6" weight="medium" className="min-w-0 break-words">
            {__(title)}
          </Heading>
          {action && (
            <div className="admin-page-header-action">
              {action}
            </div>
          )}
      </Flex>
    </header>
  );
}
