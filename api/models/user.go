package models

import (
	"database/sql"
	"strings"

	"github.com/Improwised/jovvix/api/constants"
	goqu "github.com/doug-martin/goqu/v9"
	"github.com/rs/xid"
	"go.uber.org/zap"
)

// This boilerplate we are storing password in plan format!

// UserTable represent table name
const UserTable = "users"
const KratosIdentityTable = "kratos.identities"

// User model
type User struct {
	ID        string         `json:"id"`
	KratosID  sql.NullString `json:"kratos_id" db:"kratos_id"`
	FirstName string         `json:"first_name" db:"first_name" validate:"required"`
	LastName  string         `json:"last_name" db:"last_name" validate:"required"`
	Email     string         `json:"email" db:"email" validate:"required"`
	Username  string         `json:"username" db:"username" validate:"required"`
	Password  sql.NullString `json:"-" db:"password"`
	Roles     string         `json:"roles,omitempty" db:"roles" validate:"required"`
	ImageKey  string         `json:"img_key,omitempty" db:"img_key"`
	CreatedAt string         `json:"created_at,omitempty" db:"created_at,omitempty"`
	UpdatedAt string         `json:"updated_at,omitempty" db:"updated_at,omitempty"`
}

// UserModel implements user related database operations
type UserModel struct {
	db     *goqu.Database
	logger *zap.Logger
}

// InitUserModel Init model
func InitUserModel(goqu *goqu.Database, logger *zap.Logger) (UserModel, error) {
	return UserModel{
		db: goqu,
	}, nil
}

// GetUser get user by id
func (model *UserModel) GetById(id string) (User, error) {
	user := User{}
	found, err := model.db.From(UserTable).Where(goqu.Ex{
		"id": id,
	}).Select(
		"id",
		"kratos_id",
		"first_name",
		"last_name",
		"email",
		"username",
		"roles",
		"img_key",
	).ScanStruct(&user)

	if err != nil {
		return user, err
	}

	if !found {
		return user, sql.ErrNoRows
	}

	return user, err
}

// GetEmailByAddress returns the stored address so email-based permissions use
// the same spelling as the authenticated user's address.
func (model *UserModel) GetEmailByAddress(email string) (string, error) {
	var stored string
	found, err := model.db.From(UserTable).Select("email").
		Where(goqu.L("LOWER(email) = LOWER(?)", email), goqu.C("kratos_id").IsNotNull()).ScanVal(&stored)
	if err != nil {
		return "", err
	}
	if !found {
		return "", sql.ErrNoRows
	}
	return stored, nil
}

// guestUserRecord is the users row for a user created by the API (guests).
func guestUserRecord(user User) goqu.Record {
	return goqu.Record{
		"id":         user.ID,
		"first_name": user.FirstName,
		"last_name":  user.LastName,
		"email":      user.Email,
		"password":   user.Password,
		"roles":      user.Roles,
		"username":   user.Username,
		"img_key":    user.ImageKey,
	}
}

// kratosUserRecord is the users row for a user who signed up through Kratos.
func kratosUserRecord(user User) goqu.Record {
	return goqu.Record{
		"id":         user.ID,
		"kratos_id":  user.KratosID.String,
		"first_name": user.FirstName,
		"last_name":  user.LastName,
		"email":      user.Email,
		"created_at": user.CreatedAt,
		"updated_at": user.UpdatedAt,
		"username":   user.Username,
		"roles":      user.Roles,
	}
}

// kratosUserExists reports whether a users row already has this Kratos ID.
func (model *UserModel) kratosUserExists(kratosID sql.NullString) (bool, error) {
	rows, err := model.db.Select(goqu.L("EXISTS ?", model.db.Select().From(UserTable).Where(goqu.L("kratos_id = ?", kratosID)))).Executor().Query()
	if err != nil {
		return false, err
	}
	defer rows.Close()

	var exists bool
	for rows.Next() {
		if err := rows.Scan(&exists); err != nil {
			return false, err
		}
	}
	return exists, rows.Err()
}

// insertUserWithConsent writes the users row and a "given" consent row in one
// transaction, so a user never exists without the consent they gave.
func (model *UserModel) insertUserWithConsent(userRow goqu.Record, userID, consentVersion, channel string) error {
	tx, err := model.db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback() // no-op if committed

	if _, err = tx.Insert(UserTable).Rows(userRow).Executor().Exec(); err != nil {
		return err
	}
	if _, err = tx.Insert(ConsentRecordsTable).Rows(consentRow(userID, consentVersion, constants.ConsentActionGiven, channel)).Executor().Exec(); err != nil {
		return err
	}
	if err = tx.Commit(); err != nil {
		return err
	}
	sharedConsentCache.forget(userID)
	return nil
}

// InsertUser creates a guest user row and returns it with its new ID.
func (model *UserModel) InsertUser(user User) (User, error) {
	user.ID = xid.New().String()
	_, err := model.db.Insert(UserTable).Rows(guestUserRecord(user)).Executor().Exec()
	return user, err
}

