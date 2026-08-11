"use client";

import {
  type ChangeEvent,
  type ReactNode,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { AlertTriangle, FileUp, Trash2, X } from "lucide-react";
import type { DatabaseTableData } from "@alumnicommons/api-client";
import { Button } from "@alumnicommons/ui";
import { formatDatabaseValue } from "./DatabaseDataGrid";

type TableColumn = DatabaseTableData["columns"][number];

export function DatabaseRowEditor({
  mode,
  tableName,
  columns,
  row,
  pending,
  error,
  onClose,
  onSave,
}: {
  mode: "create" | "update" | "duplicate";
  tableName: string;
  columns: TableColumn[];
  row?: Record<string, unknown>;
  pending: boolean;
  error?: string;
  onClose: () => void;
  onSave: (statement: string) => void;
}) {
  const editableColumns = useMemo(() => {
    if (mode === "update")
      return columns.filter((column) => !column.primary_key);
    if (mode === "duplicate")
      return columns.filter((column) => !column.primary_key && !column.default);
    return columns;
  }, [columns, mode]);
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      editableColumns.map(
        (column) =>
          [
            column.name,
            row?.[column.name] == null
              ? ""
              : formatDatabaseValue(row[column.name]),
          ] as const,
      ),
    ),
  );
  const [nullColumns, setNullColumns] = useState<string[]>(() =>
    editableColumns
      .filter((column) => row?.[column.name] == null && mode !== "create")
      .map((column) => column.name),
  );
  const [validationError, setValidationError] = useState("");
  useEscapeToClose(onClose, pending);

  const submit = () => {
    setValidationError("");
    if (mode === "create" || mode === "duplicate") {
      const included = editableColumns.filter(
        (column) =>
          nullColumns.includes(column.name) ||
          values[column.name]?.trim() !== "",
      );
      const missing = editableColumns.find(
        (column) =>
          !column.nullable && !column.default && !included.includes(column),
      );
      if (missing) {
        setValidationError(`${missing.name} is required.`);
        return;
      }
      const statement =
        included.length === 0
          ? `INSERT INTO ${sqlIdentifier(tableName)} DEFAULT VALUES RETURNING *;`
          : `INSERT INTO ${sqlIdentifier(tableName)} (${included.map((column) => sqlIdentifier(column.name)).join(", ")}) VALUES (${included.map((column) => (nullColumns.includes(column.name) ? "NULL" : sqlLiteral(values[column.name]))).join(", ")}) RETURNING *;`;
      onSave(statement);
      return;
    }

    const changed = editableColumns.filter((column) => {
      const wasNull =
        row?.[column.name] === null || row?.[column.name] === undefined;
      const isNull = nullColumns.includes(column.name);
      return (
        wasNull !== isNull ||
        (!isNull &&
          values[column.name] !== formatDatabaseValue(row?.[column.name]))
      );
    });
    if (changed.length === 0) {
      setValidationError("Change at least one value before saving.");
      return;
    }
    const primaryKeys = columns.filter((column) => column.primary_key);
    if (primaryKeys.length === 0) {
      setValidationError(
        "This table has no primary key, so rows cannot be updated safely.",
      );
      return;
    }
    const setClause = changed
      .map(
        (column) =>
          `${sqlIdentifier(column.name)} = ${nullColumns.includes(column.name) ? "NULL" : sqlLiteral(values[column.name])}`,
      )
      .join(", ");
    onSave(
      `UPDATE ${sqlIdentifier(tableName)} SET ${setClause} WHERE ${primaryKeyWhere(primaryKeys, [row ?? {}])} RETURNING *;`,
    );
  };

  const title =
    mode === "create"
      ? "Add row"
      : mode === "duplicate"
        ? "Duplicate row"
        : "Update row";
  return (
    <DatabaseDrawer
      title={title}
      subtitle={tableName}
      pending={pending}
      onClose={onClose}
      footer={
        <>
          <p className="mb-3 text-[10px] text-slate-500">
            This change executes immediately in Platform scope and is audited.
          </p>
          <div className="flex justify-end gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={onClose}
              disabled={pending}
            >
              Cancel
            </Button>
            <Button size="sm" onClick={submit} disabled={pending}>
              {pending ? "Saving…" : title}
            </Button>
          </div>
        </>
      }
    >
      {mode === "update" && (
        <div className="mb-4 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-600">
          The primary key identifies this row and cannot be changed here.
        </div>
      )}
      {mode === "duplicate" && (
        <div className="mb-4 rounded-md border border-blue-200 bg-blue-50 px-3 py-2 text-[11px] text-blue-800">
          Primary keys and generated defaults are omitted. Review unique values
          before saving.
        </div>
      )}
      <div className="space-y-3">
        {editableColumns.map((column, index) => {
          const isNull = nullColumns.includes(column.name);
          const canOmit =
            mode !== "update" && (column.nullable || Boolean(column.default));
          return (
            <div key={column.name} className="grid gap-1.5">
              <div className="flex items-center gap-2">
                <label
                  htmlFor={`row-${column.name}`}
                  className="font-mono text-[11px] font-semibold text-slate-700"
                >
                  {column.name}
                </label>
                <span className="text-[9px] text-slate-400">
                  {column.data_type}
                </span>
                {column.nullable && (
                  <label className="ml-auto flex items-center gap-1 text-[9px] text-slate-500">
                    <input
                      type="checkbox"
                      checked={isNull}
                      onChange={(event) =>
                        setNullColumns((current) =>
                          event.target.checked
                            ? [...current, column.name]
                            : current.filter((name) => name !== column.name),
                        )
                      }
                    />
                    NULL
                  </label>
                )}
              </div>
              {isLongValue(column.data_type) ? (
                <textarea
                  id={`row-${column.name}`}
                  autoFocus={index === 0}
                  value={values[column.name] ?? ""}
                  onChange={(event) =>
                    setValues((current) => ({
                      ...current,
                      [column.name]: event.target.value,
                    }))
                  }
                  disabled={isNull || pending}
                  rows={4}
                  spellCheck={false}
                  placeholder={
                    canOmit
                      ? "Leave empty to use the database default"
                      : undefined
                  }
                  className={fieldClass}
                />
              ) : (
                <input
                  id={`row-${column.name}`}
                  autoFocus={index === 0}
                  value={values[column.name] ?? ""}
                  onChange={(event) =>
                    setValues((current) => ({
                      ...current,
                      [column.name]: event.target.value,
                    }))
                  }
                  disabled={isNull || pending}
                  placeholder={
                    canOmit
                      ? "Leave empty to use the database default"
                      : undefined
                  }
                  className={fieldClass}
                />
              )}
              {column.default && mode === "create" && (
                <p className="truncate font-mono text-[9px] text-slate-400">
                  Default: {column.default}
                </p>
              )}
            </div>
          );
        })}
      </div>
      {(validationError || error) && (
        <DialogError message={validationError || error || ""} />
      )}
    </DatabaseDrawer>
  );
}

