package sqlitestore

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	api "github.com/sadbody123/SpecSpar/backend-go/internal/contract"
	"github.com/sadbody123/SpecSpar/backend-go/internal/examples"
	"github.com/sadbody123/SpecSpar/backend-go/internal/rehearsal"
	"github.com/sadbody123/SpecSpar/backend-go/internal/testsupport"
)

func setupRehearsal(t *testing.T) (*rehearsal.Service, *RehearsalRepository) {
	t.Helper()
	dir := t.TempDir()
	store, e := Open(context.Background(), filepath.Join(dir, "rehearsal.db"))
	if e != nil {
		t.Fatal(e)
	}
	t.Cleanup(func() { store.Close() })
	fixture := httptest.NewServer(http.HandlerFunc(testsupport.Provider))
	t.Cleanup(fixture.Close)
	provider, e := rehearsal.NewProvider(fixture.URL, "protocol-fixture", "")
	if e != nil {
		t.Fatal(e)
	}
	repo := NewRehearsalRepository(store, filepath.Join(dir, "originals"))
	service := rehearsal.New(repo, provider)
	t.Cleanup(service.Close)
	return service, repo
}
func createInput(title string) api.CreateSession {
	sample := examples.All()[0]
	return api.CreateSession{RequestID: uuid.NewString(), Title: title, Goal: sample.Goal, Constraints: sample.Constraints, Language: "en", Primary: api.DocumentInput{Name: "design.md", Markdown: sample.Before}, Attachments: []api.DocumentInput{}}
}
func waitJob(t *testing.T, s *rehearsal.Service, id string) api.ReviewSession {
	t.Helper()
	deadline := time.Now().Add(4 * time.Second)
	for time.Now().Before(deadline) {
		v, e := s.Get(context.Background(), id)
		if e != nil {
			t.Fatal(e)
		}
		if v.Generation.Status != "running" {
			return v
		}
		time.Sleep(10 * time.Millisecond)
	}
	t.Fatal("generation did not finish")
	return api.ReviewSession{}
}

