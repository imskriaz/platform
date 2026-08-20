package main

import (
	"bufio"
	"errors"
	"fmt"
	"go/ast"
	"go/parser"
	"go/token"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
)

var (
	openAPIPathLine = regexp.MustCompile(`^  (/[^:]*):\s*$`)
	openAPIMethod   = regexp.MustCompile(`^    (get|post|put|patch|delete|options|head|trace):\s*$`)
	fiberParameter  = regexp.MustCompile(`:([A-Za-z][A-Za-z0-9_]*)`)
)

var routeMethods = map[string]string{
	"Get": "GET", "Post": "POST", "Put": "PUT", "Patch": "PATCH", "Delete": "DELETE",
	"Options": "OPTIONS", "Head": "HEAD", "Trace": "TRACE",
}

type route struct {
	method string
	path   string
}

func (r route) String() string { return r.method + " " + r.path }

func main() {
	if err := run("../../api/openapi/openapi.yaml", "cmd/api", "internal"); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
	fmt.Println("OpenAPI routes match the Go HTTP registration contract.")
}

func run(openAPIFile string, sourceRoots ...string) error {
	documented, err := readOpenAPIRoutes(openAPIFile)
	if err != nil {
		return err
	}
	registered, err := readGoRoutes(sourceRoots...)
	if err != nil {
		return err
	}

	missing := difference(documented, registered)
	undocumented := difference(registered, documented)
	if len(missing) == 0 && len(undocumented) == 0 {
		return nil
	}

	var message strings.Builder
	message.WriteString("OpenAPI/Go route drift detected.")
	if len(missing) > 0 {
		message.WriteString("\nDocumented but not registered:")
		for _, item := range missing {
			message.WriteString("\n  - " + item)
		}
	}
	if len(undocumented) > 0 {
		message.WriteString("\nRegistered but not documented:")
		for _, item := range undocumented {
			message.WriteString("\n  - " + item)
		}
	}
	return errors.New(message.String())
}

func readOpenAPIRoutes(filename string) (map[string]struct{}, error) {
	file, err := os.Open(filename)
	if err != nil {
		return nil, fmt.Errorf("open OpenAPI contract: %w", err)
	}
	defer file.Close()

	routes := make(map[string]struct{})
	scanner := bufio.NewScanner(file)
	inPaths := false
	path := ""
	for scanner.Scan() {
		line := scanner.Text()
		switch {
		case line == "paths:":
			inPaths = true
			continue
		case inPaths && line == "components:":
			inPaths = false
		}
		if !inPaths {
			continue
		}
		if match := openAPIPathLine.FindStringSubmatch(line); match != nil {
			path = "/api/v1" + match[1]
			continue
		}
		if match := openAPIMethod.FindStringSubmatch(line); match != nil && path != "" {
			item := route{method: strings.ToUpper(match[1]), path: path}.String()
			if _, duplicate := routes[item]; duplicate {
				return nil, fmt.Errorf("duplicate OpenAPI route %s", item)
			}
			routes[item] = struct{}{}
		}
	}
	if err := scanner.Err(); err != nil {
		return nil, fmt.Errorf("read OpenAPI contract: %w", err)
	}
	if len(routes) == 0 {
		return nil, errors.New("OpenAPI contract contains no routes")
	}
	return routes, nil
}

