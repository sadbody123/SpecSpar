package sqlitestore

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"time"

	"github.com/google/uuid"
	api "github.com/sadbody123/SpecSpar/backend-go/internal/contract"
	"github.com/sadbody123/SpecSpar/backend-go/internal/infrastructure/privatefiles"
	"github.com/sadbody123/SpecSpar/backend-go/internal/rehearsal"
)

type RehearsalRepository struct {
	store     *Store
	originals string
}

func NewRehearsalRepository(store *Store, originals string) *RehearsalRepository {
	return &RehearsalRepository{store, originals}
}

// A database key must identify exactly one path, including on file systems
// where differently cased spellings refer to the same directory.
func canonicalUUID(id string) bool {
	value, err := uuid.Parse(id)
	return err == nil && value.String() == id
}

func (r *RehearsalRepository) directory(id string) (string, error) {
	if !canonicalUUID(id) {
		return "", rehearsal.ErrNotFound
	}
	return filepath.Join(r.originals, id), nil
}
func (r *RehearsalRepository) Get(ctx context.Context, id string) (rehearsal.SessionRecord, error) {
	v, e := r.snapshot(ctx, id)
	if e != nil {
		return v, e
	}
	dir, e := r.directory(id)
	if e != nil {
		return v, e
	}
	for i := range v.Documents {
		d := &v.Documents[i]
		if !canonicalUUID(d.ID) {
			return v, fmt.Errorf("invalid original source ID")
		}
		b, err := os.ReadFile(filepath.Join(dir, d.ID+".md"))
		if err != nil {
			return v, fmt.Errorf("original source unavailable: %w", err)
		}
		d.Markdown = string(b)
		if err = validateOriginal(*d); err != nil {
			return v, err
		}
	}
	return v, nil
}

func validateOriginal(d api.DocumentRevision) error {
	if fmt.Sprintf("%x", sha256.Sum256([]byte(d.Markdown))) != d.Sha256 {
		return fmt.Errorf("original source checksum mismatch")
	}
	parsed, err := rehearsal.ParseDocument(api.DocumentInput{Name: d.Name, Markdown: d.Markdown}, d.Revision, d.IsPrimary)
	if err != nil {
		return err
	}
	if !reflect.DeepEqual(parsed.Blocks, d.Blocks) {
		return fmt.Errorf("source anchors do not match original Markdown")
	}
	return nil
}

