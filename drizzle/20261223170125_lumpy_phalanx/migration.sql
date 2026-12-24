CREATE TABLE `controller_mappings` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`context` text NOT NULL,
	`action` text NOT NULL,
	`input_id` text NOT NULL,
	`enabled` integer DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE `ftp_history` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`recorded_at` integer NOT NULL,
	`ftp_watts` integer NOT NULL,
	`source` text NOT NULL,
	`session_id` text,
	CONSTRAINT `fk_ftp_history_session_id_sessions_id_fk` FOREIGN KEY (`session_id`) REFERENCES `sessions`(`id`) ON DELETE SET NULL
);
--> statement-breakpoint
CREATE TABLE `gear_profiles` (
	`id` text PRIMARY KEY,
	`name` text NOT NULL,
	`grades_json` text NOT NULL,
	`sprint_gear_index` integer NOT NULL,
	`recovery_gear_index` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `session_samples` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`session_id` text NOT NULL,
	`elapsed_sec` integer NOT NULL,
	`power_w` real,
	`cadence_rpm` real,
	`torque_nm` real,
	`speed_kmh` real,
	`hr_bpm` integer,
	`mode` text NOT NULL,
	`target_value` real,
	`interval_index` integer,
	`event_tag` text,
	CONSTRAINT `fk_session_samples_session_id_sessions_id_fk` FOREIGN KEY (`session_id`) REFERENCES `sessions`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `sessions` (
	`id` text PRIMARY KEY,
	`workout_id` text,
	`title` text NOT NULL,
	`started_at` integer NOT NULL,
	`ended_at` integer,
	`duration_sec` integer DEFAULT 0 NOT NULL,
	`ftp_at_time` integer NOT NULL,
	`avg_power` real,
	`max_power_1s` real,
	`max_power_5s` real,
	`max_power_10s` real,
	`avg_hr` real,
	`avg_cadence` real,
	`fatigue_index_pct` real,
	`summary_json` text,
	CONSTRAINT `fk_sessions_workout_id_workouts_id_fk` FOREIGN KEY (`workout_id`) REFERENCES `workouts`(`id`) ON DELETE SET NULL
);
--> statement-breakpoint
CREATE TABLE `settings` (
	`key` text PRIMARY KEY,
	`value_json` text NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `workouts` (
	`id` text PRIMARY KEY,
	`name` text NOT NULL,
	`category` text NOT NULL,
	`source` text NOT NULL,
	`definition_json` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_controller_mappings_unique` ON `controller_mappings` (`context`,`action`,`input_id`);--> statement-breakpoint
CREATE INDEX `idx_session_samples_session_elapsed` ON `session_samples` (`session_id`,`elapsed_sec`);