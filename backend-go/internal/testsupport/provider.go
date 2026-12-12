// Package testsupport implements a deterministic protocol fixture, never a product fallback.
package testsupport

import (
	"encoding/json"
	"fmt"
	api "github.com/sadbody123/SpecSpar/backend-go/internal/contract"
	"net/http"
	"strings"
	"time"
)

func Provider(w http.ResponseWriter, r *http.Request) {
	var request struct {
		Messages []struct {
			Content string `json:"content"`
		} `json:"messages"`
	}
	if json.NewDecoder(r.Body).Decode(&request) != nil || len(request.Messages) != 2 {
		http.Error(w, "invalid fixture request", 400)
		return
	}
	var in struct {
		Kind      string `json:"kind"`
		Title     string `json:"title"`
		Materials []struct {
			ID     string      `json:"id"`
			Blocks []api.Block `json:"blocks"`
		} `json:"selected_materials"`
		Issues []api.Issue `json:"issues"`
	}
	if json.Unmarshal([]byte(request.Messages[1].Content), &in) != nil || len(in.Materials) == 0 || len(in.Materials[0].Blocks) == 0 {
		http.Error(w, "fixture requires actual source context", 400)
		return
	}
	if strings.Contains(in.Title, "[slow]") {
		select {
		case <-time.After(5 * time.Second):
		case <-r.Context().Done():
			return
		}
	}
	if strings.Contains(in.Title, "[rate-limit]") {
		http.Error(w, "fixture rate limit", 429)
		return
	}
	if strings.Contains(in.Title, "[followup-fail]") && in.Kind == "followup" {
		http.Error(w, "fixture follow-up timeout", http.StatusGatewayTimeout)
		return
	}
	doc := in.Materials[0]
	block := doc.Blocks[len(doc.Blocks)-1]
	evidence := []api.EvidenceRef{{DocumentID: doc.ID, BlockID: block.ID, Quote: block.Text}}
	if strings.Contains(in.Title, "[bad-citation]") {
		evidence[0].DocumentID = "foreign-document"
	}
	var result any
	switch in.Kind {
	case "questions":
		questions := []string{"What happens if the process stops between committing and publishing?"}
		if strings.Contains(in.Title, "[three]") || in.Title == "Order event delivery" {
			questions = append(questions, "What prevents duplicate processing?", "How will a growing delivery backlog be detected?")
		}
		issues := []map[string]any{}
		for _, question := range questions {
			issues = append(issues, map[string]any{"question": question, "rationale": "Protocol fixture: assess the delivery failure boundary.", "lens": "reliability", "basis": "engineering_inference", "evidence": evidence})
		}
		result = map[string]any{"issues": issues}
	case "followup":
		result = map[string]any{"follow_up": "How will duplicate delivery be handled?"}
	case "recheck":
		a := []map[string]any{}
		for _, i := range in.Issues {
			a = append(a, map[string]any{"issue_id": i.ID, "status": "resolved", "explanation": "Protocol fixture: the current revision is cited; author confirmation is still required.", "evidence": evidence})
		}
		result = map[string]any{"assessments": a}
	default:
		http.Error(w, "unknown fixture operation", 400)
		return
	}
	b, _ := json.Marshal(result)
	w.Header().Set("Content-Type", "text/event-stream")
	text := []rune(string(b))
	for len(text) > 0 {
		n := len(text)
		if n > 25 {
			n = 25
		}
		piece := string(text[:n])
		text = text[n:]
		c, _ := json.Marshal(map[string]any{"choices": []any{map[string]any{"delta": map[string]string{"content": piece}}}})
		fmt.Fprintf(w, "data: %s\n\n", c)
		if f, ok := w.(http.Flusher); ok {
			f.Flush()
		}
	}
	if !strings.Contains(in.Title, "[truncated]") {
		fmt.Fprint(w, "data: {\"choices\":[{\"delta\":{},\"finish_reason\":\"stop\"}],\"usage\":{\"prompt_tokens\":100,\"completion_tokens\":50}}\n\ndata: [DONE]\n\n")
	}
}
