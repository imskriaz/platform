import { MarketplaceConflictError, MarketplaceNotFoundError } from './errors.ts';
import type {
  MarketplaceInstallCandidate,
  MarketplaceManifest,
  StoredMarketplaceArtifact,
} from '@alumnicommons/marketplace-client';
import type {
  MarketplaceActor,
  MarketplaceDatabaseClient,
  MarketplacePackage,
  MarketplacePage,
  MarketplaceQuery,
  MarketplaceRelease,
  MarketplaceRepository,
  MarketplaceTransactionRunner,
  MarketplaceTransactionContext,
} from './types.ts';

export class PostgreSQLMarketplaceRepository implements MarketplaceRepository {
  readonly #runTransaction: MarketplaceTransactionRunner;

  constructor(runTransaction: MarketplaceTransactionRunner) {
    this.#runTransaction = runTransaction;
  }

  public_list(query: MarketplaceQuery): Promise<MarketplacePage> {
    return this.#runTransaction({}, (client) => list(client, { ...query, status: 'published' }));
  }

  public_get(slug: string): Promise<MarketplacePackage | undefined> {
    return this.#runTransaction({}, async (client) => {
      const result = await client.query<MarketplacePackageRow>(`${packageSelect}
        WHERE entry.slug = $1 AND entry.status = 'published'
      `, [slug]);
      return result.rows[0] ? mapPackage(result.rows[0]) : undefined;
    });
  }

  public_release(slug: string, releaseId?: string): Promise<MarketplaceInstallCandidate | undefined> {
    return this.#runTransaction({}, async (client) => {
      const result = await client.query<MarketplaceInstallCandidate>(`
        SELECT release.id::TEXT AS release_id,
               release.package_marketplace_entry_id::TEXT AS package_id,
               entry.package_key, entry.package_type, release.version,
               release.artifact_object_key, release.artifact_sha256, release.manifest
        FROM package_marketplace_entries AS entry
        JOIN LATERAL (
          SELECT candidate.*
          FROM package_marketplace_releases AS candidate
          WHERE candidate.package_marketplace_entry_id = entry.id
            AND candidate.status = 'approved'
            AND ($2::BIGINT IS NULL OR candidate.id = $2::BIGINT)
          ORDER BY candidate.reviewed_at DESC, candidate.id DESC
          LIMIT 1
        ) AS release ON TRUE
        WHERE entry.slug = $1 AND entry.status = 'published'
      `, [slug, releaseId ?? null]);
      return result.rows[0];
    });
  }

  admin_list(query: MarketplaceQuery, context: MarketplaceTransactionContext): Promise<MarketplacePage> {
    return this.#runTransaction(context, (client) => list(client, query));
  }

  create_package(
    actor: MarketplaceActor,
    input: Pick<MarketplacePackage, 'package_key' | 'slug' | 'package_type' | 'name' | 'summary' | 'description'>,
    context: MarketplaceTransactionContext,
  ): Promise<MarketplacePackage> {
    return this.#runTransaction(context, async (client) => {
      const result = await client.query<MarketplacePackageRow>(`
        INSERT INTO package_marketplace_entries (
          package_key, slug, package_type, owner_user_id, name, summary, description
        ) VALUES ($1, $2, $3, $4::BIGINT, $5, $6, $7)
        RETURNING id::TEXT, package_key, slug, package_type, owner_user_id::TEXT,
                  (SELECT display_name FROM users WHERE id = owner_user_id) AS owner_name,
                  name, summary, description, status, NULL::TEXT AS latest_version,
                  NULL::TEXT AS latest_release_id,
                  NULL::TEXT AS review_release_id, NULL::TEXT AS review_release_version,
                  updated_at::TEXT
      `, [input.package_key, input.slug, input.package_type, actor.user_id, input.name, input.summary, input.description]);
      if (!result.rows[0]) throw new Error('Marketplace package creation returned no row.');
      return mapPackage(result.rows[0]);
    });
  }

  create_release(
    actor: MarketplaceActor,
    slug: string,
    manifest: MarketplaceManifest,
    artifact: StoredMarketplaceArtifact,
    context: MarketplaceTransactionContext,
  ): Promise<MarketplaceRelease> {
    return this.#runTransaction(context, async (client) => {
      const entry = await client.query<{ id: string; package_key: string; package_type: string; owner_user_id: string }>(`
        SELECT id::TEXT, package_key, package_type, owner_user_id::TEXT
        FROM package_marketplace_entries WHERE slug = $1 FOR UPDATE
      `, [slug]);
      const item = entry.rows[0];
      if (!item || item.owner_user_id !== actor.user_id) throw new MarketplaceNotFoundError();
      if (item.package_key !== manifest.key || item.package_type !== manifest.type) {
        throw new MarketplaceConflictError('The release manifest does not match its Marketplace package.');
      }
      const result = await client.query<MarketplaceReleaseRow>(`
        INSERT INTO package_marketplace_releases (
          package_marketplace_entry_id, version, source_provider, artifact_object_key,
          artifact_sha256, artifact_size, manifest, host_api, submitted_by_user_id
        ) VALUES ($1::BIGINT, $2, 'upload', $3, $4, $5, $6::JSONB, $7, $8::BIGINT)
        RETURNING id::TEXT, package_marketplace_entry_id::TEXT AS package_id, version,
                  source_provider, artifact_sha256, artifact_size, manifest, status,
                  review_note, submitted_at::TEXT, reviewed_at::TEXT
      `, [item.id, manifest.version, artifact.object_key, artifact.sha256, artifact.size, JSON.stringify(manifest), manifest.hostApi, actor.user_id]);
      const release = result.rows[0];
      if (!release) throw new Error('Marketplace release creation returned no row.');
      for (const dependency of manifest.dependencies) {
        await client.query(`
          INSERT INTO package_marketplace_release_dependencies (
            package_marketplace_release_id, dependency_package_key, version_requirement
          ) VALUES ($1::BIGINT, $2, $3)
        `, [release.id, dependency.key, dependency.version]);
      }
      await client.query(`UPDATE package_marketplace_entries
        SET status = CASE WHEN status = 'published' THEN status ELSE 'pending_review' END
        WHERE id = $1::BIGINT`, [item.id]);
      return mapRelease(release);
    });
  }

  review(
    actor: MarketplaceActor,
    releaseId: string,
    decision: 'approved' | 'rejected',
    note: string,
    context: MarketplaceTransactionContext,
  ): Promise<MarketplaceRelease> {
    return this.#runTransaction(context, async (client) => {
      const result = await client.query<MarketplaceReleaseRow>(`
        UPDATE package_marketplace_releases
        SET status = $2, reviewed_by_user_id = $3::BIGINT, review_note = NULLIF($4, ''), reviewed_at = NOW()
        WHERE id = $1::BIGINT AND status = 'submitted'
        RETURNING id::TEXT, package_marketplace_entry_id::TEXT AS package_id, version,
                  source_provider, artifact_sha256, artifact_size, manifest, status,
                  review_note, submitted_at::TEXT, reviewed_at::TEXT
      `, [releaseId, decision, actor.user_id, note]);
      const release = result.rows[0];
      if (!release) throw new MarketplaceConflictError('The release is no longer awaiting review.');
      await client.query(`UPDATE package_marketplace_entries AS entry
        SET status = CASE
          WHEN $2 = 'approved' THEN 'published'
          WHEN EXISTS (
            SELECT 1 FROM package_marketplace_releases AS prior
            WHERE prior.package_marketplace_entry_id = entry.id AND prior.status = 'approved'
          ) THEN 'published'
          ELSE 'rejected'
        END
        WHERE id = $1::BIGINT`, [release.package_id, decision]);
      return mapRelease(release);
    });
  }

}