// InsertKratosUser creates the users row for a Kratos sign-up. It does nothing
// if a row with this Kratos ID already exists.
func (model *UserModel) InsertKratosUser(user User) error {
	exists, err := model.kratosUserExists(user.KratosID)
	if err != nil || exists {
		return err
	}
	user.ID = xid.New().String()
	_, err = model.db.Insert(UserTable).Rows(kratosUserRecord(user)).Executor().Exec()
	return err
}

// InsertKratosUserWithConsent creates a Kratos user and a consent "given" row
// in one transaction. Like InsertKratosUser, it does nothing if the user exists.
func (model *UserModel) InsertKratosUserWithConsent(user User, consentVersion, channel string) error {
	exists, err := model.kratosUserExists(user.KratosID)
	if err != nil || exists {
		return err
	}
	user.ID = xid.New().String()
	return model.insertUserWithConsent(kratosUserRecord(user), user.ID, consentVersion, channel)
}

// InsertUserWithConsent creates a guest and a consent "given" row in one
// transaction. Each call generates new xids, so it is safe for retry loops.
func (model *UserModel) InsertUserWithConsent(user User, consentVersion, channel string) (User, error) {
	user.ID = xid.New().String()
	return user, model.insertUserWithConsent(guestUserRecord(user), user.ID, consentVersion, channel)
}

func (model *UserModel) CountUsers() (int64, error) {
	return model.db.From(UserTable).Count()
}

func (model *UserModel) IsUniqueEmailExceptId(userId, email string) (bool, error) {
	query := model.db.From("users").Select(goqu.I("id")).Where(
		goqu.Ex{"email": email},
		goqu.C("id").Neq(userId),
	).Limit(1)

	// Execute the query
	rows, err := query.Executor().Query()
	if err != nil {
		return false, err
	}
	defer rows.Close()

	// Check if any rows were returned
	return !rows.Next(), err
}

func (model *UserModel) GetUserByKratosID(kratosID string) (User, error) {
	user := User{}

	ok, err := model.db.From(UserTable).Where(goqu.Ex{
		"kratos_id": kratosID,
	}).ScanStruct(&user)

	if err != nil {
		return User{}, err
	}

	if !ok {
		return User{}, sql.ErrNoRows
	} else {
		return user, nil
	}
}

func (model *UserModel) UpdateKratosUserDetails(reqUser User, userMetadata []byte) error {
	isOk := false
	transaction, err := model.db.Begin()
	if err != nil {
		return err
	}

	defer func() {
		if isOk {
			err := transaction.Commit()
			if err != nil {
				model.logger.Error("error during commit in register question", zap.Error(err))
			}
		} else {
			err := transaction.Rollback()
			if err != nil {
				model.logger.Error("error during rollback in register question", zap.Error(err))
			}
		}
	}()

	user, err := model.GetById(reqUser.ID)
	if err != nil {
		return err
	}

	err = UpdateKratosIdentityTraits(transaction, strings.TrimSpace(user.KratosID.String), userMetadata)
	if err != nil {
		model.logger.Debug("error in UpdateKratosIdentityTraits", zap.Error(err))
		return err
	}

	err = UpdateUserMetadata(transaction, reqUser)
	if err != nil {
		model.logger.Debug("error in UpdateKratosIdentityTraits", zap.Error(err))
		return err
	}

	isOk = true
	return nil
}

func UpdateKratosIdentifiers(transaction *goqu.TxDatabase, oldEmail, newEmail string) error {

	_, err := transaction.Update("kratos.identity_credential_identifiers").Set(goqu.Record{
		"identifier": newEmail,
	}).Where(goqu.Ex{
		"identifier": oldEmail,
	}).Executor().Exec()

	return err
}

// UpdateKratosIdentityTraits replaces traits.name and keeps every other trait, such as email.
func UpdateKratosIdentityTraits(transaction *goqu.TxDatabase, kratosId string, name []byte) error {

	record := goqu.Record{
		"traits": goqu.L("jsonb_set(traits::jsonb, '{name}', ?::jsonb)", string(name)),
	}

	_, err := transaction.Update(KratosIdentityTable).Set(record).Where(goqu.Ex{
		"id": kratosId,
	}).Executor().Exec()

	return err
}

func UpdateUserMetadata(transaction *goqu.TxDatabase, user User) error {

	record := goqu.Record{
		"first_name": user.FirstName,
		"last_name":  user.LastName,
	}

	_, err := transaction.Update(UserTable).Set(record).Where(goqu.Ex{
		"id": user.ID,
	}).Executor().Exec()

	return err
}

// Delete user from user table and also returns the Kratos ID associated with the user
func (model *UserModel) DeleteUserById(transaction *goqu.TxDatabase, id string) (string, error) {

	var kratosId string
	_, err := transaction.Delete(UserTable).Where(goqu.Ex{"id": id}).Returning("kratos_id").Executor().ScanVal(&kratosId)
	if err != nil {
		return kratosId, err
	}

	return kratosId, nil
}
