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
Exits with code 1 on configuration error.`,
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
				fmt.Printf("  Cannot reach database: %s\n", err)
				return nil
			}

			model := models.InitConsentRecordModel(goquDB, nil)
			missing, err := model.CountUnconsentedAccounts(cfg.Consent.PolicyVersion)
			if err != nil {
				fmt.Printf("  Cannot count accounts: %s\n", err)
				return nil
			}

			fmt.Printf("  Accounts without consent for this version: %d\n", missing)
			return nil
		},
	}

	return cmd
}