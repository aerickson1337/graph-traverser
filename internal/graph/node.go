package graph

import (
	"bytes"
	"encoding/json/jsontext"
	"errors"
	"fmt"
	"io"
)

// Node is a value in JSON that says its type: {"t": …, "v": …} here, and
// {"@type": …, "@value": …} in GraphSON.
type Node struct {
	Type  string
	Text  string // of a string, a number, true or false
	Items []Node // of a list
	Kind  Kind
	Typed bool // it was in an object, which may have had no type
}

// Kind is what a value in JSON is made of.
type Kind byte

// The kinds. A value that an object leaves out is Missing.
const (
	Missing Kind = iota
	Null
	String
	Literal // a number, true or false
	List
	Object
)

// maxNesting is how many lists and objects may be inside each other in JSON. A list of
// a value takes 2, and a map takes 3.
const maxNesting = 200

var errTooDeep = errors.New("lists and maps are too deep inside each other")

// ReadNode reads a value whose type and content have these names. It goes through the
// text once and copies only the texts in it: with json.RawMessage, each level of a
// list in a list copies all that is inside it.
func ReadNode(raw []byte, kind, content string) (Node, error) {
	// As lenient as encoding/json, which has read what is around the value. A Buffer is
	// read in place.
	dec := jsontext.NewDecoder(bytes.NewBuffer(raw), jsontext.AllowInvalidUTF8(true), jsontext.AllowDuplicateNames(true))
	n, err := (&nodeReader{dec, kind, content}).next()
	if errors.Is(err, io.EOF) {
		err = io.ErrUnexpectedEOF
	}
	return n, err
}

type nodeReader struct {
	dec           *jsontext.Decoder
	kind, content string
}

func (r *nodeReader) next() (Node, error) {
	token, err := r.dec.ReadToken()
	if err != nil {
		return Node{}, err
	}
	if r.dec.StackDepth() > maxNesting {
		return Node{}, errTooDeep
	}
	switch byte(token.Kind()) {
	case 'n':
		return Node{Kind: Null}, nil
	case '"':
		return Node{Kind: String, Text: token.String()}, nil
	case '[':
		return r.list()
	case '{':
		return r.object()
	}
	return Node{Kind: Literal, Text: token.String()}, nil
}

// more says whether the list or object goes on. After an error it does not, and the
// next read returns the error.
func (r *nodeReader) more() bool {
	kind := r.dec.PeekKind()
	return kind != jsontext.KindInvalid && kind != jsontext.KindEndArray && kind != jsontext.KindEndObject
}

func (r *nodeReader) list() (Node, error) {
	n := Node{Kind: List}
	for r.more() {
		item, err := r.next()
		if err != nil {
			return n, err
		}
		n.Items = append(n.Items, item)
	}
	_, err := r.dec.ReadToken() // the ]
	return n, err
}

func (r *nodeReader) object() (Node, error) {
	var kind, content Node
	for r.more() {
		token, err := r.dec.ReadToken()
		if err != nil {
			return Node{}, err
		}
		key := token.String() // the token is gone after the next read
		n, err := r.next()
		if err != nil {
			return Node{}, err
		}
		switch key {
		case r.kind:
			kind = n
		case r.content:
			content = n
		}
	}
	if _, err := r.dec.ReadToken(); err != nil { // the }
		return Node{}, err
	}
	if kind.Kind > String || kind.Typed {
		return Node{}, fmt.Errorf("%q must be a text", r.kind)
	}
	if content.Typed {
		content = Node{Kind: Object}
	}
	content.Type, content.Typed = kind.Text, true
	return content, nil
}