func readGoRoutes(roots ...string) (map[string]struct{}, error) {
	routes := make(map[string]struct{})
	fileSet := token.NewFileSet()
	type parsedFile struct {
		path string
		file *ast.File
	}
	files := make([]parsedFile, 0)
	for _, root := range roots {
		err := filepath.WalkDir(root, func(path string, entry os.DirEntry, walkErr error) error {
			if walkErr != nil {
				return walkErr
			}
			if entry.IsDir() || !strings.HasSuffix(entry.Name(), ".go") || strings.HasSuffix(entry.Name(), "_test.go") {
				return nil
			}
			file, err := parser.ParseFile(fileSet, path, nil, 0)
			if err != nil {
				return fmt.Errorf("parse %s: %w", path, err)
			}
			files = append(files, parsedFile{path: path, file: file})
			return nil
		})
		if err != nil {
			return nil, fmt.Errorf("scan Go routes in %s: %w", root, err)
		}
	}
	helperPrefixes := make(map[string]map[string]struct{})
	modulePrefixes := make(map[string]map[string]struct{})
	for _, item := range files {
		collectHelperPrefixes(item.file, helperPrefixes)
		if err := collectModulePrefixes(item.file, filepath.Dir(item.path), modulePrefixes); err != nil {
			return nil, fmt.Errorf("scan module registration in %s: %w", item.path, err)
		}
	}
	for _, item := range files {
		if err := collectFileRoutes(fileSet, item.file, item.path, helperPrefixes, modulePrefixes, routes); err != nil {
			return nil, err
		}
	}
	return routes, nil
}

func collectModulePrefixes(file *ast.File, directory string, modulePrefixes map[string]map[string]struct{}) error {
	var collectErr error
	ast.Inspect(file, func(node ast.Node) bool {
		if collectErr != nil {
			return false
		}
		literal, ok := node.(*ast.CompositeLit)
		if !ok {
			return true
		}
		var prefix string
		var registerRoutes ast.Expr
		for _, element := range literal.Elts {
			field, ok := element.(*ast.KeyValueExpr)
			if !ok {
				continue
			}
			name, ok := field.Key.(*ast.Ident)
			if !ok {
				continue
			}
			switch name.Name {
			case "RoutePrefix":
				value, err := stringLiteral(field.Value)
				if err != nil {
					collectErr = errors.New("module RoutePrefix must be a string literal")
					return false
				}
				prefix = value
			case "RegisterRoutes":
				registerRoutes = field.Value
			}
		}
		if prefix == "" && registerRoutes == nil {
			return true
		}
		function, ok := registerRoutes.(*ast.Ident)
		if prefix == "" || !ok {
			collectErr = errors.New("module registration must pair a literal RoutePrefix with a local named RegisterRoutes function")
			return false
		}
		key := filepath.Clean(directory) + "\x00" + function.Name
		if modulePrefixes[key] == nil {
			modulePrefixes[key] = make(map[string]struct{})
		}
		modulePrefixes[key][prefix] = struct{}{}
		return true
	})
	return collectErr
}

func collectHelperPrefixes(file *ast.File, helperPrefixes map[string]map[string]struct{}) {
	for _, declaration := range file.Decls {
		function, ok := declaration.(*ast.FuncDecl)
		if !ok || function.Body == nil {
			continue
		}
		groups := map[string]string{"app": ""}
		ast.Inspect(function.Body, func(node ast.Node) bool {
			if assignment, ok := node.(*ast.AssignStmt); ok {
				rememberGroup(assignment, groups)
			}
			call, ok := node.(*ast.CallExpr)
			if !ok || len(call.Args) == 0 {
				return true
			}
			callee, ok := call.Fun.(*ast.Ident)
			if !ok {
				return true
			}
			prefix, known := groupPrefix(call.Args[0], groups)
			if !known {
				return true
			}
			if helperPrefixes[callee.Name] == nil {
				helperPrefixes[callee.Name] = make(map[string]struct{})
			}
			helperPrefixes[callee.Name][prefix] = struct{}{}
			return true
		})
	}
}

func collectFileRoutes(fileSet *token.FileSet, file *ast.File, filename string, helperPrefixes, modulePrefixes map[string]map[string]struct{}, routes map[string]struct{}) error {
	for _, declaration := range file.Decls {
		function, ok := declaration.(*ast.FuncDecl)
		if !ok || function.Body == nil {
			continue
		}
		prefixes := make(map[string]struct{})
		for prefix := range helperPrefixes[function.Name.Name] {
			prefixes[prefix] = struct{}{}
		}
		moduleKey := filepath.Clean(filepath.Dir(filename)) + "\x00" + function.Name.Name
		for prefix := range modulePrefixes[moduleKey] {
			prefixes[prefix] = struct{}{}
		}
		if len(prefixes) == 0 {
			if err := collectFunctionRoutes(fileSet, function, filename, "", false, routes); err != nil {
				return err
			}
			continue
		}
		for prefix := range prefixes {
			if err := collectFunctionRoutes(fileSet, function, filename, prefix, true, routes); err != nil {
				return err
			}
		}
	}
	return nil
}

