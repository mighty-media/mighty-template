//! Runs against a real PostgreSQL: `TEST_DATABASE_URL=postgres://… cargo test`.

use crate::db;
use crate::routes::{handle, Request};
use crate::store::{self, Error, Version};
use serde_json::json;
use std::io::{BufRead, BufReader, Write};
use std::net::TcpListener;
use std::thread::{self, JoinHandle};

const MIGRATION: &str = include_str!("../../appwrite/migrations/0001_versions.sql");
const PUSH: &str = include_str!("../../appwrite/contract/push.json");
const PULL: &str = include_str!("../../appwrite/contract/pull.json");

fn version(owner: &str, id: &str, content: &str) -> Version {
    Version {
        id: id.into(),
        document_id: "d1".into(),
        kind: "profile".into(),
        parent_id: None,
        merge_parent_id: None,
        owner_id: owner.into(),
        content: content.into(),
        deleted: false,
        device_id: "dev".into(),
        created_at: 1,
    }
}

async fn send(
    method: &str,
    user: &str,
    path: &str,
    body: &str,
) -> Result<serde_json::Value, (u16, &'static str)> {
    handle(Request {
        user,
        method,
        path,
        body,
        api_key: "test-key",
    })
    .await
    .map_err(|failure| (failure.status, failure.code))
}

async fn call(
    user: &str,
    path: &str,
    body: &str,
) -> Result<serde_json::Value, (u16, &'static str)> {
    send("POST", user, path, body).await
}

/// Stands in for Appwrite for one request and returns that request's first line.
fn fake_appwrite(status: &'static str) -> JoinHandle<String> {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let address = listener.local_addr().unwrap();
    std::env::set_var(
        "APPWRITE_FUNCTION_API_ENDPOINT",
        format!("http://{address}/v1"),
    );
    thread::spawn(move || {
        let (stream, _) = listener.accept().unwrap();
        let mut reader = BufReader::new(stream);
        let mut request = String::new();
        reader.read_line(&mut request).unwrap();
        // The rest of the head is read, so that closing does not reset the connection.
        let mut line = String::new();
        while reader.read_line(&mut line).unwrap() > 2 {
            line.clear();
        }
        let answer = format!(
            "HTTP/1.1 {status}\r\ncontent-type: application/json\r\n\
             content-length: 2\r\nconnection: close\r\n\r\n{{}}"
        );
        reader.get_mut().write_all(answer.as_bytes()).unwrap();
        request
    })
}

async fn backend(client: &tokio_postgres::Client) -> i32 {
    client
        .query_one("SELECT pg_backend_pid()", &[])
        .await
        .unwrap()
        .get(0)
}

/// Five connections handed back: four stay for the next request, and one that the server has
/// closed in the meantime is never handed out as working.
async fn keeps_few_open_connections(url: &str) {
    let mut taken = Vec::new();
    for _ in 0..5 {
        taken.push(db::acquire(url).await.unwrap());
    }
    let mut before = Vec::new();
    for client in taken {
        before.push(backend(&client).await);
        db::release(client);
    }
    let mut again = Vec::new();
    let mut reused = 0;
    for _ in 0..5 {
        let client = db::acquire(url).await.unwrap();
        reused += usize::from(before.contains(&backend(&client).await));
        again.push(client);
    }
    assert_eq!(reused, 4);

    let observer = again.pop().unwrap();
    for client in again {
        let pid = backend(&client).await;
        db::release(client);
        observer
            .execute("SELECT pg_terminate_backend($1)", &[&pid])
            .await
            .unwrap();
    }
    // A connection whose end has not arrived yet fails once and is dropped, as in `handle`.
    loop {
        let client = db::acquire(url).await.unwrap();
        if client.simple_query("SELECT 1").await.is_ok() {
            break;
        }
    }
}

#[tokio::test]
async fn refuses_requests_before_touching_the_database() {
    assert_eq!(
        call("", "/sync/pull", "{}").await,
        Err((401, "not_signed_in"))
    );
    assert_eq!(call("u", "/nope", "{}").await, Err((404, "unknown_path")));
    assert_eq!(
        send("GET", "u", "/sync/pull", "{}").await,
        Err((405, "use_post"))
    );
    assert_eq!(
        db::connect("not a url").await.err().as_deref(),
        Some("DATABASE_URL is not valid")
    );
}

