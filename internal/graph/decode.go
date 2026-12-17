package graph

import (
	"encoding/json"
	"errors"
	"fmt"
)

// Decode is the inverse of Encode for every type a property or an id can hold.
func Decode(raw json.RawMessage) (any, error) {
	var head struct {
		T string          `json:"t"`
		V json.RawMessage `json:"v"`
	}
	if err := json.Unmarshal(raw, &head); err != nil {
		return nil, fmt.Errorf("bad value: %w", err)
	}
	switch head.T {
	case "list":
		return decodeItems(head.V)
	case "set":
		items, err := decodeItems(head.V)
		return NewSet(items...), err
	case "map":
		return decodeMap(head.V)
	case "null":
		return nil, nil //nolint:nilnil // null is a value here
	}
	var s string
	if err := json.Unmarshal(head.V, &s); err != nil {
		return nil, fmt.Errorf("bad %s value", head.T)
	}
	if head.T == other {
		return Opaque{s}, nil // so that an edit can leave it alone
	}
	return ParseScalar(head.T, s)
}

func decodeItems(raw json.RawMessage) ([]any, error) {
	var items []json.RawMessage
	if err := json.Unmarshal(raw, &items); err != nil {
		return nil, fmt.Errorf("bad list: %w", err)
	}
	out := make([]any, len(items))
	for i, item := range items {
		v, err := Decode(item)
		if err != nil {
			return nil, err
		}
		out[i] = v
	}
	return out, nil
}

func decodeMap(raw json.RawMessage) (any, error) {
	var pairs [][2]json.RawMessage
	if err := json.Unmarshal(raw, &pairs); err != nil {
		return nil, fmt.Errorf("bad map: %w", err)
	}
	flat := make([]any, 0, 2*len(pairs))
	for _, p := range pairs {
		for _, side := range p {
			v, err := Decode(side)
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
