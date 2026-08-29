# Shared-contract mobile client

Mobile applications consume the same OpenAPI authority as the web application through
`@platform/api-client/mobile`. This entry point is framework-neutral and does not load
React or React Query. It reuses the bounded Core HTTP transport and generated schema
types; it is not a second API, runtime, or persistence authority.

```ts
import { MobileApiClient } from '@platform/api-client/mobile';

const client = new MobileApiClient({
  baseUrl: 'https://platform.example',
  sitePath: () => '/network/site',
  tokenStore: {
    read: () => secureStore.get('platform-access-token'),
    write: (token) => secureStore.set('platform-access-token', token),
    clear: () => secureStore.remove('platform-access-token'),
  },
});
```

The native host owns token persistence and must use the operating system Keychain or
Keystore. Core never stores mobile access tokens in browser storage, a module global,
logs, or errors. Password and OTP verification always send `client_type: mobile`, then
accept and persist only an authenticated response containing the canonical 43-character
opaque access token. Production origins require HTTPS; HTTP is accepted only for a
loopback development server.
All later calls use the bearer token and the optional canonical Site path. A rejected
session or logout clears the local token; logout also asks the server to revoke it.

The client exposes authentication helpers plus the generic typed transport so mobile
features consume generated OpenAPI request/response types directly. New mobile behavior
must first be added to the canonical OpenAPI contract and generated client, never to a
mobile-only endpoint or handwritten duplicate schema.
