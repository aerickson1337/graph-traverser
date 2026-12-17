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

func cleanError(err error) error {
	if err == nil {
		return nil
	}
	if m := serverMessage.FindStringSubmatch(err.Error()); len(m) > 1 && strings.TrimSpace(m[1]) != "" {
		return errors.New(strings.TrimSpace(m[1]))
	}
	return err
}
