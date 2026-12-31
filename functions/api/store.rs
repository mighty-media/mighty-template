//! SQL for the version history. Every query is scoped to the signed-in user.

use serde::{Deserialize, Serialize};
use tokio_postgres::types::Type;
use tokio_postgres::{Client, Row, Transaction};

pub const MAX_PUSH: usize = 100;
/// Room for long user texts (100,000 characters of four bytes plus JSON escaping), while a row
/// stays small enough for one function execution.
pub const MAX_CONTENT_BYTES: usize = 700_000;
const PAGE_ROWS: i64 = 100;
/// Keeps a response small enough for a synchronous function execution.
const PAGE_BYTES: i64 = 1_000_000;
const MAX_ID_BYTES: usize = 64;
/// How long a deleted account refuses pushes: longer than any request can still be on its way.
/// Not for ever, so that an account whose deletion failed half way can sync again.
const REFUSE_DELETED: &str = "interval '1 day'";

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Version {
    pub id: String,
    pub document_id: String,
    pub kind: String,
    pub parent_id: Option<String>,
    pub merge_parent_id: Option<String>,
    pub owner_id: String,
    pub content: String,
    pub deleted: bool,
    pub device_id: String,
    pub created_at: i64,
}

#[derive(Debug, Serialize)]
pub struct Page {
    pub versions: Vec<Version>,
    pub cursor: i64,
    pub more: bool,
}

