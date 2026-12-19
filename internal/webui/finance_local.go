package webui

import (
	"crypto/sha256"
	"embed"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"slices"
	"strconv"
	"strings"

	"gleam/internal/harness/registry"
	"gleam/internal/harness/safety"
	"gleam/internal/tools/finance"
	"gleam/pkg/types"
)

//go:embed finance_local/pilot.js finance_local/pilot.css finance_local/demo-bank.csv finance_local/demo-book.csv finance_local/index.html finance_local/workspace.css finance_local/workspace.js finance_local/review.html finance_local/review.css finance_local/review.js
var localAssets embed.FS

// LocalFinanceHandler serves only the isolated workspace. Do not mount the
// regular routes, construct an Agent or load credentials for this listener.
func LocalFinanceHandler(addr string) http.Handler {
	auth := &Server{BindAddr: addr, token: newToken()}
	workspace := newLocalFinance()
	mux := http.NewServeMux()
	for endpoint, name := range map[string]string{"GET /{$}": "index.html", "GET /review": "review.html", "GET /pilot": "review.html"} {
		mux.HandleFunc(endpoint, func(w http.ResponseWriter, r *http.Request) {
			page, _ := localAssets.ReadFile("finance_local/" + name)
			w.Header().Set("Content-Type", "text/html; charset=utf-8")
			html := strings.Replace(string(page), "<!--session-->", auth.tokenMeta(r), 1)
			if endpoint == "GET /pilot" {
				html = strings.Replace(html, "<!--pilot-->", `<link rel="stylesheet" href="/pilot.css"><script src="/pilot.js" defer></script>`, 1)
			}
			html = strings.ReplaceAll(html, "__LIMIT__", strconv.Itoa(finance.LocalCSVLimit))
			html = strings.ReplaceAll(html, "__RECORDS__", strconv.Itoa(finance.ReviewRecordLimit))
			_, _ = io.WriteString(w, html)
		})
	}
	for _, name := range []string{"workspace.css", "workspace.js", "review.css", "review.js", "pilot.css", "pilot.js", "demo-bank.csv", "demo-book.csv"} {
		mux.HandleFunc("GET /"+name, func(w http.ResponseWriter, r *http.Request) {
			asset, _ := localAssets.ReadFile("finance_local/" + name)
			if strings.HasSuffix(name, ".csv") {
				w.Header().Set("Content-Type", "text/csv; charset=utf-8")
				w.Header().Set("Content-Disposition", "attachment; filename="+name)
			} else if strings.HasSuffix(name, ".js") {
				w.Header().Set("Content-Type", "text/javascript; charset=utf-8")
			} else {
				w.Header().Set("Content-Type", "text/css; charset=utf-8")
			}
			_, _ = w.Write(asset)
		})
	}
	mux.HandleFunc("POST /api/finance/local", workspace.run)
	mux.HandleFunc("POST /api/finance/review", workspace.run)
	guarded := auth.guard(mux)
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("Content-Security-Policy", "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'")
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Referrer-Policy", "no-referrer")
		w.Header().Set("Cross-Origin-Resource-Policy", "same-origin")
		// No generic file, tool, show-window or query-token routes on this port.
		if !isLoopbackRemote(r) || r.Host != addr || !originAllowed(r) || r.URL.RawQuery != "" {
			writeErr(w, http.StatusForbidden, "请从本次启动的本机工作台操作")
			return
		}
		guarded.ServeHTTP(w, r)
	})
}

type localFinance struct {
	id   string
	gate *safety.Gate
	tool types.Tool
	slot chan struct{}
}

func newLocalFinance() *localFinance {
	reg := registry.New()
	finance.New().Register(reg)
	tool, ok := reg.Get("finance.reconcile_csv")
	if !ok {
		panic("missing reconciliation tool")
	}
	return &localFinance{
		id: newFinanceRunID(), gate: safety.New("interactive", nil, nil, nil, 0),
		tool: tool, slot: make(chan struct{}, 1),
	}
}

type localFinanceRequest struct {
	Preview   bool                     `json:"preview,omitempty"`
	Imports   [2]finance.SourceOptions `json:"imports,omitempty"`
	Bank      []byte                   `json:"bank"`
	Book      []byte                   `json:"book"`
	Confirm   bool                     `json:"confirm"`
	CSVDigest string                   `json:"csv_digest,omitempty"`
	Plan      *finance.ReviewPlan      `json:"plan,omitempty"`
}

type localFinanceReport struct {
	Workspace string              `json:"workspace"`
	RunID     string              `json:"run_id"`
	Result    *finance.Result     `json:"result"`
	Audit     []safety.AuditEntry `json:"audit"`
}

