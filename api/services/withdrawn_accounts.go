package services

import (
	"errors"
	"time"

	"github.com/Improwised/jovvix/api/config"
	"github.com/Improwised/jovvix/api/constants"
	"github.com/Improwised/jovvix/api/models"
	"github.com/Improwised/jovvix/api/pkg/templates"
	"github.com/doug-martin/goqu/v9"
	"go.uber.org/zap"
)

// withdrawnEmailTimeout limits each confirmation email. EmailService itself limits only the connect, so
// a mail server that never answers would hold up the job.
const withdrawnEmailTimeout = 30 * time.Second

// accountDeleter and mailSender let tests replace the database, Kratos and SMTP in DeleteDue.
type accountDeleter interface {
	DeleteUserDataByIdIf(userId, kratosId string, confirm func() (bool, error)) (bool, error)
}

type mailSender interface {
	SendEmail(to, subject, body string) error
}

// WithdrawnAccountService deletes the accounts of users who withdrew consent and did not agree again
// within constants.ConsentWithdrawalGraceDays (DPDP Act s.8(7)).
type WithdrawnAccountService struct {
	consentModel *models.ConsentRecordModel
	userSvc      accountDeleter
	emailService mailSender
	emailTimeout time.Duration
	logger       *zap.Logger
}

// NewWithdrawnAccountService returns a new WithdrawnAccountService.
func NewWithdrawnAccountService(db *goqu.Database, logger *zap.Logger, config config.AppConfig) (*WithdrawnAccountService, error) {
	userSvc, err := NewUserService(db, logger, config)
	if err != nil {
		return nil, err
	}
	return &WithdrawnAccountService{
		consentModel: models.InitConsentRecordModel(db, logger),
		userSvc:      userSvc,
		// EmailService logs each address; the address of a deleted user must not stay in the logs.
		emailService: NewEmailService(zap.NewNop(), &config.SMTP),
		emailTimeout: withdrawnEmailTimeout,
		logger:       logger,
	}, nil
}

// Due returns the accounts whose waiting time is over at now.
func (withdrawnSvc *WithdrawnAccountService) Due(now time.Time) ([]models.WithdrawnAccount, error) {
	return withdrawnSvc.consentModel.AccountsWithdrawnBefore(withdrawalCutoff(now))
}

// DeleteDue deletes every account that is due at now and returns how many were deleted and how many
// failed. One failed account does not stop the others. It is safe to run again: a deleted account is
// no longer found, and a failed one is tried again.
func (withdrawnSvc *WithdrawnAccountService) DeleteDue(now time.Time) (deleted, failed int, err error) {
	accounts, err := withdrawnSvc.Due(now)
	if err != nil {
		return 0, 0, err
	}

	mailTo := []models.WithdrawnAccount{}
	for _, account := range accounts {
		log := withdrawnSvc.logger.With(zap.String("userID", account.UserID))

		// The user may have agreed again since the accounts were listed.
		isDeleted, err := withdrawnSvc.userSvc.DeleteUserDataByIdIf(account.UserID, account.KratosID, func() (bool, error) {
			return withdrawnSvc.consentModel.IsWithdrawnBefore(account.UserID, withdrawalCutoff(now))
		})
		if err != nil {
			log.Error("withdrawn account: deletion failed", zap.Error(err))
			failed++
			continue
		}
		if !isDeleted {
			log.Info("withdrawn account: skipped, no longer due")
			continue
		}
		deleted++
		log.Info("withdrawn account: deleted", zap.String("withdrawnAt", account.WithdrawnAt))
		if account.Email != "" {
			mailTo = append(mailTo, account)
		}
	}

	// After all deletions, so a mail problem cannot hold them up. The accounts are already gone, so a
	// failure is only logged, without the error text: mail servers repeat the address in it.
	for _, account := range mailTo {
		if err := withdrawnSvc.sendDeletedEmail(account.Email); err != nil {
			withdrawnSvc.logger.Error("withdrawn account: confirmation email failed, check the SMTP settings",
				zap.String("userID", account.UserID), zap.Bool("timeout", errors.Is(err, errEmailTimeout)))
		}
	}
	return deleted, failed, nil
}

var errEmailTimeout = errors.New("email timed out")

// sendDeletedEmail stops waiting after emailTimeout. The send itself cannot be cancelled; it ends with
// the command.
func (withdrawnSvc *WithdrawnAccountService) sendDeletedEmail(to string) error {
	sent := make(chan error, 1)
	go func() {
		sent <- withdrawnSvc.emailService.SendEmail(to, constants.AccountDeletedEmailSubject,
			templates.GenerateWithdrawnAccountDeletedEmail(constants.ConsentWithdrawalGraceDays))
	}()
	select {
	case err := <-sent:
		return err
	case <-time.After(withdrawnSvc.emailTimeout):
		return errEmailTimeout
	}
}

func withdrawalCutoff(now time.Time) time.Time {
	return now.AddDate(0, 0, -constants.ConsentWithdrawalGraceDays)
}
