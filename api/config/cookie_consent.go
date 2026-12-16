package config

import (
	"fmt"
	"net/url"
	"regexp"
	"strings"
)

// CookieConsentConfig holds the cookie pop-up settings. It is loaded with the
// other app settings (AppConfig.Cookie).
type CookieConsentConfig struct {
	Flow          string `envconfig:"COOKIE_FLOW" default:"disable"`
	PolicyVersion string `envconfig:"COOKIE_POLICY_VERSION" default:"1"`
	Domain        string `envconfig:"COOKIE_CONSENT_DOMAIN"`
	GAID          string `envconfig:"COOKIE_GA_ID"`
	// PolicyURL is an optional link to the part of the Privacy Policy that
	// lists every cookie and browser item, for example
	// https://example.com/privacy-policy/#cookies-tracking. Empty = the pop-up
	// shows no "full list" link.
	PolicyURL string `envconfig:"COOKIE_POLICY_URL"`
	// AllowedOrigins lists other websites (comma-separated origins, for example
	// https://example.com) that may read the cookie settings and save a choice,
	// so one choice is shared with them. Only the two cookie routes allow them
	// (see middlewares.CORS); every other route keeps WEB_URL alone.
	AllowedOrigins string `envconfig:"COOKIE_ALLOWED_ORIGINS"`
	// PrivacyPolicyURL is not read here: GetConfig copies it from the consent
	// settings (PRIVACY_POLICY_URL), so the pop-up links to the same page.
	PrivacyPolicyURL string `ignored:"true"`
}

var (
	gaIDPattern          = regexp.MustCompile(`^G-[A-Z0-9]{4,20}$`)
	cookieDomainPattern  = regexp.MustCompile(`^\.?[a-zA-Z0-9]([a-zA-Z0-9.-]*[a-zA-Z0-9])?$`)
	cookieVersionPattern = regexp.MustCompile(`^[A-Za-z0-9._-]+$`)
)

// Enabled returns true only when COOKIE_FLOW equals "enable" (case-insensitive).
func (c CookieConsentConfig) Enabled() bool {
	return strings.EqualFold(c.Flow, "enable")
}

// Origins returns COOKIE_ALLOWED_ORIGINS as a list, without blanks.
func (c CookieConsentConfig) Origins() []string {
	var origins []string
	for _, origin := range strings.Split(c.AllowedOrigins, ",") {
		if origin = strings.TrimSpace(origin); origin != "" {
			origins = append(origins, origin)
		}
	}
	return origins
}

// SharedHosts returns the host (with any port) of each COOKIE_ALLOWED_ORIGINS
// entry, for example "example.com". The pop-up names these sites, so it says
// the choice is shared only when it really is.
func (c CookieConsentConfig) SharedHosts() []string {
	var hosts []string
	for _, origin := range c.Origins() {
		if u, err := url.Parse(origin); err == nil && u.Host != "" {
			hosts = append(hosts, u.Host)
		}
	}
	return hosts
}

// Validate returns an error naming the first bad key. COOKIE_ALLOWED_ORIGINS
// is always checked, because the other website reads the settings (and learns
// that the flow is off) even when the flow is off. The other keys are checked
// only when the flow is Enabled.
func (c CookieConsentConfig) Validate(isDevelopment bool) error {
	for _, origin := range c.Origins() {
		if err := validateOrigin(origin, isDevelopment); err != nil {
			return fmt.Errorf("COOKIE_ALLOWED_ORIGINS: %w", err)
		}
	}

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

	// validateURL allows only http and https, so a "javascript:" link can never
	// reach the pop-up. A #section is allowed.
	if c.PolicyURL != "" {
		if err := validateURL(c.PolicyURL, isDevelopment); err != nil {
			return fmt.Errorf("COOKIE_POLICY_URL: %w", err)
		}
	}

	if c.GAID != "" && !gaIDPattern.MatchString(c.GAID) {
		return fmt.Errorf("COOKIE_GA_ID must look like G-XXXXXXX")
	}

	if c.Domain != "" && !cookieDomainPattern.MatchString(c.Domain) {
		return fmt.Errorf("COOKIE_CONSENT_DOMAIN must be a domain such as .example.com")
	}

	return nil
}

// validateOrigin accepts only an exact origin: scheme and host (and port),
// with nothing else. validateURL adds the scheme rules (https outside
// development). "*" is refused: the cookie routes send credentials, so every
// allowed site must be named.
func validateOrigin(origin string, isDevelopment bool) error {
	if strings.Contains(origin, "*") {
		return fmt.Errorf("%q: a wildcard is not allowed; name each website", origin)
	}
	if err := validateURL(origin, isDevelopment); err != nil {
		return fmt.Errorf("%q: %w", origin, err)
	}
	u, _ := url.Parse(origin)
	if u.Path != "" || u.User != nil || strings.ContainsAny(origin, "?#") {
		return fmt.Errorf("%q must be only scheme and host, such as https://example.com (no path or trailing slash)", origin)
	}
	return nil
}
