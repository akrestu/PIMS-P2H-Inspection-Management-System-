<?php

namespace App\Models;

use App\Enums\DowntimeProgress;
use Carbon\Carbon;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class UnitDowntimeLog extends Model
{
    protected $fillable = [
        'unit_id', 'tipe', 'jam_mulai', 'jam_selesai', 'keterangan', 'created_by',
        'opened_by_entry_id', 'closed_by_entry_id', 'progress', 'progress_status', 'progress_updated_at',
    ];

    protected $casts = [
        'jam_mulai' => 'datetime',
        'jam_selesai' => 'datetime',
        'progress_updated_at' => 'datetime',
        'progress_status' => DowntimeProgress::class,
    ];

    protected static function booted(): void
    {
        // Catat kapan progress perbaikan terakhir diubah
        static::saving(function (self $log) {
            if ($log->isDirty(['progress', 'progress_status'])) {
                $log->progress_updated_at = filled($log->progress) || $log->progress_status !== null ? now() : null;
            }
        });
    }

    public function unit(): BelongsTo
    {
        return $this->belongsTo(Unit::class)->withTrashed();
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    /**
     * Durasi dalam jam (float). Null jika masih ongoing.
     */
    public function getDurationHoursAttribute(): ?float
    {
        if ($this->jam_selesai === null) {
            return null;
        }

        $minutes = $this->jam_selesai->diffInMinutes($this->jam_mulai, absolute: true);

        return round($minutes / 60, 2);
    }

    /**
     * Durasi yang hanya dihitung pada batas periode laporan.
     * Downtime yang masih berjalan dihitung sampai saat ini.
     */
    public function durationHoursWithin(string $from, string $to): float
    {
        $rangeStart = Carbon::parse($from)->startOfDay();
        $rangeEnd = Carbon::parse($to)->endOfDay();
        $finish = $this->jam_selesai ?? now();
        $start = $this->jam_mulai->greaterThan($rangeStart) ? $this->jam_mulai : $rangeStart;
        $end = $finish->lessThan($rangeEnd) ? $finish : $rangeEnd;

        if ($end->lessThanOrEqualTo($start)) {
            return 0.0;
        }

        return round($start->diffInSeconds($end) / 3600, 2);
    }

    /**
     * Hanya log yang sudah selesai (jam_selesai tidak null).
     */
    public function scopeCompleted(Builder $query): Builder
    {
        return $query->whereNotNull('jam_selesai');
    }

    /**
     * Log yang overlap dengan range tanggal (dari $from 00:00 sampai $to 23:59).
     */
    public function scopeInRange(Builder $query, string $from, string $to): Builder
    {
        return $query
            ->where('jam_mulai', '<=', $to.' 23:59:59')
            ->where(function (Builder $q) use ($from) {
                $q->whereNull('jam_selesai')
                    ->orWhere('jam_selesai', '>=', $from.' 00:00:00');
            });
    }
}
