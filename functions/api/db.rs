use std::sync::Mutex;
use tokio_postgres::{Client, Config};
use tokio_postgres_rustls::MakeRustlsConnect;

/// Connections kept for the next execution of a warm instance. A TLS handshake and password
/// exchange cost far more than the queries of a sync request.
pub(crate) static IDLE: Mutex<Vec<Client>> = Mutex::new(Vec::new());
/// Enough for the requests one instance serves at once; more would only occupy the database.
const MAX_IDLE: usize = 4;

/// An idle connection that is still open, or a new one.
pub async fn acquire(url: &str) -> Result<Client, String> {
    loop {
        let idle = IDLE.lock().expect("pool lock poisoned").pop();
        match idle {
            Some(client) if !client.is_closed() => return Ok(client),
            Some(_) => continue,
            None => return connect(url).await,
        }
    }
}

/// Hands a connection back after a successful request. After an error it is dropped instead:
/// a fresh connection is cheaper than reasoning about a broken one.
pub fn release(client: Client) {
    let mut idle = IDLE.lock().expect("pool lock poisoned");
    if idle.len() < MAX_IDLE && !client.is_closed() {
        idle.push(client);
    }
}

/// `sslmode` in the URL decides whether TLS is used: managed PostgreSQL says `require`,
/// a container in the same Docker network says `disable`.
pub async fn connect(url: &str) -> Result<Client, String> {
    let config: Config = url.parse().map_err(|_| "DATABASE_URL is not valid")?;
    let roots = rustls::RootCertStore {
        roots: webpki_roots::TLS_SERVER_ROOTS.to_vec(),
    };
    let tls = rustls::ClientConfig::builder_with_provider(std::sync::Arc::new(
        rustls::crypto::aws_lc_rs::default_provider(),
    ))
    .with_safe_default_protocol_versions()
    .map_err(|error| error.to_string())?
    .with_root_certificates(roots)
    .with_no_client_auth();
    let (client, connection) = config
        .connect(MakeRustlsConnect::new(tls))
        .await
        .map_err(|error| error.to_string())?;
    // Ends on its own when the client is dropped or the server closes the connection.
    tokio::spawn(connection);
    Ok(client)
}
