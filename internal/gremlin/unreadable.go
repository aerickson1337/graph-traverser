package gremlin

import (
	"context"
	"slices"
	"strings"
	"time"

	gremlingo "github.com/apache/tinkerpop/gremlin-go/v3/driver"
	"github.com/google/uuid"

	"github.com/aerickson1337/graph-traverser/internal/graph"
)

// Some values that a Java application can store never reach us: the driver has no
// form for an Instant or a Character, and the server cannot send an enum or an
// array at all. One of them fails the whole query. So when that happens we look
// for the property keys that have such values, and from then on read those as
// text. Strings, numbers, booleans, dates and UUIDs under the same key are still read
// as they are. A list or map there becomes text, since it may have such a value in it.

func isUnreadable(err error) bool {
	if err == nil {
		return false
	}
	msg := err.Error()
	return strings.Contains(msg, "E0408") || strings.Contains(msg, "during serialization") || strings.Contains(msg, "Serializer for type")
}

// lookAgain is how long found keys are used. The values may have been cleaned up
// since, and then everything under the key should be read as it is again.
const lookAgain = 5 * time.Minute

func (db *DB) textKeys() []any {
	db.mu.Lock()
	defer db.mu.Unlock()
	if time.Since(db.foundAt) > lookAgain {
		db.unreadable = nil
	}
	return db.unreadable
}

// findUnreadable reports whether there are keys that were not known before.
func (db *DB) findUnreadable(ctx context.Context) bool {
	before := db.textKeys()
	found, err := write(ctx, db, func(s *session) ([]any, error) {
		found := slices.Clone(before)
		for _, all := range []func() *gremlingo.GraphTraversal{
			func() *gremlingo.GraphTraversal { return s.g.V().Properties() },
			func() *gremlingo.GraphTraversal { return s.g.E().Properties() },
			func() *gremlingo.GraphTraversal { return s.g.V().Properties().Properties() },
		} {
			more, err := s.unreadableKeys(all, found)
			if err != nil {
				return nil, err
			}
			found = append(found, more...)
		}
		return found, nil
	})
	if err != nil || len(found) == len(before) {
		return false
	}
	db.mu.Lock()
	defer db.mu.Unlock()
	db.unreadable, db.foundAt = found, time.Now()
	return true
}

// unreadableKeys tries every key but the known ones on its own.
func (s *session) unreadableKeys(all func() *gremlingo.GraphTraversal, known []any) (found []any, err error) {
	keys, err := all().Key().Dedup().ToList()
	if err != nil {
		return nil, err
	}
	for _, k := range keys {
		if slices.Contains(known, k.Data) {
			continue
		}
		if err := s.step(); err != nil {
			return nil, err
		}
		if _, err := all().HasKey(k.Data).Value().ToList(); isUnreadable(err) {
			found = append(found, k.Data)
		} else if err != nil {
			return nil, err
		}
	}
	return found, nil
}

// value reads the value of a property. With keys to read as text, the result is
// the value in a list, or else a map with the text.
func (s *session) value() *gremlingo.GraphTraversal {
	if len(s.text) == 0 {
		return anon.Value()
	}
	// Gremlin cannot ask for a type, but values of different types do not compare.
	epoch := time.UnixMilli(0)
	plain := anon.Or(
		anon.Is(gremlingo.P.Lte(0).Or(gremlingo.P.Gt(0))),
		anon.Is(gremlingo.P.Gte("")),
		anon.Is(gremlingo.P.Within(true, false)),
		anon.Is(gremlingo.P.Lte(epoch).Or(gremlingo.P.Gt(epoch))),
		anon.Is(gremlingo.P.Lte(uuid.UUID{}).Or(gremlingo.P.Gt(uuid.UUID{}))),
	)
	return anon.Choose(anon.Key().Is(gremlingo.P.Within(s.text...)),
		anon.Coalesce(anon.Value().Where(plain).Fold().Unfold().Fold().Where(anon.Unfold()), anon.Project("text").By(anon.Value().AsString())),
		anon.Value().Fold())
}

func (s *session) toValue(in any) any {
	if len(s.text) == 0 {
		return in
	}
	switch v := in.(type) {
	case []any:
		if len(v) == 1 {
			return v[0]
		}
	case map[any]any:
		text, _ := v["text"].(string)
		return graph.Opaque{Text: text}
	}
	return nil
}
