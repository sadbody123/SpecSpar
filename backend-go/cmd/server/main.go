package main

import (
	"context"
	"embed"
	"flag"
	"fmt"
	"io/fs"
	"log"
	"net"
	"net/http"
	"net/url"
	"os"
	"os/signal"
	"path/filepath"
	"strings"
	"syscall"
	"time"

	api "github.com/sadbody123/SpecSpar/backend-go/internal/contract"
	"github.com/sadbody123/SpecSpar/backend-go/internal/infrastructure/privatefiles"
	sqlitestore "github.com/sadbody123/SpecSpar/backend-go/internal/infrastructure/sqlite"
	"github.com/sadbody123/SpecSpar/backend-go/internal/rehearsal"
	"github.com/sadbody123/SpecSpar/backend-go/internal/rehearsalhttp"
)

//go:embed all:web/dist
var web embed.FS

func main() {
	if e := run(); e != nil {
		log.Fatal(e)
	}
}
func run() error {
	listen := flag.String("listen", "127.0.0.1:8787", "Listening address; remote use requires STUDIO_ACCESS_TOKEN and STUDIO_PUBLIC_ORIGIN")
	defaultData := os.Getenv("STUDIO_DATA_DIR")
	if defaultData == "" {
		config, err := os.UserConfigDir()
		if err != nil {
			return err
		}
		defaultData = filepath.Join(config, "SpecSpar")
	}
	data := flag.String("data-dir", defaultData, "Private rehearsal data; never point at the old desktop data directory")
	flag.Parse()
	host, _, e := net.SplitHostPort(*listen)
	if e != nil {
		return e
	}
	token, origin := os.Getenv("STUDIO_ACCESS_TOKEN"), os.Getenv("STUDIO_PUBLIC_ORIGIN")
	ip := net.ParseIP(host)
	local := host == "localhost" || (ip != nil && ip.IsLoopback())
	if !local {
		u, err := url.Parse(origin)
		if len(token) < 24 || err != nil || u.Scheme != "https" || u.Host == "" || u.User != nil || u.RawQuery != "" || u.Fragment != "" || (u.Path != "" && u.Path != "/") {
			return fmt.Errorf("remote binding requires a 24+ character STUDIO_ACCESS_TOKEN and HTTPS STUDIO_PUBLIC_ORIGIN; terminate TLS at your reverse proxy")
		}
	}
	provider, e := rehearsal.NewProvider(os.Getenv("STUDIO_MODEL_URL"), os.Getenv("STUDIO_MODEL"), os.Getenv("STUDIO_MODEL_KEY"))
	if e != nil {
		return e
	}
	lock, e := privatefiles.Lock(*data)
	if e != nil {
		return e
	}
	defer lock.Close()
	store, e := sqlitestore.Open(context.Background(), filepath.Join(*data, "rehearsal.db"))
	if e != nil {
		return e
	}
	defer store.Close()
	repo := sqlitestore.NewRehearsalRepository(store, filepath.Join(*data, "originals"))
	if e = repo.Recover(context.Background()); e != nil {
		return e
	}
	service := rehearsal.New(repo, provider)
	defer service.Close()
	apiHandler := api.Handler(&rehearsalhttp.Server{Service: service})
	files, _ := fs.Sub(web, "web/dist")
	static := http.FileServer(http.FS(files))
	mux := http.NewServeMux()
	mux.Handle("/api/", apiHandler)
	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != "GET" && r.Method != "HEAD" {
			w.WriteHeader(405)
			return
		}
		if strings.Contains(r.URL.Path, "..") {
			http.NotFound(w, r)
			return
		}
		static.ServeHTTP(w, r)
	})
	server := &http.Server{Addr: *listen, Handler: rehearsalhttp.Protect(mux, token, origin), ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 15 * time.Second, IdleTimeout: 60 * time.Second, MaxHeaderBytes: 16 << 10}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	finished := make(chan error, 1)
	go func() {
		log.Printf("SpecSpar: http://%s (model configured: %t)", *listen, provider.Info().Configured)
		finished <- server.ListenAndServe()
	}()
	select {
	case e = <-finished:
		if e != http.ErrServerClosed {
			return e
		}
	case <-ctx.Done():
		shutdown, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		if server.Shutdown(shutdown) != nil {
			_ = server.Close()
		}
	}
	return nil
}
