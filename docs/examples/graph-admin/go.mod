// The program of the tutorial "Put the viewer inside your Go service". A module
// of its own, built against this checkout: make docs-check builds and vets it.
module example.com/graph-admin

go 1.26.0

require github.com/aerickson1337/graph-traverser v0.4.0

require (
	github.com/apache/tinkerpop/gremlin-go/v3 v3.7.8 // indirect
	github.com/google/uuid v1.6.0 // indirect
	github.com/gorilla/websocket v1.5.3 // indirect
	github.com/nicksnyder/go-i18n/v2 v2.5.0 // indirect
	golang.org/x/text v0.45.0 // indirect
)

replace github.com/aerickson1337/graph-traverser => ../../..
