<?php

namespace App\Enums;

/**
 * Status progress perbaikan unit downtime (BD/PM/Servis), tampil di Daily Report.
 * Null di database diperlakukan sebagai Belum dikerjakan.
 */
enum DowntimeProgress: string
{
    case Belum = 'belum';
    case Dikerjakan = 'dikerjakan';
    case MenungguPart = 'menunggu_part';
    case Selesai = 'selesai';

    public function label(): string
    {
        return match ($this) {
            self::Belum => 'Belum dikerjakan',
            self::Dikerjakan => 'Dikerjakan',
            self::MenungguPart => 'Menunggu part',
            self::Selesai => 'Selesai perbaikan',
        };
    }
}
