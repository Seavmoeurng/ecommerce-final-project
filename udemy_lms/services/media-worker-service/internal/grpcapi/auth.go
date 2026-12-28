package grpcapi

import (
	"context"
	"crypto/subtle"
	"strings"

	"google.golang.org/grpc"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/metadata"
	"google.golang.org/grpc/status"
)

const (
	tokenMetadataKey    = "x-internal-token"
	healthServicePrefix = "/grpc.health.v1.Health/"
)

func authorize(ctx context.Context, method, token string) error {
	if strings.HasPrefix(method, healthServicePrefix) {
		return nil
	}
	md, _ := metadata.FromIncomingContext(ctx)
	values := md.Get(tokenMetadataKey)
	// An empty token never matches, so a missing setting cannot open the API.
	if token == "" || len(values) != 1 || subtle.ConstantTimeCompare([]byte(values[0]), []byte(token)) != 1 {
		return status.Error(codes.Unauthenticated, "missing or invalid internal service token")
	}
	return nil
}

// UnaryAuth lets only other services with the shared token call the API.
func UnaryAuth(token string) grpc.UnaryServerInterceptor {
	return func(ctx context.Context, req any, info *grpc.UnaryServerInfo, handler grpc.UnaryHandler) (any, error) {
		if err := authorize(ctx, info.FullMethod, token); err != nil {
			return nil, err
		}
		return handler(ctx, req)
	}
}

// StreamAuth does the same for streams, which includes server reflection.
func StreamAuth(token string) grpc.StreamServerInterceptor {
	return func(srv any, stream grpc.ServerStream, info *grpc.StreamServerInfo, handler grpc.StreamHandler) error {
		if err := authorize(stream.Context(), info.FullMethod, token); err != nil {
			return err
		}
		return handler(srv, stream)
	}
}
