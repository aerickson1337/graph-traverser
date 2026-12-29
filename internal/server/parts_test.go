package server

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"testing"
)

func ask(t *testing.T, h http.Handler, path, role string) (int, string) {
	t.Helper()
	r := httptest.NewRequest(http.MethodGet, "http://localhost"+path, nil)
	r.Header.Set("X-Role", role)
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	return w.Code, w.Body.String()
}

// Which parts there are, for each way to run the viewer and each kind of user.
func TestHiddenParts(t *testing.T) {
	editors := func(r *http.Request, _ string) bool { return r.Header.Get("X-Role") == "editor" }
	all := []string{PartTable, PartSchema, PartHistory, PartExport, PartAddress}
	for name, c := range map[string]struct {
		cfg            Config
		editor, reader []string
	}{
		"the program":                    {Config{}, nil, nil},
		"the program, read-only":         {Config{ReadOnly: true}, nil, nil},
		"the program, with some hidden":  {Config{Hide: []string{PartExport, PartHistory}}, []string{PartHistory, PartExport}, []string{PartHistory, PartExport}},
		"embedded":                       {Config{Embedded: true}, []string{PartAddress}, []string{PartAddress}},
		"embedded, read-only":            {Config{Embedded: true, ReadOnly: true}, []string{PartExport, PartAddress}, []string{PartExport, PartAddress}},
		"embedded, with editors":         {Config{Embedded: true, Allow: editors}, []string{PartAddress}, []string{PartExport, PartAddress}},
		"embedded, with both shown":      {Config{Embedded: true, ReadOnly: true, Show: []string{PartExport, PartAddress}}, nil, nil},
		"embedded, with everything gone": {Config{Embedded: true, Hide: all}, all, all},
	} {
		c.cfg.GremlinURL = "ws://127.0.0.1:1/gremlin"
		h := handler(c.cfg)
		for role, want := range map[string][]string{"editor": c.editor, "reader": c.reader} {
			_, body := ask(t, h, "/api/info", role)
			var got Info
			if err := json.Unmarshal([]byte(body), &got); err != nil {
				t.Fatal(err)
			}
			if !slices.Equal(got.Hidden, want) {
				t.Errorf("%s, %s: hidden are %v, want %v", name, role, got.Hidden, want)
			}
			if slices.Contains(want, PartAddress) != (got.URL == "") {
				t.Errorf("%s, %s: the address is %q", name, role, got.URL)
			}
			code := http.StatusServiceUnavailable // it got through to the database, which is not there
			if slices.Contains(want, PartExport) {
				code = http.StatusForbidden
			}
			if got, _ := ask(t, h, "/api/export", role); got != code {
				t.Errorf("%s, %s: export answers %d, want %d", name, role, got, code)
			}
		}
	}
}

// Why the database cannot be reached names its address, on every endpoint.
func TestHiddenAddressInErrors(t *testing.T) {
	const address = "127.0.0.1:1"
	for _, path := range []string{"/api/info", "/api/graph", "/api/schema", "/api/export", "/api/export/schema"} {
		url := address + "/gremlin"
		if _, body := ask(t, handler(Config{GremlinURL: "ws://" + url}), path, ""); !strings.Contains(body, address) {
			t.Errorf("%s: the program does not say where the database is: %s", path, body)
		}
		if _, body := ask(t, handler(Config{GremlinURL: "ws://" + url, Embedded: true}), path, ""); strings.Contains(body, address) || !strings.Contains(body, "cannot reach the Gremlin server") {
			t.Errorf("%s, embedded: %s", path, body)
		}
	}
}

func TestCheckParts(t *testing.T) {
	if err := CheckParts([]string{PartExport}, []string{PartSchema, PartTable}); err != nil {
		t.Error(err)
	}
	if err := CheckParts(nil, []string{"tabel"}); err == nil || !strings.Contains(err.Error(), "table, schema") {
		t.Errorf("an unknown part: %v", err)
	}
	if err := CheckParts([]string{PartExport}, []string{PartExport}); err == nil {
		t.Error("shown and hidden: no error")
	}
}
