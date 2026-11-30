package types

import (
	"reflect"
	"strings"
	"testing"
)

func TestNextReference(t *testing.T) {
	cases := []struct {
		name      string
		input     string
		wantStart int
		wantEnd   int
		wantRef   string
		wantOK    bool
	}{
		{name: "exact dollar", input: "$ref:s1.text", wantStart: 0, wantEnd: 12, wantRef: "s1.text", wantOK: true},
		{name: "embedded dollar", input: "统计：$ref:s1.counts，完成", wantStart: 9, wantEnd: 23, wantRef: "s1.counts", wantOK: true},
		{name: "embedded brace", input: "值={ref:s2.entries}", wantStart: 4, wantEnd: 20, wantRef: "s2.entries", wantOK: true},
		{name: "first of mixed", input: "{ref:s1} then $ref:s2", wantStart: 0, wantEnd: 8, wantRef: "s1", wantOK: true},
		{name: "empty dollar", input: "$ref:，完成", wantOK: false},
		{name: "unclosed brace", input: "{ref:s1", wantOK: false},
		{name: "ordinary text", input: "统计完成", wantOK: false},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			start, end, ref, ok := NextReference(tc.input)
			if start != tc.wantStart || end != tc.wantEnd || ref != tc.wantRef || ok != tc.wantOK {
				t.Fatalf("NextReference(%q) = (%d, %d, %q, %v), want (%d, %d, %q, %v)",
					tc.input, start, end, ref, ok, tc.wantStart, tc.wantEnd, tc.wantRef, tc.wantOK)
			}
		})
	}
}

func TestNextReferenceSkipsUnclosedBrace(t *testing.T) {
	for _, tc := range []struct {
		name, input, marker, ref string
	}{
		{name: "dollar after unclosed brace", input: "{ref:未闭合，结果 $ref:s1.text", marker: "$ref:", ref: "s1.text"},
		{name: "brace after unclosed brace", input: "{ref:未闭合，结果 {ref:s2.entries}", marker: "{ref:", ref: "s2.entries"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			start, end, ref, ok := NextReference(tc.input)
			if !ok || ref != tc.ref {
				t.Fatalf("NextReference(%q) = (%d, %d, %q, %v), want reference %q", tc.input, start, end, ref, ok, tc.ref)
			}
			if want := strings.Index(tc.input, tc.ref) - len(tc.marker); start != want {
				t.Fatalf("start = %d, want %d", start, want)
			}
		})
	}
}

func TestValidateStepGraphEmbeddedDollarReference(t *testing.T) {
	steps := []Step{
		{ID: "s1", Tool: "producer"},
		{ID: "s2", Tool: "reply", Args: map[string]any{"text": "统计：$ref:s1.counts"}},
	}
	if err := ValidateStepGraph(steps); err != nil {
		t.Fatalf("embedded reference should be valid: %v", err)
	}
	steps[1].Args["text"] = "统计：$ref:missing.counts"
	if err := ValidateStepGraph(steps); err == nil {
		t.Fatal("unknown embedded reference must be rejected")
	}
}

func TestArgumentDependenciesNestedReferences(t *testing.T) {
	got := argumentDependencies(map[string]any{
		"text":   "a $ref:s1.counts b {ref:s2.entries}",
		"nested": []any{map[string]any{"whole": "$ref:s3"}},
	})
	want := []string{"s3", "s1", "s2"}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("dependencies = %v, want %v", got, want)
	}
}
