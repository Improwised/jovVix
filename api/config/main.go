package config

import (
	"fmt"
	"log"
	"os"

	"github.com/joho/godotenv"
	"github.com/kelseyhightower/envconfig"
)

// AllConfig variable of type AppConfig
var AllConfig AppConfig

type RedisClientConfig struct {
	RedisAddr string `envconfig:"REDIS_HOST"`
	RedisPort string `envconfig:"REDIS_PORT"`
	RedisPass string `envconfig:"REDIS_PASSWORD"`
	RedisDb   int    `envconfig:"REDIS_DATABASES"`
}

// AppConfig type AppConfig
type AppConfig struct {
	IsDevelopment bool   `envconfig:"IS_DEVELOPMENT"`
	Debug         bool   `envconfig:"DEBUG"`
	Env           string `envconfig:"APP_ENV"`
	Port          string `envconfig:"APP_PORT"`
	Secret        string `envconfig:"JWT_SECRET"`
	WebUrl        string `envconfig:"WEB_URL"`
	JWTIssuer     string `envconfig:"ISSUER"`
	BodyLimitMB   int    `envconfig:"BODY_LIMIT_MB"`
	RedisClient   RedisClientConfig
	DB            DBConfig
	Kratos        KratosConfig
	MQ            MQConfig
	Quiz          QuizConfig
	SMTP          SMTPConfig
	AI            AIConfig
	Consent       ConsentConfig
	Cookie        CookieConsentConfig
}

// GetConfig Collects all configs
func GetConfig() AppConfig {
	err := godotenv.Load()
	if err != nil {
		log.Println("warning .env file not found, scanning from OS ENV")
	}

	AllConfig = AppConfig{}

	err = envconfig.Process("APP_PORT", &AllConfig)
	if err != nil {
		log.Fatal(err)
	}
	AllConfig.shareSettings()

	return AllConfig
}

// shareSettings copies settings that one feature reads from another, so each
// environment variable is read in one place only.
func (c *AppConfig) shareSettings() {
	// The cookie pop-up links to the same privacy policy as the consent flow.
	c.Cookie.PrivacyPolicyURL = c.Consent.PrivacyPolicyURL
}

// GetConfigByName Collects all configs
func GetConfigByName(key string) string {
	err := godotenv.Load()

	if err != nil {
		log.Fatal(err)
	}

	return os.Getenv(key)
}

// LoadTestEnv loads environment variables from .env.testing file
func LoadTestEnv() AppConfig {
	cwd, err := os.Getwd()
	if err != nil {
		log.Fatal(err)
	}

	err = godotenv.Load(fmt.Sprintf("%s/.env.testing", cwd))
	if err != nil {
		log.Fatal(err)
	}
	return GetConfig()
}