// Read metadata separately so one damaged original does not prevent restart
// recovery or deletion of that session, or access to other intact sessions.
func (r *RehearsalRepository) snapshot(ctx context.Context, id string) (rehearsal.SessionRecord, error) {
	var v rehearsal.SessionRecord
	var raw string
	_, e := r.directory(id)
	if e != nil {
		return v, e
	}
	var version int
	e = r.store.db.QueryRowContext(ctx, "SELECT state,version FROM rehearsal_sessions WHERE id=?", id).Scan(&raw, &version)
	if errors.Is(e, sql.ErrNoRows) {
		return v, rehearsal.ErrNotFound
	}
	if e != nil {
		return v, e
	}
	if e = json.Unmarshal([]byte(raw), &v); e != nil {
		return v, e
	}
	if v.ID != id || v.Version != version {
		return v, fmt.Errorf("session metadata mismatch")
	}
	return v, nil
}
func (r *RehearsalRepository) List(ctx context.Context) ([]api.SessionSummary, error) {
	rows, e := r.store.db.QueryContext(ctx, "SELECT id,title,updated_at,revision,status FROM rehearsal_sessions ORDER BY updated_at DESC")
	if e != nil {
		return nil, e
	}
	defer rows.Close()
	out := []api.SessionSummary{}
	for rows.Next() {
		var v api.SessionSummary
		if e = rows.Scan(&v.ID, &v.Title, &v.UpdatedAt, &v.Revision, &v.Status); e != nil {
			return nil, e
		}
		out = append(out, v)
	}
	return out, rows.Err()
}
func (r *RehearsalRepository) Lookup(ctx context.Context, key, hash string) (string, error) {
	var id, stored string
	e := r.store.db.QueryRowContext(ctx, "SELECT session_id,request_hash FROM rehearsal_requests WHERE request_id=?", key).Scan(&id, &stored)
	if errors.Is(e, sql.ErrNoRows) {
		var removed string
		lookupErr := r.store.db.QueryRowContext(ctx, "SELECT request_hash FROM rehearsal_deleted_requests WHERE request_id=?", key).Scan(&removed)
		if lookupErr == nil {
			return "", &rehearsal.Fault{Code: 410, Message: "This request belongs to a deleted session"}
		}
		if !errors.Is(lookupErr, sql.ErrNoRows) {
			return "", lookupErr
		}
		return "", nil
	}
	if e != nil {
		return "", e
	}
	if stored != hash {
		return "", rehearsal.ErrConflict
	}
	return id, nil
}
func (r *RehearsalRepository) Save(ctx context.Context, v rehearsal.SessionRecord, key, hash string) (saveErr error) {
	dir, e := r.directory(v.ID)
	if e != nil {
		return e
	}
	if e = os.MkdirAll(dir, 0700); e != nil {
		return e
	}
	// Rollback may leave a newly written file. Consult committed metadata before
	// removing it: a commit error can have an uncertain outcome.
	defer func() {
		if saveErr != nil {
			if err := r.cleanUnreferenced(context.Background(), v.ID); err != nil {
				log.Printf("Source cleanup deferred for %s: %v", v.ID, err)
			}
		}
	}()
	if e = privatefiles.SyncDir(r.originals); e != nil {
		return e
	}
	if e = privatefiles.SyncDir(filepath.Dir(r.originals)); e != nil {
		return e
	}
	copyV := v
	copyV.Documents = append([]api.DocumentRevision(nil), v.Documents...)
	for i, d := range v.Documents {
		if e = validateOriginal(d); e != nil {
			return e
		}
		if !canonicalUUID(d.ID) {
			return fmt.Errorf("invalid original source ID")
		}
		path := filepath.Join(dir, d.ID+".md")
		existing, err := os.ReadFile(path)
		if err == nil {
			if string(existing) != d.Markdown {
				return fmt.Errorf("immutable source changed")
			}
		} else if os.IsNotExist(err) {
			tmp, err := os.CreateTemp(dir, ".source-*")
			if err != nil {
				return err
			}
			name := tmp.Name()
			_, err = tmp.WriteString(d.Markdown)
			if err == nil {
				err = tmp.Sync()
			}
			closeErr := tmp.Close()
			if err == nil {
				err = closeErr
			}
			if err == nil {
				err = privatefiles.Rename(name, path)
			}
			if err != nil {
				_ = os.Remove(name)
				return err
			}
		} else {
			return err
		}
		copyV.Documents[i].Markdown = ""
	}
	raw, e := json.Marshal(copyV)
	if e != nil {
		return e
	}
	return r.store.WithTx(ctx, func(tx *sql.Tx) error {
		if v.Version == 1 {
			_, e = tx.ExecContext(ctx, "INSERT INTO rehearsal_sessions VALUES(?,?,?,?,?,?,?)", v.ID, v.Version, string(raw), v.Title, v.UpdatedAt, v.Revision, v.Generation.Status)
		} else {
			var result sql.Result
			result, e = tx.ExecContext(ctx, "UPDATE rehearsal_sessions SET version=?,state=?,title=?,updated_at=?,revision=?,status=? WHERE id=? AND version=?", v.Version, string(raw), v.Title, v.UpdatedAt, v.Revision, v.Generation.Status, v.ID, v.Version-1)
			if e == nil {
				n, _ := result.RowsAffected()
				if n != 1 {
					return rehearsal.ErrConflict
				}
			}
		}
		if e != nil {
			return e
		}
		if _, e = tx.ExecContext(ctx, "DELETE FROM rehearsal_search WHERE session_id=?", v.ID); e != nil {
			return e
		}
		for _, d := range rehearsal.CurrentDocuments(v.ReviewSession) {
			for _, b := range d.Blocks {
				if _, e = tx.ExecContext(ctx, "INSERT INTO rehearsal_search(session_id,document_id,block_id,text) VALUES(?,?,?,?)", v.ID, d.ID, b.ID, b.Text); e != nil {
					return e
				}
			}
		}
		if key != "" {
			_, e = tx.ExecContext(ctx, "INSERT INTO rehearsal_requests VALUES(?,?,?)", key, hash, v.ID)
		}
		return e
	})
}
func (r *RehearsalRepository) Delete(ctx context.Context, id string) error {
	dir, e := r.directory(id)
	if e != nil {
		return e
	}
	e = r.store.WithTx(ctx, func(tx *sql.Tx) error {
		var known bool
		if err := tx.QueryRowContext(ctx, "SELECT EXISTS(SELECT 1 FROM rehearsal_sessions WHERE id=?) OR EXISTS(SELECT 1 FROM rehearsal_deletions WHERE session_id=?)", id, id).Scan(&known); err != nil {
			return err
		}
		if !known {
			return rehearsal.ErrNotFound
		}
		if _, e := tx.ExecContext(ctx, "INSERT OR IGNORE INTO rehearsal_deleted_requests SELECT request_id,request_hash FROM rehearsal_requests WHERE session_id=?", id); e != nil {
			return e
		}
		if _, e := tx.ExecContext(ctx, "INSERT OR IGNORE INTO rehearsal_deletions VALUES(?,?)", id, time.Now().UTC().Format(time.RFC3339Nano)); e != nil {
			return e
		}
		if _, e := tx.ExecContext(ctx, "DELETE FROM rehearsal_search WHERE session_id=?", id); e != nil {
			return e
		}
		_, e := tx.ExecContext(ctx, "DELETE FROM rehearsal_sessions WHERE id=?", id)
		return e
	})
	if e != nil {
		return e
	}
	return os.RemoveAll(dir)
}
func (r *RehearsalRepository) Recover(ctx context.Context) error {
	rows, e := r.store.db.QueryContext(ctx, "SELECT session_id FROM rehearsal_deletions")
	if e != nil {
		return e
	}
	ids := []string{}
	for rows.Next() {
		var id string
		if e = rows.Scan(&id); e != nil {
			rows.Close()
			return e
		}
		ids = append(ids, id)
	}
	e = rows.Err()
	rows.Close()
	if e != nil {
		return e
	}
	for _, id := range ids {
		dir, e := r.directory(id)
		if e != nil {
			// Older versions accepted UUID aliases. Never follow the path
			// of an ambiguous tombstone or let it prevent startup.
			log.Print("Skipped a noncanonical session deletion record")
			continue
		}
		if e = os.RemoveAll(dir); e != nil {
			return e
		}
	}
	list, e := r.List(ctx)
	if e != nil {
		return e
	}
	for _, entry := range list {
		if entry.Status != "running" {
			continue
		}
		v, e := r.snapshot(ctx, entry.ID)
		if e != nil {
			log.Printf("Session %s needs storage repair: %v", entry.ID, e)
			continue
		}
		v.Version++
		v.Generation.Status = "failed"
		v.Generation.Error = "Server restarted during generation. Saved answers are intact; retry explicitly."
		v.Generation.Stage = "Interrupted"
		v.UpdatedAt = time.Now().UTC().Format(time.RFC3339Nano)
		raw, err := json.Marshal(v)
		if err != nil {
			return err
		}
		_, e = r.store.db.ExecContext(ctx, "UPDATE rehearsal_sessions SET state=?,version=?,status=?,updated_at=? WHERE id=? AND version=?", string(raw), v.Version, v.Generation.Status, v.UpdatedAt, v.ID, v.Version-1)
		if e != nil {
			return e
		}
	}
	entries, e := os.ReadDir(r.originals)
	if os.IsNotExist(e) {
		return nil
	}
	if e != nil {
		return e
	}
	for _, entry := range entries {
		if !entry.IsDir() {
			continue
		}
		if !canonicalUUID(entry.Name()) {
			continue
		}
		if err := r.cleanUnreferenced(ctx, entry.Name()); err != nil {
			log.Printf("Source cleanup deferred for %s: %v", entry.Name(), err)
		}
	}
	return nil
}