async function list(client: MarketplaceDatabaseClient, query: MarketplaceQuery): Promise<MarketplacePage> {
  const search = escapeLike(query.search ?? '');
  const parameters = [query.type ?? null, query.status ?? null, query.owner_user_id ?? null, search];
  const where = `($1::TEXT IS NULL OR entry.package_type = $1)
    AND ($2::TEXT IS NULL OR entry.status = $2)
    AND ($3::BIGINT IS NULL OR entry.owner_user_id = $3)
    AND ($4 = '' OR LOWER(entry.name) LIKE '%' || LOWER($4) || '%' ESCAPE E'\\\\'
      OR LOWER(entry.summary) LIKE '%' || LOWER($4) || '%' ESCAPE E'\\\\')`;
  const count = await client.query<{ total: string }>(`
    SELECT COUNT(*)::TEXT AS total FROM package_marketplace_entries AS entry WHERE ${where}
  `, parameters);
  const result = await client.query<MarketplacePackageRow>(`${packageSelect}
    WHERE ${where}
    ORDER BY entry.updated_at DESC, entry.id DESC
    LIMIT $5 OFFSET $6
  `, [...parameters, query.limit, query.offset]);
  const total = Number(count.rows[0]?.total ?? NaN);
  if (!Number.isSafeInteger(total) || total < 0) throw new Error('Marketplace count is invalid.');
  return { items: result.rows.map(mapPackage), page: { limit: query.limit, offset: query.offset, total } };
}

