package v1

import (
	"database/sql"
	"encoding/json"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/Improwised/jovvix/api/config"
	"github.com/Improwised/jovvix/api/constants"
	quizUtilsHelper "github.com/Improwised/jovvix/api/helpers/utils"
	"github.com/Improwised/jovvix/api/models"
	"github.com/Improwised/jovvix/api/pkg/redis"
	"github.com/Improwised/jovvix/api/pkg/structs"
	"github.com/Improwised/jovvix/api/utils"
	"github.com/doug-martin/goqu/v9"
	"github.com/gofiber/contrib/websocket"
	fiber "github.com/gofiber/fiber/v2"
	"github.com/google/uuid"
	"go.uber.org/zap"
	validator "gopkg.in/go-playground/validator.v9"
)

type QuizSendResponse struct {
	Component string `json:"component"` // simulates a page
	Action    string `json:"action"`    // action is a description of an event
	Data      any    `json:"data"`      // optional data
}

type QuizReceiveResponse struct {
	Component string `json:"component"` // simulates a page
	Event     string `json:"event"`     // event
	Data      any    `json:"data"`      // optional data
}

type UserInfo struct {
	UserId   string
	UserName string
	Avatar   string
	IsAlive  bool
}

type quizSocketController struct {
	db                    *goqu.Database
	activeQuizModel       *models.ActiveQuizModel
	quizModel             *models.QuizModel
	userPlayedQuizModel   *models.UserPlayedQuizModel
	questionModel         *models.QuestionModel
	userQuizResponseModel *models.UserQuizResponseModel
	appConfig             *config.AppConfig
	logger                *zap.Logger
	redis                 *redis.RedisPubSub
}

func InitQuizConfig(db *goqu.Database, appConfig *config.AppConfig, logger *zap.Logger, redis *redis.RedisPubSub) (*quizSocketController, error) {

	activeQuizModel := models.InitActiveQuizModel(db, logger)
	quizModel := models.InitQuizModel(db)
	userPlayedQuizModel := models.InitUserPlayedQuizModel(db)
	questionModel := models.InitQuestionModel(db, logger)
	userQuizResponseModel := models.InitUserQuizResponseModel(db)

	return &quizSocketController{
		db:                    db,
		activeQuizModel:       activeQuizModel,
		quizModel:             quizModel,
		userPlayedQuizModel:   userPlayedQuizModel,
		questionModel:         questionModel,
		userQuizResponseModel: userQuizResponseModel,
		appConfig:             appConfig,
		logger:                logger,
		redis:                 redis,
	}, nil
}

// for user Join
func (qc *quizSocketController) Join(c *websocket.Conn) {
	var JoinMu sync.Mutex

	response := QuizSendResponse{
		Component: constants.Waiting,
		Action:    constants.ActionAuthentication,
		Data:      "",
	}

	user, ok := quizUtilsHelper.ConvertType[models.User](c.Locals(constants.ContextUser))
	if !ok {
		qc.logger.Error("error while fetching user context from connection")
	}
	var quizResponse QuizReceiveResponse

	invitationCode := quizUtilsHelper.GetString(c.Locals(constants.QuizSessionInvitationCode))

	session, err := qc.activeQuizModel.GetSessionByCode(invitationCode)
	if err != nil {
		// Surface a fail event before closing so the player UI can route to /join
		// with a banner instead of getting stuck on the "Connecting to lobby…"
		// skeleton. Players hit this when back-navigating from the scoreboard
		// into a session that has already wrapped up — GetSessionByCode filters
		// on is_active=true so a deactivated session reads as ErrNoRows.
		response.Action = constants.ActionJoinQuiz
		if err == sql.ErrNoRows {
			response.Data = constants.ErrInvitationCodeNotFound
			qc.logger.Info(constants.ErrInvitationCodeNotFound, zap.String("invitation_code", invitationCode))
		} else {
			response.Data = constants.UnknownError
			qc.logger.Error("error in invitation code", zap.Error(err))
		}

		wsErr := func() error {
			JoinMu.Lock()
			defer JoinMu.Unlock()
			return utils.JSONFailWs(c, constants.EventJoinQuiz, response)
		}()
		if wsErr != nil {
			qc.logger.Error(fmt.Sprintf("socket error on join: %s event, %s action", constants.EventJoinQuiz, response.Action), zap.Error(wsErr))
		}

		c.Close()
		return
	}

	userId := quizUtilsHelper.GetString(c.Locals(constants.ContextUid))
	if session.IsSolo {
		c.Close()
		return
	}
	if session.RoomID.Valid && strings.TrimSpace(session.AdminID) != userId {
		var allowed bool
		err = qc.db.QueryRow(`SELECT EXISTS(SELECT 1 FROM quiz_rooms r JOIN quiz_room_members m ON m.room_id=r.id WHERE r.id=$1 AND r.current_session_id=$2 AND r.closed_at IS NULL AND r.expires_at>now() AND m.user_id=$3 AND m.left_at IS NULL)`, session.RoomID.String, session.ID, userId).Scan(&allowed)
		if err != nil || !allowed {
			c.Close()
			return
		}
	}

	isUserConnected := make(chan bool, 1)
	readerDone := make(chan struct{})

	defer func() {
		c.Close()
		// The middleware releases the conn once Join returns; a reader still running would use it (#404).
		<-readerDone
		qc.logger.Info("connection closed by user")
	}()

	// check user web socket connection is close or not
	go func() {
		defer close(readerDone)
		for {
			_, p, err := c.ReadMessage()

			if err != nil {
				// if error occurs, change the connection alive status to false
				qc.logger.Error("error while reading data from websocket", zap.Error(err))
				updateUserData(qc, userId, session.ID.String(), false)
				isUserConnected <- false
				break
			}
			err = json.Unmarshal([]byte(p), &quizResponse)
			if err != nil {
				qc.logger.Error("error while unmarshaling data from websocket", zap.Error(err))
				updateUserData(qc, userId, session.ID.String(), false)
				break
			}

			if quizResponse.Event == "websocket_close" {
				updateUserData(qc, userId, session.ID.String(), false)
				qc.logger.Info("connection close request is send by the user - " + user.Username)
				break
			}

			if quizResponse.Event == constants.EventPing {

				err := func() error {
					JoinMu.Lock()
					defer JoinMu.Unlock()
					return utils.JSONSuccessWs(c, "pong", "")
				}()

				if err != nil {
					qc.logger.Error("error while sending pong message", zap.Error(err))
				}
			}
		}
	}()

	// is user is a host of current quiz
	if userId == session.AdminID {
		response.Action = constants.ActionCurrentUserIsAdmin
		response.Data = map[string]string{"sessionId": session.ID.String()}

		err := func() error {
			JoinMu.Lock()
			defer JoinMu.Unlock()
			return utils.JSONSuccessWs(c, constants.EventRedirectToAdmin, response)
		}()

		if err != nil {
			qc.logger.Error(fmt.Sprintf("socket redirect current user is admin: %s event, %s action, %s code", constants.EventRedirectToAdmin, response.Action, invitationCode), zap.Error(err))
		}
		return
	}

	userPlayedQuizId, err := qc.userPlayedQuizModel.GetUserPlayedQuizID(userId, session.ID)
	if err != nil && err != sql.ErrNoRows {
		qc.logger.Error("error getting player quiz for option randomization", zap.Error(err))
	}

	// Publish the session-specific name while preserving the account identity.
	playerName, nameErr := qc.userPlayedQuizModel.GetPlayerName(userId, session.ID)
	if nameErr != nil {
		playerName = user.FirstName
	}
	publishUserOnJoin(qc, response, playerName, userId, user.ImageKey, session.ID.String())
	response.Action = constants.QuizQuestionStatus
	onConnectHandleUser(c, qc, &response, session, userPlayedQuizId, &JoinMu)
	handleQuestion(c, qc, session, response, userPlayedQuizId, userId, user.Username, isUserConnected, &JoinMu)
}

func publishUserOnJoin(qc *quizSocketController, quizResponse QuizSendResponse, userName string, userId string, avatar string, sessionId string) {
	// store data to redis in form of slice
	var usersData []UserInfo
	var jsonData []byte

	response := quizResponse

	// check weather current session id has an any user to show if not then set. if present then get and add new user to it
	exists, err := qc.redis.PubSubModel.Client.Exists(qc.redis.PubSubModel.Ctx, sessionId).Result()
	if err != nil {
		qc.logger.Error("error while checking if there is any user in redis for the session in publishUserOnJoin", zap.Error(err))
	}
	if exists == 0 {
		newUser := UserInfo{UserId: userId, UserName: userName, Avatar: avatar, IsAlive: true}
		usersData = append(usersData, newUser)
		// Serialize slice to JSON
		jsonData, err = json.Marshal(usersData)
		if err != nil {
			qc.logger.Error("error while marshalling data into json in publishUserOnJoin when there is no data in redis", zap.Error(err))
		}

	} else {
		// get data from redis
		users, err := qc.redis.PubSubModel.Client.Get(qc.redis.PubSubModel.Ctx, sessionId).Result()
		if err != nil {
			qc.logger.Error("error while fetching data from redis in publishUserOnJoin", zap.Error(err))
		}
		err = json.Unmarshal([]byte(users), &usersData)
		if err != nil {
			qc.logger.Error("error while unmarshaling redis in publishUserOnJoin", zap.Error(err))
		}
		for _, data := range usersData {
			if userId == data.UserId {
				qc.logger.Error(fmt.Sprintf("User %s already exist in redis", userName))
				return
			}
		}
		newUser := UserInfo{UserId: userId, UserName: userName, Avatar: avatar, IsAlive: true}
		usersData = append(usersData, newUser)
		jsonData, err = json.Marshal(usersData)
		if err != nil {
			qc.logger.Error("error while marshaling data into json in publishUserOnJoin", zap.Error(err))

		}

	}

	// if quiz is still not start then publish join user data to admin and refresh the page
	err = qc.redis.PubSubModel.Client.Set(qc.redis.PubSubModel.Ctx, sessionId, jsonData, time.Minute*100).Err()
	if err != nil {
		qc.logger.Error(fmt.Sprintf("socket error publishing event: %s event, %s action", constants.EventUserJoined, response.Action), zap.Error(err))
	}

	// remove data with isAlive false before publishing
	publishData := filterPublishUsers(qc, usersData, "publishUserOnJoin")

	err = qc.redis.PubSubModel.Client.Publish(qc.redis.PubSubModel.Ctx, fmt.Sprintf("%s-%s", constants.ChannelUserJoin, sessionId), publishData).Err()

	if err != nil {
		qc.logger.Error(fmt.Sprintf("socket error publishing event: %s event, %s action", constants.EventUserJoined, response.Action), zap.Error(err))
	}
}

