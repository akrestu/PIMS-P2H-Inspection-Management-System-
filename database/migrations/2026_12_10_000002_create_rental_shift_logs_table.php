<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Status unit rental per shift (diisi manual admin) — dasar prorate tagihan
 * dan timesheet kedatangan bus.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('rental_shift_logs', function (Blueprint $table) {
            $table->id();
            $table->foreignId('unit_id')->constrained('units')->cascadeOnDelete();
            $table->date('tanggal');
            $table->enum('shift', ['Shift I', 'Shift II']);
            $table->enum('status', ['ready', 'bd', 'tidak_datang']);
            $table->time('jam_datang')->nullable();
            $table->string('unit_pengganti', 100)->nullable();
            $table->string('keterangan', 500)->nullable();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->foreignId('updated_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();

            $table->unique(['unit_id', 'tanggal', 'shift']);
            $table->index(['tanggal', 'shift']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('rental_shift_logs');
    }
};
