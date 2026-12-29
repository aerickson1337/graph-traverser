package server

import (
	"bytes"
	"compress/gzip"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"testing/fstest"
)

func TestStatic(t *testing.T) {
	page := strings.Repeat("<p>graph</p>", 100)
	h, err := newStatic(fstest.MapFS{
		"index.html":         {Data: []byte(page)},
		"assets/main-x1.js":  {Data: []byte(strings.Repeat("let a = 1;", 100))},
		"assets/font.woff2":  {Data: []byte(strings.Repeat("w", 1000))},
		"icon.svg":           {Data: []byte("<svg/>")},
		"deep/dir/notes.txt": {Data: []byte("x")},
	}, &Theme{}, &Brand{})
	if err != nil {
		t.Fatal(err)
	}
	get := func(path string, header ...string) *httptest.ResponseRecorder {
		t.Helper()
		r := httptest.NewRequest(http.MethodGet, path, nil)
		for i := 0; i < len(header); i += 2 {
			r.Header.Set(header[i], header[i+1])
		}
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		return w
	}

	t.Run("the page is asked about again, and the same one is a 304", func(t *testing.T) {
		res := get("/")
		if res.Code != http.StatusOK || res.Body.String() != page || res.Header().Get("Cache-Control") != askAgain || res.Header().Get("Content-Type") != "text/html; charset=utf-8" {
			t.Fatalf("got %d %v", res.Code, res.Header())
		}
		etag := res.Header().Get("ETag")
		if again := get("/", "If-None-Match", etag); again.Code != http.StatusNotModified {
			t.Errorf("the same ETag got %d, not 304", again.Code)
		}
	})

	t.Run("hashed files are kept for good", func(t *testing.T) {
		for _, path := range []string{"/assets/main-x1.js", "/assets/font.woff2"} {
			if c := get(path).Header().Get("Cache-Control"); c != forGood {
				t.Errorf("%s: Cache-Control %q", path, c)
			}
		}
		if c := get("/icon.svg").Header().Get("Cache-Control"); c != askAgain {
			t.Errorf("icon.svg: Cache-Control %q", c)
		}
	})

	t.Run("gzip if asked for, and if it is smaller", func(t *testing.T) {
		plain := get("/assets/main-x1.js")
		zipped := get("/assets/main-x1.js", "Accept-Encoding", "br, gzip")
		if plain.Header().Get("Content-Encoding") != "" || zipped.Header().Get("Content-Encoding") != "gzip" {
			t.Fatalf("Content-Encoding %q and %q", plain.Header().Get("Content-Encoding"), zipped.Header().Get("Content-Encoding"))
		}
		if plain.Header().Get("ETag") == zipped.Header().Get("ETag") || zipped.Header().Get("Vary") != "Accept-Encoding" {
			t.Errorf("ETags %q and %q, Vary %q", plain.Header().Get("ETag"), zipped.Header().Get("ETag"), zipped.Header().Get("Vary"))
		}
		z, err := gzip.NewReader(zipped.Body)
		if err != nil {
			t.Fatal(err)
		}
		unzipped, err := io.ReadAll(z)
		if err != nil || !bytes.Equal(unzipped, plain.Body.Bytes()) {
			t.Error("the gzipped file is not the file")
		}
		for _, path := range []string{"/assets/font.woff2", "/icon.svg"} { // compressed already, and too small
			if e := get(path, "Accept-Encoding", "gzip").Header().Get("Content-Encoding"); e != "" {
				t.Errorf("%s: Content-Encoding %q", path, e)
			}
		}
		if e := get("/", "Accept-Encoding", "gzip;q=0").Header().Get("Content-Encoding"); e != "" {
			t.Errorf("gzip;q=0 got Content-Encoding %q", e)
		}
	})

	t.Run("what is not there is a 404", func(t *testing.T) {
		for _, path := range []string{"/nothing.js", "/deep/", "/assets", "/../index.html"} {
			if code := get(path).Code; code != http.StatusNotFound {
				t.Errorf("%s: %d", path, code)
			}
		}
		if code := get("/deep/dir/notes.txt").Code; code != http.StatusOK {
			t.Errorf("notes.txt: %d", code)
		}
	})
}

func TestAcceptsGzip(t *testing.T) {
	for header, want := range map[string]bool{
		"":                  false,
		"gzip":              true,
		"br, GZIP":          true,
		"gzip;q=0":          false,
		"gzip; q=0.0":       false,
		"gzip;q=0.5":        true,
		"x-gzip":            true,
		"*":                 true,
		"*;q=0":             false,
		"gzip;q=0, *":       false,
		"identity, deflate": false,
		"gzip;q=nonsense":   false,
	} {
		r := httptest.NewRequest(http.MethodGet, "/", nil)
		r.Header.Set("Accept-Encoding", header)
		if got := acceptsGzip(r); got != want {
			t.Errorf("%q: %v", header, got)
		}
	}
}