// handleQuestion relays the session's messages to one player. userId identifies the player in
// the lobby roster; username is the name the leaderboard is trimmed around.
func handleQuestion(c *websocket.Conn, qc *quizSocketController, session models.ActiveQuiz, response QuizSendResponse, userPlayedQuizId uuid.UUID, userId string, username string, isUserConnected chan bool, joinMu *sync.Mutex) {
	sessionId := session.ID.String()
	joinChannel := fmt.Sprintf("%s-%s", constants.ChannelUserJoin, sessionId)
	disconnectChannel := fmt.Sprintf("%s-%s", constants.ChannelUserDisconnect, sessionId)
	changedChannel := fmt.Sprintf("%s-%s", constants.ChannelParticipantsChanged, sessionId)
	channels := []string{sessionId, joinChannel, disconnectChannel, changedChannel}

	pubsub := qc.redis.PubSubModel.Client.Subscribe(qc.redis.PubSubModel.Ctx, channels...)
	defer func() {
		if pubsub != nil {
			err := pubsub.Unsubscribe(qc.redis.PubSubModel.Ctx, channels...)
			if err != nil {
				qc.logger.Error("unsubscribe failed", zap.Error(err))
			}
			pubsub.Close()
		}
	}()

	writeJSON := func(write func() error) error {
		joinMu.Lock()
		defer joinMu.Unlock()
		return write()
	}

	// While the quiz has not started, the player sees who else is in the room.
	inLobby := !session.CurrentQuestion.Valid
	hostName := ""
	if inLobby {
		// Wait for the subscription so a join right after this roster is not missed.
		if _, err := pubsub.Receive(qc.redis.PubSubModel.Ctx); err != nil {
			qc.logger.Error("error confirming player subscription", zap.Error(err))
		}
		hostName = qc.participatingHostName(session)
		qc.sendLobbyParticipants(c, qc.lobbyRoster(sessionId), userId, session.AdminID, hostName, writeJSON)
	}

	ch := pubsub.Channel()
	for {
		select {
		case isConnected := <-isUserConnected:
			if !isConnected {
				return
			}
		case msg, open := <-ch:
			if !open || msg == nil {
				// The subscription is gone; closing lets the player reconnect.
				return
			}
			if msg.Channel != sessionId {
				if !inLobby {
					continue
				}
				var roster []UserInfo
				if msg.Channel == changedChannel {
					hostName = qc.participatingHostName(session)
					roster = qc.lobbyRoster(sessionId)
				} else if err := json.Unmarshal([]byte(msg.Payload), &roster); err != nil {
					qc.logger.Error("error while unmarshaling roster update for player", zap.Error(err))
					continue
				}
				qc.sendLobbyParticipants(c, roster, userId, session.AdminID, hostName, writeJSON)
				continue
			}

			// Anything on the session channel means the quiz is under way.
			inLobby = false

			message := map[string]any{}
			err := json.Unmarshal([]byte(msg.Payload), &message)

			if err != nil {
				qc.logger.Error(fmt.Sprintf("socket error send waiting message: %s event, %s action", constants.EventJoinQuiz, response.Action), zap.Error(err))
			}

			event := quizUtilsHelper.GetString(message["event"])
			if event == constants.EventShowScore {
				trimLeaderboardForPlayer(message, username)
			}
			if userPlayedQuizId != uuid.Nil {
				switch event {
				case constants.EventSendQuestion:
					if err := applyPlayerOptionOrder(message, qc, userPlayedQuizId); err != nil {
						qc.logger.Error("error applying player option order", zap.Error(err))
					}
				case constants.EventShowScore:
					if err := applyPlayerOptionOrderForScore(message, qc, userPlayedQuizId); err != nil {
						qc.logger.Error("error applying player option order for score", zap.Error(err))
					}
				}
			}

			err = writeJSON(func() error {
				return utils.JSONSuccessWs(c, event, message["response"])
			})

			if err != nil {
				qc.logger.Error(fmt.Sprintf("socket error send waiting message: %s event, %s action", event, response.Action), zap.Error(err))
			}

			if message["event"] == constants.EventTerminateQuiz {
				return
			}
		}
	}
}

func onConnectHandleUser(c *websocket.Conn, qc *quizSocketController, response *QuizSendResponse, session models.ActiveQuiz, userPlayedQuizId uuid.UUID, joinMu *sync.Mutex) {
	if session.CurrentQuestion.Valid {

		totalQuestion, err := qc.questionModel.GetTotalQuestionCount(session.ID.String())
		if err != nil {
			qc.logger.Error(constants.ErrInGettingTotalQuestionCount, zap.Error(err))
			return
		}

		questionID, err := uuid.Parse(session.CurrentQuestion.String)
		if err != nil {
			qc.logger.Error(fmt.Sprintf("\nquestionID is not being parsed from the current question id of this session and that current question id is - %v\n", session.CurrentQuestion), zap.Error(err))
		}

		currentQuestion, err := qc.questionModel.GetCurrentQuestion(questionID)
		if err != nil {
			qc.logger.Error("unable to get the current question and the question id was "+session.CurrentQuestion.String, zap.Error(err))
		}

		options := currentQuestion.Options
		if userPlayedQuizId != uuid.Nil {
			options, err = qc.userQuizResponseModel.GetOptionsForPlayer(userPlayedQuizId, currentQuestion.ID, currentQuestion.Options)
			if err != nil {
				qc.logger.Error("error getting player-specific option order", zap.Error(err))
				options = currentQuestion.Options
			}
		}

		response.Action = constants.ActionSendQuestion
		remainingSeconds := currentQuestion.DurationInSeconds - int(time.Since(session.QuestionDeliveryTime.Time).Seconds())
		if remainingSeconds < 0 {
			return
		}
		responseData := map[string]any{
			"id":             currentQuestion.ID,
			"no":             currentQuestion.OrderNumber,
			"duration":       currentQuestion.DurationInSeconds,
			"points":         currentQuestion.Points,
			"start_time":     session.QuestionDeliveryTime.Time.Format(time.RFC3339Nano),
			"server_time":    time.Now().UTC().Format(time.RFC3339Nano),
			"question":       currentQuestion.Question,
			"options":        options,
			"totalQuestions": totalQuestion,
			"question_media": currentQuestion.QuestionMedia,
			"options_media":  currentQuestion.OptionsMedia,
			"resource":       currentQuestion.Resource.String,
		}
		// A reload or a second tab shows the answer this player has already given.
		if userPlayedQuizId != uuid.Nil {
			answer, err := qc.userQuizResponseModel.GetSubmittedKeys(userPlayedQuizId, currentQuestion.ID)
			if err != nil {
				qc.logger.Error("error getting the submitted answer", zap.Error(err))
			} else if len(answer) > 0 {
				responseData["answer"] = answer
			}
		}
		response.Data = responseData
		response.Component = constants.Question

		err = func() error {
			joinMu.Lock()
			defer joinMu.Unlock()
			return utils.JSONSuccessWs(c, constants.EventSendQuestion, response)
		}()

		if err != nil {
			qc.logger.Error(fmt.Sprintf("socket error send current question on connect: %s event, %s action", constants.EventSendQuestion, response.Action), zap.Error(err))
		}
	} else {
		response.Data = constants.QuizStartsSoon

		err := func() error {
			joinMu.Lock()
			defer joinMu.Unlock()
			return utils.JSONSuccessWs(c, constants.EventJoinQuiz, response)
		}()

		if err != nil {
			qc.logger.Error(fmt.Sprintf("socket error send waiting message: %s event, %s action", constants.EventJoinQuiz, response.Action), zap.Error(err))
		}
	}
}

// applyPlayerOptionOrder replaces the canonical options in a Redis question
// broadcast with the order saved for the connected participant.
func applyPlayerOptionOrder(message map[string]any, qc *quizSocketController, userPlayedQuizId uuid.UUID) error {
	response, ok := message["response"].(map[string]any)
	if !ok {
		return fmt.Errorf("invalid question response payload")
	}
	data, ok := response["data"].(map[string]any)
	if !ok {
		return fmt.Errorf("invalid question data payload")
	}
	questionIDString, ok := data["id"].(string)
	if !ok {
		return fmt.Errorf("invalid question id in payload")
	}
	questionID, err := uuid.Parse(questionIDString)
	if err != nil {
		return err
	}
	rawOptions, ok := data["options"].(map[string]any)
	if !ok {
		return fmt.Errorf("invalid question options payload")
	}
	options := make(map[string]string, len(rawOptions))
	for key, value := range rawOptions {
		option, ok := value.(string)
		if !ok {
			return fmt.Errorf("invalid option text for key %s", key)
		}
		options[key] = option
	}

	shuffledOptions, err := qc.userQuizResponseModel.GetOptionsForPlayer(userPlayedQuizId, questionID, options)
	if err != nil {
		return err
	}
	data["options"] = shuffledOptions
	return nil
}

