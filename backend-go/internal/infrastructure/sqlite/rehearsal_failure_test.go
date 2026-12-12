package sqlitestore

import (
	"context"
	"fmt"
	"sync/atomic"
	"testing"
	"time"

	api "github.com/sadbody123/SpecSpar/backend-go/internal/contract"
	"github.com/sadbody123/SpecSpar/backend-go/internal/rehearsal"
)

type failingWriteRepository struct {
	rehearsal.Repository
	failCompleted atomic.Bool
	failCancelled atomic.Bool
}

func (r *failingWriteRepository) Save(ctx context.Context, v rehearsal.SessionRecord, key, hash string) error {
	if (v.Generation.Status == "completed" && r.failCompleted.Swap(false)) || (v.Generation.Status == "cancelled" && r.failCancelled.Swap(false)) {
		return fmt.Errorf("injected disk write failure")
	}
	return r.Repository.Save(ctx, v, key, hash)
}

type controlledGenerator struct {
	release   chan struct{}
	cancelled chan struct{}
}

func (g *controlledGenerator) Info() api.ProviderInfo {
	return api.ProviderInfo{Configured: true, Model: "controlled-fixture"}
}
func (g *controlledGenerator) Generate(ctx context.Context, _ api.ReviewSession) (rehearsal.Result, rehearsal.Usage, error) {
	select {
	case <-ctx.Done():
		close(g.cancelled)
		return rehearsal.Result{}, rehearsal.Usage{Input: -1, Output: -1}, ctx.Err()
	case <-g.release:
		return rehearsal.Result{Issues: []rehearsal.Candidate{}}, rehearsal.Usage{Input: 1, Output: 1}, nil
	}
}

func TestCompletionWriteFailureBecomesRetryable(t *testing.T) {
	_, repo := setupRehearsal(t)
	faults := &failingWriteRepository{Repository: repo}
	faults.failCompleted.Store(true)
	g := &controlledGenerator{release: make(chan struct{}), cancelled: make(chan struct{})}
	close(g.release)
	s := rehearsal.New(faults, g)
	defer s.Close()
	v, err := s.Create(context.Background(), createInput("disk failure"))
	if err != nil {
		t.Fatal(err)
	}
	v = waitJob(t, s, v.ID)
	if v.Generation.Status != "failed" || v.Generation.Error == "" || len(v.Documents) != 1 {
		t.Fatal("failed durable save not exposed", v.Generation)
	}
	if _, err = s.Retry(context.Background(), v.ID); err != nil {
		t.Fatal(err)
	}
	if v = waitJob(t, s, v.ID); v.Generation.Status != "completed" {
		t.Fatal("recovered write not retryable", v.Generation)
	}
}

func TestFailedCancellationWriteDoesNotCancelLiveJob(t *testing.T) {
	_, repo := setupRehearsal(t)
	faults := &failingWriteRepository{Repository: repo}
	faults.failCancelled.Store(true)
	g := &controlledGenerator{release: make(chan struct{}), cancelled: make(chan struct{})}
	s := rehearsal.New(faults, g)
	defer s.Close()
	v, err := s.Create(context.Background(), createInput("cancel failure"))
	if err != nil {
		t.Fatal(err)
	}
	if _, err = s.Cancel(context.Background(), v.ID); err == nil {
		t.Fatal("injected write failure hidden")
	}
	select {
	case <-g.cancelled:
		t.Fatal("network cancelled before durable transition")
	case <-time.After(50 * time.Millisecond):
	}
	close(g.release)
	if v = waitJob(t, s, v.ID); v.Generation.Status != "completed" {
		t.Fatal("failed cancellation changed stored job", v.Generation)
	}
}
