//! Maps a request to the store. Errors are fixed codes, never database messages.

use crate::db;
use crate::store::{self, Error, Version};
use appwrite::{client::Client as Appwrite, services::users::Users};
use serde::Deserialize;
use serde_json::{json, Value};
use std::env;

pub struct Request<'a> {
    pub user: &'a str,
    pub method: &'a str,
    pub path: &'a str,
    pub body: &'a str,
    /// How Appwrite started the execution: `http` or `schedule`.
    pub trigger: &'a str,
    /// Short lived key with the function's scopes, set by Appwrite.
    pub api_key: &'a str,
}

#[derive(Debug)]
pub struct Failure {
    pub status: u16,
    pub code: &'static str,
    pub detail: Option<String>,
}

impl Failure {
    fn client(status: u16, code: &'static str) -> Self {
        Failure {
            status,
            code,
            detail: None,
        }
    }

    pub fn internal(detail: String) -> Self {
        Failure {
            status: 500,
            code: "internal",
            detail: Some(detail),
        }
    }
}

impl From<tokio_postgres::Error> for Failure {
    fn from(error: tokio_postgres::Error) -> Self {
        Failure::internal(error.to_string())
    }
}

impl From<Error> for Failure {
    fn from(error: Error) -> Self {
        match error {
            Error::Invalid(code) => Failure::client(400, code),
            Error::Database(error) => Failure::internal(error.to_string()),
        }
    }
}

#[derive(Deserialize)]
struct PushBody {
    versions: Vec<Version>,
}

#[derive(Deserialize)]
struct PullBody {
    cursor: i64,
}

fn parse<'a, T: Deserialize<'a>>(body: &'a str) -> Result<T, Failure> {
    serde_json::from_str(body).map_err(|_| Failure::client(400, "bad_json"))
}

pub async fn handle(request: Request<'_>) -> Result<Value, Failure> {
    // Deploys and monitoring call it without a user. It says nothing about anyone's data.
    if request.path == "/health" {
        let database = database().await?;
        database.simple_query("SELECT 1").await?;
        db::release(database);
        return Ok(json!({ "ok": true }));
    }
    // The daily run set in scripts/appwrite-deploy.ts. It only removes what has expired, so it
    // would be harmless even if somebody else could start it.
    if request.user.is_empty() && request.trigger == "schedule" {
        let database = database().await?;
        store::forget_deleted(&database).await?;
        db::release(database);
        return Ok(json!({ "ok": true }));
    }
    if request.user.is_empty() {
        return Err(Failure::client(401, "not_signed_in"));
    }
    if request.method != "POST" {
        return Err(Failure::client(405, "use_post"));
    }
    if !matches!(
        request.path,
        "/sync/push" | "/sync/pull" | "/account/delete"
    ) {
        return Err(Failure::client(404, "unknown_path"));
    }
    let mut database = database().await?;
    let answer = match request.path {
        "/sync/push" => {
            let body: PushBody = parse(request.body)?;
            store::push(&mut database, request.user, &body.versions).await?;
            json!({ "accepted": body.versions.len() })
        }
        "/sync/pull" => {
            let body: PullBody = parse(request.body)?;
            let page = store::pull(&database, request.user, body.cursor).await?;
            serde_json::to_value(page).map_err(|error| Failure::internal(error.to_string()))?
        }
        _ => {
            store::delete_owner(&mut database, request.user).await?;
            // The account goes last, so that a failed run can simply be repeated.
            delete_account(request.user, request.api_key).await?;
            json!({ "deleted": true })
        }
    };
    db::release(database);
    Ok(answer)
}

async fn database() -> Result<tokio_postgres::Client, Failure> {
    let url = env::var("DATABASE_URL")
        .map_err(|_| Failure::internal("DATABASE_URL is not set".into()))?;
    db::acquire(&url).await.map_err(Failure::internal)
}

async fn delete_account(user: &str, api_key: &str) -> Result<(), Failure> {
    let client = Appwrite::new()
        .set_endpoint(env::var("APPWRITE_FUNCTION_API_ENDPOINT").unwrap_or_default())
        .set_project(env::var("APPWRITE_FUNCTION_PROJECT_ID").unwrap_or_default())
        .set_key(api_key);
    Users::new(&client)
        .delete(user)
        .await
        .map_err(|error| Failure::internal(error.to_string()))
}
