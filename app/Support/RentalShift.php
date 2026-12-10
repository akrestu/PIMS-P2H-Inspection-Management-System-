<?php

namespace App\Support;

/**
 * Aturan shift unit rental. Shift I 06:00–18:00, Shift II 18:00–06:00.
 * Bus wajib datang paling lambat 05:40 (Shift I) / 17:40 (Shift II).
 */
final class RentalShift
{
    public const SHIFTS = ['Shift I', 'Shift II'];

    public const READY = 'ready';

    public const BD = 'bd';

    public const TIDAK_DATANG = 'tidak_datang';

    public const STATUSES = [self::READY, self::BD, self::TIDAK_DATANG];

    /** Batas jam datang bus per shift. */
    public const BATAS_DATANG = ['Shift I' => '05:40', 'Shift II' => '17:40'];

    /**
     * Terlambat bila lewat batas. Untuk Shift II, jam sebelum 06:00 berarti
     * bus baru datang lewat tengah malam (pasti terlambat).
     */
    public static function isLate(string $shift, ?string $jam): bool
    {
        if ($jam === null || $jam === '') {
            return false;
        }

        $hhmm = substr($jam, 0, 5);
        $batas = self::BATAS_DATANG[$shift] ?? null;

        if ($batas === null) {
            return false;
        }

        if ($shift === 'Shift II' && $hhmm < '06:00') {
            return true;
        }

        return $hhmm > $batas;
    }

    /** Shift yang sedang berjalan pada jam sekarang (tanggal shift II malam = tanggal mulainya). */
    public static function current(\DateTimeInterface $now): array
    {
        $hhmm = $now->format('H:i');

        if ($hhmm >= '06:00' && $hhmm < '18:00') {
            return [$now->format('Y-m-d'), 'Shift I'];
        }

        $date = $hhmm < '06:00'
            ? (new \DateTimeImmutable($now->format('Y-m-d')))->modify('-1 day')->format('Y-m-d')
            : $now->format('Y-m-d');

        return [$date, 'Shift II'];
    }
}
