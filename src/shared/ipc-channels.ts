export const IPC_CHANNELS = {
  BLE_DEVICE_LIST: "ble:device-list",
  BLE_SELECT_DEVICE: "ble:select-device",
  BLE_CANCEL_SELECTION: "ble:cancel-selection",

  DB_GET_INFO: "db:get-info",

  SETTINGS_GET_ALL: "db:settings:get-all",
  SETTINGS_UPDATE: "db:settings:update",

  MAPPINGS_LIST: "db:mappings:list",
  MAPPINGS_REPLACE_ACTION: "db:mappings:replace-action",
  MAPPINGS_SET_ENABLED: "db:mappings:set-enabled",
  MAPPINGS_RESET: "db:mappings:reset",

  GEAR_PROFILES_LIST: "db:gear-profiles:list",
  GEAR_PROFILES_GET: "db:gear-profiles:get",
  GEAR_PROFILES_UPSERT: "db:gear-profiles:upsert",
  GEAR_PROFILES_DELETE: "db:gear-profiles:delete",

  WORKOUTS_LIST: "db:workouts:list",
  WORKOUTS_GET: "db:workouts:get",
  WORKOUTS_UPSERT: "db:workouts:upsert",
  WORKOUTS_DELETE: "db:workouts:delete",

  SESSIONS_LIST: "db:sessions:list",
  SESSIONS_GET: "db:sessions:get",
  SESSIONS_CREATE: "db:sessions:create",
  SESSIONS_FINISH: "db:sessions:finish",
  SESSIONS_DELETE: "db:sessions:delete",
  SESSIONS_INSERT_SAMPLES: "db:sessions:insert-samples",
  SESSIONS_GET_SAMPLES: "db:sessions:get-samples",

  FTP_LIST: "db:ftp:list",
  FTP_LATEST: "db:ftp:latest",
  FTP_ADD: "db:ftp:add",

  EXPORT_SESSION_FIT: "export:session-fit",
  WORKOUT_OPEN_FILE: "workout:open-file",
  WORKOUT_SAVE_JSON: "workout:save-json",
  WORKOUT_SAVE_ZWO: "workout:save-zwo",

  WINDOW_GET_STATE: "window:get-state",
  WINDOW_STATE_CHANGED: "window:state-changed",
  WINDOW_SET_ALWAYS_ON_TOP: "window:set-always-on-top",
  WINDOW_SET_PREVENT_SLEEP: "window:set-prevent-sleep",
  WINDOW_SET_WORKOUT_ACTIVE: "window:set-workout-active",
  WINDOW_CLOSE_ACTION: "window:close-action",
  WINDOW_CONFIRM_CLOSE: "window:confirm-close",
} as const;
