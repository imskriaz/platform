import type { AuthUser } from '@platform/api-client';
import type { PoolClient } from 'pg';
import type { TenantContext } from '../tenancy/resolver.ts';

export type VerificationState = {
  user: AuthUser;
  challengeId: string;
  codeHash: string;
  expiresAt: Date;
  attempts: number;
  maxAttempts: number;
};

export type PasswordState = {
  user: AuthUser;
  passwordHash: string;
  failedAttempts: number;
  lockedUntil?: Date;
};

export type SessionState = {
  user: AuthUser;
  expiresAt: Date;
};

export type BrowserHandoffState = {
  id: string;
  userId: string;
  codeHash: string;
  codeChallenge: string;
  expiresAt: Date;
  attempts: number;
  maxAttempts: number;
};

type UserRow = {
  id: string;
  email: string;
  display_name: string;
  platform_admin: boolean;
  network_role: 'member' | 'network_admin';
  network_member: boolean | null;
};

type PasswordRow = UserRow & {
  password_hash: string;
  failed_password_attempts: number;
  password_locked_until: Date | null;
};

type VerificationRow = UserRow & {
  challenge_id: string;
  code_hash: string;
  expires_at: Date;
  attempts: number;
  max_attempts: number;
};

type SessionRow = UserRow & {
  expires_at: Date;
};

type BrowserHandoffRow = {
  id: string;
  user_id: string;
  code_hash: string;
  code_challenge: string;
  expires_at: Date;
  attempts: number;
  max_attempts: number;
};

export class AuthenticationRepository {
  async userByIdentity(
    client: PoolClient,
    tenant: TenantContext,
    identityType: 'email' | 'phone',
    identity: string,
  ): Promise<AuthUser | undefined> {
    const identityCondition = identityType === 'email'
      ? 'LOWER(users.email) = LOWER($1)'
      : 'users.phone = $1';
    const result = await client.query<UserRow>(`
      SELECT users.id::TEXT AS id,
             users.email,
             users.display_name,
             users.is_platform_admin AS platform_admin,
             CASE WHEN membership.membership_status = 'active'
                  THEN membership.network_role ELSE '' END AS network_role,
             membership.membership_status = 'active' AS network_member
      FROM users
      LEFT JOIN LATERAL effective_network_membership($2::BIGINT, users.id) AS membership
        ON TRUE
      WHERE ${identityCondition}
        AND users.status = 'active'
        AND (users.is_platform_admin OR membership.membership_status = 'active')
      LIMIT 1
    `, [identity, tenant.network_id]);
    return result.rows[0] ? userFromRow(result.rows[0]) : undefined;
  }