// applyPlayerOptionOrderForScore reorders the options and re-maps the correct
// answer keys in a ShowScore broadcast to match the participant's played sequence.
func applyPlayerOptionOrderForScore(message map[string]any, qc *quizSocketController, userPlayedQuizId uuid.UUID) error {
	response, ok := message["response"].(map[string]any)
	if !ok {
		return fmt.Errorf("invalid score response payload")
	}
	data, ok := response["data"].(map[string]any)
	if !ok {
		return fmt.Errorf("invalid score data payload")
	}
	questionIDString, ok := data["id"].(string)
	if !ok {
		return nil
	}
	questionID, err := uuid.Parse(questionIDString)
	if err != nil {
		return err
	}
	rawOptions, ok := data["options"].(map[string]any)
	if !ok || len(rawOptions) == 0 {
		return nil
	}
	options := make(map[string]string, len(rawOptions))
	for key, value := range rawOptions {
		option, ok := value.(string)
		if !ok {
			return nil
		}
		options[key] = option
	}

	correctKeys := parseAnswerKeysFromPayload(data["answers"])
	shuffledOptions, translatedCorrect, _, err := qc.userQuizResponseModel.ApplyOptionOrder(userPlayedQuizId, questionID, options, correctKeys, nil)
	if err != nil {
		return err
	}

	// Host charts count stored canonical answers; align those with visible labels too.
	if responses, ok := data["userResponses"].([]any); ok {
		for _, raw := range responses {
			entry, ok := raw.(map[string]any)
			if !ok {
				continue
			}
			answer, ok := entry["answers"].(map[string]any)
			if !ok || answer["Valid"] != true {
				continue
			}
			encoded, ok := answer["String"].(string)
			if !ok || encoded == "" {
				continue
			}
			var keys []int
			if err := json.Unmarshal([]byte(encoded), &keys); err != nil {
				return err
			}
			_, _, selected, err := qc.userQuizResponseModel.ApplyOptionOrder(userPlayedQuizId, questionID, options, nil, keys)
			if err != nil {
				return err
			}
			encodedKeys, err := json.Marshal(selected)
			if err != nil {
				return err
			}
			answer["String"] = string(encodedKeys)
		}
	}
	data["options"] = mapStringToAny(shuffledOptions)
	data["answers"] = intsToAny(translatedCorrect)
	return nil
}

func parseAnswerKeysFromPayload(raw any) []int {
	switch v := raw.(type) {
	case []any:
		keys := make([]int, 0, len(v))
		for _, item := range v {
			switch n := item.(type) {
			case float64:
				keys = append(keys, int(n))
			case int:
				keys = append(keys, n)
			}
		}
		return keys
	case []int:
		return v
	}
	return nil
}

func mapStringToAny(m map[string]string) map[string]any {
	result := make(map[string]any, len(m))
	for k, v := range m {
		result[k] = v
	}
	return result
}

func intsToAny(keys []int) []any {
	result := make([]any, len(keys))
	for i, k := range keys {
		result[i] = k
	}
	return result
}

// function to update user IsAlive status
func updateUserData(qc *quizSocketController, userId string, sessionId string, isAlive bool) {
	// Fetch data from Redis
	users, err := qc.redis.PubSubModel.Client.Get(qc.redis.PubSubModel.Ctx, sessionId).Result()
	if err != nil {
		qc.logger.Error("error fetching data from redis in updateUserData", zap.Error(err))
		return
	}

	var usersData []UserInfo
	if err := json.Unmarshal([]byte(users), &usersData); err != nil {
		qc.logger.Error("error unmarshaling redis data in updateUserData", zap.Error(err))
		return
	}

	var update bool
	var updatedUserData []UserInfo
	for _, data := range usersData {
		if data.UserId == userId {
			if data.IsAlive == isAlive {
				return
			}
			data.IsAlive = isAlive
			update = true
		}
		if data.IsAlive {
			updatedUserData = append(updatedUserData, data)
		}
	}

	if update {
		jsonData, err := json.Marshal(updatedUserData)
		if err != nil {
			qc.logger.Error("error marshaling updated data in updateUserData", zap.Error(err))
			return
		}

		// Update Redis
		if err := qc.redis.PubSubModel.Client.Set(qc.redis.PubSubModel.Ctx, sessionId, jsonData, time.Minute*100).Err(); err != nil {
			qc.logger.Error("error updating data in redis in updateUserData", zap.Error(err))
			return
		}

		qc.logger.Debug(fmt.Sprintf("IsAlive status updated for user %s (%s)", userId, userId))

		// Publish updated user data
		publishData := filterPublishUsers(qc, updatedUserData, "updateUserData")
		if err := qc.redis.PubSubModel.Client.Publish(qc.redis.PubSubModel.Ctx, fmt.Sprintf("%s-%s", constants.ChannelUserDisconnect, sessionId), publishData).Err(); err != nil {
			qc.logger.Error("error publishing data in updateUserData", zap.Error(err))
		}
	}
}

// filter user data and publish only alive user to the channel
func filterPublishUsers(qc *quizSocketController, usersData []UserInfo, functionName string) (publishData []byte) {

	// Filter out elements where IsAlive is false
	var filteredData []UserInfo
	for _, data := range usersData {
		if data.IsAlive {
			filteredData = append(filteredData, data)
		}
	}

	// store new data into publishData
	publishData, err := json.Marshal(filteredData)
	if err != nil {
		qc.logger.Error(fmt.Sprintf("error while marshaling data into filterPublishUsers, called from %s", functionName), zap.Error(err))
	}

	return publishData
}

// for admin join
func (qc *quizSocketController) Arrange(c *websocket.Conn) {
	var arrangeMu sync.Mutex

	isConnected := true
	adminDisconnected := make(chan bool, 1)

	response := QuizSendResponse{
		Component: constants.Waiting,
		Action:    constants.ActionAuthentication,
		Data:      "",
	}

	sessionId := quizUtilsHelper.GetString(c.Locals(constants.SessionIDParam))

	user, ok := quizUtilsHelper.ConvertType[models.User](c.Locals(constants.ContextUser))

	if !ok {
		qc.logger.Error("socket user-model type conversion")

		err := func() error {
			arrangeMu.Lock()
			defer arrangeMu.Unlock()
			return utils.JSONFailWs(c, constants.EventSessionValidation, constants.UnknownError)
		}()

		if err != nil {
			qc.logger.Error("socket user-model type conversion")
		}
		return
	}

	// activate session
	session, err := ActivateAndGetSession(c, qc.activeQuizModel, qc.logger, sessionId, user.ID, &arrangeMu)

	if err != nil {
		qc.logger.Error("get active session", zap.Error(err))

		err := func() error {
			arrangeMu.Lock()
			defer arrangeMu.Unlock()
			return utils.JSONFailWs(c, constants.EventSessionValidation, constants.UnknownError)
		}()

		if err != nil {
			qc.logger.Error("get active session", zap.Error(err))
		}
		return
	}

	releaseHost, taken := qc.hostConnection(c, sessionId)
	if releaseHost == nil {
		// Say why before closing, so the page can tell the host where the quiz is open.
		if taken {
			response.Component = constants.Loading
			response.Data = constants.ErrHostElsewhere
			arrangeMu.Lock()
			if err := utils.JSONFailWs(c, constants.EventSessionValidation, response); err != nil {
				qc.logger.Error("error telling the host the quiz is open elsewhere", zap.Error(err))
			}
			arrangeMu.Unlock()
		}
		c.Close()
		return
	}
	defer releaseHost()
	defer func() {
		isConnected = false
		adminDisconnected <- true
		time.Sleep(1 * time.Second)
		c.Close()
		qc.logger.Info("connection closed by admin")
	}()

	// handle code sharing with admin
	handleCodeGeneration(c, qc, session, &isConnected, &response, adminDisconnected, &arrangeMu)

	// if connection lost during waiting of start event
	if !(isConnected) {
		response.Component = constants.Loading
		response.Data = constants.AdminDisconnected
		shareEvenWithUser(c, qc, &response, constants.AdminDisconnected, sessionId, int(session.InvitationCode.Int32), constants.ToUser, &arrangeMu)

		qc.logger.Error("admin disconnected")
		return
	}

	// handle when user join during running quiz
	go handleRunningQuizUserJoin(c, qc, adminDisconnected, session.ID.String(), &arrangeMu)

	// question and score handler
	questionAndScoreHandler(c, qc, &response, session, &isConnected, &arrangeMu)
}

// handleRunningQuizUserJoin listens for users joining a running quiz and sends the updated count of users to the client.
// It also listens for admin disconnection and gracefully terminates if the admin is disconnected.
func handleRunningQuizUserJoin(c *websocket.Conn, qc *quizSocketController, adminDisconnected chan bool, sessionId string, arrangeMu *sync.Mutex) {
	response := QuizSendResponse{}
	response.Action = constants.JoinUserOnRunningQuiz
	response.Component = constants.Running

	pubsub := qc.redis.PubSubModel.Client.Subscribe(qc.redis.PubSubModel.Ctx, fmt.Sprintf("%s-%s", constants.ChannelUserJoin, sessionId))
	defer func() {
		if pubsub != nil {
			err := pubsub.Unsubscribe(qc.redis.PubSubModel.Ctx, fmt.Sprintf("%s-%s", constants.ChannelUserJoin, sessionId))
			if err != nil {
				qc.logger.Error("unsubscribe failed", zap.Error(err))
			}
			pubsub.Close()
		}
	}()

	ch := pubsub.Channel()

	for {
		select {
		case isDisconnected := <-adminDisconnected:
			if isDisconnected {
				return
			}
		case msg := <-ch:
			response.Data = msg.Payload

			// get total user in active quiz
			totalUserJoin, err := qc.userPlayedQuizModel.GetCountOfTotalJoinUsers(sessionId)
			if err != nil {
				qc.logger.Error(constants.ErrGetTotalJoinUser, zap.Error(err))
				continue
			}
			response.Data = totalUserJoin

			err = func() error {
				arrangeMu.Lock()
				defer arrangeMu.Unlock()
				return utils.JSONSuccessWs(c, constants.JoinUserOnRunningQuiz, response)
			}()

			if err != nil {
				qc.logger.Error("error while sending user data ", zap.Error(err))
			}
		}
	}
}

