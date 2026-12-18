<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('properties', function (Blueprint $table) {
            $table->id();
            $table->ulid('public_id')->unique();
            $table->foreignId('company_id')->constrained()->cascadeOnDelete();
            $table->foreignId('address_id')->constrained()->restrictOnDelete();
            $table->foreignId('crm_connection_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('source_import_id')->nullable()->constrained('data_imports')->nullOnDelete();
            $table->string('source_provider', 40)->nullable();
            $table->string('external_reference')->nullable();
            $table->string('property_type', 30)->nullable();
            $table->unsignedTinyInteger('bedrooms')->nullable();
            $table->unsignedTinyInteger('bathrooms')->nullable();
            $table->string('tenure', 30)->nullable();
            $table->unsignedBigInteger('asking_price')->nullable();
            $table->unsignedInteger('rental_price')->nullable();
            $table->string('rent_frequency', 10)->nullable();
            $table->string('status', 30);
            $table->string('external_status')->nullable();
            $table->text('summary')->nullable();
            $table->timestamp('listed_at')->nullable();
            $table->timestamp('external_created_at')->nullable();
            $table->timestamp('external_updated_at')->nullable();
            $table->json('source_data')->nullable();
            $table->timestamps();

            // External identifiers are unique per company and per CRM provider.
            $table->unique(['company_id', 'source_provider', 'external_reference'], 'properties_external_ref_unique');
            $table->index(['company_id', 'status']);
            $table->index(['company_id', 'property_type']);
            $table->index(['company_id', 'created_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('properties');
    }
};
