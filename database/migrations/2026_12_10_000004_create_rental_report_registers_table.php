<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Nomor register laporan tagihan rental bulanan per vendor:
 * RTL/{KODE-VENDOR}/{BULAN-ROMAWI}/{TAHUN}/{URUT}, urut berjalan per tahun.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('vendors', function (Blueprint $table) {
            $table->string('kode', 10)->nullable()->unique()->after('nama');
        });

        Schema::create('rental_report_registers', function (Blueprint $table) {
            $table->id();
            $table->foreignId('vendor_id')->constrained('vendors')->restrictOnDelete();
            $table->char('periode', 7); // YYYY-MM
            $table->unsignedSmallInteger('tahun');
            $table->unsignedInteger('urut');
            $table->string('nomor', 60)->unique();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();

            $table->unique(['vendor_id', 'periode']);
            $table->unique(['tahun', 'urut']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('rental_report_registers');

        Schema::table('vendors', function (Blueprint $table) {
            $table->dropUnique(['kode']);
            $table->dropColumn('kode');
        });
    }
};
