package finance

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"slices"
	"time"
)

const ReviewRules = "gleam-pair/v1"
const candidatePreview = 20

// Decisions refer to logical CSV record numbers. Line additionally identifies
// the physical source line in a file with quoted newlines or blank lines.
type Decision struct {
	Action string `json:"action"`
	Bank   int    `json:"bank,omitempty"`
	Book   int    `json:"book,omitempty"`
	Reason string `json:"reason"`
	At     string `json:"at"`
}

type ReviewPlan struct {
	Bank      Mapping    `json:"bank"`
	Book      Mapping    `json:"book"`
	SourceID  string     `json:"source_id,omitempty"`
	Decisions []Decision `json:"decisions,omitempty"`
}

type ReviewReport struct {
	Version    string     `json:"version"`
	SourceID   string     `json:"source_id"`
	Bank       Sheet      `json:"bank"`
	Book       Sheet      `json:"book"`
	Delta      int64      `json:"book_minus_bank_cents,string"`
	Automatic  int        `json:"automatic"`
	Manual     int        `json:"manual"`
	Pending    int        `json:"pending_rows"`
	Exceptions int        `json:"invalid_rows"`
	Decisions  []Decision `json:"decisions"`
	Digest     string     `json:"digest,omitempty"`
}

func fingerprint(v any) string {
	// The schema consists entirely of strings, slices and integer fields.
	raw, _ := json.Marshal(v)
	sum := sha256.Sum256(raw)
	return hex.EncodeToString(sum[:])
}

type pairKey struct {
	day    string
	amount int64
}

func (r *Entry) key() pairKey { return pairKey{r.Date, r.Cents} }

func referenceIndex(rows []Entry) map[string][]int {
	m := map[string][]int{}
	for i, r := range rows {
		if r.Reference != "" {
			m[r.Reference] = append(m[r.Reference], i)
		}
	}
	return m
}

func classify(rows, other []Entry, local, remote map[string][]int) {
	for i := range rows {
		r := &rows[i]
		if r.Problem != "" || r.Reference == "" {
			continue
		}
		here, there := local[r.Reference], remote[r.Reference]
		if len(here) > 1 || len(there) > 1 {
			r.State = "conflict"
			r.Reason = "duplicate_reference"
			if len(here) == 1 && len(there) > 1 {
				r.Reason = "one_to_many"
			}
			if len(here) > 1 && len(there) == 1 {
				r.Reason = "many_to_one"
			}
			continue
		}
		if len(there) != 1 {
			continue
		}
		peer := other[there[0]]
		r.Peer = peer.Record
		r.State = "difference"
		switch {
		case peer.Problem != "":
			r.Reason = "invalid_peer"
		case r.Direction != peer.Direction:
			r.Reason = "direction_mismatch"
		case r.Cents != peer.Cents:
			r.Reason = "amount_mismatch"
		case r.Date != peer.Date:
			r.Reason = "date_mismatch"
		default:
			r.State = "automatic"
			r.Reason = "unique_reference"
		}
	}
}

func getEntry(s *Sheet, n int) *Entry {
	if n < 2 || n-2 >= len(s.Entries) {
		return nil
	}
	return &s.Entries[n-2]
}

func (r *ReviewReport) apply(ctx context.Context) (map[int]map[int]bool, map[int]map[int]bool, error) {
	bankReject, bookReject := map[int]map[int]bool{}, map[int]map[int]bool{}
	type change struct {
		bank, book       *Entry
		oldBank, oldBook Entry
		rejected         bool
	}
	var history []change
	var prev time.Time
	bad := errors.New("invalid_decision")
	for i, a := range r.Decisions {
		if err := ctx.Err(); err != nil {
			return nil, nil, err
		}
		at, err := time.Parse(time.RFC3339Nano, a.At)
		if err != nil || at.Before(prev) {
			return nil, nil, fmt.Errorf("invalid_time_%d", i+1)
		}
		prev = at
		left, right := getEntry(&r.Bank, a.Bank), getEntry(&r.Book, a.Book)
		if (a.Bank != 0 && left == nil) || (a.Book != 0 && right == nil) {
			return nil, nil, bad
		}
		var c change
		if left != nil {
			c.bank = left
			c.oldBank = *left
		}
		if right != nil {
			c.book = right
			c.oldBook = *right
		}
		switch a.Action {
		case "undo":
			if a.Reason != "correction" || a.Bank != 0 || a.Book != 0 || len(history) == 0 {
				return nil, nil, bad
			}
			last := history[len(history)-1]
			history = history[:len(history)-1]
			if last.bank != nil {
				*last.bank = last.oldBank
			}
			if last.book != nil {
				*last.book = last.oldBook
			}
			if last.rejected {
				delete(bankReject[last.bank.Record], last.book.Record)
				delete(bookReject[last.book.Record], last.bank.Record)
			}
			continue
		case "confirm", "reject":
			if left == nil || right == nil || left.State != "" || right.State != "" || left.key() != right.key() ||
				(left.Reference != "" && right.Reference != "") || bankReject[a.Bank][a.Book] {
				return nil, nil, fmt.Errorf("pair_conflict_%d", i+1)
			}
			if a.Action == "reject" {
				if a.Reason != "different_transaction" {
					return nil, nil, bad
				}
				if bankReject[a.Bank] == nil {
					bankReject[a.Bank] = map[int]bool{}
				}
				if bookReject[a.Book] == nil {
					bookReject[a.Book] = map[int]bool{}
				}
				bankReject[a.Bank][a.Book] = true
				bookReject[a.Book][a.Bank] = true
				c.rejected = true
			} else {
				if a.Reason != "voucher_checked" {
					return nil, nil, bad
				}
				left.Peer = right.Record
				right.Peer = left.Record
				left.State = "manual"
				right.State = "manual"
				left.Reason = a.Reason
				right.Reason = a.Reason
			}
		case "unmatched":
			if (left == nil) == (right == nil) || a.Reason != "no_counterpart" {
				return nil, nil, bad
			}
			row := left
			if row == nil {
				row = right
			}
			if row.State == "automatic" || row.State == "manual" || row.State == "invalid" || row.State == "unmatched" {
				return nil, nil, bad
			}
			if row.Reason == "" {
				row.Reason = a.Reason
			}
			row.State = "unmatched"
		default:
			return nil, nil, bad
		}
		history = append(history, c)
	}
	return bankReject, bookReject, nil
}

