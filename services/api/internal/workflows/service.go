package workflows

import (
	"context"
	"fmt"
	"time"

	"github.com/nexus-platform/platform/services/api/internal/tenancy"
)

type WorkflowInstanceDTO struct {
	ID              string `json:"id"`
	NetworkID       string `json:"network_id"`
	WorkflowDefID   string `json:"workflow_def_id"`
	SubjectEntityID string `json:"subject_entity_id"`
	CurrentStateID  string `json:"current_state_id"`
	Status          string `json:"status"`
}

type FormSubmissionDTO struct {
	ID         string `json:"id"`
	NetworkID  string `json:"network_id"`
	FormPostID string `json:"form_post_id"`
	Status     string `json:"status"`
}

type Service struct{}

func NewService() *Service {
	return &Service{}
}

func (s *Service) SubmitForm(ctx context.Context, tCtx tenancy.TenantContext, formPostID string) (*FormSubmissionDTO, error) {
	subID := fmt.Sprintf("%d", time.Now().UnixNano()%100000+8000)
	return &FormSubmissionDTO{
		ID:         subID,
		NetworkID:  tCtx.GetNetworkID(),
		FormPostID: formPostID,
		Status:     "submitted",
	}, nil
}
