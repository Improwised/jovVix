package v1

import (
	"net/http"

	"github.com/Improwised/jovvix/api/config"
	"github.com/Improwised/jovvix/api/constants"
	"github.com/Improwised/jovvix/api/models"
	"github.com/Improwised/jovvix/api/utils"
	goqu "github.com/doug-martin/goqu/v9"
	fiber "github.com/gofiber/fiber/v2"
	"go.uber.org/zap"
)

// ConsentController handles consent-related endpoints.
type ConsentController struct {
	consentModel *models.ConsentRecordModel
	userModel    *models.UserModel
	logger       *zap.Logger
	config       config.AppConfig
}

// NewConsentController returns a new ConsentController.
func NewConsentController(goqu *goqu.Database, logger *zap.Logger, config config.AppConfig) (*ConsentController, error) {
	consentModel := models.InitConsentRecordModel(goqu, logger)
	userModel, err := models.InitUserModel(goqu, logger)
	if err != nil {
		return nil, err
	}
	return &ConsentController{
		consentModel: consentModel,
		userModel:    &userModel,
		logger:       logger,
		config:       config,
	}, nil
}

// GetConsentConfig returns the public consent configuration.
// swagger:route GET /v1/consents/config Consents GetConsentConfig
//
// Get consent configuration.
//
//	Consumes:
//	- application/json
//
//	Schemes: http, https
//
//	Responses:
//	  200: ResponseConsentConfig
func (ctrl *ConsentController) GetConsentConfig(c *fiber.Ctx) error {
	if !ctrl.config.Consent.Enabled() {
		return utils.JSONSuccess(c, http.StatusOK, map[string]any{
			"enabled": false,
		})
	}

	return utils.JSONSuccess(c, http.StatusOK, map[string]any{
		"enabled":     true,
		"privacy_url": ctrl.config.Consent.PrivacyPolicyURL,
		"terms_url":   ctrl.config.Consent.TermsURL,
		"version":     ctrl.config.Consent.PolicyVersion,
		"signup_text": ctrl.config.Consent.SignupText,
		"join_text":   ctrl.config.Consent.JoinText,
	})
}

// GetConsentStatus returns the consent status for the current user.
// Only registered when flow is enabled.
// swagger:route GET /v1/consents/status Consents GetConsentStatus
//
// Get consent status for the current user.
//
//	Consumes:
//	- application/json
//
//	Schemes: http, https
//
//	Responses:
//	  200: ResponseConsentStatus
//	  401: GenericResFailConflict
//	  404: GenericResFailNotFound
func (ctrl *ConsentController) GetConsentStatus(c *fiber.Ctx) error {
	userID, ok := c.Locals(constants.ContextUid).(string)
	if !ok || userID == "" {
		return utils.JSONError(c, http.StatusNotFound, "user not found")
	}

	record, err := ctrl.consentModel.LatestRecord(userID, constants.ConsentPurposeTermsAndPrivacy)
	if err != nil {
		ctrl.logger.Error("error fetching latest consent record", zap.Error(err))
		return utils.JSONError(c, http.StatusInternalServerError, constants.ErrGetUser)
	}

	resp := map[string]any{
		"accepted":        false,
		"has_previous":    false,
		"current_version": ctrl.config.Consent.PolicyVersion,
		"withdrawn_at":    nil,
		"delete_on":       nil,
		// So the app can name the waiting time before the user withdraws.
		"withdrawal_grace_days": constants.ConsentWithdrawalGraceDays,
	}

	if record != nil {
		resp["has_previous"] = true
		if record.Action == constants.ConsentActionGiven && record.PolicyVersion == ctrl.config.Consent.PolicyVersion {
			resp["accepted"] = true
		}
		if record.Action == constants.ConsentActionWithdrawn {
			resp["withdrawn_at"] = record.CreatedAt

			// Only registered accounts are deleted by the delete-withdrawn command, not guests.
			if kratosID, ok := c.Locals(constants.KratosID).(string); ok && kratosID != "" {
				withdrawnAt, found, err := ctrl.consentModel.WithdrawnAt(userID)
				if err != nil {
					ctrl.logger.Error("error fetching the withdrawal date", zap.Error(err))
					return utils.JSONError(c, http.StatusInternalServerError, constants.ErrGetUser)
				}
				if found {
					resp["delete_on"] = withdrawnAt.AddDate(0, 0, constants.ConsentWithdrawalGraceDays)
				}
			}
		}
	}

	return utils.JSONSuccess(c, http.StatusOK, resp)
}

