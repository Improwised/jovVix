package v1

import (
	"database/sql"
	"fmt"
	"net/http"
	"net/url"
	"time"
	"unicode/utf8"

	"github.com/Improwised/jovvix/api/config"
	"github.com/Improwised/jovvix/api/constants"
	quizUtilsHelper "github.com/Improwised/jovvix/api/helpers/utils"
	"github.com/Improwised/jovvix/api/models"
	"github.com/Improwised/jovvix/api/pkg/jwt"
	"github.com/Improwised/jovvix/api/utils"
	goqu "github.com/doug-martin/goqu/v9"
	fiber "github.com/gofiber/fiber/v2"
	"github.com/lib/pq"
	"go.uber.org/zap"
)

// Guest names keep the 12-character limit used by the join flow.
const maxGuestUsernameLength = 12

// UserController for user controllers
type UserController struct {
	userModel *models.UserModel
	logger    *zap.Logger
	config    config.AppConfig
	// cookieConsentModel links the browser's cookie choices to a new guest.
	cookieConsentModel *models.CookieConsentModel
}

// NewUserController returns a user
func NewUserController(goqu *goqu.Database, logger *zap.Logger, config config.AppConfig) (*UserController, error) {
	userModel, err := models.InitUserModel(goqu, logger)
	if err != nil {
		return nil, err
	}

	return &UserController{
		userModel:          &userModel,
		logger:             logger,
		config:             config,
		cookieConsentModel: models.InitCookieConsentModel(goqu, logger),
	}, nil
}

// GetUserMeta Get Details of user
// swagger:route GET /v1/user/who User GetUserMeta
//
// Get Details of user.
//
//		Consumes:
//		- application/json
//
//		Schemes: http, https
//
//		Responses:
//		  200: ResponseUserDetails
//	     401: GenericResFailConflict
//		  500: GenericResError
func (ctrl *UserController) GetUserMeta(c *fiber.Ctx) error {
	userID := quizUtilsHelper.GetString(c.Locals(constants.ContextUid))
	kratosID := quizUtilsHelper.GetString(c.Locals(constants.KratosID))
	ctrl.logger.Debug("UserController.GetUserMeta called", zap.Any("userID", userID), zap.Any("kratosID", kratosID))

	if kratosID == "<nil>" && userID == "<nil>" {
		ctrl.logger.Error(constants.ErrUnauthenticated)
		return utils.JSONError(c, http.StatusUnauthorized, constants.ErrUnauthenticated)
	}

	if kratosID != "<nil>" {
		user, ok := quizUtilsHelper.ConvertType[models.User](c.Locals(constants.ContextUser))
		if !ok {
			ctrl.logger.Error("Cannot be able to get the userMeta details from database")
			return utils.JSONFail(c, http.StatusInternalServerError, constants.ErrGetUser)
		}

		ctrl.logger.Debug("UserController.GetUserMeta success", zap.Any("user", user))
		return utils.JSONSuccess(c, http.StatusOK, map[string]any{
			"username":               user.Username,
			"firstname":              user.FirstName,
			"email":                  user.Email,
			"role":                   "admin-user",
			"avatar":                 user.ImageKey,
			"can_create_public_quiz": ctrl.config.Quiz.IsPublicQuizAdmin(user.Email),
		})
	}

	ctrl.logger.Debug("userModel.GetById called", zap.Any("userID", userID))
	user, err := ctrl.userModel.GetById(userID)
	if err != nil {
		if err == sql.ErrNoRows {
			ctrl.logger.Error(constants.ErrGetUser, zap.Error(err))
			return utils.JSONError(c, http.StatusNotFound, constants.ErrGetUser)
		}
		ctrl.logger.Error(constants.ErrGetUser, zap.Error(err))
		return utils.JSONError(c, http.StatusInternalServerError, constants.ErrGetUser)
	}
	ctrl.logger.Debug("userModel.GetById success", zap.Any("user", user))
	ctrl.logger.Debug("UserController.GetUserMeta success", zap.Any("user", user))

	return utils.JSONSuccess(c, http.StatusOK, map[string]any{
		"username":               user.Username,
		"firstname":              user.FirstName,
		"email":                  user.Email,
		"role":                   "guest-user",
		"avatar":                 user.ImageKey,
		"can_create_public_quiz": false,
	})
}