#[derive(Debug)]
pub enum Error {
    /// The request is wrong; repeating it cannot help.
    Invalid(&'static str),
    Database(tokio_postgres::Error),
}

impl From<tokio_postgres::Error> for Error {
    fn from(error: tokio_postgres::Error) -> Self {
        Error::Database(error)
    }
}

fn check(owner: &str, version: &Version) -> Result<(), Error> {
    if version.owner_id != owner {
        return Err(Error::Invalid("owner_mismatch"));
    }
    let ids = [&version.id, &version.document_id, &version.device_id];
    if ids.iter().any(|id| id.is_empty()) || version.kind.is_empty() {
        return Err(Error::Invalid("missing_field"));
    }
    let too_long = ids
        .into_iter()
        .chain([&version.kind])
        .chain(version.parent_id.iter())
        .chain(version.merge_parent_id.iter())
        .any(|value| value.len() > MAX_ID_BYTES);
    if too_long || version.content.len() > MAX_CONTENT_BYTES {
        return Err(Error::Invalid("too_large"));
    }
    Ok(())
}

/// Stores versions. Known ids are ignored, so a client can always repeat a push.
///
/// Statements are unnamed (`query_typed`) so that they work behind a transaction mode pooler.
pub async fn push(client: &mut Client, owner: &str, versions: &[Version]) -> Result<(), Error> {
    if versions.len() > MAX_PUSH {
        return Err(Error::Invalid("too_many"));
    }
    for version in versions {
        check(owner, version)?;
    }
    if versions.is_empty() {
        return Ok(());
    }
    let transaction = client.transaction().await?;
    lock(&transaction, owner).await?;
    insert(&transaction, owner, versions).await?;
    transaction.commit().await?;
    Ok(())
}

/// One writer per owner at a time, until the transaction ends: `seq` then becomes visible in
/// order, and a deletion cannot run between the check and the insert of a push.
async fn lock(transaction: &Transaction<'_>, owner: &str) -> Result<(), Error> {
    transaction
        .query_typed(
            "SELECT pg_advisory_xact_lock(hashtextextended($1, 0))",
            &[(&owner, Type::TEXT)],
        )
        .await?;
    Ok(())
}

/// The whole batch in one statement: one round trip instead of one per version. Arrays per
/// column are a little harder to read than a loop, and worth it for up to 100 rows. The same
/// statement refuses a deleted account: it runs after the lock, so it sees a finished deletion.
async fn insert(
    transaction: &Transaction<'_>,
    owner: &str,
    versions: &[Version],
) -> Result<(), Error> {
    fn column<'a, T>(versions: &'a [Version], field: impl Fn(&'a Version) -> T) -> Vec<T> {
        versions.iter().map(field).collect()
    }
    let statement = format!(
        "WITH gone AS ( \
           SELECT EXISTS (SELECT 1 FROM deleted_owners \
             WHERE owner_hash = sha256(convert_to($1, 'UTF8')) \
             AND deleted_at > now() - {REFUSE_DELETED}) AS gone \
         ), inserted AS ( \
           INSERT INTO versions (owner_id, id, document_id, kind, parent_id, \
             merge_parent_id, content, deleted, device_id, created_at) \
           SELECT $1, batch.* FROM unnest($2::text[], $3::text[], $4::text[], $5::text[], \
             $6::text[], $7::text[], $8::bool[], $9::text[], $10::int8[]) AS batch, gone \
           WHERE NOT gone.gone \
           ON CONFLICT (owner_id, id) DO NOTHING \
         ) SELECT gone FROM gone"
    );
    let row = transaction
        .query_typed(
            &statement,
            &[
                (&owner, Type::TEXT),
                (&column(versions, |v| v.id.as_str()), Type::TEXT_ARRAY),
                (
                    &column(versions, |v| v.document_id.as_str()),
                    Type::TEXT_ARRAY,
                ),
                (&column(versions, |v| v.kind.as_str()), Type::TEXT_ARRAY),
                (
                    &column(versions, |v| v.parent_id.as_deref()),
                    Type::TEXT_ARRAY,
                ),
                (
                    &column(versions, |v| v.merge_parent_id.as_deref()),
                    Type::TEXT_ARRAY,
                ),
                (&column(versions, |v| v.content.as_str()), Type::TEXT_ARRAY),
                (&column(versions, |v| v.deleted), Type::BOOL_ARRAY),
                (
                    &column(versions, |v| v.device_id.as_str()),
                    Type::TEXT_ARRAY,
                ),
                (&column(versions, |v| v.created_at), Type::INT8_ARRAY),
            ],
        )
        .await?;
    if row.first().is_some_and(|row| row.get("gone")) {
        return Err(Error::Invalid("account_deleted"));
    }
    Ok(())
}

fn to_version(row: &Row) -> Version {
    Version {
        id: row.get("id"),
        document_id: row.get("document_id"),
        kind: row.get("kind"),
        parent_id: row.get("parent_id"),
        merge_parent_id: row.get("merge_parent_id"),
        owner_id: row.get("owner_id"),
        content: row.get("content"),
        deleted: row.get("deleted"),
        device_id: row.get("device_id"),
        created_at: row.get("created_at"),
    }
}

/// The next versions after `cursor`, oldest first. The page is cut inside the database, so that
/// rows that do not fit are never sent over the network.
pub async fn pull(client: &Client, owner: &str, cursor: i64) -> Result<Page, Error> {
    let rows = client
        .query_typed(
            "SELECT * FROM ( \
               SELECT *, row_number() OVER page AS page_row, \
                 sum(octet_length(content)) OVER page AS page_bytes, \
                 count(*) OVER () AS candidates \
               FROM (SELECT * FROM versions WHERE owner_id = $1 AND seq > $2 \
                     ORDER BY seq LIMIT $3) AS next \
               WINDOW page AS (ORDER BY seq) \
             ) AS sized \
             WHERE page_row = 1 OR (page_row <= $4 AND page_bytes <= $5) \
             ORDER BY seq",
            &[
                (&owner, Type::TEXT),
                (&cursor, Type::INT8),
                // One extra row tells whether another page exists.
                (&(PAGE_ROWS + 1), Type::INT8),
                (&PAGE_ROWS, Type::INT8),
                (&PAGE_BYTES, Type::INT8),
            ],
        )
        .await?;
    let candidates: i64 = rows.first().map_or(0, |row| row.get("candidates"));
    Ok(Page {
        cursor: rows.last().map_or(cursor, |row| row.get("seq")),
        more: candidates > rows.len() as i64,
        versions: rows.iter().map(to_version).collect(),
    })
}

/// Removes the history and, in the same transaction, makes later pushes of this account fail:
/// a push may still be on its way while the account itself is being deleted.
pub async fn delete_owner(client: &mut Client, owner: &str) -> Result<(), Error> {
    let transaction = client.transaction().await?;
    lock(&transaction, owner).await?;
    transaction
        .query_typed(
            "DELETE FROM versions WHERE owner_id = $1",
            &[(&owner, Type::TEXT)],
        )
        .await?;
    let statement = "INSERT INTO deleted_owners (owner_hash) \
         VALUES (sha256(convert_to($1, 'UTF8'))) \
         ON CONFLICT (owner_hash) DO UPDATE SET deleted_at = now()";
    transaction
        .query_typed(statement, &[(&owner, Type::TEXT)])
        .await?;
    transaction.commit().await?;
    Ok(())
}

/// Drops the hashes of deleted accounts that no longer refuse anything.
pub async fn forget_deleted(client: &Client) -> Result<(), Error> {
    let statement =
        format!("DELETE FROM deleted_owners WHERE deleted_at <= now() - {REFUSE_DELETED}");
    client.query_typed(&statement, &[]).await?;
    Ok(())
}
