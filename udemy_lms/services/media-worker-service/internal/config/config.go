package config

import (
	"errors"
	"fmt"
	"os"
	"strings"
)

const (
	EnvDevelopment = "development"
	EnvProduction  = "production"

	minSecretBytes = 32
)

type Config struct {
	AppEnv              string
	GRPCPort            string
	HTTPPort            string
	RedisAddr           string
	RedisPassword       string
	RabbitMQURL         string
	MinIOEndpoint       string
	MinIOPublicEndpoint string
	PublicAPIURL        string
	CatalogServiceURL   string
	MinIOAccessKey      string
	MinIOSecretKey      string
	BucketRawVideos     string
	BucketHLSStreams    string
	BucketThumbnails    string
	JWTAccessSecret     string
	InternalAPIToken    string
}

func envOrDefault(key, fallback string) string {
	if val := strings.TrimSpace(os.Getenv(key)); val != "" {
		return val
	}
	return fallback
}

func isWeakSecret(value string) bool {
	lowered := strings.ToLower(value)
	return strings.Contains(lowered, "dev_") ||
		strings.Contains(lowered, "placeholder") ||
		len(strings.TrimSpace(value)) < minSecretBytes
}

// validate refuses the demo defaults in production.
func (c Config) validate() error {
	switch c.AppEnv {
	case EnvDevelopment:
		return nil
	case EnvProduction:
	default:
		return fmt.Errorf("APP_ENV must be %q or %q", EnvDevelopment, EnvProduction)
	}
	if isWeakSecret(c.JWTAccessSecret) {
		return errors.New("unsafe settings for APP_ENV=production: JWT_ACCESS_SECRET must be a random value of at least 32 bytes")
	}
	if isWeakSecret(c.InternalAPIToken) {
		return errors.New("unsafe settings for APP_ENV=production: INTERNAL_API_TOKEN must be a random value of at least 32 bytes")
	}
	return nil
}

// Load reads the settings. The caller must stop when it returns an error.
func Load() (Config, error) {
	cfg := Config{
		AppEnv:              envOrDefault("APP_ENV", EnvDevelopment),
		GRPCPort:            envOrDefault("GRPC_PORT", "8005"),
		HTTPPort:            envOrDefault("HTTP_PORT", "8006"),
		RedisAddr:           envOrDefault("REDIS_ADDR", "redis:6379"),
		RedisPassword:       os.Getenv("REDIS_PASSWORD"),
		RabbitMQURL:         envOrDefault("RABBITMQ_URL", "amqp://udemy_mq:udemy_mq_pass@rabbitmq:5672/"),
		MinIOEndpoint:       envOrDefault("MINIO_ENDPOINT", "minio:9000"),
		MinIOPublicEndpoint: envOrDefault("MINIO_PUBLIC_ENDPOINT", "http://localhost:9000"),
		PublicAPIURL:        envOrDefault("PUBLIC_API_URL", "http://localhost:8000/api/v1"),
		CatalogServiceURL:   envOrDefault("CATALOG_SERVICE_URL", "http://catalog-service:8002"),
		MinIOAccessKey:      envOrDefault("MINIO_ACCESS_KEY", "minioadmin"),
		MinIOSecretKey:      envOrDefault("MINIO_SECRET_KEY", "minioadmin123"),
		BucketRawVideos:     envOrDefault("MINIO_BUCKET_RAW_VIDEOS", "raw-videos"),
		BucketHLSStreams:    envOrDefault("MINIO_BUCKET_HLS_STREAMS", "hls-streams"),
		BucketThumbnails:    envOrDefault("MINIO_BUCKET_THUMBNAILS", "thumbnails"),
		JWTAccessSecret:     envOrDefault("JWT_ACCESS_SECRET", "dev_jwt_access_secret_change_in_prod_32chars"),
		InternalAPIToken:    envOrDefault("INTERNAL_API_TOKEN", "dev_internal_api_token_change_in_prod_32chars"),
	}
	return cfg, cfg.validate()
}

