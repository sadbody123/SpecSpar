package sqlitestore

import (
	"context"
	"database/sql"
	"errors"
	"io/fs"
	"net/url"
	"path/filepath"
	"sync"
	"testing"
	"testing/fstest"
)

func TestOpenAppliesMigrationsAndIsIdempotent(t *testing.T) {
	ctx := context.Background()
	path := filepath.Join(t.TempDir(), "data", "app.db")

	store, err := Open(ctx, path)
	if err != nil {
		t.Fatalf("Open returned error: %v", err)
	}
	status, err := store.Status(ctx)
	if err != nil {
		t.Fatalf("Status returned error: %v", err)
	}
	if status.SchemaVersion != 12 || status.JournalMode != "delete" || !status.ForeignKeys || status.ForeignKeyViolations != 0 || status.IntegrityCheck != "ok" {
		t.Fatalf("unexpected status: %#v", status)
	}
	if err := store.Close(); err != nil {
		t.Fatalf("Close returned error: %v", err)
	}

	store, err = Open(ctx, path)
	if err != nil {
		t.Fatalf("second Open returned error: %v", err)
	}
	defer store.Close()
	var count int
	if err := store.db.QueryRowContext(ctx, "SELECT COUNT(*) FROM schema_migrations").Scan(&count); err != nil {
		t.Fatalf("count schema migrations: %v", err)
	}
	if count != 12 {
		t.Fatalf("expected twelve applied migrations, got %d", count)
	}
}

func TestMigrationChecksumsAcceptHistoricalCRLFButNotChangedSQL(t *testing.T) {
	ctx := context.Background()
	path := filepath.Join(t.TempDir(), "portable.db")
	s, err := Open(ctx, path)
	if err != nil {
		t.Fatal(err)
	}
	migrations, err := loadMigrations(migrationFiles)
	if err != nil {
		t.Fatal(err)
	}
	for _, m := range migrations {
		if _, err = s.db.Exec("UPDATE schema_migrations SET checksum=? WHERE version=?", m.WindowsChecksum, m.Version); err != nil {
			t.Fatal(err)
		}
	}
	s.Close()
	s, err = Open(ctx, path)
	if err != nil {
		t.Fatal("historical CRLF backup not portable", err)
	}
	if _, err = s.db.Exec("UPDATE schema_migrations SET checksum='changed SQL' WHERE version=1"); err != nil {
		t.Fatal(err)
	}
	s.Close()
	if s, err = Open(ctx, path); err == nil {
		s.Close()
		t.Fatal("modified migration accepted")
	}
}

func TestDataSourceNameAppliesConnectionPragmas(t *testing.T) {
	path := filepath.Join(t.TempDir(), "app data", "app.db")
	parsed, err := url.Parse(dataSourceName(path))
	if err != nil {
		t.Fatalf("parse data source name: %v", err)
	}
	if parsed.Scheme != "file" {
		t.Fatalf("expected file scheme, got %s", parsed.Scheme)
	}
	if filepath.VolumeName(path) != "" && parsed.Path[0] != '/' {
		t.Fatalf("expected absolute Windows file URI path, got %s", parsed.Path)
	}
	pragmas := parsed.Query()["_pragma"]
	want := []string{
		"foreign_keys(1)",
		"busy_timeout(5000)",
		"journal_mode(DELETE)",
		"synchronous(FULL)",
		"secure_delete(ON)",
	}
	if len(pragmas) != len(want) {
		t.Fatalf("unexpected pragmas: %#v", pragmas)
	}
	for index := range want {
		if pragmas[index] != want[index] {
			t.Fatalf("unexpected pragma order: %#v", pragmas)
		}
	}
}