  async storeOtp(
    client: PoolClient,
    tenant: TenantContext,
    recipient: string,
    channel: 'mail' | 'sms',
    userId: string | undefined,
    codeHash: string,
    expiresAt: Date,
  ): Promise<'stored' | 'throttled' | 'limited'> {
    await client.query(`
      WITH scope_lock AS MATERIALIZED (
        SELECT pg_advisory_xact_lock(hashtextextended($1, 0))
      )
      SELECT pg_advisory_xact_lock(hashtextextended($2, 0)) FROM scope_lock
    `, [
      `auth:otp:login:scope:${tenant.network_id}:${tenant.site_id}`,
      challengeLockKey(tenant, recipient, 'login', channel),
    ]);
    await client.query(`
      WITH expired AS (
        SELECT id FROM otp
        WHERE purpose = 'login' AND created_at <= NOW() - INTERVAL '1 day'
        ORDER BY created_at, id
        LIMIT 500
        FOR UPDATE SKIP LOCKED
      )
      DELETE FROM otp USING expired WHERE otp.id = expired.id
    `);

    const activity = await client.query<{
      throttled: boolean;
      recent_requests: string;
      scope_requests: string;
      global_requests: string;
    }>(`
      SELECT EXISTS (
               SELECT 1 FROM otp
               WHERE network_id = $1::BIGINT AND site_id = $2::BIGINT
                 AND purpose = 'login' AND channel_type = $4
                 AND LOWER(recipient) = LOWER($3)
                 AND created_at > NOW() - INTERVAL '1 minute'
             ) AS throttled,
             (
               SELECT COUNT(*)::TEXT FROM (
                 SELECT 1 FROM otp
                 WHERE network_id = $1::BIGINT AND site_id = $2::BIGINT
                   AND purpose = 'login'
                   AND channel_type = $4
                   AND LOWER(recipient) = LOWER($3)
                   AND created_at > NOW() - INTERVAL '1 hour'
                 LIMIT 5
               ) AS bounded_recipient_requests
             ) AS recent_requests,
             (
               SELECT COUNT(*)::TEXT FROM (
                 SELECT 1 FROM otp
                 WHERE network_id = $1::BIGINT AND site_id = $2::BIGINT
                   AND purpose = 'login'
                   AND created_at > NOW() - INTERVAL '15 minutes'
                 LIMIT 300
               ) AS bounded_scope_requests
             ) AS scope_requests,
             (
               SELECT COUNT(*)::TEXT FROM (
                 SELECT 1 FROM otp
                 WHERE purpose = 'login'
                   AND created_at > NOW() - INTERVAL '15 minutes'
                 LIMIT 5000
               ) AS bounded_global_requests
             ) AS global_requests
    `, [tenant.network_id, tenant.site_id, recipient, channel]);
    const state = activity.rows[0];
    if (state?.throttled) return 'throttled';
    if (
      Number(state?.recent_requests ?? 0) >= 5
      || Number(state?.scope_requests ?? 0) >= 300
      || Number(state?.global_requests ?? 0) >= 5_000
    ) return 'limited';

    await client.query(`
      UPDATE otp SET consumed_at = NOW()
      WHERE network_id = $1::BIGINT AND site_id = $2::BIGINT
        AND purpose = 'login' AND channel_type = $4
        AND LOWER(recipient) = LOWER($3) AND consumed_at IS NULL
    `, [tenant.network_id, tenant.site_id, recipient, channel]);
    await client.query(`
      INSERT INTO otp (
        network_id, site_id, purpose, channel_type, recipient, user_id, code_hash,
        max_attempts, expires_at
      ) VALUES ($1::BIGINT, $2::BIGINT, 'login', $4, $3, $5::BIGINT, $6, 5, $7)
    `, [tenant.network_id, tenant.site_id, recipient, channel, userId ?? null, codeHash, expiresAt]);
    return 'stored';
  }

  async verificationState(
    client: PoolClient,
    tenant: TenantContext,
    identityType: 'email' | 'phone',
    identity: string,
    channel: 'mail' | 'sms',
  ): Promise<VerificationState | undefined> {
    const identityCondition = identityType === 'email'
      ? 'LOWER(users.email) = LOWER($1)'
      : 'users.phone = $1';
    const result = await client.query<VerificationRow>(`
      SELECT users.id::TEXT AS id,
             users.email,
             users.display_name,
             users.is_platform_admin AS platform_admin,
             CASE WHEN membership.membership_status = 'active'
                  THEN membership.network_role ELSE '' END AS network_role,
             membership.membership_status = 'active' AS network_member,
             challenge.id::TEXT AS challenge_id,
             challenge.code_hash,
             challenge.expires_at,
             challenge.attempts,
             challenge.max_attempts
      FROM users
      LEFT JOIN LATERAL effective_network_membership($2::BIGINT, users.id) AS membership
        ON TRUE
      JOIN LATERAL (
        SELECT id, user_id, code_hash, expires_at, attempts, max_attempts
        FROM otp
        WHERE network_id = $2::BIGINT AND site_id = $3::BIGINT
          AND purpose = 'login' AND channel_type = $4
          AND LOWER(recipient) = LOWER($1) AND consumed_at IS NULL
        ORDER BY id DESC
        LIMIT 1
        FOR UPDATE
      ) AS challenge ON TRUE
      WHERE ${identityCondition}
        AND challenge.user_id = users.id
        AND users.status = 'active'
        AND (users.is_platform_admin OR membership.membership_status = 'active')
      LIMIT 1
    `, [identity, tenant.network_id, tenant.site_id, channel]);
    const row = result.rows[0];
    return row ? {
      user: userFromRow(row),
      challengeId: row.challenge_id,
      codeHash: row.code_hash,
      expiresAt: row.expires_at,
      attempts: row.attempts,
      maxAttempts: row.max_attempts,
    } : undefined;
  }

