package platformdb

import "errors"

var (
	ErrInvalidScope = errors.New("Platform database status requires Platform scope")
	ErrUnavailable  = errors.New("Platform database status is unavailable")
)

const (
	DefaultMigrationLimit int32 = 20
	DefaultTableLimit     int32 = 50
	MaxPageLimit          int32 = 100
)

type Input struct {
	MigrationLimit  int
	MigrationOffset int
	TableLimit      int
	TableOffset     int
}

type normalizedInput struct {
	MigrationLimit  int32
	MigrationOffset int32
	TableLimit      int32
	TableOffset     int32
}

func normalizeInput(input Input) normalizedInput {
	return normalizedInput{
		MigrationLimit:  normalizeLimit(input.MigrationLimit, DefaultMigrationLimit),
		MigrationOffset: normalizeOffset(input.MigrationOffset),
		TableLimit:      normalizeLimit(input.TableLimit, DefaultTableLimit),
		TableOffset:     normalizeOffset(input.TableOffset),
	}
}

func normalizeLimit(value int, defaultValue int32) int32 {
	if value <= 0 {
		return defaultValue
	}
	if value > int(MaxPageLimit) {
		return MaxPageLimit
	}
	return int32(value)
}

func normalizeOffset(value int) int32 {
	if value <= 0 {
		return 0
	}
	if value > int(^uint32(0)>>1) {
		return int32(^uint32(0) >> 1)
	}
	return int32(value)
}