func TestForeignKeysAndTransactionRollback(t *testing.T) {
	ctx := context.Background()
	store, err := Open(ctx, filepath.Join(t.TempDir(), "app.db"))
	if err != nil {
		t.Fatalf("Open returned error: %v", err)
	}
	defer store.Close()

	err = store.WithTx(ctx, func(tx *sql.Tx) error {
		_, err := tx.ExecContext(ctx, `
			INSERT INTO sessions(
				session_id, learner_id, phase, provider_name, runtime_profile_id,
				created_at, updated_at
			) VALUES ('session-1', 'missing-learner', 'discussion', 'mock', 'default', 'now', 'now')`)
		return err
	})
	if err == nil {
		t.Fatal("expected foreign key violation")
	}

	sentinel := errors.New("rollback requested")
	err = store.WithTx(ctx, func(tx *sql.Tx) error {
		if _, err := tx.ExecContext(ctx, `
			INSERT INTO learners(learner_id, display_name, created_at, updated_at)
			VALUES ('learner-1', 'Learner', 'now', 'now')`); err != nil {
			return err
		}
		return sentinel
	})
	if !errors.Is(err, sentinel) {
		t.Fatalf("expected rollback sentinel, got %v", err)
	}
	var count int
	if err := store.db.QueryRowContext(ctx, "SELECT COUNT(*) FROM learners").Scan(&count); err != nil {
		t.Fatalf("count learners: %v", err)
	}
	if count != 0 {
		t.Fatalf("expected rolled back learner insert, got count=%d", count)
	}
}

func TestLoadMigrationsRejectsGapAndInvalidFilename(t *testing.T) {
	tests := []struct {
		name  string
		files fs.FS
	}{
		{
			name: "gap",
			files: fstest.MapFS{
				"migrations/0002_second.sql": {Data: []byte("SELECT 1;")},
			},
		},
		{
			name: "invalid filename",
			files: fstest.MapFS{
				"migrations/readme.txt": {Data: []byte("not a migration")},
			},
		},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			if _, err := loadMigrations(test.files); err == nil {
				t.Fatal("expected migration validation error")
			}
		})
	}
}

func TestMigrationChecksumMismatchFailsOpen(t *testing.T) {
	ctx := context.Background()
	path := filepath.Join(t.TempDir(), "app.db")
	store, err := Open(ctx, path)
	if err != nil {
		t.Fatalf("Open returned error: %v", err)
	}
	if _, err := store.db.ExecContext(ctx, "UPDATE schema_migrations SET checksum = 'changed' WHERE version = 1"); err != nil {
		t.Fatalf("change checksum fixture: %v", err)
	}
	if err := store.Close(); err != nil {
		t.Fatalf("Close returned error: %v", err)
	}

	if _, err := Open(ctx, path); err == nil {
		t.Fatal("expected checksum mismatch error")
	}
}

func TestConcurrentTransactionsAreSerialized(t *testing.T) {
	ctx := context.Background()
	store, err := Open(ctx, filepath.Join(t.TempDir(), "app.db"))
	if err != nil {
		t.Fatalf("Open returned error: %v", err)
	}
	defer store.Close()
	if _, err := store.db.ExecContext(ctx, `
		INSERT INTO app_metadata(key, value, updated_at)
		VALUES ('counter', '0', 'now')`); err != nil {
		t.Fatalf("create counter fixture: %v", err)
	}

	const writers = 8
	errorsByWriter := make(chan error, writers)
	var wait sync.WaitGroup
	for range writers {
		wait.Add(1)
		go func() {
			defer wait.Done()
			errorsByWriter <- store.WithTx(ctx, func(tx *sql.Tx) error {
				_, err := tx.ExecContext(ctx, `
					UPDATE app_metadata
					SET value = CAST(value AS INTEGER) + 1
					WHERE key = 'counter'`)
				return err
			})
		}()
	}
	wait.Wait()
	close(errorsByWriter)
	for err := range errorsByWriter {
		if err != nil {
			t.Fatalf("concurrent writer returned error: %v", err)
		}
	}

	var value int
	if err := store.db.QueryRowContext(ctx, "SELECT CAST(value AS INTEGER) FROM app_metadata WHERE key = 'counter'").Scan(&value); err != nil {
		t.Fatalf("read counter: %v", err)
	}
	if value != writers {
		t.Fatalf("expected serialized counter %d, got %d", writers, value)
	}
}
