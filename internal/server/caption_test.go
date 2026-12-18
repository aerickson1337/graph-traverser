package server

import (
	"reflect"
	"testing"
)

func TestParseCaption(t *testing.T) {
	for in, want := range map[string]Caption{
		"":                        {Keys: []string{}, ByLabel: map[string]string{}},
		"name, code":              {Keys: []string{"name", "code"}, ByLabel: map[string]string{}},
		"airport=code,name,(id)":  {Keys: []string{"name", "(id)"}, ByLabel: map[string]string{"airport": "code"}},
		" person = (label) , , x": {Keys: []string{"x"}, ByLabel: map[string]string{"person": "(label)"}},
	} {
		got, err := ParseCaption(in)
		if err != nil || !reflect.DeepEqual(got, want) {
			t.Errorf("%q: got %+v, %v", in, got, err)
		}
	}
	for _, bad := range []string{"=code", "airport=", "a=b,="} {
		if _, err := ParseCaption(bad); err == nil {
			t.Errorf("%q: no error", bad)
		}
	}
}
