<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('owners', function (Blueprint $table) {
            $table->id();
            $table->ulid('public_id')->unique();
            $table->foreignId('company_id')->constrained()->cascadeOnDelete();
            $table->foreignId('crm_connection_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('source_import_id')->nullable()->constrained('data_imports')->nullOnDelete();
            $table->string('source_provider', 40)->nullable();
            $table->string('external_reference')->nullable();
            $table->string('owner_type', 20)->default('individual');
            $table->string('title', 20)->nullable();
            $table->string('first_name')->nullable();
            $table->string('last_name')->nullable();
            $table->string('organisation_name')->nullable();
            $table->string('display_name');
            $table->string('email')->nullable();
            $table->string('phone', 40)->nullable();
            $table->string('mobile', 40)->nullable();
            $table->string('correspondence_address')->nullable();
            $table->string('correspondence_postcode', 12)->nullable();
            $table->text('notes')->nullable();
            $table->timestamps();

            $table->unique(['company_id', 'source_provider', 'external_reference'], 'owners_external_ref_unique');
            $table->index(['company_id', 'display_name']);
        });

        // The ownership relationship. Vendor / landlord roles live here, per property,
        // because an owner can be selling one property while letting another.
        Schema::create('ownerships', function (Blueprint $table) {
            $table->id();
            $table->ulid('public_id')->unique();
            $table->foreignId('company_id')->constrained()->cascadeOnDelete();
            $table->foreignId('property_id')->constrained()->cascadeOnDelete();
            $table->foreignId('owner_id')->constrained()->cascadeOnDelete();
            $table->boolean('is_vendor')->default(false);
            $table->boolean('is_landlord')->default(false);
            $table->boolean('is_primary_contact')->default(false);
            $table->decimal('ownership_share', 5, 2)->nullable();
            $table->date('started_at')->nullable();
            $table->date('ended_at')->nullable();
            $table->string('source_provider', 40)->nullable();
            $table->timestamps();

            $table->unique(['property_id', 'owner_id']);
            $table->index(['company_id', 'owner_id']);
            $table->index(['company_id', 'is_vendor']);
            $table->index(['company_id', 'is_landlord']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('ownerships');
        Schema::dropIfExists('owners');
    }
};
