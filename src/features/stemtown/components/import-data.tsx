import { Download, RotateCcw, Upload } from "lucide-react";
import { useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { IconButton } from "@/features/stemtown/components/icon-button";
import { useCan } from "@/features/stemtown/lib/access";
import {
  clearImportedB2B,
  downloadB2BTemplate,
  parseB2BFile,
  saveImportedB2B,
  type ImportResult,
} from "@/features/stemtown/lib/b2b-import";

type Props = {
  /** Gọi lại sau khi import/reset thành công để dashboard tính lại dữ liệu */
  onImported: (rows: Record<string, unknown>[] | null) => void;
  imported: boolean;
  /** Cho phép tái dùng component này cho nguồn dữ liệu khác (mặc định: B2B biên bản nghiệm thu). */
  title?: string;
  description?: string;
  parseFile?: (file: File) => Promise<ImportResult>;
  saveRows?: (rows: Record<string, unknown>[]) => void;
  clearRows?: () => void;
  downloadTemplate?: () => void;
  templateLabel?: string;
  /** Chỉ hiện các nút (không khung/tiêu đề) để gắn gọn vào hàng tiêu đề trang. */
  inline?: boolean;
  /** Các đuôi file cho phép chọn (mặc định CSV/JSON). */
  accept?: string;
};

export function ImportDataBar({
  onImported,
  imported,
  title = "Cập nhật dữ liệu B2B",
  description = "Tải template, điền dữ liệu theo đúng cột rồi import file CSV/JSON.",
  parseFile = parseB2BFile,
  saveRows = saveImportedB2B,
  clearRows = clearImportedB2B,
  downloadTemplate = downloadB2BTemplate,
  templateLabel = "Template Data",
  inline = false,
  accept = ".csv,.json,text/csv,application/json",
}: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const canDl = useCan("download");
  const canImp = useCan("import");
  const [status, setStatus] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  async function handleFile(file: File) {
    try {
      const { rows, missing } = await parseFile(file);
      saveRows(rows);
      onImported(rows);
      setStatus({
        kind: "ok",
        text:
          `Đã nhập ${rows.length} dòng từ "${file.name}".` +
          (missing.length ? ` Thiếu cột: ${missing.join(", ")}.` : ""),
      });
    } catch (err) {
      setStatus({ kind: "error", text: err instanceof Error ? err.message : "Không đọc được file." });
    }
  }

  if (!canDl && !canImp) return null;
  return (
    <div className={inline ? "flex flex-wrap items-center gap-2" : "flex flex-wrap items-center gap-2 rounded-xl border border-border bg-card px-3 py-1.5"}>
      {!inline && (
        <div className="mr-auto">
          <p className="text-sm font-semibold">{title}</p>
        </div>
      )}

      <input
        ref={inputRef}
        type="file"
        accept={accept}
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void handleFile(file);
          e.target.value = "";
        }}
      />

      {inline ? (
        <>
          {canDl && <IconButton label={templateLabel} icon={Download} onClick={() => downloadTemplate()} />}
          {canImp && <IconButton label="Import Data" icon={Upload} onClick={() => inputRef.current?.click()} primary />}
          {imported && canImp && (
            <IconButton
              label="Dùng lại dữ liệu mẫu"
              icon={RotateCcw}
              onClick={() => {
                clearRows();
                onImported(null);
                setStatus({ kind: "ok", text: "Đã khôi phục dữ liệu mẫu ban đầu." });
              }}
            />
          )}
        </>
      ) : (
        <>
      {canDl && (
        <Button variant="outline" size="sm" onClick={() => downloadTemplate()}>
          <Download className="size-4" /> {templateLabel}
        </Button>
      )}
      {canImp && (
        <Button size="sm" onClick={() => inputRef.current?.click()}>
          <Upload className="size-4" /> Import Data
        </Button>
      )}
      {imported && canImp && (
        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            clearRows();
            onImported(null);
            setStatus({ kind: "ok", text: "Đã khôi phục dữ liệu mẫu ban đầu." });
          }}
        >
          <RotateCcw className="size-4" /> Dùng lại dữ liệu mẫu
        </Button>
      )}
        </>
      )}

      {status && (
        <p
          className={`text-xs ${inline ? "max-w-60 truncate" : "w-full"} ${status.kind === "error" ? "text-destructive" : "text-muted-foreground"}`}
          title={status.text}
        >
          {status.text}
        </p>
      )}
    </div>
  );
}

