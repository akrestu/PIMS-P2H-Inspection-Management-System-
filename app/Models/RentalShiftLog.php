<?php

namespace App\Models;

use App\Support\RentalShift;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class RentalShiftLog extends Model
{
    protected $fillable = [
        'unit_id', 'tanggal', 'shift', 'status', 'jam_datang', 'unit_pengganti', 'keterangan',
        'created_by', 'updated_by',
    ];

    protected $casts = [
        'tanggal' => 'date:Y-m-d',
    ];

    protected $appends = ['terlambat'];

    public function unit(): BelongsTo
    {
        return $this->belongsTo(Unit::class)->withTrashed();
    }

    /** Shift yang tetap ditagihkan: Ready (termasuk dilayani unit pengganti). */
    public function isBillable(): bool
    {
        return $this->status === RentalShift::READY;
    }

    public function getTerlambatAttribute(): bool
    {
        return RentalShift::isLate($this->shift, $this->jam_datang);
    }
}