  async recordFailedAttempt(client: PoolClient, challengeId: string): Promise<void> {
    await client.query('UPDATE otp SET attempts = attempts + 1 WHERE id = $1::BIGINT', [challengeId]);
  }

  async consumeOtp(client: PoolClient, challengeId: string): Promise<void> {
    await client.query('UPDATE otp SET consumed_at = NOW() WHERE id = $1::BIGINT', [challengeId]);
  }

  async createSession(
    client: PoolClient,
    userId: string,
    tokenHash: string,
    clientType: 'mobile' | 'web',
    expiresAt: Date,
    verifiedIdentityType?: 'email' | 'phone',
  ): Promise<void> {
    await client.query("SELECT set_config('app.user_id', $1, true)", [userId]);
    if (verifiedIdentityType) {
      const verifiedColumn = verifiedIdentityType === 'email' ? 'email_verified_at' : 'phone_verified_at';
      await client.query(`
        UPDATE users SET ${verifiedColumn} = COALESCE(${verifiedColumn}, NOW())
        WHERE id = $1::BIGINT
      `, [userId]);
    }
    await client.query(`
      DELETE FROM user_session
      WHERE user_id = $1::BIGINT AND (revoked_at IS NOT NULL OR expires_at <= NOW())
    `, [userId]);
    await client.query(`
      INSERT INTO user_session (user_id, token_hash, client_type, expires_at)
      VALUES ($1::BIGINT, $2, $3, $4)
    `, [userId, tokenHash, clientType, expiresAt]);
  }

  async passwordState(
    client: PoolClient,
    tenant: TenantContext,
    identityType: 'email' | 'phone',
    identity: string,
  ): Promise<PasswordState | undefined> {
    const identityCondition = identityType === 'email'
      ? 'LOWER(users.email) = LOWER($1)'
      : 'users.phone = $1';
    const resolved = await client.query<{ id: string }>(`
      SELECT users.id::TEXT AS id
      FROM users
      LEFT JOIN LATERAL effective_network_membership($2::BIGINT, users.id) AS membership
        ON TRUE
      WHERE ${identityCondition}
        AND users.status = 'active'
        AND users.password_hash IS NOT NULL
        AND (users.is_platform_admin OR membership.membership_status = 'active')
      LIMIT 1
    `, [identity, tenant.network_id]);
    const userId = resolved.rows[0]?.id;
    if (!userId) return undefined;

    // The server-resolved identity becomes the narrow RLS authority for the
    // short state read. Expensive password derivation happens after this
    // transaction releases its connection.
    await client.query("SELECT set_config('app.user_id', $1, true)", [userId]);
    const result = await client.query<PasswordRow>(`
      SELECT users.id::TEXT AS id,
             users.email,
             users.display_name,
             users.is_platform_admin AS platform_admin,
             CASE WHEN membership.membership_status = 'active'
                  THEN membership.network_role ELSE '' END AS network_role,
             membership.membership_status = 'active' AS network_member,
             users.password_hash,
             users.failed_password_attempts,
             users.password_locked_until
      FROM users
      LEFT JOIN LATERAL effective_network_membership($2::BIGINT, users.id) AS membership
        ON TRUE
      WHERE users.id = $1::BIGINT
        AND users.status = 'active'
        AND users.password_hash IS NOT NULL
        AND (users.is_platform_admin OR membership.membership_status = 'active')
      LIMIT 1
    `, [userId, tenant.network_id]);
    const row = result.rows[0];
    return row ? {
      user: userFromRow(row),
      passwordHash: row.password_hash,
      failedAttempts: row.failed_password_attempts,
      ...(row.password_locked_until ? { lockedUntil: row.password_locked_until } : {}),
    } : undefined;
  }

  async recordPasswordFailure(
    client: PoolClient,
    userId: string,
    expectedPasswordHash: string,
  ): Promise<void> {
    await client.query("SELECT set_config('app.user_id', $1, true)", [userId]);
    await client.query(`
      UPDATE users
      SET failed_password_attempts = LEAST(failed_password_attempts + 1, 32767),
          password_locked_until = CASE
            WHEN failed_password_attempts >= 4 THEN NOW() + INTERVAL '15 minutes'
            ELSE password_locked_until
          END
      WHERE id = $1::BIGINT
        AND password_hash = $2
        AND status = 'active'
        AND (password_locked_until IS NULL OR password_locked_until <= NOW())
    `, [userId, expectedPasswordHash]);
  }

