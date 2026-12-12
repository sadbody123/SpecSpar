package rehearsal

import (
	"crypto/sha256"
	"fmt"
	"path/filepath"
	"strings"
	"unicode/utf8"

	"github.com/google/uuid"
	api "github.com/sadbody123/SpecSpar/backend-go/internal/contract"
)

const MaxMaterialBytes = 48000

// ParseDocument retains original bytes and code indentation. Anchors are immutable
// within a document revision, never guessed across revisions.
func ParseDocument(input api.DocumentInput, revision int, primary bool) (api.DocumentRevision, error) {
	if !utf8.ValidString(input.Markdown) || strings.ContainsRune(input.Markdown, 0) || strings.TrimSpace(input.Markdown) == "" || len(input.Markdown) > MaxMaterialBytes {
		return api.DocumentRevision{}, Invalid("Markdown must contain 1–48,000 UTF-8 bytes")
	}
	if len(input.Name) > 200 || filepath.Base(input.Name) != input.Name || strings.ContainsAny(input.Name, `/\\`) || !strings.HasSuffix(strings.ToLower(input.Name), ".md") {
		return api.DocumentRevision{}, Invalid("Use a Markdown filename ending in .md")
	}
	d := api.DocumentRevision{ID: uuid.NewString(), Name: input.Name, Markdown: input.Markdown, Sha256: fmt.Sprintf("%x", sha256.Sum256([]byte(input.Markdown))), Revision: revision, IsPrimary: primary, Blocks: []api.Block{}}
	lines := strings.Split(strings.ReplaceAll(input.Markdown, "\r\n", "\n"), "\n")
	heading, start, fence := "Document", 0, ""
	flush := func(end int) {
		text := strings.Join(lines[start:end], "\n")
		if strings.TrimSpace(text) != "" {
			d.Blocks = append(d.Blocks, api.Block{ID: fmt.Sprintf("b%d", len(d.Blocks)+1), Heading: heading, Text: text, Line: start + 1})
		}
		start = end
	}
	for i, line := range lines {
		trim := strings.TrimSpace(line)
		if fence == "" && strings.HasPrefix(line, "#") {
			flush(i)
			heading = strings.TrimSpace(strings.TrimLeft(line, "#"))
		}
		// A shorter nested fence must not close an outer code block. Preserve
		// internal blank lines and headings until a matching closing fence.
		indent := len(line) - len(strings.TrimLeft(line, " "))
		if indent <= 3 && len(trim) >= 3 && (trim[0] == '`' || trim[0] == '~') {
			count := 0
			for count < len(trim) && trim[count] == trim[0] {
				count++
			}
			if count >= 3 {
				if fence == "" {
					fence = trim[:count]
				} else if trim[0] == fence[0] && count >= len(fence) && strings.TrimSpace(trim[count:]) == "" {
					fence = ""
				}
				continue
			}
		}
		if fence == "" && trim == "" {
			flush(i)
			start = i + 1
		}
	}
	flush(len(lines))
	return d, nil
}

func CurrentDocuments(s api.ReviewSession) []api.DocumentRevision {
	docs := []api.DocumentRevision{}
	for _, d := range s.Documents {
		if !d.IsPrimary || d.Revision == s.Revision {
			docs = append(docs, d)
		}
	}
	return docs
}

func ValidateEvidence(refs []api.EvidenceRef, docs []api.DocumentRevision) error {
	if len(refs) > 5 {
		return Invalid("Too many evidence references")
	}
	for _, r := range refs {
		valid := false
		for _, d := range docs {
			if d.ID != r.DocumentID {
				continue
			}
			for _, b := range d.Blocks {
				if b.ID == r.BlockID && strings.TrimSpace(r.Quote) != "" && strings.Contains(b.Text, r.Quote) {
					valid = true
				}
			}
		}
		if !valid {
			return Invalid("Model returned a quote absent from the selected document revision")
		}
	}
	return nil
}
