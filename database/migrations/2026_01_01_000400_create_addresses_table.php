<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // An address is the physical place. It is deliberately separate from the
        // property listing so that one place can be marketed many times over its life.
        Schema::create('addresses', function (Blueprint $table) {
            $table->id();
            $table->ulid('public_id')->unique();
            $table->foreignId('company_id')->constrained()->cascadeOnDelete();
            $table->string('flat_number', 50)->nullable();
            $table->string('building_name')->nullable();
            $table->string('building_number', 20)->nullable();
            $table->string('street')->nullable();
            $table->string('address_line_1')->nullable();
            $table->string('address_line_2')->nullable();
            $table->string('address_line_3')->nullable();
            $table->string('locality')->nullable();
            $table->string('town')->nullable();
            $table->string('county')->nullable();
            $table->string('postcode', 12)->nullable();
            $table->string('postcode_normalised', 10)->nullable();
            $table->string('uprn', 12)->nullable();
            $table->string('country', 2)->default('GB');
            $table->string('match_key')->nullable();
            $table->timestamps();

            $table->unique(['company_id', 'uprn']);
            $table->index(['company_id', 'postcode_normalised']);
            $table->index(['company_id', 'match_key']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('addresses');
    }
};