func ActivateAndGetSession(c *websocket.Conn, activeQuizModel *models.ActiveQuizModel, logger *zap.Logger, sessionId string, userId string, arrangeMu *sync.Mutex) (models.ActiveQuiz, error) {

	response := QuizSendResponse{
		Component: constants.Waiting,
		Action:    constants.ActionAuthentication,
		Data:      "",
	}

	session, err := activeQuizModel.GetOrActivateSession(sessionId, userId)

	if err != nil {
		if err.Error() == constants.Unauthenticated {
			response.Action = constants.ActionSessionValidation
			response.Data = constants.Unauthorized

			err = func() error {
				arrangeMu.Lock()
				defer arrangeMu.Unlock()
				return utils.JSONFailWs(c, constants.EventAuthorization, response)
			}()

			if err != nil {
				logger.Error(fmt.Sprintf("socket error authentication host: %s event, %s action", constants.EventAuthorization, response.Action), zap.Error(err))
			}
			return session, err
		} else if err.Error() == constants.ErrSessionWasCompleted {
			response.Action = constants.ActionSessionActivation
			response.Data = constants.ErrSessionWasCompleted

			err = func() error {
				arrangeMu.Lock()
				defer arrangeMu.Unlock()
				return utils.JSONFailWs(c, constants.EventAuthorization, response)
			}()

			if err != nil {
				logger.Error(fmt.Sprintf("socket error authentication host: %s event, %s action", constants.EventAuthorization, response.Action), zap.Error(err))
			}
			return session, err
		}

		response.Action = constants.ActionSessionActivation
		response.Data = constants.UnknownError
		logger.Debug("unknown error was triggered from ActivateAndGetSession")

		err = func() error {
			arrangeMu.Lock()
			defer arrangeMu.Unlock()
			return utils.JSONErrorWs(c, constants.EventActivateSession, response)
		}()

		if err != nil {
			logger.Error(fmt.Sprintf("socket error get or activate session: %s event, %s action", constants.EventActivateSession, response.Action), zap.Error(err))
		}
		return session, err
	}

	c.Locals(constants.ActiveQuizObj, session)

	return session, nil
}

func handleCodeGeneration(c *websocket.Conn, qc *quizSocketController, session models.ActiveQuiz, isConnected *bool, response *QuizSendResponse, adminDisconnected chan bool, arrangeMu *sync.Mutex) {
	// A non-NULL question state also marks the initial countdown as started.
	isInvitationCodeSent := session.CurrentQuestion.Valid || session.IsQuestionActive.Valid

	if !isInvitationCodeSent {
		// handle Waiting page
		for {

			if !(*isConnected) {
				break
			}

			// if code not sent then sent it
			if !isInvitationCodeSent {
				// send code to client
				handleInvitationCodeSend(c, response, qc.logger, session.InvitationCode.Int32, arrangeMu)
				isInvitationCodeSent = true
				go handleConnectedUser(c, qc, session.ID.String(), adminDisconnected, arrangeMu)

			}

			// once code sent receive start signal
			if isInvitationCodeSent {
				isBreak := handleStartQuiz(c, qc.logger, isConnected, response.Action)

				if isBreak == constants.EventPing {

					err := func() error {
						arrangeMu.Lock()
						defer arrangeMu.Unlock()
						return utils.JSONSuccessWs(c, constants.EventPong, "")
					}()

					if err != nil {
						qc.logger.Error("error while sending pong message", zap.Error(err))
					}
				} else {
					hasParticipants := false
					if isBreak == constants.EventStartQuiz {
						var startErr error
						if !session.IsSolo {
							raw, rosterErr := qc.redis.PubSubModel.Client.Get(qc.redis.PubSubModel.Ctx, session.ID.String()).Result()
							var roster []UserInfo
							connected := false
							if rosterErr == nil && json.Unmarshal([]byte(raw), &roster) == nil {
								connected = hasOtherConnectedPlayer(roster, session.AdminID)
							}
							if !connected {
								arrangeMu.Lock()
								utils.JSONFailWs(c, constants.EventStartQuiz, "Waiting for another player to join")
								arrangeMu.Unlock()
								continue
							}
						}
						hasParticipants, startErr = qc.hasHostedParticipants(session.ID)
						if startErr != nil {
							qc.logger.Error("failed to check quiz participants", zap.Error(startErr))
							response.Data = "Could not start the quiz. Please try again."
							arrangeMu.Lock()
							err := utils.JSONFailWs(c, constants.EventStartQuiz, response)
							arrangeMu.Unlock()
							if err != nil {
								qc.logger.Error("failed to send start error", zap.Error(err))
							}
							continue
						}
					}

					if hasParticipants && isBreak == constants.EventStartQuiz {

						// quiz is start publish for admin to stop looking for user
						err := qc.redis.PubSubModel.Client.Publish(qc.redis.PubSubModel.Ctx, fmt.Sprintf("%s-%s", constants.EventStartQuizByAdmin, session.ID.String()), constants.EventStartQuizByAdmin).Err()
						if err != nil {
							qc.logger.Error("error while start quiz", zap.Error(err))
						}
						break
					} else {
						// quiz is start publish for admin to stop looking for user becuse no player found
						err := qc.redis.PubSubModel.Client.Publish(qc.redis.PubSubModel.Ctx, fmt.Sprintf("%s-%s", constants.StartQuizByAdminNoPlayerFound, session.ID.String()), constants.StartQuizByAdminNoPlayerFound).Err()
						if err != nil {
							qc.logger.Error("errro while start quiz but no player found", zap.Error(err))
						}
						response.Data = constants.NoPlayerFound

						err = func() error {
							arrangeMu.Lock()
							defer arrangeMu.Unlock()
							return utils.JSONFailWs(c, constants.EventStartQuiz, response)
						}()

						if err != nil {
							qc.logger.Error(fmt.Sprintf("socket error middleware: %s event, %s action", constants.EventAuthentication, response.Action), zap.Error(err))
						}
					}
				}

			}
		}
	}
}

// handle waiting page
func handleInvitationCodeSend(c *websocket.Conn, response *QuizSendResponse, logger *zap.Logger, invitationCode int32, arrangeMu *sync.Mutex) bool {

	// send code to client
	response.Action = constants.ActionSessionActivation
	response.Data = map[string]int{"code": int(invitationCode)}

	err := func() error {
		arrangeMu.Lock()
		defer arrangeMu.Unlock()
		return utils.JSONSuccessWs(c, constants.EventSendInvitationCode, response)
	}()

	if err != nil {
		logger.Error(fmt.Sprintf("socket error sent code: %s event, %s action", constants.EventSendInvitationCode, response.Action), zap.Error(err))
	}

	return true
}

func (qc *quizSocketController) rebuildRosterFromDB(sessionId string) []UserInfo {
	joined, err := qc.userPlayedQuizModel.GetJoinedUsers(sessionId)
	if err != nil {
		qc.logger.Error("error while rebuilding roster from db", zap.Error(err))
		return nil
	}

	if len(joined) == 0 {
		return nil
	}

	roster := make([]UserInfo, 0, len(joined))
	for _, u := range joined {
		roster = append(roster, UserInfo{
			UserId:   u.UserID,
			UserName: u.FirstName,
			Avatar:   u.ImageKey,
			IsAlive:  true,
		})
	}

	jsonData, err := json.Marshal(roster)
	if err != nil {
		qc.logger.Error("error while marshaling rebuilt roster", zap.Error(err))
		return roster
	}

	if err := qc.redis.PubSubModel.Client.Set(qc.redis.PubSubModel.Ctx, sessionId, jsonData, time.Minute*100).Err(); err != nil {
		qc.logger.Error("error while reseeding roster into redis", zap.Error(err))
	}

	return roster
}

// Refresh names in cached rosters, including entries created before this change.
func (qc *quizSocketController) fillRosterPlayerNames(sessionId string, roster []UserInfo) {
	if len(roster) == 0 {
		return
	}
	joined, err := qc.userPlayedQuizModel.GetJoinedUsers(sessionId)
	if err != nil {
		qc.logger.Error("error fetching player names for cached roster", zap.Error(err))
		return
	}
	names := make(map[string]string, len(joined))
	for _, user := range joined {
		names[user.UserID] = user.FirstName
	}
	for i := range roster {
		if name, ok := names[roster[i].UserId]; ok {
			roster[i].UserName = name
		}
	}
}

// applyRosterNames preserves names corrected from an older cached roster while
// leaving new join events and connection state untouched.
func applyRosterNames(roster []UserInfo, names map[string]string) {
	for i := range roster {
		if name, ok := names[roster[i].UserId]; ok {
			roster[i].UserName = name
		}
	}
}

