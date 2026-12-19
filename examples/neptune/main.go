// Command neptune serves graph-traverser for an Amazon Neptune cluster that uses
// IAM authentication: every connection's handshake is signed with SigV4, with the
// credentials of the usual AWS chain (environment, profile, instance role...).
// It is a module of its own, so the AWS SDK never becomes a dependency of
// graph-traverser.
//
//	cd examples/neptune
//	go run . -endpoint my-cluster.cluster-xyz.us-east-1.neptune.amazonaws.com -region us-east-1
//
// Then open http://localhost:8080/graph/. Mount it behind your own login: the viewer
// has none, and Options.Policy is where your roles go (see examples/embed).
//
// Neptune support is experimental: this has not been run against a real
// cluster yet.
package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"log"
	"net"
	"net/http"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"

	"github.com/aws/aws-sdk-go-v2/aws"
	v4 "github.com/aws/aws-sdk-go-v2/aws/signer/v4"
	"github.com/aws/aws-sdk-go-v2/config"

	"github.com/aerickson1337/graph-traverser/viewer"
)

func main() {
	endpoint := flag.String("endpoint", "", "the cluster's endpoint, without a port")
	port := flag.Int("port", 8182, "the cluster's port")
	region := flag.String("region", "", "the cluster's AWS region")
	listen := flag.String("listen", "127.0.0.1:8080", "the address to serve on")
	readOnly := flag.Bool("read-only", true, "refuse every change")
	flag.Parse()
	if *endpoint == "" || *region == "" {
		log.Fatal("-endpoint and -region are required")
	}
	if err := run(*endpoint, *port, *region, *listen, *readOnly); err != nil {
		log.Fatal(err)
	}
}

func run(endpoint string, port int, region, listen string, readOnly bool) error {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	awsCfg, err := config.LoadDefaultConfig(ctx, config.WithRegion(region))
	if err != nil {
		return err
	}
	host := fmt.Sprintf("%s:%d", endpoint, port)
	v, err := viewer.New(viewer.Options{
		URL:      "wss://" + host + "/gremlin",
		Header:   signer(awsCfg, host),
		ReadOnly: readOnly,
		Console:  viewer.ConsoleTraversals, // Neptune runs no Groovy
	})
	if err != nil {
		return err
	}
	defer v.Close() // if something fails before Shutdown

	mux := http.NewServeMux()
	mux.Handle("/graph/", http.StripPrefix("/graph", local(v)))
	srv := &http.Server{Addr: listen, Handler: mux, ReadHeaderTimeout: 10 * time.Second}
	stopped := make(chan struct{})
	go func() {
		defer close(stopped)
		<-ctx.Done()
		shut, cancel := context.WithTimeout(context.WithoutCancel(ctx), 10*time.Second)
		defer cancel()
		_ = v.Shutdown(shut) // first: the requests it holds would keep srv.Shutdown waiting
		_ = srv.Shutdown(shut)
	}()
	log.Printf("open http://%s/graph/", listen)
	if err := srv.ListenAndServe(); !errors.Is(err, http.ErrServerClosed) {
		return err
	}
	<-stopped // ListenAndServe returns as soon as Shutdown starts
	return nil
}

// local lets in only requests to an IP address or localhost, as the standalone
// program does. This example has no login, so without it a web page could point
// a name of its own at this address (DNS rebinding) and read the graph through
// the browser of someone who visits it. Behind your login it is not needed: a
// rebound page has none of your cookies.
func local(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		host, _, err := net.SplitHostPort(r.Host)
		if err != nil {
			host = r.Host
		}
		if host = strings.Trim(host, "[]"); host != "localhost" && net.ParseIP(host) == nil {
			http.Error(w, "open this by IP address or as localhost", http.StatusForbidden)
			return
		}
		next.ServeHTTP(w, r)
	})
}

// emptyBody is the SHA-256 of nothing: the handshake has no body.
const emptyBody = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"

// signer returns the viewer's Header: the SigV4 headers of the WebSocket handshake
// to wss://host/gremlin, made anew for every connection, so credentials that
// rotate are picked up and no signature is reused after it expires.
func signer(cfg aws.Config, host string) func() http.Header {
	s := v4.NewSigner()
	return func() http.Header {
		ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		creds, err := cfg.Credentials.Retrieve(ctx)
		if err != nil {
			log.Printf("neptune: no AWS credentials: %v", err)
			return nil // the handshake fails, and the viewer says the database is unavailable
		}
		req, err := http.NewRequestWithContext(ctx, http.MethodGet, "https://"+host+"/gremlin", nil)
		if err != nil {
			log.Printf("neptune: %v", err)
			return nil
		}
		if err := s.SignHTTP(ctx, creds, req, emptyBody, "neptune-db", cfg.Region, time.Now()); err != nil {
			log.Printf("neptune: signing: %v", err)
			return nil
		}
		h := req.Header.Clone()
		h.Set("Host", host) // signed, so it must be sent as is
		return h
	}
}
