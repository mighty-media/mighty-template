use tokio_postgres::{Client, Config};
use tokio_postgres_rustls::MakeRustlsConnect;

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
    // Ends on its own when the client is dropped at the end of the request.
    tokio::spawn(connection);
    Ok(client)
}