// GiveConsent records a consent action for the current user.
// Only registered when flow is enabled. Accepts only channel "gate" or "settings".
// Repeat-safe: if the newest row is already "given" for the current version, no new row is inserted.
// swagger:route POST /v1/consents Consents GiveConsent
//
// Record consent for the current user.
//
//	Consumes:
//	- application/json
//
//	Schemes: http, https
//
//	Responses:
//	  200: ResponseOkWithMessage
//	  400: GenericResFailBadRequest
//	  404: GenericResError
func (ctrl *ConsentController) GiveConsent(c *fiber.Ctx) error {
	var body struct {
		Channel string `json:"channel"`
	}
	if err := c.BodyParser(&body); err != nil {
		return utils.JSONFail(c, http.StatusBadRequest, "invalid request body")
	}

	if body.Channel != constants.ConsentChannelGate && body.Channel != constants.ConsentChannelSettings {
		return utils.JSONError(c, http.StatusBadRequest, "channel must be 'gate' or 'settings'")
	}

	userID, ok := c.Locals(constants.ContextUid).(string)
	if !ok || userID == "" {
		return utils.JSONError(c, http.StatusNotFound, "user not found")
	}

	version := ctrl.config.Consent.PolicyVersion

	// Repeat-safe: check if already given for this version.
	latest, err := ctrl.consentModel.LatestRecord(userID, constants.ConsentPurposeTermsAndPrivacy)
	if err != nil {
		ctrl.logger.Error("error checking latest consent record", zap.Error(err))
		return utils.JSONError(c, http.StatusInternalServerError, constants.ErrGetUser)
	}
	if latest != nil && latest.Action == constants.ConsentActionGiven && latest.PolicyVersion == version {
		return utils.JSONSuccess(c, http.StatusOK, map[string]any{"status": "already_given"})
	}

	saved, err := ctrl.consentModel.GiveConsent(userID, version, body.Channel)
	if err != nil {
		ctrl.logger.Error("error inserting consent record", zap.Error(err))
		return utils.JSONError(c, http.StatusInternalServerError, constants.ErrGetUser)
	}
	// The account was deleted while the user was agreeing.
	if !saved {
		return utils.JSONError(c, http.StatusNotFound, "user not found")
	}

	return utils.JSONSuccess(c, http.StatusOK, map[string]any{"status": "ok"})
}

// WithdrawConsent records a consent withdrawal for the current user.
// Only registered when flow is enabled. Always uses channel "settings".
// Repeat-safe: if the newest row is already "withdrawn" for the current version, no new row is inserted.
// Exempt from enforcement so a withdrawn user can still call it.
// swagger:route POST /v1/consents/withdraw Consents WithdrawConsent
//
// Withdraw consent for the current user.
//
//	Consumes:
//	- application/json
//
//	Schemes: http, https
//
//	Responses:
//	  200: ResponseOkWithMessage
//	  500: GenericResError
func (ctrl *ConsentController) WithdrawConsent(c *fiber.Ctx) error {
	userID, ok := c.Locals(constants.ContextUid).(string)
	if !ok || userID == "" {
		return utils.JSONError(c, http.StatusNotFound, "user not found")
	}

	version := ctrl.config.Consent.PolicyVersion

	// Repeat-safe: check if already withdrawn for this version.
	latest, err := ctrl.consentModel.LatestRecord(userID, constants.ConsentPurposeTermsAndPrivacy)
	if err != nil {
		ctrl.logger.Error("error checking latest consent record", zap.Error(err))
		return utils.JSONError(c, http.StatusInternalServerError, constants.ErrGetUser)
	}
	if latest != nil && latest.Action == constants.ConsentActionWithdrawn && latest.PolicyVersion == version {
		return utils.JSONSuccess(c, http.StatusOK, map[string]any{"status": "already_withdrawn"})
	}

	_, err = ctrl.consentModel.InsertRecord(userID, constants.ConsentPurposeTermsAndPrivacy, version, constants.ConsentActionWithdrawn, constants.ConsentChannelSettings)
	if err != nil {
		ctrl.logger.Error("error inserting consent record", zap.Error(err))
		return utils.JSONError(c, http.StatusInternalServerError, constants.ErrGetUser)
	}

	return utils.JSONSuccess(c, http.StatusOK, map[string]any{"status": "ok"})
}
