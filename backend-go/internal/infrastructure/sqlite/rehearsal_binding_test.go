package sqlitestore

import (
	"context"
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"sync/atomic"
	"testing"

	"github.com/google/uuid"
	api "github.com/sadbody123/SpecSpar/backend-go/internal/contract"
	"github.com/sadbody123/SpecSpar/backend-go/internal/rehearsal"
)

type destinationProbe struct {
	info  api.ProviderInfo
	calls atomic.Int32
}

func (p *destinationProbe) Info() api.ProviderInfo { return p.info }
func (p *destinationProbe) Generate(context.Context, api.ReviewSession) (rehearsal.Result, rehearsal.Usage, error) {
	p.calls.Add(1)
	return rehearsal.Result{}, rehearsal.Usage{}, nil
}

func TestCreateChecksConfirmedTargetBeforeSavingOrSending(t *testing.T) {
	ctx := context.Background()
	service, repo := setupRehearsal(t)
	probe := &destinationProbe{info: service.Info()}
	s := rehearsal.New(repo, probe)
	defer s.Close()
	input := createInput("first submission")
	for _, target := range []api.ProviderTarget{
		{Endpoint: probe.info.Endpoint + "/previous", Model: probe.info.Model},
		{Endpoint: probe.info.Endpoint, Model: "previous-model"},
		{Endpoint: probe.info.Endpoint},
		{},
	} {
		input.ExpectedProvider = &target
		_, err := s.Create(ctx, input)
		if fault, ok := err.(*rehearsal.Fault); !ok || fault.Code != 412 {
			t.Fatalf("expected 412 for stale destination, got %v", err)
		}
	}
	if sessions, err := s.List(ctx); err != nil || len(sessions) != 0 || probe.calls.Load() != 0 {
		t.Fatal("unconfirmed submission stored or sent", err)
	}
	input.ExpectedProvider = &api.ProviderTarget{Endpoint: probe.info.Endpoint, Model: probe.info.Model}
	saved, err := s.Create(ctx, input)
	if err != nil {
		t.Fatal(err)
	}
	waitJob(t, s, saved.ID)
	if probe.calls.Load() != 1 {
		t.Fatal("expected exactly one generation after confirmation")
	}
	// A lost response may be retried after restart. A committed request must
	// return the original session without contacting the new destination.
	next := &destinationProbe{info: probe.info}
	next.info.Endpoint += "/new"
	restarted := rehearsal.New(repo, next)
	defer restarted.Close()
	recovered, err := restarted.Create(ctx, input)
	if err != nil || recovered.ID != saved.ID || next.calls.Load() != 0 {
		t.Fatal("committed request was not recovered safely", err)
	}
}

func TestSessionBoundToOriginalProvider(t *testing.T) {
	ctx := context.Background()
	s, repo := setupRehearsal(t)
	v, err := s.Create(ctx, createInput("private material"))
	if err != nil {
		t.Fatal(err)
	}
	v = waitJob(t, s, v.ID)
	if len(v.Issues) != 1 {
		t.Fatal("missing fixture issue")
	}
	record, err := repo.Get(ctx, v.ID)
	if err != nil {
		t.Fatal(err)
	}
	if record.ProviderBinding == "" {
		t.Fatal("binding missing from storage")
	}
	stored, _ := json.Marshal(record)
	public, _ := json.Marshal(v)
	if strings.Contains(string(stored), s.Info().Endpoint) || strings.Contains(string(public), record.ProviderBinding) {
		t.Fatal("unexpected provider information in saved or public session")
	}
	record.Generation.Status = "failed"
	record.Version++
	if err = repo.Save(ctx, record, "", ""); err != nil {
		t.Fatal(err)
	}
	v = record.ReviewSession
	reply := api.Reply{RequestID: uuid.NewString(), IssueID: v.Issues[0].ID, ExpectedVersion: v.Version, Text: "private answer"}
	revision := api.RevisionInput{RequestID: uuid.NewString(), ExpectedVersion: v.Version, Primary: api.DocumentInput{Name: "revised.md", Markdown: "revision"}}
	decision := api.ConfirmIssue{RequestID: uuid.NewString(), ExpectedVersion: v.Version, Status: "open", Note: "revisit"}
	for _, change := range []string{"endpoint", "model", "legacy"} {
		t.Run(change, func(t *testing.T) {
			probe := &destinationProbe{info: s.Info()}
			switch change {
			case "endpoint":
				probe.info.Endpoint += "/other"
			case "model":
				probe.info.Model += "-other"
			case "legacy":
				// Emulate a previous release that had no private binding.
				if _, err := repo.store.db.Exec("UPDATE rehearsal_sessions SET state=json_remove(state,'$.provider_binding') WHERE id=?", v.ID); err != nil {
					t.Fatal(err)
				}
			}
			changed := rehearsal.New(repo, probe)
			defer changed.Close()
			if _, err := changed.Reply(ctx, v.ID, reply); err != rehearsal.ErrProviderChanged {
				t.Fatal("reply:", err)
			}
			if _, err := changed.Revise(ctx, v.ID, revision); err != rehearsal.ErrProviderChanged {
				t.Fatal("revise:", err)
			}
			if _, err := changed.Confirm(ctx, v.ID, v.Issues[0].ID, decision); err != rehearsal.ErrProviderChanged {
				t.Fatal("confirm:", err)
			}
			if _, err := changed.Retry(ctx, v.ID); err != rehearsal.ErrProviderChanged {
				t.Fatal("retry:", err)
			}
			got, err := changed.Get(ctx, v.ID)
			if err != nil || got.Version != v.Version || len(got.Turns) != 0 || !strings.Contains(rehearsal.Export(got), v.Title) {
				t.Fatal("expected original read-only export", err)
			}
			changed.Close()
			if probe.calls.Load() != 0 {
				t.Fatal("materials sent to unapproved provider")
			}
		})
	}
	if err := s.Delete(ctx, v.ID); err != nil {
		t.Fatal(err)
	}
}

func TestDeletionRequiresExactStoredID(t *testing.T) {
	ctx := context.Background()
	s, repo := setupRehearsal(t)
	v, err := s.Create(ctx, createInput("preserve"))
	if err != nil {
		t.Fatal(err)
	}
	v = waitJob(t, s, v.ID)
	alias := strings.ToUpper(v.ID)
	if alias == v.ID {
		alias = "{" + v.ID + "}"
	}
	for _, id := range []string{alias, strings.ReplaceAll(v.ID, "-", ""), uuid.NewString()} {
		if err := s.Delete(ctx, id); err != rehearsal.ErrNotFound {
			t.Fatal("noncanonical or unknown session accepted", err)
		}
	}
	if _, err := repo.store.db.Exec("INSERT INTO rehearsal_deletions VALUES(?,?)", alias, "old"); err != nil {
		t.Fatal(err)
	}
	if err := repo.Recover(ctx); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(filepath.Join(repo.originals, v.ID, v.Documents[0].ID+".md")); err != nil {
		t.Fatal("original lost after recovery", err)
	}
	if _, err := s.Get(ctx, v.ID); err != nil {
		t.Fatal(err)
	}
	for i := 0; i < 2; i++ {
		if err := s.Delete(ctx, v.ID); err != nil {
			t.Fatal("delete retry", err)
		}
	}
}