// when user connect at that time send data to admin
func handleConnectedUser(c *websocket.Conn, qc *quizSocketController, sessionId string, adminDisconnected chan bool, arrangeMu *sync.Mutex) {
	response := QuizSendResponse{}
	response.Action = constants.ActionSendUserData
	response.Component = constants.Waiting

	users, err := qc.redis.PubSubModel.Client.Get(
		qc.redis.PubSubModel.Ctx,
		sessionId,
	).Result()

	var initialRoster []UserInfo
	if err == nil && users != "" {
		if err := json.Unmarshal([]byte(users), &initialRoster); err != nil {
			qc.logger.Error("error while unmarshaling roster from redis", zap.Error(err))
			initialRoster = nil
		}
	}

	if initialRoster == nil {
		initialRoster = qc.rebuildRosterFromDB(sessionId)
	} else {
		qc.fillRosterPlayerNames(sessionId, initialRoster)
	}

	// Keep the one-time correction for legacy Redis entries when updates arrive.
	rosterNames := make(map[string]string, len(initialRoster))
	for _, user := range initialRoster {
		rosterNames[user.UserId] = user.UserName
	}

	if initialRoster != nil {
		response := QuizSendResponse{
			Component: constants.Waiting,
			Action:    constants.ActionSendUserData,
			Data:      initialRoster,
		}

		err = func() error {
			arrangeMu.Lock()
			defer arrangeMu.Unlock()
			return utils.JSONSuccessWs(c, constants.EventSendInvitationCode, response)
		}()
		if err != nil {
			qc.logger.Error("error while sending initial user data to admin", zap.Error(err))
		}
	}

	pubsub := qc.redis.PubSubModel.Client.Subscribe(qc.redis.PubSubModel.Ctx, fmt.Sprintf("%s-%s", constants.ChannelUserJoin, sessionId), fmt.Sprintf("%s-%s", constants.ChannelUserDisconnect, sessionId), fmt.Sprintf("%s-%s", constants.EventTerminateQuiz, sessionId), fmt.Sprintf("%s-%s", constants.EventStartQuizByAdmin, sessionId), fmt.Sprintf("%s-%s", constants.StartQuizByAdminNoPlayerFound, sessionId))
	defer func() {
		if pubsub != nil {
			err := pubsub.Unsubscribe(qc.redis.PubSubModel.Ctx, fmt.Sprintf("%s-%s", constants.ChannelUserJoin, sessionId), fmt.Sprintf("%s-%s", constants.ChannelUserDisconnect, sessionId), fmt.Sprintf("%s-%s", constants.EventTerminateQuiz, sessionId), fmt.Sprintf("%s-%s", constants.EventStartQuizByAdmin, sessionId), fmt.Sprintf("%s-%s", constants.StartQuizByAdminNoPlayerFound, sessionId))
			if err != nil {
				qc.logger.Error("unsubscribe failed", zap.Error(err))
			}
			pubsub.Close()
		}
	}()

	ch := pubsub.Channel()
	usersData := []UserInfo{}

	for {
		select {
		case isDisconnected := <-adminDisconnected:
			if isDisconnected {
				return
			}
		case msg := <-ch:
			response.Data = msg.Payload

			if response.Data == constants.StartQuizByAdminNoPlayerFound {
				continue
			}

			if response.Data == constants.EventStartQuizByAdmin || response.Data == constants.EventTerminateQuiz {
				return
			}

			err := json.Unmarshal([]byte(msg.Payload), &usersData)
			if err != nil {
				qc.logger.Error("error while unmarshaling data inside handleconnectedUser ", zap.Error(err))

				break
			}

			applyRosterNames(usersData, rosterNames)
			response.Data = usersData

			err = func() error {
				arrangeMu.Lock()
				defer arrangeMu.Unlock()
				return utils.JSONSuccessWs(c, constants.EventSendInvitationCode, response)
			}()
			// sending the user data to the admin
			if err != nil {
				qc.logger.Error("error while sending user data ", zap.Error(err))
			}
		}
	}
}

// start quiz by message event from admin
func handleStartQuiz(c *websocket.Conn, logger *zap.Logger, isConnected *bool, action string) string {
	message := QuizReceiveResponse{}
	err := c.ReadJSON(&message)
	if err != nil {
		logger.Error(fmt.Sprintf("socket error start event handling: %s event, %s action", constants.EventStartQuiz, action), zap.Error(err))
		*isConnected = false
		return constants.UnknownError
	}

	if message.Event == constants.EventStartQuiz {
		return constants.EventStartQuiz
	}

	if message.Event == constants.EventPing {
		return constants.EventPing
	}

	return constants.UnknownError
}

func shareEvenWithUser(c *websocket.Conn, qc *quizSocketController, response *QuizSendResponse, event string, sessionId string, invitationCode int, sentToWhom int, arrangeMu *sync.Mutex) {
	payload := map[string]any{"event": event, "response": response}
	data, err := json.Marshal(payload)
	if err != nil {
		qc.logger.Error(fmt.Sprintf("socket error marshal redis payload: %s event, %s action %v code", constants.EventSendQuestion, response.Action, invitationCode), zap.Error(err))
	}

	if sentToWhom == constants.ToUser || sentToWhom == constants.ToAll {
		// send event to user
		err = qc.redis.PubSubModel.Client.Publish(qc.redis.PubSubModel.Ctx, sessionId, data).Err()

		if err != nil {
			qc.logger.Error(fmt.Sprintf("socket error publishing event: %s event, %s action %v code", constants.EventPublishQuestion, response.Action, invitationCode), zap.Error(err))
		}
	}

	if sentToWhom == constants.ToAdmin || sentToWhom == constants.ToAll {
		// Personalize a separate payload: Redis broadcasts must stay canonical.
		hostResponse, hostErr := responseForHost(qc, response, event, sessionId)
		if hostErr != nil {
			qc.logger.Error("unable to prepare host options", zap.Error(hostErr))
			return
		}

		err := func() error {
			arrangeMu.Lock()
			defer arrangeMu.Unlock()
			return utils.JSONSuccessWs(c, event, hostResponse)
		}()

		if err != nil {
			qc.logger.Error(fmt.Sprintf("socket error sending event: %s event, %s action %v code", constants.EventSendQuestion, response.Action, invitationCode), zap.Error(err))
		}
	}
}

// responseForHost uses the same persisted order as answer submission, including
// solo games and reconnects. Spectator hosts retain the canonical view.
func responseForHost(qc *quizSocketController, response *QuizSendResponse, event, sessionID string) (any, error) {
	if event != constants.EventSendQuestion && event != constants.EventShowScore {
		return response, nil
	}
	var participant uuid.UUID
	found, err := qc.db.From(goqu.T("user_played_quizzes").As("p")).
		Join(goqu.T("active_quizzes").As("a"), goqu.On(goqu.I("a.id").Eq(goqu.I("p.active_quiz_id")))).
		Select(goqu.I("p.id")).Where(goqu.Ex{"a.id": sessionID, "p.is_host": false}, goqu.I("p.user_id").Eq(goqu.I("a.admin_id"))).ScanVal(&participant)
	if err != nil || !found {
		return response, err
	}
	encoded, err := json.Marshal(map[string]any{"response": response})
	if err != nil {
		return nil, err
	}
	var message map[string]any
	if err = json.Unmarshal(encoded, &message); err != nil {
		return nil, err
	}
	if event == constants.EventSendQuestion {
		err = applyPlayerOptionOrder(message, qc, participant)
	} else {
		err = applyPlayerOptionOrderForScore(message, qc, participant)
	}
	return message["response"], err
}

func questionAndScoreHandler(c *websocket.Conn, qc *quizSocketController, response *QuizSendResponse, session models.ActiveQuiz, isConnected *bool, arrangeMu *sync.Mutex) {
	// get questions/remaining question
	response.Component = constants.Question
	questions, lastQuestionDeliveryTime, err := qc.quizModel.GetSharedQuestions(int(session.InvitationCode.Int32))
	if err != nil {
		response.Action = constants.ErrInGettingQuestion
		qc.logger.Error(fmt.Sprintf("socket error get remaining questions: %s event, %s action %v code", constants.EventStartQuiz, response.Action, session.InvitationCode), zap.Error(err))

		err := func() error {
			arrangeMu.Lock()
			defer arrangeMu.Unlock()
			return utils.JSONFailWs(c, constants.EventSendQuestion, response)
		}()

		if err != nil {
			qc.logger.Error("error during get remaining question", zap.Error(err))
		}
		return
	}

	totalQuestion, err := qc.questionModel.GetTotalQuestionCount(session.ID.String())
	if err != nil {
		qc.logger.Error(constants.ErrInGettingTotalQuestionCount, zap.Error(err))
		return
	}

	var wg sync.WaitGroup
	chanNextEvent := newAdminEventChan()
	chanSkipEvent := newAdminEventChan()
	chanSkipTimer := newAdminEventChan()
	chanPauseQuiz := newAdminEventChan()
	var isQuizEnd bool = false
	disconnected := make(chan struct{})

	go listenAllEvents(c, qc, response, session, chanNextEvent, chanSkipEvent, chanSkipTimer, chanPauseQuiz, isQuizEnd, arrangeMu, disconnected)

	// handle question
	var isFirst bool = lastQuestionDeliveryTime.Valid
	response.Component = constants.Question
	for _, question := range questions {
		wg.Add(1)
		if isFirst { // handle running question
			isFirst = false
			sendSingleQuestion(c, qc, &wg, response, session, question, lastQuestionDeliveryTime, chanSkipEvent, chanSkipTimer, chanPauseQuiz, totalQuestion, arrangeMu, disconnected)
		} else { // handle new question
			sendSingleQuestion(c, qc, &wg, response, session, question, sql.NullTime{}, chanSkipEvent, chanSkipTimer, chanPauseQuiz, totalQuestion, arrangeMu, disconnected)
		}

		select {
		case <-disconnected:
			return
		default:
		}
		err := func() error {
			arrangeMu.Lock()
			defer arrangeMu.Unlock()
			return utils.JSONSuccessWs(c, constants.EventNextQuestionAsked, response)
		}()

		if err != nil {
			qc.logger.Error("socket error during asking for next question", zap.Error(err))
		}

		// handle next question
		select {
		case <-disconnected:
			return
		case next := <-chanNextEvent:
			if next {
				continue
			}
		}

		wg.Wait()
	}

	// termination of quiz
	if session.ActivatedFrom.Valid && *isConnected {
		terminateQuiz(c, qc, response, session, arrangeMu)
		// isQuizEnd = false
	}
}