func TestRehearsalLifecycleIdempotencyEvidenceAndAuthorDecision(t *testing.T) {
	ctx := context.Background()
	s, repo := setupRehearsal(t)
	input := createInput("Order delivery")
	v, e := s.Create(ctx, input)
	if e != nil {
		t.Fatal(e)
	}
	originalID := v.ID
	v = waitJob(t, s, v.ID)
	if v.Generation.Status != "completed" || len(v.Issues) != 1 {
		t.Fatalf("generation: %#v", v.Generation)
	}
	duplicate, e := s.Create(ctx, input)
	if e != nil || duplicate.ID != v.ID {
		t.Fatal("create idempotency", e)
	}
	input.Title = "changed"
	if _, e = s.Create(ctx, input); e == nil {
		t.Fatal("reused key accepted different payload")
	}
	issueID := v.Issues[0].ID
	reply := api.Reply{RequestID: uuid.NewString(), ExpectedVersion: v.Version, IssueID: issueID, Text: "Use a transactional outbox."}
	if _, e = s.Reply(ctx, v.ID, reply); e != nil {
		t.Fatal(e)
	}
	v = waitJob(t, s, v.ID)
	if len(v.Turns) != 2 {
		t.Fatalf("turns: %v", v.Turns)
	}
	if _, e = s.Reply(ctx, v.ID, reply); e != nil {
		t.Fatal(e)
	}
	check, _ := s.Get(ctx, v.ID)
	if len(check.Turns) != 2 {
		t.Fatal("retry duplicated answer")
	}
	reply = api.Reply{RequestID: uuid.NewString(), ExpectedVersion: v.Version, IssueID: issueID, Text: "Consumers deduplicate in the same transaction."}
	v, e = s.Reply(ctx, v.ID, reply)
	if e != nil {
		t.Fatal(e)
	}
	if len(v.Turns) != 3 {
		t.Fatal("second answer missing")
	}
	v, e = s.Revise(ctx, v.ID, api.RevisionInput{RequestID: uuid.NewString(), ExpectedVersion: v.Version, Primary: api.DocumentInput{Name: "design.md", Markdown: examples.All()[0].After}})
	if e != nil {
		t.Fatal(e)
	}
	v = waitJob(t, s, v.ID)
	if v.Issues[0].ID != issueID || v.Issues[0].Status != "open" || v.Issues[0].SuggestedStatus != "resolved" {
		t.Fatalf("model changed author state: %#v", v.Issues[0])
	}
	old := v
	v, e = s.Confirm(ctx, v.ID, issueID, api.ConfirmIssue{RequestID: uuid.NewString(), ExpectedVersion: v.Version, Status: "needs_evidence", Note: "Run crash-injection tests before closing."})
	if e != nil {
		t.Fatal(e)
	}
	if _, e = s.Confirm(ctx, v.ID, issueID, api.ConfirmIssue{RequestID: uuid.NewString(), ExpectedVersion: old.Version, Status: "resolved", Note: "stale"}); e == nil {
		t.Fatal("stale write accepted")
	}
	export := rehearsal.Export(v)
	if !strings.Contains(export, "Run crash-injection tests") || !strings.Contains(export, "revision 2") || !strings.Contains(export, "SHA-256") {
		t.Fatal("export lacks decisions or provenance")
	}
	var raw string
	if e = repo.store.db.QueryRow("SELECT state FROM rehearsal_sessions WHERE id=?", v.ID).Scan(&raw); e != nil {
		t.Fatal(e)
	}
	var stored api.ReviewSession
	json.Unmarshal([]byte(raw), &stored)
	if stored.Documents[0].Markdown != "" {
		t.Fatal("original Markdown duplicated in session snapshot")
	}
	var indexed int
	repo.store.db.QueryRow("SELECT count(*) FROM rehearsal_search WHERE session_id=? AND rehearsal_search MATCH 'outbox'", v.ID).Scan(&indexed)
	if indexed == 0 {
		t.Fatal("current revision not indexed")
	}
	if e = s.Delete(ctx, originalID); e != nil {
		t.Fatal(e)
	}
	if _, e = os.Stat(filepath.Join(repo.originals, originalID)); !os.IsNotExist(e) {
		t.Fatal("originals retained after deletion")
	}
	if _, e = s.Get(ctx, originalID); e == nil {
		t.Fatal("deleted session still readable")
	}
	if e = repo.Recover(ctx); e != nil {
		t.Fatal(e)
	}
	input.Title = "Order delivery"
	if _, err := s.Create(ctx, input); err == nil {
		t.Fatal("delayed retry resurrected deleted session")
	}
}
func TestRehearsalFailureAndCancellationKeepAnswers(t *testing.T) {
	for _, tag := range []string{"[bad-citation]", "[truncated]", "[rate-limit]"} {
		t.Run(tag, func(t *testing.T) {
			s, _ := setupRehearsal(t)
			v, e := s.Create(context.Background(), createInput(tag))
			if e != nil {
				t.Fatal(e)
			}
			v = waitJob(t, s, v.ID)
			if v.Generation.Status != "failed" || len(v.Issues) != 0 || v.Generation.Error == "" {
				t.Fatalf("invalid output committed: %#v", v)
			}
		})
	}
	t.Run("cancel", func(t *testing.T) {
		s, _ := setupRehearsal(t)
		v, e := s.Create(context.Background(), createInput("[slow]"))
		if e != nil {
			t.Fatal(e)
		}
		v, e = s.Cancel(context.Background(), v.ID)
		if e != nil || v.Generation.Status != "cancelled" {
			t.Fatal(e)
		}
		time.Sleep(100 * time.Millisecond)
		v, _ = s.Get(context.Background(), v.ID)
		if v.Generation.Status != "cancelled" || len(v.Issues) > 0 {
			t.Fatal("late job overwrote cancellation")
		}
	})
}
func TestRehearsalRecoveryAndChecksum(t *testing.T) {
	s, repo := setupRehearsal(t)
	v, e := s.Create(context.Background(), createInput("recovery"))
	if e != nil {
		t.Fatal(e)
	}
	waitJob(t, s, v.ID)
	record, e := repo.Get(context.Background(), v.ID)
	if e != nil {
		t.Fatal(e)
	}
	binding := record.ProviderBinding
	record.Version++
	record.Generation.Status = "running"
	if e = repo.Save(context.Background(), record, "", ""); e != nil {
		t.Fatal(e)
	}
	if e = repo.Recover(context.Background()); e != nil {
		t.Fatal(e)
	}
	record, e = repo.Get(context.Background(), v.ID)
	if e != nil || record.Generation.Status != "failed" || binding == "" || record.ProviderBinding != binding {
		t.Fatal("interrupted work not recoverable", e)
	}
	if e = os.WriteFile(filepath.Join(repo.originals, v.ID, v.Documents[0].ID+".md"), []byte("tampered"), 0600); e != nil {
		t.Fatal(e)
	}
	if _, e = repo.Get(context.Background(), v.ID); e == nil {
		t.Fatal("tampered source accepted")
	}
}