// Create Guest user to play for quiz directly without login
// swagger:route POST /v1/user/{username} User RequestCreateQuickUser
//
// Create Guest user to play for quiz directly without login.
//
//		Consumes:
//		- application/json
//
//		Schemes: http, https
//
//		Responses:
//		  200: ResponseUserDetails
//	     400: GenericResFailNotFound
//		  500: GenericResError
func (ctrl *UserController) CreateGuestUser(c *fiber.Ctx) error {
	// Fiber leaves path params URL-encoded, and the join page encodes the name (#402).
	username, err := url.PathUnescape(c.Params(constants.Username))
	if err != nil {
		return utils.JSONError(c, http.StatusBadRequest, "please provide a valid username")
	}

	avatarName := c.Query("avatar_name")
	if username == "" || avatarName == "" {
		return utils.JSONError(c, http.StatusBadRequest, "please provide username and avatar name")
	}
	if utf8.RuneCountInString(username) > maxGuestUsernameLength {
		return utils.JSONError(c, http.StatusBadRequest, fmt.Sprintf("username must be at most %d characters", maxGuestUsernameLength))
	}

	// When consent flow is enabled, require consent=true query param.
	if ctrl.config.Consent.Enabled() {
		consent := c.Query("consent")
		if consent != "true" {
			return utils.JSONError(c, http.StatusBadRequest, constants.ErrConsentRequired)
		}
	}

	userObj := models.User{
		FirstName: username,
		Username:  username,
		Roles:     "user",
		ImageKey:  avatarName,
	}

	// Choose insert function based on consent flow state.
	insertFn := func(u models.User) (models.User, error) {
		if ctrl.config.Consent.Enabled() {
			return ctrl.userModel.InsertUserWithConsent(u, ctrl.config.Consent.PolicyVersion, constants.ConsentChannelJoin)
		}
		return ctrl.userModel.InsertUser(u)
	}

	user, err := insertFn(userObj)
	if err != nil {
		pqErr, ok := quizUtilsHelper.ConvertType[*pq.Error](err)
		retrying := 0

		if !ok {
			ctrl.logger.Debug("unable to convert postgres error")
			return utils.JSONError(c, http.StatusInternalServerError, constants.ErrorTypeConversion)
		}

		if pqErr.Code == "23505" {

			if pqErr.Constraint != constants.UserUkey {
				ctrl.logger.Debug("user wants to use the username which is already registered")
				return utils.JSONError(c, http.StatusInternalServerError, fmt.Sprintf("username (%s) already registered", user.Username))
			}

			for {
				if retrying > 30 {
					break
				} else {
					user.Username = quizUtilsHelper.GenerateNewStringHavingSuffixName(user.Username, 5, maxGuestUsernameLength)
					user, err = insertFn(user)
					if err != nil {
						retrying++
					} else {
						break
					}
				}
			}
		}

		if err != nil {
			ctrl.logger.Error("unable to insert the user registered with kratos into the database and username is - "+user.Username, zap.Error(err))
			return utils.JSONError(c, http.StatusInternalServerError, constants.ErrKratosDataInsertion)
		}
	}

	cookieExpirationTime, err := time.ParseDuration(ctrl.config.Kratos.CookieExpirationTime)
	if err != nil {
		ctrl.logger.Debug("unable to parse the duration for the cookie expiration", zap.Error(err))
		return utils.JSONError(c, http.StatusInternalServerError, constants.ErrKratosCookieTime)
	}

	token, err := jwt.CreateToken(ctrl.config, user.ID, time.Now().Add(time.Hour*2))
	if err != nil {
		ctrl.logger.Error("error while creating token", zap.Error(err), zap.Any("id", user.ID))
		return utils.JSONFail(c, http.StatusInternalServerError, constants.ErrLoginUser)
	}

	// HttpOnly keeps the session JWT out of reach of page scripts (XSS).
	userCookie := &fiber.Cookie{
		Name:     constants.CookieUser,
		Value:    token,
		Expires:  time.Now().Add(cookieExpirationTime),
		HTTPOnly: true,
	}

	c.Cookie(userCookie)

	// Cookie pop-up: give this browser's cookie choices to the new guest, only
	// once the guest really has a session (after the token is created).
	linkBrowserCookieChoices(c, ctrl.cookieConsentModel, ctrl.logger, ctrl.config.Cookie, user.ID)

	return utils.JSONSuccess(c, http.StatusOK, user)
}
