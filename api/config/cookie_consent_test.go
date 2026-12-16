package config

import (
	"strings"
	"testing"

	"github.com/kelseyhightower/envconfig"
	"github.com/stretchr/testify/assert"
)

func TestCookieConsentConfig_Enabled(t *testing.T) {
	tests := []struct {
		name   string
		flow   string
		wanted bool
	}{
		{"exact enable", "enable", true},
		{"case insensitive", "ENABLE", true},
		{"disable", "disable", false},
		{"empty", "", false},
		{"other value", "on", false},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			c := CookieConsentConfig{Flow: tt.flow}
			assert.Equal(t, tt.wanted, c.Enabled())
		})
	}
}

func TestCookieConsentConfig_Validate_Off(t *testing.T) {
	// When the flow is off, bad values do not matter.
	c := CookieConsentConfig{Flow: "disable", GAID: "bad", Domain: "bad domain;"}
	assert.NoError(t, c.Validate(false))
}

func TestCookieConsentConfig_Validate_OriginsCheckedWhenOff(t *testing.T) {
	// The other website reads the settings even when the flow is off, so a
	// bad origin is refused whatever the flow.
	c := CookieConsentConfig{Flow: "disable", AllowedOrigins: "https://*.example.com"}
	assert.ErrorContains(t, c.Validate(false), "COOKIE_ALLOWED_ORIGINS")
}

func TestCookieConsentConfig_SharedHosts(t *testing.T) {
	c := CookieConsentConfig{AllowedOrigins: "https://example.com, https://www.example.com, http://127.0.0.1:4321"}
	assert.Equal(t, []string{"example.com", "www.example.com", "127.0.0.1:4321"}, c.SharedHosts())
	assert.Empty(t, CookieConsentConfig{}.SharedHosts())
}

func TestCookieConsentConfig_Origins(t *testing.T) {
	c := CookieConsentConfig{AllowedOrigins: " https://example.com ,, https://www.example.com,"}
	assert.Equal(t, []string{"https://example.com", "https://www.example.com"}, c.Origins())
	assert.Empty(t, CookieConsentConfig{}.Origins())
}

