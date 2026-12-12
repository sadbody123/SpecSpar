// Protocol-only fixture for browser E2E. This is not shipped in production images.
package main

import (
	"github.com/sadbody123/SpecSpar/backend-go/internal/testsupport"
	"log"
	"net/http"
	"os"
	"time"
)

func main() {
	addr := os.Getenv("FIXTURE_ADDR")
	if addr == "" {
		addr = "127.0.0.1:8799"
	}
	mux := http.NewServeMux()
	mux.HandleFunc("POST /v1/chat/completions", testsupport.Provider)
	mux.HandleFunc("GET /health", func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(200) })
	log.Printf("TEST PROTOCOL FIXTURE ONLY: %s", addr)
	s := &http.Server{Addr: addr, Handler: mux, ReadHeaderTimeout: 5 * time.Second}
	log.Fatal(s.ListenAndServe())
}
