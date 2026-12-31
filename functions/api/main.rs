//! The only server code of the app: sync and account deletion.
//!
//! A daily schedule runs it without a user, to forget deleted accounts.
//!
//! Execute access must be `users`: Appwrite then sets `x-appwrite-user-id` from the session,
//! and every query is scoped to that id. A client cannot choose it.
//!
//! Variables: `DATABASE_URL` (secret), the connection string of the PostgreSQL database.

mod db;
mod routes;
mod store;

#[cfg(test)]
mod tests;

use openruntimes::{Context, Response};
use std::sync::LazyLock;
use tokio::runtime::Runtime;

/// One async runtime for the life of the instance, so that pooled connections survive between
/// executions. Its worker thread also notices connections the server closed while idle.
static RUNTIME: LazyLock<std::io::Result<Runtime>> = LazyLock::new(|| {
    tokio::runtime::Builder::new_multi_thread()
        .worker_threads(1)
        .enable_all()
        .build()
});

pub fn main(context: Context) -> Response {
    let header = |name: &str| context.req.headers.get(name).cloned().unwrap_or_default();
    let user = header("x-appwrite-user-id");
    let result = RUNTIME
        .as_ref()
        .map_err(|error| routes::Failure::internal(error.to_string()))
        .and_then(|runtime| {
            runtime.block_on(routes::handle(routes::Request {
                user: &user,
                method: &context.req.method,
                path: &context.req.path,
                body: &context.req.body_text(),
                trigger: &header("x-appwrite-trigger"),
                api_key: &header("x-appwrite-key"),
            }))
        });
    match result {
        Ok(body) => context.res.json(body, Some(200), None),
        Err(failure) => {
            // Only the technical reason: no user id and no content in the logs.
            if let Some(detail) = &failure.detail {
                context.error(format!("{}: {detail}", context.req.path));
            }
            context.res.json(
                serde_json::json!({ "error": failure.code }),
                Some(failure.status),
                None,
            )
        }
    }
}
