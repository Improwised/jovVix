package v1

import (
	"encoding/json"
	"errors"
	"math"
	"net/http"
	"sync"
	"time"

	"github.com/Improwised/jovvix/api/constants"
	quizUtilsHelper "github.com/Improwised/jovvix/api/helpers/utils"
	"github.com/Improwised/jovvix/api/utils"
	"github.com/andreiashu/geobed"
	fiber "github.com/gofiber/fiber/v2"
	"github.com/google/uuid"
)

type participantLocation struct {
	Latitude   *float64  `json:"latitude"`
	Longitude  *float64  `json:"longitude"`
	DetectedAt time.Time `json:"detected_at"`
}

var offlineGeocoder struct {
	sync.Once
	data *geobed.GeoBed
	err  error
}

func guardLocationLookup(lookup func() (string, string, error)) (city, country string, err error) {
	// Keep optional enrichment failures isolated from quiz play without hiding them.
	defer func() {
		if recover() != nil {
			city, country = "", ""
			err = errors.New("offline geocoder panicked")
		}
	}()
	return lookup()
}

func reverseOfflineLocation(latitude, longitude float64) (string, string, error) {
	return guardLocationLookup(func() (string, string, error) {
		offlineGeocoder.Do(func() {
			offlineGeocoder.data, offlineGeocoder.err = geobed.NewGeobed()
		})
		if offlineGeocoder.err != nil {
			return "", "", offlineGeocoder.err
		}
		if offlineGeocoder.data == nil {
			return "", "", errors.New("offline geocoder unavailable")
		}
		place := offlineGeocoder.data.ReverseGeocode(latitude, longitude)
		if place.City == "" {
			return "", "", nil
		}
		for _, entry := range offlineGeocoder.data.Countries {
			if entry.ISO == place.Country() {
				return place.City, entry.Country, nil
			}
		}
		return place.City, place.Country(), nil
	})
}

func (l participantLocation) valid() bool {
	return l.Latitude != nil && l.Longitude != nil &&
		!math.IsNaN(*l.Latitude) && !math.IsInf(*l.Latitude, 0) && *l.Latitude >= -90 && *l.Latitude <= 90 &&
		!math.IsNaN(*l.Longitude) && !math.IsInf(*l.Longitude, 0) && *l.Longitude >= -180 && *l.Longitude <= 180 &&
		!l.DetectedAt.IsZero()
}

// roundCoordinate keeps one decimal (about 11 km): enough for a city, not an exact place.
func roundCoordinate(value float64) float64 {
	return math.Round(value*10) / 10
}

// SaveParticipantLocation stores the first location supplied for a participant.
// Only rounded coordinates are saved, whatever precision the client sends.
func (ctrl *UserPlayedQuizeController) SaveParticipantLocation(c *fiber.Ctx) error {
	id, err := uuid.Parse(c.Params("participant_id"))
	if err != nil {
		return utils.JSONFail(c, http.StatusBadRequest, "Invalid participant")
	}
	var location participantLocation
	if err := json.Unmarshal(c.Body(), &location); err != nil || !location.valid() {
		return utils.JSONFail(c, http.StatusBadRequest, "Invalid location")
	}
	latitude, longitude := roundCoordinate(*location.Latitude), roundCoordinate(*location.Longitude)
	userID := quizUtilsHelper.GetString(c.Locals(constants.ContextUid))
	var ownsParticipant bool
	if err := ctrl.db.QueryRow(`SELECT EXISTS (SELECT 1 FROM user_played_quizzes WHERE id=$1 AND user_id=$2 AND is_host=false)`, id, userID).Scan(&ownsParticipant); err != nil {
		return utils.JSONFail(c, http.StatusInternalServerError, "Unable to save location")
	}
	if !ownsParticipant {
		return utils.JSONFail(c, http.StatusNotFound, "Participant not found")
	}
	result, err := ctrl.db.Exec(`INSERT INTO quiz_participant_locations (user_played_quiz_id, latitude, longitude, detected_at)
        VALUES ($1,$2,$3,$4) ON CONFLICT (user_played_quiz_id) DO NOTHING`, id, latitude, longitude, location.DetectedAt)
	if err != nil {
		return utils.JSONFail(c, http.StatusInternalServerError, "Unable to save location")
	}
	inserted, err := result.RowsAffected()
	if err != nil {
		ctrl.locationWarning("Unable to determine whether location was saved")
	}
	if err == nil && inserted == 1 {
		city, country, lookupErr := reverseOfflineLocation(latitude, longitude)
		if lookupErr != nil {
			ctrl.locationWarning("Offline location lookup is unavailable")
		} else if city != "" {
			if _, err := ctrl.db.Exec(`UPDATE quiz_participant_locations SET city=$1, country=NULLIF($2, '') WHERE user_played_quiz_id=$3`, city, country, id); err != nil {
				ctrl.locationWarning("Unable to save location lookup result")
			}
		}
	}
	return utils.JSONSuccess(c, http.StatusOK, fiber.Map{"saved": true})
}

func (ctrl *UserPlayedQuizeController) locationWarning(message string) {
	if ctrl.logger != nil {
		ctrl.logger.Warn(message)
	}
}
