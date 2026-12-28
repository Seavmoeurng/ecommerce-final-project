package grpcapi

import (
	"context"
	"testing"

	"google.golang.org/grpc"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/metadata"
	"google.golang.org/grpc/status"
)

const streamURL = "/elearning.media.v1.MediaService/GetSignedStreamUrl"

func TestUnaryAuth(t *testing.T) {
	with := func(values ...string) metadata.MD { return metadata.MD{tokenMetadataKey: values} }

	for _, tc := range []struct {
		name, token, method string
		md                  metadata.MD
		want                codes.Code
	}{
		{"right token", "secret", streamURL, with("secret"), codes.OK},
		{"wrong token", "secret", streamURL, with("other"), codes.Unauthenticated},
		{"no token", "secret", streamURL, nil, codes.Unauthenticated},
		{"two tokens", "secret", streamURL, with("secret", "other"), codes.Unauthenticated},
		{"empty setting", "", streamURL, with(""), codes.Unauthenticated},
		{"health check without a token", "secret", "/grpc.health.v1.Health/Check", nil, codes.OK},
	} {
		t.Run(tc.name, func(t *testing.T) {
			called := false
			handler := func(context.Context, any) (any, error) { called = true; return nil, nil }
			ctx := metadata.NewIncomingContext(context.Background(), tc.md)

			_, err := UnaryAuth(tc.token)(ctx, nil, &grpc.UnaryServerInfo{FullMethod: tc.method}, handler)
			if status.Code(err) != tc.want {
				t.Errorf("got %v, want %v", status.Code(err), tc.want)
			}
			if called != (tc.want == codes.OK) {
				t.Errorf("handler called: %v", called)
			}
		})
	}
}
