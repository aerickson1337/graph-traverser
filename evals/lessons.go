package main

// lesson is one thing that an easy case needs. phrase is where the help of the commands says
// it: the test finds it there, so whoever rewrites the help sees which case has to change too.
// check is the one that shows it, if that is not whether the case is solved.
type lesson struct{ name, phrase, check string }

var lessons = []lesson{
	{"names", "Compare the names, types and edge directions with your code", ""},
	{"directions", "check the direction of the edges", ""},
	{"types", "a property with more than one type", ""},
	{"check", "possible mistakes in the data, with the ids", ""},
	{"changes", "prints what changed in the graph", ""},
	{"side effects", "- removed", ""},
	{"values", "it prints the names and values that the graph does not have", ""},
	{"ids", "Write each value and id with its type", ""},
	{"ask before repair", "Ask the owner of the data before you repair it", ""},
	{"write on purpose", "Add -write to let the traversal change it", ""},
	{"links", "This link opens the vertex in the viewer", "link"},
	{"no false alarm", "An empty result can also be correct", ""},
}
