package kratos

import (
	"bufio"
	"os"
	"slices"
	"strings"
	"testing"
)

// readEnvFile parses KEY=VALUE lines the way docker compose env_file does, skipping comments and blanks.
func readEnvFile(t *testing.T, path string) map[string]string {
	t.Helper()
	f, err := os.Open(path)
	if err != nil {
		t.Fatalf("open %s: %v", path, err)
	}
	defer f.Close()

	env := map[string]string{}
	sc := bufio.NewScanner(f)
	for sc.Scan() {
		line := strings.TrimSpace(sc.Text())
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		if k, v, ok := strings.Cut(line, "="); ok {
			env[k] = v
		}
	}
	if err := sc.Err(); err != nil {
		t.Fatalf("read %s: %v", path, err)
	}
	return env
}

// Kratos silently ignores env names that don't map to a config key, so a wrong name leaves the
// hardcoded 127.0.0.1 values in kratos.yml in force and sign-up breaks on any other origin (#432).
func TestEnvKratosSetsWebAndAPIOrigins(t *testing.T) {
	env := readEnvFile(t, "../../.env.kratos")
	web := env["SELFSERVICE_DEFAULT_BROWSER_RETURN_URL"]
	if web == "" {
		t.Fatal("SELFSERVICE_DEFAULT_BROWSER_RETURN_URL is not set")
	}

	if _, ok := env["CORS_ALLOWED_ORIGINS"]; ok {
		t.Error("CORS_ALLOWED_ORIGINS is not a Kratos key; use SERVE_PUBLIC_CORS_ALLOWED_ORIGINS")
	}
	origins := strings.Split(env["SERVE_PUBLIC_CORS_ALLOWED_ORIGINS"], ",")
	if !slices.Contains(origins, web) {
		t.Errorf("SERVE_PUBLIC_CORS_ALLOWED_ORIGINS = %q, want it to include the web origin %q",
			env["SERVE_PUBLIC_CORS_ALLOWED_ORIGINS"], web)
	}

	for _, key := range []string{
		"SELFSERVICE_FLOWS_LOGIN_AFTER_DEFAULT_BROWSER_RETURN_URL",
		"SELFSERVICE_FLOWS_REGISTRATION_AFTER_DEFAULT_BROWSER_RETURN_URL",
	} {
		if !strings.HasSuffix(env[key], "/api/v1/kratos/auth") {
			t.Errorf("%s = %q, want the API's /api/v1/kratos/auth URL", key, env[key])
		}
	}

	for _, key := range []string{
		"SELFSERVICE_FLOWS_VERIFICATION_AFTER_DEFAULT_BROWSER_RETURN_URL",
		"SELFSERVICE_FLOWS_LOGOUT_AFTER_DEFAULT_BROWSER_RETURN_URL",
	} {
		if !strings.HasPrefix(env[key], web+"/") {
			t.Errorf("%s = %q, want a page under the web origin %q", key, env[key], web)
		}
	}

	if got, want := env["SELFSERVICE_METHODS_OIDC_CONFIG_BASE_REDIRECT_URI"], env["SERVE_PUBLIC_BASE_URL"]; got == "" || got != want {
		t.Errorf("SELFSERVICE_METHODS_OIDC_CONFIG_BASE_REDIRECT_URI = %q, want SERVE_PUBLIC_BASE_URL %q", got, want)
	}
}

// Kratos merges SERVE_PUBLIC_CORS_ALLOWED_ORIGINS into kratos.yml's allowed_origins by index. With two
// yaml entries, a one-origin env value keeps the second entry, and Kratos exits if the two are equal.
// One entry means any env value replaces the list. An empty list would allow every origin when the env is unset.
func TestKratosYmlCORSOriginsAreReplacedByEnv(t *testing.T) {
	raw, err := os.ReadFile("kratos.yml")
	if err != nil {
		t.Fatalf("read kratos.yml: %v", err)
	}
	// shortcut: counts "- " lines under allowed_origins by indentation, not a YAML parse; fine while the block stays a plain list.
	var origins []string
	in := false
	for _, line := range strings.Split(string(raw), "\n") {
		trimmed := strings.TrimSpace(line)
		switch {
		case trimmed == "allowed_origins:":
			in = true
		case in && strings.HasPrefix(trimmed, "- "):
			origins = append(origins, strings.TrimPrefix(trimmed, "- "))
		case in:
			in = false
		}
	}
	if len(origins) != 1 {
		t.Errorf("kratos.yml allowed_origins = %q, want exactly one entry", origins)
	}

	env := strings.Split(readEnvFile(t, "../../.env.kratos")["SERVE_PUBLIC_CORS_ALLOWED_ORIGINS"], ",")
	for _, want := range []string{"http://127.0.0.1:5000", "http://localhost:5000"} {
		if !slices.Contains(env, want) {
			t.Errorf("SERVE_PUBLIC_CORS_ALLOWED_ORIGINS = %q, want it to include %q", env, want)
		}
	}
}
