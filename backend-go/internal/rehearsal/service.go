package rehearsal

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"strings"
	"sync"
	"time"

	"github.com/google/uuid"
	api "github.com/sadbody123/SpecSpar/backend-go/internal/contract"
)

type Fault struct {
	Code    int
	Message string
}

func (e *Fault) Error() string { return e.Message }
func Invalid(m string) error   { return &Fault{400, m} }

var ErrNotFound = &Fault{404, "Session not found"}
var ErrConflict = &Fault{409, "The session changed. Reload before continuing."}
var ErrProviderChanged = &Fault{412, "The original model endpoint or model changed, or this rehearsal predates provider binding. No materials were sent. Restore the original configuration or export and start a new rehearsal."}

// SessionRecord is private to the storage boundary. Only the embedded session
// travels to API clients, exports or a model. Older snapshots have no binding.
type SessionRecord struct {
	api.ReviewSession
	ProviderBinding string `json:"provider_binding,omitempty"`
}

// Bind consent to the original destination, including the model (a relay can
// route two models differently). Rotating credentials must not change it.
func binding(id string, info api.ProviderInfo) string {
	return digest([4]string{"provider-v1", id, info.Endpoint, info.Model})
}

type Repository interface {
	Get(context.Context, string) (SessionRecord, error)
	List(context.Context) ([]api.SessionSummary, error)
	Lookup(context.Context, string, string) (string, error)
	Save(context.Context, SessionRecord, string, string) error
	Delete(context.Context, string) error
	Recover(context.Context) error
}
type Usage struct{ Input, Output int }
type Generator interface {
	Generate(context.Context, api.ReviewSession) (Result, Usage, error)
	Info() api.ProviderInfo
}
type Result struct {
	Issues      []Candidate  `json:"issues"`
	FollowUp    string       `json:"follow_up"`
	Assessments []Assessment `json:"assessments"`
}
type Candidate struct {
	Question  string            `json:"question"`
	Rationale string            `json:"rationale"`
	Lens      string            `json:"lens"`
	Basis     string            `json:"basis"`
	Evidence  []api.EvidenceRef `json:"evidence"`
}
type Assessment struct {
	IssueID     string            `json:"issue_id"`
	Status      string            `json:"status"`
	Explanation string            `json:"explanation"`
	Evidence    []api.EvidenceRef `json:"evidence"`
}

type Service struct {
	repo   Repository
	model  Generator
	mu     sync.Mutex
	active map[string]context.CancelFunc
	wg     sync.WaitGroup
	closed bool
}

func New(repo Repository, model Generator) *Service {
	return &Service{repo: repo, model: model, active: map[string]context.CancelFunc{}}
}
func (s *Service) Info() api.ProviderInfo { return s.model.Info() }
func (s *Service) Get(ctx context.Context, id string) (api.ReviewSession, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	v, err := s.repo.Get(ctx, id)
	// A failed completion write must not leave the UI polling forever. Retry the
	// durable failure transition on the next read; never claim unsaved success.
	if err == nil && v.Generation.Status == "running" && s.active[id] == nil {
		v.Generation.Status = "failed"
		v.Generation.Stage = "Generation interrupted"
		v.Generation.Error = "The generation could not be saved. Check available disk space and retry. Your submitted input is saved."
		v.Version++
		v.UpdatedAt = now()
		err = s.repo.Save(ctx, v, "", "")
	}
	return v.ReviewSession, err
}
func (s *Service) List(ctx context.Context) ([]api.SessionSummary, error) { return s.repo.List(ctx) }
func now() string                                                         { return time.Now().UTC().Format(time.RFC3339Nano) }
func digest(v any) string                                                 { b, _ := json.Marshal(v); return fmt.Sprintf("%x", sha256.Sum256(b)) }
func requestKey(id string) error {
	if _, e := uuid.Parse(id); e != nil {
		return Invalid("request_id must be a UUID")
	}
	return nil
}
func (s *Service) known(ctx context.Context, key, hash string) (api.ReviewSession, bool, error) {
	if err := requestKey(key); err != nil {
		return api.ReviewSession{}, false, err
	}
	id, err := s.repo.Lookup(ctx, key, hash)
	if err != nil {
		return api.ReviewSession{}, false, err
	}
	if id == "" {
		return api.ReviewSession{}, false, nil
	}
	v, err := s.repo.Get(ctx, id)
	return v.ReviewSession, true, err
}
func (s *Service) pending(kind string) api.Generation {
	return api.Generation{ID: uuid.NewString(), Kind: kind, Status: "running", Stage: "Reviewing selected materials", Model: s.model.Info().Model, PromptVersion: PromptVersion, InputTokens: -1, OutputTokens: -1}
}
func (s *Service) available() error {
	if s.closed {
		return &Fault{503, "Server is shutting down"}
	}
	if !s.model.Info().Configured {
		return &Fault{503, "Configure STUDIO_MODEL and STUDIO_MODEL_URL on the server before starting a live rehearsal"}
	}
	if len(s.active) > 0 {
		return &Fault{409, "Another generation is running. Wait or cancel it first."}
	}
	return nil
}

