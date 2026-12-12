package examples

import (
	_ "embed"
	"encoding/json"
	api "github.com/sadbody123/SpecSpar/backend-go/internal/contract"
)

//go:embed samples.json
var data []byte

func All() []api.Sample {
	var samples []api.Sample
	if err := json.Unmarshal(data, &samples); err != nil {
		panic(err)
	}
	return samples
}
