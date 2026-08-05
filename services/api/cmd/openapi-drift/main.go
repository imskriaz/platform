// Command openapi-drift verifies that the committed Go API contract matches
// the authoritative OpenAPI document and pinned generator configuration.
package main

import (
	"bytes"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"strings"
)

const generatedContractDir = "internal/apicontract"

func main() {
	if err := run(); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}

func run() error {
	moduleRoot, err := findModuleRoot()
	if err != nil {
		return err
	}

	temporaryRoot, err := os.MkdirTemp("", "alumnicommons-openapi-")
	if err != nil {
		return fmt.Errorf("create temporary generation directory: %w", err)
	}
	defer os.RemoveAll(temporaryRoot)

	temporaryContractDir := filepath.Join(temporaryRoot, "apicontract")
	command := exec.Command(
		"go",
		"tool",
		"ogen",
		"--loglevel", "warn",
		"--config", "openapi/ogen.yaml",
		"--target", temporaryContractDir,
		"--package", "apicontract",
		"--clean",
		"openapi/openapi.yaml",
	)
	command.Dir = moduleRoot
	command.Stdout = os.Stdout
	command.Stderr = os.Stderr
	if err := command.Run(); err != nil {
		return fmt.Errorf("generate OpenAPI contract: %w", err)
	}

	committedContractDir := filepath.Join(moduleRoot, generatedContractDir)
	differences, err := compareDirectories(committedContractDir, temporaryContractDir)
	if err != nil {
		return err
	}
	if len(differences) != 0 {
		return fmt.Errorf(
			"generated OpenAPI contract is stale (%s); run go generate ./openapi from %s",
			strings.Join(differences, ", "),
			moduleRoot,
		)
	}

	fmt.Println("OpenAPI Go contract is current.")
	return nil
}

func findModuleRoot() (string, error) {
	command := exec.Command("go", "env", "GOMOD")
	output, err := command.Output()
	if err != nil {
		return "", fmt.Errorf("locate Go module: %w", err)
	}
	moduleFile := string(bytes.TrimSpace(output))
	if moduleFile == "" || moduleFile == os.DevNull {
		return "", fmt.Errorf("run openapi-drift from inside the API Go module")
	}
	return filepath.Dir(moduleFile), nil
}

func compareDirectories(committedDir, generatedDir string) ([]string, error) {
	committedFiles, err := regularFiles(committedDir)
	if err != nil {
		return nil, fmt.Errorf("read committed OpenAPI contract: %w", err)
	}
	generatedFiles, err := regularFiles(generatedDir)
	if err != nil {
		return nil, fmt.Errorf("read regenerated OpenAPI contract: %w", err)
	}

	allFiles := append(committedFiles, generatedFiles...)
	slices.Sort(allFiles)
	allFiles = slices.Compact(allFiles)

	differences := make([]string, 0)
	for _, relativePath := range allFiles {
		committedContent, committedErr := os.ReadFile(filepath.Join(committedDir, relativePath))
		generatedContent, generatedErr := os.ReadFile(filepath.Join(generatedDir, relativePath))
		if committedErr != nil || generatedErr != nil || !bytes.Equal(committedContent, generatedContent) {
			differences = append(differences, relativePath)
		}
	}

	return differences, nil
}

func regularFiles(root string) ([]string, error) {
	files := make([]string, 0)
	err := filepath.WalkDir(root, func(path string, entry os.DirEntry, walkErr error) error {
		if walkErr != nil {
			return walkErr
		}
		if !entry.Type().IsRegular() {
			return nil
		}
		relativePath, err := filepath.Rel(root, path)
		if err != nil {
			return err
		}
		files = append(files, relativePath)
		return nil
	})
	return files, err
}