func (s *Service) Create(ctx context.Context, in api.CreateSession) (api.ReviewSession, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	hash := digest(in)
	if v, ok, e := s.known(ctx, in.RequestID, hash); ok || e != nil {
		return v, e
	}
	// A previously committed request above is read-only. For a new request,
	// compare consent with this process's fixed provider before storing any
	// documents. The client-supplied destination is never used for routing.
	info := s.model.Info()
	if target := in.ExpectedProvider; target != nil && (!info.Configured || target.Endpoint != info.Endpoint || target.Model != info.Model) {
		return api.ReviewSession{}, &Fault{412, "The model destination changed. No materials were sent to a model. Refresh the configuration and confirm the destination again."}
	}
	if e := s.available(); e != nil {
		return api.ReviewSession{}, e
	}
	if strings.TrimSpace(in.Title) == "" || len(in.Title) > 200 || strings.TrimSpace(in.Goal) == "" || len(in.Goal) > 4000 || len(in.Constraints) > 8000 || len(in.Attachments) > 4 || (in.Language != "en" && in.Language != "zh") {
		return api.ReviewSession{}, Invalid("Provide a title, goal, en/zh language and at most four attachments")
	}
	primary, err := ParseDocument(in.Primary, 1, true)
	if err != nil {
		return api.ReviewSession{}, err
	}
	docs := []api.DocumentRevision{primary}
	size := len(primary.Markdown)
	for _, input := range in.Attachments {
		d, e := ParseDocument(input, 1, false)
		if e != nil {
			return api.ReviewSession{}, e
		}
		docs = append(docs, d)
		size += len(d.Markdown)
	}
	if size > MaxMaterialBytes {
		return api.ReviewSession{}, Invalid("Selected materials exceed 48,000 bytes. Narrow the review scope.")
	}
	v := api.ReviewSession{ID: uuid.NewString(), Title: in.Title, Goal: in.Goal, Constraints: in.Constraints, Language: in.Language, Revision: 1, Version: 1, CreatedAt: now(), UpdatedAt: now(), Documents: docs, Issues: []api.Issue{}, Turns: []api.Turn{}, Generation: s.pending("questions")}
	record := SessionRecord{ReviewSession: v, ProviderBinding: binding(v.ID, info)}
	if err = s.repo.Save(ctx, record, in.RequestID, hash); err != nil {
		return api.ReviewSession{}, err
	}
	s.launch(v)
	return v, nil
}

