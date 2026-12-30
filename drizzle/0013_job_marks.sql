CREATE TABLE "job_marks" (
	"user_id" integer NOT NULL,
	"job_key" text NOT NULL,
	"keys" text[] NOT NULL,
	"kind" text NOT NULL,
	"marked_at" timestamp with time zone NOT NULL,
	"changed_at" timestamp with time zone NOT NULL,
	"title" text NOT NULL,
	"company" text NOT NULL,
	"url" text NOT NULL,
	CONSTRAINT "job_marks_user_id_job_key_pk" PRIMARY KEY("user_id","job_key")
);
--> statement-breakpoint
ALTER TABLE "job_marks" ADD CONSTRAINT "job_marks_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;