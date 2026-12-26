//! SQL for the version history. Every query is scoped to the signed-in user.

use serde::{Deserialize, Serialize};
use tokio_postgres::types::{ToSql, Type};
use tokio_postgres::{Client, Row};

pub const MAX_PUSH: usize = 100;
/// `MAX_NOTE_LENGTH` in `packages/core` counts characters; four bytes each is the worst case,
/// and JSON escaping of the note body adds some more.
pub const MAX_CONTENT_BYTES: usize = 700_000;
const PAGE_ROWS: i64 = 100;
/// Keeps a response small enough for a synchronous function execution.
const PAGE_BYTES: usize = 1_000_000;
const MAX_ID_BYTES: usize = 64;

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
    let transaction = client.transaction().await?;
    // One writer per owner at a time: `seq` then becomes visible in order.
    transaction
        .query_typed(
            "SELECT pg_advisory_xact_lock(hashtextextended($1, 0))",
            &[(&owner, Type::TEXT)],
        )
        .await?;
    for v in versions {
        transaction
            .query_typed(
                "INSERT INTO versions (owner_id, id, document_id, kind, parent_id, \
                 merge_parent_id, content, deleted, device_id, created_at) \
                 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) \
                 ON CONFLICT (owner_id, id) DO NOTHING",
                &[
                    (&owner, Type::TEXT),
                    (&v.id, Type::TEXT),
                    (&v.document_id, Type::TEXT),
                    (&v.kind, Type::TEXT),
                    (&v.parent_id as &(dyn ToSql + Sync), Type::TEXT),
                    (&v.merge_parent_id, Type::TEXT),
                    (&v.content, Type::TEXT),
                    (&v.deleted, Type::BOOL),
                    (&v.device_id, Type::TEXT),
                    (&v.created_at, Type::INT8),
                ],
            )
            .await?;
    }
    transaction.commit().await?;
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

/// The next versions after `cursor`, oldest first.
pub async fn pull(client: &Client, owner: &str, cursor: i64) -> Result<Page, Error> {
    let rows = client
        .query_typed(
            "SELECT * FROM versions WHERE owner_id = $1 AND seq > $2 ORDER BY seq LIMIT $3",
            &[
                (&owner, Type::TEXT),
                (&cursor, Type::INT8),
                // One extra row tells whether another page exists.
                (&(PAGE_ROWS + 1), Type::INT8),
            ],
        )
        .await?;
    let mut page = Page {
        versions: Vec::new(),
        cursor,
        more: false,
    };
    let mut bytes = 0;
    for row in &rows {
        let version = to_version(row);
        bytes += version.content.len();
        let full = page.versions.len() as i64 == PAGE_ROWS
            || (bytes > PAGE_BYTES && !page.versions.is_empty());
        if full {
            page.more = true;
            break;
        }
        page.cursor = row.get("seq");
        page.versions.push(version);
    }
    Ok(page)
}

pub async fn delete_owner(client: &Client, owner: &str) -> Result<(), Error> {
    client
        .query_typed(
            "DELETE FROM versions WHERE owner_id = $1",
            &[(&owner, Type::TEXT)],
        )
        .await?;
    Ok(())
}
