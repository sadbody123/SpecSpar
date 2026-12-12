package sqlitestore

import (
	"context"
	"database/sql"
	"fmt"
	"net/url"
	"os"
	"path/filepath"
	"strings"

	_ "modernc.org/sqlite"
)

type Store struct {
	db   *sql.DB
	path string
}

// DB and Path allow historical repositories to reuse the transaction and
// migration core without pulling desktop business types into the HTTP service.
func (s *Store) DB() *sql.DB  { return s.db }
func (s *Store) Path() string { return s.path }

// Wrap inspects an existing database without applying migrations (used for
// historical backups). The caller owns the connection and its configuration.
func Wrap(db *sql.DB, path string) *Store { return &Store{db: db, path: path} }
func DataSourceName(path string) string   { return dataSourceName(path) }

type Status struct {
	Path                 string `json:"path"`
	SchemaVersion        int    `json:"schema_version"`
	JournalMode          string `json:"journal_mode"`
	ForeignKeys          bool   `json:"foreign_keys"`
	ForeignKeyViolations int    `json:"foreign_key_violations"`
	IntegrityCheck       string `json:"integrity_check"`
}

func Open(ctx context.Context, path string) (*Store, error) {
	path = strings.TrimSpace(path)
	if path == "" {
		return nil, fmt.Errorf("database path is required")
	}
	absolutePath, err := filepath.Abs(filepath.Clean(path))
	if err != nil {
		return nil, fmt.Errorf("resolve database path: %w", err)
	}
	if err := os.MkdirAll(filepath.Dir(absolutePath), 0o750); err != nil {
		return nil, fmt.Errorf("create database directory: %w", err)
	}

	db, err := sql.Open("sqlite", dataSourceName(absolutePath))
	if err != nil {
		return nil, fmt.Errorf("open sqlite database: %w", err)
	}
	db.SetMaxOpenConns(1)
	db.SetMaxIdleConns(1)

	store := &Store{db: db, path: absolutePath}
	if err := db.PingContext(ctx); err != nil {
		db.Close()
		return nil, fmt.Errorf("ping sqlite database: %w", err)
	}
	if err := store.migrate(ctx); err != nil {
		db.Close()
		return nil, err
	}
	return store, nil
}

func (s *Store) Close() error {
	return s.db.Close()
}

func (s *Store) WithTx(ctx context.Context, fn func(*sql.Tx) error) error {
	if fn == nil {
		return fmt.Errorf("transaction callback is required")
	}
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return fmt.Errorf("begin sqlite transaction: %w", err)
	}
	defer tx.Rollback()
	if err := fn(tx); err != nil {
		return err
	}
	if err := tx.Commit(); err != nil {
		return fmt.Errorf("commit sqlite transaction: %w", err)
	}
	return nil
}

func (s *Store) Status(ctx context.Context) (Status, error) {
	status := Status{Path: s.path}
	if err := s.db.QueryRowContext(ctx, "PRAGMA user_version").Scan(&status.SchemaVersion); err != nil {
		return Status{}, fmt.Errorf("read schema version: %w", err)
	}
	if err := s.db.QueryRowContext(ctx, "PRAGMA journal_mode").Scan(&status.JournalMode); err != nil {
		return Status{}, fmt.Errorf("read journal mode: %w", err)
	}
	var foreignKeys int
	if err := s.db.QueryRowContext(ctx, "PRAGMA foreign_keys").Scan(&foreignKeys); err != nil {
		return Status{}, fmt.Errorf("read foreign key mode: %w", err)
	}
	status.ForeignKeys = foreignKeys == 1
	rows, err := s.db.QueryContext(ctx, "PRAGMA foreign_key_check")
	if err != nil {
		return Status{}, fmt.Errorf("run sqlite foreign key check: %w", err)
	}
	for rows.Next() {
		status.ForeignKeyViolations++
	}
	if err := rows.Close(); err != nil {
		return Status{}, fmt.Errorf("close sqlite foreign key check: %w", err)
	}
	if err := rows.Err(); err != nil {
		return Status{}, fmt.Errorf("iterate sqlite foreign key check: %w", err)
	}
	if err := s.db.QueryRowContext(ctx, "PRAGMA quick_check").Scan(&status.IntegrityCheck); err != nil {
		return Status{}, fmt.Errorf("run sqlite quick check: %w", err)
	}
	return status, nil
}

func dataSourceName(path string) string {
	uriPath := filepath.ToSlash(path)
	if filepath.VolumeName(path) != "" && !strings.HasPrefix(uriPath, "/") {
		uriPath = "/" + uriPath
	}
	dataSource := url.URL{Scheme: "file", Path: uriPath}
	query := dataSource.Query()
	query.Add("_pragma", "foreign_keys(1)")
	query.Add("_pragma", "busy_timeout(5000)")
	query.Add("_pragma", "journal_mode(DELETE)")
	query.Add("_pragma", "synchronous(FULL)")
	query.Add("_pragma", "secure_delete(ON)")
	dataSource.RawQuery = query.Encode()
	return dataSource.String()
}
