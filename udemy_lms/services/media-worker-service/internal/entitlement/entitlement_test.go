package entitlement

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/udemy-lms/media-worker-service/internal/auth"
)

func TestAllows(t *testing.T) {
	paid := Media{InstructorIDs: []string{"owner"}}
	preview := Media{InstructorIDs: []string{"owner"}, IsPublicPreview: true}

	for _, tc := range []struct {
		name   string
		media  Media
		claims *auth.Claims
		want   bool
	}{
		{"anonymous on preview", preview, nil, true},
		{"anonymous on paid", paid, nil, false},
		{"student on paid", paid, &auth.Claims{UserID: "student", Role: "STUDENT"}, false},
		{"other instructor on paid", paid, &auth.Claims{UserID: "other", Role: "INSTRUCTOR"}, false},
		{"owner on paid", paid, &auth.Claims{UserID: "owner", Role: "INSTRUCTOR"}, true},
		{"admin on paid", paid, &auth.Claims{UserID: "admin", Role: "ADMIN"}, true},
	} {
		if got := tc.media.Allows(tc.claims); got != tc.want {
			t.Errorf("%s: got %v, want %v", tc.name, got, tc.want)
		}
	}
}

func TestLookup(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("X-Internal-Token") != "secret" {
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
		switch r.URL.Path {
		case "/api/v1/internal/media/known":
			_, _ = w.Write([]byte(`{"media_id":"known","instructor_ids":["owner"],"is_public_preview":true}`))
		case "/api/v1/internal/media/broken":
			w.WriteHeader(http.StatusInternalServerError)
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	defer srv.Close()
	client := NewClient(srv.URL+"/", "secret")

	media, err := client.Lookup(context.Background(), "known")
	if err != nil || !media.IsPublicPreview || len(media.InstructorIDs) != 1 {
		t.Errorf("known: got %+v, %v", media, err)
	}
	if _, err := client.Lookup(context.Background(), "missing"); !errors.Is(err, ErrNotAttached) {
		t.Errorf("missing: got %v, want ErrNotAttached", err)
	}
	if _, err := client.Lookup(context.Background(), "broken"); err == nil || errors.Is(err, ErrNotAttached) {
		t.Errorf("broken: got %v, want a server error", err)
	}
}
