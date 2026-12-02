package config

import (
	"fmt"
	"regexp"
	"strings"

	"github.com/kelseyhightower/envconfig"
)

// CookieConsentConfig holds the cookie pop-up settings.
// It is loaded on its own (LoadCookieConsentConfig), so AppConfig is not changed.
type CookieConsentConfig struct {
	Flow             string `envconfig:"COOKIE_FLOW" default:"disable"`
	PolicyVersion    string `envconfig:"COOKIE_POLICY_VERSION" default:"1"`
	Domain           string `envconfig:"COOKIE_CONSENT_DOMAIN"`
	GAID             string `envconfig:"COOKIE_GA_ID"`
	PrivacyPolicyURL string `envconfig:"PRIVACY_POLICY_URL"`
}

var (
	gaIDPattern          = regexp.MustCompile(`^G-[A-Z0-9]{4,20}$`)
	cookieDomainPattern  = regexp.MustCompile(`^\.?[a-zA-Z0-9]([a-zA-Z0-9.-]*[a-zA-Z0-9])?$`)
	cookieVersionPattern = regexp.MustCompile(`^[A-Za-z0-9._-]+$`)
)

// LoadCookieConsentConfig reads the cookie pop-up settings from the environment.
// GetConfig has already loaded .env into the environment by the time this runs.
func LoadCookieConsentConfig() (CookieConsentConfig, error) {
	var c CookieConsentConfig
	err := envconfig.Process("", &c)
	return c, err
}

// Enabled returns true only when COOKIE_FLOW equals "enable" (case-insensitive).
func (c CookieConsentConfig) Enabled() bool {
	return strings.EqualFold(c.Flow, "enable")
}

// Validate returns an error naming the first bad key when the flow is Enabled.
func (c CookieConsentConfig) Validate(isDevelopment bool) error {
	if !c.Enabled() {
		return nil
	}

	if c.PolicyVersion == "" {
		return fmt.Errorf("COOKIE_POLICY_VERSION is required when COOKIE_FLOW is enable")
	}
	if len(c.PolicyVersion) > 50 {
		return fmt.Errorf("COOKIE_POLICY_VERSION must be at most 50 characters")
	}
	// The version is stored in the jovvix_consent cookie and compared by the
	// page, so keep it to characters that survive cookie encoding unchanged.
	if !cookieVersionPattern.MatchString(c.PolicyVersion) {
		return fmt.Errorf("COOKIE_POLICY_VERSION may only use letters, numbers, '.', '_' and '-'")
	}

	if c.PrivacyPolicyURL == "" {
		return fmt.Errorf("PRIVACY_POLICY_URL is required when COOKIE_FLOW is enable")
	}
	if err := validateURL(c.PrivacyPolicyURL, isDevelopment); err != nil {
		return fmt.Errorf("PRIVACY_POLICY_URL: %w", err)
	}

	if c.GAID != "" && !gaIDPattern.MatchString(c.GAID) {
		return fmt.Errorf("COOKIE_GA_ID must look like G-XXXXXXX")
	}

	if c.Domain != "" && !cookieDomainPattern.MatchString(c.Domain) {
		return fmt.Errorf("COOKIE_CONSENT_DOMAIN must be a domain such as .jovvix.com")
	}

	return nil
}
