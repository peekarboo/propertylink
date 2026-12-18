<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('crm_connections', function (Blueprint $table) {
            $table->id();
            $table->ulid('public_id')->unique();
            $table->foreignId('company_id')->constrained()->cascadeOnDelete();
            $table->string('provider', 40);
            $table->string('name');
            $table->string('base_url')->nullable();
            $table->string('account_reference')->nullable();
            $table->text('credentials')->nullable();
            $table->json('settings')->nullable();
            $table->boolean('is_active')->default(false);
            // Set to 1 when active and NULL otherwise, so the unique index below
            // guarantees at most one active connection per company at the database level.
            $table->unsignedTinyInteger('active_slot')->nullable();
            $table->string('last_test_status', 20)->nullable();
            $table->string('last_test_message')->nullable();
            $table->timestamp('last_tested_at')->nullable();
            $table->timestamp('last_synced_at')->nullable();
            $table->timestamps();

            $table->unique(['company_id', 'active_slot']);
            $table->index(['company_id', 'provider']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('crm_connections');
    }
};
