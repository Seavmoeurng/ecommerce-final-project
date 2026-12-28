// Package entitlement decides who may request a stream URL over the public HTTP API.
//
// Enrolled students do not use this path: learning-engagement-service checks their
// enrollment and then asks for the URL over internal gRPC.
package entitlement

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"time"

	"github.com/udemy-lms/media-worker-service/internal/auth"
)

// ErrNotAttached means no lecture uses the media asset.
var ErrNotAttached = errors.New("media is not attached to any lecture")

type Media struct {
	InstructorIDs   []string `json:"instructor_ids"`
	IsPublicPreview bool     `json:"is_public_preview"`
}

// Allows reports whether the caller may stream the media. Claims are nil for anonymous callers.
func (m Media) Allows(claims *auth.Claims) bool {
	if m.IsPublicPreview {
		return true
	}
	if claims == nil {
		return false
	}
	return claims.Role == "ADMIN" || slices.Contains(m.InstructorIDs, claims.UserID)
}

type Client struct {
	baseURL string
	token   string
	http    *http.Client
}

func NewClient(catalogURL, internalToken string) *Client {
	return &Client{
		baseURL: strings.TrimRight(catalogURL, "/"),
		token:   internalToken,
		http:    &http.Client{Timeout: 5 * time.Second},
	}
}

func (c *Client) Lookup(ctx context.Context, mediaID string) (Media, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, c.baseURL+"/api/v1/internal/media/"+mediaID, nil)
	if err != nil {
		return Media{}, err
	}
	req.Header.Set("X-Internal-Token", c.token)
	resp, err := c.http.Do(req)
	if err != nil {
		return Media{}, err
	}
	defer resp.Body.Close()

	switch resp.StatusCode {
	case http.StatusOK:
	case http.StatusNotFound:
		return Media{}, ErrNotAttached
	default:
		return Media{}, fmt.Errorf("catalog returned status %d", resp.StatusCode)
	}

	var media Media
	if err := json.NewDecoder(resp.Body).Decode(&media); err != nil {
		return Media{}, err
	}
	return media, nil
}
