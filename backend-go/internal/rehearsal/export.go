package rehearsal

import (
	"fmt"
	api "github.com/sadbody123/SpecSpar/backend-go/internal/contract"
	"strings"
)

func Export(s api.ReviewSession) string {
	var b strings.Builder
	fmt.Fprintf(&b, "# %s — review preparation\n\nRevision: %d · Model: %s · Prompt: %s\n\nThis is an author-reviewed preparation record, not an approval or a guarantee.\n\n## Goal\n\n%s\n\n## Constraints\n\n%s\n", s.Title, s.Revision, s.Generation.Model, s.Generation.PromptVersion, s.Goal, s.Constraints)
	refs := func(rs []api.EvidenceRef) {
		for _, r := range rs {
			for _, d := range s.Documents {
				if d.ID != r.DocumentID {
					continue
				}
				for _, block := range d.Blocks {
					if block.ID == r.BlockID {
						fmt.Fprintf(&b, "\nSource: %s · revision %d · %s · line %d · SHA-256 %s\n\n> %s\n", d.Name, d.Revision, block.Heading, block.Line, d.Sha256, strings.ReplaceAll(r.Quote, "\n", "\n> "))
					}
				}
			}
		}
	}
	for n, i := range s.Issues {
		fmt.Fprintf(&b, "\n## %d. %s\n\nIssue: %s · Perspective: %s · Basis: %s\n\nAuthor state: **%s**\n\n%s\n", n+1, i.Question, i.ID, i.Lens, i.Basis, i.Status, i.Rationale)
		refs(i.Evidence)
		if decisionNeedsReview(i, s.Revision) {
			fmt.Fprintf(&b, "\nThe author's previous decision predates revision %d; confirm it against the current RFC.\n", s.Revision)
		}
		for _, t := range s.Turns {
			if t.IssueID == i.ID {
				fmt.Fprintf(&b, "\n**%s** (revision %d):\n\n%s\n", t.Role, t.Revision, t.Text)
			}
		}
		if i.Assessment != "" {
			fmt.Fprintf(&b, "\n### Model recheck (suggestion only)\n\nSuggested state: %s\n\n%s\n", i.SuggestedStatus, i.Assessment)
			refs(i.AssessmentEvidence)
		}
		for _, h := range i.History {
			fmt.Fprintf(&b, "\nAuthor decision at %s (revision %d): **%s** — %s\n", h.At, h.Revision, h.Status, h.Note)
		}
	}
	b.WriteString("\n## Outstanding work\n")
	for _, i := range s.Issues {
		if decisionNeedsReview(i, s.Revision) {
			fmt.Fprintf(&b, "\n- [ ] [confirm previous decision against revision %d] %s\n", s.Revision, i.Question)
		} else if i.Status != "resolved" {
			fmt.Fprintf(&b, "\n- [ ] [%s] %s\n", i.Status, i.Question)
		}
	}
	if s.Generation.Status != "completed" {
		fmt.Fprintf(&b, "\nGeneration is %s: %s. This export may be incomplete.\n", s.Generation.Status, s.Generation.Error)
	}
	b.WriteString("\nGenerated locally by SpecSpar. Verify evidence and decisions before sharing.\n")
	return b.String()
}

func decisionNeedsReview(i api.Issue, revision int) bool {
	return (i.Status == "resolved" || i.Status == "accepted_risk") &&
		(len(i.History) == 0 || i.History[len(i.History)-1].Revision < revision)
}