func collectFunctionRoutes(fileSet *token.FileSet, function *ast.FuncDecl, filename, parameterPrefix string, hasParameterPrefix bool, routes map[string]struct{}) error {
	groups := map[string]string{"app": ""}
	if hasParameterPrefix && function.Type.Params != nil && len(function.Type.Params.List) > 0 && len(function.Type.Params.List[0].Names) > 0 {
		groups[function.Type.Params.List[0].Names[0].Name] = parameterPrefix
	}
	var collectErr error
	ast.Inspect(function.Body, func(node ast.Node) bool {
		if collectErr != nil {
			return false
		}
		if assignment, ok := node.(*ast.AssignStmt); ok {
			rememberGroup(assignment, groups)
		}
		call, ok := node.(*ast.CallExpr)
		if !ok {
			return true
		}
		selector, ok := call.Fun.(*ast.SelectorExpr)
		if !ok {
			return true
		}
		method, isRoute := routeMethods[selector.Sel.Name]
		if !isRoute {
			return true
		}
		prefix, known := groupPrefix(selector.X, groups)
		if !known {
			return true
		}
		if len(call.Args) == 0 {
			collectErr = fmt.Errorf("%s: registered route has no path", fileSet.Position(call.Pos()))
			return false
		}
		value, err := stringLiteral(call.Args[0])
		if err != nil {
			collectErr = fmt.Errorf("%s: route path must be a string literal: %w", fileSet.Position(call.Args[0].Pos()), err)
			return false
		}
		path := normalizeFiberPath(prefix + value)
		if !strings.HasPrefix(path, "/api/v1/") && path != "/api/v1" {
			return true
		}
		item := route{method: method, path: path}.String()
		if _, duplicate := routes[item]; duplicate {
			collectErr = fmt.Errorf("%s: duplicate Go route %s", filename, item)
			return false
		}
		routes[item] = struct{}{}
		return true
	})
	if collectErr != nil {
		return collectErr
	}
	return nil
}

func rememberGroup(assignment *ast.AssignStmt, groups map[string]string) {
	if len(assignment.Lhs) != 1 || len(assignment.Rhs) != 1 {
		return
	}
	name, ok := assignment.Lhs[0].(*ast.Ident)
	if !ok {
		return
	}
	call, ok := assignment.Rhs[0].(*ast.CallExpr)
	if !ok || len(call.Args) == 0 {
		return
	}
	selector, ok := call.Fun.(*ast.SelectorExpr)
	if !ok || selector.Sel.Name != "Group" {
		return
	}
	prefix, known := groupPrefix(selector.X, groups)
	if !known {
		return
	}
	path, err := stringLiteral(call.Args[0])
	if err == nil {
		groups[name.Name] = prefix + path
	}
}

func groupPrefix(expression ast.Expr, groups map[string]string) (string, bool) {
	identifier, ok := expression.(*ast.Ident)
	if !ok {
		return "", false
	}
	prefix, known := groups[identifier.Name]
	return prefix, known
}

func stringLiteral(expression ast.Expr) (string, error) {
	literal, ok := expression.(*ast.BasicLit)
	if !ok || literal.Kind != token.STRING {
		return "", errors.New("not a string")
	}
	return strconv.Unquote(literal.Value)
}

func normalizeFiberPath(path string) string {
	return fiberParameter.ReplaceAllString(path, `{$1}`)
}

func difference(left, right map[string]struct{}) []string {
	items := make([]string, 0)
	for item := range left {
		if _, exists := right[item]; !exists {
			items = append(items, item)
		}
	}
	sort.Strings(items)
	return items
}
