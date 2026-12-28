package config

import (
	"strings"
	"testing"
)

func TestLoad(t *testing.T) {
	strong := strings.Repeat("a1", 16)
	for _, tc := range []struct {
		name, env, jwt, token string
		ok                    bool
	}{
		{"development accepts the defaults", "", "", "", true},
		{"production refuses the default secret", "production", "", strong, false},
		{"production refuses a placeholder", "production", "placeholder" + strong, strong, false},
		{"production refuses a short secret", "production", strong[1:], strong, false},
		{"production refuses the default internal token", "production", strong, "", false},
		{"production accepts strong secrets", "production", strong, strong, true},
		{"an unknown environment is refused", "prod", strong, strong, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Setenv("APP_ENV", tc.env)
			t.Setenv("JWT_ACCESS_SECRET", tc.jwt)
			t.Setenv("INTERNAL_API_TOKEN", tc.token)
			_, err := Load()
			if (err == nil) != tc.ok {
				t.Fatalf("got error %v, want ok=%v", err, tc.ok)
			}
			if err != nil && tc.jwt != "" && strings.Contains(err.Error(), tc.jwt) {
				t.Fatal("the error shows the secret")
			}
		})
	}
}