export function BulkUpdateDialog({
  tableName,
  columns,
  rows,
  pending,
  error,
  onClose,
  onSave,
}: {
  tableName: string;
  columns: TableColumn[];
  rows: Record<string, unknown>[];
  pending: boolean;
  error?: string;
  onClose: () => void;
  onSave: (statement: string) => void;
}) {
  const editableColumns = columns.filter((column) => !column.primary_key);
  const primaryKeys = columns.filter((column) => column.primary_key);
  const [columnName, setColumnName] = useState(editableColumns[0]?.name ?? "");
  const [value, setValue] = useState("");
  const [setNull, setSetNull] = useState(false);
  const [validationError, setValidationError] = useState("");
  const selectedColumn = editableColumns.find(
    (column) => column.name === columnName,
  );
  useEscapeToClose(onClose, pending);

  const submit = () => {
    if (!columnName || primaryKeys.length === 0) {
      setValidationError("A primary key and editable column are required.");
      return;
    }
    if (!setNull && value === "") {
      setValidationError("Enter a value or choose NULL.");
      return;
    }
    onSave(
      `UPDATE ${sqlIdentifier(tableName)} SET ${sqlIdentifier(columnName)} = ${setNull ? "NULL" : sqlLiteral(value)} WHERE ${primaryKeyWhere(primaryKeys, rows)} RETURNING *;`,
    );
  };

  return (
    <DatabaseDrawer
      title={`Update ${rows.length} rows`}
      subtitle={tableName}
      pending={pending}
      onClose={onClose}
      footer={
        <div className="flex justify-end gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={onClose}
            disabled={pending}
          >
            Cancel
          </Button>
          <Button size="sm" onClick={submit} disabled={pending}>
            {pending ? "Updating…" : "Update rows"}
          </Button>
        </div>
      }
    >
      <p className="mb-4 text-xs leading-5 text-slate-600">
        Set one column across the selected rows. The primary keys keep the
        update bounded to this selection.
      </p>
      <label className="grid gap-1.5 text-[11px] font-semibold text-slate-700">
        Column
        <select
          value={columnName}
          onChange={(event) => {
            setColumnName(event.target.value);
            setSetNull(false);
          }}
          className={fieldClass}
        >
          {editableColumns.map((column) => (
            <option key={column.name} value={column.name}>
              {column.name} · {column.data_type}
            </option>
          ))}
        </select>
      </label>
      <label className="mt-4 flex items-center gap-2 text-[11px] text-slate-600">
        <input
          type="checkbox"
          checked={setNull}
          onChange={(event) => setSetNull(event.target.checked)}
          disabled={!selectedColumn?.nullable}
        />
        Set the selected column to NULL
        {!selectedColumn?.nullable && (
          <span className="text-slate-400">(not nullable)</span>
        )}
      </label>
      {!setNull && (
        <label className="mt-4 grid gap-1.5 text-[11px] font-semibold text-slate-700">
          New value
          <input
            autoFocus
            value={value}
            onChange={(event) => setValue(event.target.value)}
            className={fieldClass}
          />
        </label>
      )}
      <p className="mt-4 text-[10px] text-slate-500">
        The update executes immediately and is audited.
      </p>
      {(validationError || error) && (
        <DialogError message={validationError || error || ""} />
      )}
    </DatabaseDrawer>
  );
}

