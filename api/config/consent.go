package config

import (
	"fmt"
	"net/url"
	"strings"
)

// ConsentConfig holds all consent-flow settings.
type ConsentConfig struct {
	Flow              string `envconfig:"CONSENT_FLOW" default:"disable"`
	PrivacyPolicyURL  string `envconfig:"PRIVACY_POLICY_URL"`
	TermsURL          string `envconfig:"TERMS_URL"`
	PolicyVersion     string `envconfig:"CONSENT_POLICY_VERSION" default:"1"`
	SignupText        string `envconfig:"CONSENT_SIGNUP_TEXT"`
	JoinText          string `envconfig:"CONSENT_JOIN_TEXT"`
	WithdrawGraceDays int    `envconfig:"CONSENT_WITHDRAW_GRACE_DAYS" default:"30"`
}

// Enabled returns true only when CONSENT_FLOW equals "enable" (case-insensitive).
func (c ConsentConfig) Enabled() bool {
	return strings.EqualFold(c.Flow, "enable")
}

// Validate returns an error naming the first bad key when the flow is Enabled.
// Both URLs must be non-empty with a non-empty host, start with http:// or https://,
// and use https:// when the app is not running locally.
// PolicyVersion must be at most 50 characters.
// WithdrawGraceDays must not be negative.
func (c ConsentConfig) Validate(isDevelopment bool) error {
	if !c.Enabled() {
		return nil
	}

	if c.PrivacyPolicyURL == "" {
		return fmt.Errorf("PRIVACY_POLICY_URL is required when CONSENT_FLOW is enable")
	}
	if err := validateURL(c.PrivacyPolicyURL, isDevelopment); err != nil {
		return fmt.Errorf("PRIVACY_POLICY_URL: %w", err)
	}

	if c.TermsURL == "" {
		return fmt.Errorf("TERMS_URL is required when CONSENT_FLOW is enable")
	}
	if err := validateURL(c.TermsURL, isDevelopment); err != nil {
		return fmt.Errorf("TERMS_URL: %w", err)
	}

	if c.PolicyVersion == "" {
		return fmt.Errorf("CONSENT_POLICY_VERSION is required when CONSENT_FLOW is enable")
	}
	if len(c.PolicyVersion) > 50 {
		return fmt.Errorf("CONSENT_POLICY_VERSION must be at most 50 characters")
	}

	if c.WithdrawGraceDays < 0 {
		return fmt.Errorf("CONSENT_WITHDRAW_GRACE_DAYS must not be negative")
	}

	if err := validateConsentText(c.SignupText); err != nil {
		return fmt.Errorf("CONSENT_SIGNUP_TEXT: %w", err)
	}
	if err := validateConsentText(c.JoinText); err != nil {
		return fmt.Errorf("CONSENT_JOIN_TEXT: %w", err)
	}

	return nil
}

// validateConsentText checks that a custom consent sentence links to both
// policies. An empty text is allowed; the app then uses its built-in sentence.
func validateConsentText(text string) error {
	if strings.TrimSpace(text) == "" {
		return nil
	}
	if !strings.Contains(text, "{terms}") || !strings.Contains(text, "{privacy}") {
		return fmt.Errorf("must contain both {terms} and {privacy}")
	}
	return nil
}

func validateURL(rawURL string, isDevelopment bool) error {
	u, err := url.Parse(rawURL)
	if err != nil {
		return fmt.Errorf("invalid URL: %w", err)
	}
	if u.Scheme != "http" && u.Scheme != "https" {
		return fmt.Errorf("must start with http:// or https://")
	}
	if u.Host == "" {
		return fmt.Errorf("host must not be empty")
	}
	if !isDevelopment && u.Scheme != "https" {
		return fmt.Errorf("must use https:// when not in development")
	}
	return nil
}
