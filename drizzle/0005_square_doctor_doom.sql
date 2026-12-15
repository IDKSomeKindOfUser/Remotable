CREATE TABLE "logo_colors" (
	"url" text PRIMARY KEY NOT NULL,
	"color" text
);
--> statement-breakpoint
ALTER TABLE "jobs" ADD COLUMN "logo_url" text;