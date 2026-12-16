CREATE TABLE "job_model_skills" (
	"job_id" integer PRIMARY KEY NOT NULL,
	"skills" jsonb NOT NULL
);
--> statement-breakpoint
ALTER TABLE "job_model_skills" ADD CONSTRAINT "job_model_skills_job_id_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."jobs"("id") ON DELETE cascade ON UPDATE no action;