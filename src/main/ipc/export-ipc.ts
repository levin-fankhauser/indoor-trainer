import fs from "node:fs";
import path from "node:path";
import { BrowserWindow, dialog, ipcMain } from "electron";
import { IPC_CHANNELS } from "@shared/ipc-channels";
import type {
  ExportFitResult,
  ExportWorkoutJsonResult,
  ImportWorkoutFileResult,
} from "@shared/types";
import { getSession, getSessionSamples } from "../db/repositories/sessions-repo";
import { encodeSessionToFit } from "../export/fit-writer";

const MAX_IMPORT_BYTES = 5 * 1024 * 1024; // 5 MB

function sanitizeFileSlug(raw: string): string {
  return (
    raw
      .toLowerCase()
      .replace(/ä/g, "ae")
      .replace(/ö/g, "oe")
      .replace(/ü/g, "ue")
      .replace(/ß/g, "ss")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "session"
  );
}

function formatDatePrefix(timestampMs: number): string {
  const d = new Date(timestampMs);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function getParentWindow(): BrowserWindow | undefined {
  return BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0];
}

let registered = false;

export function registerExportIpcHandlers(): void {
  if (registered) return;
  registered = true;

  ipcMain.handle(
    IPC_CHANNELS.EXPORT_SESSION_FIT,
    async (_event, sessionId: unknown): Promise<ExportFitResult> => {
      if (typeof sessionId !== "string" || sessionId.trim().length === 0) {
        return { saved: false, error: "Ungültige Session-ID." };
      }

      const session = getSession(sessionId);
      if (!session) {
        return { saved: false, error: "Session nicht gefunden." };
      }

      const samples = getSessionSamples(sessionId);
      const defaultName = `${formatDatePrefix(session.startedAt)}_${sanitizeFileSlug(session.title)}.fit`;

      const win = getParentWindow();
      const saveOpts: Electron.SaveDialogOptions = {
        title: "FIT-Datei exportieren",
        defaultPath: defaultName,
        filters: [
          { name: "Garmin FIT-Aktivität (*.fit)", extensions: ["fit"] },
          { name: "Alle Dateien", extensions: ["*"] },
        ],
      };

      const dialogResult = win
        ? await dialog.showSaveDialog(win, saveOpts)
        : await dialog.showSaveDialog(saveOpts);

      if (dialogResult.canceled || !dialogResult.filePath) {
        return { saved: false, cancelled: true };
      }

      try {
        const bytes = encodeSessionToFit(session, samples);
        fs.writeFileSync(dialogResult.filePath, Buffer.from(bytes));
        return { saved: true, filePath: dialogResult.filePath };
      } catch (err) {
        return {
          saved: false,
          error: err instanceof Error ? err.message : String(err),
        };
      }
    },
  );

  ipcMain.handle(
    IPC_CHANNELS.WORKOUT_OPEN_FILE,
    async (): Promise<ImportWorkoutFileResult> => {
      const win = getParentWindow();
      const openOpts: Electron.OpenDialogOptions = {
        title: "Workout-Datei importieren",
        properties: ["openFile"],
        filters: [
          {
            name: "Workout-Dateien (.zwo, .mrc, .erg, .json)",
            extensions: ["zwo", "mrc", "erg", "json"],
          },
          { name: "Alle Dateien", extensions: ["*"] },
        ],
      };

      const dialogResult = win
        ? await dialog.showOpenDialog(win, openOpts)
        : await dialog.showOpenDialog(openOpts);

      if (dialogResult.canceled || dialogResult.filePaths.length === 0) {
        return { cancelled: true };
      }

      const filePath = dialogResult.filePaths[0];
      try {
        const stat = fs.statSync(filePath);
        if (stat.size > MAX_IMPORT_BYTES) {
          return {
            error: "Datei ist zu gross (max. 5 MB erlaubt).",
          };
        }

        const content = fs.readFileSync(filePath, "utf-8");
        const fileName = path.basename(filePath);
        const extension = path.extname(filePath).toLowerCase().replace(/^\./, "");

        return { fileName, extension, content };
      } catch (err) {
        return {
          error: err instanceof Error ? err.message : String(err),
        };
      }
    },
  );

  ipcMain.handle(
    IPC_CHANNELS.WORKOUT_SAVE_JSON,
    async (
      _event,
      suggestedFileName: unknown,
      jsonContent: unknown,
    ): Promise<ExportWorkoutJsonResult> => {
      if (typeof jsonContent !== "string") {
        return { saved: false, error: "Ungültiger JSON-Inhalt." };
      }

      const baseName =
        typeof suggestedFileName === "string" && suggestedFileName.trim().length > 0
          ? `${sanitizeFileSlug(suggestedFileName.replace(/\.json$/i, ""))}.json`
          : "workout.json";

      const win = getParentWindow();
      const saveOpts: Electron.SaveDialogOptions = {
        title: "Workout als JSON exportieren",
        defaultPath: baseName,
        filters: [
          { name: "JSON-Workout (*.json)", extensions: ["json"] },
          { name: "Alle Dateien", extensions: ["*"] },
        ],
      };

      const dialogResult = win
        ? await dialog.showSaveDialog(win, saveOpts)
        : await dialog.showSaveDialog(saveOpts);

      if (dialogResult.canceled || !dialogResult.filePath) {
        return { saved: false, cancelled: true };
      }

      try {
        fs.writeFileSync(dialogResult.filePath, jsonContent, "utf-8");
        return { saved: true, filePath: dialogResult.filePath };
      } catch (err) {
        return {
          saved: false,
          error: err instanceof Error ? err.message : String(err),
        };
      }
    },
  );

  ipcMain.handle(
    IPC_CHANNELS.WORKOUT_SAVE_ZWO,
    async (
      _event,
      suggestedFileName: unknown,
      zwoContent: unknown,
    ): Promise<ExportWorkoutJsonResult> => {
      if (typeof zwoContent !== "string") {
        return { saved: false, error: "Ungültiger .zwo-Inhalt." };
      }

      const baseName =
        typeof suggestedFileName === "string" && suggestedFileName.trim().length > 0
          ? `${sanitizeFileSlug(suggestedFileName.replace(/\.zwo$/i, ""))}.zwo`
          : "workout.zwo";

      const win = getParentWindow();
      const saveOpts: Electron.SaveDialogOptions = {
        title: "Workout als .zwo exportieren",
        defaultPath: baseName,
        filters: [
          { name: "Zwift / ROUVY Workout (*.zwo)", extensions: ["zwo"] },
          { name: "Alle Dateien", extensions: ["*"] },
        ],
      };

      const dialogResult = win
        ? await dialog.showSaveDialog(win, saveOpts)
        : await dialog.showSaveDialog(saveOpts);

      if (dialogResult.canceled || !dialogResult.filePath) {
        return { saved: false, cancelled: true };
      }

      try {
        fs.writeFileSync(dialogResult.filePath, zwoContent, "utf-8");
        return { saved: true, filePath: dialogResult.filePath };
      } catch (err) {
        return {
          saved: false,
          error: err instanceof Error ? err.message : String(err),
        };
      }
    },
  );
}