func listenAllEvents(c *websocket.Conn, qc *quizSocketController, response *QuizSendResponse, session models.ActiveQuiz, chanNextEvent chan bool, chanSkipEvent chan bool, chanSkipTimer chan bool, chanPauseQuiz chan bool, isQuizEnd bool, arrangeMu *sync.Mutex, disconnected chan struct{}) {
	defer close(disconnected)
	for {
		message := QuizReceiveResponse{}
		err := c.ReadJSON(&message)

		if err != nil {
			qc.logger.Error("error in receiving message from question", zap.Error(err))
			// isConnected = false
			break
		}

		dispatchAdminEvent(message, session.IsSolo, chanNextEvent, chanSkipEvent, chanSkipTimer, chanPauseQuiz)
	}

	// handle connection lost during quiz
	if !isQuizEnd {
		response.Component = constants.Loading
		response.Data = constants.AdminDisconnected
		shareEvenWithUser(c, qc, response, constants.AdminDisconnected, session.ID.String(), int(session.InvitationCode.Int32), constants.ToUser, arrangeMu)
	}
}

// dispatchAdminEvent hands one host control message to the phase handler waiting for it.
// Solo sessions have no host pacing.
func dispatchAdminEvent(message QuizReceiveResponse, isSolo bool, chanNextEvent, chanSkipEvent, chanSkipTimer, chanPauseQuiz chan bool) {
	switch message.Event {
	case constants.EventNextQuestionAsked:
		offerAdminEvent(chanNextEvent, true)
	case constants.EventSkipAsked, constants.EventForceSkip:
		if !isSolo {
			offerAdminEvent(chanSkipEvent, message.Event == constants.EventForceSkip)
		}
	case constants.EventSkipTimer:
		if !isSolo {
			offerAdminEvent(chanSkipTimer, true)
		}
	case constants.EventPauseQuiz:
		// A non-bool payload used to panic and take the whole API down.
		if isPause, ok := message.Data.(bool); ok && !isSolo {
			replaceAdminEvent(chanPauseQuiz, isPause)
		}
	}
}

// newAdminEventChan makes a host control channel. It is buffered: see offerAdminEvent.
func newAdminEventChan() chan bool {
	return make(chan bool, 1)
}

// offerAdminEvent never blocks. One goroutine reads every message from the host's socket, and each
// channel has a receiver only during one phase: skips while a question runs, skip-timer and pause
// while the scoreboard shows. A blocking send outside that phase (a second Skip click, a shortcut
// pressed as the scoreboard ends) stopped the reader, so the host's controls hung until a page
// refresh (GitHub #39). The one-slot buffer keeps a click that lands while the handler is busy;
// further clicks are dropped, and each handler drops what was left for an earlier phase.
func offerAdminEvent(ch chan bool, value bool) {
	select {
	case ch <- value:
	default:
	}
}

// replaceAdminEvent never blocks and keeps the newest value. Pause and resume set a state, so a quick
// pause, resume, pause must end paused. Only the socket reader sends, so the slot is free after the drain.
func replaceAdminEvent(ch chan bool, value bool) {
	drainStaleAdminEvent(ch)
	offerAdminEvent(ch, value)
}

// drainStaleAdminEvent drops an event a previous phase left in the buffer, so a late Skip from one
// question doesn't skip the next one.
func drainStaleAdminEvent(ch chan bool) {
	select {
	case <-ch:
	default:
	}
}

// remainingQuestionDuration returns the positive number of seconds to wait for
// answers on a new or resumed question. Clamping non-positive results to 1s
// prevents a zero duration when a host reconnects on the exact expiry second
// (GitHub #418).
func remainingQuestionDuration(questionDuration int, lastQuestionTimeStamp sql.NullTime, now time.Time) int {
	duration := questionDuration
	if lastQuestionTimeStamp.Valid {
		if elapsed := int(now.Sub(lastQuestionTimeStamp.Time).Seconds()); elapsed > 0 {
			duration -= elapsed
		}
	}
	if duration <= 0 {
		return 1
	}
	return duration
}

// newQuestionTimeoutTimer builds the one-shot answer timeout for
// handleAnswerSubmission. Using time.NewTimer and clamping non-positive
// durations guarantees no panic even if a caller passes duration <= 0.
func newQuestionTimeoutTimer(durationSeconds int) *time.Timer {
	if durationSeconds <= 0 {
		durationSeconds = 1
	}
	return time.NewTimer(time.Duration(durationSeconds) * time.Second)
}

func sendSingleQuestion(c *websocket.Conn, qc *quizSocketController, wg *sync.WaitGroup, response *QuizSendResponse, session models.ActiveQuiz, question models.Question, lastQuestionTimeStamp sql.NullTime, chanSkipEvent chan bool, chanSkipTimer chan bool, chanPauseQuiz chan bool, totalQuestions int64, arrangeMu *sync.Mutex, disconnected <-chan struct{}) {

	defer wg.Done()

	totalUserJoin, err := qc.userPlayedQuizModel.GetCountOfTotalJoinUsers(session.ID.String())
	if err != nil {
		qc.logger.Error(constants.ErrGetTotalJoinUser, zap.Error(err))
		return
	}

	var questionStartTime time.Time

	// Start new questions, counting down only for the first solo question.
	if !lastQuestionTimeStamp.Valid {
		if !session.IsSolo || question.OrderNumber == 1 {
			response.Component = constants.Question
			response.Action = constants.ActionCounter
			response.Data = map[string]int{"counter": constants.Counter, "count": constants.Count}
			shareEvenWithUser(c, qc, response, constants.EventStartCount5, session.ID.String(), int(session.InvitationCode.Int32), constants.ToAll, arrangeMu)
			select {
			case <-time.After(time.Duration(constants.Counter) * time.Second):
			case <-disconnected:
				return
			}
		}

		// Start the question timer after any countdown finishes.
		questionStartTime = time.Now()

		// update question status to activate
		err := qc.quizModel.UpdateCurrentQuestion(session.ID, question.ID, true)
		if err != nil {
			qc.logger.Error(fmt.Sprintf("socket error update current question: %s event, %s action %v code", constants.EventSendQuestion, response.Action, session.InvitationCode), zap.Error(err))
			return
		}
	} else {
		// For running questions, use the existing timestamp
		questionStartTime = lastQuestionTimeStamp.Time
	}

	// question sent
	response.Component = constants.Question
	response.Action = constants.ActionSendQuestion
	responseData := map[string]any{
		"id":             question.ID,
		"quiz_id":        question.QuizId,
		"no":             question.OrderNumber,
		"duration":       question.DurationInSeconds,
		"points":         question.Points,
		"start_time":     questionStartTime.Format(time.RFC3339Nano),
		"server_time":    time.Now().UTC().Format(time.RFC3339Nano),
		"question":       question.Question,
		"options":        question.Options,
		"question_media": question.QuestionMedia,
		"options_media":  question.OptionsMedia,
		"resource":       question.Resource.String,
		"totalQuestions": totalQuestions,
		"totalJoinUser":  totalUserJoin,
	}

	response.Data = responseData
	if !lastQuestionTimeStamp.Valid { // handling new question
		shareEvenWithUser(c, qc, response, constants.EventSendQuestion, session.ID.String(), int(session.InvitationCode.Int32), constants.ToAll, arrangeMu)
	} else { // handling running question
		shareEvenWithUser(c, qc, response, constants.EventSendQuestion, session.ID.String(), int(session.InvitationCode.Int32), constants.ToAdmin, arrangeMu)
	}

	wgForQuestion := &sync.WaitGroup{}
	wgForQuestion.Add(1)
	duration := remainingQuestionDuration(question.DurationInSeconds, lastQuestionTimeStamp, time.Now())
	go handleAnswerSubmission(c, qc, session, question.ID, duration, wgForQuestion, chanSkipEvent, response, arrangeMu, disconnected)
	wgForQuestion.Wait()
	select {
	case <-disconnected:
		return
	default:
	}

	// update current status to deactivate
	err = qc.quizModel.UpdateCurrentQuestion(session.ID, question.ID, false)
	if err != nil {
		qc.logger.Error(fmt.Sprintf("socket error update current question: %s event, %s action %v code", constants.EventSendQuestion, response.Action, session.InvitationCode), zap.Error(err))
		return
	}

	// score-board rendering
	response.Component = constants.Score
	response.Action = constants.ActionShowScore
	userRankBoard, err := qc.userPlayedQuizModel.GetRank(session.ID, question.ID)
	if err != nil {
		qc.logger.Error("error during get userRankBoard", zap.Error(err))
		return
	}
	userResponses, err := qc.userQuizResponseModel.GetUsersResponses(session.ID, question.ID)
	if err != nil {
		qc.logger.Error("error during get userResponses", zap.Error(err))
	}

	scoreboardMaxDurationEnv := qc.appConfig.Quiz.ScoreboardMaxDuration
	scoreboardMaxDuration := 20

	if scoreboardMaxDurationEnv != "" {
		if parsedDuration, err := strconv.Atoi(scoreboardMaxDurationEnv); err == nil {
			scoreboardMaxDuration = parsedDuration
		}
	}

	if session.IsSolo {
		scoreboardMaxDuration = 2
	}

	response.Data = map[string]any{
		"id":             question.ID,
		"question_no":    question.OrderNumber,
		"quiz_id":        question.QuizId,
		"rankList":       userRankBoard,
		"question":       question.Question,
		"answers":        question.Answers,
		"options":        question.Options,
		"question_media": question.QuestionMedia,
		"options_media":  question.OptionsMedia,
		"resource":       question.Resource.String,
		"duration":       scoreboardMaxDuration,
		"totalQuestions": totalQuestions,
		"userResponses":  userResponses,
	}
	shareEvenWithUser(c, qc, response, constants.EventShowScore, session.ID.String(), int(session.InvitationCode.Int32), constants.ToAdmin, arrangeMu)

	response.Data = map[string]any{
		"id":             question.ID,
		"question_no":    question.OrderNumber,
		"quiz_id":        question.QuizId,
		"rankList":       userRankBoard,
		"question":       question.Question,
		"answers":        question.Answers,
		"options":        question.Options,
		"question_media": question.QuestionMedia,
		"options_media":  question.OptionsMedia,
		"resource":       question.Resource.String,
		"duration":       scoreboardMaxDuration,
		"totalQuestions": totalQuestions,
	}
	shareEvenWithUser(c, qc, response, constants.EventShowScore, session.ID.String(), int(session.InvitationCode.Int32), constants.ToUser, arrangeMu)

	wgForSkipTimer := &sync.WaitGroup{}
	wgForSkipTimer.Add(1)

	// skip timer
	go handleSkipTimer(c, qc, wgForSkipTimer, response, session, chanSkipTimer, chanPauseQuiz, scoreboardMaxDuration, arrangeMu, disconnected)
	wgForSkipTimer.Wait()
}

