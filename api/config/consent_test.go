package config

import (
	"testing"

	"github.com/stretchr/testify/assert"
)

func TestConsentConfig_Enabled(t *testing.T) {
	tests := []struct {
		name   string
		flow   string
		wanted bool
	}{
		{"exact enable", "enable", true},
		{"case insensitive ENABLE", "ENABLE", true},
		{"case insensitive Enable", "Enable", true},
		{"disable", "disable", false},
		{"empty", "", false},
		{"other value", "disabled", false},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			c := ConsentConfig{Flow: tt.flow}
			assert.Equal(t, tt.wanted, c.Enabled())
		})
	}
}

func TestConsentConfig_Validate_Off(t *testing.T) {
	// When flow is off, Validate must return nil regardless of other values
	c := ConsentConfig{Flow: "disable"}
	assert.NoError(t, c.Validate(true))
}

func TestConsentConfig_Defaults(t *testing.T) {
	// With no keys set (all zero values), Enabled is false so Validate passes.
	c := ConsentConfig{}
	assert.False(t, c.Enabled())
	assert.NoError(t, c.Validate(true))
	// Default values via envconfig tags are set by envconfig, not by zero-initialisation.
	// This test confirms that a zero-value struct does not trigger enabled behaviour.
}

func TestConsentConfig_Validate_On(t *testing.T) {
	tests := []struct {
		name          string
		config        ConsentConfig
		isDevelopment bool
		wantErr       bool
	}{
		{
			name: "valid, development (http ok)",
			config: ConsentConfig{
				Flow:             "enable",
				PrivacyPolicyURL: "http://example.com/privacy",
				TermsURL:         "http://example.com/terms",
				PolicyVersion:    "1",
			},
			isDevelopment: true,
			wantErr:       false,
		},
		{
			name: "valid, production (https required)",
			config: ConsentConfig{
				Flow:             "enable",
				PrivacyPolicyURL: "https://example.com/privacy",
				TermsURL:         "https://example.com/terms",
				PolicyVersion:    "2026-11-v1",
			},
			isDevelopment: false,
			wantErr:       false,
		},
		{
			name: "missing privacy URL",
			config: ConsentConfig{
				Flow:          "enable",
				TermsURL:      "http://example.com/terms",
				PolicyVersion: "1",
			},
			isDevelopment: true,
			wantErr:       true,
		},
		{
			name: "missing terms URL",
			config: ConsentConfig{
				Flow:             "enable",
				PrivacyPolicyURL: "http://example.com/privacy",
				PolicyVersion:    "1",
			},
			isDevelopment: true,
			wantErr:       true,
		},
		{
			name: "empty policy version",
			config: ConsentConfig{
				Flow:             "enable",
				PrivacyPolicyURL: "http://example.com/privacy",
				TermsURL:         "http://example.com/terms",
				PolicyVersion:    "",
			},
			isDevelopment: true,
			wantErr:       true,
		},
		{
			name: "policy version over 50 characters",
			config: ConsentConfig{
				Flow:             "enable",
				PrivacyPolicyURL: "http://example.com/privacy",
				TermsURL:         "http://example.com/terms",
				PolicyVersion:    "abcdefghijklmnopqrstuvwxyz-abcdefghijklmnopqrstuvwxyz-12345",
			},
			isDevelopment: true,
			wantErr:       true,
		},
		{
			name: "http in production fails",
			config: ConsentConfig{
				Flow:             "enable",
				PrivacyPolicyURL: "http://example.com/privacy",
				TermsURL:         "https://example.com/terms",
				PolicyVersion:    "1",
			},
			isDevelopment: false,
			wantErr:       true,
		},
		{
			name: "second URL http in production fails",
			config: ConsentConfig{
				Flow:             "enable",
				PrivacyPolicyURL: "https://example.com/privacy",
				TermsURL:         "http://example.com/terms",
				PolicyVersion:    "1",
			},
			isDevelopment: false,
			wantErr:       true,
		},
		{
			name: "missing host in URL",
			config: ConsentConfig{
				Flow:             "enable",
				PrivacyPolicyURL: "http:///privacy",
				TermsURL:         "http://example.com/terms",
				PolicyVersion:    "1",
			},
			isDevelopment: true,
			wantErr:       true,
		},
		{
			name: "negative grace days",
			config: ConsentConfig{
				Flow:              "enable",
				PrivacyPolicyURL:  "http://example.com/privacy",
				TermsURL:          "http://example.com/terms",
				PolicyVersion:     "1",
				WithdrawGraceDays: -1,
			},
			isDevelopment: true,
			wantErr:       true,
		},
		{
			name: "invalid scheme",
			config: ConsentConfig{
				Flow:             "enable",
				PrivacyPolicyURL: "ftp://example.com/privacy",
				TermsURL:         "http://example.com/terms",
				PolicyVersion:    "1",
			},
			isDevelopment: true,
			wantErr:       true,
		},
		{
			name: "custom texts with both placeholders",
			config: ConsentConfig{
				Flow:             "enable",
				PrivacyPolicyURL: "http://example.com/privacy",
				TermsURL:         "http://example.com/terms",
				PolicyVersion:    "1",
				SignupText:       "I agree to the {terms} and the {privacy} of jovVix.",
				JoinText:         "I agree to the {terms} and the {privacy}.",
			},
			isDevelopment: true,
			wantErr:       false,
		},
		{
			name: "signup text without links fails",
			config: ConsentConfig{
				Flow:             "enable",
				PrivacyPolicyURL: "http://example.com/privacy",
				TermsURL:         "http://example.com/terms",
				PolicyVersion:    "1",
				SignupText:       "I agree to continue.",
			},
			isDevelopment: true,
			wantErr:       true,
		},
		{
			name: "join text missing {privacy} fails",
			config: ConsentConfig{
				Flow:             "enable",
				PrivacyPolicyURL: "http://example.com/privacy",
				TermsURL:         "http://example.com/terms",
				PolicyVersion:    "1",
				JoinText:         "I agree to the {terms}.",
			},
			isDevelopment: true,
			wantErr:       true,
		},
		{
			name: "all fields missing when enabled",
			config: ConsentConfig{
				Flow: "enable",
			},
			isDevelopment: true,
			wantErr:       true,
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			err := tt.config.Validate(tt.isDevelopment)
			if tt.wantErr {
				assert.Error(t, err)
			} else {
				assert.NoError(t, err)
			}
		})
	}
}