func (s *Service) mutate(ctx context.Context, id, key string, input any, version int, fn func(*api.ReviewSession) error) (api.ReviewSession, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	hash := digest(struct {
		ID    string
		Input any
	}{id, input})
	if v, ok, e := s.known(ctx, key, hash); ok || e != nil {
		return v, e
	}
	record, e := s.repo.Get(ctx, id)
	v := &record.ReviewSession
	if e != nil {
		return *v, e
	}
	if record.ProviderBinding != binding(id, s.model.Info()) {
		return *v, ErrProviderChanged
	}
	if v.Version != version || v.Generation.Status == "running" {
		return *v, ErrConflict
	}
	if e = fn(v); e != nil {
		return *v, e
	}
	v.Version++
	v.UpdatedAt = now()
	if e = s.repo.Save(ctx, record, key, hash); e != nil {
		return *v, e
	}
	if v.Generation.Status == "running" {
		s.launch(*v)
	}
	return *v, nil
}

func (s *Service) Reply(ctx context.Context, id string, in api.Reply) (api.ReviewSession, error) {
	return s.mutate(ctx, id, in.RequestID, in, in.ExpectedVersion, func(v *api.ReviewSession) error {
		if strings.TrimSpace(in.Text) == "" || len(in.Text) > 8000 {
			return Invalid("An answer must contain 1–8,000 bytes")
		}
		for i := range v.Issues {
			issue := &v.Issues[i]
			if issue.ID != in.IssueID {
				continue
			}
			if issue.Status != "open" && issue.Status != "needs_evidence" {
				return Invalid("Reopen this issue before answering")
			}
			answers, questions := 0, 1
			for _, t := range v.Turns {
				if t.IssueID == issue.ID {
					if t.Role == "author" {
						answers++
					} else {
						questions++
					}
				}
			}
			if answers >= questions {
				return Invalid("This question has already been answered")
			}
			turn := api.Turn{ID: uuid.NewString(), IssueID: issue.ID, Role: "author", Text: in.Text, Revision: v.Revision, At: now()}
			if !issue.FollowUpUsed {
				if e := s.available(); e != nil {
					return e
				}
				v.Generation = s.pending("followup")
				v.Generation.TargetTurnID = turn.ID
				issue.FollowUpUsed = true
			}
			v.Turns = append(v.Turns, turn)
			return nil
		}
		return Invalid("Unknown issue")
	})
}
func (s *Service) Revise(ctx context.Context, id string, in api.RevisionInput) (api.ReviewSession, error) {
	return s.mutate(ctx, id, in.RequestID, in, in.ExpectedVersion, func(v *api.ReviewSession) error {
		if e := s.available(); e != nil {
			return e
		}
		if len(v.Issues) == 0 {
			return Invalid("Generate questions before submitting a revision")
		}
		if v.Revision >= 20 {
			return Invalid("This rehearsal already has 20 revisions")
		}
		d, e := ParseDocument(in.Primary, v.Revision+1, true)
		if e != nil {
			return e
		}
		size := len(d.Markdown)
		for _, old := range CurrentDocuments(*v) {
			if !old.IsPrimary {
				size += len(old.Markdown)
			} else if old.Sha256 == d.Sha256 {
				return Invalid("The revised RFC is unchanged")
			}
		}
		if size > MaxMaterialBytes {
			return Invalid("Selected materials exceed 48,000 bytes")
		}
		v.Revision++
		v.Documents = append(v.Documents, d)
		v.Generation = s.pending("recheck")
		for i := range v.Issues {
			v.Issues[i].SuggestedStatus = ""
			v.Issues[i].Assessment = ""
			v.Issues[i].AssessmentEvidence = []api.EvidenceRef{}
		}
		return nil
	})
}
func validStatus(s string) bool {
	return s == "open" || s == "resolved" || s == "needs_evidence" || s == "accepted_risk"
}
func (s *Service) Confirm(ctx context.Context, id, issueID string, in api.ConfirmIssue) (api.ReviewSession, error) {
	return s.mutate(ctx, id, in.RequestID, struct {
		IssueID string
		Body    api.ConfirmIssue
	}{issueID, in}, in.ExpectedVersion, func(v *api.ReviewSession) error {
		if !validStatus(in.Status) || strings.TrimSpace(in.Note) == "" || len(in.Note) > 4000 {
			return Invalid("Choose an issue state and provide a short decision note")
		}
		for i := range v.Issues {
			if v.Issues[i].ID == issueID {
				v.Issues[i].Status = in.Status
				v.Issues[i].History = append(v.Issues[i].History, api.StatusChange{Status: in.Status, Note: in.Note, At: now(), Revision: v.Revision})
				return nil
			}
		}
		return Invalid("Unknown issue")
	})
}
func (s *Service) Cancel(ctx context.Context, id string) (api.ReviewSession, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	v, e := s.repo.Get(ctx, id)
	if e != nil {
		return v.ReviewSession, e
	}
	if v.Generation.Status != "running" {
		return v.ReviewSession, nil
	}
	v.Generation.Status = "cancelled"
	v.Generation.Stage = "Cancelled; submitted answers are saved"
	v.Version++
	v.UpdatedAt = now()
	e = s.repo.Save(ctx, v, "", "")
	if e == nil {
		if cancel := s.active[id]; cancel != nil {
			cancel()
		}
	}
	return v.ReviewSession, e
}
func (s *Service) Retry(ctx context.Context, id string) (api.ReviewSession, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	v, e := s.repo.Get(ctx, id)
	if e != nil {
		return v.ReviewSession, e
	}
	if v.ProviderBinding != binding(id, s.model.Info()) {
		return v.ReviewSession, ErrProviderChanged
	}
	if v.Generation.Status == "running" {
		return v.ReviewSession, nil
	}
	if v.Generation.Status != "failed" && v.Generation.Status != "cancelled" {
		return v.ReviewSession, Invalid("Only a failed or cancelled generation can be retried")
	}
	if e = s.available(); e != nil {
		return v.ReviewSession, e
	}
	target := v.Generation.TargetTurnID
	v.Generation = s.pending(v.Generation.Kind)
	v.Generation.TargetTurnID = target
	v.Version++
	v.UpdatedAt = now()
	if e = s.repo.Save(ctx, v, "", ""); e == nil {
		s.launch(v.ReviewSession)
	}
	return v.ReviewSession, e
}
func (s *Service) Delete(ctx context.Context, id string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if c := s.active[id]; c != nil {
		c()
	}
	return s.repo.Delete(ctx, id)
}
func (s *Service) Close() {
	s.mu.Lock()
	s.closed = true
	for _, c := range s.active {
		c()
	}
	s.mu.Unlock()
	s.wg.Wait()
}

