<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Tanggal terakhir unit dicuci, diisi driver di form P2H (opsional).
     * Dipakai laporan untuk menghitung berapa hari unit belum dicuci.
     */
    public function up(): void
    {
        Schema::table('p2h_user_entries', function (Blueprint $table) {
            $table->date('tanggal_cuci')->nullable()->after('hm_km_akhir');
        });
    }

    public function down(): void
    {
        Schema::table('p2h_user_entries', function (Blueprint $table) {
            $table->dropColumn('tanggal_cuci');
        });
    }
};
