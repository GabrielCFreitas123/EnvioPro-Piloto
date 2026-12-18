CREATE TABLE IF NOT EXISTS `campaigns` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`subject` text NOT NULL,
	`body` text NOT NULL,
	`contacts` text NOT NULL,
	`created_at` text NOT NULL
);