func TestCookieConsentConfig_Validate(t *testing.T) {
	valid := func() CookieConsentConfig {
		return CookieConsentConfig{
			Flow:             "enable",
			PolicyVersion:    "1",
			PrivacyPolicyURL: "https://example.com/privacy",
		}
	}

	tests := []struct {
		name    string
		change  func(c *CookieConsentConfig)
		isDev   bool
		wantErr string
	}{
		{"valid minimal", func(c *CookieConsentConfig) {}, false, ""},
		{"valid with GA and domain", func(c *CookieConsentConfig) { c.GAID = "G-ABC1234"; c.Domain = ".example.com" }, false, ""},
		{"domain without dot", func(c *CookieConsentConfig) { c.Domain = "example.com" }, false, ""},
		{"empty version", func(c *CookieConsentConfig) { c.PolicyVersion = "" }, false, "COOKIE_POLICY_VERSION"},
		{"long version", func(c *CookieConsentConfig) { c.PolicyVersion = strings.Repeat("a", 51) }, false, "COOKIE_POLICY_VERSION"},
		{"version with space", func(c *CookieConsentConfig) { c.PolicyVersion = "Dec 2026" }, false, "COOKIE_POLICY_VERSION"},
		{"version with plus", func(c *CookieConsentConfig) { c.PolicyVersion = "v1+2" }, false, "COOKIE_POLICY_VERSION"},
		{"version with dash and dot", func(c *CookieConsentConfig) { c.PolicyVersion = "Dec-2026.1" }, false, ""},
		{"missing privacy url", func(c *CookieConsentConfig) { c.PrivacyPolicyURL = "" }, false, "PRIVACY_POLICY_URL"},
		{"http privacy url outside dev", func(c *CookieConsentConfig) { c.PrivacyPolicyURL = "http://example.com/p" }, false, "PRIVACY_POLICY_URL"},
		{"http privacy url in dev", func(c *CookieConsentConfig) { c.PrivacyPolicyURL = "http://127.0.0.1/p" }, true, ""},
		{"bad GA id", func(c *CookieConsentConfig) { c.GAID = "UA-123" }, false, "COOKIE_GA_ID"},
		{"GA id with script text", func(c *CookieConsentConfig) { c.GAID = "G-ABC\"><script>" }, false, "COOKIE_GA_ID"},
		{"bad domain", func(c *CookieConsentConfig) { c.Domain = "example.com; path=/" }, false, "COOKIE_CONSENT_DOMAIN"},
		{"policy url with section", func(c *CookieConsentConfig) { c.PolicyURL = "https://example.com/privacy-policy/#cookies-tracking" }, false, ""},
		{"http policy url outside dev", func(c *CookieConsentConfig) { c.PolicyURL = "http://example.com/privacy-policy/" }, false, "COOKIE_POLICY_URL"},
		{"http policy url in dev", func(c *CookieConsentConfig) { c.PolicyURL = "http://127.0.0.1:4321/privacy-policy/#cookies-tracking" }, true, ""},
		{"javascript policy url", func(c *CookieConsentConfig) { c.PolicyURL = "javascript:alert(1)" }, true, "COOKIE_POLICY_URL"},
		{"policy url without host", func(c *CookieConsentConfig) { c.PolicyURL = "/privacy-policy/" }, false, "COOKIE_POLICY_URL"},
		{"allowed origins", func(c *CookieConsentConfig) { c.AllowedOrigins = "https://example.com, https://www.example.com" }, false, ""},
		{"origin with port in dev", func(c *CookieConsentConfig) { c.AllowedOrigins = "http://127.0.0.1:4321" }, true, ""},
		{"http origin outside dev", func(c *CookieConsentConfig) { c.AllowedOrigins = "http://example.com" }, false, "COOKIE_ALLOWED_ORIGINS"},
		{"origin with trailing slash", func(c *CookieConsentConfig) { c.AllowedOrigins = "https://example.com/" }, false, "COOKIE_ALLOWED_ORIGINS"},
		{"origin with path", func(c *CookieConsentConfig) { c.AllowedOrigins = "https://example.com/blog" }, false, "COOKIE_ALLOWED_ORIGINS"},
		{"wildcard origin", func(c *CookieConsentConfig) { c.AllowedOrigins = "https://*.example.com" }, false, "COOKIE_ALLOWED_ORIGINS"},
		{"star origin", func(c *CookieConsentConfig) { c.AllowedOrigins = "*" }, false, "COOKIE_ALLOWED_ORIGINS"},
		{"origin without scheme", func(c *CookieConsentConfig) { c.AllowedOrigins = "example.com" }, false, "COOKIE_ALLOWED_ORIGINS"},
		{"origin with query", func(c *CookieConsentConfig) { c.AllowedOrigins = "https://example.com?x=1" }, false, "COOKIE_ALLOWED_ORIGINS"},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			c := valid()
			tt.change(&c)
			err := c.Validate(tt.isDev)
			if tt.wantErr == "" {
				assert.NoError(t, err)
			} else {
				assert.ErrorContains(t, err, tt.wantErr)
			}
		})
	}
}

// loadAppConfig reads the consent and cookie settings the way GetConfig does
// (other parts of AppConfig need keys these tests do not set).
func loadAppConfig(t *testing.T) AppConfig {
	t.Helper()
	var c AppConfig
	assert.NoError(t, envconfig.Process("APP_PORT", &c.Consent))
	assert.NoError(t, envconfig.Process("APP_PORT", &c.Cookie))
	c.shareSettings()
	return c
}

func TestCookieConfig_Defaults(t *testing.T) {
	t.Setenv("COOKIE_FLOW", "")
	t.Setenv("COOKIE_POLICY_VERSION", "")
	c := loadAppConfig(t).Cookie
	assert.False(t, c.Enabled())
}

func TestCookieConfig_FromEnv(t *testing.T) {
	t.Setenv("COOKIE_FLOW", "enable")
	t.Setenv("COOKIE_POLICY_VERSION", "3")
	t.Setenv("COOKIE_CONSENT_DOMAIN", ".example.com")
	t.Setenv("COOKIE_GA_ID", "G-TEST1234")
	t.Setenv("PRIVACY_POLICY_URL", "https://example.com/privacy")
	app := loadAppConfig(t)
	c := app.Cookie
	assert.True(t, c.Enabled())
	assert.Equal(t, "3", c.PolicyVersion)
	assert.Equal(t, ".example.com", c.Domain)
	assert.Equal(t, "G-TEST1234", c.GAID)
	// Read once, by the consent settings, and shared with the cookie pop-up.
	assert.Equal(t, "https://example.com/privacy", app.Consent.PrivacyPolicyURL)
	assert.Equal(t, app.Consent.PrivacyPolicyURL, c.PrivacyPolicyURL)
}