/// One test, because it owns the schema and the `DATABASE_URL` of the process.
#[tokio::test]
async fn stores_versions_per_owner() {
    let Ok(url) = std::env::var("TEST_DATABASE_URL") else {
        // CI must never skip this silently.
        assert!(
            std::env::var("CI").is_err(),
            "TEST_DATABASE_URL is required in CI"
        );
        eprintln!("skipped: set TEST_DATABASE_URL to test against PostgreSQL");
        return;
    };
    std::env::set_var("DATABASE_URL", &url);
    let mut client = db::connect(&url).await.expect("database");
    client
        .batch_execute("DROP TABLE IF EXISTS versions")
        .await
        .unwrap();
    client.batch_execute(MIGRATION).await.unwrap();
    client.batch_execute(MIGRATION).await.unwrap();

    assert_eq!(call("", "/health", "").await, Ok(json!({ "ok": true })));

    // The same request and answer that the client tests use.
    call("user-1", "/sync/push", PUSH).await.unwrap();
    call("user-1", "/sync/push", PUSH).await.unwrap();
    let pulled = call("user-1", "/sync/pull", r#"{"cursor":0}"#)
        .await
        .unwrap();
    let mut expected: serde_json::Value = serde_json::from_str(PULL).unwrap();
    expected["cursor"] = pulled["cursor"].clone();
    assert_eq!(pulled, expected);

    // Nobody reads or writes for someone else.
    let other = store::pull(&client, "user-2", 0).await.unwrap();
    assert!(other.versions.is_empty());
    assert!(matches!(
        store::push(&mut client, "user-2", &[version("user-1", "x", "")]).await,
        Err(Error::Invalid("owner_mismatch"))
    ));
    assert_eq!(
        call("user-2", "/sync/push", PUSH).await,
        Err((400, "owner_mismatch"))
    );

    // Paging by row count and by size.
    let many: Vec<_> = (0..100)
        .map(|n| version("pager", &format!("v{n:03}"), "a"))
        .collect();
    store::push(&mut client, "pager", &many).await.unwrap();
    store::push(&mut client, "pager", &[version("pager", "v100", "a")])
        .await
        .unwrap();
    let first = store::pull(&client, "pager", 0).await.unwrap();
    assert_eq!((first.versions.len(), first.more), (100, true));
    let second = store::pull(&client, "pager", first.cursor).await.unwrap();
    assert_eq!((second.versions.len(), second.more), (1, false));

    let big = "b".repeat(600_000);
    let large = [version("big", "1", &big), version("big", "2", &big)];
    store::push(&mut client, "big", &large).await.unwrap();
    let page = store::pull(&client, "big", 0).await.unwrap();
    assert_eq!((page.versions.len(), page.more), (1, true));
    let rest = store::pull(&client, "big", page.cursor).await.unwrap();
    assert_eq!((rest.versions[0].id.as_str(), rest.more), ("2", false));

    // Optional parents survive the batch insert.
    let mut child = version("tree", "child", "c");
    child.parent_id = Some("parent".into());
    store::push(
        &mut client,
        "tree",
        &[version("tree", "parent", "p"), child],
    )
    .await
    .unwrap();
    store::push(&mut client, "tree", &[]).await.unwrap();
    let tree = store::pull(&client, "tree", 0).await.unwrap().versions;
    let parents: Vec<_> = tree.iter().map(|v| v.parent_id.as_deref()).collect();
    assert_eq!(parents, [None, Some("parent")]);

    let huge = version("big", "3", &"c".repeat(store::MAX_CONTENT_BYTES + 1));
    assert!(matches!(
        store::push(&mut client, "big", &[huge]).await,
        Err(Error::Invalid("too_large"))
    ));

    store::delete_owner(&client, "pager").await.unwrap();
    assert!(store::pull(&client, "pager", 0)
        .await
        .unwrap()
        .versions
        .is_empty());

    for path in ["/sync/push", "/sync/pull"] {
        assert_eq!(call("user-1", path, "{").await, Err((400, "bad_json")));
    }

    // The history goes first and the account last, and a failed account call is reported.
    let appwrite = fake_appwrite("204 No Content");
    assert_eq!(
        call("user-1", "/account/delete", "").await,
        Ok(json!({ "deleted": true }))
    );
    assert!(appwrite
        .join()
        .unwrap()
        .starts_with("DELETE /v1/users/user-1 "));
    assert!(store::pull(&client, "user-1", 0)
        .await
        .unwrap()
        .versions
        .is_empty());
    let appwrite = fake_appwrite("500 Internal Server Error");
    assert_eq!(
        call("user-1", "/account/delete", "").await,
        Err((500, "internal"))
    );
    appwrite.join().unwrap();

    keeps_few_open_connections(&url).await;

    // A database error reaches the caller as a code, never as its message.
    client.batch_execute("DROP TABLE versions").await.unwrap();
    assert_eq!(
        call("user-1", "/sync/pull", r#"{"cursor":0}"#).await,
        Err((500, "internal"))
    );
    assert_eq!(
        call("user-1", "/account/delete", "").await,
        Err((500, "internal"))
    );
    std::env::remove_var("DATABASE_URL");
    assert_eq!(call("", "/health", "").await, Err((500, "internal")));
}
