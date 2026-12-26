//! Deletes the calling user's rows and then the account itself.
//!
//! This has to run on the server: a client may delete its own rows but not its own account.
//! Execute access must be `users`, so that Appwrite sets the user id header.

use appwrite::client::Client;
use appwrite::query::Query;
use appwrite::services::{tables_db::TablesDB, users::Users};
use openruntimes::{Context, Response};
use serde_json::json;
use std::env;

/// Must match `packages/data/src/appwrite.ts`.
const DATABASE_ID: &str = "app";
const VERSIONS_TABLE: &str = "versions";

pub fn main(context: Context) -> Response {
    // Set by Appwrite from the session. A client cannot choose it.
    let user_id = match context.req.headers.get("x-appwrite-user-id") {
        Some(id) if !id.is_empty() => id.clone(),
        _ => return reply(&context, 401, "Not signed in"),
    };
    if context.req.method != "POST" {
        return reply(&context, 405, "Use POST");
    }

    let client = Client::new()
        .set_endpoint(env::var("APPWRITE_FUNCTION_API_ENDPOINT").unwrap_or_default())
        .set_project(env::var("APPWRITE_FUNCTION_PROJECT_ID").unwrap_or_default())
        .set_key(
            context
                .req
                .headers
                .get("x-appwrite-key")
                .cloned()
                .unwrap_or_default(),
        );

    let result = tokio::runtime::Builder::new_current_thread()
        .enable_all()
        .build()
        .map_err(|error| error.to_string())
        .and_then(|runtime| runtime.block_on(delete_everything(&client, &user_id)));

    match result {
        Ok(()) => reply(&context, 200, "Deleted"),
        Err(error) => {
            // No user id and no content in the logs.
            context.error(format!("Account deletion failed: {error}"));
            reply(&context, 500, "Deletion failed, please try again")
        }
    }
}

/// The account goes last, so that a failed run can simply be repeated.
async fn delete_everything(client: &Client, user_id: &str) -> Result<(), String> {
    let tables = TablesDB::new(client);
    let own_rows = || Some(vec![Query::equal("ownerId", user_id).to_string()]);
    loop {
        let deleted = tables
            .delete_rows(DATABASE_ID, VERSIONS_TABLE, own_rows(), None)
            .await
            .map_err(|error| error.to_string())?;
        if deleted.total == 0 {
            break;
        }
    }
    Users::new(client)
        .delete(user_id)
        .await
        .map_err(|error| error.to_string())
}

fn reply(context: &Context, status: u16, message: &str) -> Response {
    context
        .res
        .json(json!({ "message": message }), Some(status), None)
}
