//! The native side of the `SqlDriver` interface in `packages/data`.

use std::path::Path;
use std::sync::Mutex;

use rusqlite::{limits::Limit, params_from_iter, types::Value as Sql, types::ValueRef, Connection};
use serde::Deserialize;
use serde_json::{Map, Number, Value};
use tauri::State;

/// One connection behind a mutex: batches are atomic and never interleave.
pub struct Database(Mutex<Connection>);

#[derive(Deserialize)]
pub struct Statement {
    sql: String,
    params: Vec<Value>,
}

impl Database {
    pub fn open(path: &Path) -> rusqlite::Result<Self> {
        Self::configure(Connection::open(path)?)
    }

    fn configure(connection: Connection) -> rusqlite::Result<Self> {
        // The statements come from the web view. Without ATTACH they cannot reach other files.
        connection.set_limit(Limit::SQLITE_LIMIT_ATTACHED, 0)?;
        connection.pragma_update(None, "journal_mode", "WAL")?;
        Ok(Self(Mutex::new(connection)))
    }

    fn query(&self, sql: &str, params: &[Value]) -> rusqlite::Result<Vec<Map<String, Value>>> {
        let connection = self.0.lock().expect("database lock poisoned");
        let mut statement = connection.prepare(sql)?;
        let names: Vec<String> = statement
            .column_names()
            .iter()
            .map(|n| n.to_string())
            .collect();
        let mut rows = statement.query(params_from_iter(params.iter().map(to_sql)))?;
        let mut result = Vec::new();
        while let Some(row) = rows.next()? {
            let mut object = Map::new();
            for (index, name) in names.iter().enumerate() {
                object.insert(name.clone(), to_json(row.get_ref(index)?));
            }
            result.push(object);
        }
        Ok(result)
    }

    fn batch(&self, statements: &[Statement]) -> rusqlite::Result<()> {
        let mut connection = self.0.lock().expect("database lock poisoned");
        let transaction = connection.transaction()?;
        for Statement { sql, params } in statements {
            transaction
                .prepare(sql)?
                .execute(params_from_iter(params.iter().map(to_sql)))?;
        }
        transaction.commit()
    }
}

fn to_sql(value: &Value) -> Sql {
    match value {
        Value::Null => Sql::Null,
        Value::String(text) => Sql::Text(text.clone()),
        Value::Number(number) => number
            .as_i64()
            .map(Sql::Integer)
            .unwrap_or_else(|| Sql::Real(number.as_f64().unwrap_or_default())),
        Value::Bool(flag) => Sql::Integer((*flag).into()),
        other => Sql::Text(other.to_string()),
    }
}

fn to_json(value: ValueRef<'_>) -> Value {
    match value {
        ValueRef::Null | ValueRef::Blob(_) => Value::Null,
        ValueRef::Integer(number) => number.into(),
        ValueRef::Real(number) => Number::from_f64(number).map_or(Value::Null, Value::Number),
        ValueRef::Text(text) => Value::String(String::from_utf8_lossy(text).into_owned()),
    }
}

#[tauri::command]
pub fn db_query(
    database: State<'_, Database>,
    sql: String,
    params: Vec<Value>,
) -> Result<Vec<Map<String, Value>>, String> {
    database.query(&sql, &params).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn db_batch(database: State<'_, Database>, statements: Vec<Statement>) -> Result<(), String> {
    database.batch(&statements).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn database() -> Database {
        Database::configure(Connection::open_in_memory().unwrap()).unwrap()
    }

    fn statement(sql: &str, params: Vec<Value>) -> Statement {
        Statement {
            sql: sql.into(),
            params,
        }
    }

    #[test]
    fn a_failing_batch_writes_nothing() {
        let db = database();
        db.batch(&[statement(
            "CREATE TABLE t (id TEXT PRIMARY KEY, n INTEGER)",
            vec![],
        )])
        .unwrap();
        let insert = || statement("INSERT INTO t VALUES (?, ?)", vec![json!("a"), json!(1)]);
        assert!(db.batch(&[insert(), insert()]).is_err());
        assert!(db.query("SELECT * FROM t", &[]).unwrap().is_empty());
        db.batch(&[insert()]).unwrap();
        let rows = db
            .query("SELECT * FROM t WHERE id = ?", &[json!("a")])
            .unwrap();
        assert_eq!(Value::Object(rows[0].clone()), json!({ "id": "a", "n": 1 }));
    }

    #[test]
    fn attaching_other_files_is_refused() {
        assert!(database()
            .query("ATTACH DATABASE '/tmp/x' AS x", &[])
            .is_err());
    }
}
