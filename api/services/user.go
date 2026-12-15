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

// errIdentityNotFound is returned when Kratos says the identity does not exist.
var errIdentityNotFound = errors.New("kratos identity not found")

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

	err = userSvc.deleteIdentity(kratosId)
	if errors.Is(err, errIdentityNotFound) {
		err = confirmIdentityGone(transaction, kratosId)
	}
	if err != nil {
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

// deleteIdentity deletes the identity through the admin URL, never the public BaseUrl (#361).
func (userSvc *UserService) deleteIdentity(kratosId string) error {
	return deleteKratosIdentity(userSvc.config.Kratos.AdminUrl, kratosId)
}

// deleteKratosIdentity deletes the identity through the Kratos admin API.
// adminUrl is SERVE_ADMIN_BASE_URL and includes the /admin prefix, as in api/cli/delete-orphaned.go.
// Redirects are not followed: the admin API has no authentication, so a misconfigured URL must fail
// instead of being sent somewhere else.
// It returns errIdentityNotFound when Kratos has no such identity.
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
		return err
	}
	if identityNotFound(res) {
		return errIdentityNotFound
	}
	if res.StatusCode() != http.StatusNoContent {
		return fmt.Errorf("kratos admin API returned %d", res.StatusCode())
	}
	return nil
}

// confirmIdentityGone decides what "not found" means. An earlier try may have deleted the identity and
// then failed to commit our own rows, and a retry must be able to finish. But if the identity is still
// in our database, the admin URL points to another Kratos and the login was not deleted.
func confirmIdentityGone(transaction *goqu.TxDatabase, kratosId string) error {
	count, err := transaction.From(models.KratosIdentityTable).Where(goqu.Ex{"id": kratosId}).Count()
	if err != nil {
		return err
	}
	if count > 0 {
		return errors.New("identity exists, but Kratos did not find it: check SERVE_ADMIN_BASE_URL")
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
