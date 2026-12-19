// Package web holds the browser UI, as `make web` builds it into dist. The viewer
// package serves it; it is a package of its own because a Go file can only embed
// files in its own directory and below, which keeps it out of internal/.
//
// It is not part of graph-traverser's API, and may change or go away in any
// release. Use package viewer instead.
package web

import (
	"embed"
	"io/fs"
)

//go:embed all:dist
var dist embed.FS

// Dist returns the built UI: index.html, assets/ and licenses.txt.
func Dist() fs.FS {
	sub, err := fs.Sub(dist, "dist")
	if err != nil {
		panic(err) // "dist" is a valid path, so this cannot happen
	}
	return sub
}
