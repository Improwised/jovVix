package main

import (
	"os"
	"strings"
	"testing"

	"gopkg.in/yaml.v3"
)

// Host ports the browser must reach: web, API and the Kratos public API.
var publicHostPorts = map[string]bool{"5000": true, "3000": true, "4433": true}

// Every other published port must bind to loopback, so a stack started on a server
// does not expose the database, cache, Kratos admin API or mail service to other hosts.
func TestComposePublishesInternalPortsOnLoopbackOnly(t *testing.T) {
	for _, path := range []string{"../docker-compose.yaml", "docker-compose.yaml"} {
		raw, err := os.ReadFile(path)
		if err != nil {
			t.Fatalf("read %s: %v", path, err)
		}
		var compose struct {
			Services map[string]struct {
				Ports []any `yaml:"ports"`
			} `yaml:"services"`
		}
		if err := yaml.Unmarshal(raw, &compose); err != nil {
			t.Fatalf("parse %s: %v", path, err)
		}
		if len(compose.Services) == 0 {
			t.Fatalf("%s: no services parsed", path)
		}
		for name, svc := range compose.Services {
			for _, p := range svc.Ports {
				// shortcut: only the short "[ip:]host:container" form is checked; extend if a file uses the long form.
				s, ok := p.(string)
				if !ok {
					t.Errorf("%s: %s: port %v is not in short form", path, name, p)
					continue
				}
				if strings.HasPrefix(s, "127.0.0.1:") {
					continue
				}
				if host, _, found := strings.Cut(s, ":"); !found || !publicHostPorts[host] {
					t.Errorf("%s: %s publishes %q on all interfaces; bind it to 127.0.0.1", path, name, s)
				}
			}
		}
	}
}
