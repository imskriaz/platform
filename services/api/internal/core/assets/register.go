package assets

import (
	"errors"
	"fmt"
	"mime/multipart"
	"net/url"
	"strconv"
	"strings"

	"github.com/alumnicommons/platform/services/api/internal/core/auth"
	"github.com/alumnicommons/platform/services/api/internal/core/httpinput"
	"github.com/alumnicommons/platform/services/api/internal/core/pagination"
	"github.com/alumnicommons/platform/services/api/internal/core/roles"
	"github.com/alumnicommons/platform/services/api/internal/core/tenancy"
	"github.com/gofiber/fiber/v3"
)

func Register(app *fiber.App, service *Service, roleService *roles.Service) {
	app.Get("/api/v1/assets/:assetId/content", func(c fiber.Ctx) error {
		tenant, _ := c.Locals(tenancy.LocalKey).(tenancy.TenantContext)
		item, content, err := service.Content(c.Context(), tenant, c.Params("assetId"))
		if errors.Is(err, ErrNotFound) {
			return c.Status(fiber.StatusNotFound).SendString("Not found")
		}
		if err != nil {
			return c.Status(fiber.StatusServiceUnavailable).SendString("File temporarily unavailable")
		}
		c.Set(fiber.HeaderContentType, item.MIMEType)
		c.Set(fiber.HeaderContentDisposition, contentDisposition(item.FileName, item.Kind))
		c.Set(fiber.HeaderXContentTypeOptions, "nosniff")
		c.Set(fiber.HeaderCacheControl, "no-store")
		return c.Send(content)
	})

	admin := app.Group("/api/v1/admin/assets", auth.RequireAuthenticated)
	admin.Get("", roles.RequireCapability(roleService, "core.assets", roles.Action("view")), func(c fiber.Ctx) error {
		limit, _ := strconv.Atoi(c.Query("limit"))
		offset, _ := strconv.Atoi(c.Query("offset"))
		page, err := service.List(c.Context(), requestActor(c), requestTenant(c), ListInput{
			Kind: Kind(strings.TrimSpace(c.Query("kind"))), Status: Status(strings.TrimSpace(c.Query("status"))),
			Search: c.Query("search"), Input: pagination.Input{Limit: limit, Offset: offset},
		})
		if err != nil {
			return assetError(c, err)
		}
		return c.JSON(page)
	})
	admin.Post("", roles.RequireCapability(roleService, "core.assets", roles.Action("upload")), func(c fiber.Ctx) error {
		file, err := c.FormFile("file")
		if err != nil {
			return assetError(c, ErrInvalidInput)
		}
		content, err := file.Open()
		if err != nil {
			return assetError(c, ErrInvalidInput)
		}
		defer content.Close()
		item, err := service.Upload(c.Context(), requestActor(c), requestTenant(c), UploadInput{
			FileName: file.Filename, DeclaredType: fileHeader(file, "Content-Type"),
			AltText: c.FormValue("alt_text"), SizeHint: file.Size, Content: content,
		})
		if err != nil {
			return assetError(c, err)
		}
		return c.Status(fiber.StatusCreated).JSON(item)
	})
	admin.Patch("/:assetId", roles.RequireCapability(roleService, "core.assets", roles.Action("edit")), func(c fiber.Ctx) error {
		var input MetadataInput
		if err := httpinput.DecodeJSON(c.Body(), &input); err != nil {
			return assetError(c, ErrInvalidInput)
		}
		item, err := service.UpdateMetadata(c.Context(), requestActor(c), requestTenant(c), c.Params("assetId"), input)
		if err != nil {
			return assetError(c, err)
		}
		return c.JSON(item)
	})
	admin.Put("/state", roles.RequireCapability(roleService, "core.assets", roles.Action("delete")), func(c fiber.Ctx) error {
		var input StateInput
		if err := httpinput.DecodeJSON(c.Body(), &input); err != nil {
			return assetError(c, ErrInvalidInput)
		}
		result, err := service.ChangeState(c.Context(), requestActor(c), requestTenant(c), input)
		if err != nil {
			return assetError(c, err)
		}
		return c.JSON(result)
	})
	admin.Delete("/:assetId", roles.RequireCapability(roleService, "core.assets", roles.Action("delete")), func(c fiber.Ctx) error {
		var input DeleteInput
		if err := httpinput.DecodeJSON(c.Body(), &input); err != nil {
			return assetError(c, ErrInvalidInput)
		}
		if err := service.Delete(c.Context(), requestActor(c), requestTenant(c), c.Params("assetId"), input.Revision); err != nil {
			return assetError(c, err)
		}
		return c.SendStatus(fiber.StatusNoContent)
	})
}

func requestTenant(c fiber.Ctx) tenancy.TenantContext {
	tenant, _ := c.Locals(tenancy.LocalKey).(tenancy.TenantContext)
	return tenant
}

func requestActor(c fiber.Ctx) Actor {
	user, _ := auth.UserFromContext(c)
	scope, _ := c.Locals(roles.LocalAuthorizedScopeKey).(roles.Scope)
	return Actor{UserID: user.ID, PlatformAdmin: user.PlatformAdmin, NetworkAdmin: user.NetworkRole == "administrator", SiteAdmin: scope.ScopeType == roles.ScopeSite}
}

func fileHeader(file *multipart.FileHeader, name string) string {
	if file.Header == nil {
		return ""
	}
	return file.Header.Get(name)
}

func contentDisposition(fileName string, kind Kind) string {
	disposition := "attachment"
	if kind == KindImage {
		disposition = "inline"
	}
	return fmt.Sprintf(`%s; filename="download"; filename*=UTF-8''%s`, disposition, url.PathEscape(fileName))
}

func assetError(c fiber.Ctx, err error) error {
	status := fiber.StatusServiceUnavailable
	code := "assets_unavailable"
	message := "Media and files are temporarily unavailable."
	switch {
	case errors.Is(err, ErrInvalidInput):
		status, code, message = fiber.StatusBadRequest, "invalid_asset_request", "Check the file details and try again."
	case errors.Is(err, ErrUnsupportedFile):
		status, code, message = fiber.StatusBadRequest, "unsupported_file", "Choose a supported image or document file."
	case errors.Is(err, ErrFileTooLarge):
		status, code, message = fiber.StatusRequestEntityTooLarge, "file_too_large", "Choose a file no larger than 10 MB."
	case errors.Is(err, ErrNotFound):
		status, code, message = fiber.StatusNotFound, "asset_not_found", "This media item is not available."
	case errors.Is(err, ErrRevisionConflict):
		status, code, message = fiber.StatusConflict, "asset_revision_conflict", "This media item changed. Refresh and try again."
	case errors.Is(err, ErrInvalidState):
		status, code, message = fiber.StatusConflict, "asset_state_conflict", "This action is no longer available for the selected media."
	}
	return c.Status(status).JSON(fiber.Map{"error": fiber.Map{"code": code, "message": message}})
}
