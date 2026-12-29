package server

import (
	"bytes"
	"encoding/base64"
	"errors"
	"fmt"
	"html"
	"net/http"
	"strings"
)

// Brand is the name and the logo at the start of the bar, and of the browser's tab.
// Without a Title they are the viewer's own, and only there if the address is not.
type Brand struct {
	Title string
	Logo  []byte // an image, such as SVG or PNG
}

// maxLogo keeps the page small, since the logo is in it.
const maxLogo = 100 << 10

// Check refuses a logo that a browser would not show.
func (b *Brand) Check() error {
	if len(b.Logo) == 0 {
		return nil
	}
	if strings.TrimSpace(b.Title) == "" {
		return errors.New("a logo needs a title next to it")
	}
	if len(b.Logo) > maxLogo {
		return fmt.Errorf("the logo has %d KB, and may have %d", len(b.Logo)>>10, maxLogo>>10)
	}
	_, err := b.logoType()
	return err
}

func (b *Brand) logoType() (string, error) {
	if typ := http.DetectContentType(b.Logo); strings.HasPrefix(typ, "image/") {
		return typ, nil
	}
	if !bytes.Contains(b.Logo, []byte("<svg")) {
		return "", errors.New("the logo is not an image: use SVG, PNG, JPEG, WebP or GIF")
	}
	if !bytes.Contains(b.Logo, []byte("http://www.w3.org/2000/svg")) {
		return "", errors.New(`the logo needs xmlns="http://www.w3.org/2000/svg" in its <svg>, or browsers do not show it`)
	}
	return "image/svg+xml", nil
}

// dressed is the page with the title and the logo in it, so that they are there before the first paint.
func (b *Brand) dressed(page []byte) ([]byte, error) {
	if err := b.Check(); err != nil {
		return nil, err
	}
	title := html.EscapeString(strings.TrimSpace(b.Title))
	if title == "" {
		return page, nil
	}
	const icon, logo = `<link rel="icon" href="./icon.svg">`, `<img src="./icon.svg" alt="">`
	changes := [][2]string{
		{"<title>graph-traverser</title>", "<title>" + title + "</title>"},
		{`<div id="brand">`, `<div id="brand" class="own" title="` + title + `">`},
		{"<span>graph-traverser</span>", "<span>" + title + "</span>"},
		{logo, ""},
	}
	if len(b.Logo) > 0 {
		typ, err := b.logoType()
		if err != nil {
			return nil, err
		}
		src := "data:" + typ + ";base64," + base64.StdEncoding.EncodeToString(b.Logo)
		changes[3][1] = `<img src="` + src + `" alt="">`
		changes = append(changes, [2]string{icon, `<link rel="icon" href="` + src + `">`})
	}
	for _, c := range changes {
		if bytes.Count(page, []byte(c[0])) != 1 {
			return nil, fmt.Errorf("the page has no place for a title: %s", c[0])
		}
		page = bytes.Replace(page, []byte(c[0]), []byte(c[1]), 1)
	}
	return page, nil
}
