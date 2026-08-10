package pagination

type Input struct {
	Limit  int
	Offset int
}

type Page struct {
	Limit  int   `json:"limit"`
	Offset int   `json:"offset"`
	Total  int64 `json:"total"`
}

func Normalize(input Input, maximum int) Input {
	if input.Limit <= 0 {
		input.Limit = 100
	}
	if input.Limit > maximum {
		input.Limit = maximum
	}
	if input.Offset < 0 {
		input.Offset = 0
	}
	return input
}
