package auth

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"strconv"
	"strings"
	"time"
)

// SignHLSPath creates a short-lived "<exp>.<hex_hmac>" token authorizing access
// to all HLS manifests and .ts segments under a given object prefix.
func SignHLSPath(prefix, secret string, ttl time.Duration) string {
	exp := time.Now().UTC().Add(ttl).Unix()
	sig := computeHLSHMAC(exp, prefix, secret)
	return fmt.Sprintf("%d.%s", exp, sig)
}

// VerifyHLSPath validates "<exp>.<hex_hmac>" for the requested HLS object prefix.
func VerifyHLSPath(token, prefix, secret string) bool {
	parts := strings.Split(token, ".")
	if len(parts) != 2 {
		return false
	}
	exp, err := strconv.ParseInt(parts[0], 10, 64)
	if err != nil || time.Now().UTC().Unix() > exp {
		return false
	}
	expected := computeHLSHMAC(exp, prefix, secret)
	return hmac.Equal([]byte(parts[1]), []byte(expected))
}

func computeHLSHMAC(exp int64, prefix, secret string) string {
	mac := hmac.New(sha256.New, []byte(secret))
	_, _ = fmt.Fprintf(mac, "%d:%s", exp, strings.Trim(prefix, "/"))
	return hex.EncodeToString(mac.Sum(nil))
}
