package main

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync/atomic"
	"testing"
)

func TestDoctorToolCheckRequiresOptIn(t *testing.T) {
	var hits atomic.Int32
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		hits.Add(1)
		w.WriteHeader(401)
		fmt.Fprint(w, "fixture-marker")
	}))
	defer server.Close()
	dir := t.TempDir()
	t.Setenv("GLEAM_MOCK_LLM", "")
	t.Setenv("GLEAM_LLM_BASE_URL", server.URL+"/v1")
	t.Setenv("GLEAM_LLM_MODEL", "fixture")
	t.Setenv("GLEAM_API_KEY", "fixture-marker")
	t.Setenv("GLEAM_DATA_DIR", dir)
	t.Setenv("GLEAM_WORKSPACE", dir)
	path := filepath.Join(dir, "config.yaml")
	if err := os.WriteFile(path, []byte("llm:\n  provider: glm\n  protocol: openai_chat\n"), 0600); err != nil {
		t.Fatal(err)
	}
	args := []string{"--config", path, "--json"}
	if err := cmdDoctor(args); err != nil || hits.Load() != 0 {
		t.Fatal("ordinary doctor should not probe a model")
	}
	args = append(args, "--check-model-tools")
	if err := cmdDoctor(append(args, "--mock-llm")); err == nil || hits.Load() != 0 {
		t.Fatal("mock mode must not send a probe or pass")
	}
	err := cmdDoctor(args)
	if err == nil || hits.Load() != 1 || !strings.Contains(err.Error(), "auth") || strings.Contains(err.Error(), "fixture-marker") {
		t.Fatal("expected a single sanitized authentication failure")
	}
}
