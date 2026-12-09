<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Status progress perbaikan baku (App\Enums\DowntimeProgress) di samping teks progress.
     */
    public function up(): void
    {
        Schema::table('unit_downtime_logs', function (Blueprint $table) {
            $table->string('progress_status', 20)->nullable()->after('progress');
        });

        // Log yang sudah punya teks progress dianggap sedang dikerjakan
        DB::table('unit_downtime_logs')
            ->whereNotNull('progress')
            ->where('progress', '<>', '')
            ->update(['progress_status' => 'dikerjakan']);
    }

    public function down(): void
    {
        Schema::table('unit_downtime_logs', function (Blueprint $table) {
            $table->dropColumn('progress_status');
        });
    }
};
