package server

import (
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strings"

	"github.com/aerickson1337/graph-traverser/internal/gremlin"
)

// The parts of the viewer that can be shown or hidden. What cannot be used, such
// as the console when it is off, is never shown and needs no part.
const (
	PartTable   = "table"   // the Table tab
	PartSchema  = "schema"  // the Schema tab
	PartHistory = "history" // the panel of what changed
	PartExport  = "export"  // the download of the whole graph
	PartAddress = "address" // of the database
)

var parts = []string{PartTable, PartSchema, PartHistory, PartExport, PartAddress}

// CheckParts refuses a part that there is not, and one that is both shown and hidden.
func CheckParts(show, hide []string) error {
	for _, p := range slices.Concat(show, hide) {
		if !slices.Contains(parts, p) {
			return fmt.Errorf("there is no part %q. The parts are %s", p, strings.Join(parts, ", "))
		}
	}
	for _, p := range show {
		if slices.Contains(hide, p) {
			return fmt.Errorf("part %q is both shown and hidden", p)
		}
	}
	return nil
}

// hides says whether the user of r does not get a part. Show and Hide decide, and
// else what most want: whoever runs the program wants all of it. Inside another
// program the users are not the ones who run the database. They have no use for its
// address, and the whole graph as a file is for those who may edit.
func (s *server) hides(r *http.Request, part string) bool {
	switch {
	case slices.Contains(s.Hide, part):
		return true
	case slices.Contains(s.Show, part) || !s.Embedded:
		return false
	}
	return part == PartAddress || part == PartExport && !s.may(r, ActionEdit)
}

// hidden lists the parts that the user of r does not get.
func (s *server) hidden(r *http.Request) []string {
	out := []string{}
	for _, p := range parts {
		if s.hides(r, p) {
			out = append(out, p)
		}
	}
	return out
}

// shown lets a request through only if its user gets the part.
func (s *server) shown(part string, next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if s.hides(r, part) {
			s.fail(w, http.StatusForbidden, fmt.Errorf("the %s is not open to you here", part))
			return
		}
		next(w, r)
	}
}

// told is what users hear of err. Why a database cannot be reached names its
// address, which is for the log alone if that is hidden.
func (s *server) told(err error) error {
	if s.hides(nil, PartAddress) && errors.Is(err, gremlin.ErrUnavailable) {
		return gremlin.ErrUnavailable
	}
	return err
}