func terminateQuiz(c *websocket.Conn, qc *quizSocketController, response *QuizSendResponse, session models.ActiveQuiz, arrangeMu *sync.Mutex) {

	response.Component = constants.Score
	response.Data = constants.ActionTerminateQuiz
	if session.IsSolo {
		if _, err := qc.db.Exec(`UPDATE active_quizzes SET solo_completed=true WHERE id=$1`, session.ID); err != nil {
			qc.logger.Error("Unable to complete solo attempt", zap.Error(err))
			return
		}
	}
	err := qc.activeQuizModel.Deactivate(session.ID)
	if err != nil {
		qc.logger.Error(fmt.Sprintf("socket error get remaining questions: %s event, %s action %v code", constants.EventStartQuiz, response.Action, session.InvitationCode), zap.Error(err))
		return
	}

	shareEvenWithUser(c, qc, response, constants.EventTerminateQuiz, session.ID.String(), int(session.InvitationCode.Int32), constants.ToAll, arrangeMu)
	qc.logger.Info("terminateQuiz")
	// here logic of publishing data of user to admin that terminate quiz so no need to listen for joining users
	err = qc.redis.PubSubModel.Client.Publish(qc.redis.PubSubModel.Ctx, fmt.Sprintf("%s-%s", constants.EventTerminateQuiz, session.ID.String()), constants.EventTerminateQuiz).Err()
	if err != nil {
		qc.logger.Error(fmt.Sprintf("socket error while terminationg quiz %s", constants.ActionTerminateQuiz), zap.Error(err))
		return
	}
}

// publishTerminateToPlayers broadcasts the terminate_quiz event to every connected
// player over the session's Redis channel. It mirrors the player-facing branch of
// shareEvenWithUser, and exists for callers (like the HTTP Terminate handler) that
// have no websocket conn and therefore cannot invoke shareEvenWithUser directly.
func publishTerminateToPlayers(qc *quizSocketController, sessionId string) {
	payload := map[string]any{
		"event":    constants.EventTerminateQuiz,
		"response": &QuizSendResponse{Component: constants.Score, Data: constants.ActionTerminateQuiz},
	}
	data, err := json.Marshal(payload)
	if err != nil {
		qc.logger.Error("error marshaling terminate payload for players", zap.Error(err))
		return
	}

	err = qc.redis.PubSubModel.Client.Publish(qc.redis.PubSubModel.Ctx, sessionId, data).Err()
	if err != nil {
		qc.logger.Error("error publishing terminate event to players", zap.Error(err))
	}
}

func handleSkipTimer(c *websocket.Conn, qc *quizSocketController, wg *sync.WaitGroup, response *QuizSendResponse, session models.ActiveQuiz, chanSkipTimer chan bool, chanPauseQuiz chan bool, scoreboardMaxDuration int, arrangeMu *sync.Mutex, disconnected <-chan struct{}) {
	defer wg.Done()
	drainStaleAdminEvent(chanSkipTimer)
	drainStaleAdminEvent(chanPauseQuiz)

	duration := time.Duration(scoreboardMaxDuration) * time.Second
	waitSkipTimer(time.NewTimer(duration), duration, chanSkipTimer, chanPauseQuiz, disconnected, func(event string) {
		response.Component = constants.Score
		response.Data = event
		shareEvenWithUser(c, qc, response, event, session.ID.String(), int(session.InvitationCode.Int32), constants.ToUser, arrangeMu)
	})
}

func waitSkipTimer(isTimeout *time.Timer, remainingTime time.Duration, chanSkipTimer, chanPauseQuiz <-chan bool, disconnected <-chan struct{}, notify func(event string)) {
	startTime := time.Now()
	defer isTimeout.Stop()
	timerPaused := false

	for {
		select {
		case <-disconnected:
			return
		case <-isTimeout.C:
			if !timerPaused {
				return
			}
		case isSkip := <-chanSkipTimer:
			if isSkip {
				return
			}
		case isPause := <-chanPauseQuiz:
			if isPause {
				if timerPaused {
					continue
				}
				// In Go 1.23+, Timer.Stop guarantees no stale tick remains on
				// isTimeout.C, so draining <-isTimeout.C when Stop returns
				// false blocks forever. Exit cleanly if the timer already
				// expired or has no remaining time left.
				if !isTimeout.Stop() {
					return
				}
				remainingTime -= time.Since(startTime)
				if remainingTime <= 0 {
					return
				}
				timerPaused = true
				notify(constants.EventPauseQuiz)
			} else if timerPaused {
				startTime = time.Now()
				isTimeout.Reset(remainingTime)
				timerPaused = false
				notify(constants.EventResumeQuiz)
			}
		}
	}
}

func handleAnswerSubmission(c *websocket.Conn, qc *quizSocketController, session models.ActiveQuiz, questionId uuid.UUID, duration int, wg *sync.WaitGroup, chanSkipEvent chan bool, response *QuizSendResponse, arrangeMu *sync.Mutex, disconnected <-chan struct{}) {
	defer wg.Done()
	drainStaleAdminEvent(chanSkipEvent)

	isTimeout := newQuestionTimeoutTimer(duration)
	defer isTimeout.Stop()

	pubsub := qc.redis.PubSubModel.Client.Subscribe(qc.redis.PubSubModel.Ctx, fmt.Sprintf("%s-%s", constants.ChannelSetAnswer, session.ID.String()))
	defer func() {
		if pubsub != nil {
			err := pubsub.Unsubscribe(qc.redis.PubSubModel.Ctx, fmt.Sprintf("%s-%s", constants.ChannelSetAnswer, session.ID.String()))
			if err != nil {
				qc.logger.Error("unsubscribe failed", zap.Error(err))
			}
			pubsub.Close()
		}
	}()

	ch := pubsub.Channel()
	var soloAnswers <-chan time.Time
	if session.IsSolo {
		ticker := time.NewTicker(time.Second)
		defer ticker.Stop()
		soloAnswers = ticker.C
	}

	for {
		select {
		case <-disconnected:
			return
		case <-soloAnswers:
			answered, err := qc.quizModel.IsAllAnswerGathered(session.ID, questionId)
			if err == nil && answered {
				return
			}
		case <-isTimeout.C:
			return
		case isForce := <-chanSkipEvent:
			if isForce {
				return
			} else {
				ok, err := qc.quizModel.IsAllAnswerGathered(session.ID, questionId)
				if err != nil {
					qc.logger.Error("error during listening skip event", zap.Error(err))
					return
				}
				if ok {
					return
				} else { // send warning if all participant not given answer
					response.Data = constants.WarnSkip
					shareEvenWithUser(c, qc, response, constants.EventSkipAsked, session.ID.String(), int(session.InvitationCode.Int32), constants.ToAdmin, arrangeMu)
				}
			}
		case msg := <-ch:
			user := models.User{}

			err := json.Unmarshal([]byte(msg.Payload), &user)
			if err != nil {
				qc.logger.Error(fmt.Sprintf("socket error send waiting message: %s event, %s action", constants.EventSendQuestion, constants.ActionAnserSubmittedByUser), zap.Error(err))
			}

			if session.IsSolo && err == nil && strings.TrimSpace(user.ID) == strings.TrimSpace(session.AdminID) {
				return
			}

			response.Data = user
			response.Action = constants.ActionAnserSubmittedByUser

			err = func() error {
				arrangeMu.Lock()
				defer arrangeMu.Unlock()
				return utils.JSONSuccessWs(c, constants.EventAnswerSubmittedByUser, response)
			}()

			if err != nil {
				qc.logger.Error(fmt.Sprintf("socket error sending event: %s event, %s action, %v user", constants.EventSendQuestion, response.Action, user), zap.Error(err))
			}
		}
	}
}

