package server

import (
	"bytes"
	"compress/gzip"
	"crypto/sha256"
	"encoding/base64"
	"io/fs"
	"mime"
	"net/http"
	"path"
	"strconv"
	"strings"
	"time"
)

// What the build puts in web/dist. Files under assets/ carry a hash of their
// content in their names, so a browser may keep them for good; the rest, such
// as index.html, it asks about again each time, and gets a 304 if they are the same.
const (
	hashedDir = "assets/"
	forGood   = "public, max-age=31536000, immutable"
	askAgain  = "no-cache"
)

// A scratch image has no /etc/mime.types, and Go knows only some types by itself.
var types = map[string]string{
	".html":  "text/html; charset=utf-8",
	".js":    "text/javascript; charset=utf-8",
	".css":   "text/css; charset=utf-8",
	".svg":   "image/svg+xml",
	".txt":   "text/plain; charset=utf-8",
	".woff2": "font/woff2",
}

type asset struct {
	plain, gzipped []byte // gzipped is nil if it would not be smaller
	etag, typ      string
	cache          string
}

// static serves files that do not change while the program runs. It reads and
// gzips each one once, at the start.
type static map[string]*asset

func newStatic(files fs.FS, theme *Theme, brand *Brand) (static, error) {
	s := static{}
	err := fs.WalkDir(files, ".", func(name string, d fs.DirEntry, err error) error {
		if err != nil || d.IsDir() {
			return err
		}
		data, err := fs.ReadFile(files, name)
		if err != nil {
			return err
		}
		if name == "index.html" {
			if data, err = theme.dressed(data); err != nil {
				return err
			}
			if data, err = brand.dressed(data); err != nil {
				return err
			}
		}
		s["/"+name], err = newAsset(name, data)
		return err
	})
	return s, err
}

func newAsset(name string, data []byte) (*asset, error) {
	sum := sha256.Sum256(data)
	a := &asset{plain: data, etag: `"` + base64.RawURLEncoding.EncodeToString(sum[:12]) + `"`, typ: typeOf(name), cache: askAgain}
	if strings.HasPrefix(name, hashedDir) {
		a.cache = forGood
	}
	if a.typ == "font/woff2" { // already compressed
		return a, nil
	}
	var err error
	a.gzipped, err = gzipped(data)
	return a, err
}

func typeOf(name string) string {
	if t, ok := types[path.Ext(name)]; ok {
		return t
	}
	return mime.TypeByExtension(path.Ext(name))
}

func gzipped(data []byte) ([]byte, error) { return gzipAt(data, gzip.BestCompression) }

// gzipAt compresses data at level, and returns nil if that would not make it
// clearly smaller.
func gzipAt(data []byte, level int) ([]byte, error) {
	var b bytes.Buffer
	z, err := gzip.NewWriterLevel(&b, level)
	if err != nil {
		return nil, err
	}
	if _, err = z.Write(data); err != nil {
		return nil, err
	}
	if closeErr := z.Close(); closeErr != nil {
		return nil, closeErr
	}
	if b.Len() >= len(data)*9/10 {
		return nil, nil
	}
	return b.Bytes(), nil
}

func (s static) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	name := r.URL.Path
	if strings.HasSuffix(name, "/") {
		name += "index.html"
	}
	a, ok := s[name]
	if !ok {
		http.NotFound(w, r)
		return
	}
	h := w.Header()
	h.Set("Content-Type", a.typ)
	h.Set("Cache-Control", a.cache)
	body, etag := a.plain, a.etag
	if a.gzipped != nil {
		h.Add("Vary", "Accept-Encoding")
		if acceptsGzip(r) {
			// Another body, so another ETag.
			body, etag = a.gzipped, strings.TrimSuffix(a.etag, `"`)+`-gz"`
			h.Set("Content-Encoding", "gzip")
		}
	}
	h.Set("ETag", etag)
	http.ServeContent(w, r, "", time.Time{}, bytes.NewReader(body))
}

// acceptsGzip reports whether the request takes gzip, which every browser does:
// gzip or x-gzip named with a q above 0, or * if gzip is not named.
func acceptsGzip(r *http.Request) bool {
	star := false
	for part := range strings.SplitSeq(r.Header.Get("Accept-Encoding"), ",") {
		coding, params, _ := strings.Cut(part, ";")
		switch strings.ToLower(strings.TrimSpace(coding)) {
		case "gzip", "x-gzip":
			return quality(params) > 0
		case "*":
			star = quality(params) > 0
		}
	}
	return star
}

// quality is the q of an Accept-Encoding entry: 1 if it has none, 0 if it cannot be read.
func quality(params string) float64 {
	for p := range strings.SplitSeq(params, ";") {
		name, value, _ := strings.Cut(strings.TrimSpace(p), "=")
		if strings.EqualFold(strings.TrimSpace(name), "q") {
			q, err := strconv.ParseFloat(strings.TrimSpace(value), 64)
			if err != nil {
				return 0
			}
			return q
		}
	}
	return 1
}
