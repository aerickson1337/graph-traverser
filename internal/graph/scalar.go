package graph

import (
	"encoding/base64"
	"errors"
	"fmt"
	"math/big"
	"strconv"
	"strings"

	gremlingo "github.com/apache/tinkerpop/gremlin-go/v3/driver"
	"github.com/google/uuid"
)

var errValue = errors.New("not valid")

// parsers read the text form of each scalar type but string.
var parsers = map[string]func(string) (any, error){
	"bool": func(s string) (any, error) {
		if s != "true" && s != "false" {
			return nil, errValue
		}
		return s == "true", nil
	},
	"byte": func(s string) (any, error) {
		n, err := strconv.ParseInt(s, 10, 8)
		return uint8(n), err
	},
	"short":  func(s string) (any, error) { n, err := strconv.ParseInt(s, 10, 16); return int16(n), err },
	"int":    func(s string) (any, error) { n, err := strconv.ParseInt(s, 10, 32); return int32(n), err },
	"long":   func(s string) (any, error) { return strconv.ParseInt(s, 10, 64) },
	"float":  func(s string) (any, error) { f, err := strconv.ParseFloat(s, 32); return float32(f), err },
	"double": func(s string) (any, error) { return strconv.ParseFloat(s, 64) },
	"bigint": func(s string) (any, error) {
		n, ok := new(big.Int).SetString(s, 10)
		if !ok {
			return nil, errValue
		}
		return n, nil
	},
	"bigdecimal": func(s string) (any, error) { return parseDecimal(s) },
	"uuid":       func(s string) (any, error) { return uuid.Parse(s) },
	"date":       parseDate,
	"bytes": func(s string) (any, error) {
		b, err := base64.StdEncoding.DecodeString(s)
		return &gremlingo.ByteBuffer{Data: b}, err
	},
}

// ParseScalar reads the text form of a type, as Encode writes it.
func ParseScalar(t, s string) (any, error) {
	if t == "string" {
		return s, nil
	}
	parse, ok := parsers[t]
	if !ok {
		return nil, fmt.Errorf("values of type %q cannot be written", t)
	}
	v, err := parse(strings.TrimSpace(s))
	if err != nil {
		return nil, fmt.Errorf("%q is not a valid %s", s, t)
	}
	return v, nil
}

// KnownType reports whether t is a type that Encode can give a value.
func KnownType(t string) bool {
	switch t {
	case "string", "list", "set", "map", "null", other:
		return true
	}
	return parsers[t] != nil
}
