// Package openapi owns the authoritative HTTP API contract and its generation.
package openapi

//go:generate go tool ogen --loglevel warn --config ogen.yaml --target ../internal/apicontract --package apicontract --clean openapi.yaml
