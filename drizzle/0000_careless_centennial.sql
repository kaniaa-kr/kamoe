CREATE TABLE "app_settings" (
	"key" text PRIMARY KEY NOT NULL,
	"value" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "audit_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"actor" text DEFAULT 'BENDAHARA' NOT NULL,
	"source" text DEFAULT 'MANUAL' NOT NULL,
	"entity_type" text NOT NULL,
	"entity_id" uuid NOT NULL,
	"action" text NOT NULL,
	"payload" jsonb,
	"created_at" timestamp with time zone DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "budget_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"phase_code" integer DEFAULT 3 NOT NULL,
	"division" text NOT NULL,
	"item_name" text NOT NULL,
	"qty" numeric(10, 2) NOT NULL,
	"unit" text NOT NULL,
	"unit_price" bigint NOT NULL,
	"total_budget" bigint NOT NULL,
	"source" text DEFAULT 'IMPORT' NOT NULL,
	"import_batch_id" uuid,
	"created_at" timestamp with time zone DEFAULT now(),
	CONSTRAINT "budget_items_source_check" CHECK ("budget_items"."source" IN ('IMPORT', 'MANUAL'))
);
--> statement-breakpoint
CREATE TABLE "members" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"role" text NOT NULL,
	"division" text,
	"htm_status" text DEFAULT 'UNPAID' NOT NULL,
	"htm_paid_amount" bigint DEFAULT 0 NOT NULL,
	"htm_paid_at" date,
	"htm_payment_method" text,
	"htm_wallet_id" uuid,
	"htm_receipt_note" text,
	"rabes_1_paid" boolean DEFAULT false NOT NULL,
	"rabes_2_paid" boolean DEFAULT false NOT NULL,
	"ratek_paid" boolean DEFAULT false NOT NULL,
	"source" text DEFAULT 'MANUAL' NOT NULL,
	"import_batch_id" uuid,
	"updated_at" timestamp with time zone DEFAULT now(),
	CONSTRAINT "members_role_check" CHECK ("members"."role" IN ('panitia', 'peserta')),
	CONSTRAINT "members_htm_status_check" CHECK ("members"."htm_status" IN ('UNPAID', 'PARTIAL', 'PENDING_VERIFICATION', 'PAID')),
	CONSTRAINT "members_source_check" CHECK ("members"."source" IN ('IMPORT', 'MANUAL'))
);
--> statement-breakpoint
CREATE TABLE "transaction_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"transaction_id" uuid NOT NULL,
	"budget_item_id" uuid,
	"description" text NOT NULL,
	"qty" numeric(10, 2) DEFAULT 1 NOT NULL,
	"unit" text DEFAULT 'Buah' NOT NULL,
	"unit_price" bigint NOT NULL,
	"subtotal" bigint NOT NULL
);
--> statement-breakpoint
CREATE TABLE "transactions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"transaction_date" date NOT NULL,
	"event_day" text DEFAULT 'Pra-Acara' NOT NULL,
	"type" text NOT NULL,
	"division" text NOT NULL,
	"member_id" uuid,
	"payment_type" text,
	"receipt_code" text,
	"receipt_image_urls" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"wallet_id" uuid NOT NULL,
	"total_amount" bigint NOT NULL,
	"notes" text,
	"source" text DEFAULT 'MANUAL' NOT NULL,
	"import_batch_id" uuid,
	"is_deleted" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now(),
	"updated_at" timestamp with time zone DEFAULT now(),
	CONSTRAINT "transactions_receipt_code_unique" UNIQUE("receipt_code"),
	CONSTRAINT "transactions_event_day_check" CHECK ("transactions"."event_day" IN ('Pra-Acara', 'Hari 1', 'Hari 2', 'Hari 3', 'Pasca-Acara')),
	CONSTRAINT "transactions_type_check" CHECK ("transactions"."type" IN ('DEBET', 'KREDIT', 'ADJUSTMENT')),
	CONSTRAINT "transactions_payment_type_check" CHECK ("transactions"."payment_type" IN ('HTM', 'RABES_1', 'RABES_2', 'RATEK', 'LAINNYA')),
	CONSTRAINT "transactions_source_check" CHECK ("transactions"."source" IN ('IMPORT', 'MANUAL'))
);
--> statement-breakpoint
CREATE TABLE "wallets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"holder_name" text NOT NULL,
	"channel" text NOT NULL,
	"initial_balance" bigint DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now()
);
--> statement-breakpoint
ALTER TABLE "members" ADD CONSTRAINT "members_htm_wallet_id_wallets_id_fk" FOREIGN KEY ("htm_wallet_id") REFERENCES "public"."wallets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transaction_items" ADD CONSTRAINT "transaction_items_transaction_id_transactions_id_fk" FOREIGN KEY ("transaction_id") REFERENCES "public"."transactions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transaction_items" ADD CONSTRAINT "transaction_items_budget_item_id_budget_items_id_fk" FOREIGN KEY ("budget_item_id") REFERENCES "public"."budget_items"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_wallet_id_wallets_id_fk" FOREIGN KEY ("wallet_id") REFERENCES "public"."wallets"("id") ON DELETE no action ON UPDATE no action;