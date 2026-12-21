package cli

import (
	"fmt"
	"os"
	"time"

	"github.com/Improwised/jovvix/api/config"
	"github.com/Improwised/jovvix/api/constants"
	"github.com/Improwised/jovvix/api/database"
	"github.com/Improwised/jovvix/api/services"
	"github.com/spf13/cobra"
	"go.uber.org/zap"
)

// GetDeleteWithdrawnCommand returns the delete-withdrawn CLI command.
func GetDeleteWithdrawnCommand(cfg config.AppConfig, logger *zap.Logger) cobra.Command {
	var dryRun bool

	cmd := cobra.Command{
		Use:   "delete-withdrawn",
		Short: "Delete accounts whose users withdrew consent and did not agree again",
		Long: fmt.Sprintf(`Deletes each registered account whose user withdrew consent at least %d days ago
and has not agreed again, with its data and its Kratos identity. The consent records are kept.
Run it once a day, also after CONSENT_FLOW is turned off: a withdrawal still counts then.
Exits with code 1 when an account could not be deleted; the next run tries it again.`,
			constants.ConsentWithdrawalGraceDays),
		// Without this, "delete-withdrawn dry-run" would ignore the extra word and delete for real.
		Args: cobra.NoArgs,
		Run: func(cmd *cobra.Command, args []string) {
			// Exit here instead of returning the error: app.go recovers from the panic it raises for a
			// returned error and ends with code 0, so a scheduled run would look successful.
			if err := deleteWithdrawn(cfg, logger, dryRun); err != nil {
				fmt.Fprintf(os.Stderr, "%s\n", err)
				os.Exit(1)
			}
		},
	}
	cmd.Flags().BoolVar(&dryRun, "dry-run", false, "only list the accounts that would be deleted")

	return cmd
}

func deleteWithdrawn(cfg config.AppConfig, logger *zap.Logger, dryRun bool) error {
	// CONSENT_FLOW is not checked on purpose: users who withdrew were told that their account will be
	// deleted, and turning the flow off does not change that.
	db, err := database.Connect(cfg.DB)
	if err != nil {
		return fmt.Errorf("cannot reach database: %w", err)
	}
	svc, err := services.NewWithdrawnAccountService(db, logger, cfg)
	if err != nil {
		return err
	}

	if dryRun {
		accounts, err := svc.Due(time.Now())
		if err != nil {
			return fmt.Errorf("cannot list withdrawn accounts: %w", err)
		}
		for _, account := range accounts {
			fmt.Printf("  %s  withdrew consent at %s\n", account.UserID, account.WithdrawnAt)
		}
		fmt.Printf("Dry run: %d account(s) would be deleted. Nothing was changed.\n", len(accounts))
		return nil
	}

	deleted, failed, err := svc.DeleteDue(time.Now())
	if err != nil {
		return fmt.Errorf("cannot list withdrawn accounts: %w", err)
	}
	fmt.Printf("Deleted %d account(s), %d failed.\n", deleted, failed)
	if failed > 0 {
		return fmt.Errorf("%d account(s) could not be deleted, see the log", failed)
	}
	return nil
}
