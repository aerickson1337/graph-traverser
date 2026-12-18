package main

import (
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
