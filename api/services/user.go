package services

import (
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/Improwised/jovvix/api/config"
	"github.com/Improwised/jovvix/api/constants"
	"github.com/Improwised/jovvix/api/models"
	"github.com/doug-martin/goqu/v9"
	"github.com/go-resty/resty/v2"
	"go.uber.org/zap"
)

// kratosDeleteTimeout limits the call to Kratos, which runs inside the deletion transaction.
const kratosDeleteTimeout = 10 * time.Second

var (
	// errIdentityNotFound is returned when Kratos says the identity does not exist.
	errIdentityNotFound = errors.New("kratos identity not found, check SERVE_ADMIN_BASE_URL")
	// errKratosNoAnswer is returned when the call got no answer, so Kratos may still have done it.
	errKratosNoAnswer = errors.New("no answer from the kratos admin API")
)

type UserService struct {
	userPlayedQuizModel *models.UserPlayedQuizModel
	quizModel           *models.QuizModel
	activeQuizModel     *models.ActiveQuizModel
	userModel           *models.UserModel
	sharedQuizzesModel  *models.SharedQuizzesModel
	db                  *goqu.Database
	logger              *zap.Logger
	config              config.AppConfig
}

func NewUserService(db *goqu.Database, logger *zap.Logger, config config.AppConfig) (*UserService, error) {
	userPlayedQuizModel := models.InitUserPlayedQuizModel(db)
	quizModel := models.InitQuizModel(db)
	activeQuizModel := models.InitActiveQuizModel(db, logger)
	sharedQuizzesModel := models.InitSharedQuizzesModel(db, logger)
	userModel, err := models.InitUserModel(db, logger)
	if err != nil {
		return nil, err
	}

	return &UserService{
		userPlayedQuizModel: userPlayedQuizModel,
		quizModel:           quizModel,
		activeQuizModel:     activeQuizModel,
		sharedQuizzesModel:  sharedQuizzesModel,
		userModel:           &userModel,
		db:                  db,
		logger:              logger,
		config:              config,
	}, nil
}

// This function is delete all user data from database
func (userSvc *UserService) DeleteUserDataById(userId, kratosId string) error {
	_, err := userSvc.DeleteUserDataByIdIf(userId, kratosId, func() (bool, error) { return true, nil })
	return err
}

// DeleteUserDataByIdIf works like DeleteUserDataById, but asks confirm as late as possible: just
// before the Kratos identity is deleted, the first step that cannot be undone. When confirm says no,
// everything is rolled back and it returns false.
func (userSvc *UserService) DeleteUserDataByIdIf(userId, kratosId string, confirm func() (bool, error)) (bool, error) {
	isOk := false
	transaction, err := userSvc.db.Begin()
	if err != nil {
		return false, err
	}

	defer func() {
		if isOk {
			return
		}
		if err := transaction.Rollback(); err != nil {
			userSvc.logger.Error("error during rollback in delete user", zap.Error(err))
		}
	}()

	// Delete shared quizzes and shared with me quizzes also
	err = userSvc.sharedQuizzesModel.RemoveSharedQuizPermissionsByUserId(transaction, userId)
	if err != nil {
		return false, err
	}

	// Delete played quizzes
	err = userSvc.userPlayedQuizModel.DeleteUserPlayedQuizzesAndReponseByUserId(transaction, userId)
	if err != nil {
		return false, err
	}

	// Delete active quizzes
	err = userSvc.activeQuizModel.DeleteActiveQuizzesAndRelatedDataByUserId(transaction, userId)
	if err != nil {
		return false, err
	}

	// Delete created quizzes
	err = userSvc.quizModel.DeleteCreatedQuizzesByUserId(transaction, userId)
	if err != nil {
		return false, err
	}

	// Delete user from users table
	deletedkratosId, err := userSvc.userModel.DeleteUserById(transaction, userId)
	if err != nil {
		return false, err
	}

	if strings.TrimSpace(deletedkratosId) != kratosId {
		userSvc.logger.Error(constants.Unauthenticated)
		return false, fmt.Errorf(constants.Unauthenticated)
	}

	confirmed, err := confirm()
	if err != nil || !confirmed {
		return false, err
	}

	if err := userSvc.ensureIdentityDeleted(transaction, kratosId); err != nil {
		userSvc.logger.Error("error while deleting identity from kratos", zap.Error(err))
		return false, fmt.Errorf("failed to delete user from kratos for %s", kratosId)
	}

	// A failed commit also ends the transaction, so there is nothing left to roll back.
	isOk = true
	if err := transaction.Commit(); err != nil {
		userSvc.logger.Error("error during commit in delete user", zap.Error(err))
		return false, fmt.Errorf("failed to commit the user deletion: %w", err)
	}

	return true, nil
}