// Keep a bounded preview even if a whole statement has the same date and
// amount. Matching and validation use the full bucket, including later rows.
func candidates(ctx context.Context, rows, peers []Entry, rejected map[int]map[int]bool) error {
	all, blank := map[pairKey][]int{}, map[pairKey][]int{}
	for i, p := range peers {
		if p.State != "" && p.State != "candidate" && p.State != "pending" {
			continue
		}
		all[p.key()] = append(all[p.key()], i)
		if p.Reference == "" {
			blank[p.key()] = append(blank[p.key()], i)
		}
	}
	for i := range rows {
		if err := ctx.Err(); err != nil {
			return err
		}
		r := &rows[i]
		if r.State != "" {
			continue
		}
		pool := all[r.key()]
		if r.Reference != "" {
			pool = blank[r.key()]
		}
		denied := rejected[r.Record]
		r.CandidateCount = len(pool)
		for n := range denied {
			peer := &peers[n-2]
			if peer.State == "" || peer.State == "candidate" || peer.State == "pending" {
				r.CandidateCount--
			}
		}
		for _, j := range pool {
			if !denied[peers[j].Record] {
				r.Candidates = append(r.Candidates, peers[j].Record)
			}
			if len(r.Candidates) == candidatePreview {
				break
			}
		}
		if r.CandidateCount == 0 {
			r.State = "pending"
			r.Reason = "no_pair"
			if len(denied) > 0 {
				r.Reason = "rejected"
			}
		} else {
			r.State = "candidate"
			r.Reason = "date_amount_direction"
			if r.CandidateCount > 1 {
				r.Reason = "multiple_candidates"
			}
		}
	}
	return nil
}

// Review deterministically reproduces all results and decisions from two
// immutable inputs. A changed mapping or file starts a new review.
func Review(ctx context.Context, bank, book []byte, plan ReviewPlan) (ReviewReport, error) {
	var empty ReviewReport
	if plan.Bank.Currency != plan.Book.Currency {
		return empty, errors.New("different_currencies")
	}
	if len(plan.Decisions) > 4000 {
		return empty, errors.New("decision_limit")
	}
	a, err := readSheet(ctx, bank, plan.Bank)
	if err != nil {
		return empty, fmt.Errorf("bank_%w", err)
	}
	b, err := readSheet(ctx, book, plan.Book)
	if err != nil {
		return empty, fmt.Errorf("book_%w", err)
	}
	if a.Source.SHA256 == b.Source.SHA256 {
		return empty, ErrIdenticalSources
	}
	if (a.Net < 0 && b.Net > math.MaxInt64+a.Net) || (a.Net > 0 && b.Net < math.MinInt64+a.Net) {
		return empty, errors.New("delta_overflow")
	}
	source := fingerprint([]any{ReviewRules, a.Source.SHA256, b.Source.SHA256, plan.Bank, plan.Book})
	if (len(plan.Decisions) > 0 || plan.SourceID != "") && plan.SourceID != source {
		return empty, errors.New("source_changed")
	}
	r := ReviewReport{Version: ReviewRules, SourceID: source, Bank: a, Book: b, Delta: b.Net - a.Net, Exceptions: a.Invalid + b.Invalid, Decisions: slices.Clone(plan.Decisions)}
	ai, bi := referenceIndex(a.Entries), referenceIndex(b.Entries)
	classify(a.Entries, b.Entries, ai, bi)
	classify(b.Entries, a.Entries, bi, ai)
	ra, rb, err := r.apply(ctx)
	if err != nil {
		return empty, err
	}
	if err = candidates(ctx, a.Entries, b.Entries, ra); err != nil {
		return empty, err
	}
	if err = candidates(ctx, b.Entries, a.Entries, rb); err != nil {
		return empty, err
	}
	for side, entries := range [][]Entry{a.Entries, b.Entries} {
		for _, e := range entries {
			switch e.State {
			case "automatic":
				if side == 0 {
					r.Automatic++
				}
			case "manual":
				if side == 0 {
					r.Manual++
				}
			case "unmatched", "invalid":
			default:
				r.Pending++
			}
		}
	}
	if len(r.Decisions) == 0 {
		r.Decisions = []Decision{}
	}
	r.Digest = fingerprint(r)
	if err := ctx.Err(); err != nil {
		return empty, err
	}
	return r, nil
}
