package cli

import (
	"net"
	"os"
	"os/signal"
	"syscall"
	"time"

	"go.uber.org/zap"

	"github.com/Improwised/jovvix/api/config"
	"github.com/Improwised/jovvix/api/database"
	"github.com/Improwised/jovvix/api/models"
	pMetrics "github.com/Improwised/jovvix/api/pkg/prometheus"
	"github.com/Improwised/jovvix/api/routes"
	fiber "github.com/gofiber/fiber/v2"
	"github.com/gofiber/fiber/v2/middleware/cors"
	"github.com/spf13/cobra"
)

// GetAPICommandDef runs app
func GetAPICommandDef(cfg config.AppConfig, logger *zap.Logger) cobra.Command {
	apiCommand := cobra.Command{
		Use:   "api",
		Short: "To start api",
		Long:  `To start api`,
		RunE: func(cmd *cobra.Command, args []string) error {

			// Create fiber app
			app := fiber.New(fiber.Config{
				BodyLimit:      cfg.BodyLimitMB * 1024 * 1024,
				ReadBufferSize: 8192,
			})

			app.Use(cors.New(cors.Config{
				AllowHeaders:     "Origin,Content-Type,Accept,Content-Length,Accept-Language,Accept-Encoding,Connection,Access-Control-Allow-Origin,Authorization,Options,X-AI-Base-Url,X-AI-Api-Key,X-AI-Model,X-AI-Vault-Password",
				AllowOrigins:     cfg.WebUrl,
				AllowCredentials: true,
				AllowMethods:     "GET,POST,HEAD,PUT,DELETE,PATCH,OPTIONS",
			}))

			promMetrics := pMetrics.InitPrometheusMetrics()

			// Validate consent-flow config (refuses to start on bad config).
			if err := cfg.Consent.Validate(cfg.IsDevelopment); err != nil {
				logger.Fatal("consent-flow config validation failed", zap.Error(err))
			}

			db, err := database.Connect(cfg.DB)
			if err != nil {
				return err
			}

			logger.Info("consent flow",
				zap.Bool("enabled", cfg.Consent.Enabled()),
				zap.String("version", cfg.Consent.PolicyVersion),
			)

			// setup routes
			err = routes.Setup(app, db, logger, cfg, promMetrics)
			if err != nil {
				logger.Error(err.Error())
				return err
			}

			// Background sweeper: every ACTIVE_QUIZ_SWEEP_MINUTES, auto-terminate any quiz
			activeQuizModel := models.InitActiveQuizModel(db, logger)

			ttl := time.Duration(cfg.Quiz.ActiveQuizTTLHours) * time.Hour //
			if ttl <= 0 {
				ttl = 24 * time.Hour
			}
			sweepInterval := time.Duration(cfg.Quiz.ActiveQuizSweepMinutes) * time.Minute
			if sweepInterval <= 0 {
				sweepInterval = 60 * time.Minute
			}
			go func() {
				for {
					if count, err := activeQuizModel.DeactivateExpired(ttl); err != nil {
						logger.Error("active quiz sweeper failed", zap.Error(err))
					} else if count > 0 {
						logger.Info("active quiz sweeper: deactivated expired sessions", zap.Int64("count", count))
					}
					time.Sleep(sweepInterval)
				}
			}()

			interrupt := make(chan os.Signal, 1)
			signal.Notify(interrupt, syscall.SIGINT, syscall.SIGTERM)
			go func() {
				if err := app.Listen(cfg.Port); err != nil {
					logger.Panic(err.Error())
				}
			}()

			<-interrupt
			logger.Info("gracefully shutting down...")
			if err := app.Shutdown(); err != nil {
				logger.Panic("error while shutdown server", zap.Error(err))
			}

			logger.Info("server stopped to receive new requests or connection.")
			return nil
		},
	}

	return apiCommand
}

func GetOutboundIP(logger *zap.Logger) net.IP {
	conn, err := net.Dial("udp", "8.8.8.8:80")
	if err != nil {
		logger.Fatal(err.Error())
	}
	defer conn.Close()

	localAddr := conn.LocalAddr().(*net.UDPAddr)

	return localAddr.IP
}