// Network work runs outside the mutation lock. Commit only if the job is still
// current: cancelled, deleted or superseded jobs cannot overwrite newer state.
func (s *Service) launch(snapshot api.ReviewSession) {
	ctx, cancel := context.WithTimeout(context.Background(), 120*time.Second)
	s.active[snapshot.ID] = cancel
	s.wg.Add(1)
	go func() {
		defer s.wg.Done()
		defer cancel()
		started := time.Now()
		result, usage, err := s.model.Generate(ctx, snapshot)
		s.mu.Lock()
		defer s.mu.Unlock()
		delete(s.active, snapshot.ID)
		v, e := s.repo.Get(context.Background(), snapshot.ID)
		if e != nil || v.Generation.ID != snapshot.Generation.ID || v.Generation.Status != "running" {
			return
		}
		if err == nil {
			err = applyResult(&v.ReviewSession, result)
		}
		v.Generation.DurationMs = int(time.Since(started).Milliseconds())
		v.Generation.InputTokens = usage.Input
		v.Generation.OutputTokens = usage.Output
		if err != nil {
			v.Generation.Status = "failed"
			v.Generation.Stage = "Generation failed"
			v.Generation.Error = publicModelError(err)
		} else {
			v.Generation.Status = "completed"
			v.Generation.Stage = "Ready for your review"
		}
		v.Version++
		v.UpdatedAt = now()
		if err := s.repo.Save(context.Background(), v, "", ""); err != nil {
			log.Printf("Could not persist generation %s: %v", v.Generation.ID, err)
		}
	}()
}
func publicModelError(e error) string {
	if errors.Is(e, context.DeadlineExceeded) {
		return "Model timed out. Your work is saved; retry or reduce the material."
	}
	if errors.Is(e, context.Canceled) {
		return "Generation interrupted. Your work is saved."
	}
	return e.Error()
}

