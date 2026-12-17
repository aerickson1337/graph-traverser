package server

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"time"

	"github.com/aerickson1337/graph-traverser/internal/graph"
	"github.com/aerickson1337/graph-traverser/internal/gremlin"
)

// badRequest marks an error as the fault of the request, not of the graph.
type badRequest struct{ error }

func bad(text string) error { return badRequest{errors.New(text)} }

// answer makes a handler from a function that takes a JSON body and returns what to send.
func answer[In any](f func(context.Context, *In) (any, error)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		in := new(In)
		dec := json.NewDecoder(http.MaxBytesReader(w, r.Body, maxBody))
		dec.DisallowUnknownFields()
		if err := dec.Decode(in); err != nil {
			fail(w, http.StatusBadRequest, fmt.Errorf("bad request: %w", err))
			return
		}
		out, err := f(r.Context(), in)
		reply(w, out, err)
	}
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

func send(w http.ResponseWriter, code int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(code)
	if err := json.NewEncoder(w).Encode(v); err != nil {
		slog.Debug("could not send the answer", "err", err) // the browser went away
	}
}

func fail(w http.ResponseWriter, code int, err error) {
	send(w, code, map[string]any{"error": err.Error()})
}

// reply sends v, or the right status for err.
func reply(w http.ResponseWriter, v any, err error) {
	var conflict *graph.Conflict
	var request badRequest
	switch {
	case err == nil:
		send(w, http.StatusOK, v)
	case errors.As(err, &request):
		fail(w, http.StatusBadRequest, err)
	case errors.Is(err, errConsoleOff):
		fail(w, http.StatusForbidden, err)
	case errors.As(err, &conflict):
		send(w, http.StatusConflict, map[string]any{"error": err.Error(), "keys": conflict.Keys, "current": conflict.Current})
	case errors.Is(err, gremlin.ErrNotFound):
		fail(w, http.StatusNotFound, err)
	case errors.Is(err, gremlin.ErrUnavailable):
		slog.Warn("gremlin server unreachable", "err", err)
		fail(w, http.StatusServiceUnavailable, err)
	default:
		fail(w, http.StatusUnprocessableEntity, err)
	}
}

// sendTagged lets a polling browser skip a body it already has.
func sendTagged(w http.ResponseWriter, r *http.Request, v any, err error) {
	if err != nil {
		reply(w, nil, err)
		return
	}
	var buf bytes.Buffer
	if err := json.NewEncoder(&buf).Encode(v); err != nil {
		fail(w, http.StatusInternalServerError, err)
		return
	}
	sum := sha256.Sum256(buf.Bytes())
	w.Header().Set("ETag", `"`+hex.EncodeToString(sum[:16])+`"`)
	w.Header().Set("Content-Type", "application/json")
	http.ServeContent(w, r, "", time.Time{}, bytes.NewReader(buf.Bytes()))
}