// ensureIdentityDeleted deletes the identity and returns nil only when it is really gone. A user whose
// login is gone can not sign in to try again, so their data must not be kept by mistake:
//   - no answer (a timeout): Kratos may have deleted it anyway, so ask once more;
//   - "not found": an earlier try may have deleted it and then failed to commit our own rows.
//
// In both cases our database decides. If the identity is still there, the login was not deleted, for
// example because the admin URL points to another Kratos.
func (userSvc *UserService) ensureIdentityDeleted(transaction *goqu.TxDatabase, kratosId string) error {
	err := userSvc.deleteIdentity(kratosId)
	if errors.Is(err, errKratosNoAnswer) {
		err = userSvc.deleteIdentity(kratosId)
	}
	if !errors.Is(err, errKratosNoAnswer) && !errors.Is(err, errIdentityNotFound) {
		return err
	}

	count, dbErr := transaction.From(models.KratosIdentityTable).Where(goqu.Ex{"id": kratosId}).Count()
	if dbErr != nil {
		return dbErr
	}
	if count > 0 {
		return err
	}
	return nil
}

// deleteIdentity deletes the identity through the admin URL, never the public BaseUrl (#361).
func (userSvc *UserService) deleteIdentity(kratosId string) error {
	return deleteKratosIdentity(userSvc.config.Kratos.AdminUrl, kratosId)
}

// deleteKratosIdentity deletes the identity through the Kratos admin API.
// adminUrl is SERVE_ADMIN_BASE_URL and includes the /admin prefix, as in api/cli/delete-orphaned.go.
// Redirects are not followed: the admin API has no authentication, so a misconfigured URL must fail
// instead of being sent somewhere else.
// It returns errIdentityNotFound when Kratos has no such identity, and errKratosNoAnswer when the call
// got no answer.
func deleteKratosIdentity(adminUrl, kratosId string) error {
	if strings.TrimSpace(adminUrl) == "" {
		return fmt.Errorf("SERVE_ADMIN_BASE_URL is not set")
	}

	res, err := resty.New().
		SetTimeout(kratosDeleteTimeout).
		SetBaseURL(strings.TrimRight(adminUrl, "/")+"/identities").
		SetHeader("accept", "application/json").
		SetRedirectPolicy(resty.NoRedirectPolicy()).
		R().
		SetPathParam("id", kratosId).
		Delete("/{id}")
	if err != nil {
		return fmt.Errorf("%w: %w", errKratosNoAnswer, err)
	}
	if identityNotFound(res) {
		return errIdentityNotFound
	}
	if res.StatusCode() != http.StatusNoContent {
		return fmt.Errorf("kratos admin API returned %d", res.StatusCode())
	}
	return nil
}

// identityNotFound reports whether Kratos itself said the identity does not exist. Kratos sends a
// JSON error for that; a wrong URL gives a plain 404 page, which must still count as a failure.
func identityNotFound(res *resty.Response) bool {
	if res.StatusCode() != http.StatusNotFound {
		return false
	}
	var body struct {
		Error struct {
			Code int `json:"code"`
		} `json:"error"`
	}
	return json.Unmarshal(res.Body(), &body) == nil && body.Error.Code == http.StatusNotFound
}
