package main

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/aws/aws-sdk-go-v2/aws"
	"github.com/aws/aws-sdk-go-v2/credentials"
)

func TestSigner(t *testing.T) {
	cfg := aws.Config{Region: "us-east-1", Credentials: credentials.NewStaticCredentialsProvider("AKIDEXAMPLE", "secret", "token")}
	h := signer(cfg, "db.cluster-x.us-east-1.neptune.amazonaws.com:8182")()
	if h == nil {
		t.Fatal("no headers")
	}
	auth := h.Get("Authorization")
	for _, want := range []string{"AWS4-HMAC-SHA256 ", "Credential=AKIDEXAMPLE/", "/us-east-1/neptune-db/aws4_request", "SignedHeaders=host;x-amz-date;x-amz-security-token"} {
		if !strings.Contains(auth, want) {
			t.Errorf("Authorization %q lacks %q", auth, want)
		}
	}
	if h.Get("Host") != "db.cluster-x.us-east-1.neptune.amazonaws.com:8182" || h.Get("X-Amz-Date") == "" || h.Get("X-Amz-Security-Token") != "token" {
		t.Errorf("headers: %v", h)
	}
}

// Without a login, only an IP address or localhost gets in: no rebound name.
func TestLocal(t *testing.T) {
	h := local(http.HandlerFunc(func(http.ResponseWriter, *http.Request) {}))
	for host, want := range map[string]int{
		"127.0.0.1:8080": http.StatusOK, "localhost:8080": http.StatusOK, "[::1]:8080": http.StatusOK,
		"192.168.1.5": http.StatusOK, "evil.example.com:8080": http.StatusForbidden, "localhost.evil.example": http.StatusForbidden,
	} {
		r := httptest.NewRequest(http.MethodGet, "/graph/", nil)
		r.Host = host
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		if w.Code != want {
			t.Errorf("%s: %d, want %d", host, w.Code, want)
		}
	}
}