func (qc *quizSocketController) SetAnswer(c *fiber.Ctx) error {
	currentQuiz := c.Query(constants.CurrentUserQuiz)
	sessionId := c.Query(constants.SessionIDParam)

	// validations
	if currentQuiz == "" {
		qc.logger.Error(constants.ErrQuizNotFound)
		return utils.JSONFail(c, http.StatusBadRequest, constants.ErrQuizNotFound)
	}

	currentQuizId, err := uuid.Parse(currentQuiz)
	if err != nil {
		qc.logger.Error("invalid UUID")
		return utils.JSONFail(c, http.StatusBadRequest, "invalid UUID")
	}

	user, ok := quizUtilsHelper.ConvertType[models.User](c.Locals(constants.ContextUser))
	if !ok {
		qc.logger.Error("Unable to convert to user-model type from locals")
		return utils.JSONFail(c, http.StatusInternalServerError, "Unable to convert to user-model type from locals")
	}

	isParticipant, err := qc.userPlayedQuizModel.IsParticipant(user.ID, currentQuizId, sessionId)
	if err != nil {
		qc.logger.Error("error validating answer participant", zap.Error(err))
		return utils.JSONFail(c, http.StatusInternalServerError, constants.UnknownError)
	}
	if !isParticipant {
		return utils.JSONFail(c, http.StatusForbidden, "only session participants can submit answers")
	}

	var privateHost bool
	if err := qc.db.QueryRow(`SELECT EXISTS(SELECT 1 FROM active_quizzes a JOIN quizzes q ON q.id=a.quiz_id WHERE a.id=$1 AND a.admin_id=$2 AND NOT q.is_public)`, sessionId, user.ID).Scan(&privateHost); err != nil {
		return utils.JSONFail(c, 500, "Unable to validate quiz access")
	}
	if privateHost {
		return utils.JSONFail(c, 403, "Private quiz hosts cannot participate")
	}
	var answer structs.ReqAnswerSubmit

	err = json.Unmarshal(c.Body(), &answer)
	if err != nil {
		return utils.JSONFail(c, http.StatusBadRequest, err.Error())
	}

	validate := validator.New()
	err = validate.Struct(answer)
	if err != nil {
		return utils.JSONFail(c, http.StatusBadRequest, utils.ValidatorErrorString(err))
	}

	// check for question is active or not to receive answers
	currentQuestion, elapsedMs, err := qc.userPlayedQuizModel.GetCurrentActiveQuestion(sessionId)
	if err != nil {
		if err == sql.ErrNoRows {
			qc.logger.Error("error during answer submit get current active question", zap.Any("answers", answer), zap.Any("current_quiz_id", currentQuizId))
			return utils.JSONFail(c, http.StatusBadRequest, constants.ErrAnswerSubmit)
		}
		qc.logger.Error("error during answer submit", zap.Error(err))
		return utils.JSONFail(c, http.StatusBadRequest, constants.UnknownError)
	}

	if currentQuestion != answer.QuestionId {
		qc.logger.Error(constants.ErrQuestionNotActive)
		return utils.JSONFail(c, http.StatusBadRequest, constants.ErrQuestionNotActive)
	}

	translatedAnswerKeys, err := qc.userQuizResponseModel.TranslateAnswerKeys(currentQuizId, answer.QuestionId, answer.AnswerKeys)
	if err != nil {
		qc.logger.Error("error translating player answer keys", zap.Error(err))
		return utils.JSONFail(c, http.StatusBadRequest, "invalid answer option")
	}
	answer.AnswerKeys = translatedAnswerKeys

	answers, answerPoints, answerDurationInSeconds, questionType, err := qc.questionModel.GetAnswersPointsDurationType(answer.QuestionId.String())
	if err != nil {
		qc.logger.Error("error while get answer, points, duration and type")
		return utils.JSONFail(c, http.StatusBadRequest, "error while get answer, points, duration and type")
	}

	// The answer time counts from when the question opened. The time the browser sends is ignored: it
	// starts again when the page is reloaded, which gave a higher score.
	answer.ResponseTime = utils.AnswerTime(elapsedMs, answerDurationInSeconds)

	// calculate points
	points, score := utils.CalculatePointsAndScore(answer, answers, answerPoints, answerDurationInSeconds, questionType)

	streakCount, err := qc.userPlayedQuizModel.GetStreakCount(currentQuizId, answer.QuestionId)
	if err != nil {
		if err == sql.ErrNoRows {
			qc.logger.Error(constants.ErrGetStreakCount, zap.Error(err))
			return utils.JSONError(c, http.StatusBadRequest, constants.ErrQuizNotFound)
		}
		qc.logger.Error(constants.ErrGetStreakCount, zap.Error(err))
		return utils.JSONError(c, http.StatusInternalServerError, constants.ErrGetStreakCount)
	}

	// add streak score and update streak also
	finalScore, newSreakCount := utils.CalculateStreakScore(streakCount, score)

	// Submit answer
	if err := qc.userQuizResponseModel.SubmitAnswer(currentQuizId, answer, points, finalScore, newSreakCount); err != nil {
		if err == sql.ErrNoRows {
			// Another tab got there first: send back the answer that counts.
			stored, storedErr := qc.userQuizResponseModel.GetSubmittedKeys(currentQuizId, answer.QuestionId)
			if storedErr != nil {
				qc.logger.Error("error getting the submitted answer", zap.Error(storedErr))
			}
			return utils.JSONFail(c, http.StatusConflict, fiber.Map{"message": constants.ErrAnswerAlreadySubmitted, "answer": stored})
		}
		qc.logger.Error("error during answer submit", zap.Error(err))
		return utils.JSONFail(c, http.StatusInternalServerError, constants.UnknownError)
	}

	// The host's answered-player list uses this event's first_name.
	if quizID, parseErr := uuid.Parse(sessionId); parseErr == nil {
		if name, nameErr := qc.userPlayedQuizModel.GetPlayerName(user.ID, quizID); nameErr == nil {
			user.FirstName = name
		}
	}

	// Publish to Redis in a goroutine
	go func() {
		data, err := json.Marshal(user)
		if err != nil {
			qc.logger.Error("Error marshaling user data", zap.Error(err))
			return
		}

		if err := qc.redis.PubSubModel.Client.Publish(qc.redis.PubSubModel.Ctx, fmt.Sprintf("%s-%s", constants.ChannelSetAnswer, sessionId), data).Err(); err != nil {
			qc.logger.Error("Error publishing answer to Redis", zap.Error(err))
		}
	}()

	return utils.JSONSuccess(c, http.StatusAccepted, nil)
}

func (ctrl *quizSocketController) ListActiveSessions(c *fiber.Ctx) error {
	userId := quizUtilsHelper.GetString(c.Locals(constants.ContextUid))
	if userId == "" {
		return utils.JSONError(c, http.StatusUnauthorized, constants.ErrUnauthenticated)
	}

	sessions, err := ctrl.activeQuizModel.GetActiveSessionsByAdminID(userId)
	if err != nil {
		ctrl.logger.Error("error listing active sessions", zap.Error(err))
		return utils.JSONError(c, http.StatusInternalServerError, constants.UnknownError)
	}

	return utils.JSONSuccess(c, http.StatusOK, sessions)
}

func (ctrl *quizSocketController) Terminate(c *fiber.Ctx) error {
	sessionId := c.Query(constants.SessionIDParam)
	if sessionId == "" {
		return utils.JSONFail(c, http.StatusBadRequest, "session_id is required")
	}

	userId := quizUtilsHelper.GetString(c.Locals(constants.ContextUid))
	if userId == "" {
		return utils.JSONError(c, http.StatusUnauthorized, constants.ErrUnauthenticated)
	}

	session, err := ctrl.activeQuizModel.GetSession(sessionId)
	if err != nil {
		if err == sql.ErrNoRows {
			ctrl.logger.Error("session not found during terminate", zap.Error(err))
			return utils.JSONFail(c, http.StatusBadRequest, constants.ErrSessionNotFound)
		}
		ctrl.logger.Error("error getting session during terminate", zap.Error(err))
		return utils.JSONError(c, http.StatusInternalServerError, constants.UnknownError)
	}

	if strings.TrimSpace(session.AdminID) != userId {
		return utils.JSONError(c, http.StatusUnauthorized, constants.ErrUnauthorized)
	}

	err = ctrl.activeQuizModel.Deactivate(session.ID)
	if err != nil {
		if err == sql.ErrNoRows {
			ctrl.logger.Error("session not found during deactivate", zap.Error(err))
			return utils.JSONFail(c, http.StatusBadRequest, constants.ErrSessionNotFound)
		}
		ctrl.logger.Error("error deactivating session", zap.Error(err))
		return utils.JSONError(c, http.StatusInternalServerError, constants.UnknownError)
	}

	// Notify every connected player in real time, so their play screen receives
	// terminate_quiz and routes to the scoreboard/home. This must follow
	// Deactivate: results are refused while the session is still running.
	publishTerminateToPlayers(ctrl, session.ID.String())

	if err := ctrl.redis.PubSubModel.Client.Del(ctrl.redis.PubSubModel.Ctx, session.ID.String()).Err(); err != nil {
		ctrl.logger.Error("error deleting session roster from redis", zap.Error(err))
	}

	// Stop any host/join-watcher goroutines still listening for late joiners.
	err = ctrl.redis.PubSubModel.Client.Publish(ctrl.redis.PubSubModel.Ctx, fmt.Sprintf("%s-%s", constants.EventTerminateQuiz, session.ID.String()), constants.EventTerminateQuiz).Err()
	if err != nil {
		ctrl.logger.Error("error publishing global terminate event", zap.Error(err))
	}

	return utils.JSONSuccess(c, http.StatusOK, nil)
}

func hasOtherConnectedPlayer(roster []UserInfo, hostID string) bool {
	for _, player := range roster {
		if player.IsAlive && strings.TrimSpace(player.UserId) != strings.TrimSpace(hostID) {
			return true
		}
	}
	return false
}
