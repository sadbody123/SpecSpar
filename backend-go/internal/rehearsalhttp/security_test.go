package rehearsalhttp

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestOriginHostAndAuthentication(t *testing.T) {
	h := Protect(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(204) }), "a-long-private-test-token", "https://studio.example")
	cases := []struct {
		host, origin, token string
		code                int
	}{{"127.0.0.1:8787", "", "", 401}, {"127.0.0.1:8787", "http://evil.example", "a-long-private-test-token", 403}, {"evil.example", "", "a-long-private-test-token", 403}, {"127.0.0.1:8787", "http://127.0.0.1:8787", "a-long-private-test-token", 204}, {"studio.example", "https://studio.example", "a-long-private-test-token", 204}}
	for _, c := range cases {
		r := httptest.NewRequest("POST", "http://"+c.host+"/api/sessions", nil)
		r.Header.Set("Origin", c.origin)
		r.Header.Set("Authorization", "Bearer "+c.token)
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		if w.Code != c.code {
			t.Fatalf("%+v: got %d", c, w.Code)
		}
	}
}
