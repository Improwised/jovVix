package cli

import (
	"github.com/Improwised/jovvix/api/config"
	"github.com/spf13/cobra"
	"go.uber.org/zap"
)

// Init app initialization
func Init(cfg config.AppConfig, logger *zap.Logger) error {
	migrationCmd := GetMigrationCommandDef(cfg)
	apiCmd := GetAPICommandDef(cfg, logger)
	deleteOrphanedKratosUserCmd := GetDeleteOrphanedCommand(cfg)
	consentCheckCmd := GetConsentCheckCommand(cfg)

	rootCmd := &cobra.Command{Use: "jovvix"}
	rootCmd.AddCommand(&migrationCmd, &apiCmd, &deleteOrphanedKratosUserCmd, &consentCheckCmd)
	return rootCmd.Execute()
}
