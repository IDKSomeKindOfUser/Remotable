CREATE TYPE "public"."work_format" AS ENUM('remote', 'hybrid', 'office', 'unknown');--> statement-breakpoint
ALTER TABLE "jobs" ADD COLUMN "work_format" "work_format" DEFAULT 'remote' NOT NULL;--> statement-breakpoint
ALTER TABLE "jobs" ADD COLUMN "city" text;