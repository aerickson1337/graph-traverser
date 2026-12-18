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
	out := Info{
		URL: shown, Source: s.Source, ReadOnly: s.ReadOnly, Console: s.Console,
		Limit: s.Limit, Neighbors: neighborRows, Version: s.Version, Connected: true,
	}
	ctx, cancel := context.WithTimeout(r.Context(), 15*time.Second)
	defer cancel()
	tx, err := s.db.Transactions(ctx)
	if err != nil {
		out.Connected, out.Error = false, err.Error()
	}
	out.Transactions = tx
	send(w, http.StatusOK, out)
}

func (s *server) load(w http.ResponseWriter, r *http.Request) {
	snap, err := s.db.Load(r.Context(), s.Limit)
	sendTagged(w, r, snap, err)
}

func (s *server) schema(w http.ResponseWriter, r *http.Request) {
	out, err := s.db.Schema(r.Context(), s.Limit)
	sendTagged(w, r, out, err)
}

func (s *server) subgraph(ctx context.Context, in *SubgraphRequest) (any, error) {
	ids, err := given(in.IDs...)
	if err != nil {
		return nil, err
	}
	return s.db.Subgraph(ctx, ids, in.Expand.value, neighborRows)
}

func (s *server) search(ctx context.Context, in *graph.Query) (any, error) {
	in.Text = strings.TrimSpace(in.Text)
	if err := in.Validate(); err != nil {
		return nil, badRequest{err}
	}
	return s.db.Search(ctx, *in, searchRows)
}
