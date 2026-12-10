<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Unit rental: vendor, kepemilikan unit (asset/rental), dan periode kontrak
 * bertarif per unit. Tarif baru = periode baru, agar tagihan lama tetap utuh.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('vendors', function (Blueprint $table) {
            $table->id();
            $table->string('nama')->unique();
            $table->string('pic')->nullable();
            $table->string('no_hp', 30)->nullable();
            $table->timestamps();
        });

        Schema::table('units', function (Blueprint $table) {
            $table->enum('ownership', ['asset', 'rental'])->default('asset')->after('status');
            $table->foreignId('vendor_id')->nullable()->after('ownership')
                ->constrained('vendors')->restrictOnDelete();
        });

        Schema::create('rental_contracts', function (Blueprint $table) {
            $table->id();
            $table->foreignId('unit_id')->constrained('units')->cascadeOnDelete();
            $table->string('no_kontrak')->nullable();
            $table->date('mulai');
            $table->date('selesai')->nullable();
            $table->decimal('tarif_bulanan', 15, 2);
            $table->string('keterangan', 500)->nullable();
            $table->timestamps();

            $table->index(['unit_id', 'mulai']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('rental_contracts');

        Schema::table('units', function (Blueprint $table) {
            $table->dropConstrainedForeignId('vendor_id');
            $table->dropColumn('ownership');
        });

        Schema::dropIfExists('vendors');
    }
};
