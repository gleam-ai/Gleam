package llm

import (
	"net/http"
	"testing"
)

func TestManualProxyBypassesLocalModels(t *testing.T) {
	const addr = "http://proxy.invalid:18080"
	tr, err := buildTransport("manual", addr)
	if err != nil {
		t.Fatal(err)
	}
	for _, tc := range []struct {
		host  string
		local bool
	}{
		{"127.0.0.1:11434", true}, {"[::1]:1234", true}, {"LOCALHOST:1234", true}, {"models.example.org", false},
	} {
		req, err := http.NewRequest(http.MethodGet, "http://"+tc.host+"/v1/models", nil)
		if err != nil {
			t.Fatal(err)
		}
		u, err := tr.(*http.Transport).Proxy(req)
		if err != nil || (u == nil) != tc.local || (u != nil && u.String() != addr) {
			t.Errorf("%s: proxy=%v err=%v", tc.host, u, err)
		}
	}
}