func applyResult(v *api.ReviewSession, r Result) error {
	docs := CurrentDocuments(*v)
	switch v.Generation.Kind {
	case "questions":
		if len(r.Issues) > 3 {
			return Invalid("Model returned more than three questions")
		}
		issues := []api.Issue{}
		for _, c := range r.Issues {
			if strings.TrimSpace(c.Question) == "" || len(c.Question) > 4000 || strings.TrimSpace(c.Rationale) == "" || len(c.Evidence) == 0 {
				return Invalid("Model question lacks a question, explanation or evidence")
			}
			if c.Basis != "material_fact" && c.Basis != "engineering_inference" && c.Basis != "unverified_assumption" {
				return Invalid("Invalid evidence category")
			}
			if c.Lens != "reliability" && c.Lens != "security" && c.Lens != "cost" && c.Lens != "maintainability" {
				return Invalid("Invalid review perspective")
			}
			if e := ValidateEvidence(c.Evidence, docs); e != nil {
				return e
			}
			issues = append(issues, api.Issue{ID: uuid.NewString(), Question: c.Question, Rationale: c.Rationale, Lens: c.Lens, Basis: c.Basis, Evidence: c.Evidence, CreatedRevision: v.Revision, Status: "open", History: []api.StatusChange{}, AssessmentEvidence: []api.EvidenceRef{}})
		}
		v.Issues = issues
	case "followup":
		target, err := FollowUpTarget(*v)
		if err != nil {
			return err
		}
		if len(r.FollowUp) > 4000 {
			return Invalid("Follow-up exceeds output limit")
		}
		if strings.TrimSpace(r.FollowUp) != "" {
			v.Turns = append(v.Turns, api.Turn{ID: uuid.NewString(), IssueID: target.IssueID, Role: "reviewer", Text: r.FollowUp, Revision: target.Revision, At: now()})
		}
	case "recheck":
		if len(r.Assessments) != len(v.Issues) {
			return Invalid("Recheck must address every existing issue")
		}
		seen := map[string]bool{}
		for _, a := range r.Assessments {
			found := false
			for _, i := range v.Issues {
				if i.ID == a.IssueID {
					found = true
				}
			}
			if !found || seen[a.IssueID] || !validStatus(a.Status) || strings.TrimSpace(a.Explanation) == "" {
				return Invalid("Invalid recheck result")
			}
			seen[a.IssueID] = true
			if a.Status == "resolved" && len(a.Evidence) == 0 {
				return Invalid("A proposed resolution needs evidence from the current revision")
			}
			if e := ValidateEvidence(a.Evidence, docs); e != nil {
				return e
			}
		}
		for _, a := range r.Assessments {
			for i := range v.Issues {
				if v.Issues[i].ID == a.IssueID {
					v.Issues[i].SuggestedStatus = a.Status
					v.Issues[i].Assessment = a.Explanation
					v.Issues[i].AssessmentEvidence = a.Evidence
					if v.Issues[i].AssessmentEvidence == nil {
						v.Issues[i].AssessmentEvidence = []api.EvidenceRef{}
					}
				}
			}
		}
	default:
		return Invalid("Unknown generation kind")
	}
	return nil
}

// ApplyModelResult lets offline evaluations exercise the same citation and state
// checks as the application. It never confirms an author's decision.
func ApplyModelResult(v *api.ReviewSession, r Result) error { return applyResult(v, r) }

// FollowUpTarget is persisted with the job. Never infer it from the latest turn:
// another issue may have received an answer after a failed or cancelled attempt.
func FollowUpTarget(v api.ReviewSession) (api.Turn, error) {
	for _, t := range v.Turns {
		if t.ID == v.Generation.TargetTurnID && t.ID != "" && t.Role == "author" && t.Revision == v.Revision {
			return t, nil
		}
	}
	return api.Turn{}, Invalid("The follow-up target is unavailable; submit a revised RFC to continue")
}
