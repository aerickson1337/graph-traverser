package server

import (
	"context"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/aerickson1337/graph-traverser/internal/graph"
)

func (s *server) info(w http.ResponseWriter, r *http.Request) {
	shown := s.GremlinURL
	if u, err := url.Parse(shown); err == nil {
		u.User, u.RawQuery = nil, ""
		shown = u.String()
	}
	if s.hides(r, PartAddress) {
		shown = ""
	}
	out := Info{
		Hidden: s.hidden(r), Colors: s.Theme.Labels,
		URL: shown, Source: s.Source, ReadOnly: !s.may(r, ActionEdit), Console: s.Console,
		Import: s.may(r, ActionImport), Generate: s.may(r, ActionGenerate),
		Limit: s.Limit, Views: append([]graph.View{}, s.Views...), Neighbors: neighborRows, Version: s.Version, Connected: true, Caption: s.Caption,
	}
	if out.Colors == nil {
		out.Colors = map[string]string{}
	}
	if out.Caption.Keys == nil {
		out.Caption = Caption{Keys: []string{}, ByLabel: map[string]string{}}
	}
	if !s.may(r, ActionConsole) {
		out.Console = ConsoleOff // what this request sees; the console itself says why
	}
	ctx, cancel := context.WithTimeout(r.Context(), 15*time.Second)
	defer cancel()
	err := s.db.Check(ctx)
	if err == nil {
		out.Transactions, err = s.db.Transactions(ctx)
	}
	if err != nil {
		out.Connected, out.Error = false, s.told(err).Error()
	}
	s.send(w, http.StatusOK, out)
}

func (s *server) schema(w http.ResponseWriter, r *http.Request) {
	out, err := s.db.Schema(r.Context(), s.Limit)
	s.sendTagged(w, r, out, err)
}

// subgraph answers POST /api/subgraph. Every page that shows a part of a large
// graph asks for it every few seconds, and mostly nothing has changed.
func (s *server) subgraph(w http.ResponseWriter, r *http.Request) {
	in := new(SubgraphRequest)
	if err := decode(w, r, in); err != nil {
		s.reply(w, nil, err)
		return
	}
	ids, err := given(in.IDs...)
	if err != nil {
		s.reply(w, nil, err)
		return
	}
	var out *graph.Snapshot
	if whole, wrong := s.watch.whole(in.View); wrong != nil {
		err = wrong
	} else if !whole {
		out, err = s.beyond(r, in, ids)
	} else {
		out, err = s.db.Subgraph(r.Context(), ids, in.Expand.value, neighborRows)
	}
	if err != nil {
		s.reply(w, nil, err)
		return
	}
	s.sendUnlessKnown(w, r, out, in.Known)
}

// sendUnlessKnown sends v with its ETag, gzipped if the browser takes that, or
// only 204 if known is that ETag. HTTP has no 304 for a POST.
func (s *server) sendUnlessKnown(w http.ResponseWriter, r *http.Request, v any, known string) {
	body, etag, err := tagged(v)
	if err != nil {
		s.fail(w, http.StatusInternalServerError, err)
		return
	}
	if known != "" && etagMatches(known, etag) {
		w.WriteHeader(http.StatusNoContent)
		return
	}
	h := w.Header()
	h.Set("Content-Type", "application/json")
	h.Add("Vary", "Accept-Encoding")
	body, etag, encoding := (&reading{body: body, etag: etag}).encoded(r)
	if encoding != "" {
		h.Set("Content-Encoding", encoding)
	}
	h.Set("ETag", etag)
	if _, err := w.Write(body); err != nil {
		s.Logger.Debug("could not send the answer", "err", err) // the browser went away
	}
}

func (s *server) search(ctx context.Context, in *graph.Query) (any, error) {
	in.Text = strings.TrimSpace(in.Text)
	if err := in.Validate(); err != nil {
		return nil, badRequest{err}
	}
	return s.db.Search(ctx, *in, searchRows)
}