// Caller holds the process data-directory lock and no generation is writing.
// Only generated UUID.md and .source-* files are eligible; unknown files and
// unreadable metadata are retained for operator investigation.
func (r *RehearsalRepository) cleanUnreferenced(ctx context.Context, id string) error {
	dir, err := r.directory(id)
	if err != nil {
		return err
	}
	v, err := r.snapshot(ctx, id)
	if err != nil && !errors.Is(err, rehearsal.ErrNotFound) {
		return err
	}
	keep := map[string]bool{}
	for _, d := range v.Documents {
		if !canonicalUUID(d.ID) {
			return fmt.Errorf("invalid original source ID")
		}
		keep[d.ID+".md"] = true
	}
	entries, err := os.ReadDir(dir)
	if os.IsNotExist(err) {
		return nil
	}
	if err != nil {
		return err
	}
	for _, entry := range entries {
		if entry.IsDir() || keep[entry.Name()] {
			continue
		}
		generated := strings.HasSuffix(entry.Name(), ".md") && canonicalUUID(strings.TrimSuffix(entry.Name(), ".md"))
		if generated || strings.HasPrefix(entry.Name(), ".source-") {
			if err = os.Remove(filepath.Join(dir, entry.Name())); err != nil {
				return err
			}
		}
	}
	if err = privatefiles.SyncDir(dir); err != nil {
		return err
	}
	entries, err = os.ReadDir(dir)
	if err != nil {
		return err
	}
	if len(entries) == 0 {
		return os.Remove(dir)
	}
	return nil
}