  async completePasswordSignIn(
    client: PoolClient,
    tenant: TenantContext,
    userId: string,
    expectedPasswordHash: string,
    tokenHash: string,
    clientType: 'web' | 'mobile',
    expiresAt: Date,
  ): Promise<AuthUser | undefined> {
    await client.query("SELECT set_config('app.user_id', $1, true)", [userId]);
    const result = await client.query<PasswordRow>(`
      SELECT users.id::TEXT AS id,
             users.email,
             users.display_name,
             users.is_platform_admin AS platform_admin,
             CASE WHEN membership.membership_status = 'active'
                  THEN membership.network_role ELSE '' END AS network_role,
             membership.membership_status = 'active' AS network_member,
             users.password_hash,
             users.failed_password_attempts,
             users.password_locked_until
      FROM users
      LEFT JOIN LATERAL effective_network_membership($2::BIGINT, users.id) AS membership
        ON TRUE
      WHERE users.id = $1::BIGINT
        AND users.status = 'active'
        AND users.password_hash = $3
        AND (users.password_locked_until IS NULL OR users.password_locked_until <= NOW())
        AND (users.is_platform_admin OR membership.membership_status = 'active')
      LIMIT 1
      FOR UPDATE OF users
    `, [userId, tenant.network_id, expectedPasswordHash]);
    const row = result.rows[0];
    if (!row) return undefined;
    await client.query(`
      UPDATE users
      SET failed_password_attempts = 0, password_locked_until = NULL
      WHERE id = $1::BIGINT
        AND (failed_password_attempts <> 0 OR password_locked_until IS NOT NULL)
    `, [userId]);
    await this.createSession(client, userId, tokenHash, clientType, expiresAt);
    return userFromRow(row);
  }

  async sessionByHash(
    client: PoolClient,
    tenant: TenantContext,
    tokenHash: string,
  ): Promise<SessionState | undefined> {
    const result = await client.query<SessionRow>(`
      SELECT users.id::TEXT AS id,
             users.email,
             users.display_name,
             users.is_platform_admin AS platform_admin,
             CASE WHEN membership.membership_status = 'active'
                  THEN membership.network_role ELSE '' END AS network_role,
             membership.membership_status = 'active' AS network_member,
             session.expires_at
      FROM user_session AS session
      JOIN users ON users.id = session.user_id
      LEFT JOIN LATERAL effective_network_membership($2::BIGINT, users.id) AS membership
        ON TRUE
      WHERE session.token_hash = $1
        AND session.expires_at > NOW()
        AND session.revoked_at IS NULL
        AND users.status = 'active'
        AND (users.is_platform_admin OR membership.membership_status = 'active')
      LIMIT 1
    `, [tokenHash, tenant.network_id]);
    const row = result.rows[0];
    return row ? { user: userFromRow(row), expiresAt: row.expires_at } : undefined;
  }

  async revoke(client: PoolClient, tokenHash: string): Promise<void> {
    await client.query(`
      UPDATE user_session SET revoked_at = NOW()
      WHERE token_hash = $1 AND revoked_at IS NULL
    `, [tokenHash]);
  }

  async createBrowserHandoff(
    client: PoolClient,
    target: TenantContext,
    userId: string,
    targetOrigin: string,
    codeHash: string,
    codeChallenge: string,
    expiresAt: Date,
  ): Promise<'denied' | 'throttled' | string> {
    const user = await this.targetUser(client, target.network_id, userId);
    if (!user) return 'denied';

    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [
      challengeLockKey(target, user.email, 'session_handoff', 'browser_redirect'),
    ]);
    await client.query(`
      DELETE FROM otp
      WHERE network_id = $1::BIGINT AND site_id = $2::BIGINT
        AND purpose = 'session_handoff' AND channel_type = 'browser_redirect'
        AND LOWER(recipient) = LOWER($3)
        AND created_at <= NOW() - INTERVAL '1 hour'
    `, [target.network_id, target.site_id, user.email]);
    const activity = await client.query<{ recent_handoffs: string }>(`
      SELECT COUNT(*)::TEXT AS recent_handoffs
      FROM otp
      WHERE network_id = $1::BIGINT AND site_id = $2::BIGINT
        AND purpose = 'session_handoff' AND channel_type = 'browser_redirect'
        AND LOWER(recipient) = LOWER($3)
        AND created_at > NOW() - INTERVAL '1 minute'
    `, [target.network_id, target.site_id, user.email]);
    if (Number(activity.rows[0]?.recent_handoffs ?? 0) >= 10) return 'throttled';

