<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Satu periode kontrak rental unit dengan tarif bulanan tetap.
 * Perubahan tarif dicatat sebagai periode baru (tanpa tumpang tindih).
 */
class RentalContract extends Model
{
    protected $fillable = ['unit_id', 'no_kontrak', 'mulai', 'selesai', 'tarif_bulanan', 'keterangan'];

    protected $casts = [
        'mulai' => 'date:Y-m-d',
        'selesai' => 'date:Y-m-d',
        'tarif_bulanan' => 'decimal:2',
    ];

    public function unit(): BelongsTo
    {
        return $this->belongsTo(Unit::class)->withTrashed();
    }

    /** Periode yang bersinggungan dengan rentang tanggal [from, to]; to null = tanpa batas. */
    public function scopeOverlapping(Builder $query, string $from, ?string $to): Builder
    {
        return $query
            ->when($to, fn (Builder $q) => $q->where('mulai', '<=', $to))
            ->where(fn (Builder $q) => $q->whereNull('selesai')->orWhere('selesai', '>=', $from));
    }
}