func TestFailedTransactionAndRestartRemoveOnlyUnreferencedSources(t *testing.T) {
	ctx := context.Background()
	s, repo := setupRehearsal(t)
	input := createInput("cleanup")
	v, err := s.Create(ctx, input)
	if err != nil {
		t.Fatal(err)
	}
	waitJob(t, s, v.ID)
	before, err := repo.Get(ctx, v.ID)
	if err != nil {
		t.Fatal(err)
	}
	v = before.ReviewSession
	doc, err := rehearsal.ParseDocument(api.DocumentInput{Name: "revision.md", Markdown: "# Revised\n\nNew content."}, 2, true)
	if err != nil {
		t.Fatal(err)
	}
	v.Documents = append(v.Documents, doc)
	v.Revision++
	v.Version++
	// Conflict in the request ledger happens after writing new originals.
	if err = repo.Save(ctx, rehearsal.SessionRecord{ReviewSession: v, ProviderBinding: before.ProviderBinding}, input.RequestID, "duplicate"); err == nil {
		t.Fatal("duplicate key accepted")
	}
	if _, err = os.Stat(filepath.Join(repo.originals, v.ID, doc.ID+".md")); !os.IsNotExist(err) {
		t.Fatal("uncommitted original retained", err)
	}
	got, err := repo.Get(ctx, v.ID)
	if err != nil || got.Version != before.Version || len(got.Documents) != 1 {
		t.Fatal("failed write changed committed state", err)
	}
	orphanDir := filepath.Join(repo.originals, uuid.NewString())
	if err = os.MkdirAll(orphanDir, 0700); err != nil {
		t.Fatal(err)
	}
	for _, name := range []string{uuid.NewString() + ".md", ".source-interrupted", "operator-note.txt"} {
		if err = os.WriteFile(filepath.Join(orphanDir, name), []byte("retained only if unknown"), 0600); err != nil {
			t.Fatal(err)
		}
	}
	if err = repo.Recover(ctx); err != nil {
		t.Fatal(err)
	}
	entries, err := os.ReadDir(orphanDir)
	if err != nil || len(entries) != 1 || entries[0].Name() != "operator-note.txt" {
		t.Fatal("unsafe or incomplete cleanup", entries, err)
	}
	if _, err = repo.Get(ctx, v.ID); err != nil {
		t.Fatal("referenced original removed", err)
	}
}

func TestDamagedOriginalDoesNotBlockOtherSessionsOrRecovery(t *testing.T) {
	ctx := context.Background()
	s, repo := setupRehearsal(t)
	v, err := s.Create(ctx, createInput("damaged"))
	if err != nil {
		t.Fatal(err)
	}
	waitJob(t, s, v.ID)
	record, err := repo.Get(ctx, v.ID)
	if err != nil {
		t.Fatal(err)
	}
	record.Generation.Status = "running"
	record.Version++
	if err = repo.Save(ctx, record, "", ""); err != nil {
		t.Fatal(err)
	}
	if err = os.WriteFile(filepath.Join(repo.originals, v.ID, v.Documents[0].ID+".md"), []byte("damaged"), 0600); err != nil {
		t.Fatal(err)
	}
	if err = repo.Recover(ctx); err != nil {
		t.Fatal("one damaged original blocked startup", err)
	}
	if _, err = repo.Get(ctx, v.ID); err == nil {
		t.Fatal("damaged session readable")
	}
	other, err := s.Create(ctx, createInput("intact"))
	if err != nil {
		t.Fatal(err)
	}
	waitJob(t, s, other.ID)
	record, err = repo.Get(ctx, other.ID)
	if err != nil {
		t.Fatal(err)
	}
	// A forged block must not be quotable even if the file hash is intact.
	record.Documents[0].Blocks[0].Text = "invented"
	if err = repo.Save(ctx, record, "", ""); err == nil {
		t.Fatal("forged anchor accepted")
	}
	if err = s.Delete(ctx, v.ID); err != nil {
		t.Fatal("damaged session not deletable", err)
	}
	if _, err = repo.Get(ctx, other.ID); err != nil {
		t.Fatal("intact session unavailable", err)
	}
}
