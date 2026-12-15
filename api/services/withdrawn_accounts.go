package services

import (
	"time"

	"github.com/Improwised/jovvix/api/config"
	"github.com/Improwised/jovvix/api/constants"
	"github.com/Improwised/jovvix/api/models"
	"github.com/Improwised/jovvix/api/pkg/templates"
	"github.com/doug-martin/goqu/v9"
	"go.uber.org/zap"
)

// accountDeleter and mailSender let tests replace the database, Kratos and SMTP in DeleteDue.
type accountDeleter interface {
	DeleteUserDataById(userId, kratosId string) error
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

	for _, account := range accounts {
		log := withdrawnSvc.logger.With(zap.String("userID", account.UserID))

		// The user may have agreed again while earlier accounts were being deleted.
		stillDue, err := withdrawnSvc.consentModel.IsWithdrawnBefore(account.UserID, withdrawalCutoff(now))
		if err != nil {
			log.Error("withdrawn account: consent check failed", zap.Error(err))
			failed++
			continue
		}
		if !stillDue {
			log.Info("withdrawn account: skipped, no longer due")
			continue
		}

		if err := withdrawnSvc.userSvc.DeleteUserDataById(account.UserID, account.KratosID); err != nil {
			log.Error("withdrawn account: deletion failed", zap.Error(err))
			failed++
			continue
		}
		deleted++
		log.Info("withdrawn account: deleted", zap.String("withdrawnAt", account.WithdrawnAt))

		// The account is already gone, so a mail failure is only logged.
		if account.Email == "" {
			continue
		}
		if err := withdrawnSvc.emailService.SendEmail(account.Email, constants.AccountDeletedEmailSubject, templates.GenerateAccountDeletedEmail()); err != nil {
			log.Error("withdrawn account: confirmation email failed", zap.Error(err))
		}
	}
	return deleted, failed, nil
}

func withdrawalCutoff(now time.Time) time.Time {
	return now.AddDate(0, 0, -constants.ConsentWithdrawalGraceDays)
}
