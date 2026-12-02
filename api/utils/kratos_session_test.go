
package utils

import (
	"errors"
	"net/http"
	"testing"

	"github.com/Improwised/jovvix/api/constants"
	"github.com/go-resty/resty/v2"
)

func TestKratosSessionFailure(t *testing.T) {
	tests := []struct {
		name           string
		responseStatus int
		hasResponse    bool
		hasError       bool
		wantStatus     int
		wantMessage    string
	}{
		{
			name:        "nil response",
			wantStatus:  http.StatusBadGateway,
			wantMessage: constants.ErrKratosAuth,
		},
		{
			name:        "transport error",
			hasError:    true,
			wantStatus:  http.StatusBadGateway,
			wantMessage: constants.ErrKratosAuth,
		},
		{
			name:           "transport error takes priority over response status",
			responseStatus: http.StatusUnauthorized,
			hasResponse:    true,
			hasError:       true,
			wantStatus:     http.StatusBadGateway,
			wantMessage:    constants.ErrKratosAuth,
		},
		{
			name:           "response with zero status code",
			responseStatus: 0,
			hasResponse:    true,
			wantStatus:     http.StatusBadGateway,
			wantMessage:    constants.ErrKratosAuth,
		},
		{
			name:           "unauthorized session",
			responseStatus: http.StatusUnauthorized,
			hasResponse:    true,
			wantStatus:     http.StatusUnauthorized,
			wantMessage:    constants.ErrSessionExpired,
		},
		{
			name:           "forbidden response",
			responseStatus: http.StatusForbidden,
			hasResponse:    true,
			wantStatus:     http.StatusForbidden,
			wantMessage:    constants.ErrKratosAuth,
		},
		{
			name:           "internal server error",
			responseStatus: http.StatusInternalServerError,
			hasResponse:    true,
			wantStatus:     http.StatusInternalServerError,
			wantMessage:    constants.ErrKratosAuth,
		},
		{
			name:           "other HTTP status",
			responseStatus: http.StatusTooManyRequests,
			hasResponse:    true,
			wantStatus:     http.StatusTooManyRequests,
			wantMessage:    constants.ErrKratosAuth,
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			var response *resty.Response
			var requestErr error

			if tt.hasResponse {
				response = &resty.Response{
					RawResponse: &http.Response{
						StatusCode: tt.responseStatus,
					},
				}
			}

			if tt.hasError {
				requestErr = errors.New("simulated transport error")
			}

			gotStatus, gotMessage := KratosSessionFailure(response, requestErr)

			if gotStatus != tt.wantStatus {
				t.Errorf(
					"KratosSessionFailure() status = %d, want %d",
					gotStatus,
					tt.wantStatus,
				)
			}

			if gotMessage != tt.wantMessage {
				t.Errorf(
					"KratosSessionFailure() message = %q, want %q",
					gotMessage,
					tt.wantMessage,
				)
			}
		})
	}
}