func (s *localFinance) run(w http.ResponseWriter, r *http.Request) {
	// Bound simultaneous decoding and keep each audit pair together.
	select {
	case s.slot <- struct{}{}:
		defer func() { <-s.slot }()
	default:
		writeErr(w, http.StatusTooManyRequests, "正在核对另一批文件，请稍后重试")
		return
	}
	id := newFinanceRunID()
	record := func(action, outcome string) {
		s.gate.Record(safety.AuditEntry{Tool: s.tool.Name(), RequestID: id, Risk: "medium", Action: action,
			Reason: "finance.local", Detail: s.id, Result: outcome})
	}
	// Two base64-encoded inputs plus the small envelope. The payload cannot
	// name a tool, directory, URL, other workspace or prior result.
	limitBytes := int64(3 * finance.LocalCSVLimit)
	isReview := r.URL.Path == "/api/finance/review"
	if isReview {
		limitBytes += 1 << 20
	}
	r.Body = http.MaxBytesReader(w, r.Body, limitBytes)
	var input localFinanceRequest
	dec := json.NewDecoder(r.Body)
	dec.DisallowUnknownFields()
	if err := dec.Decode(&input); err != nil || dec.Decode(new(any)) != io.EOF {
		record("denied", "invalid")
		var limit *http.MaxBytesError
		if errors.As(err, &limit) {
			writeErr(w, http.StatusRequestEntityTooLarge, "文件过大，请分批核对")
		} else {
			writeErr(w, http.StatusBadRequest, "请重新选择两份 CSV 文件")
		}
		return
	}
	if ((!isReview || input.Plan != nil) && (input.Preview || input.Imports != [2]finance.SourceOptions{})) || (!isReview && input.Plan != nil) || (input.CSVDigest != "" && (!isReview || input.Plan == nil)) {
		record("denied", "invalid")
		writeErr(w, http.StatusBadRequest, "请选择逐笔复核入口")
		return
	}
	decision := s.gate.EvaluateStepIn(r.Context(), s.tool, nil, false)
	if decision.Blocked || !input.Confirm || len(decision.Outside) != 0 {
		record("denied", "policy")
		writeErr(w, http.StatusForbidden, "请确认本次仅在本机核对两份文件")
		return
	}
	if len(input.Bank) > finance.LocalCSVLimit || len(input.Book) > finance.LocalCSVLimit {
		record("denied", "size")
		writeErr(w, http.StatusRequestEntityTooLarge, "每份文件最多 %d MiB", finance.LocalCSVLimit>>20)
		return
	}
	if len(input.Bank) > 0 && len(input.Bank) == len(input.Book) && sha256.Sum256(input.Bank) == sha256.Sum256(input.Book) {
		record("denied", "identical_sources")
		writeErr(w, http.StatusUnprocessableEntity, "%s", finance.ErrIdenticalSources)
		return
	}
	record("approved", "local")
	var result *finance.Result
	var review *finance.ReviewReport
	var cols [][]string
	var previews []finance.SourcePreview
	var err error
	switch {
	case !isReview:
		result, err = finance.ReconcileBytes(r.Context(), input.Bank, input.Book)
	case input.Plan == nil:
		previews, err = finance.PreviewSources(r.Context(), input.Bank, input.Book, input.Imports)
		for i, p := range previews {
			if !input.Preview {
				previews[i].Sample = nil
				previews[i].Lines = nil
			}
			cols = append(cols, p.Fields)
		}
	default:
		var report finance.ReviewReport
		report, err = finance.Review(r.Context(), input.Bank, input.Book, *input.Plan)
		review = &report
	}
	if r.Context().Err() != nil {
		record("completed", "cancelled")
		return
	}
	if err != nil {
		record("completed", "failed")
		writeErr(w, http.StatusUnprocessableEntity, "%s", err)
		return
	}
	if input.CSVDigest != "" {
		if review == nil || input.CSVDigest != review.Digest {
			record("completed", "failed")
			writeErr(w, http.StatusConflict, "source_changed")
			return
		}
		table, err := review.ReviewCSV(r.Context())
		if err != nil {
			record("completed", "failed")
			writeErr(w, http.StatusInternalServerError, "csv_failed")
			return
		}
		w.Header().Set("Content-Type", "text/csv; charset=utf-8")
		w.Header().Set("Content-Disposition", "attachment; filename=review.csv")
		if _, err := io.WriteString(w, table); err != nil {
			record("completed", "failed")
			return
		}
		record("completed", "success")
		return
	}
	record("completed", "success")
	audit := s.gate.RecentAudit(2)
	slices.Reverse(audit)
	if isReview {
		writeJSON(w, http.StatusOK, struct {
			Workspace string                  `json:"workspace"`
			RunID     string                  `json:"run_id"`
			Previews  []finance.SourcePreview `json:"previews,omitempty"`
			Columns   [][]string              `json:"columns,omitempty"`
			Report    *finance.ReviewReport   `json:"report,omitempty"`
			Audit     []safety.AuditEntry     `json:"audit"`
		}{s.id, id, previews, cols, review, audit})
		return
	}
	writeJSON(w, http.StatusOK, localFinanceReport{Workspace: s.id, RunID: id, Result: result, Audit: audit})
}
