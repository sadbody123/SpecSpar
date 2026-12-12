package rehearsalhttp

import (
	"crypto/subtle"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net"
	"net/http"
	"net/url"
	"strings"
	"time"

	api "github.com/sadbody123/SpecSpar/backend-go/internal/contract"
	"github.com/sadbody123/SpecSpar/backend-go/internal/examples"
	"github.com/sadbody123/SpecSpar/backend-go/internal/rehearsal"
)

type Server struct{ Service *rehearsal.Service }

func write(w http.ResponseWriter, v any, e error) {
	w.Header().Set("Content-Type", "application/json")
	if e != nil {
		code := 500
		message := "Storage operation failed. Check server diagnostics and retry."
		var fault *rehearsal.Fault
		if errors.As(e, &fault) {
			code = fault.Code
			message = fault.Message
		} else {
			log.Printf("Storage operation failed: %v", e)
		}
		w.WriteHeader(code)
		_ = json.NewEncoder(w).Encode(api.Error{Error: message})
		return
	}
	_ = json.NewEncoder(w).Encode(v)
}
func read(w http.ResponseWriter, r *http.Request, v any) error {
	r.Body = http.MaxBytesReader(w, r.Body, 256<<10)
	d := json.NewDecoder(r.Body)
	d.DisallowUnknownFields()
	if d.Decode(v) != nil {
		return rehearsal.Invalid("Invalid JSON request or request larger than 256 KiB")
	}
	var extra any
	if d.Decode(&extra) != io.EOF {
		return rehearsal.Invalid("Only one JSON request is allowed")
	}
	return nil
}
func (s *Server) GetConfig(w http.ResponseWriter, r *http.Request)  { write(w, s.Service.Info(), nil) }
func (s *Server) GetSamples(w http.ResponseWriter, r *http.Request) { write(w, examples.All(), nil) }
func (s *Server) ListSessions(w http.ResponseWriter, r *http.Request) {
	v, e := s.Service.List(r.Context())
	write(w, v, e)
}
func (s *Server) GetSession(w http.ResponseWriter, r *http.Request, id string) {
	v, e := s.Service.Get(r.Context(), id)
	write(w, v, e)
}
func (s *Server) CreateSession(w http.ResponseWriter, r *http.Request) {
	var in api.CreateSession
	if e := read(w, r, &in); e != nil {
		write(w, nil, e)
		return
	}
	v, e := s.Service.Create(r.Context(), in)
	write(w, v, e)
}
func (s *Server) ReplyToIssue(w http.ResponseWriter, r *http.Request, id string) {
	var in api.Reply
	if e := read(w, r, &in); e != nil {
		write(w, nil, e)
		return
	}
	v, e := s.Service.Reply(r.Context(), id, in)
	write(w, v, e)
}
func (s *Server) ReviseSession(w http.ResponseWriter, r *http.Request, id string) {
	var in api.RevisionInput
	if e := read(w, r, &in); e != nil {
		write(w, nil, e)
		return
	}
	v, e := s.Service.Revise(r.Context(), id, in)
	write(w, v, e)
}
func (s *Server) ConfirmIssueStatus(w http.ResponseWriter, r *http.Request, id, issue string) {
	var in api.ConfirmIssue
	if e := read(w, r, &in); e != nil {
		write(w, nil, e)
		return
	}
	v, e := s.Service.Confirm(r.Context(), id, issue, in)
	write(w, v, e)
}
func (s *Server) CancelGeneration(w http.ResponseWriter, r *http.Request, id string) {
	v, e := s.Service.Cancel(r.Context(), id)
	write(w, v, e)
}
func (s *Server) RetryGeneration(w http.ResponseWriter, r *http.Request, id string) {
	v, e := s.Service.Retry(r.Context(), id)
	write(w, v, e)
}
func (s *Server) DeleteSession(w http.ResponseWriter, r *http.Request, id string) {
	e := s.Service.Delete(r.Context(), id)
	write(w, map[string]bool{"deleted": e == nil}, e)
}
func (s *Server) ExportSession(w http.ResponseWriter, r *http.Request, id string) {
	v, e := s.Service.Get(r.Context(), id)
	if e != nil {
		write(w, nil, e)
		return
	}
	w.Header().Set("Content-Type", "text/markdown; charset=utf-8")
	w.Header().Set("Content-Disposition", `attachment; filename="review-preparation.md"`)
	_, _ = io.WriteString(w, rehearsal.Export(v))
}
func (s *Server) SessionEvents(w http.ResponseWriter, r *http.Request, id string) {
	v, e := s.Service.Get(r.Context(), id)
	if e != nil {
		write(w, nil, e)
		return
	}
	f, ok := w.(http.Flusher)
	if !ok {
		write(w, nil, &rehearsal.Fault{Code: 500, Message: "Streaming unavailable"})
		return
	}
	w.Header().Set("Content-Type", "text/event-stream")
	w.Header().Set("Cache-Control", "no-cache")
	w.Header().Set("X-Accel-Buffering", "no")
	controller := http.NewResponseController(w)
	defer controller.SetWriteDeadline(time.Time{})
	send := func(v api.ReviewSession) error {
		_ = controller.SetWriteDeadline(time.Now().Add(10 * time.Second))
		b, _ := json.Marshal(map[string]any{"version": v.Version, "status": v.Generation.Status, "stage": v.Generation.Stage})
		_, e := fmt.Fprintf(w, "id: %d\nevent: state\ndata: %s\n\n", v.Version, b)
		f.Flush()
		return e
	}
	if send(v) != nil {
		return
	}
	version := v.Version
	tick := time.NewTicker(500 * time.Millisecond)
	defer tick.Stop()
	heartbeat := time.NewTicker(15 * time.Second)
	defer heartbeat.Stop()
	for {
		select {
		case <-r.Context().Done():
			return
		case <-heartbeat.C:
			_ = controller.SetWriteDeadline(time.Now().Add(10 * time.Second))
			if _, e = io.WriteString(w, ": heartbeat\n\n"); e != nil {
				return
			}
			f.Flush()
		case <-tick.C:
			v, e = s.Service.Get(r.Context(), id)
			if e != nil {
				return
			}
			if v.Version != version {
				if send(v) != nil {
					return
				}
				version = v.Version
			}
		}
	}
}

