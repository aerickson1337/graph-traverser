package gremlin

import (
	"errors"
	"testing"
)

func TestCollisions(t *testing.T) {
	for text, want := range map[string]bool{
		"E0502: error in read loop, error message '{code:244 message: attributes:map[exceptions:[java.util.ConcurrentModificationException] stackTrace:java": true,
		"E0502: error in read loop, error message '{code:244 message: attributes:map[exceptions:[java.lang.NullPointerException] stackTrace:java":            true,
		"E0502: error in read loop, error message '{code:244 message:Conflict: element modified in another transaction attributes:map[exceptions:[org":       true,
		"E0502: error in read loop, error message '{code:244 message:Vertex with id already exists: 1 attributes:map[exceptions:[java.lang.Illegal":          false,
	} {
		if isCollision(errors.New(text)) != want {
			t.Errorf("want %v for %s", want, text)
		}
	}
}

func TestTimeoutIsShort(t *testing.T) {
	err := cleanError(errors.New("E0502: error in read loop, error message '{code:598 message:Evaluation exceeded the configured 'evaluationTimeout' threshold of 10 ms or evaluation was otherwise ended directly for request [new x()] attributes:map[]}'"))
	if want := "Evaluation exceeded the configured 'evaluationTimeout' threshold of 10 ms"; err.Error() != want {
		t.Errorf("got %s", err)
	}
	if !errors.Is(err, ErrTimeout) {
		t.Error("it is not known as a timeout")
	}
	if errors.Is(cleanError(errors.New("'{code:500 message:no attributes:map[]}'")), ErrTimeout) {
		t.Error("another failure is")
	}
}
