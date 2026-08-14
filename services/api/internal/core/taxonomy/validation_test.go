package taxonomy

import (
	"reflect"
	"strings"
	"testing"
)

func TestNormalizeCreateInputEnforcesHierarchy(t *testing.T) {
	parent := "12"
	if _, err := normalizeCreateInput(CreateInput{Taxonomy: TaxonomyTag, ParentTermID: &parent, Name: "News", Slug: "news"}); err != ErrInvalidInput {
		t.Fatalf("tag parent error = %v", err)
	}
	input, err := normalizeCreateInput(CreateInput{Taxonomy: TaxonomyCategory, ParentTermID: &parent, Name: " News ", Slug: "news"})
	if err != nil || input.Name != "News" || input.ParentTermID == nil || *input.ParentTermID != "12" {
		t.Fatalf("category normalized = %#v, error = %v", input, err)
	}
}

func TestNormalizeAssignmentCanonicalizesAndRejectsDuplicates(t *testing.T) {
	input, err := normalizeAssignment(ReplaceAssignmentInput{Taxonomy: TaxonomyCategory, ExpectedTermIDs: []string{"10", "2"}, TermIDs: []string{"3", "1"}})
	if err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(input.ExpectedTermIDs, []string{"2", "10"}) || !reflect.DeepEqual(input.TermIDs, []string{"1", "3"}) {
		t.Fatalf("assignment = %#v", input)
	}
	if _, err := normalizeAssignment(ReplaceAssignmentInput{Taxonomy: TaxonomyTag, TermIDs: []string{"3", "3"}}); err != ErrInvalidInput {
		t.Fatalf("duplicate error = %v", err)
	}
}

func TestNormalizeListInputIsBounded(t *testing.T) {
	if _, err := normalizeListInput(ListInput{Taxonomy: "topic"}); err != ErrInvalidInput {
		t.Fatalf("taxonomy error = %v", err)
	}
	if _, err := normalizeListInput(ListInput{Taxonomy: TaxonomyTag, Search: strings.Repeat("a", 101)}); err != ErrInvalidInput {
		t.Fatalf("search error = %v", err)
	}
}
