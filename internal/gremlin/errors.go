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
	// ErrTimeout means the query took longer than it may.
	ErrTimeout = errors.New("no answer from the Gremlin server")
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

// wrongID is what TinkerGraph says to an id of a kind that it does not take.
var wrongID = regexp.MustCompile(`Expected an id that is convertible to class (?:\w+\.)*(\w+) but received class (?:\w+\.)*(\w+)(?: - \[[^\]]*\])?`)

// WrongID reports whether the graph refused an id because its ids are of another type.
func WrongID(err error) bool { return err != nil && wrongID.MatchString(err.Error()) }

var wrongSource = regexp.MustCompile(`traversal source \[.*\] for alias|Could not alias \[`)

// WrongSource reports whether the server has no traversal source of the name it was given.
func WrongSource(err error) bool { return err != nil && wrongSource.MatchString(err.Error()) }

// explainIDs says what to do when the ids of a file are not of the graph's kind. It
// keeps the rest of the message, which may say that the old graph could not be put back.
func explainIDs(err error) error {
	if !WrongID(err) {
		return err
	}
	return errors.New(wrongID.ReplaceAllString(err.Error(), "the ids in this graph are of type $1, and the file has an id of type $2. "+
		`To import it, select "Give everything new ids"`))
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

// timeoutError is an ErrTimeout in the server's own words.
type timeoutError struct{ text string }

func (e timeoutError) Error() string        { return e.text }
func (e timeoutError) Is(target error) bool { return target == ErrTimeout }

// cleanError keeps what the server said and drops the Java around it.
func cleanError(err error) error {
	if err == nil {
		return nil
	}
	if m := serverMessage.FindStringSubmatch(err.Error()); len(m) > 1 && strings.TrimSpace(m[1]) != "" {
		// After a timeout the server repeats the script, which may be one of ours.
		text, _, _ := strings.Cut(m[1], " or evaluation was otherwise")
		// Not by the status 598: the driver keeps only its last byte.
		if text = strings.TrimSpace(text); strings.HasPrefix(text, "Evaluation exceeded the configured 'evaluationTimeout'") || strings.Contains(err.Error(), "[java.util.concurrent.TimeoutException]") {
			return timeoutError{text}
		}
		return errors.New(text)
	}
	return err
}
