package server

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"time"

	"github.com/aerickson1337/graph-traverser/internal/graph"
	"github.com/aerickson1337/graph-traverser/internal/gremlin"
)

// badRequest marks an error as the fault of the request, not of the graph.
type badRequest struct{ error }

func bad(text string) error { return badRequest{errors.New(text)} }

// answer makes a handler from a function that takes a JSON body and returns what to send.
func answer[In any](s *server, f func(context.Context, *In) (any, error)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		in := new(In)
		if err := decode(w, r, in); err != nil {
			s.reply(w, nil, err)
			return
		}
		out, err := f(r.Context(), in)
		s.reply(w, out, err)
	}
}

// decode reads the JSON body of r into in.
func decode(w http.ResponseWriter, r *http.Request, in any) error {
	dec := json.NewDecoder(http.MaxBytesReader(w, r.Body, maxBody))
	dec.DisallowUnknownFields()
	if err := dec.Decode(in); err != nil {
		return badRequest{fmt.Errorf("bad request: %w", err)}
	}
	return nil
}

// id is the id of an element in a request. It may be missing.
type id struct{ value any }

func (i *id) UnmarshalJSON(b []byte) (err error) {
	i.value, err = graph.Decode(b)
	return err
}

// given returns the values of ids that may not be missing.
func given(ids ...id) ([]any, error) {
	out := make([]any, len(ids))
	for i, one := range ids {
		if one.value == nil {
			return nil, bad("an id is missing")
		}
		out[i] = one.value
	}
	return out, nil
}

func (s *server) send(w http.ResponseWriter, code int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(code)
	if err := json.NewEncoder(w).Encode(v); err != nil {
		s.Logger.Debug("could not send the answer", "err", err) // the browser went away
	}
}

func (s *server) fail(w http.ResponseWriter, code int, err error) {
	s.send(w, code, Failure{err.Error()})
}

// reply sends v, or the right status for err.
func (s *server) reply(w http.ResponseWriter, v any, err error) {
	var conflict *graph.Conflict
	var request badRequest
	switch {
	case err == nil:
		s.send(w, http.StatusOK, v)
	case errors.As(err, &request):
		s.fail(w, http.StatusBadRequest, err)
	case errors.Is(err, errConsoleOff):
		s.fail(w, http.StatusForbidden, err)
	case errors.As(err, &conflict):
		s.send(w, http.StatusConflict, ConflictFailure{Failure{err.Error()}, conflict.Keys, conflict.Current})
	case errors.Is(err, gremlin.ErrNotFound), errors.Is(err, errNoView):
		s.fail(w, http.StatusNotFound, err)
	case errors.Is(err, gremlin.ErrTimeout):
		s.fail(w, http.StatusGatewayTimeout, err)
	case errors.Is(err, gremlin.ErrBusy):
		w.Header().Set("Retry-After", "1")
		s.fail(w, http.StatusServiceUnavailable, err)
	case errors.Is(err, errStopped):
		s.fail(w, http.StatusServiceUnavailable, err)
	case errors.Is(err, gremlin.ErrUnavailable):
		s.Logger.Warn("gremlin server unreachable", "err", err)
		s.fail(w, http.StatusServiceUnavailable, s.told(err))
	default:
		s.fail(w, http.StatusUnprocessableEntity, err)
	}
}

// sendTagged lets a polling browser skip a body it already has.
func (s *server) sendTagged(w http.ResponseWriter, r *http.Request, v any, err error) {
	if err != nil {
		s.reply(w, nil, err)
		return
	}
	var buf bytes.Buffer
	if err := json.NewEncoder(&buf).Encode(v); err != nil {
		s.fail(w, http.StatusInternalServerError, err)
		return
	}
	sum := sha256.Sum256(buf.Bytes())
	w.Header().Set("ETag", `"`+hex.EncodeToString(sum[:16])+`"`)
	w.Header().Set("Content-Type", "application/json")
	http.ServeContent(w, r, "", time.Time{}, bytes.NewReader(buf.Bytes()))
}