    const inserted = await client.query<{ id: string }>(`
      INSERT INTO otp (
        network_id, site_id, purpose, channel_type, recipient, user_id,
        target_origin, code_hash, code_challenge, max_attempts, expires_at
      ) VALUES (
        $1::BIGINT, $2::BIGINT, 'session_handoff', 'browser_redirect',
        $3, $4::BIGINT, $5, $6, $7, 1, $8
      )
      RETURNING id::TEXT AS id
    `, [
      target.network_id,
      target.site_id,
      user.email,
      user.id,
      targetOrigin,
      codeHash,
      codeChallenge,
      expiresAt,
    ]);
    const id = inserted.rows[0]?.id;
    if (!id) throw new Error('Browser handoff insert returned no identifier.');
    return id;
  }

  async browserHandoffForUpdate(
    client: PoolClient,
    target: TenantContext,
    handoffId: string,
    targetOrigin: string,
  ): Promise<BrowserHandoffState | undefined> {
    const result = await client.query<BrowserHandoffRow>(`
      SELECT id::TEXT AS id,
             user_id::TEXT AS user_id,
             code_hash,
             code_challenge,
             expires_at,
             attempts,
             max_attempts
      FROM otp
      WHERE id = $1::BIGINT
        AND network_id = $2::BIGINT
        AND site_id = $3::BIGINT
        AND target_origin = $4
        AND purpose = 'session_handoff'
        AND channel_type = 'browser_redirect'
        AND consumed_at IS NULL
        AND attempts < max_attempts
      FOR UPDATE
    `, [handoffId, target.network_id, target.site_id, targetOrigin]);
    const row = result.rows[0];
    return row ? {
      id: row.id,
      userId: row.user_id,
      codeHash: row.code_hash,
      codeChallenge: row.code_challenge,
      expiresAt: row.expires_at,
      attempts: row.attempts,
      maxAttempts: row.max_attempts,
    } : undefined;
  }

  async targetUser(
    client: PoolClient,
    networkId: string,
    userId: string,
  ): Promise<AuthUser | undefined> {
    const result = await client.query<UserRow>(`
      SELECT users.id::TEXT AS id,
             users.email,
             users.display_name,
             users.is_platform_admin AS platform_admin,
             CASE WHEN membership.membership_status = 'active'
                  THEN membership.network_role ELSE '' END AS network_role,
             membership.membership_status = 'active' AS network_member
      FROM users
      LEFT JOIN LATERAL effective_network_membership($1::BIGINT, users.id) AS membership
        ON TRUE
      WHERE users.id = $2::BIGINT
        AND users.status = 'active'
        AND (users.is_platform_admin OR membership.membership_status = 'active')
      LIMIT 1
    `, [networkId, userId]);
    return result.rows[0] ? userFromRow(result.rows[0]) : undefined;
  }

  async recordBrowserHandoffFailure(client: PoolClient, handoffId: string): Promise<void> {
    await client.query(`
      UPDATE otp SET attempts = LEAST(attempts + 1, max_attempts)
      WHERE id = $1::BIGINT
    `, [handoffId]);
  }

  async consumeBrowserHandoff(client: PoolClient, handoffId: string): Promise<boolean> {
    const result = await client.query(`
      UPDATE otp SET consumed_at = NOW()
      WHERE id = $1::BIGINT AND consumed_at IS NULL
    `, [handoffId]);
    return result.rowCount === 1;
  }
}

function userFromRow(row: UserRow): AuthUser {
  return {
    id: row.id,
    email: row.email,
    display_name: row.display_name,
    platform_admin: row.platform_admin,
    ...(row.network_role ? { network_role: row.network_role } : {}),
    network_member: row.network_member === true,
  };
}

function challengeLockKey(
  tenant: TenantContext,
  recipient: string,
  purpose = 'login',
  channel = 'email',
): string {
  const values = [tenant.network_id, tenant.site_id, purpose, channel, recipient];
  return values.map((value) => `${Buffer.byteLength(value, 'utf8')}:${value}`).join('');
}
