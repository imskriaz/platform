import type { AuthUser } from '@alumnicommons/api-client';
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
  network_role: string;
  network_member: boolean;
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
  async userByEmail(
    client: PoolClient,
    tenant: TenantContext,
    email: string,
  ): Promise<AuthUser | undefined> {
    const result = await client.query<UserRow>(`
      SELECT users.id::TEXT AS id,
             users.email,
             users.display_name,
             users.is_platform_admin AS platform_admin,
             COALESCE(membership.role, '') AS network_role,
             membership.id IS NOT NULL AS network_member
      FROM users
      LEFT JOIN user_data AS membership
        ON membership.membership_user_id = users.id
       AND membership.network_id = $2::BIGINT
       AND membership.record_type = 'membership'
       AND membership.status = 'active'
      WHERE LOWER(users.email) = LOWER($1)
        AND users.status = 'active'
        AND (users.is_platform_admin OR membership.id IS NOT NULL)
      LIMIT 1
    `, [email, tenant.network_id]);
    return result.rows[0] ? userFromRow(result.rows[0]) : undefined;
  }

  async storeOtp(
    client: PoolClient,
    tenant: TenantContext,
    recipient: string,
    codeHash: string,
    expiresAt: Date,
  ): Promise<'stored' | 'throttled' | 'limited'> {
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [
      challengeLockKey(tenant, recipient),
    ]);
    await client.query(`
      DELETE FROM otp
      WHERE network_id = $1::BIGINT AND site_id = $2::BIGINT
        AND purpose = 'login' AND channel_type = 'email'
        AND LOWER(recipient) = LOWER($3)
        AND created_at <= NOW() - INTERVAL '1 hour'
    `, [tenant.network_id, tenant.site_id, recipient]);

    const activity = await client.query<{ throttled: boolean; recent_requests: string }>(`
      SELECT EXISTS (
               SELECT 1 FROM otp
               WHERE network_id = $1::BIGINT AND site_id = $2::BIGINT
                 AND purpose = 'login' AND channel_type = 'email'
                 AND LOWER(recipient) = LOWER($3)
                 AND created_at > NOW() - INTERVAL '1 minute'
             ) AS throttled,
             COUNT(*) FILTER (WHERE created_at > NOW() - INTERVAL '1 hour')::TEXT AS recent_requests
      FROM otp
      WHERE network_id = $1::BIGINT AND site_id = $2::BIGINT
        AND purpose = 'login' AND channel_type = 'email'
        AND LOWER(recipient) = LOWER($3)
    `, [tenant.network_id, tenant.site_id, recipient]);
    const state = activity.rows[0];
    if (state?.throttled) return 'throttled';
    if (Number(state?.recent_requests ?? 0) >= 5) return 'limited';

    await client.query(`
      UPDATE otp SET consumed_at = NOW()
      WHERE network_id = $1::BIGINT AND site_id = $2::BIGINT
        AND purpose = 'login' AND channel_type = 'email'
        AND LOWER(recipient) = LOWER($3) AND consumed_at IS NULL
    `, [tenant.network_id, tenant.site_id, recipient]);
    await client.query(`
      INSERT INTO otp (
        network_id, site_id, purpose, channel_type, recipient, code_hash,
        max_attempts, expires_at
      ) VALUES ($1::BIGINT, $2::BIGINT, 'login', 'email', $3, $4, 5, $5)
    `, [tenant.network_id, tenant.site_id, recipient, codeHash, expiresAt]);
    return 'stored';
  }

  async verificationState(
    client: PoolClient,
    tenant: TenantContext,
    email: string,
  ): Promise<VerificationState | undefined> {
    const result = await client.query<VerificationRow>(`
      SELECT users.id::TEXT AS id,
             users.email,
             users.display_name,
             users.is_platform_admin AS platform_admin,
             COALESCE(membership.role, '') AS network_role,
             membership.id IS NOT NULL AS network_member,
             challenge.id::TEXT AS challenge_id,
             challenge.code_hash,
             challenge.expires_at,
             challenge.attempts,
             challenge.max_attempts
      FROM users
      LEFT JOIN user_data AS membership
        ON membership.membership_user_id = users.id
       AND membership.network_id = $2::BIGINT
       AND membership.record_type = 'membership'
       AND membership.status = 'active'
      JOIN LATERAL (
        SELECT id, code_hash, expires_at, attempts, max_attempts
        FROM otp
        WHERE network_id = $2::BIGINT AND site_id = $3::BIGINT
          AND purpose = 'login' AND channel_type = 'email'
          AND LOWER(recipient) = LOWER($1) AND consumed_at IS NULL
        ORDER BY id DESC
        LIMIT 1
        FOR UPDATE
      ) AS challenge ON TRUE
      WHERE LOWER(users.email) = LOWER($1)
        AND users.status = 'active'
        AND (users.is_platform_admin OR membership.id IS NOT NULL)
      LIMIT 1
    `, [email, tenant.network_id, tenant.site_id]);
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
  ): Promise<void> {
    await client.query("SELECT set_config('app.user_id', $1, true)", [userId]);
    await client.query(`
      UPDATE users SET email_verified_at = COALESCE(email_verified_at, NOW())
      WHERE id = $1::BIGINT
    `, [userId]);
    await client.query(`
      DELETE FROM user_session
      WHERE user_id = $1::BIGINT AND (revoked_at IS NOT NULL OR expires_at <= NOW())
    `, [userId]);
    await client.query(`
      INSERT INTO user_session (user_id, token_hash, client_type, expires_at)
      VALUES ($1::BIGINT, $2, $3, $4)
    `, [userId, tokenHash, clientType, expiresAt]);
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
             COALESCE(membership.role, '') AS network_role,
             membership.id IS NOT NULL AS network_member,
             session.expires_at
      FROM user_session AS session
      JOIN users ON users.id = session.user_id
      LEFT JOIN user_data AS membership
        ON membership.membership_user_id = users.id
       AND membership.network_id = $2::BIGINT
       AND membership.record_type = 'membership'
       AND membership.status = 'active'
      WHERE session.token_hash = $1
        AND session.expires_at > NOW()
        AND session.revoked_at IS NULL
        AND users.status = 'active'
        AND (users.is_platform_admin OR membership.id IS NOT NULL)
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
             COALESCE(membership.role, '') AS network_role,
             membership.id IS NOT NULL AS network_member
      FROM users
      LEFT JOIN user_data AS membership
        ON membership.membership_user_id = users.id
       AND membership.network_id = $1::BIGINT
       AND membership.record_type = 'membership'
       AND membership.status = 'active'
      WHERE users.id = $2::BIGINT
        AND users.status = 'active'
        AND (users.is_platform_admin OR membership.id IS NOT NULL)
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
    network_member: row.network_member,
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
