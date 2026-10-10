import { platformModule } from './.platform-tool.mjs';

const fixtures = await platformModule('api/src/testing/admin-terms.mts') as typeof import('#platform/api/src/testing/admin-terms.mts');
export const createTermFixture = fixtures.createTermFixture;
