import { customType, integer, pgTable, text, varchar } from 'drizzle-orm/pg-core';

// A write mapping, verified against migrated PostgreSQL in Terms acceptance.
// Migrations own DDL, constraints, RLS, origin and timestamp triggers.
const stringBigint = customType<{ data: string; driverData: string }>({ dataType: () => 'bigint' });
// `default: true` makes the server-generated identity optional for typed inserts.
const identityBigint = customType<{ data: string; driverData: string; default: true }>({ dataType: () => 'bigint' });

export const termTable = pgTable('term', {
  id: identityBigint('id').primaryKey(),
  networkId: stringBigint('network_id').notNull(),
  parentTermId: stringBigint('parent_term_id'),
  taxonomy: varchar('taxonomy', { length: 80 }).notNull(),
  locale: varchar('locale', { length: 20 }).notNull(),
  translationGroupId: stringBigint('translation_group_id').notNull(),
  name: varchar('name', { length: 160 }).notNull(),
  slug: varchar('slug', { length: 120 }).notNull(),
  description: text('description'),
  sortOrder: integer('sort_order').notNull().default(0),
  status: varchar('status', { length: 30 }).$type<'active' | 'inactive'>().notNull().default('active'),
});
