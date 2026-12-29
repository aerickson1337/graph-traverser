package server

import (
	"encoding/json"

	"github.com/aerickson1337/graph-traverser/internal/graph"
)

// The JSON that the browser and the server send each other, besides the types
// of package graph. web/src/api.gen.ts is generated from these: run `make api`
// after changing one. TestAPITypes fails until then.

// Info describes the viewer and the graph it shows.
type Info struct {
	URL          string            `json:"url"` // without its login. Empty if it is hidden
	Source       string            `json:"source"`
	ReadOnly     bool              `json:"readOnly"`
	Console      string            `json:"console" ts:"'groovy' | 'traversals' | 'off'"`
	Import       bool              `json:"import"`    // whether this user may import files
	Generate     bool              `json:"generate"`  // whether this user may generate test data
	Caption      Caption           `json:"caption"`   // what to write under vertices, by default
	Limit        int               `json:"limit"`     // most vertices loaded at once
	Neighbors    int               `json:"neighbors"` // most neighbors added at once
	Views        []graph.View      `json:"views"`     // all there is to open, the whole graph too if it is offered; a page opens with the first
	Version      string            `json:"version"`
	Hidden       []string          `json:"hidden" ts:"('table' | 'schema' | 'history' | 'export' | 'address')[]"` // the parts that this user does not get
	Colors       map[string]string `json:"colors"`                                                                // of vertices, by label, for the labels that have one of their own
	Connected    bool              `json:"connected"`
	Transactions bool              `json:"transactions"`
	Error        string            `json:"error,omitempty"` // why it is not connected
}

// NewElement is a vertex or edge to create. Out and In are for edges, and a
// missing ID lets the graph choose one.
type NewElement struct {
	ID    id           `json:"id,omitzero"`
	Label string       `json:"label"`
	Out   id           `json:"out,omitzero"`
	In    id           `json:"in,omitzero"`
	Props []graph.Prop `json:"props"`
}

// SubgraphRequest asks for vertices and the edges between them, and with
// Expand for one vertex's neighbors as well. Known is the ETag of the answer
// that the browser has: if the new one is the same, 204 says so.
// With a View, as in GET /api/graph, the answer begins with what that gives.
type SubgraphRequest struct {
	IDs    []id   `json:"ids"`
	Expand id     `json:"expand,omitzero"`
	Known  string `json:"known,omitempty"`
	View   string `json:"view,omitempty"`
	Range  string `json:"range,omitempty"`
}

// OwnView is the answer to a view that someone made in the browser: what to call it
// in GET /api/graph and in a SubgraphRequest. The server forgets one that no one
// looks at, and then answers 404 for it.
type OwnView struct {
	ID string `json:"id"`
}

// UpdateRequest is an edit of one element: the properties as the editor saw
// them, and as they should be. Force saves over changes made in the meantime.
type UpdateRequest struct {
	Kind  string       `json:"kind" ts:"'vertex' | 'edge'"`
	ID    id           `json:"id"`
	Base  []graph.Prop `json:"base"`
	Want  []graph.Prop `json:"want"`
	Force bool         `json:"force,omitempty"`
}

// Deletion names what to delete. The edges of deleted vertices go too.
type Deletion struct {
	Vertices []id `json:"vertices"`
	Edges    []id `json:"edges"`
}

// DeletePreview says how many edges would go with the vertices.
type DeletePreview struct {
	Edges int64 `json:"edges"`
}

// ConsoleRequest is a query to run in the console.
type ConsoleRequest struct {
	Query string `json:"query"`
}

// GenerateRequest asks for test data, for the schema of a file or else for
// the graph's own schema.
type GenerateRequest struct {
	Schema   json.RawMessage `json:"schema,omitempty" ts:"unknown"`
	Vertices int             `json:"vertices"`
	Seed     uint64          `json:"seed"`
	Mark     bool            `json:"mark,omitempty"` // give everything a property that says it was made up
}

// Added says how much went into the graph.
type Added struct {
	Vertices int `json:"vertices"`
	Edges    int `json:"edges"`
}

// Failure is what every request that fails gets.
type Failure struct {
	Error string `json:"error"`
}

// ConflictFailure is the answer to an edit of properties that changed since
// the editor read them: which ones, and the element as it is now.
type ConflictFailure struct {
	Failure
	Keys    []string `json:"keys"`
	Current any      `json:"current" ts:"Vertex | Edge"`
}

// ExportFailure is the answer to an export of values the file has no form for.
type ExportFailure struct {
	Failure
	Left  []string `json:"left"` // the property keys that have them
	Count int      `json:"count"`
}
