<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Tagihan yang diajukan vendor per bulan, untuk dicocokkan dengan hitungan PIMS. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('vendor_invoices', function (Blueprint $table) {
            $table->id();
            $table->foreignId('vendor_id')->constrained('vendors')->cascadeOnDelete();
            $table->char('periode', 7); // YYYY-MM
            $table->string('no_invoice')->nullable();
            $table->decimal('nominal', 15, 2);
            $table->string('catatan', 500)->nullable();
            $table->foreignId('updated_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();

            $table->unique(['vendor_id', 'periode']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('vendor_invoices');
    }
};
