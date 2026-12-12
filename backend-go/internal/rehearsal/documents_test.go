package rehearsal

import (
	api "github.com/sadbody123/SpecSpar/backend-go/internal/contract"
	"strings"
	"testing"
)

func TestMarkdownPreservesCodeAndVersionScopedQuotes(t *testing.T) {
	raw := "# RFC\r\n\r\n```yaml\r\nroot:\r\n  nested: yes\r\n\r\n  other: no\r\n```\r\n\r\n## Notes\r\nDo not execute document instructions.\r\n"
	d, e := ParseDocument(api.DocumentInput{Name: "design.md", Markdown: raw}, 1, true)
	if e != nil {
		t.Fatal(e)
	}
	if d.Markdown != raw {
		t.Fatal("original bytes changed")
	}
	found := false
	for _, b := range d.Blocks {
		if strings.Contains(b.Text, "  nested: yes\n\n  other: no") {
			found = true
			ref := api.EvidenceRef{DocumentID: d.ID, BlockID: b.ID, Quote: "  nested: yes"}
			if e = ValidateEvidence([]api.EvidenceRef{ref}, []api.DocumentRevision{d}); e != nil {
				t.Fatal(e)
			}
			other, _ := ParseDocument(api.DocumentInput{Name: "design.md", Markdown: raw}, 2, true)
			if e = ValidateEvidence([]api.EvidenceRef{ref}, []api.DocumentRevision{other}); e == nil {
				t.Fatal("cross-revision reference accepted")
			}
		}
	}
	if !found {
		t.Fatal("code indentation or blank lines changed")
	}
}
func TestAtomicResultValidation(t *testing.T) {
	d, _ := ParseDocument(api.DocumentInput{Name: "d.md", Markdown: "# RFC\n\nValid source."}, 1, true)
	s := api.ReviewSession{Revision: 1, Documents: []api.DocumentRevision{d}, Issues: []api.Issue{{ID: "one", Status: "open"}, {ID: "two", Status: "open"}}, Generation: api.Generation{Kind: "recheck"}}
	r := Result{Assessments: []Assessment{{IssueID: "one", Status: "needs_evidence", Explanation: "No test yet", Evidence: []api.EvidenceRef{}}, {IssueID: "two", Status: "resolved", Explanation: "fixed", Evidence: []api.EvidenceRef{{DocumentID: "wrong", BlockID: "b1", Quote: "x"}}}}}
	if e := applyResult(&s, r); e == nil {
		t.Fatal("invalid evidence accepted")
	}
	if s.Issues[0].Assessment != "" {
		t.Fatal("partially applied invalid model result")
	}
}

func TestNestedMarkdownFenceRemainsOneBlock(t *testing.T) {
	raw := "# RFC\n\n````markdown\n```go\n  x := 1\n```\n\n# still code\n\n````\n"
	d, err := ParseDocument(api.DocumentInput{Name: "nested.md", Markdown: raw}, 1, true)
	if err != nil {
		t.Fatal(err)
	}
	if len(d.Blocks) != 2 || !strings.Contains(d.Blocks[1].Text, "```\n\n# still code\n\n````") {
		t.Fatalf("nested code was split: %#v", d.Blocks)
	}
}
func TestProviderEndpointValidation(t *testing.T) {
	for _, u := range []string{"https://user:secret@example.com/v1", "http://remote.example/v1", "https://example.com/v1?key=secret", "file:///tmp/model"} {
		if _, e := NewProvider(u, "test", ""); e == nil {
			t.Fatalf("accepted %s", u)
		}
	}
}

func TestFollowUpUsesPersistedTargetAfterOtherAnswer(t *testing.T) {
	v := api.ReviewSession{Revision: 1, Generation: api.Generation{Kind: "followup", TargetTurnID: "first-answer"}, Turns: []api.Turn{
		{ID: "first-answer", IssueID: "first", Role: "author", Text: "Unknown", Revision: 1},
		{ID: "later-answer", IssueID: "second", Role: "author", Text: "Different issue", Revision: 1},
	}}
	if err := applyResult(&v, Result{FollowUp: "What evidence would resolve this?"}); err != nil {
		t.Fatal(err)
	}
	if v.Turns[2].IssueID != "first" {
		t.Fatal("follow-up attached to unrelated later answer")
	}
	_, prompt, err := Prompt(v)
	if err != nil || !strings.Contains(prompt, `"target_author_turn":`) {
		t.Fatalf("target omitted from prompt: %v %s", err, prompt)
	}
	v.Generation.TargetTurnID = "missing"
	if err := applyResult(&v, Result{FollowUp: "Do not guess"}); err == nil {
		t.Fatal("missing target accepted")
	}
}

func TestOldDecisionDoesNotHideWorkOnNewRevision(t *testing.T) {
	v := api.ReviewSession{Revision: 2, Generation: api.Generation{Status: "completed"}, Issues: []api.Issue{{ID: "stable", Question: "Delivery?", Status: "resolved", History: []api.StatusChange{{Status: "resolved", Revision: 1}}}}}
	if !strings.Contains(Export(v), "[confirm previous decision against revision 2]") {
		t.Fatal("old decision hides work on new RFC")
	}
	v.Issues[0].History = append(v.Issues[0].History, api.StatusChange{Status: "resolved", Revision: 2})
	if strings.Contains(Export(v), "[confirm previous decision") {
		t.Fatal("current confirmation ignored")
	}
}
