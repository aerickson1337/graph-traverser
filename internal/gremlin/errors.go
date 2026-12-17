package gremlin

import (
	"errors"
	"regexp"
	"strings"
)

var (
	// ErrNotFound means the element no longer exists.
	ErrNotFound = errors.New("this element no longer exists")
	// ErrUnavailable means the Gremlin endpoint could not be reached.
	ErrUnavailable = errors.New("cannot reach the Gremlin server")
	// ErrBusy means the graph changed while it was read or written. Nothing is wrong with it.
	ErrBusy = errors.New("someone else changed the graph at the same moment. Try again")
)

// isConnectionError separates a broken connection from a query the server refused.
// The driver reports a refused query as E0502.
func isConnectionError(err error) bool {
	if err == nil || strings.Contains(err.Error(), "E0502") {
		return false
	}
	msg := strings.ToLower(err.Error())
	for _, s := range []string{"e010", "websocket", "eof", "broken pipe", "connection re", "closed network", "i/o timeout", "dial tcp"} {
		if strings.Contains(msg, s) {
			return true
		}
	}
	return false
}

var serverMessage = regexp.MustCompile(`(?s)'?\{code:\d+ message:(.*?) attributes:map\[`)

// isCollision reports whether another change got in the way. TinkerGraph then says
// ConcurrentModification, and with transactions Conflict. A reader may also come
// across an edge whose vertex has just gone, which it calls a NullPointer.
func isCollision(err error) bool {
	if err == nil {
		return false
	}
	for _, s := range []string{"[java.util.ConcurrentModificationException]", "[java.lang.NullPointerException]", "element modified in another transaction"} {
		if strings.Contains(err.Error(), s) {
			return true
		}
	}
	return false
}

// cleanError keeps what the server said and drops the Java around it.
func cleanError(err error) error {
	if err == nil {
		return nil
	}
	if m := serverMessage.FindStringSubmatch(err.Error()); len(m) > 1 && strings.TrimSpace(m[1]) != "" {
		// After a timeout the server repeats the script, which may be one of ours.
		text, _, _ := strings.Cut(m[1], " or evaluation was otherwise")
		return errors.New(strings.TrimSpace(text))
	}
	return err
}
