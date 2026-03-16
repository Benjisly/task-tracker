const path = require("path");
const sqlite3 = require("sqlite3").verbose();

const dbPath = path.join(__dirname, "tasks.db");
const db = new sqlite3.Database(dbPath, (error) => {
  if (error) {
    console.error("Failed to connect to SQLite database:", error.message);
  }
});

db.serialize(() => {
  db.run("PRAGMA foreign_keys = ON");

  db.run(
    `
      CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'user'
      )
    `,
    (usersError) => {
      if (usersError) {
        console.error("Failed to create users table:", usersError.message);
      }
    }
  );

  db.run(
    `
      CREATE TABLE IF NOT EXISTS applications (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER,
        company_name TEXT NOT NULL,
        job_title TEXT NOT NULL,
        application_status TEXT NOT NULL DEFAULT 'Applied',
        date_applied TEXT,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      )
    `,
    (applicationsError) => {
      if (applicationsError) {
        console.error("Failed to create applications table:", applicationsError.message);
        return;
      }

      db.all("PRAGMA table_info(applications)", [], (pragmaError, columns) => {
        if (pragmaError) {
          console.error("Failed to inspect applications table:", pragmaError.message);
          return;
        }

        const hasUserId = columns.some((column) => column.name === "user_id");
        if (!hasUserId) {
          db.run("ALTER TABLE applications ADD COLUMN user_id INTEGER", (alterError) => {
            if (alterError) {
              console.error("Failed to add user_id column:", alterError.message);
            }
          });
        }
      });
    }
  );
});

module.exports = db;