export function DeleteRowsDialog({
  tableName,
  columns,
  rows,
  pending,
  error,
  onClose,
  onConfirm,
}: {
  tableName: string;
  columns: TableColumn[];
  rows: Record<string, unknown>[];
  pending: boolean;
  error?: string;
  onClose: () => void;
  onConfirm: (statement: string) => void;
}) {
  const primaryKeys = columns.filter((column) => column.primary_key);
  useEscapeToClose(onClose, pending);
  return (
    <DatabaseDrawer
      title={`Delete ${rows.length} ${rows.length === 1 ? "row" : "rows"}`}
      subtitle={tableName}
      pending={pending}
      onClose={onClose}
      footer={
        <div className="flex justify-end gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={onClose}
            disabled={pending}
          >
            Cancel
          </Button>
          <button
            type="button"
            onClick={() =>
              onConfirm(
                `DELETE FROM ${sqlIdentifier(tableName)} WHERE ${primaryKeyWhere(primaryKeys, rows)} RETURNING *;`,
              )
            }
            disabled={pending || primaryKeys.length === 0}
            className="flex h-11 items-center gap-1.5 rounded-md bg-red-600 px-3 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50 sm:h-9"
          >
            <Trash2 size={13} />
            {pending ? "Deleting…" : "Delete permanently"}
          </button>
        </div>
      }
    >
      <div className="flex gap-3 rounded-md border border-red-200 bg-red-50 p-3 text-red-900">
        <AlertTriangle size={18} className="mt-0.5 shrink-0" />
        <div>
          <p className="text-xs font-bold">This cannot be undone.</p>
          <p className="mt-1 text-[11px] leading-5">
            Exactly {rows.length} selected {rows.length === 1 ? "row" : "rows"}{" "}
            will be deleted. Foreign-key constraints may block the operation.
          </p>
        </div>
      </div>
      {error && <DialogError message={error} />}
    </DatabaseDrawer>
  );
}

