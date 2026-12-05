package cli

import (
	"fmt"
	"os"

	"github.com/Improwised/jovvix/api/config"
	"github.com/Improwised/jovvix/api/database"
	"github.com/Improwised/jovvix/api/models"
	"github.com/spf13/cobra"
)

// GetConsentCheckCommand returns the consent-check CLI command.
func GetConsentCheckCommand(cfg config.AppConfig) cobra.Command {
	cmd := cobra.Command{
		Use:   "consent-check",
		Short: "Validate consent-flow configuration",
		Long: `Validates consent-flow settings and prints the current policy version.
Exits with code 1 on a configuration error or when the database cannot be read.`,
		RunE: func(cmd *cobra.Command, args []string) error {
			if err := cfg.Consent.Validate(cfg.IsDevelopment); err != nil {
				fmt.Fprintf(os.Stderr, "%s\n", err)
				os.Exit(1)
			}

			if !cfg.Consent.Enabled() {
				fmt.Println("Consent flow is disabled.")
				return nil
			}

			fmt.Printf("Consent config is valid.\n")
			fmt.Printf("  Policy version: %s\n", cfg.Consent.PolicyVersion)

			// Connect to database and count unconsented accounts via the model.
			goquDB, err := database.Connect(cfg.DB)
			if err != nil {
				return fmt.Errorf("cannot reach database: %w", err)
			}

			model := models.InitConsentRecordModel(goquDB, nil)
			missing, err := model.CountUnconsentedAccounts(cfg.Consent.PolicyVersion)
			if err != nil {
				return fmt.Errorf("cannot count accounts: %w", err)
			}

			fmt.Printf("  Registered accounts without consent for this version: %d\n", missing)
			return nil
		},
	}

	return cmd
}