const packageSelect = `
  SELECT entry.id::TEXT, entry.package_key, entry.slug, entry.package_type,
         entry.owner_user_id::TEXT, owner.display_name AS owner_name,
         entry.name, entry.summary, entry.description, entry.status,
         approved.id::TEXT AS latest_release_id,
         approved.version AS latest_version,
         pending.id::TEXT AS review_release_id,
         pending.version AS review_release_version,
         entry.updated_at::TEXT
  FROM package_marketplace_entries AS entry
  JOIN users AS owner ON owner.id = entry.owner_user_id
  LEFT JOIN LATERAL (
    SELECT release.id, release.version
    FROM package_marketplace_releases AS release
    WHERE release.package_marketplace_entry_id = entry.id AND release.status = 'approved'
    ORDER BY release.reviewed_at DESC, release.id DESC LIMIT 1
  ) AS approved ON TRUE
  LEFT JOIN LATERAL (
    SELECT release.id, release.version
    FROM package_marketplace_releases AS release
    WHERE release.package_marketplace_entry_id = entry.id AND release.status = 'submitted'
    ORDER BY release.submitted_at DESC, release.id DESC LIMIT 1
  ) AS pending ON TRUE`;

function mapPackage(row: MarketplacePackageRow): MarketplacePackage {
  return {
    id: row.id, package_key: row.package_key, slug: row.slug, package_type: row.package_type,
    owner_user_id: row.owner_user_id, owner_name: row.owner_name, name: row.name,
    summary: row.summary, description: row.description, status: row.status,
    ...(row.latest_version ? { latest_version: row.latest_version } : {}),
    ...(row.latest_release_id ? { latest_release_id: row.latest_release_id } : {}),
    ...(row.review_release_id ? { review_release_id: row.review_release_id } : {}),
    ...(row.review_release_version ? { review_release_version: row.review_release_version } : {}),
    updated_at: row.updated_at,
  };
}

function mapRelease(row: MarketplaceReleaseRow): MarketplaceRelease {
  return {
    id: row.id, package_id: row.package_id, version: row.version,
    source_provider: row.source_provider, artifact_sha256: row.artifact_sha256,
    artifact_size: Number(row.artifact_size), manifest: row.manifest, status: row.status,
    ...(row.review_note ? { review_note: row.review_note } : {}), submitted_at: row.submitted_at,
    ...(row.reviewed_at ? { reviewed_at: row.reviewed_at } : {}),
  };
}

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/gu, (character) => `\\${character}`);
}

type MarketplacePackageRow = Omit<MarketplacePackage, 'latest_version' | 'latest_release_id' | 'review_release_id' | 'review_release_version'> & {
  latest_version: string | null;
  latest_release_id: string | null;
  review_release_id: string | null;
  review_release_version: string | null;
};
type MarketplaceReleaseRow = Omit<MarketplaceRelease, 'artifact_size' | 'review_note' | 'reviewed_at'> & {
  artifact_size: string; review_note: string | null; reviewed_at: string | null;
};