export function ImportCSVDialog({
  tableName,
  columns,
  pending,
  error,
  onClose,
  onImport,
}: {
  tableName: string;
  columns: TableColumn[];
  pending: boolean;
  error?: string;
  onClose: () => void;
  onImport: (statement: string) => void;
}) {
  const [fileName, setFileName] = useState("");
  const [headers, setHeaders] = useState<string[]>([]);
  const [rows, setRows] = useState<string[][]>([]);
  const [validationError, setValidationError] = useState("");
  const [emptyAsNull, setEmptyAsNull] = useState(true);
  useEscapeToClose(onClose, pending);

  const readFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setValidationError("");
    const parsed = parseCSV(await file.text());
    if (parsed.length < 2 || parsed[0].length === 0) {
      setValidationError(
        "The CSV must include a header and at least one data row.",
      );
      return;
    }
    const fileHeaders = parsed[0].map((value) => value.trim());
    const known = new Set(columns.map((column) => column.name));
    const unknown = fileHeaders.find((header) => !known.has(header));
    if (unknown) {
      setValidationError(`Unknown column: ${unknown}`);
      return;
    }
    if (new Set(fileHeaders).size !== fileHeaders.length) {
      setValidationError("CSV headers must be unique.");
      return;
    }
    const missing = columns.find(
      (column) =>
        !column.nullable &&
        !column.default &&
        !fileHeaders.includes(column.name),
    );
    if (missing) {
      setValidationError(`Required column is missing: ${missing.name}`);
      return;
    }
    const dataRows = parsed
      .slice(1)
      .filter((values) => values.some((value) => value !== ""));
    if (dataRows.length > 500) {
      setValidationError("Import at most 500 rows at a time.");
      return;
    }
    if (dataRows.some((values) => values.length !== fileHeaders.length)) {
      setValidationError(
        "Every CSV row must have the same number of values as the header.",
      );
      return;
    }
    setFileName(file.name);
    setHeaders(fileHeaders);
    setRows(dataRows);
  };

  const submit = () => {
    const columnMap = new Map(columns.map((column) => [column.name, column]));
    const values = rows
      .map(
        (row) =>
          `(${row.map((value, index) => (value === "" && emptyAsNull && columnMap.get(headers[index])?.nullable ? "NULL" : sqlLiteral(value))).join(", ")})`,
      )
      .join(", ");
    const statement = `INSERT INTO ${sqlIdentifier(tableName)} (${headers.map(sqlIdentifier).join(", ")}) VALUES ${values} RETURNING *;`;
    if (new TextEncoder().encode(statement).length > 90_000) {
      setValidationError(
        "This import is too large. Split it into smaller CSV files.",
      );
      return;
    }
    onImport(statement);
  };

  return (
    <DatabaseDrawer
      title="Import CSV"
      subtitle={tableName}
      pending={pending}
      onClose={onClose}
      footer={
        <div className="flex justify-end gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={onClose}
            disabled={pending}
          >
            Cancel
          </Button>
          <Button
            size="sm"
            onClick={submit}
            disabled={pending || rows.length === 0}
          >
            {pending ? "Importing…" : `Import ${rows.length || ""} rows`}
          </Button>
        </div>
      }
    >
      <label className="grid cursor-pointer place-items-center rounded-lg border border-dashed border-slate-300 bg-slate-50 px-4 py-8 text-center hover:border-teal-400 hover:bg-teal-50/40">
        <FileUp size={22} className="text-teal-700" />
        <span className="mt-2 text-xs font-semibold text-slate-800">
          Choose a CSV file
        </span>
        <span className="mt-1 text-[10px] text-slate-500">
          Header names must match table columns · 500 rows maximum
        </span>
        <input
          type="file"
          accept=".csv,text/csv"
          onChange={readFile}
          className="sr-only"
        />
      </label>
      {fileName && (
        <div className="mt-4">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-semibold text-slate-700">{fileName}</span>
            <span className="text-slate-400">{rows.length} rows</span>
          </div>
          <div className="mt-2 overflow-auto rounded-md border border-slate-200">
            <table className="w-full min-w-max text-[10px]">
              <thead className="bg-slate-50 text-left font-mono text-slate-500">
                <tr>
                  {headers.map((header) => (
                    <th
                      key={header}
                      className="border-b border-r border-slate-200 px-2 py-2"
                    >
                      {header}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.slice(0, 5).map((row, index) => (
                  <tr key={index}>
                    {row.map((value, columnIndex) => (
                      <td
                        key={columnIndex}
                        className="max-w-40 truncate border-b border-r border-slate-100 px-2 py-1.5 font-mono text-slate-600"
                      >
                        {value || "—"}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {rows.length > 5 && (
            <p className="mt-1 text-[9px] text-slate-400">
              Previewing the first 5 rows.
            </p>
          )}
          <label className="mt-3 flex items-center gap-2 text-[11px] text-slate-600">
            <input
              type="checkbox"
              checked={emptyAsNull}
              onChange={(event) => setEmptyAsNull(event.target.checked)}
            />
            Treat empty cells as NULL when the column is nullable
          </label>
        </div>
      )}
      {(validationError || error) && (
        <DialogError message={validationError || error || ""} />
      )}
    </DatabaseDrawer>
  );
}

function DatabaseDrawer({
  title,
  subtitle,
  pending,
  onClose,
  footer,
  children,
}: {
  title: string;
  subtitle: string;
  pending: boolean;
  onClose: () => void;
  footer: ReactNode;
  children: ReactNode;
}) {
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const dialog = dialogRef.current;
    const focusableSelector =
      'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';
    const focusable = dialog?.querySelectorAll<HTMLElement>(focusableSelector);
    focusable?.[0]?.focus();

    const trapFocus = (event: KeyboardEvent) => {
      if (event.key !== "Tab" || !dialog) return;
      const controls = Array.from(
        dialog.querySelectorAll<HTMLElement>(focusableSelector),
      );
      if (controls.length === 0) {
        event.preventDefault();
        dialog.focus();
        return;
      }
      const first = controls[0];
      const last = controls[controls.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", trapFocus);
    return () => {
      document.removeEventListener("keydown", trapFocus);
      document.body.style.overflow = previousOverflow;
      previouslyFocused?.focus();
    };
  }, []);

  return (
    <div className="fixed inset-0 z-[70] flex justify-end bg-slate-950/45 backdrop-blur-[1px]">
      <button
        type="button"
        className="absolute inset-0 cursor-default"
        onClick={onClose}
        disabled={pending}
        aria-label="Close dialog"
        tabIndex={-1}
      />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="database-dialog-title"
        tabIndex={-1}
        className="relative flex h-full w-full max-w-lg flex-col border-l border-slate-200 bg-white shadow-2xl outline-none"
      >
        <div className="flex h-14 shrink-0 items-center border-b border-slate-200 px-4">
          <div>
            <h2
              id="database-dialog-title"
              className="text-sm font-bold text-slate-950"
            >
              {title}
            </h2>
            <p className="font-mono text-[10px] text-slate-400">{subtitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={pending}
            className="ml-auto grid h-11 w-11 place-items-center rounded-md text-slate-500 hover:bg-slate-100 disabled:opacity-40 sm:h-9 sm:w-9"
            aria-label="Close"
          >
            <X size={16} />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-4">{children}</div>
        <div className="shrink-0 border-t border-slate-200 bg-slate-50 p-4">
          {footer}
        </div>
      </div>
    </div>
  );
}

function DialogError({ message }: { message: string }) {
  return (
    <p
      className="mt-4 rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-700"
      role="alert"
    >
      {message}
    </p>
  );
}

function useEscapeToClose(onClose: () => void, pending: boolean) {
  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !pending) onClose();
    };
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [onClose, pending]);
}

function primaryKeyWhere(
  primaryKeys: TableColumn[],
  rows: Record<string, unknown>[],
) {
  if (primaryKeys.length === 0 || rows.length === 0) return "FALSE";
  return rows
    .map(
      (row) =>
        `(${primaryKeys.map((column) => `${sqlIdentifier(column.name)} IS NOT DISTINCT FROM ${sqlLiteral(row[column.name])}`).join(" AND ")})`,
    )
    .join(" OR ");
}

function sqlIdentifier(value: string) {
  return `"${value.replaceAll('"', '""')}"`;
}

function sqlLiteral(value: unknown) {
  if (value === null || value === undefined) return "NULL";
  return `'${String(value).replaceAll("'", "''")}'`;
}

function isLongValue(dataType: string) {
  const normalized = dataType.toLowerCase();
  return (
    normalized.includes("json") ||
    normalized.includes("text") ||
    normalized.includes("xml")
  );
}

function parseCSV(value: string) {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let index = 0; index < value.length; index += 1) {
    const character = value[index];
    if (quoted) {
      if (character === '"' && value[index + 1] === '"') {
        field += '"';
        index += 1;
      } else if (character === '"') {
        quoted = false;
      } else {
        field += character;
      }
    } else if (character === '"' && field === "") {
      quoted = true;
    } else if (character === ",") {
      row.push(field);
      field = "";
    } else if (character === "\n") {
      row.push(field.replace(/\r$/, ""));
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += character;
    }
  }
  if (field !== "" || row.length > 0) {
    row.push(field.replace(/\r$/, ""));
    rows.push(row);
  }
  return rows;
}

const fieldClass =
  "min-h-11 w-full rounded-md border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-800 outline-none placeholder:font-sans placeholder:text-slate-400 focus:border-teal-500 disabled:bg-slate-100 disabled:text-slate-400 sm:min-h-9";
