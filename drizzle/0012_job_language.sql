CREATE TYPE "public"."job_language" AS ENUM('en', 'ru');--> statement-breakpoint
ALTER TABLE "jobs" ADD COLUMN "language" "job_language" DEFAULT 'en' NOT NULL;--> statement-breakpoint
UPDATE "jobs"
SET "language" = 'ru'
WHERE 10 * length(regexp_replace("title" || ' ' || "description", '[^А-Яа-яЁё]', '', 'g'))
  >= 3 * greatest(1, length(regexp_replace("title" || ' ' || "description", '[^A-Za-zА-Яа-яЁё]', '', 'g')));