// Protect all API and static resources. Same-origin checks plus host validation
// prevent cross-site requests and DNS rebinding against the local single-user app.
func Protect(next http.Handler, token, publicOrigin string) http.Handler {
	public, _ := url.Parse(publicOrigin)
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Referrer-Policy", "no-referrer")
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("Content-Security-Policy", "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'")
		host := r.Host
		if h, _, e := net.SplitHostPort(host); e == nil {
			host = h
		}
		host = strings.Trim(host, "[]")
		ip := net.ParseIP(host)
		local := host == "localhost" || (ip != nil && ip.IsLoopback())
		if !local && (public == nil || r.Host != public.Host) {
			write(w, nil, &rehearsal.Fault{Code: 403, Message: "Host is not allowed"})
			return
		}
		if origin := r.Header.Get("Origin"); origin != "" {
			u, e := url.Parse(origin)
			if e != nil || u.Host != r.Host || (u.Scheme != "http" && u.Scheme != "https") {
				write(w, nil, &rehearsal.Fault{Code: 403, Message: "Cross-origin requests are not allowed"})
				return
			}
		}
		if r.Header.Get("Sec-Fetch-Site") == "cross-site" {
			write(w, nil, &rehearsal.Fault{Code: 403, Message: "Cross-site requests are not allowed"})
			return
		}
		if token != "" {
			provided := strings.TrimPrefix(r.Header.Get("Authorization"), "Bearer ")
			if _, pass, ok := r.BasicAuth(); ok {
				provided = pass
			}
			if subtle.ConstantTimeCompare([]byte(provided), []byte(token)) != 1 {
				w.Header().Set("WWW-Authenticate", `Basic realm="SpecSpar", charset="UTF-8"`)
				write(w, nil, &rehearsal.Fault{Code: 401, Message: "Access token required"})
				return
			}
		}
		next.ServeHTTP(w, r)
	})
}
