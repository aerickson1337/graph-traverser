package graph

import (
	"encoding/json"
	"errors"
	"fmt"
)

// Decode is the inverse of Encode for every type a property or an id can hold.
func Decode(raw json.RawMessage) (any, error) {
	n, err := ReadNode(raw, "t", "v")
	if err != nil {
		return nil, fmt.Errorf("bad value: %w", err)
	}
	return n.decode()
}

func (n *Node) decode() (any, error) {
	if !n.Typed {
		return nil, errors.New("bad value: it does not say its type")
	}
	switch n.Type {
	case "list":
		return n.decodeItems()
	case "set":
		items, err := n.decodeItems()
		return NewSet(items...), err
	case "map":
		return n.decodeMap()
	case "null":
		return nil, nil //nolint:nilnil // null is a value here
	}
	if n.Kind != String && n.Kind != Null {
		return nil, fmt.Errorf("bad %s value", n.Type)
	}
	if n.Type == other {
		return Opaque{n.Text}, nil // so that an edit can leave it alone
	}
	return ParseScalar(n.Type, n.Text)
}

func (n *Node) decodeItems() ([]any, error) {
	if n.Kind != List && n.Kind != Null {
		return nil, fmt.Errorf("bad %s", n.Type)
	}
	out := make([]any, len(n.Items))
	for i := range n.Items {
		v, err := n.Items[i].decode()
		if err != nil {
			return nil, err
		}
		out[i] = v
	}
	return out, nil
}

func (n *Node) decodeMap() (any, error) {
	if n.Kind != List && n.Kind != Null {
		return nil, errors.New("bad map")
	}
	flat := make([]any, 0, 2*len(n.Items))
	for i := range n.Items {
		pair := &n.Items[i]
		if pair.Typed || len(pair.Items) != 2 {
			return nil, errors.New("bad map: it must be a list of pairs")
		}
		for j := range pair.Items {
			v, err := pair.Items[j].decode()
			if err != nil {
				return nil, err
			}
			flat = append(flat, v)
		}
	}
	return ToMap(flat)
}

// ToMap builds a map from alternating keys and values.
func ToMap(flat []any) (map[any]any, error) {
	if len(flat)%2 != 0 {
		return nil, errors.New("a map has a key without a value")
	}
	out := make(map[any]any, len(flat)/2)
	for i := 0; i < len(flat); i += 2 {
		switch flat[i].(type) {
		case []any, *Set, map[any]any:
			return nil, errors.New("map keys must be simple values")
		}
		out[flat[i]] = flat[i+1]
	}
	return out, nil
}
